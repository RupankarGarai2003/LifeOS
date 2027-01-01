/* LIFEOS logic: dates, recurrence and the on-device smart classifier (pure functions, no DOM). */
const p2 = n => String(n).padStart(2, '0');
export const dkey = d => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
export const toDate = k => { const [y, m, d] = String(k || '').split('-').map(Number); return new Date(y, m - 1, d, 12); };
export const isValidDateKey = k => { if (!/^\d{4}-\d{2}-\d{2}$/.test(String(k || ''))) return false; const d = toDate(k); return Number.isFinite(d.getTime()) && dkey(d) === k; };
export const addDays = (k, n) => { const d = toDate(k); d.setDate(d.getDate() + n); return dkey(d); };
export const todayKey = () => dkey(new Date());

/* Date-aware Due list selection. Past dates show only tasks scheduled on that
   exact date. Today/future dates include overdue tasks and tasks due through
   the selected date, but never leak a later task into today's list. Undated
   tasks are shown in today's Due list only. */
export function selectDueTasks(tasks, selectedDate, currentDate) {
  if (!isValidDateKey(selectedDate) || !isValidDateKey(currentDate)) return [];
  const open = (Array.isArray(tasks) ? tasks : []).filter(task => task && !task.done);
  if (selectedDate < currentDate) return open.filter(task => task.due === selectedDate);
  return open.filter(task => {
    if (!task.due) return selectedDate === currentDate;
    return isValidDateKey(task.due) && task.due <= selectedDate;
  });
}

/* Sidebar badge is the count for the current Due view, not every future open task. */
export function todayDueCount(tasks, currentDate) {
  return selectDueTasks(tasks, currentDate, currentDate).length;
}

export const TODO_CATEGORIES = ['Work', 'Personal', 'Health', 'Finance', 'Learning', 'Home', 'Errands', 'Social'];
export const EXPENSE_CATEGORIES = ['Food', 'Groceries', 'Transport', 'Bills', 'Essential', 'Housing', 'Shopping', 'Health', 'Entertainment', 'Education', 'Personal care', 'Gifts', 'Other'];

// Normalize historical and alternate spellings so budgets always match transactions.
export function canonicalExpenseCategory(value) {
  const raw = String(value ?? '').trim();
  const key = raw.toLowerCase().replace(/[^a-z]/g, '');
  const aliases = {
    transport: 'Transport', transportation: 'Transport', transportaion: 'Transport', transportion: 'Transport',
    essential: 'Essential', essentials: 'Essential', gas: 'Essential', cookinggas: 'Essential',
    grocery: 'Groceries', groceries: 'Groceries', personalcare: 'Personal care', personalhygiene: 'Personal care',
    utility: 'Bills', utilities: 'Bills', bill: 'Bills', medical: 'Health', dining: 'Food'
  };
  if (aliases[key]) return aliases[key];
  return EXPENSE_CATEGORIES.find(category => category.toLowerCase().replace(/[^a-z]/g, '') === key) || (raw || 'Other');
}
export function canonicalIncomeCategory(value) {
  const raw = String(value ?? '').trim();
  const key = raw.toLowerCase().replace(/[^a-z]/g, '');
  const aliases = { paycheck: 'Salary', wages: 'Salary', cashbacks: 'Refund', cashback: 'Refund', reimbursement: 'Refund', freelanceincome: 'Freelance' };
  if (aliases[key]) return aliases[key];
  return INCOME_CATEGORIES.find(category => category.toLowerCase().replace(/[^a-z]/g, '') === key) || (raw || 'Other');
}
export function canonicalTodoCategory(value) {
  const raw = String(value ?? '').trim();
  const key = raw.toLowerCase().replace(/[^a-z]/g, '');
  const aliases = { job: 'Work', office: 'Work', study: 'Learning', studies: 'Learning', household: 'Home', chores: 'Home', healthfitness: 'Health', personalfinance: 'Finance', shopping: 'Errands' };
  if (aliases[key]) return aliases[key];
  return TODO_CATEGORIES.find(category => category.toLowerCase().replace(/[^a-z]/g, '') === key) || (raw || 'Personal');
}
export function canonicalTransactionType(value) {
  const key = String(value ?? '').trim().toLowerCase();
  if (['income', 'credit', 'earning', 'deposit', 'inflow'].includes(key)) return 'income';
  if (['expense', 'debit', 'spend', 'spending', 'payment', 'outflow'].includes(key)) return 'expense';
  return null;
}

