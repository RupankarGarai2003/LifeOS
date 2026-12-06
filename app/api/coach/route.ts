import { NextResponse } from "next/server";
export const runtime = "nodejs";

async function verifyFirebaseUser(idToken: string): Promise<boolean> {
  const apiKey = process.env.NEXT_PUBLIC_FIREBASE_API_KEY;
  if (!apiKey || !idToken) return false;
  try {
    const response = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${apiKey}`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ idToken }),
    });
    return response.ok;
  } catch { return false; }
}

export async function POST(request: Request) {
  const token = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (!(await verifyFirebaseUser(token))) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) return NextResponse.json({ error: "AI provider is not configured" }, { status: 501 });
  let summary: unknown;
  try { summary = (await request.json()).summary; } catch { return NextResponse.json({ error: "Invalid request" }, { status: 400 }); }
  const serialized = JSON.stringify(summary ?? {}).slice(0, 12000);
  try {
    const response = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "content-type": "application/json", "x-api-key": apiKey, "anthropic-version": "2023-06-01" },
      body: JSON.stringify({
        model: process.env.ANTHROPIC_MODEL || "claude-haiku-5-5", max_tokens: 700,
        system: "You are LIFEOS, a practical personal task and finance coach. Analyze only the supplied aggregate summary. Give 3-5 specific, kind, non-judgmental and actionable recommendations. Do not invent data, do not provide investment advice, do not shame the user, and distinguish observed trends from possibilities. Return ONLY JSON: {\"advice\":[{\"title\":string,\"body\":string,\"priority\":\"high\"|\"medium\"|\"low\"}]}. Keep each body under 45 words.",
        messages: [{ role: "user", content: `Analyze this aggregate task and finance summary: ${serialized}` }],
      }),
    });
    if (!response.ok) return NextResponse.json({ error: "AI provider unavailable" }, { status: 502 });
    const data = await response.json();
    const raw = (data?.content ?? []).map((item: { text?: string }) => item.text ?? "").join("");
    const parsed = JSON.parse(raw.replace(/```json|```/g, "").trim());
    if (!Array.isArray(parsed.advice)) throw new Error("Invalid AI response");
    const advice = parsed.advice.slice(0, 5).map((item: { title?: unknown; body?: unknown; priority?: unknown }) => ({
      title: String(item.title ?? "Suggestion").slice(0, 90), body: String(item.body ?? "").slice(0, 280),
      priority: ["high", "medium", "low"].includes(String(item.priority)) ? String(item.priority) : "medium",
    }));
    return NextResponse.json({ advice });
  } catch { return NextResponse.json({ error: "Could not analyze data" }, { status: 502 }); }
}
