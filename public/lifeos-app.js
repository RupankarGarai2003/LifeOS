import { initializeApp } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js';
import { getAuth, onAuthStateChanged, createUserWithEmailAndPassword, signInWithEmailAndPassword, GoogleAuthProvider, signInWithPopup, sendPasswordResetEmail, signOut } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js';
import { getFirestore, doc, getDoc, setDoc, onSnapshot, serverTimestamp } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js';
import { dkey, toDate, addDays, todayKey, nextDue, ensureRecurring, localClassify, REPEATS, canonicalTransactionType, isValidDateKey, selectDueTasks, todayDueCount, groupExpensesByItem, FALLBACK_BASE, CATEGORY_NAME_MAX, defaultCategories, cleanCategories, resolveCategory, pickCategory, mentionedCategory, categoryUsage, addCategory, editCategory, deleteCategory, evalAmount, splitItems, splitEqually } from '/lifeos-logic.js?v=20270105';

const firebaseConfig = window.__LIFEOS_FIREBASE_CONFIG__;
if (!firebaseConfig?.apiKey || !firebaseConfig?.projectId) {
  throw new Error('Firebase config missing. Copy .env.example to .env.local and add your Firebase web app values.');
}
const firebaseApp = initializeApp(firebaseConfig);
const auth = getAuth(firebaseApp);
const db = getFirestore(firebaseApp);

/* LIFEOS — Dashboard · Todo · Finance */
(() => {
'use strict';
const KEY = 'lifeos.v2', LEGACY_KEY = 'lifeos.v1', OWNER_KEY = 'lifeos.owner';
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-3);
const today = todayKey;
const yesterday = () => addDays(today(), -1);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtDay = k => toDate(k).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
const money = n => new Intl.NumberFormat('en-IN', { style: 'currency', currency: state.settings.currency || 'INR', minimumFractionDigits: 0, maximumFractionDigits: 2 }).format(Number(n) || 0);
const PRIORITY_RANK = { High: 0, Medium: 1, Low: 2 };
const dueLabel = k => !k ? 'No date' : k === today() ? 'Today' : k === yesterday() ? 'Yesterday' : k === addDays(today(), 1) ? 'Tomorrow' : fmtDay(k);
const greeting = () => { const h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'; };

/* ---------- state ---------- */
const seed = () => ({ version: 2, settings: { theme: 'light', currency: 'INR', dailyLimit: 0, categories: defaultCategories() }, tasks: [], transactions: [] });
const DEFAULT_ACCOUNTS = ['Cash', 'UPI', 'Bank', 'Card'];
function cleanAccount(value) { const name = String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, 20); return name in {} ? '' : name; }
function normalize(x) {
  const base = seed();
  if (!x || typeof x !== 'object' || Array.isArray(x)) return base;
  const normalizeRepeat = value => {
    const key = String(value ?? '').trim().toLowerCase().replace(/[\s_-]+/g, '');
    return ({ none: 'None', norepeat: 'None', daily: 'Daily', everyday: 'Daily', weekdays: 'Weekdays', weekly: 'Weekly', monthly: 'Monthly' })[key] || 'None';
  };
  const normalizePriority = value => ({ high: 'High', medium: 'Medium', normal: 'Medium', low: 'Low' })[String(value ?? '').trim().toLowerCase()] || 'Medium';
  const categories = cleanCategories(x.settings?.categories);
  const accounts = [];
  const adoptAccount = value => { const name = cleanAccount(value); if (name && !accounts.some(a => a.toLowerCase() === name.toLowerCase())) accounts.push(name); };
  (Array.isArray(x.settings?.accounts) && x.settings.accounts.length ? x.settings.accounts : DEFAULT_ACCOUNTS).forEach(adoptAccount);
  (Array.isArray(x.transactions) ? x.transactions : []).forEach(t => adoptAccount(t?.account));
  const tasks = (Array.isArray(x.tasks) ? x.tasks : []).filter(t => t && typeof t === 'object').map(t => {
    const repeat = normalizeRepeat(t.repeat);
    const due = isValidDateKey(t.due) ? t.due : '';
    const status = String(t.status ?? '').trim().toLowerCase();
    const done = typeof t.done === 'boolean' ? t.done : ['done', 'complete', 'completed'].includes(status);
    const completedAt = isValidDateKey(t.completedAt) ? t.completedAt : (done ? due : '');
    const id = String(t.id || uid());
    return {
      id, title: String(t.title || 'Untitled').slice(0, 140), due,
      priority: normalizePriority(t.priority), category: resolveCategory(categories.todo, 'todo', t.category),
      repeat, seriesId: repeat !== 'None' ? String(t.seriesId || `legacy-${id}`) : '', notes: String(t.notes || ''),
      done, completedAt, completedTs: String(t.completedTs || ''), createdAt: String(t.createdAt || '')
    };
  });
  const transactions = (Array.isArray(x.transactions) ? x.transactions : []).filter(t => t && typeof t === 'object').map(t => {
    const type = canonicalTransactionType(t.type), amount = Number(t.amount);
    if (!type || !Number.isFinite(amount) || amount <= 0 || !isValidDateKey(t.date)) return null;
    const rawCategory = String(t.category || 'Other');
    return { id: String(t.id || uid()), type, amount, category: resolveCategory(categories[type], type, rawCategory), date: t.date, note: String(t.note || ''), createdAt: String(t.createdAt || ''), account: accounts.find(a => a.toLowerCase() === cleanAccount(t.account).toLowerCase()) || '' };
  }).filter(Boolean);

  const monthlyBudgets = {};
  const rawBudgets = x.settings?.monthlyBudgets && typeof x.settings.monthlyBudgets === 'object' && !Array.isArray(x.settings.monthlyBudgets) ? x.settings.monthlyBudgets : {};
  Object.entries(rawBudgets).forEach(([month, entries]) => {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month) || !entries || typeof entries !== 'object' || Array.isArray(entries)) return;
    monthlyBudgets[month] = {};
    Object.entries(entries).forEach(([category, rawAmount]) => {
      const value = Number(rawAmount && typeof rawAmount === 'object' ? rawAmount.limit : rawAmount), canonical = resolveCategory(categories.expense, 'expense', category);
      if (!Number.isFinite(value) || value <= 0) return;
      monthlyBudgets[month][canonical] = Math.max(monthlyBudgets[month][canonical] || 0, value);
    });
  });
  // Import legacy un-dated budget arrays into the current month, merging rather
  // than skipping them when a newer monthly budget map already has other categories.
  const currentMonth = today().slice(0, 7);
  if (Array.isArray(x.budgets)) {
    monthlyBudgets[currentMonth] ||= {};
    x.budgets.forEach(item => {
      const category = resolveCategory(categories.expense, 'expense', item?.category), value = Number(item?.limit ?? item?.amount);
      if (Number.isFinite(value) && value > 0) monthlyBudgets[currentMonth][category] = Math.max(monthlyBudgets[currentMonth][category] || 0, value);
    });
    if (!Object.keys(monthlyBudgets[currentMonth]).length) delete monthlyBudgets[currentMonth];
  }
  let currency = String(x.settings?.currency || base.settings.currency).toUpperCase();
  try { new Intl.NumberFormat('en-IN', { style: 'currency', currency }); } catch { currency = 'INR'; }
  const dailyLimit = Number(x.settings?.dailyLimit);
  // Any category still in use gets listed, so it can be edited or deleted.
  const adopt = (type, name) => { if (!categories[type].some(c => c.name === name)) categories[type].push({ name, icon: '📌' }); };
  tasks.forEach(t => adopt('todo', t.category));
  transactions.forEach(t => adopt(t.type, t.category));
  Object.values(monthlyBudgets).forEach(month => Object.keys(month).forEach(name => adopt('expense', name)));
  return { version: 2, settings: { ...base.settings, ...(x.settings || {}), currency, theme: x.settings?.theme === 'dark' ? 'dark' : 'light', dailyLimit: Number.isFinite(dailyLimit) && dailyLimit > 0 ? dailyLimit : 0, monthlyBudgets, categories, accounts }, tasks, transactions };
}
function load() {
  try {
    const raw = localStorage.getItem(KEY) || localStorage.getItem(LEGACY_KEY);
    if (raw) return normalize(JSON.parse(raw));
  } catch (e) { console.warn('Could not read local data', e); }
  return seed();
}
let state = load();
let ui = { page: 'dashboard', todoTab: 'due', todoDay: today(), finDay: today(), todoPage: 1, finPage: 1, selectedTaskIds: new Set(), openBudgets: new Set(), budgetView: 'items', itemsAll: new Set(), editingBudget: '', catTab: 'todo', editingCat: '', finSearch: '', lastDay: today() };
const PAGE_SIZE = 10;
let currentUser = null, cloudTimer = null, cloudUnsub = null, authMode = 'signin', applyingCloud = false, lastSynced = '', pendingRemoteRender = false, authLoadSeq = 0, cloudWriteChain = Promise.resolve();
let lastSnapshot = null, aiServerOff = false;

const canon = v => JSON.stringify(v, (k, x) => x && typeof x === 'object' && !Array.isArray(x) ? Object.keys(x).sort().reduce((o, key) => { if (x[key] !== undefined) o[key] = x[key]; return o; }, {}) : x);
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); $('#save-status').textContent = currentUser ? 'Saving…' : 'Saved on this device'; }
  catch (e) { $('#save-status').textContent = 'Storage full — export a backup'; toast('Could not save: browser storage may be full'); }
  $('#task-nav-count').textContent = todayDueCount(state.tasks, today());
  queueCloudSave();
}
/* any change: roll recurring tasks forward, persist, redraw */
function commit() { ensureRecurring(state.tasks, today(), uid); save(); render(); }
const snapshot = (withCategories = false) => { lastSnapshot = JSON.stringify({ tasks: state.tasks, transactions: state.transactions, ...(withCategories ? { categories: state.settings.categories, monthlyBudgets: state.settings.monthlyBudgets || {} } : {}) }); };
function undo() { if (!lastSnapshot) return; const s = JSON.parse(lastSnapshot); state.tasks = s.tasks; state.transactions = s.transactions; if (s.categories) { state.settings.categories = s.categories; state.settings.monthlyBudgets = s.monthlyBudgets; } lastSnapshot = null; commit(); }

/* ---------- categories ---------- */
const catList = type => state.settings.categories[type];
const catNames = type => catList(type).map(c => c.name);
const expenseCat = value => resolveCategory(catList('expense'), 'expense', value);
const newCat = (type, value) => pickCategory(catList(type), type, value);
const catLabel = (type, name) => `${catList(type).find(c => c.name === name)?.icon || '📌'} ${name}`;
const catOpts = (type, sel) => catList(type).map(c => `<option value="${esc(c.name)}" ${c.name === sel ? 'selected' : ''}>${esc(`${c.icon} ${c.name}`)}</option>`).join('');

/* ---------- selectors ---------- */
const dayKey = which => isValidDateKey(which) ? which : (which === 'yesterday' ? yesterday() : today());
const incomplete = () => state.tasks.filter(t => !t.done);
const taskSort = (a, b) => (a.due || '9999').localeCompare(b.due || '9999') || (PRIORITY_RANK[a.priority] ?? 9) - (PRIORITY_RANK[b.priority] ?? 9) || a.title.localeCompare(b.title);
const doneOn = k => state.tasks.filter(t => t.done && t.completedAt === k).sort((a, b) => (b.completedTs || '').localeCompare(a.completedTs || ''));
const txOn = k => state.transactions.filter(t => t.date === k).sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
const sum = (list, type) => list.filter(t => canonicalTransactionType(t.type) === type).reduce((n, t) => n + Number(t.amount || 0), 0);
const spentOn = k => sum(txOn(k), 'expense');
function byCategory(list) {
  const m = {}; list.filter(t => canonicalTransactionType(t.type) === 'expense').forEach(t => { const category = expenseCat(t.category); m[category] = (m[category] || 0) + Number(t.amount || 0); });
  return Object.entries(m).sort((a, b) => b[1] - a[1]);
}