export const INCOME_CATEGORIES = ['Salary', 'Freelance', 'Bonus', 'Refund', 'Gift', 'Other'];
export const REPEATS = ['None', 'Daily', 'Weekdays', 'Weekly', 'Monthly'];

/* ---------- user-managed categories ----------
   Each entry is { name, icon, base? }. `base` remembers which built-in a category
   started as, so smart add still finds it after a rename. */
export const CATEGORY_TYPES = ['todo', 'expense', 'income'];
export const FALLBACK_BASE = { todo: 'Personal', expense: 'Other', income: 'Other' };
export const CATEGORY_NAME_MAX = 30;
const BUILT_IN = { todo: TODO_CATEGORIES, expense: EXPENSE_CATEGORIES, income: INCOME_CATEGORIES };
const CANONICAL = { todo: canonicalTodoCategory, expense: canonicalExpenseCategory, income: canonicalIncomeCategory };
const BUILT_IN_ICONS = {
  Work: '💼', Personal: '👤', Health: '❤️', Finance: '💰', Learning: '📚', Home: '🏠', Errands: '🛒', Social: '👥',
  Food: '🍽️', Groceries: '🥦', Transport: '🚗', Bills: '🧾', Essential: '📌', Housing: '🏡', Shopping: '🛍️', Entertainment: '🎬',
  Education: '🎓', 'Personal care': '🧴', Gifts: '🎁', Other: '📦', Salary: '💵', Freelance: '💻', Bonus: '🎉', Refund: '↩️', Gift: '🎁'
};
// Works for any script, so names in Hindi, Bengali etc. stay distinct.
export const categoryKey = value => String(value ?? '').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, '');
export const defaultCategories = () => Object.fromEntries(CATEGORY_TYPES.map(type => [type, BUILT_IN[type].map(name => ({ name, icon: BUILT_IN_ICONS[name] || '📌', base: name }))]));
export const fallbackCategory = (list, type) => list.find(c => c.base === FALLBACK_BASE[type]) || list[0];
export const findCategory = (list, value) => list.find(c => c.name === value) || list.find(c => categoryKey(c.name) && categoryKey(c.name) === categoryKey(value));

