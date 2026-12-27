import { NextResponse } from "next/server";

export const runtime = "nodejs";

/* Optional server-side AI. Set ANTHROPIC_API_KEY to enable; without it the app uses its on-device classifier. */
async function verifyFirebaseUser(idToken: string): Promise<boolean> {
  const apiKey = process.env.NEXT_PUBLIC_FIREBASE_API_KEY;
  if (!apiKey || !idToken) return false;
  try {
    const r = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${apiKey}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ idToken }),
    });
    return r.ok;
  } catch {
    return false;
  }
}

export async function POST(req: Request) {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) return NextResponse.json({ error: "AI not configured" }, { status: 501 });

  const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (!(await verifyFirebaseUser(token))) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  let body: { text?: string; today?: string; weekday?: string; categories?: Record<string, unknown> };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Bad request" }, { status: 400 });
  }
  const text = String(body.text ?? "").trim().slice(0, 300);
  if (!text) return NextResponse.json({ error: "Empty" }, { status: 400 });
  const today = /^\d{4}-\d\d-\d\d$/.test(body.today ?? "") ? body.today : new Date().toISOString().slice(0, 10);

  // The user's own category names; built-ins are used when none are sent.
  const names = (type: string, defaults: string) => {
    const list = body.categories?.[type];
    const clean = Array.isArray(list) ? list.slice(0, 60).map((n) => String(n).replace(/[\r\n",]+/g, " ").trim().slice(0, 30)).filter(Boolean) : [];
    return clean.length ? clean.join(", ") : defaults;
  };
  const todoNames = names("todo", "Work, Personal, Health, Finance, Learning, Home, Errands, Social");
  const expenseNames = names("expense", "Food, Groceries, Transport, Bills, Essential, Housing, Shopping, Health, Entertainment, Education, Personal care, Gifts, Other");
  const incomeNames = names("income", "Salary, Freelance, Bonus, Refund, Gift, Other");

  const system = `You file short personal notes into a Todo list or a Finance ledger. Today is ${today} (${body.weekday ?? ""}).
Reply with ONLY a JSON object, no prose, no code fences:
{"kind":"todo"|"expense"|"income","title":string,"amount":number|null,"category":string,"due":"YYYY-MM-DD"|null,"repeat":"None"|"Daily"|"Weekdays"|"Weekly"|"Monthly","priority":"High"|"Medium"|"Low"}
Rules: kind "expense"/"income" only when money was actually spent/received (past tense or an explicit amount); reminders and plans are "todo", even if they mention money.
"title" is a short clean description without the amount, date or recurrence words. For todo, category is one of ${todoNames}.
For expense, category is one of ${expenseNames}. For income: ${incomeNames}.
"due" is the resolved date for todos (default today), or the date of the transaction; preserve any explicit calendar date or relative date. Currency is INR unless stated.`;

  try {
    const r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "content-type": "application/json", "x-api-key": key, "anthropic-version": "2023-06-01" },
      body: JSON.stringify({
        model: process.env.ANTHROPIC_MODEL || "claude-haiku-5-5",
        max_tokens: 300,
        system,
        messages: [{ role: "user", content: text }],
      }),
    });
    if (!r.ok) return NextResponse.json({ error: "AI unavailable" }, { status: 502 });
    const data = await r.json();
    const raw: string = (data?.content ?? []).map((c: { text?: string }) => c.text ?? "").join("");
    const parsed = JSON.parse(raw.replace(/```json|```/g, "").trim());
    return NextResponse.json(parsed);
  } catch {
    return NextResponse.json({ error: "AI unavailable" }, { status: 502 });
  }
}