// Dashboard figures never reach back into the previous month.
const monthStart = k => k.slice(0, 7) + '-01';
const fromInMonth = (k, daysBack) => { const from = addDays(k, -daysBack); return from < monthStart(k) ? monthStart(k) : from; };
const spentYesterday = () => today() === monthStart(today()) ? 0 : spentOn(yesterday());
function cashflowChart(days = 14, end = today()) {
  const keys = Array.from({ length: days }, (_, i) => addDays(end, i - days + 1));
  const rows = keys.map(k => ({ key: k, label: toDate(k).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }), income: sum(txOn(k), 'income'), expense: sum(txOn(k), 'expense') }));
  const max = Math.max(1, ...rows.flatMap(r => [r.income, r.expense]));
  return `<div class="chart-legend"><span><i class="legend-dot income"></i>Income</span><span><i class="legend-dot expense"></i>Expense</span></div><div class="cashflow-chart" role="img" aria-label="Income and expenses, ${days} day${days === 1 ? '' : 's'}">${rows.map(r => `<div class="chart-day" title="${esc(fmtDay(r.key))} · Income ${esc(money(r.income))} · Expense ${esc(money(r.expense))}"><div class="chart-pair"><i class="chart-bar income" style="height:${Math.max(r.income ? 3 : 0, r.income / max * 100)}%"></i><i class="chart-bar expense" style="height:${Math.max(r.expense ? 3 : 0, r.expense / max * 100)}%"></i></div><small>${esc(r.label)}</small></div>`).join('')}</div>`;
}
const DONUT_PALETTE = ['#6658e8','#1ca77a','#e59b43','#df626b','#3995c8','#9b6bd3','#6b879e','#c47c55'];
function donutFromEntries(rows, { label = 'Total spent', aria = 'Distribution', maxLegend = 7, detail = false } = {}) {
  const total = rows.reduce((n, r) => n + r.value, 0), palette = DONUT_PALETTE;
  let cursor = 0;
  const stops = rows.map((r, i) => { const start = cursor; cursor += r.value / total * 100; return `${palette[i % palette.length]} ${start}% ${cursor}%`; });
  return `<div class="donut-layout"><div class="donut" style="background:conic-gradient(${stops.join(',')})" role="img" aria-label="${esc(aria)}"><div><strong>${money(total)}</strong><small>${esc(label)}</small></div></div><div class="donut-legend">${rows.slice(0, maxLegend).map((r, i) => `<div><span title="${esc(r.name)}"><i style="background:${palette[i % palette.length]}"></i>${esc(r.name)}${detail && r.sub ? `<em>${esc(r.sub)}</em>` : ''}</span><b>${Math.round(r.value / total * 100)}%</b></div>`).join('')}${rows.length > maxLegend ? `<small class="muted">+ ${rows.length - maxLegend} more</small>` : ''}</div></div>`;
}
function categoryDonut(list) {
  const cats = byCategory(list), total = cats.reduce((n, x) => n + x[1], 0);
  if (!total) return `<div class="chart-empty">No expenses recorded for this period yet.</div>`;
  return donutFromEntries(cats.map(([name, value]) => ({ name: catLabel('expense', name), value })), { aria: 'Expense category distribution' });
}
/* Item breakdown: "Chicken ×5 · ₹100 · 24%" with a donut, bars and every occurrence */
function itemBreakdown(expenses, categoryLabel = '', scope = 'month', limit = 6) {
  const all = groupExpensesByItem(expenses, categoryLabel), total = all.reduce((n, g) => n + g.total, 0);
  if (!total) return '<p>No spending to break down yet.</p>';
  const groups = [...all.filter(g => g.key), ...all.filter(g => !g.key)];   // "No description" goes last
  const colorOf = new Map(all.map((g, i) => [g.key, DONUT_PALETTE[i % DONUT_PALETTE.length]]));
  const showAll = ui.itemsAll.has(scope), shown = showAll ? groups : groups.slice(0, limit);
  const donut = all.length > 1 ? donutFromEntries(all.map(g => ({ name: g.label, value: g.total, sub: `×${g.count}` })), { aria: 'Spending by item', detail: true, maxLegend: 5 }) : '';
  const rows = shown.map(g => { const c = colorOf.get(g.key); return `<details class="item-row"><summary><div class="item-top"><span class="item-name"><i style="background:${c}"></i>${esc(g.label)}</span><span class="item-count">×${g.count}</span><b>${money(g.total)}</b><small class="item-pct">${Math.round(g.total / total * 1000) / 10}%</small></div></summary><div class="item-detail"><small>avg ${money(g.avg)} · last ${esc(fmtDay(g.last))}</small><ul class="item-dates">${g.entries.map(e => `<li><span>${esc(fmtDay(e.date))}${e.note ? ` · ${esc(e.note)}` : ''}</span><b>${money(e.amount)}</b><button class="icon-btn mini" type="button" data-act="edit-tx" data-id="${esc(e.id)}" title="Edit" aria-label="Edit">✎</button><button class="icon-btn mini danger" type="button" data-act="del-tx" data-id="${esc(e.id)}" title="Delete" aria-label="Delete">🗑</button></li>`).join('')}</ul></div></details>`; }).join('');
  const more = groups.length > limit ? `<button type="button" class="link-btn item-more" data-act="items-more" data-scope="${esc(scope)}">${showAll ? 'Show top ' + limit : `Show all ${groups.length} items`}</button>` : '';
  return `${donut}<div class="item-list">${rows}</div>${more}`;
}
function monthlyMetrics(month) {
  const tx = state.transactions.filter(t => t.date.slice(0, 7) === month);
  const income = sum(tx, 'income'), expense = sum(tx, 'expense');
  return { tx, income, expense, net: income - expense, savingsRate: income > 0 ? Math.round((income - expense) / income * 100) : null };
}
function progress() {
  const t0 = today(), done = doneOn(t0).length, left = selectDueTasks(state.tasks, t0, t0).length, total = done + left;
  return { done, left, total, pct: total ? Math.round(done / total * 100) : 0 };
}

/* ---------- AI: server model when configured, on-device classifier otherwise ---------- */
async function aiClassify(text) {
  const local = localClassify(text, today());
  local.category = mentionedCategory(catList('todo'), text) || newCat('todo', local.category);
  if (local.kind !== 'todo') local.txCategory = mentionedCategory(catList(local.kind), text) || newCat(local.kind, local.txCategory);
  if (!currentUser || aiServerOff) return local;
  let timer;
  try {
    const ctrl = new AbortController(); timer = setTimeout(() => ctrl.abort(), 7000);
    const token = await currentUser.getIdToken();
    const res = await fetch('/api/classify', { method: 'POST', signal: ctrl.signal, headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }, body: JSON.stringify({ text, today: today(), weekday: new Date().toLocaleDateString('en-US', { weekday: 'long' }), categories: { todo: catNames('todo'), expense: catNames('expense'), income: catNames('income') } }) });
    clearTimeout(timer);
    if (!res.ok) { if (res.status === 501 || res.status === 401) aiServerOff = true; return local; }
    const r = await res.json(), out = { ...local, source: 'ai' };
    if (['todo', 'expense', 'income'].includes(r.kind)) out.kind = r.kind; else return local;
    if (typeof r.title === 'string' && r.title.trim()) { out.todoTitle = r.title.trim().slice(0, 140); out.txNote = out.todoTitle; }
    if (Number(r.amount) > 0) out.amount = Number(r.amount);
    if (typeof r.category === 'string' && r.category.trim()) {
      const match = resolveCategory(catList(out.kind), out.kind, r.category);
      if (catNames(out.kind).includes(match)) out[out.kind === 'todo' ? 'category' : 'txCategory'] = match;
    }
    if (isValidDateKey(r.due)) out.due = r.due;
    if (REPEATS.includes(r.repeat)) out.repeat = r.repeat;
    if (['High', 'Medium', 'Low'].includes(r.priority)) out.priority = r.priority;
    return out;
  } catch (e) { clearTimeout(timer); return local; }
}
function makeTask(o) {
  const repeat = REPEATS.includes(o.repeat) ? o.repeat : 'None';
  return { id: uid(), title: String(o.title || 'Untitled').trim().slice(0, 140), due: isValidDateKey(o.due) ? o.due : today(), priority: ['High', 'Medium', 'Low'].includes(o.priority) ? o.priority : 'Medium', category: newCat('todo', o.category), repeat, seriesId: repeat !== 'None' ? uid() : '', notes: o.notes || '', done: false, completedAt: '', completedTs: '', createdAt: new Date().toISOString() };
}
/* ---------- accounts ---------- */
const accounts = () => state.settings.accounts?.length ? state.settings.accounts : DEFAULT_ACCOUNTS;
const lastAccount = () => state.transactions.findLast(t => t.account)?.account || accounts()[0];
const mentionedAccount = text => accounts().find(a => ` ${text.toLowerCase()} `.includes(` ${a.toLowerCase()} `)) || [(/\bcash\b/i.test(text) ? 'Cash' : /\b(upi|g ?pay|phone ?pe|paytm)\b/i.test(text) ? 'UPI' : /\b(credit|debit) card\b|\bby card\b/i.test(text) ? 'Card' : /\bbank\b/i.test(text) ? 'Bank' : '')].find(a => accounts().includes(a)) || '';
const accountOpts = sel => accounts().map(a => `<option ${a === sel ? 'selected' : ''}>${esc(a)}</option>`).join('');
const accountNet = a => state.transactions.filter(t => t.account === a && t.date <= today()).reduce((n, t) => n + (t.type === 'income' ? t.amount : -t.amount), 0);
const accountBalance = a => Math.round(((Number(state.settings.openingBalances?.[a]) || 0) + accountNet(a)) * 100) / 100;
function accountsPanel() {
  const unassigned = state.transactions.filter(t => !t.account).length;
  return `<section class="panel account-panel"><div class="panel-head"><div><div class="panel-title">Account balances</div><small class="muted">As of today${unassigned ? ` · ${unassigned} older entries have no account (edit them to add one)` : ''}</small></div><button class="link-btn" type="button" data-act="set-balances">Set balances</button></div><div class="grid stats-grid">${accounts().map(a => stat(esc(a), money(accountBalance(a)), 'Current balance', accountBalance(a) < 0 ? 'bad' : '')).join('')}</div></section>`;
}
function balancesModal() {
  openModal(`<form id="balances-form"><h2>Set balances</h2><p class="muted">Enter what each account holds right now. For a card with money due, use a minus sign.</p>${accounts().map(a => `<label>${esc(a)}<input class="field" type="number" step="0.01" name="${esc(a)}" value="${accountBalance(a)}"></label>`).join('')}<div class="modal-actions"><button type="button" class="secondary-btn" data-act="close-modal">Cancel</button><button class="primary-btn" type="submit">Save balances</button></div></form>`);
}
function makeTx(o) {
  const type = canonicalTransactionType(o.type), amount = Number(o.amount);
  if (!type || !Number.isFinite(amount) || amount <= 0) throw new Error('Invalid transaction type or amount');
  const date = isValidDateKey(o.date) ? o.date : today();
  const category = newCat(type, o.category);
  return { id: uid(), type, amount, category, date, note: o.note || '', account: accounts().includes(o.account) ? o.account : '', createdAt: new Date().toISOString() };
}
/* route a free-text entry into Todo or Finance */
function applySmart(r, raw, force) {
  const kind = force || r.kind;
  snapshot();
  if (kind === 'todo') {
    state.tasks.push(makeTask({ title: r.todoTitle || raw, due: r.due, priority: r.priority, category: r.category, repeat: r.repeat }));
    commit();
    const extra = [dueLabel(r.due || today()), r.category, r.repeat !== 'None' ? '↻ ' + r.repeat.toLowerCase() : ''].filter(Boolean).join(' · ');
    toast(`Added to Todo · ${extra}`, { undo: true, alt: r.amount > 0 ? { label: 'Make it an expense', run: () => { undo(); applySmart(r, raw, 'expense'); } } : null });
  } else {
    if (!(r.amount > 0)) { lastSnapshot = null; toast('Couldn’t find an amount — try “spent 250 on lunch”'); return; }
    const type = kind === 'income' ? 'income' : 'expense';
    ui.finPage = 1;
    state.transactions.push(makeTx({ type, amount: r.amount, category: r.kind === type ? r.txCategory : mentionedCategory(catList(type), raw) || (type === 'income' ? 'Other' : localClassify(raw).txCategory), note: r.txNote, date: r.due || today(), account: mentionedAccount(raw) || lastAccount() }));
    commit();
    toast(`Added to Finance · ${type === 'income' ? '+' : '−'}${money(r.amount)} · ${state.transactions.at(-1).category} · ${state.transactions.at(-1).account}`, { undo: true, alt: { label: 'Make it a task', run: () => { undo(); applySmart(r, raw, 'todo'); } } });
  }
}

/* ---------- toast / modal ---------- */
function toast(msg, opt = {}) {
  const el = document.createElement('div'); el.className = 'toast';
  el.append(Object.assign(document.createElement('span'), { textContent: msg }));
  const done = () => el.remove();
  if (opt.undo) { const b = document.createElement('button'); b.textContent = 'Undo'; b.onclick = () => { done(); undo(); }; el.append(b); }
  if (opt.alt) { const b = document.createElement('button'); b.textContent = opt.alt.label; b.onclick = () => { done(); opt.alt.run(); }; el.append(b); }
  while ($('#toasts').children.length >= 2) $('#toasts').firstChild.remove();
  $('#toasts').append(el); setTimeout(done, opt.undo ? 7000 : 3200);
}
function openModal(html) { $('#modal').innerHTML = html; $('#modal-backdrop').hidden = false; setTimeout(() => $('#modal input,#modal select')?.focus(), 30); }
function closeModal() { $('#modal-backdrop').hidden = true; $('#modal').innerHTML = ''; if (pendingRemoteRender) { pendingRemoteRender = false; render(); } }
const OPTION_ICONS = {
  Work:'💼', Personal:'👤', Health:'❤️', Finance:'💰', Learning:'📚', Home:'🏠', Errands:'🛒', Social:'👥',
  Food:'🍽️', Groceries:'🥦', Transport:'🚗', Bills:'🧾', Essential:'📌', Housing:'🏡', Shopping:'🛍️', Entertainment:'🎬',
  Education:'🎓', 'Personal care':'🧴', Gifts:'🎁', Other:'📦', Salary:'💵', Freelance:'💻', Bonus:'🎉', Refund:'↩️', Gift:'🎁',
  None:'⏸️', 'No repeat':'⏸️', Daily:'📅', Weekdays:'🗓️', Weekly:'🔁', Monthly:'📆', High:'🔴', Medium:'🟠', Low:'🟢',
  Expense:'📉', Income:'📈', 'Auto (AI)':'✨'
};
const optionLabel = v => `${OPTION_ICONS[v] || '📌'} ${v}`;
const opts = (list, sel) => list.map(v => `<option value="${esc(v)}" ${v === sel ? 'selected' : ''}>${esc(optionLabel(v))}</option>`).join('');