export function cleanCategories(raw) {
  const defaults = defaultCategories();
  return Object.fromEntries(CATEGORY_TYPES.map(type => {
    if (!Array.isArray(raw?.[type])) return [type, defaults[type]];
    const list = [];
    raw[type].forEach(item => {
      const name = String(item?.name ?? '').trim();
      if (!categoryKey(name) || findCategory(list, name)) return;
      list.push({ name, icon: String(item.icon || '📌'), ...(item.base ? { base: String(item.base) } : {}) });
    });
    if (!list.some(c => c.base === FALLBACK_BASE[type])) {
      const fallback = defaults[type].find(c => c.base === FALLBACK_BASE[type]);
      const same = findCategory(list, fallback.name);
      if (same) same.base = fallback.base; else list.push(fallback);
    }
    return [type, list];
  }));
}
/* For saved records: match the user's list (then old spellings); keep unknown names. */
export function resolveCategory(list, type, value) {
  const raw = String(value ?? '').trim();
  if (!raw) return fallbackCategory(list, type).name;
  const exact = findCategory(list, raw);
  if (exact) return exact.name;
  const canonical = CANONICAL[type](raw);
  const match = list.find(c => c.base === canonical) || findCategory(list, canonical);
  return match ? match.name : raw;
}
/* For new entries: always returns a category that exists. */
export function pickCategory(list, type, value) {
  return findCategory(list, resolveCategory(list, type, value))?.name || fallbackCategory(list, type).name;
}
/* A user's own category named in free text ("vet visit pets"). */
export function mentionedCategory(list, text) {
  const words = s => ` ${String(s).toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim()} `;
  const haystack = words(text);
  return list.filter(c => !c.base && haystack.includes(words(c.name))).sort((a, b) => b.name.length - a.name.length)[0]?.name || '';
}
export function categoryNameError(list, value, current = '') {
  const name = String(value ?? '').replace(/\s+/g, ' ').trim();
  if (!categoryKey(name)) return 'Enter a category name with at least one letter or number.';
  if (name.length > CATEGORY_NAME_MAX) return `Keep the name to ${CATEGORY_NAME_MAX} characters or fewer.`;
  if (name in {}) return 'That name is reserved. Choose another one.';
  const clash = list.find(c => c.name !== current && categoryKey(c.name) === categoryKey(name));
  return clash ? `“${clash.name}” already exists.` : '';
}
const recordsFor = (state, type) => type === 'todo' ? state.tasks : state.transactions.filter(t => t.type === type);
export function categoryUsage(state, type, name) {
  const budgets = type === 'expense' ? Object.values(state.settings.monthlyBudgets || {}).filter(m => m[name] !== undefined).length : 0;
  return { records: recordsFor(state, type).filter(r => r.category === name).length, budgets };
}
/* Re-point records and budgets. Budgets landing on the same month are added together. */
function moveCategory(state, type, from, to) {
  recordsFor(state, type).forEach(r => { if (r.category === from) r.category = to; });
  if (type !== 'expense') return;
  Object.values(state.settings.monthlyBudgets || {}).forEach(month => {
    if (month[from] === undefined) return;
    month[to] = (Number(month[to]) || 0) + Number(month[from]);
    delete month[from];
  });
}
export function addCategory(state, type, value, icon) {
  const list = state.settings.categories[type], error = categoryNameError(list, value);
  if (error) return error;
  list.push({ name: String(value).replace(/\s+/g, ' ').trim(), icon: String(icon || '').trim() || '📌' });
  return '';
}
export function editCategory(state, type, current, value, icon) {
  const list = state.settings.categories[type], item = list.find(c => c.name === current);
  if (!item) return 'That category no longer exists.';
  const name = String(value ?? '').replace(/\s+/g, ' ').trim();
  if (name !== current) {
    const error = categoryNameError(list, name, current);
    if (error) return error;
    item.name = name;
    moveCategory(state, type, current, name);
  }
  item.icon = String(icon || '').trim() || '📌';
  return '';
}
export function deleteCategory(state, type, name, moveTo) {
  const list = state.settings.categories[type], item = list.find(c => c.name === name);
  if (!item) return 'That category no longer exists.';
  if (item.base === FALLBACK_BASE[type]) return 'The default category can’t be deleted.';
  const target = list.find(c => c.name === moveTo && c !== item) || fallbackCategory(list, type);
  moveCategory(state, type, name, target.name);
  state.settings.categories[type] = list.filter(c => c !== item);
  return '';
}

/* ---------- recurrence ---------- */
export function nextDue(rep, k) {
  const d = toDate(k);
  if (rep === 'Daily') d.setDate(d.getDate() + 1);
  else if (rep === 'Weekly') d.setDate(d.getDate() + 7);
  else if (rep === 'Weekdays') { do d.setDate(d.getDate() + 1); while ([0, 6].includes(d.getDay())); }
  else if (rep === 'Monthly') {
    const day = d.getDate(); d.setDate(1); d.setMonth(d.getMonth() + 1);
    d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()));
  } else return null;
  return dkey(d);
}

/* Keep missed occurrences visible, catch the series up through today, and always
   keep one upcoming occurrence scheduled. Completing a recurring task therefore
   advances the series (e.g. Daily -> tomorrow) without removing overdue copies. */
export function ensureRecurring(tasks, t0, newId) {
  if (!Array.isArray(tasks) || !isValidDateKey(t0)) return false;
  const groups = new Map();
  tasks.forEach(task => {
    if (!task || !task.seriesId || !task.due || !isValidDateKey(task.due) || !REPEATS.includes(task.repeat) || task.repeat === 'None') return;
    if (!groups.has(task.seriesId)) groups.set(task.seriesId, []);
    groups.get(task.seriesId).push(task);
  });
  let changed = false;
  const addOccurrence = (template, due, existing) => {
    if (existing.has(due)) return false;
    tasks.push({ ...template, id: newId(), due, done: false, completedAt: '', completedTs: '', createdAt: new Date().toISOString() });
    existing.add(due);
    return true;
  };
  for (const series of groups.values()) {
    const ordered = series.slice().sort((a, b) => a.due.localeCompare(b.due));
    const template = ordered[ordered.length - 1];
    const existing = new Set(ordered.map(task => task.due));
    let cursor = ordered[0].due;
    const horizon = template.due > t0 ? template.due : t0;
    let guard = 0;
    // Fill missing occurrences between the first and latest known date. This
    // preserves missed dates even when a later/future occurrence already exists.
    while (guard++ < 1000) {
      const next = nextDue(template.repeat, cursor);
      if (!next || next > horizon) break;
      changed = addOccurrence(template, next, existing) || changed;
      cursor = next;
    }
    // Keep exactly one next occurrence beyond today when none is already scheduled.
    if (template.due <= t0) {
      const next = nextDue(template.repeat, cursor);
      if (next && next > t0) changed = addOccurrence(template, next, existing) || changed;
    } else if (template.done) {
      // If a future occurrence was completed early, keep the series moving forward.
      const next = nextDue(template.repeat, template.due);
      if (next) changed = addOccurrence(template, next, existing) || changed;
    }
  }
  return changed;
}