/* ---------- amount fields with live calculator ---------- */
const calcInput = (name, value = '', attrs = '') => `<input class="field calc" name="${name}" type="text" inputmode="decimal" autocomplete="off" value="${esc(value)}" ${attrs}>`;
// Phone number pads have no operator keys, so offer them as buttons.
const calcKeys = () => `<div class="calc-keys">${['+', '−', '×', '÷'].map(k => `<button type="button" data-act="calc-key" data-key="${k}">${k}</button>`).join('')}<output class="calc-result" aria-live="polite"></output></div>`;
function refreshCalc(form) {
  const total = form.elements.amount, out = $('.calc-result', form);
  const value = evalAmount(total.value), isSum = /[-+*/×÷−xX(]/.test(total.value);
  const rows = $$('.tx-item input', form);
  out.textContent = isSum ? (Number.isFinite(value) ? `= ${money(value)}` : 'Finish the calculation') : '';
  if (!rows.length) return;
  rows.forEach(r => { const v = evalAmount(r.value); r.nextElementSibling.textContent = /[-+*/×÷−xX(]/.test(r.value) && Number.isFinite(v) ? `= ${money(v)}` : ''; });
  const sumItems = Math.round(rows.reduce((n, r) => n + (evalAmount(r.value) || 0), 0) * 100) / 100;
  const left = Math.round((value - sumItems) * 100) / 100;
  $('#tx-items-total', form).textContent = `Items total ${money(sumItems)}${Number.isFinite(left) && left ? ` · ${money(Math.abs(left))} ${left > 0 ? 'left to assign' : 'over the total'}` : ''}`;
}
// A category you used for this item before wins over the keyword guess.
function itemCategory(type, name) {
  const last = lastTxWithNote(name);
  if (last?.type === type) return last.category;
  return mentionedCategory(catList(type), name) || newCat(type, localClassify(type === 'income' ? `received 1 ${name}` : `spent 1 on ${name}`, today()).txCategory);
}
function renderItems(form) {
  const items = splitItems(form.elements.note.value), box = $('#tx-items');
  const type = form.elements.type.value === 'income' ? 'income' : 'expense';
  const old = $$('.tx-item', box).map(el => { const s = $('select', el); return [el.dataset.name, $('input', el).value, s.dataset.picked && el.dataset.type === type ? s.value : '']; });
  const many = items.length > 1;
  // keep typed amounts while the description is being edited
  box.innerHTML = !many ? '' : items.map((name, i) => {
    const kept = old.find(o => o[0] === name) || (old.length === items.length ? old[i] : null);
    const picked = kept?.[2] || '';
    return `<div class="tx-item" data-name="${esc(name)}" data-type="${type}"><label>${esc(name)}${calcInput('item', kept?.[1] || '', 'required placeholder="Amount"')}<small></small></label><select class="field" name="itemCategory" aria-label="Category for ${esc(name)}" ${picked ? 'data-picked="1"' : ''}>${catOpts(type, picked || itemCategory(type, name))}</select></div>`;
  }).join('') + `<div class="tx-items-foot"><output id="tx-items-total"></output><button type="button" class="link-btn" data-act="split-items">Split total equally</button></div>`;
  form.elements.amount.required = !many;
  $('#tx-category-wrap').hidden = many; // each item has its own category
  $('#tx-amount-label').textContent = many ? 'Total bill (optional)' : 'Amount';
  refreshCalc(form);
}

/* ---------- shared UI pieces ---------- */
function head(title, sub, actions = '') { return `<div class="page-head"><div><div class="eyebrow">${esc(fmtDay(today()).toUpperCase())}</div><h1>${title}</h1><p>${sub}</p></div><div class="head-actions">${actions}</div></div>`; }
function stat(label, value, foot, tone = '') { return `<div class="stat-card ${tone}"><div class="stat-top">${label}</div><div class="stat-value">${value}</div><div class="stat-foot">${foot}</div></div>`; }
function pager(scope, day) {
  const k = dayKey(day), prev = addDays(k, -1), next = addDays(k, 1), isToday = k === today();
  return `<div class="pager" role="group" aria-label="Choose date">
    <button class="pg-arrow" data-act="pager" data-scope="${scope}" data-day="${prev}" aria-label="Previous day">‹</button>
    <label class="pg-tab on"><b>${isToday ? 'Today' : esc(fmtDay(k))}</b><small><input aria-label="Select date" type="date" class="date-pager" data-scope="${scope}" value="${esc(k)}"></small></label>
    <button class="pg-arrow" data-act="pager" data-scope="${scope}" data-day="${next}" aria-label="Next day">›</button>
    ${!isToday ? `<button class="pg-arrow pg-shortcut pg-today-shortcut" data-act="pager" data-scope="${scope}" data-day="${today()}">Today</button>` : ''}
    ${scope === 'todo' ? `<button class="pg-arrow pg-shortcut" data-act="pager" data-scope="todo" data-day="${addDays(today(), 1)}" ${k === addDays(today(), 1) ? 'aria-current="date"' : ''}>Tomorrow</button><button class="pg-arrow pg-shortcut" data-act="pager" data-scope="todo" data-day="${addDays(today(), 2)}" ${k === addDays(today(), 2) ? 'aria-current="date"' : ''}>Next day</button>` : ''}
  </div>`;
}
function listPagination(scope, page, total) {
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const current = Math.min(Math.max(1, page), pages);
  const start = total ? (current - 1) * PAGE_SIZE + 1 : 0, end = Math.min(current * PAGE_SIZE, total);
  return `<div class="list-pagination"><small>Showing ${start}–${end} of ${total}</small><div class="page-buttons"><button class="secondary-btn compact" data-act="list-page" data-scope="${scope}" data-page="${current - 1}" ${current <= 1 ? 'disabled' : ''}>Previous</button><span>Page ${current} of ${pages}</span><button class="secondary-btn compact" data-act="list-page" data-scope="${scope}" data-page="${current + 1}" ${current >= pages ? 'disabled' : ''}>Next</button></div></div>`;
}
function taskRow(t, selectable = false) {
  const over = !t.done && t.due && t.due < today();
  return `<div class="task-row ${t.done ? 'is-done' : ''}">${selectable ? `<input class="select-task" type="checkbox" data-act="select-task" data-id="${esc(t.id)}" ${ui.selectedTaskIds.has(t.id) ? 'checked' : ''} aria-label="Select ${esc(t.title)}">` : ''}<input class="task-check" type="checkbox" data-act="toggle" data-id="${esc(t.id)}" ${t.done ? 'checked' : ''} aria-label="Mark ${t.done ? 'not done' : 'done'}">
    <div class="task-info"><div class="task-name">${esc(t.title)}</div><div class="task-meta"><span class="cat">${esc(catLabel('todo', t.category))}</span><span class="${over ? 'late' : ''}">${t.done ? '✓ ' + esc(dueLabel(t.completedAt)) : (over ? 'Overdue · ' : '') + esc(dueLabel(t.due))}</span>${t.repeat !== 'None' ? `<span class="rep">↻ ${esc(t.repeat)}</span>` : ''}${t.notes ? `<span title="${esc(t.notes)}">✎ note</span>` : ''}</div></div>
    <span class="priority ${t.priority}">${t.priority}</span>
    <button class="icon-btn" data-act="edit-task" data-id="${esc(t.id)}" title="Edit" aria-label="Edit task">✎</button><button class="icon-btn danger" data-act="del-task" data-id="${esc(t.id)}" title="Delete" aria-label="Delete task">🗑</button></div>`;
}
const group = (title, list, tone = '') => list.length ? `<div class="group ${tone}"><div class="group-title">${title} <b>${list.length}</b></div>${list.map(taskRow).join('')}</div>` : '';
const empty = (icon, title, sub) => `<div class="empty"><div class="empty-icon">${icon}</div><strong>${title}</strong><p>${sub}</p></div>`;
function txRow(t) {
  return `<div class="tx-row"><div class="tx-dot ${t.type}">${t.type === 'income' ? '↓' : '↑'}</div><div class="task-info"><div class="task-name">${esc(t.note || t.category)}</div><div class="task-meta"><span class="cat">${esc(catLabel(t.type, t.category))}</span>${t.account ? `<span>${esc(t.account)}</span>` : ''}</div></div>
    <div class="tx-amt ${t.type}">${t.type === 'income' ? '+' : '−'}${money(t.amount)}</div><button class="icon-btn" data-act="repeat-tx" data-id="${esc(t.id)}" title="Add again today" aria-label="Add again today">↻</button><button class="icon-btn" data-act="edit-tx" data-id="${esc(t.id)}" title="Edit" aria-label="Edit">✎</button><button class="icon-btn danger" data-act="del-tx" data-id="${esc(t.id)}" title="Delete" aria-label="Delete">🗑</button></div>`;
}

/* ---------- Dashboard ---------- */
function insights() {
  const out = [], t0 = today(), inc = incomplete(), over = inc.filter(t => t.due && t.due < t0).sort(taskSort);
  if (over.length) out.push({ tone: 'warn', title: `${over.length} overdue task${over.length > 1 ? 's' : ''}`, body: `Start with “${over[0].title}” — waiting since ${fmtDay(over[0].due)}. Overdue tasks stay in Due until you finish them.` });
  const high = inc.filter(t => t.priority === 'High' && (!t.due || t.due === t0));
  if (high.length) out.push({ tone: 'warn', title: 'High-priority work today', body: `“${high[0].title}”${high.length > 1 ? ` and ${high.length - 1} more` : ''} should come first.` });
  const sT = spentOn(t0), sY = spentYesterday(), lim = state.settings.dailyLimit;
  if (lim > 0 && sT > lim) out.push({ tone: 'bad', title: 'Over your daily limit', body: `You have spent ${money(sT)} against a limit of ${money(lim)}.` });
  else if (lim > 0 && sT > lim * 0.8) out.push({ tone: 'warn', title: 'Close to your daily limit', body: `${money(lim - sT)} left of ${money(lim)} today.` });
  if (sY > 0 && sT > sY * 1.2 && sT > 0) out.push({ tone: 'warn', title: 'Spending is up on yesterday', body: `${money(sT)} today vs ${money(sY)} yesterday (+${Math.round((sT / sY - 1) * 100)}%).` });
  else if (sY > 0 && sT < sY * 0.8) out.push({ tone: 'good', title: 'Spending is lower than yesterday', body: `${money(sT)} today vs ${money(sY)} yesterday.` });
  const top = byCategory(txOn(t0))[0]; if (top && sT > 0) out.push({ tone: 'info', title: `Biggest category today: ${top[0]}`, body: `${money(top[1])} — ${Math.round(top[1] / sT * 100)}% of today’s spending.` });
  const pr = progress(); if (pr.total && pr.pct === 100) out.push({ tone: 'good', title: 'Everything due is done', body: 'Nice — nothing left on today’s list.' });
  if (!out.length) out.push({ tone: 'info', title: 'You are all set', body: 'Type something like “spent 250 on lunch” or “call dentist tomorrow” in the bar above — AI files it in the right place.' });
  return out.slice(0, 4);
}
function buildCoachSummary() {
  const t0 = today(), month = t0.slice(0, 7), prevMonthDate = toDate(month + '-01');
  prevMonthDate.setMonth(prevMonthDate.getMonth() - 1);
  const prevMonth = prevMonthDate.getFullYear() + '-' + String(prevMonthDate.getMonth() + 1).padStart(2, '0');
  const current = monthlyMetrics(month), previous = monthlyMetrics(prevMonth);
  const last7 = state.transactions.filter(t => t.date >= fromInMonth(t0, 6) && t.date <= t0);
  const last30 = state.transactions.filter(t => t.date >= monthStart(t0) && t.date <= t0);
  const overdue = incomplete().filter(t => t.due && t.due < t0);
  const dueToday = selectDueTasks(state.tasks, t0, t0);
  const completed30 = state.tasks.filter(t => t.done && t.completedAt >= addDays(t0, -29)).length;
  const categorySpend = byCategory(last30).slice(0, 6).map(([category, amount]) => ({ category, amount: Math.round(amount * 100) / 100 }));
  return {
    currency: state.settings.currency || 'INR', period: month,
    finance: { monthIncome: current.income, monthExpense: current.expense, monthNet: current.net, previousMonthIncome: previous.income, previousMonthExpense: previous.expense,
      last7DayExpense: sum(last7, 'expense'), last30DayExpense: sum(last30, 'expense'), categorySpend },
    tasks: { overdue: overdue.length, dueToday: dueToday.length, open: incomplete().length, completedLast30Days: completed30,
      highPriorityOpen: incomplete().filter(t => t.priority === 'High').length,
      categories: Object.entries(incomplete().reduce((a, t) => (a[t.category] = (a[t.category] || 0) + 1, a), {})).map(([category, count]) => ({ category, count })) }
  };
}
function localCoachAdvice(summary) {
  const f = summary.finance, t = summary.tasks, out = [];
  if (t.overdue) out.push({ title: 'Clear the overdue queue', body: `You have ${t.overdue} overdue task${t.overdue === 1 ? '' : 's'}. Pick one small overdue item and either finish it or reschedule it today.`, priority: 'high' });
  if (t.highPriorityOpen > 0) out.push({ title: 'Protect time for high-priority work', body: `${t.highPriorityOpen} high-priority task${t.highPriorityOpen === 1 ? ' is' : 's are'} still open. Put the most important one into your next focused work block.`, priority: 'high' });
  if (f.monthExpense > 0 && f.monthIncome > 0) {
    const rate = Math.round((f.monthIncome - f.monthExpense) / f.monthIncome * 100);
    if (rate < 20) out.push({ title: 'Increase your savings buffer', body: `Your current-month savings rate is ${rate}%. Review the largest spending category and set a realistic cap for the rest of the month.`, priority: 'medium' });
    else out.push({ title: 'Keep your savings momentum', body: `Your current-month savings rate is ${rate}%. Keep tracking the largest categories so this positive balance is sustained.`, priority: 'low' });
  }
  if (f.previousMonthExpense > 0 && f.monthExpense > f.previousMonthExpense * 1.15) out.push({ title: 'Review the month-on-month increase', body: `Expenses are ${Math.round((f.monthExpense / f.previousMonthExpense - 1) * 100)}% higher than last month so far. Check whether this is due to timing or a recurring cost.`, priority: 'medium' });
  if (f.categorySpend.length) { const top = f.categorySpend[0]; out.push({ title: `Watch ${top.category} spending`, body: `${summary.currency} ${top.amount.toLocaleString('en-IN')} was spent in ${top.category} this month. Consider a weekly limit if this category is flexible.`, priority: 'medium' }); }
  if (!out.length) out.push({ title: 'Build a useful baseline', body: 'Add a few tasks and transactions. LIFEOS can then spot spending patterns, workload pressure and practical next steps from your own activity.', priority: 'low' });
  return out.slice(0, 4);
}
function coachPanel() {
  const s = buildCoachSummary(), advice = localCoachAdvice(s);
  return `<section class="panel coach-panel" id="coach-panel"><div class="panel-head"><div><div class="panel-title">✦ LIFEOS AI Coach</div><small class="muted">Personalized suggestions from your tasks and transaction trends</small></div><button class="primary-btn compact" type="button" data-act="analyze-data">Analyze my data</button></div><div id="coach-results"><div class="coach-grid">${advice.map((a, i) => `<article class="coach-tip ${a.priority}"><span class="coach-number">0${i + 1}</span><div><strong>${esc(a.title)}</strong><p>${esc(a.body)}</p></div></article>`).join('')}</div><small class="muted coach-foot">Quick insights are calculated from your saved data on this device. Select Analyze my data for a deeper AI review when server AI is configured.</small></div></section>`;
}

/* ---------- calendar ---------- */
const signed = t => `${t.type === 'income' ? '+' : '−'}${money(t.amount)}`;
function shiftCalendar(step) {
  if (ui.calView !== 'month') return addDays(ui.calDay || today(), step * (ui.calView === 'week' ? 7 : 1));
  const d = toDate(monthStart(ui.calDay || today())); d.setMonth(d.getMonth() + step); return dkey(d);
}
function calendarCell(k, week) {
  const list = txOn(k), out = sum(list, 'expense'), inc = sum(list, 'income');
  const lines = week ? list.map(t => `<small class="${t.type}">${signed(t)}</small>`).join('') : `${inc ? `<small class="income">+${money(inc)}</small>` : ''}${out ? `<small class="expense">−${money(out)}</small>` : ''}`;
  return `<button type="button" class="cal-cell ${k === today() ? 'is-today' : ''}" data-act="cal-open" data-day="${k}" title="${esc(list.map(signed).join('\n') || 'No transactions')}" aria-label="${esc(fmtDay(k))}: ${esc(list.map(signed).join(', ') || 'no transactions')}"><b>${Number(k.slice(8))}</b>${lines}</button>`;
}
function calendarPanel() {
  const view = ui.calView || 'month', k = ui.calDay || today(), weekday = d => (toDate(d).getDay() + 6) % 7;
  let title = fmtDay(k), body;
  if (view === 'day') body = txOn(k).map(txRow).join('') || empty('₹', 'No transactions', 'Nothing recorded on this day.');
  else {
    const first = view === 'week' ? addDays(k, -weekday(k)) : monthStart(k), keys = [];
    for (let d = first; view === 'week' ? keys.length < 7 : d.slice(0, 7) === k.slice(0, 7); d = addDays(d, 1)) keys.push(d);
    title = view === 'week' ? `${fmtDay(keys[0])} – ${fmtDay(keys[6])}` : toDate(k).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
    body = `<div class="cal-grid">${['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(d => `<span class="cal-head">${d}</span>`).join('')}${'<span></span>'.repeat(weekday(first))}${keys.map(d => calendarCell(d, view === 'week')).join('')}</div>`;
  }
  return `<section class="panel calendar-panel"><div class="panel-head"><div class="panel-title">Calendar</div><div class="item-tabs">${['month', 'week', 'day'].map(v => `<button type="button" class="${v === view ? 'on' : ''}" data-act="cal-view" data-view="${v}">${v[0].toUpperCase() + v.slice(1)}</button>`).join('')}</div></div>
    <div class="cal-nav"><button type="button" class="secondary-btn compact" data-act="cal-step" data-step="-1" aria-label="Previous ${view}">‹</button><strong>${esc(title)}</strong><button type="button" class="secondary-btn compact" data-act="cal-step" data-step="1" aria-label="Next ${view}">›</button><button type="button" class="link-btn" data-act="cal-today">Today</button></div>${body}</section>`;
}

function dashboard() {
  const t0 = today(), inc = incomplete(), over = inc.filter(t => t.due && t.due < t0), dueNow = selectDueTasks(state.tasks, t0, t0).sort(taskSort);
  const pr = progress(), sT = spentOn(t0), sY = spentYesterday(), lim = state.settings.dailyLimit, max = Math.max(sT, sY, 1);
  const delta = sY ? Math.round((sT / sY - 1) * 100) : null;
  return head(greeting() + '.', 'Your day at a glance — tasks, cash flow and useful trends.', `<button class="secondary-btn" data-act="go" data-page="finance">＋ Spending</button><button class="primary-btn" data-act="go" data-page="todo">＋ Task</button>`)
  + `<div class="grid stats-grid">
    ${stat('Due now', dueNow.length, over.length ? `${over.length} overdue` : 'Nothing overdue', over.length ? 'warn' : '')}
    ${stat('Done today', pr.done, `${doneOn(yesterday()).length} done yesterday`, 'good')}
    ${stat('Spent today', money(sT), delta === null ? (t0 === monthStart(t0) ? 'First day of the month' : 'No spending yesterday') : `${delta >= 0 ? '▲' : '▼'} ${Math.abs(delta)}% vs yesterday`, lim && sT > lim ? 'bad' : '')}
    ${stat('Income today', money(sum(txOn(t0), 'income')), `Net ${money(sum(txOn(t0), 'income') - sT)}`)}</div>
  <div class="grid stats-grid three">${stat('Income this month', money(state.transactions.filter(t => canonicalTransactionType(t.type) === 'income' && t.date.slice(0,7) === t0.slice(0,7)).reduce((n,t)=>n+t.amount,0)), 'Month to date', 'good')}${stat('Spent · last 7 days', money(state.transactions.filter(t => canonicalTransactionType(t.type) === 'expense' && t.date >= fromInMonth(t0, 6) && t.date <= t0).reduce((n,t)=>n+t.amount,0)), 'Within this month')}${stat('Spent this month', money(state.transactions.filter(t => canonicalTransactionType(t.type) === 'expense' && t.date.slice(0,7) === t0.slice(0,7)).reduce((n,t)=>n+t.amount,0)), 'Month to date')}</div>
  ${calendarPanel()}
  ${coachPanel()}
  <section class="panel recent-transactions"><div class="panel-head"><div><div class="panel-title">Recent transactions</div><small class="muted">Latest income and expenses this month</small></div><button class="link-btn" data-act="go" data-page="finance">View all transactions →</button></div>
    ${state.transactions.filter(t => t.date.slice(0, 7) === t0.slice(0, 7)).sort((a,b) => String(b.date).localeCompare(String(a.date)) || String(b.createdAt || '').localeCompare(String(a.createdAt || ''))).slice(0,6).map(t => `<div class="tx-row"><div class="tx-dot ${t.type}">${t.type === 'income' ? '↓' : '↑'}</div><div class="task-info"><div class="task-name">${esc(t.note || t.category)}</div><div class="task-meta"><span class="cat">${esc(catLabel(t.type, t.category))}</span>${t.account ? `<span>${esc(t.account)}</span>` : ''}<span>${esc(fmtDay(t.date))}</span></div></div><div class="tx-amt ${t.type}">${t.type === 'income' ? '+' : '−'}${money(t.amount)}</div><button class="icon-btn mini" type="button" data-act="edit-tx" data-id="${esc(t.id)}" title="Edit" aria-label="Edit">✎</button></div>`).join('') || empty('₹','No transactions yet','Nothing recorded this month yet.')}
  </section>
  <div class="grid analytics-grid"><section class="panel chart-panel"><div class="panel-head"><div><div class="panel-title">Cash flow this month</div><small class="muted">Daily income compared with expenses</small></div><button class="link-btn" data-act="go" data-page="finance">Finance →</button></div>${cashflowChart(Math.min(14, Number(t0.slice(8))))}</section><section class="panel chart-panel"><div class="panel-title">This month · expense mix</div><small class="muted">Where your money is going</small>${categoryDonut(state.transactions.filter(t => t.date.slice(0, 7) === t0.slice(0, 7)))}</section></div>
  <div class="grid dash-grid"><div>
    <section class="panel"><div class="panel-head"><div class="panel-title">Today’s priorities</div><button class="link-btn" data-act="go" data-page="todo">Open Todo →</button></div>
      ${dueNow.length ? dueNow.slice(0, 6).map(taskRow).join('') + (dueNow.length > 6 ? `<p class="more">+ ${dueNow.length - 6} more in Todo</p>` : '') : empty('✓', 'Nothing due', 'Add a task above, or enjoy the clear list.')}</section>
</div>
  <div>
    <section class="panel center"><div class="panel-title left">Today’s progress</div><div class="ring" style="--p:${pr.pct}"><div><strong>${pr.pct}%</strong><small>${pr.done}/${pr.total || 0} done</small></div></div></section>
    <section class="panel" ${t0 === monthStart(t0) ? 'hidden' : ''}><div class="panel-title">Today vs yesterday</div>
      ${[['Today', sT], ['Yesterday', sY]].map(([l, v]) => `<div class="cmp"><span>${l}</span><div class="bar"><i style="width:${v / max * 100}%"></i></div><b>${money(v)}</b></div>`).join('')}
      ${lim > 0 ? `<div class="limit"><div class="bar ${sT > lim ? 'over' : ''}"><i style="width:${Math.min(100, sT / lim * 100)}%"></i></div><small>${money(sT)} of ${money(lim)} daily limit</small></div>` : '<small class="muted">Set a daily limit in Finance to track it here.</small>'}</section>
    <section class="panel"><div class="panel-title">AI insights</div>${insights().map(i => `<article class="insight ${i.tone}"><strong>${esc(i.title)}</strong><p>${esc(i.body)}</p></article>`).join('')}</section></div></div>`;
}

/* ---------- Todo ---------- */
function todoPage() {
  const t0 = today(), day = ui.todoDay, k = dayKey(day), doneList = doneOn(k);
  const all = ui.todoTab === 'due' ? selectDueTasks(state.tasks, k, t0).sort(taskSort) : doneList;
  const pages = Math.max(1, Math.ceil(all.length / PAGE_SIZE)); ui.todoPage = Math.min(ui.todoPage, pages);
  const visible = all.slice((ui.todoPage - 1) * PAGE_SIZE, ui.todoPage * PAGE_SIZE);
  const visibleIds = new Set(visible.map(t => t.id));
  const selectedVisible = visible.filter(t => ui.selectedTaskIds.has(t.id)).length;
  const rows = visible.map(t => taskRow(t, true)).join('');
  const dueCount = selectDueTasks(state.tasks, k, t0).length;
  const bulk = `<div class="bulk-toolbar"><label><input type="checkbox" data-act="select-page" ${visible.length && selectedVisible === visible.length ? 'checked' : ''} ${visible.length ? '' : 'disabled'}> Select all on this page</label><span>${ui.selectedTaskIds.size} selected</span><button class="danger-btn compact" data-act="delete-selected" ${ui.selectedTaskIds.size ? '' : 'disabled'}>Delete selected</button></div>`;
  return head('Todo', 'Browse every task by date. Select tasks to delete them in bulk.', '')
  + `    <div class="toolbar"><div class="tabs"><button class="tab ${ui.todoTab === 'due' ? 'on' : ''}" data-act="tab" data-tab="due">Due <b>${dueCount}</b></button><button class="tab ${ui.todoTab === 'done' ? 'on' : ''}" data-act="tab" data-tab="done">Done <b>${doneList.length}</b></button></div>${pager('todo', day)}</div>
    <section class="panel list-panel">${bulk}${rows || empty('✓', ui.todoTab === 'done' ? 'No completed tasks' : 'No tasks found', 'Add a task or choose another date.')}${listPagination('todo', ui.todoPage, all.length)}</section>`;
}

/* ---------- Monthly category budgets ---------- */
function budgetItems(category, transactions, open) {
  const items = transactions
    .filter(t => canonicalTransactionType(t.type) === 'expense' && expenseCat(t.category) === category)
    .sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt || '').localeCompare(a.createdAt || ''));
  const total = items.reduce((n, t) => n + Number(t.amount || 0), 0), view = ui.budgetView;
  const list = items.map(t => {
    const amount = Number(t.amount || 0), share = total ? Math.round(amount / total * 1000) / 10 : 0;
    return `<li><div><span>${esc(t.note || category)}</span><small>${esc(fmtDay(t.date))}</small></div><div><b>${money(amount)}</b><small>${share}%</small></div><div class="li-actions"><button class="icon-btn mini" type="button" data-act="edit-tx" data-id="${esc(t.id)}" title="Edit" aria-label="Edit">✎</button><button class="icon-btn mini danger" type="button" data-act="del-tx" data-id="${esc(t.id)}" title="Delete" aria-label="Delete">🗑</button></div></li>`;
  }).join('');
  const tabs = `<div class="item-tabs" role="tablist"><button type="button" class="${view === 'items' ? 'on' : ''}" data-act="budget-view" data-view="items">By item</button><button type="button" class="${view === 'entries' ? 'on' : ''}" data-act="budget-view" data-view="entries">All entries</button></div>`;
  const body = !items.length ? '<p>No spending in this category yet.</p>' : view === 'items' ? itemBreakdown(items, category, category, 5) : `<ul>${list}</ul>`;
  return `<div class="budget-items" ${open ? '' : 'hidden'}>${items.length ? tabs : ''}${body}</div>`;
}
function monthlyBudgetPanel(month, transactions) {
  const rawBudgets = state.settings.monthlyBudgets?.[month] || {};
  const budgets = {};
  Object.entries(rawBudgets).forEach(([category, amount]) => {
    const canonical = expenseCat(category), value = Number(amount) || 0;
    budgets[canonical] = Math.max(budgets[canonical] || 0, value);
  });
  const spentByCategory = {};
  byCategory(transactions).forEach(([category, amount]) => {
    const canonical = expenseCat(category);
    spentByCategory[canonical] = (spentByCategory[canonical] || 0) + amount;
  });
  const rows = Object.entries(budgets).sort((a, b) => a[0].localeCompare(b[0]));
  const totalBudget = rows.reduce((n, [, amount]) => n + amount, 0);
  const totalSpent = rows.reduce((n, [category]) => n + (spentByCategory[category] || 0), 0);
  const remaining = totalBudget - totalSpent;
  const categoryOptions = catOpts('expense');
  return `<section class="panel budget-panel"><div class="panel-head"><div><div class="panel-title">Monthly budgets</div><small class="muted">Set a spending limit for each expense category in ${esc(month)}.</small></div><span class="analytics-pill">${rows.length} categories</span></div>
    ${Object.keys(state.settings.monthlyBudgets?.[prevMonthKey(month)] || {}).length ? `<div class="budget-copy"><button class="secondary-btn compact" type="button" data-act="copy-budgets" data-month="${esc(month)}">⧉ Copy ${esc(prevMonthKey(month))} budgets</button></div>` : ''}
    <div class="budget-overview"><div><small>Total budget</small><strong>${money(totalBudget)}</strong></div><div><small>Spent against budgets</small><strong>${money(totalSpent)}</strong></div><div><small>${remaining >= 0 ? 'Remaining' : 'Over budget'}</small><strong class="${remaining < 0 ? 'budget-over' : 'budget-ok'}">${money(Math.abs(remaining))}</strong></div></div>
    <form id="budget-form" class="budget-form"><label>Expense category<select class="field" name="category" required>${categoryOptions}</select></label><label>Monthly limit<input class="field" name="amount" type="number" min="1" step="0.01" required placeholder="e.g. 5000"></label><button class="primary-btn compact" type="submit">Save budget</button></form>
    <div class="budget-list">${rows.length ? rows.map(([category, amount]) => { const spent = spentByCategory[category] || 0, pct = Math.min(100, spent / amount * 100), over = spent > amount, key = `${month}|${category}`, open = ui.openBudgets.has(key); return `<div class="budget-row"><div class="budget-row-head"><button class="budget-toggle" type="button" data-act="budget-expand" data-key="${esc(key)}" aria-expanded="${open}"><strong>${esc(catLabel('expense', category))}</strong><i aria-hidden="true">▾</i></button>${ui.editingBudget === key ? `<form id="edit-budget-form" class="budget-edit" data-month="${esc(month)}" data-category="${esc(category)}"><span>${money(spent)} /</span><input class="field sm" name="amount" type="number" min="1" step="0.01" value="${esc(amount)}" required aria-label="Monthly limit"><button class="primary-btn compact" type="submit">Save</button><button class="secondary-btn compact" type="button" data-act="cancel-edit-budget">Cancel</button></form>` : `<span>${money(spent)} / ${money(amount)}</span><button class="icon-btn budget-remove" type="button" data-act="edit-budget" data-key="${esc(key)}" aria-label="Edit ${esc(category)} budget" title="Edit budget">✎</button>`}<button class="icon-btn budget-remove" type="button" data-act="delete-budget" data-month="${esc(month)}" data-category="${esc(category)}" aria-label="Remove ${esc(category)} budget" title="Remove budget">×</button></div><div class="budget-track ${over ? 'over' : ''}"><i style="width:${pct}%"></i></div><small class="${over ? 'budget-over' : 'muted'}">${over ? `Over by ${money(spent - amount)}` : `${Math.round(spent / amount * 100)}% used · ${money(amount - spent)} left`}</small>${budgetItems(category, transactions, open)}</div>`; }).join('') : `<div class="budget-empty">No monthly budgets yet. Add a category limit above to start tracking your spending.</div>`}</div>
  </section>`;
}

/* ---------- quick-entry helpers ---------- */
function noteSuggestions(limit = 80) {
  const m = new Map();
  state.transactions.forEach(t => { const n = String(t.note || '').trim(); if (n) { const k = n.toLowerCase(); m.set(k, { n, c: (m.get(k)?.c || 0) + 1 }); } });
  return [...m.values()].sort((a, b) => b.c - a.c).slice(0, limit).map(x => x.n);
}
function lastTxWithNote(note) {
  const k = String(note || '').trim().toLowerCase(); if (!k) return null;
  return state.transactions.filter(t => String(t.note || '').trim().toLowerCase() === k).sort((a, b) => String(b.date).localeCompare(String(a.date)) || String(b.createdAt || '').localeCompare(String(a.createdAt || '')))[0] || null;
}
const prevMonthKey = month => { const [y, m] = month.split('-').map(Number); const d = new Date(y, m - 2, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };
function searchResults(q) {
  q = String(q || '').trim().toLowerCase();
  if (!q) return '';
  const hits = state.transactions.filter(t => `${t.note || ''} ${t.category} ${t.account} ${t.amount} ${t.date}`.toLowerCase().includes(q)).sort((a, b) => String(b.date).localeCompare(String(a.date)) || String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
  if (!hits.length) return `<div class="chart-empty">No transactions match “${esc(q)}”.</div>`;
  const spent = sum(hits, 'expense'), earned = sum(hits, 'income');
  return `<div class="search-summary"><b>${hits.length}</b> match${hits.length === 1 ? '' : 'es'} · spent ${money(spent)}${earned ? ` · income ${money(earned)}` : ''}</div>${hits.slice(0, 50).map(t => `<div class="tx-row"><div class="tx-dot ${t.type}">${t.type === 'income' ? '↓' : '↑'}</div><div class="task-info"><div class="task-name">${esc(t.note || t.category)}</div><div class="task-meta"><span class="cat">${esc(catLabel(t.type, t.category))}</span>${t.account ? `<span>${esc(t.account)}</span>` : ''}<span>${esc(fmtDay(t.date))}</span></div></div><div class="tx-amt ${t.type}">${t.type === 'income' ? '+' : '−'}${money(t.amount)}</div><button class="icon-btn" data-act="repeat-tx" data-id="${esc(t.id)}" title="Add again today" aria-label="Add again today">↻</button><button class="icon-btn" data-act="edit-tx" data-id="${esc(t.id)}" title="Edit" aria-label="Edit">✎</button><button class="icon-btn danger" data-act="del-tx" data-id="${esc(t.id)}" title="Delete" aria-label="Delete">🗑</button></div>`).join('')}${hits.length > 50 ? `<small class="muted">Showing the latest 50 of ${hits.length}.</small>` : ''}`;
}

/* ---------- Finance ---------- */
function financePage() {
  const day = ui.finDay, k = dayKey(day), allTransactions = txOn(k), pages = Math.max(1, Math.ceil(allTransactions.length / PAGE_SIZE)); ui.finPage = Math.min(ui.finPage, pages); const list = allTransactions.slice((ui.finPage - 1) * PAGE_SIZE, ui.finPage * PAGE_SIZE), spent = sum(allTransactions, 'expense'), inc = sum(allTransactions, 'income'), other = spentOn(addDays(k, -1));
  const cats = byCategory(allTransactions), lim = state.settings.dailyLimit, maxCat = cats[0]?.[1] || 1;
  const cmp = `vs previous day ${money(other)}`;
  return head('Finance', `Transactions · ${fmtDay(k)}`, '')
  + `<div class="toolbar">${pager('fin', day)}<form id="limit-form" class="limit-form"><label>Daily limit <input class="field sm" name="limit" type="number" min="0" step="1" value="${lim || ''}" placeholder="off"></label><button class="secondary-btn compact" type="submit">Set</button></form></div>`
  + accountsPanel()
  + `<section class="panel search-panel"><input class="field" id="fin-search" type="search" placeholder="🔍 Search all transactions — e.g. chicken, petrol, 250" value="${esc(ui.finSearch || '')}" autocomplete="off"><div id="fin-search-results">${searchResults(ui.finSearch)}</div></section>`
  + `<section class="panel list-panel finance-transactions"><div class="panel-head"><div><div class="panel-title">${esc(fmtDay(k))} transactions</div><small class="muted">${allTransactions.length} entries for this date</small></div><button class="primary-btn compact" type="button" data-act="add-tx">＋ Transaction</button></div>${list.map(txRow).join('') || empty('₹', 'No transactions for this date', 'Choose another date or add a transaction.')}${listPagination('fin', ui.finPage, allTransactions.length)}</section>`
  + `<div class="grid stats-grid three">${stat(`Spent · ${fmtDay(k)}`, money(spent), cmp, lim && k === today() && spent > lim ? 'bad' : '')}${stat('Income', money(inc), `${allTransactions.filter(t => t.type === 'income').length} entries`, 'good')}${stat('Net', money(inc - spent), `${allTransactions.length} transaction${allTransactions.length === 1 ? '' : 's'}`)}</div>`
  + monthlyBudgetPanel(k.slice(0, 7), state.transactions.filter(t => t.date.slice(0, 7) === k.slice(0, 7)))
  + (() => { const month = k.slice(0, 7), m = monthlyMetrics(month); return `<section class="panel chart-panel finance-analytics"><div class="panel-head"><div><div class="panel-title">${esc(month)} · monthly analytics</div><small class="muted">Based on all transactions recorded in this month</small></div><span class="analytics-pill">${m.tx.length} transactions</span></div><div class="grid stats-grid three mini-stats">${stat('Month income', money(m.income), 'All income entries', 'good')}${stat('Month expenses', money(m.expense), 'All expense entries')}${stat('Net savings', money(m.net), m.savingsRate === null ? 'Add income to calculate savings rate' : `Savings rate ${m.savingsRate}%`, m.net >= 0 ? 'good' : 'bad')}</div><div class="grid analytics-grid"><div><div class="panel-title">Income vs expenses · last 14 days</div>${cashflowChart(14, k)}</div><div><div class="panel-title">Monthly expense mix</div>${categoryDonut(m.tx)}</div></div></section>`; })()
  + (() => { const expenses = state.transactions.filter(t => t.date.slice(0, 7) === k.slice(0, 7) && canonicalTransactionType(t.type) === 'expense'); return `<section class="panel chart-panel item-panel"><div class="panel-head"><div><div class="panel-title">${esc(k.slice(0, 7))} · spending by item</div><small class="muted">Same items grouped together — how many times and how much (tap an item for every date)</small></div><span class="analytics-pill">${expenses.length} expenses</span></div>${itemBreakdown(expenses, '', 'month', 8)}</section>`; })()
  + `${lim > 0 && k === today() ? `<section class="panel"><div class="limit"><div class="bar ${spent > lim ? 'over' : ''}"><i style="width:${Math.min(100, spent / lim * 100)}%"></i></div><small>${money(spent)} of ${money(lim)} daily limit${spent > lim ? ' — exceeded' : ` — ${money(lim - spent)} left`}</small></div></section>` : ''}
  <section class="panel export-panel"><div class="panel-head"><div><div class="panel-title">Monthly data export</div><small class="muted">Export income and expense transactions only as an Excel-friendly CSV.</small></div></div><div class="export-controls"><label>Month <input class="field" type="month" id="export-month" value="${esc(k.slice(0, 7))}"></label><button class="secondary-btn" type="button" data-act="export-month">⬇ Export month data</button></div></section>
  <div class="grid dash-grid"><section class="panel"><div class="panel-title">By category</div>${cats.map(([c, v]) => `<div class="cmp"><span>${esc(c)}</span><div class="bar"><i style="width:${v / maxCat * 100}%"></i></div><b>${money(v)}</b></div>`).join('') || '<p class="muted">No spending to break down.</p>'}</section></div>`;
}

/* ---------- monthly report export ---------- */
function exportMonthReport(month) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month || '')) { toast('Choose a valid month first'); return; }
  const currency = state.settings.currency || 'INR';
  const transactions = state.transactions
    .filter(t => String(t.date || '').startsWith(month))
    .sort((a, b) => a.date.localeCompare(b.date) || (a.createdAt || '').localeCompare(b.createdAt || ''));
  const income = sum(transactions, 'income'), expense = sum(transactions, 'expense');
  const rows = [
    ['Record Type', 'Date', 'Description', 'Transaction Type', 'Category', 'Amount', 'Currency', 'Account'],
    ['SUMMARY', month, 'Total income', 'income', '', income, currency],
    ['SUMMARY', month, 'Total expenses', 'expense', '', expense, currency],
    ['SUMMARY', month, 'Net savings', 'net', '', income - expense, currency],
    ['SUMMARY', month, 'Transaction count', '', '', transactions.length, ''],
    ...Object.entries(transactions.reduce((acc, t) => {
      const category = t.type === 'expense' ? expenseCat(t.category) : t.category;
      const key = `${t.type} · ${category}`;
      acc[key] = (acc[key] || 0) + t.amount;
      return acc;
    }, {})).map(([key, amount]) => {
      const [type, ...categoryParts] = key.split(' · ');
      return ['CATEGORY TOTAL', month, `${type} · ${categoryParts.join(' · ')}`, type, categoryParts.join(' · '), amount, currency];
    }),
    ...transactions.map(t => ['TRANSACTION', t.date, t.note || t.category, t.type, t.category, t.amount, currency, t.account])
  ];
  const csvCell = value => {
    let text = String(value ?? '');
    if (/^[=+@\-\t\r]/.test(text) && !/^-?\d+(\.\d+)?$/.test(text)) text = "'" + text;
    return '"' + text.replace(/"/g, '""') + '"';
  };
  const csv = '\uFEFF' + rows.map(row => row.map(csvCell).join(',')).join('\r\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob), a = document.createElement('a');
  a.href = url; a.download = `lifeos-transactions-${month}.csv`; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
  toast(`Monthly transaction export · ${transactions.length} transactions`);
}

/* ---------- Categories ---------- */
const CAT_TABS = { todo: 'Task', expense: 'Expense', income: 'Income' };
const catNoun = (type, n) => `${n} ${type === 'todo' ? 'task' : 'transaction'}${n === 1 ? '' : 's'}`;
function categoryRow(type, c) {
  if (ui.editingCat === c.name) return `<form id="edit-category-form" class="cat-row cat-form" data-name="${esc(c.name)}"><input class="field cat-icon-input" name="icon" value="${esc(c.icon)}" maxlength="8" aria-label="Icon (emoji)"><input class="field grow" name="name" value="${esc(c.name)}" maxlength="${CATEGORY_NAME_MAX}" required aria-label="Category name"><button class="primary-btn compact" type="submit">Save</button><button class="secondary-btn compact" type="button" data-act="cancel-edit-category">Cancel</button></form>`;
  const use = categoryUsage(state, type, c.name), locked = c.base === FALLBACK_BASE[type];
  return `<div class="cat-row"><span class="cat-icon" aria-hidden="true">${esc(c.icon)}</span><div class="task-info"><div class="task-name">${esc(c.name)}</div><div class="task-meta"><span>${catNoun(type, use.records)}</span>${use.budgets ? `<span>${use.budgets} monthly budget${use.budgets === 1 ? '' : 's'}</span>` : ''}${locked ? '<span>Default, can’t be deleted</span>' : ''}</div></div>
    <button class="icon-btn" type="button" data-act="edit-category" data-name="${esc(c.name)}" title="Edit" aria-label="Edit ${esc(c.name)}">✎</button><button class="icon-btn danger" type="button" data-act="del-category" data-name="${esc(c.name)}" title="Delete" aria-label="Delete ${esc(c.name)}" ${locked ? 'disabled' : ''}>🗑</button></div>`;
}
// Returns the cleaned name, or '' after telling the person why it can't be used.
function checkAccountName(value, current = '') {
  const name = cleanAccount(value);
  if (!name) toast('Enter a different account name');
  else if (accounts().some(a => a !== current && a.toLowerCase() === name.toLowerCase())) toast(`“${name}” already exists`);
  else return name;
  return '';
}
function renameAccountModal(name) {
  openModal(`<form id="rename-account-form" data-name="${esc(name)}"><h2>Rename account</h2><label>Name<input class="field" name="name" maxlength="20" value="${esc(name)}" required></label><div class="modal-actions"><button type="button" class="secondary-btn" data-act="close-modal">Cancel</button><button class="primary-btn" type="submit">Save</button></div></form>`);
}
function deleteAccountModal(name) {
  const others = accounts().filter(a => a !== name);
  if (!others.length) { toast('Keep at least one account'); return; }
  openModal(`<form id="delete-account-form" data-name="${esc(name)}"><h2>Delete “${esc(name)}”?</h2><p class="muted">Its transactions and balance move to the account you choose.</p><label>Move to<select class="field" name="to">${others.map(a => `<option>${esc(a)}</option>`).join('')}</select></label><div class="modal-actions"><button type="button" class="secondary-btn" data-act="close-modal">Cancel</button><button class="danger-btn" type="submit">Delete account</button></div></form>`);
}
// Rename, or merge into another account when "to" already exists.
function moveAccount(from, to) {
  const opening = { ...state.settings.openingBalances };
  opening[to] = (Number(opening[to]) || 0) + (Number(opening[from]) || 0);
  delete opening[from];
  state.settings.openingBalances = opening;
  state.settings.accounts = accounts().includes(to) ? accounts().filter(a => a !== from) : accounts().map(a => a === from ? to : a);
  state.transactions.forEach(t => { if (t.account === from) t.account = to; });
}
function balancesPage() {
  const total = accounts().reduce((n, a) => n + accountBalance(a), 0);
  return head('Balances', `Total across accounts · ${money(total)}`, '') + accountsPanel()
  + `<section class="panel"><form id="account-form" class="account-form"><input class="field" name="name" maxlength="20" placeholder="New account, e.g. Wallet" aria-label="Account name" required><input class="field" name="balance" type="number" step="0.01" placeholder="Current balance" aria-label="Current balance"><button class="primary-btn compact" type="submit">＋ Add account</button></form></section>`
  + `<div class="grid balance-grid">${accounts().map(a => {
    const list = state.transactions.filter(t => t.account === a).sort((x, y) => String(y.date).localeCompare(String(x.date)) || String(y.createdAt || '').localeCompare(String(x.createdAt || '')));
    return `<section class="panel"><div class="panel-head"><div class="panel-title">${esc(a)}</div><small class="muted">${list.length} transaction${list.length === 1 ? '' : 's'}</small><div><button class="icon-btn" type="button" data-act="edit-account" data-name="${esc(a)}" aria-label="Rename ${esc(a)}" title="Rename">✎</button><button class="icon-btn danger" type="button" data-act="del-account" data-name="${esc(a)}" aria-label="Delete ${esc(a)}" title="Delete">🗑</button></div></div>${list.slice(0, 5).map(txRow).join('') || empty('₹', 'Nothing yet', `Choose ${esc(a)} when you add a transaction.`)}</section>`;
  }).join('')}</div>`;
}
function categoriesPage() {
  const type = ui.catTab;
  return head('Categories', 'Add, rename or delete the categories used by your tasks and transactions.', '')
  + `<div class="toolbar"><div class="tabs">${Object.entries(CAT_TABS).map(([key, label]) => `<button class="tab ${type === key ? 'on' : ''}" type="button" data-act="cat-tab" data-tab="${key}">${label} <b>${catList(key).length}</b></button>`).join('')}</div></div>
    <section class="panel"><div class="panel-title">${CAT_TABS[type]} categories</div>
      <form id="category-form" class="cat-form cat-add"><input class="field cat-icon-input" name="icon" maxlength="8" placeholder="📌" aria-label="Icon (emoji, optional)"><input class="field grow" name="name" maxlength="${CATEGORY_NAME_MAX}" placeholder="New ${CAT_TABS[type].toLowerCase()} category" required aria-label="Category name"><button class="primary-btn compact" type="submit">Add category</button></form>
      ${catList(type).map(c => categoryRow(type, c)).join('')}</section>`;
}
function deleteCategoryModal(name) {
  const type = ui.catTab, others = catList(type).filter(c => c.name !== name), fallback = others.find(c => c.base === FALLBACK_BASE[type]);
  const use = categoryUsage(state, type, name), used = use.records || use.budgets;
  openModal(`<form id="delete-category-form" data-type="${type}" data-name="${esc(name)}"><h2>Delete “${esc(name)}”?</h2>
    ${used ? `<p class="muted">It has ${catNoun(type, use.records)}${use.budgets ? ` and ${use.budgets} monthly budget${use.budgets === 1 ? '' : 's'}` : ''}. Choose where to move ${use.records + use.budgets === 1 ? 'it' : 'them'}.${use.budgets ? ' Budgets for the same month are added together.' : ''}</p><label>Move to<select class="field" name="moveTo">${others.map(c => `<option value="${esc(c.name)}" ${c === fallback ? 'selected' : ''}>${esc(`${c.icon} ${c.name}`)}</option>`).join('')}</select></label>` : '<p class="muted">Nothing uses this category.</p>'}
    <div class="modal-actions"><button type="button" class="secondary-btn" data-act="close-modal">Cancel</button><button class="danger-btn" type="submit">Delete category</button></div></form>`);
}
/* apply a change, and keep budget UI keys from pointing at old names */
function changeCategories(run, message) {
  snapshot(true);
  const error = run();
  if (error) { lastSnapshot = null; toast(error); return false; }
  ui.editingCat = ''; ui.editingBudget = ''; ui.openBudgets.clear(); ui.itemsAll.clear();
  closeModal(); commit(); toast(message, { undo: true });
  return true;
}

/* ---------- render ---------- */
function render() {
  const pages = { dashboard, todo: todoPage, finance: financePage, categories: categoriesPage, balances: balancesPage };
  if (!pages[ui.page]) ui.page = 'dashboard';
  $('#page-content').innerHTML = pages[ui.page]();
  $$('.nav-item').forEach(b => b.classList.toggle('active', b.dataset.page === ui.page));
  $('#crumb').textContent = { dashboard: 'Dashboard', todo: 'Todo', finance: 'Finance', categories: 'Categories', balances: 'Balances' }[ui.page];
  $('#task-nav-count').textContent = todayDueCount(state.tasks, today());
  document.documentElement.dataset.theme = state.settings.theme;
  $('#theme-toggle').textContent = state.settings.theme === 'dark' ? '☀' : '☾';
}
function setPage(p) { ui.page = p; $('#sidebar').classList.remove('open'); $('#mobile-nav-backdrop').classList.remove('show'); render(); window.scrollTo(0, 0); }

/* ---------- actions ---------- */
function toggleTask(id, checked) {
  const t = state.tasks.find(x => x.id === id); if (!t) return;
  snapshot();
  t.done = checked; t.completedAt = checked ? today() : ''; t.completedTs = checked ? new Date().toISOString() : '';
  commit();
  toast(checked ? 'Moved to Done ✓' : 'Moved back to Due', { undo: true });
}
function addTaskModal() {
  const due = dayKey(ui.todoDay || today());
  openModal(`<form id="task-form"><h2>Add task</h2><p class="muted">Review the details, then confirm to add this task.</p>
    <label>Task title<input class="field" name="title" placeholder="What do you need to do?" required maxlength="140"></label>
    <div class="row2"><label>Due date<input class="field" type="date" name="due" value="${esc(due)}"></label><label>Priority<select class="field" name="priority"><option value="">Auto</option>${opts(['High', 'Medium', 'Low'])}</select></label></div>
    <div class="row2"><label>Category<select class="field" name="category"><option value="">Auto (AI)</option>${catOpts('todo')}</select></label><label>Repeat<select class="field" name="repeat">${REPEATS.map(r => `<option value="${esc(r)}">${esc(optionLabel(r === 'None' ? 'No repeat' : r))}</option>`).join('')}</select></label></div>
    <div class="modal-actions"><button type="button" class="secondary-btn" data-act="close-modal">Cancel</button><button class="primary-btn" type="submit">Confirm &amp; add task</button></div></form>`);
}
function addTxModal() {
  const date = dayKey(ui.finDay || today());
  openModal(`<form id="tx-form"><h2>Add transaction</h2><p class="muted">Review the details, then confirm to save this transaction.</p>
    <div class="row2"><label>Type<select class="field" name="type"><option value="expense">Expense</option><option value="income">Income</option></select></label><label>Date<input class="field" type="date" name="date" value="${esc(date)}" required></label></div>
    <label><span id="tx-amount-label">Amount</span>${calcInput('amount', '', 'required placeholder="0.00 or 120+35"')}</label>${calcKeys()}
    <label>Description<input class="field" name="note" list="tx-notes" autocomplete="off" placeholder="One item, or several: chicken, egg"></label><div id="tx-items"></div><datalist id="tx-notes">${noteSuggestions().map(n => `<option value="${esc(n)}"></option>`).join('')}</datalist>
    <label>Account<select class="field" name="account">${accountOpts(lastAccount())}</select></label>
    <label id="tx-category-wrap">Category<select class="field" name="category" id="tx-category"><option value="">✨ Auto (AI)</option>${catOpts('expense')}</select></label>
    <div class="modal-actions"><button type="button" class="secondary-btn" data-act="close-modal">Cancel</button><button class="primary-btn" type="submit">Confirm &amp; add transaction</button></div></form>`);
}

function editTaskModal(id) {
  const t = state.tasks.find(x => x.id === id); if (!t) return;
  openModal(`<form id="edit-task-form" data-id="${esc(id)}"><h2>Edit task</h2>
    <label>Title<input class="field" name="title" value="${esc(t.title)}" required></label>
    <div class="row2"><label>Due date<input class="field" type="date" name="due" value="${esc(t.due)}"></label><label>Priority<select class="field" name="priority">${opts(['High', 'Medium', 'Low'], t.priority)}</select></label></div>
    <div class="row2"><label>Category<select class="field" name="category">${catOpts('todo', t.category)}</select></label><label>Repeat<select class="field" name="repeat">${opts(REPEATS, t.repeat)}</select></label></div>
    <label>Notes<textarea class="field" name="notes" rows="3">${esc(t.notes)}</textarea></label>
    <div class="modal-actions"><button type="button" class="secondary-btn" data-act="close-modal">Cancel</button><button class="primary-btn" type="submit">Save</button></div></form>`);
}
function editTxModal(id) {
  const t = state.transactions.find(x => x.id === id); if (!t) return;
  openModal(`<form id="edit-tx-form" data-id="${esc(id)}"><h2>Edit ${t.type}</h2>
    <div class="row2"><label>Amount${calcInput('amount', t.amount, 'required')}</label><label>Category<select class="field" name="category">${catOpts(t.type, t.category)}</select></label></div>
    ${calcKeys()}<label>Account<select class="field" name="account"><option value="">Not set</option>${accountOpts(t.account)}</select></label><label>Note<input class="field" name="note" value="${esc(t.note)}"></label>
    <label>Transaction date<input class="field" type="date" name="date" value="${esc(t.date)}" required></label>
    <div class="modal-actions"><button type="button" class="secondary-btn" data-act="close-modal">Cancel</button><button class="primary-btn" type="submit">Save</button></div></form>`);
}
function currentVisibleTaskIds() {
  const k = dayKey(ui.todoDay), all = ui.todoTab === 'due' ? selectDueTasks(state.tasks, k, today()).sort(taskSort) : doneOn(k);
  return all.slice((ui.todoPage - 1) * PAGE_SIZE, ui.todoPage * PAGE_SIZE).map(t => t.id);
}
function deleteSelectedTasks() {
  const ids = [...ui.selectedTaskIds].filter(id => state.tasks.some(t => t.id === id));
  if (!ids.length) return;
  if (!window.confirm(`Delete ${ids.length} selected task${ids.length === 1 ? '' : 's'}? This cannot be undone except with Undo.`)) return;
  snapshot();
  const removed = state.tasks.filter(t => ids.includes(t.id));
  const series = new Set(removed.map(t => t.seriesId).filter(Boolean));
  state.tasks = state.tasks.filter(t => !ids.includes(t.id));
  for (const sid of series) state.tasks.forEach(t => { if (t.seriesId === sid) { t.repeat = 'None'; t.seriesId = ''; } });
  ui.selectedTaskIds.clear();
  commit(); toast(`${ids.length} task${ids.length === 1 ? '' : 's'} deleted`, { undo: true });
}
function deleteTask(id) {
  const t = state.tasks.find(x => x.id === id); if (!t) return;
  ui.selectedTaskIds.delete(id);
  snapshot();
  state.tasks = state.tasks.filter(x => x.id !== id);
  if (t.seriesId) state.tasks.forEach(x => { if (x.seriesId === t.seriesId) { x.repeat = 'None'; x.seriesId = ''; } });
  commit(); toast(t.repeat !== 'None' ? 'Task deleted and repeating stopped' : 'Task deleted', { undo: true });
}
function deleteTx(id) { snapshot(); state.transactions = state.transactions.filter(x => x.id !== id); commit(); toast('Transaction deleted', { undo: true }); }

async function analyzePersonalData(button) {
  const target = $('#coach-results'); if (!target) return;
  const summary = buildCoachSummary();
  const fallback = localCoachAdvice(summary);
  button.disabled = true; button.textContent = 'Analyzing…';
  target.innerHTML = '<div class="coach-loading">Reviewing your task load and finance trends…</div>';
  let advice = fallback, source = 'On-device analysis';
  try {
    if (currentUser) {
      const token = await currentUser.getIdToken();
      const response = await fetch('/api/coach', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }, body: JSON.stringify({ summary }) });
      if (response.ok) { const result = await response.json(); if (Array.isArray(result.advice) && result.advice.length) { advice = result.advice.slice(0, 5); source = 'AI analysis'; } }
    }
  } catch (error) { console.warn('AI coach unavailable; using local analysis', error); }
  target.innerHTML = `<div class="coach-grid">${advice.map((a, i) => `<article class="coach-tip ${esc(a.priority || 'medium')}"><span class="coach-number">0${i + 1}</span><div><strong>${esc(a.title)}</strong><p>${esc(a.body)}</p></div></article>`).join('')}</div><small class="muted coach-foot">${source}. Based on your saved tasks and transaction summaries; no transaction notes or task titles are sent to the AI service.</small>`;
  button.disabled = false; button.textContent = 'Analyze again';
}