/* ---------- smart classifier ---------- */
const WD = [/^sun/, /^mon/, /^tue/, /^wed/, /^thu/, /^fri/, /^sat/];
const WD_RE = '(sun(?:day)?|mon(?:day)?|tue(?:s|sday)?|wed(?:nesday)?|thu(?:r|rs|rsday)?|fri(?:day)?|sat(?:urday)?)';
const MON = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const MON_RE = '(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*';
const wdIndex = s => WD.findIndex(r => r.test(s.toLowerCase()));
function nextWeekday(idx, from, includeToday) {
  let k = from;
  for (let i = 0; i < 8; i++) { if (toDate(k).getDay() === idx && (includeToday || i > 0)) return k; k = addDays(k, 1); }
  return from;
}
function extractRecurrence(s, t0) {
  let m;
  if ((m = s.match(new RegExp('\\bevery\\s+' + WD_RE + '\\b', 'i')))) return { repeat: 'Weekly', date: nextWeekday(wdIndex(m[1]), t0, true), hit: m[0] };
  if ((m = s.match(/\b(every\s?day|daily|each day)\b/i))) return { repeat: 'Daily', hit: m[0] };
  if ((m = s.match(/\b(every\s+weekday|weekdays)\b/i))) return { repeat: 'Weekdays', hit: m[0] };
  if ((m = s.match(/\b(weekly|every\s+week|each week)\b/i))) return { repeat: 'Weekly', hit: m[0] };
  if ((m = s.match(/\b(monthly|every\s+month|each month)\b/i))) return { repeat: 'Monthly', hit: m[0] };
  return null;
}
function extractDate(s, t0) {
  let m;
  if ((m = s.match(/\bday after tomorrow\b/i))) return { date: addDays(t0, 2), hit: m[0] };
  if ((m = s.match(/\b(tomorrow|tmrw|tmr)\b/i))) return { date: addDays(t0, 1), hit: m[0] };
  if ((m = s.match(/\b(today|tonight|this (?:morning|afternoon|evening))\b/i))) return { date: t0, hit: m[0] };
  if ((m = s.match(/\byesterday\b/i))) return { date: addDays(t0, -1), hit: m[0] };
  if ((m = s.match(/\bin (\d{1,2}) days?\b/i))) return { date: addDays(t0, +m[1]), hit: m[0] };
  if ((m = s.match(/\b(in (?:a|1) week|next week)\b/i))) return { date: addDays(t0, 7), hit: m[0] };
  const y = +t0.slice(0, 4);
  const fix = (mo, d) => { let k = `${y}-${p2(mo + 1)}-${p2(d)}`; if (k < t0) k = `${y + 1}-${p2(mo + 1)}-${p2(d)}`; return k; };
  if ((m = s.match(new RegExp('\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?' + MON_RE + '\\b', 'i')))) return { date: fix(MON.indexOf(m[2].toLowerCase()), +m[1]), hit: m[0] };
  if ((m = s.match(new RegExp('\\b' + MON_RE + '\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b', 'i')))) return { date: fix(MON.indexOf(m[1].toLowerCase()), +m[2]), hit: m[0] };
  if ((m = s.match(new RegExp('\\b(?:(next|this|on|by)\\s+)?' + WD_RE + '\\b', 'i')))) return { date: nextWeekday(wdIndex(m[2]), t0, false), hit: m[0] };
  return null;
}
function extractAmount(s) {
  let m = s.match(/(?:₹|rs\.?|inr|\$|usd|rupees?)\s*(\d[\d,]*(?:\.\d+)?)\s*(k)?\b/i), sym = true;
  if (!m) m = s.match(/\b(\d[\d,]*(?:\.\d+)?)\s*(k)?\s*(?:₹|rs\b\.?|rupees?|inr|bucks|\/-)/i);
  if (!m) { sym = false; const all = [...s.matchAll(/\b(\d[\d,]*(?:\.\d+)?)(k)?\b/gi)]; m = all[all.length - 1]; }
  if (!m) return null;
  const amount = parseFloat(m[1].replace(/,/g, '')) * (m[2] ? 1000 : 1);
  return amount > 0 ? { amount, hit: m[0], sym } : null;
}
const pick = (map, text, fallback) => { for (const [cat, re] of map) if (re.test(text)) return cat; return fallback; };
const EXPENSE_MAP = [
  ['Groceries', /(grocer|vegetable|fruits?\b|milk|supermarket|bigbasket|blinkit|zepto|kirana|eggs)/i],
  ['Food', /(lunch|dinner|breakfast|snack|coffee|\btea\b|chai|restaurant|cafe|pizza|burger|biryani|swiggy|zomato|meal|food|ice ?cream|juice|momo|dessert)/i],
  ['Groceries', /\b(chicken|mutton|fish|eggs?|rice|atta|dal|onions?|potato(es)?|tomato(es)?|paneer|curd|bread)\b/i],
  ['Transport', /(uber|\bola\b|rapido|\bauto\b|\bcab\b|taxi|metro|\bbus\b|train|petrol|diesel|fuel|fare|parking|toll|flight|ticket)/i],
  ['Entertainment', /(movie|netflix|spotify|game|concert|party|prime|hotstar|bookmyshow|subscription|outing)/i],
  ['Health', /(doctor|medicine|pharmacy|hospital|clinic|gym|medical|dentist|lab test|checkup)/i],
  ['Education', /(course|\bbook|tuition|school|college|exam|udemy|stationery|coaching)/i],
  ['Shopping', /(amazon|flipkart|myntra|shirt|shoes|clothes|dress|shopping|gadget|headphone|jeans|bag\b)/i],
  ['Personal care', /(salon|haircut|\bspa\b|grooming|skincare|\bsoaps?\b|shampoo|conditioner|tooth ?(paste|brush)|face ?wash|body ?wash|deodorant|razor|sanitary)/i],
  ['Gifts', /(gift|donat|charity|tip\b)/i],
  ['Housing', /(\brent\b|maintenance|furniture|repair|plumber|electrician)/i],
  ['Essential', /(cooking gas|\blpg\b|\bgas cylinder\b|\bgas refill\b|\bgas\b)/i],
  ['Bills', /(electric|water|wifi|internet|broadband|recharge|phone|mobile|\bdth\b|\bemi\b|insurance|\bbill|tax)/i],
];
const INCOME_MAP = [['Salary', /(salary|stipend|payroll)/i], ['Freelance', /(freelance|client|project|invoice)/i], ['Bonus', /(bonus|incentive)/i], ['Refund', /(refund|cashback|reversal)/i], ['Gift', /gift/i]];
const TODO_MAP = [
  ['Finance', /(\bbill|\btax|\bbank|\brent\b|\bemi\b|budget|insurance|loan|\bpay\b|invoice|recharge)/i],
  ['Work', /(meeting|e-?mail|report|client|presentation|deadline|project|office|submit|review|standup|boss|sprint|deploy|proposal|slides)/i],
  ['Health', /(gym|workout|\brun\b|yoga|doctor|dentist|medicine|\bwalk\b|exercise|stretch|meditat|checkup)/i],
  ['Learning', /(study|\bread\b|course|learn|practice|homework|assignment|exam|lecture|revise|tutorial)/i],
  ['Home', /(clean|laundry|cook|repair|\bfix\b|plumber|garden|dishes|water the plants|declutter|vacuum)/i],
  ['Errands', /(\bbuy\b|pick ?up|collect|post office|courier|\breturn\b|\bshop\b|\border\b|groceries|renew)/i],
  ['Social', /(birthday|\bcall (?:mom|dad|mum|bro|sis)|friend|family|wish\b|anniversary|dinner with|catch ?up)/i],
];
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
const tidy = s => cap(s.replace(/\s+/g, ' ').replace(/^[\s,.:;\-–]+|[\s,.:;\-–]+$/g, '').replace(/\s+(?:on|at|by|for|in|to|from|the)$/i, '').trim());

/* text -> {kind:'todo'|'expense'|'income', todoTitle, txNote, amount, category, txCategory, due, repeat, priority, confidence} */
export function localClassify(raw, t0 = todayKey()) {
  let s = ' ' + String(raw || '').trim() + ' ';
  const rec = extractRecurrence(s, t0); if (rec) s = s.replace(rec.hit, ' ');
  const dt = extractDate(s, t0); if (dt) s = s.replace(dt.hit, ' ');
  let priority = 'Medium';
  let pm;
  if ((pm = s.match(/(\burgent\b|\basap\b|\bimportant\b|\bcritical\b|high priority|\bimmediately\b|!!+)/i))) { priority = 'High'; s = s.replace(pm[0], ' '); }
  else if ((pm = s.match(/(low priority|\bwhenever\b|\bsomeday\b|no rush|\boptional\b)/i))) { priority = 'Low'; s = s.replace(pm[0], ' '); }
  const amt = extractAmount(s);
  const due = rec?.date || dt?.date || '';
  const futureIntent = !!(rec || (due && due > t0) || /\b(remind|need to|have to|must|should|don't forget|dont forget|todo|to-do|task|schedule|plan to|going to)\b/i.test(raw));
  const past = /\b(spent|paid|bought|purchased|ordered|recharged|cost|costs|charged|donated|tipped|got)\b/i.test(raw);
  const expenseWord = /\b(bill|fare|fees?|rent|emi|recharge|expense|subscription)\b/i.test(raw);
  const incomeWord = /\b(salary|received|earned|income|credited|refund(?:ed)?|bonus|payout|stipend|freelance|cashback|sold)\b/i.test(raw);
  let kind = 'todo', confidence = 0.6;
  if (amt) {
    if (incomeWord && !futureIntent) { kind = 'income'; confidence = 0.9; }
    else if (!futureIntent && (past || amt.sym || expenseWord)) { kind = 'expense'; confidence = past || amt.sym ? 0.92 : 0.7; }
    else if (futureIntent) confidence = 0.65;
    else if (pick(EXPENSE_MAP, raw, 'Other') !== 'Other') { kind = 'expense'; confidence = 0.72; }
  } else confidence = 0.8;

  const stripLead = x => x.replace(/^\s*(please\s+)?(remind me to|remember to|i need to|need to|i have to|have to|don't forget to|dont forget to|i must|i should|todo:?|task:?)\s+/i, '');
  const withoutAmt = amt ? s.replace(amt.hit, ' ') : s;
  const txNote = tidy(withoutAmt.replace(/^\s*(i\s+)?(spent|paid|pay|bought|purchased|ordered|got|received|earned|recharged|donated|tipped)\s+(?:on|for|at)?\s*/i, '').replace(/\b(spent|paid)\b/gi, ' ').replace(/^\s*(on|for|at)\s+/i, ''));
  const todoTitle = tidy(stripLead(s));
  const txCategory = kind === 'income' ? pick(INCOME_MAP, raw, 'Other') : pick(EXPENSE_MAP, raw, 'Other');
  const category = pick(TODO_MAP, raw, 'Personal');
  return { kind, confidence, todoTitle: todoTitle || cap(String(raw).trim()), txNote: txNote || cap(String(raw).trim()), amount: amt?.amount || 0, category, txCategory, due, repeat: rec?.repeat || 'None', priority, source: 'local' };
}

/* ---------- item / keyword grouping for expense notes ---------- */
const ITEM_STOP = new Set(['for', 'the', 'a', 'an', 'at', 'from', 'of', 'to', 'in', 'on', 'my', 'some', 'bought', 'buy', 'ate', 'eat', 'paid', 'pay', 'bill', 'rs', 'inr', 'rupees', 'rupee', 'kg', 'gm', 'g', 'gram', 'grams', 'ml', 'l', 'ltr', 'litre', 'liter', 'pcs', 'pc', 'piece', 'pieces', 'plate', 'packet']);
const singular = w => (w.length > 3 && w.endsWith('ies')) ? w.slice(0, -3) + 'y' : (w.length > 3 && w.endsWith('s') && !w.endsWith('ss') && !w.endsWith('us')) ? w.slice(0, -1) : w;
function editDistance(a, b) {
  if (Math.abs(a.length - b.length) > 1) return 2;
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) dp[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return dp[a.length][b.length];
}
/* Items are separated by commas only. "Buiskit, jhal muri" -> [{key:'buiskit',label:'Buiskit'},{key:'jhal muri',label:'Jhal muri'}]; empty/generic note -> [] */
export function extractItemKeywords(note, category = '') {
  const cat = String(category || '').toLowerCase().trim();
  const parts = String(note || '').toLowerCase().split(/,/);
  const out = [], seen = new Set();
  parts.forEach(part => {
    const words = part.replace(/[₹$]/g, ' ').replace(/\d+([.,]\d+)?/g, ' ').replace(/[^\p{L}\s]/gu, ' ').split(/\s+/).filter(w => w && !ITEM_STOP.has(w)).map(singular);
    const key = words.join(' ').trim();
    if (!key || key === cat || key === singular(cat) || seen.has(key)) return;
    seen.add(key);
    out.push({ key, label: key.charAt(0).toUpperCase() + key.slice(1) });
  });
  return out;
}
/* Group expense transactions by item keyword: count, total, average, first/last date and every occurrence. */
export function groupExpensesByItem(list, categoryLabel = '') {
  const groups = new Map();
  const add = (key, label, t, amount) => {
    if (!groups.has(key)) groups.set(key, { key, label, count: 0, total: 0, entries: [] });
    const g = groups.get(key); g.count += 1; g.total += amount; g.entries.push({ id: t.id, date: t.date, amount, note: t.note || '' });
  };
  list.forEach(t => {
    const amount = Number(t.amount || 0), kws = extractItemKeywords(t.note, t.category || categoryLabel);
    if (!kws.length) { add('', 'No description', t, amount); return; }
    kws.forEach(k => add(k.key, k.label, t, amount / kws.length));
  });
  // merge small typos (chiken -> chicken): the more frequent spelling wins
  const keys = [...groups.keys()].filter(Boolean).sort((a, b) => groups.get(b).count - groups.get(a).count || b.length - a.length);
  keys.forEach((k, i) => {
    if (!groups.has(k) || k.length < 5) return;
    keys.slice(i + 1).forEach(other => {
      if (!groups.has(other) || other.length < 5 || editDistance(k, other) > 1) return;
      const a = groups.get(k), b = groups.get(other);
      a.count += b.count; a.total += b.total; a.entries.push(...b.entries); groups.delete(other);
    });
  });
  return [...groups.values()].map(g => {
    g.entries.sort((x, y) => y.date.localeCompare(x.date));
    return { ...g, total: Math.round(g.total * 100) / 100, avg: Math.round(g.total / g.count * 100) / 100, last: g.entries[0].date, first: g.entries[g.entries.length - 1].date };
  }).sort((a, b) => b.total - a.total || b.count - a.count);
}

/* ---------- amount calculator ---------- */
/* "120+35*2" -> 190. Returns NaN for anything incomplete or invalid. No eval. */
export function evalAmount(input) {
  const s = String(input ?? '').replace(/[,\s₹]/g, '').replace(/[×xX]/g, '*').replace(/÷/g, '/').replace(/−/g, '-');
  const tokens = s.match(/\d+(\.\d*)?|\.\d+|[-+*/()]/g) || [];
  if (!s || tokens.join('') !== s) return NaN;
  let i = 0;
  const factor = () => {
    const t = tokens[i++];
    if (t === '-') return -factor();
    if (t === '(') { const v = expr(); return tokens[i++] === ')' ? v : NaN; }
    return /\d/.test(t || '') ? Number(t) : NaN;
  };
  const term = () => { let v = factor(); while (tokens[i] === '*' || tokens[i] === '/') v = tokens[i++] === '*' ? v * factor() : v / factor(); return v; };
  const expr = () => { let v = term(); while (tokens[i] === '+' || tokens[i] === '-') v = tokens[i++] === '+' ? v + term() : v - term(); return v; };
  const result = expr();
  return i === tokens.length && Number.isFinite(result) ? Math.round(result * 100) / 100 : NaN;
}
export const splitItems = note => String(note || '').split(',').map(s => s.trim()).filter(Boolean);
/* Equal shares that add back to the total exactly, to the paisa. */
export function splitEqually(total, count) {
  const cents = Math.round(total * 100), base = Math.floor(cents / count);
  return Array.from({ length: count }, (_, i) => (base + (i < cents - base * count ? 1 : 0)) / 100);
}