document.addEventListener('click', e => {
  const el = e.target.closest('[data-act]'); if (!el) { if (e.target === $('#modal-backdrop')) closeModal(); return; }
  const a = el.dataset.act;
  if (a === 'toggle') return;               /* handled on change */
  if (a === 'go') setPage(el.dataset.page);
  else if (a === 'add-task') addTaskModal();
  else if (a === 'add-tx') addTxModal();
  else if (a === 'tab') { ui.todoTab = el.dataset.tab; ui.todoPage = 1; ui.selectedTaskIds.clear(); render(); }
  else if (a === 'list-page') { const key = el.dataset.scope === 'todo' ? 'todoPage' : 'finPage'; ui[key] = Number(el.dataset.page) || 1; if (key === 'todoPage') ui.selectedTaskIds.clear(); render(); }
  else if (a === 'select-page') { const visible = currentVisibleTaskIds(); visible.forEach(id => el.checked ? ui.selectedTaskIds.add(id) : ui.selectedTaskIds.delete(id)); render(); }
  else if (a === 'delete-selected') deleteSelectedTasks();
  else if (a === 'export-month') exportMonthReport($('#export-month')?.value);
  else if (a === 'budget-expand') {
    const open = el.getAttribute('aria-expanded') !== 'true';
    el.setAttribute('aria-expanded', String(open));
    el.closest('.budget-row').querySelector('.budget-items').hidden = !open;
    ui.openBudgets[open ? 'add' : 'delete'](el.dataset.key);
  }
  else if (a === 'budget-view') { ui.budgetView = el.dataset.view === 'entries' ? 'entries' : 'items'; render(); }
  else if (a === 'delete-budget') { const month = el.dataset.month, category = expenseCat(el.dataset.category); if (state.settings.monthlyBudgets?.[month]?.[category] && confirm(`Remove the ${category} budget for ${month}?`)) { delete state.settings.monthlyBudgets[month][category]; if (!Object.keys(state.settings.monthlyBudgets[month]).length) delete state.settings.monthlyBudgets[month]; save(); render(); toast(`${category} budget removed`); } }
  else if (a === 'analyze-data') analyzePersonalData(el);
  else if (a === 'pager') { ui[el.dataset.scope === 'todo' ? 'todoDay' : 'finDay'] = el.dataset.day; ui[el.dataset.scope === 'todo' ? 'todoPage' : 'finPage'] = 1; ui.selectedTaskIds.clear(); render(); }
  else if (a === 'edit-task') editTaskModal(el.dataset.id);
  else if (a === 'edit-tx') editTxModal(el.dataset.id);
  else if (a === 'del-task') deleteTask(el.dataset.id);
  else if (a === 'del-tx') deleteTx(el.dataset.id);
  else if (a === 'items-more') { const sc = el.dataset.scope; ui.itemsAll[ui.itemsAll.has(sc) ? 'delete' : 'add'](sc); render(); }
  else if (a === 'edit-budget') { ui.editingBudget = el.dataset.key; render(); setTimeout(() => $('#edit-budget-form input')?.select(), 30); }
  else if (a === 'cancel-edit-budget') { ui.editingBudget = ''; render(); }
  else if (a === 'repeat-tx') { const t = state.transactions.find(x => x.id === el.dataset.id); if (t) { snapshot(); state.transactions.push(makeTx({ type: t.type, amount: t.amount, category: t.category, note: t.note, account: t.account, date: today() })); commit(); toast(`Added again today · ${t.note || t.category} ${money(t.amount)}`, { undo: true }); } }
  else if (a === 'copy-budgets') { const month = el.dataset.month, prev = state.settings.monthlyBudgets?.[prevMonthKey(month)] || {}; state.settings.monthlyBudgets ||= {}; state.settings.monthlyBudgets[month] ||= {}; let n = 0; Object.entries(prev).forEach(([c, v]) => { if (!state.settings.monthlyBudgets[month][c]) { state.settings.monthlyBudgets[month][c] = v; n++; } }); save(); render(); toast(n ? `Copied ${n} budget${n === 1 ? '' : 's'} from ${prevMonthKey(month)}` : 'Nothing new to copy'); }
  else if (a === 'close-modal') closeModal();
  else if (a === 'set-balances') balancesModal();
  else if (a === 'cal-view') { ui.calView = el.dataset.view; render(); }
  else if (a === 'cal-step') { ui.calDay = shiftCalendar(Number(el.dataset.step)); render(); }
  else if (a === 'cal-today') { ui.calDay = today(); render(); }
  else if (a === 'cal-open') { ui.calDay = el.dataset.day; ui.calView = 'day'; render(); }
  else if (a === 'edit-account') renameAccountModal(el.dataset.name);
  else if (a === 'del-account') deleteAccountModal(el.dataset.name);
  else if (a === 'calc-key') { const form = el.closest('form'), field = lastCalc?.form === form && lastCalc.isConnected ? lastCalc : form.elements.amount; field.focus(); field.setRangeText(el.dataset.key, field.selectionStart, field.selectionEnd, 'end'); refreshCalc(form); }
  else if (a === 'split-items') {
    const form = el.closest('form'), total = evalAmount(form.elements.amount.value), rows = $$('.tx-item input', form);
    if (!(total >= rows.length / 100)) { toast('Enter the total bill first'); return; }
    splitEqually(total, rows.length).forEach((v, i) => { rows[i].value = v; }); refreshCalc(form);
  }
  else if (a === 'cat-tab') { ui.catTab = el.dataset.tab; ui.editingCat = ''; render(); }
  else if (a === 'edit-category') { ui.editingCat = el.dataset.name; render(); $('#edit-category-form [name="name"]')?.select(); }
  else if (a === 'cancel-edit-category') { ui.editingCat = ''; render(); }
  else if (a === 'del-category') deleteCategoryModal(el.dataset.name);
});
document.addEventListener('change', e => { const el = e.target.closest('[data-act="toggle"]'); if (el) toggleTask(el.dataset.id, el.checked); });
document.addEventListener('change', e => { const el = e.target.closest('[data-act="select-task"]'); if (!el) return; el.checked ? ui.selectedTaskIds.add(el.dataset.id) : ui.selectedTaskIds.delete(el.dataset.id); render(); });
document.addEventListener('change', e => {
  const typeSelect = e.target.closest('#tx-form [name="type"]');
  if (typeSelect) { const category = $('#tx-category'); if (category) category.innerHTML = '<option value="">✨ Auto (AI)</option>' + catOpts(typeSelect.value === 'income' ? 'income' : 'expense'); renderItems(typeSelect.form); return; }
  const itemCat = e.target.closest('#tx-form [name="itemCategory"]');
  if (itemCat) { itemCat.dataset.picked = '1'; return; }
  const el = e.target.closest('.date-pager'); if (!el || !/^\d{4}-\d\d-\d\d$/.test(el.value)) return;
  ui[el.dataset.scope === 'todo' ? 'todoDay' : 'finDay'] = el.value; ui[el.dataset.scope === 'todo' ? 'todoPage' : 'finPage'] = 1; ui.selectedTaskIds.clear(); render();
});
let lastCalc = null; // the amount box the operator buttons type into
document.addEventListener('focusin', e => { if (e.target.matches('.calc')) lastCalc = e.target; });
document.addEventListener('input', e => {
  const search = e.target.closest('#fin-search');
  if (search) { ui.finSearch = search.value; const box = $('#fin-search-results'); if (box) box.innerHTML = searchResults(ui.finSearch); return; }
  const calc = e.target.closest('#modal .calc');
  if (calc) { refreshCalc(calc.form); return; }
  const note = e.target.closest('#tx-form [name="note"]');
  if (note) {
    renderItems(note.form);
    if (splitItems(note.value).length > 1) return;
    const form = note.form, last = lastTxWithNote(note.value); if (!last || last.type !== form.elements.type.value) return;
    if (!form.elements.amount.value) form.elements.amount.value = last.amount;
    if (!form.elements.category.value) form.elements.category.value = last.category;
    refreshCalc(form);
  }
});
document.addEventListener('submit', async e => {
  const f = e.target; if (!f.id || ['auth-form','signup-form'].includes(f.id)) return;
  e.preventDefault(); const fd = new FormData(f);
  if (f.id === 'smart-form') {
    const inp = $('#smart-input'), text = inp.value.trim(); if (!text) return;
    f.classList.add('busy'); inp.disabled = true;
    const r = await aiClassify(text);
    f.classList.remove('busy'); inp.disabled = false; inp.value = ''; inp.focus();
    applySmart(r, text);
  } else if (f.id === 'task-form') {
    const title = String(fd.get('title')).trim(); if (!title) return;
    const needAuto = !fd.get('category') || !fd.get('priority');
    const r = needAuto ? await aiClassify(title) : localClassify(title, today());
    const cleanTitle = r.todoTitle && r.todoTitle.length >= 2 ? r.todoTitle : title;
    const repeat = fd.get('repeat') !== 'None' ? fd.get('repeat') : r.repeat;
    snapshot();
    state.tasks.push(makeTask({ title: cleanTitle, due: fd.get('due') || r.due, priority: fd.get('priority') || r.priority, category: fd.get('category') || r.category, repeat }));
    closeModal(); commit(); toast('Task added to Due', { undo: true });
  } else if (f.id === 'tx-form') {
    const note = String(fd.get('note') || '').trim(), type = canonicalTransactionType(fd.get('type')), date = fd.get('date'), chosen = fd.get('category');
    const items = splitItems(note), many = items.length > 1, total = evalAmount(fd.get('amount'));
    const entries = many ? fd.getAll('item').map((v, i) => ({ note: items[i], amount: evalAmount(v), picked: fd.getAll('itemCategory')[i] })) : [{ note, amount: total }];
    if (!type || !isValidDateKey(date) || entries.some(x => !(x.amount > 0))) { toast('Enter a valid date and an amount above zero for each item'); return; }
    if (many && String(fd.get('amount')).trim() && !(Math.abs(entries.reduce((n, x) => n + x.amount, 0) - total) < 0.005)) { toast('Items don’t add up to the total bill. Fix an amount or clear the total.'); return; }
    // items carry the category chosen in their row; a single entry may ask the AI
    const guess = async text => mentionedCategory(catList(type), text) || (await aiClassify(text)).txCategory;
    for (const x of entries) {
      const auto = !many && !chosen && x.note ? await guess(type === 'income' ? `received ${x.amount} ${x.note}` : `spent ${x.amount} on ${x.note}`) : '';
      x.category = newCat(type, (many ? x.picked : chosen) || auto || 'Other');
      delete x.picked;
    }
    if (!f.isConnected) return; // cancelled while waiting
    ui.finPage = 1;
    snapshot();
    entries.forEach(x => state.transactions.push(makeTx({ type, date, account: fd.get('account'), ...x })));
    closeModal(); commit(); toast(many ? `${entries.length} items added · ${money(entries.reduce((n, x) => n + x.amount, 0))}` : `${type === 'income' ? 'Income' : 'Expense'} added · ${entries[0].category}`, { undo: true });
  } else if (f.id === 'category-form') {
    changeCategories(() => addCategory(state, ui.catTab, fd.get('name'), fd.get('icon')), 'Category added');
  } else if (f.id === 'edit-category-form') {
    changeCategories(() => editCategory(state, ui.catTab, f.dataset.name, fd.get('name'), fd.get('icon')), 'Category updated');
  } else if (f.id === 'delete-category-form') {
    changeCategories(() => deleteCategory(state, f.dataset.type, f.dataset.name, fd.get('moveTo')), 'Category deleted');
  } else if (f.id === 'limit-form') {
    state.settings.dailyLimit = Math.max(0, Number(fd.get('limit')) || 0); save(); render();
    toast(state.settings.dailyLimit ? `Daily limit set to ${money(state.settings.dailyLimit)}` : 'Daily limit turned off');
  } else if (f.id === 'edit-budget-form') {
    const month = f.dataset.month, category = expenseCat(f.dataset.category), amount = Number(fd.get('amount'));
    if (!Number.isFinite(amount) || amount <= 0) { toast('Enter a valid monthly budget'); return; }
    if (state.settings.monthlyBudgets?.[month]) { state.settings.monthlyBudgets[month][category] = amount; }
    ui.editingBudget = ''; save(); render(); toast(`${category} budget updated to ${money(amount)}`);
  } else if (f.id === 'budget-form') {
    const month = ui.finDay.slice(0, 7), category = expenseCat(fd.get('category')), amount = Number(fd.get('amount'));
    if (!category || !Number.isFinite(amount) || amount <= 0) { toast('Enter a valid monthly budget'); return; }
    if (!state.settings.monthlyBudgets) state.settings.monthlyBudgets = {};
    if (!state.settings.monthlyBudgets[month]) state.settings.monthlyBudgets[month] = {};
    state.settings.monthlyBudgets[month][category] = amount; save(); render(); toast(`${category} budget saved for ${month}`);
  } else if (f.id === 'edit-task-form') {
    const t = state.tasks.find(x => x.id === f.dataset.id); if (!t) return closeModal();
    snapshot();
    const repeat = fd.get('repeat');
    Object.assign(t, { title: String(fd.get('title')).trim() || t.title, due: isValidDateKey(fd.get('due')) ? fd.get('due') : '', priority: ['High', 'Medium', 'Low'].includes(fd.get('priority')) ? fd.get('priority') : 'Medium', category: newCat('todo', fd.get('category')), notes: String(fd.get('notes') || '').trim() });
    if (repeat !== t.repeat) {
      if (repeat === 'None') { state.tasks.forEach(x => { if (x.seriesId && x.seriesId === t.seriesId) { x.repeat = 'None'; x.seriesId = ''; } }); t.repeat = 'None'; t.seriesId = ''; }
      else { const sid = t.seriesId || uid(); state.tasks.forEach(x => { if (x.seriesId === sid) x.repeat = repeat; }); t.repeat = repeat; t.seriesId = sid; if (!t.due) t.due = today(); }
    }
    closeModal(); commit(); toast('Task updated', { undo: true });
  } else if (f.id === 'account-form') {
    const name = checkAccountName(fd.get('name')); if (!name) return;
    snapshot();
    state.settings.accounts = [...accounts(), name];
    state.settings.openingBalances = { ...state.settings.openingBalances, [name]: Number(fd.get('balance')) || 0 };
    commit(); toast(`${name} added`, { undo: true });
  } else if (f.id === 'rename-account-form') {
    const from = f.dataset.name, to = checkAccountName(fd.get('name'), from); if (!to) return;
    if (to !== from) { snapshot(); moveAccount(from, to); }
    closeModal(); if (to !== from) { commit(); toast('Account renamed', { undo: true }); }
  } else if (f.id === 'delete-account-form') {
    const from = f.dataset.name, to = fd.get('to');
    if (!accounts().includes(from) || !accounts().includes(to) || from === to) return closeModal();
    snapshot(); moveAccount(from, to); closeModal(); commit(); toast(`${from} deleted · moved to ${to}`, { undo: true });
  } else if (f.id === 'balances-form') {
    snapshot();
    state.settings.openingBalances = Object.fromEntries(accounts().map(a => [a, Math.round(((Number(fd.get(a)) || 0) - accountNet(a)) * 100) / 100]));
    closeModal(); commit(); toast('Balances saved', { undo: true });
  } else if (f.id === 'edit-tx-form') {
    const t = state.transactions.find(x => x.id === f.dataset.id); if (!t) return closeModal();
    const amount = evalAmount(fd.get('amount')), date = fd.get('date');
    if (!(amount > 0) || !isValidDateKey(date)) { toast('Enter a valid amount and date'); return; }
    snapshot(); Object.assign(t, { amount, category: newCat(t.type, fd.get('category')), note: String(fd.get('note') || '').trim(), date, account: fd.get('account') });
    closeModal(); commit(); toast('Transaction updated', { undo: true });
  }
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && !$('#modal-backdrop').hidden) closeModal();
  if ((e.key === '/' || (e.key === 'k' && (e.metaKey || e.ctrlKey))) && !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName)) { e.preventDefault(); $('#smart-input').focus(); }
});
$$('.nav-item').forEach(b => b.addEventListener('click', () => setPage(b.dataset.page)));
$('.brand').addEventListener('click', e => { e.preventDefault(); setPage('dashboard'); });
$('#theme-toggle').addEventListener('click', () => { state.settings.theme = state.settings.theme === 'dark' ? 'light' : 'dark'; save(); render(); });
$('#menu-toggle').addEventListener('click', () => { $('#sidebar').classList.toggle('open'); $('#mobile-nav-backdrop').classList.toggle('show'); });
$('#mobile-nav-backdrop').addEventListener('click', () => { $('#sidebar').classList.remove('open'); $('#mobile-nav-backdrop').classList.remove('show'); });
$('#export-btn').addEventListener('click', () => {
  const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' }), a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = `lifeos-backup-${today()}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
});

/* ---------- new-day handling: roll recurring tasks, refresh "today"/"yesterday" ---------- */
function checkNewDay() {
  if (ui.lastDay === today()) return;
  ui.lastDay = today(); ui.todoDay = today(); ui.finDay = today(); ui.todoPage = 1; ui.finPage = 1; ui.selectedTaskIds.clear();
  commit(); toast('New day — recurring tasks updated, overdue tasks kept in Due');
}
setInterval(checkNewDay, 30000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) checkNewDay(); });
window.addEventListener('focus', checkNewDay);

/* ---------- auth & cloud sync ---------- */
const userIsInteracting = () => { const a = document.activeElement; return !!(a && /^(SELECT|INPUT|TEXTAREA)$/.test(a.tagName) && a.closest('#page-content,#modal')) || !$('#modal-backdrop').hidden; };
const authError = m => { $('#auth-error').textContent = m || ''; };
function friendlyAuthError(err) {
  const map = { 'auth/invalid-credential': 'Email or password is incorrect.', 'auth/email-already-in-use': 'An account already exists for this email.', 'auth/weak-password': 'Choose a password with at least 6 characters.', 'auth/invalid-email': 'Enter a valid email address.', 'auth/popup-closed-by-user': 'Google sign-in was cancelled.', 'auth/unauthorized-domain': 'Add this website domain in Firebase Authentication → Settings → Authorized domains.', 'auth/network-request-failed': 'Network error. Check your internet connection.', 'auth/api-key-not-valid.-please-pass-a-valid-api-key.': 'Firebase API key is invalid. Check NEXT_PUBLIC_FIREBASE_API_KEY in your environment variables and redeploy.' };
  return map[err?.code] || err?.message || 'Sign-in failed. Please try again.';
}
let authRequested = false;
function showAuth() { $('.sync-card strong').textContent = 'Local workspace'; $('.sync-card small').textContent = 'Autosave is on'; document.body.classList.add('auth-locked'); $('#auth-screen').hidden = !authRequested; $('#landing-screen').hidden = authRequested; $('#account-chip').hidden = true; }
function openAuth(mode) { authRequested = true; showAuthPage(mode); showAuth(); window.scrollTo(0, 0); }
function closeAuth() { authRequested = false; authError(''); showAuth(); }
$('#landing-login').addEventListener('click', () => openAuth('signin'));
$('#landing-login-2').addEventListener('click', () => openAuth('signin'));
$('#landing-signup').addEventListener('click', () => openAuth('signup'));
$('#auth-back').addEventListener('click', closeAuth);
function showApp(user) { $('.sync-card strong').textContent = 'Cloud workspace'; $('.sync-card small').textContent = 'Synced to ' + (user.email || 'your account'); document.body.classList.remove('auth-locked'); authRequested = false; $('#auth-screen').hidden = true; $('#landing-screen').hidden = true; $('#account-chip').hidden = false; $('#account-email').textContent = user.email || 'Signed in'; }
function queueCloudSave() {
  const user = currentUser;
  if (!user || applyingCloud) return;
  const payload = JSON.parse(JSON.stringify(state));
  const sent = canon(payload);
  if (sent === lastSynced) return;
  clearTimeout(cloudTimer);
  cloudTimer = setTimeout(() => {
    cloudWriteChain = cloudWriteChain.catch(() => {}).then(async () => {
      if (!currentUser || currentUser.uid !== user.uid) return;
      try {
        await setDoc(doc(db, 'users', user.uid), { data: payload, updatedAt: serverTimestamp() });
        if (currentUser?.uid === user.uid) { lastSynced = sent; $('#save-status').textContent = 'Synced to cloud'; }
      } catch (err) {
        if (currentUser?.uid === user.uid) { console.error('Cloud save failed', err); $('#save-status').textContent = 'Saved on this device · cloud sync error'; }
      }
    });
  }, 650);
}
async function loadCloudForUser(user, sequence) {
  const ref = doc(db, 'users', user.uid);
  const isCurrentSession = () => sequence === authLoadSeq && currentUser?.uid === user.uid;
  try {
    // Isolate local cache before any network await so a failed/slow account load
    // cannot briefly expose the previous account's local workspace.
    let owner = null; try { owner = localStorage.getItem(OWNER_KEY); } catch (e) {}
    if (owner && owner !== user.uid) {
      state = seed();
      try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {}
    }
    try { localStorage.setItem(OWNER_KEY, user.uid); } catch (e) {}
    const snap = await getDoc(ref);
    if (!isCurrentSession()) return;
    if (snap.exists() && snap.data()?.data) {
      applyingCloud = true; state = normalize(snap.data().data); ensureRecurring(state.tasks, today(), uid);
      try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {} applyingCloud = false;
    } else {
      ensureRecurring(state.tasks, today(), uid);
      await setDoc(ref, { data: state, updatedAt: serverTimestamp() });
      if (!isCurrentSession()) return;
      lastSynced = canon(state);
    }
    if (!isCurrentSession()) return;
    if (cloudUnsub) cloudUnsub();
    cloudUnsub = onSnapshot(ref, s => {
      if (!isCurrentSession() || s.metadata.hasPendingWrites) return;
      const remote = s.data()?.data; if (!remote) return;
      const next = normalize(remote), str = canon(next);
      if (str === lastSynced || str === canon(state)) { lastSynced = str; return; }
      lastSynced = str; applyingCloud = true; state = next; try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {} applyingCloud = false;
      if (userIsInteracting()) pendingRemoteRender = true; else render();
    }, err => { if (isCurrentSession()) console.warn('Cloud listener error', err); });
    save(); render();
  } catch (err) {
    if (!isCurrentSession()) return;
    applyingCloud = false; console.error(err); toast('Could not connect to cloud data. Check Firestore setup and rules.'); render();
  }
}
function showAuthPage(mode) {
  authMode = mode;
  $('#signin-panel').hidden = mode !== 'signin';
  $('#signup-panel').hidden = mode !== 'signup';
  authError('');
}
$('#auth-form').addEventListener('submit', async e => {
  e.preventDefault(); authError('');
  const email = $('#auth-email').value.trim(), password = $('#auth-password').value;
  $('#auth-submit').disabled = true;
  try { await signInWithEmailAndPassword(auth, email, password); }
  catch (err) { authError(friendlyAuthError(err)); } finally { $('#auth-submit').disabled = false; }
});
$('#signup-form').addEventListener('submit', async e => {
  e.preventDefault(); authError('');
  const email = $('#signup-email').value.trim(), password = $('#signup-password').value;
  if (password !== $('#signup-confirm').value) { authError('Passwords do not match.'); return; }
  $('#signup-submit').disabled = true;
  try { await createUserWithEmailAndPassword(auth, email, password); }
  catch (err) { authError(friendlyAuthError(err)); } finally { $('#signup-submit').disabled = false; }
});
$('#auth-to-signup').addEventListener('click', () => showAuthPage('signup'));
$('#auth-to-signin').addEventListener('click', () => showAuthPage('signin'));
$('#google-signin').addEventListener('click', async () => { authError(''); try { await signInWithPopup(auth, new GoogleAuthProvider()); } catch (err) { authError(friendlyAuthError(err)); } });
$('#auth-reset').addEventListener('click', async () => {
  const email = $('#auth-email').value.trim(); if (!email) { authError('Enter your email address first.'); return; }
  try { await sendPasswordResetEmail(auth, email); authError('Password reset email sent. Check your inbox.'); } catch (err) { authError(friendlyAuthError(err)); }
});
$('#auth-logout').addEventListener('click', () => signOut(auth));
onAuthStateChanged(auth, async user => {
  const prev = currentUser;
  authLoadSeq += 1;
  const sequence = authLoadSeq;
  currentUser = user;
  clearTimeout(cloudTimer);
  if (cloudUnsub) { cloudUnsub(); cloudUnsub = null; }
  if (user) {
    // Reset a different account's cached data synchronously before unlocking the UI.
    let owner = null; try { owner = localStorage.getItem(OWNER_KEY); } catch (e) {}
    if (owner && owner !== user.uid) { state = seed(); lastSynced = ''; try { localStorage.setItem(KEY, JSON.stringify(state)); localStorage.setItem(OWNER_KEY, user.uid); } catch (e) {} }
    showApp(user); await loadCloudForUser(user, sequence);
  } else {
    if (prev) { state = seed(); lastSynced = ''; try { localStorage.removeItem(KEY); localStorage.removeItem(LEGACY_KEY); localStorage.removeItem(OWNER_KEY); } catch (e) {} ui.page = 'dashboard'; render(); }
    showAuth();
  }
});

ensureRecurring(state.tasks, today(), uid);
render();
})();
