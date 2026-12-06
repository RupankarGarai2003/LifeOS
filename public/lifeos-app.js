import { initializeApp } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js';
import { getAuth, onAuthStateChanged, createUserWithEmailAndPassword, signInWithEmailAndPassword, GoogleAuthProvider, signInWithPopup, sendPasswordResetEmail, signOut } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js';
import { getFirestore, doc, getDoc, setDoc, onSnapshot, serverTimestamp } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js';
import { dkey, toDate, addDays, todayKey, nextDue, ensureRecurring, localClassify, TODO_CATEGORIES, EXPENSE_CATEGORIES, INCOME_CATEGORIES, REPEATS } from '/lifeos-logic.js';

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
const seed = () => ({ version: 2, settings: { theme: 'light', currency: 'INR', dailyLimit: 0 }, tasks: [], transactions: [] });
function normalize(x) {
  const base = seed();
  if (!x || typeof x !== 'object') return base;
  const tasks = (Array.isArray(x.tasks) ? x.tasks : []).map(t => {
    const repeat = REPEATS.includes(t.repeat) ? t.repeat : 'None';
    return {
      id: t.id || uid(), title: String(t.title || 'Untitled'), due: /^\d{4}-\d\d-\d\d$/.test(t.due || '') ? t.due : '',
      priority: ['High', 'Medium', 'Low'].includes(t.priority) ? t.priority : 'Medium', category: t.category || 'Personal',
      repeat, seriesId: repeat !== 'None' ? (t.seriesId || uid()) : '', notes: t.notes || '',
      done: typeof t.done === 'boolean' ? t.done : t.status === 'Done', completedAt: t.completedAt || '', completedTs: t.completedTs || '', createdAt: t.createdAt || ''
    };
  });
  const transactions = (Array.isArray(x.transactions) ? x.transactions : []).filter(t => t && ['income', 'expense'].includes(t.type) && Number(t.amount) > 0 && /^\d{4}-\d\d-\d\d$/.test(t.date || ''))
    .map(t => ({ id: t.id || uid(), type: t.type, amount: Number(t.amount), category: t.category || 'Other', date: t.date, note: t.note || '', createdAt: t.createdAt || '' }));
  return { version: 2, settings: { ...base.settings, ...(x.settings || {}), theme: x.settings?.theme === 'dark' ? 'dark' : 'light', dailyLimit: Number(x.settings?.dailyLimit) || 0 }, tasks, transactions };
}
function load() {
  try {
    const raw = localStorage.getItem(KEY) || localStorage.getItem(LEGACY_KEY);
    if (raw) return normalize(JSON.parse(raw));
  } catch (e) { console.warn('Could not read local data', e); }
  return seed();
}
let state = load();
let ui = { page: 'dashboard', lastDay: today(), todo: { tab: 'due', mode: 'all', date: today(), page: 1 }, fin: { mode: 'month', date: today(), page: 1 } };
let currentUser = null, cloudTimer = null, cloudUnsub = null, authMode = 'signin', applyingCloud = false, lastSynced = '', pendingRemoteRender = false;
let lastSnapshot = null, aiServerOff = false;

const canon = v => JSON.stringify(v, (k, x) => x && typeof x === 'object' && !Array.isArray(x) ? Object.keys(x).sort().reduce((o, key) => { if (x[key] !== undefined) o[key] = x[key]; return o; }, {}) : x);
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); $('#save-status').textContent = currentUser ? 'Saving…' : 'Saved on this device'; }
  catch (e) { $('#save-status').textContent = 'Storage full — export a backup'; toast('Could not save: browser storage may be full'); }
  const due = state.tasks.filter(t => !t.done).length;
  $('#task-nav-count').textContent = due;
  queueCloudSave();
}
/* any change: roll recurring tasks forward, persist, redraw */
function commit() { ensureRecurring(state.tasks, today(), uid); save(); render(); }
const snapshot = () => { lastSnapshot = JSON.stringify({ tasks: state.tasks, transactions: state.transactions }); };
function undo() { if (!lastSnapshot) return; const s = JSON.parse(lastSnapshot); state.tasks = s.tasks; state.transactions = s.transactions; lastSnapshot = null; commit(); }

/* ---------- selectors ---------- */
const incomplete = () => state.tasks.filter(t => !t.done);
const taskSort = (a, b) => (a.due || '9999').localeCompare(b.due || '9999') || (PRIORITY_RANK[a.priority] ?? 9) - (PRIORITY_RANK[b.priority] ?? 9) || a.title.localeCompare(b.title);
const doneOn = k => state.tasks.filter(t => t.done && t.completedAt === k).sort((a, b) => (b.completedTs || '').localeCompare(a.completedTs || ''));
const txOn = k => state.transactions.filter(t => t.date === k).sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
const txIn = r => state.transactions.filter(t => inRange(t.date, r)).sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt || '').localeCompare(a.createdAt || ''));
const spentIn = r => sum(txIn(r), 'expense');
const doneBetween = r => state.tasks.filter(t => t.done && inRange(t.completedAt, r)).length;
const sum = (list, type) => list.filter(t => t.type === type).reduce((n, t) => n + t.amount, 0);
const spentOn = k => sum(txOn(k), 'expense');
function byCategory(list) {
  const m = {}; list.filter(t => t.type === 'expense').forEach(t => { m[t.category] = (m[t.category] || 0) + t.amount; });
  return Object.entries(m).sort((a, b) => b[1] - a[1]);
}
function progress() {
  const t0 = today(), done = doneOn(t0).length, left = incomplete().filter(t => !t.due || t.due <= t0).length, total = done + left;
  return { done, left, total, pct: total ? Math.round(done / total * 100) : 0 };
}

/* ---------- AI: server model when configured, on-device classifier otherwise ---------- */
async function aiClassify(text) {
  const local = localClassify(text, today());
  if (!currentUser || aiServerOff) return local;
  try {
    const ctrl = new AbortController(); const timer = setTimeout(() => ctrl.abort(), 7000);
    const token = await currentUser.getIdToken();
    const res = await fetch('/api/classify', { method: 'POST', signal: ctrl.signal, headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }, body: JSON.stringify({ text, today: today(), weekday: new Date().toLocaleDateString('en-US', { weekday: 'long' }) }) });
    clearTimeout(timer);
    if (!res.ok) { if (res.status === 501 || res.status === 401) aiServerOff = true; return local; }
    const r = await res.json(), out = { ...local, source: 'ai' };
    if (['todo', 'expense', 'income'].includes(r.kind)) out.kind = r.kind; else return local;
    if (typeof r.title === 'string' && r.title.trim()) { out.todoTitle = r.title.trim().slice(0, 140); out.txNote = out.todoTitle; }
    if (Number(r.amount) > 0) out.amount = Number(r.amount);
    if (typeof r.category === 'string' && r.category.trim()) { out.category = out.txCategory = r.category.trim().slice(0, 30); }
    if (/^\d{4}-\d\d-\d\d$/.test(r.due || '')) { out.due = r.due; if (r.due <= today()) out.txDate = r.due; }
    if (REPEATS.includes(r.repeat)) out.repeat = r.repeat;
    if (['High', 'Medium', 'Low'].includes(r.priority)) out.priority = r.priority;
    return out;
  } catch (e) { return local; }
}
function makeTask(o) {
  const repeat = REPEATS.includes(o.repeat) ? o.repeat : 'None';
  return { id: uid(), title: o.title, due: o.due || today(), priority: o.priority || 'Medium', category: o.category || 'Personal', repeat, seriesId: repeat !== 'None' ? uid() : '', notes: o.notes || '', done: false, completedAt: '', completedTs: '', createdAt: new Date().toISOString() };
}
function makeTx(o) {
  let date = /^\d{4}-\d\d-\d\d$/.test(o.date || '') ? o.date : today();
  if (date > today()) date = today();   /* money entries can't be in the future */
  return { id: uid(), type: o.type, amount: Number(o.amount), category: o.category || 'Other', date, note: o.note || '', createdAt: new Date().toISOString() };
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
    state.transactions.push(makeTx({ type, amount: r.amount, category: type === 'income' ? (r.kind === 'income' ? r.txCategory : 'Other') : (r.kind === 'expense' ? r.txCategory : localClassify(raw).txCategory), note: r.txNote, date: r.txDate || (r.due && r.due <= today() ? r.due : today()) }));
    commit();
    toast(`Added to Finance · ${type === 'income' ? '+' : '−'}${money(r.amount)} · ${state.transactions.at(-1).category}${state.transactions.at(-1).date !== today() ? ' · ' + dueLabel(state.transactions.at(-1).date) : ''}`, { undo: true, alt: { label: 'Make it a task', run: () => { undo(); applySmart(r, raw, 'todo'); } } });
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
const opts = (list, sel) => list.map(v => `<option ${v === sel ? 'selected' : ''}>${esc(v)}</option>`).join('');

/* ---------- shared UI pieces ---------- */
function head(title, sub, actions = '') { return `<div class="page-head"><div><div class="eyebrow">${esc(fmtDay(today()).toUpperCase())}</div><h1>${title}</h1><p>${sub}</p></div><div class="head-actions">${actions}</div></div>`; }
function stat(label, value, foot, tone = '') { return `<div class="stat-card ${tone}"><div class="stat-top">${label}</div><div class="stat-value">${value}</div><div class="stat-foot">${foot}</div></div>`; }
function taskRow(t) {
  const over = !t.done && t.due && t.due < today();
  return `<div class="task-row ${t.done ? 'is-done' : ''}"><input class="task-check" type="checkbox" data-act="toggle" data-id="${t.id}" ${t.done ? 'checked' : ''} aria-label="Mark ${t.done ? 'not done' : 'done'}">
    <div class="task-info"><div class="task-name">${esc(t.title)}</div><div class="task-meta"><span class="cat">${esc(t.category)}</span><span class="${over ? 'late' : ''}">${t.done ? '✓ ' + esc(dueLabel(t.completedAt)) : (over ? 'Overdue · ' : '') + esc(dueLabel(t.due))}</span>${t.repeat !== 'None' ? `<span class="rep">↻ ${esc(t.repeat)}</span>` : ''}${t.notes ? `<span title="${esc(t.notes)}">✎ note</span>` : ''}</div></div>
    <span class="priority ${t.priority}">${t.priority}</span>
    <button class="icon-btn" data-act="edit-task" data-id="${t.id}" title="Edit" aria-label="Edit task">✎</button><button class="icon-btn danger" data-act="del-task" data-id="${t.id}" title="Delete" aria-label="Delete task">🗑</button></div>`;
}
const group = (title, list, tone = '') => list.length ? `<div class="group ${tone}"><div class="group-title">${title} <b>${list.length}</b></div>${list.map(taskRow).join('')}</div>` : '';
const empty = (icon, title, sub) => `<div class="empty"><div class="empty-icon">${icon}</div><strong>${title}</strong><p>${sub}</p></div>`;
function txRow(t, showDate = false) {
  return `<div class="tx-row"><div class="tx-dot ${t.type}">${t.type === 'income' ? '↓' : '↑'}</div><div class="task-info"><div class="task-name">${esc(t.note || t.category)}</div><div class="task-meta"><span class="cat">${esc(t.category)}</span>${showDate ? `<span>${esc(dueLabel(t.date))}</span>` : ''}</div></div>
    <div class="tx-amt ${t.type}">${t.type === 'income' ? '+' : '−'}${money(t.amount)}</div><button class="icon-btn" data-act="edit-tx" data-id="${t.id}" title="Edit" aria-label="Edit">✎</button><button class="icon-btn danger" data-act="del-tx" data-id="${t.id}" title="Delete" aria-label="Delete">🗑</button></div>`;
}

/* ---------- date ranges & pagination (shared by Todo and Finance) ---------- */
const PAGE_SIZE = 10;
const monthStart = k => k.slice(0, 8) + '01';
const monthEnd = k => { const d = toDate(k); return dkey(new Date(d.getFullYear(), d.getMonth() + 1, 0, 12)); };
const ALL_TIME = ['0000-00-00', '9999-99-99'];
const rangeOf = v => v.mode === 'day' ? [v.date, v.date] : v.mode === 'week' ? [addDays(v.date, -6), v.date] : v.mode === 'month' ? [monthStart(v.date), monthEnd(v.date)] : ALL_TIME;
const inRange = (k, [a, b]) => !!k && k >= a && k <= b;
const viewOf = scope => scope === 'todo' ? ui.todo : ui.fin;
function shiftView(v, dir) {
  if (v.mode === 'day') v.date = addDays(v.date, dir);
  else if (v.mode === 'week') v.date = addDays(v.date, 7 * dir);
  else if (v.mode === 'month') { const d = toDate(monthStart(v.date)); d.setMonth(d.getMonth() + dir); v.date = dkey(d); }
  v.page = 1;
}
function rangeLabel(v) {
  const [a, b] = rangeOf(v);
  if (v.mode === 'day') return v.date === today() ? 'Today · ' + fmtDay(v.date) : v.date === yesterday() ? 'Yesterday · ' + fmtDay(v.date) : toDate(v.date).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  if (v.mode === 'week') return `${fmtDay(a)} – ${fmtDay(b)}`;
  if (v.mode === 'month') return toDate(a).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
  return 'All time';
}
function rangeBar(scope, v, allowFuture) {
  const modes = [['day', 'Day'], ['week', '7 days'], ['month', 'Month'], ['all', 'All']], [, b] = rangeOf(v);
  const nextOff = v.mode === 'all' || (!allowFuture && b >= today());
  return `<div class="range-bar"><div class="tabs seg" role="tablist" aria-label="Date range">${modes.map(([m, l]) => `<button class="tab ${v.mode === m ? 'on' : ''}" data-act="mode" data-scope="${scope}" data-mode="${m}">${l}</button>`).join('')}</div>
    <div class="pager"><button class="pg-arrow" data-act="shift" data-scope="${scope}" data-dir="-1" ${v.mode === 'all' ? 'disabled' : ''} aria-label="Previous">‹</button><div class="pg-label"><b>${esc(rangeLabel(v))}</b></div><button class="pg-arrow" data-act="shift" data-scope="${scope}" data-dir="1" ${nextOff ? 'disabled' : ''} aria-label="Next">›</button></div>
    ${v.mode !== 'all' ? `<input class="field date-jump" type="date" data-act="date" data-scope="${scope}" value="${v.date}" ${allowFuture ? '' : `max="${today()}"`} aria-label="Jump to date"><button class="secondary-btn compact" data-act="today" data-scope="${scope}">Today</button>` : ''}</div>`;
}
function paginate(list, v) {
  const pages = Math.max(1, Math.ceil(list.length / PAGE_SIZE));
  v.page = Math.min(Math.max(1, v.page || 1), pages);
  const s = (v.page - 1) * PAGE_SIZE;
  return { items: list.slice(s, s + PAGE_SIZE), pages, page: v.page, total: list.length, from: list.length ? s + 1 : 0, to: Math.min(list.length, s + PAGE_SIZE) };
}
function pageBar(scope, p) {
  if (!p.total) return '';
  const info = `<small>Showing ${p.from}–${p.to} of ${p.total}</small>`;
  if (p.pages <= 1) return `<div class="pagination">${info}</div>`;
  const nums = [...new Set([1, p.pages, p.page - 1, p.page, p.page + 1])].filter(n => n >= 1 && n <= p.pages).sort((a, b) => a - b);
  let html = '', prev = 0;
  nums.forEach(n => { if (n - prev > 1) html += '<span class="pn-gap">…</span>'; html += `<button class="pn ${n === p.page ? 'on' : ''}" data-act="page" data-scope="${scope}" data-n="${n}">${n}</button>`; prev = n; });
  return `<div class="pagination">${info}<div class="pn-wrap"><button class="pn" data-act="page" data-scope="${scope}" data-n="${p.page - 1}" ${p.page <= 1 ? 'disabled' : ''} aria-label="Previous page">‹ Prev</button>${html}<button class="pn" data-act="page" data-scope="${scope}" data-n="${p.page + 1}" ${p.page >= p.pages ? 'disabled' : ''} aria-label="Next page">Next ›</button></div></div>`;
}
/* render a page of items, inserting a header whenever the group label changes */
function groupedRows(items, labelOf, rowFn, toneOf = () => '') {
  let last = null, out = '';
  items.forEach(it => { const l = labelOf(it); if (l !== last) { out += `<div class="list-head ${toneOf(it)}">${esc(l)}</div>`; last = l; } out += rowFn(it); });
  return out;
}

/* ---------- Dashboard ---------- */
const weekRange = () => [addDays(today(), -6), today()];
const prevWeekRange = () => [addDays(today(), -13), addDays(today(), -7)];
const monthRangeNow = () => [monthStart(today()), today()];
function insights() {
  const out = [], t0 = today(), inc = incomplete(), over = inc.filter(t => t.due && t.due < t0).sort(taskSort);
  if (over.length) out.push({ tone: 'warn', title: `${over.length} overdue task${over.length > 1 ? 's' : ''}`, body: `Start with “${over[0].title}” — waiting since ${fmtDay(over[0].due)}. Overdue tasks stay in Due until you finish them.` });
  const high = inc.filter(t => t.priority === 'High' && (!t.due || t.due === t0));
  if (high.length) out.push({ tone: 'warn', title: 'High-priority work today', body: `“${high[0].title}”${high.length > 1 ? ` and ${high.length - 1} more` : ''} should come first.` });
  const sT = spentOn(t0), sY = spentOn(yesterday()), lim = state.settings.dailyLimit;
  if (lim > 0 && sT > lim) out.push({ tone: 'bad', title: 'Over your daily limit', body: `You have spent ${money(sT)} against a limit of ${money(lim)}.` });
  else if (lim > 0 && sT > lim * 0.8) out.push({ tone: 'warn', title: 'Close to your daily limit', body: `${money(lim - sT)} left of ${money(lim)} today.` });
  if (sY > 0 && sT > sY * 1.2 && sT > 0) out.push({ tone: 'warn', title: 'Spending is up on yesterday', body: `${money(sT)} today vs ${money(sY)} yesterday (+${Math.round((sT / sY - 1) * 100)}%).` });
  else if (sY > 0 && sT < sY * 0.8) out.push({ tone: 'good', title: 'Spending is lower than yesterday', body: `${money(sT)} today vs ${money(sY)} yesterday.` });
  const w1 = spentIn(weekRange()), w0 = spentIn(prevWeekRange());
  if (w0 > 0 && w1 > w0 * 1.15) out.push({ tone: 'warn', title: 'Weekly spending is up', body: `${money(w1)} in the last 7 days vs ${money(w0)} the 7 days before (+${Math.round((w1 / w0 - 1) * 100)}%).` });
  else if (w0 > 0 && w1 < w0 * 0.85) out.push({ tone: 'good', title: 'Weekly spending is down', body: `${money(w1)} in the last 7 days vs ${money(w0)} the 7 days before.` });
  const top = byCategory(txOn(t0))[0]; if (top && sT > 0) out.push({ tone: 'info', title: `Biggest category today: ${top[0]}`, body: `${money(top[1])} — ${Math.round(top[1] / sT * 100)}% of today’s spending.` });
  const pr = progress(); if (pr.total && pr.pct === 100) out.push({ tone: 'good', title: 'Everything due is done', body: 'Nice — nothing left on today’s list.' });
  if (!out.length) out.push({ tone: 'info', title: 'You are all set', body: 'Type something like “spent 250 on lunch” or “call dentist tomorrow” in the bar above — AI files it in the right place.' });
  return out.slice(0, 4);
}
function dashboard() {
  const t0 = today(), inc = incomplete(), over = inc.filter(t => t.due && t.due < t0), dueNow = inc.filter(t => !t.due || t.due <= t0).sort(taskSort);
  const pr = progress(), sT = spentOn(t0), sY = spentOn(yesterday()), lim = state.settings.dailyLimit;
  const delta = sY ? Math.round((sT / sY - 1) * 100) : null;
  const wk = txIn(weekRange()), mo = txIn(monthRangeNow()), incMo = sum(mo, 'income'), spMo = sum(mo, 'expense');
  const days7 = Array.from({ length: 7 }, (_, i) => addDays(t0, -i)), vals7 = days7.map(spentOn), max7 = Math.max(...vals7, 1);
  const doneWk = doneBetween(weekRange()), doneMo = doneBetween(monthRangeNow());
  const latest = [...state.transactions].sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt || '').localeCompare(a.createdAt || '')).slice(0, 4);
  return head(greeting() + '.', 'Your day at a glance — plus the last 7 days and this month.', `<button class="secondary-btn" data-act="go" data-page="finance">＋ Spending</button><button class="primary-btn" data-act="go" data-page="todo">＋ Task</button>`)
  + `<div class="grid stats-grid">
    ${stat('Due now', dueNow.length, over.length ? `${over.length} overdue` : 'Nothing overdue', over.length ? 'warn' : '')}
    ${stat('Done today', pr.done, `${doneOn(yesterday()).length} done yesterday`, 'good')}
    ${stat('Spent today', money(sT), delta === null ? 'No spending yesterday' : `${delta >= 0 ? '▲' : '▼'} ${Math.abs(delta)}% vs yesterday`, lim && sT > lim ? 'bad' : '')}
    ${stat('Income today', money(sum(txOn(t0), 'income')), `Net ${money(sum(txOn(t0), 'income') - sT)}`)}
    ${stat('Done · last 7 days', doneWk, `${doneMo} done this month`, 'good')}
    ${stat('Spent · last 7 days', money(sum(wk, 'expense')), `Avg ${money(sum(wk, 'expense') / 7)}/day`)}
    ${stat('Spent · this month', money(spMo), `${mo.filter(t => t.type === 'expense').length} expense${mo.filter(t => t.type === 'expense').length === 1 ? '' : 's'}`)}
    ${stat('Income · this month', money(incMo), `Net ${money(incMo - spMo)}`, incMo - spMo < 0 ? 'bad' : 'good')}</div>
  <div class="grid dash-grid"><div>
    <section class="panel"><div class="panel-head"><div class="panel-title">Today’s priorities</div><button class="link-btn" data-act="go" data-page="todo">Open Todo →</button></div>
      ${dueNow.length ? dueNow.slice(0, 6).map(taskRow).join('') + (dueNow.length > 6 ? `<p class="more">+ ${dueNow.length - 6} more in Todo</p>` : '') : empty('✓', 'Nothing due', 'Add a task above, or enjoy the clear list.')}</section>
    <section class="panel"><div class="panel-head"><div class="panel-title">Latest transactions</div><button class="link-btn" data-act="go" data-page="finance">Open Finance →</button></div>
      ${latest.map(t => txRow(t, true)).join('') || empty('₹', 'No transactions yet', 'Try “spent 120 on coffee”.')}</section></div>
  <div>
    <section class="panel center"><div class="panel-title left">Today’s progress</div><div class="ring" style="--p:${pr.pct}"><div><strong>${pr.pct}%</strong><small>${pr.done}/${pr.total || 0} done</small></div></div></section>
    <section class="panel"><div class="panel-title">Spending · last 7 days</div>
      ${days7.map((k, i) => `<div class="cmp"><span>${k === t0 ? 'Today' : k === yesterday() ? 'Yesterday' : esc(fmtDay(k))}</span><div class="bar"><i style="width:${vals7[i] / max7 * 100}%"></i></div><b>${money(vals7[i])}</b></div>`).join('')}
      ${lim > 0 ? `<div class="limit"><div class="bar ${sT > lim ? 'over' : ''}"><i style="width:${Math.min(100, sT / lim * 100)}%"></i></div><small>${money(sT)} of ${money(lim)} daily limit</small></div>` : '<small class="muted">Set a daily limit in Finance to track it here.</small>'}</section>
    <section class="panel"><div class="panel-title">AI insights</div>${insights().map(i => `<article class="insight ${i.tone}"><strong>${esc(i.title)}</strong><p>${esc(i.body)}</p></article>`).join('')}</section></div></div>`;
}

/* ---------- Todo ---------- */
function todoPage() {
  const v = ui.todo, t0 = today(), r = rangeOf(v), inc = incomplete();
  const dueList = inc.filter(t => v.mode === 'all' || inRange(t.due, r)).sort(taskSort);
  const doneList = state.tasks.filter(t => t.done && (v.mode === 'all' || inRange(t.completedAt, r))).sort((a, b) => (b.completedTs || b.completedAt || '').localeCompare(a.completedTs || a.completedAt || ''));
  const list = v.tab === 'due' ? dueList : doneList, p = paginate(list, v);
  const bucket = t => !t.due ? 'No date' : t.due < t0 ? 'Overdue' : t.due === t0 ? 'Due today' : 'Upcoming';
  let body;
  if (!p.total) body = v.tab === 'due' ? empty('🎉', 'Nothing due here', v.mode === 'all' ? 'No incomplete tasks. New ones land here automatically.' : 'No open tasks with a due date in this period.') : empty('☐', 'Nothing completed here', 'Tick a task and it moves to Done instantly.');
  else if (v.tab === 'due') body = groupedRows(p.items, t => v.mode === 'day' ? dueLabel(t.due) : bucket(t) === 'Due today' || bucket(t) === 'Overdue' || v.mode === 'all' ? bucket(t) : fmtDay(t.due), taskRow, t => bucket(t) === 'Overdue' ? 'late' : '');
  else body = groupedRows(p.items, t => dueLabel(t.completedAt), taskRow);
  const overdue = inc.filter(t => t.due && t.due < t0).length;
  return head('Todo', 'Browse any date — Due shows open tasks, Done shows what you finished.', '')
  + `<div class="grid stats-grid">
    ${stat('Due now', inc.filter(t => !t.due || t.due <= t0).length, overdue ? `${overdue} overdue` : 'Nothing overdue', overdue ? 'warn' : '')}
    ${stat('Upcoming', inc.filter(t => t.due && t.due > t0).length, 'Scheduled after today')}
    ${stat('Done today', doneOn(t0).length, `${doneOn(yesterday()).length} done yesterday`, 'good')}
    ${stat('Done · last 7 days', doneBetween(weekRange()), `${doneBetween(monthRangeNow())} this month`, 'good')}</div>
  <section class="panel"><form id="task-form" class="add-form">
      <input class="field grow" name="title" placeholder="Add a task… e.g. “Submit report by Friday, urgent” or “Gym every Monday”" autocomplete="off" required>
      <input class="field" type="date" name="due" value="${v.mode === 'day' ? v.date : t0}" aria-label="Due date">
      <select class="field" name="priority" aria-label="Priority"><option value="">Priority: Auto</option>${opts(['High', 'Medium', 'Low'])}</select>
      <select class="field" name="category" aria-label="Category"><option value="">Category: Auto (AI)</option>${opts(TODO_CATEGORIES)}</select>
      <select class="field" name="repeat" aria-label="Repeat">${REPEATS.map(x => `<option value="${x}">${x === 'None' ? 'No repeat' : 'Repeat: ' + x}</option>`).join('')}</select>
      <button class="primary-btn" type="submit">Add</button></form></section>
  <div class="toolbar"><div class="tabs"><button class="tab ${v.tab === 'due' ? 'on' : ''}" data-act="tab" data-tab="due">Due <b>${dueList.length}</b></button><button class="tab ${v.tab === 'done' ? 'on' : ''}" data-act="tab" data-tab="done">Done <b>${doneList.length}</b></button></div></div>
  ${rangeBar('todo', v, true)}
  <section class="panel list-panel">${body}${pageBar('todo', p)}</section>`;
}

/* ---------- Finance ---------- */
function financePage() {
  const v = ui.fin, r = rangeOf(v), list = txIn(r), spent = sum(list, 'expense'), inc = sum(list, 'income');
  const lim = state.settings.dailyLimit, cats = byCategory(list), maxCat = cats[0]?.[1] || 1;
  const wk = txIn(weekRange()), mo = txIn(monthRangeNow()), incMo = sum(mo, 'income'), spMo = sum(mo, 'expense');
  let spentFoot;
  if (v.mode === 'day') spentFoot = `vs ${money(spentOn(addDays(v.date, -1)))} the day before`;
  else if (v.mode === 'all') { const n = new Set(list.filter(t => t.type === 'expense').map(t => t.date)).size; spentFoot = n ? `Avg ${money(spent / n)} per spending day` : 'No spending yet'; }
  else { const end = r[1] > today() ? today() : r[1], days = Math.max(1, Math.round((toDate(end) - toDate(r[0])) / 864e5) + 1); spentFoot = `Avg ${money(spent / days)}/day`; }
  const showLimit = lim > 0 && v.mode === 'day', p = paginate(list, v), showDate = v.mode !== 'day';
  const rows = !p.total ? empty('₹', 'No transactions', 'Nothing in this period. Add one above, or pick another date.')
    : showDate ? groupedRows(p.items, t => dueLabel(t.date), t => txRow(t)) : p.items.map(t => txRow(t)).join('');
  return head('Finance', 'Browse spending and income for any day, week, month or all time.', '')
  + `<div class="grid stats-grid">
    ${stat('Spent today', money(spentOn(today())), `Income ${money(sum(txOn(today()), 'income'))}`, lim && spentOn(today()) > lim ? 'bad' : '')}
    ${stat('Spent · last 7 days', money(sum(wk, 'expense')), `Income ${money(sum(wk, 'income'))}`)}
    ${stat('Spent · this month', money(spMo), `${mo.length} transaction${mo.length === 1 ? '' : 's'}`)}
    ${stat('Income · this month', money(incMo), `Net ${money(incMo - spMo)}`, incMo - spMo < 0 ? 'bad' : 'good')}</div>
  <div class="toolbar">${rangeBar('fin', v, false)}<form id="limit-form" class="limit-form"><label>Daily limit <input class="field sm" name="limit" type="number" min="0" step="1" value="${lim || ''}" placeholder="off"></label><button class="secondary-btn compact" type="submit">Set</button></form></div>
  <div class="grid stats-grid three">${stat('Spent · ' + (v.mode === 'all' ? 'all time' : v.mode === 'day' ? 'selected day' : v.mode === 'week' ? '7 days' : 'month'), money(spent), spentFoot, showLimit && spent > lim ? 'bad' : '')}${stat('Income', money(inc), `${list.filter(t => t.type === 'income').length} entries`, 'good')}${stat('Net', money(inc - spent), `${list.length} transaction${list.length === 1 ? '' : 's'}`, inc - spent < 0 ? 'bad' : '')}</div>
  ${showLimit ? `<section class="panel"><div class="limit"><div class="bar ${spent > lim ? 'over' : ''}"><i style="width:${Math.min(100, spent / lim * 100)}%"></i></div><small>${money(spent)} of ${money(lim)} daily limit${spent > lim ? ' — exceeded' : ` — ${money(lim - spent)} left`}</small></div></section>` : ''}
  <section class="panel"><form id="tx-form" class="add-form">
    <select class="field" name="type" aria-label="Type"><option value="expense">Expense</option><option value="income">Income</option></select>
    <input class="field" name="amount" type="number" min="0.01" step="0.01" placeholder="Amount" required style="max-width:130px">
    <input class="field grow" name="note" placeholder="What was it? e.g. “lunch at Subway” — AI picks the category" autocomplete="off">
    <input class="field" type="date" name="date" value="${v.mode === 'day' ? v.date : today()}" max="${today()}" aria-label="Date">
    <select class="field" name="category" aria-label="Category"><option value="">Category: Auto (AI)</option>${opts(EXPENSE_CATEGORIES)}</select>
    <button class="primary-btn" type="submit">Add</button></form></section>
  <div class="grid dash-grid"><section class="panel list-panel"><div class="panel-title pad">Transactions · ${esc(rangeLabel(v))}</div>${rows}${pageBar('fin', p)}</section>
  <section class="panel"><div class="panel-title">By category</div>${cats.map(([c, x]) => `<div class="cmp"><span>${esc(c)}</span><div class="bar"><i style="width:${x / maxCat * 100}%"></i></div><b>${money(x)}</b></div>`).join('') || '<p class="muted">No spending to break down.</p>'}</section></div>`;
}

/* ---------- render ---------- */
function render() {
  const pages = { dashboard, todo: todoPage, finance: financePage };
  if (!pages[ui.page]) ui.page = 'dashboard';
  $('#page-content').innerHTML = pages[ui.page]();
  $$('.nav-item').forEach(b => b.classList.toggle('active', b.dataset.page === ui.page));
  $('#crumb').textContent = { dashboard: 'Dashboard', todo: 'Todo', finance: 'Finance' }[ui.page];
  $('#task-nav-count').textContent = incomplete().length;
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
function editTaskModal(id) {
  const t = state.tasks.find(x => x.id === id); if (!t) return;
  openModal(`<form id="edit-task-form" data-id="${id}"><h2>Edit task</h2>
    <label>Title<input class="field" name="title" value="${esc(t.title)}" required></label>
    <div class="row2"><label>Due date<input class="field" type="date" name="due" value="${esc(t.due)}"></label><label>Priority<select class="field" name="priority">${opts(['High', 'Medium', 'Low'], t.priority)}</select></label></div>
    <div class="row2"><label>Category<select class="field" name="category">${opts(TODO_CATEGORIES.includes(t.category) ? TODO_CATEGORIES : [...TODO_CATEGORIES, t.category], t.category)}</select></label><label>Repeat<select class="field" name="repeat">${opts(REPEATS, t.repeat)}</select></label></div>
    <label>Notes<textarea class="field" name="notes" rows="3">${esc(t.notes)}</textarea></label>
    <div class="modal-actions"><button type="button" class="secondary-btn" data-act="close-modal">Cancel</button><button class="primary-btn" type="submit">Save</button></div></form>`);
}
function editTxModal(id) {
  const t = state.transactions.find(x => x.id === id); if (!t) return;
  const cats = t.type === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
  openModal(`<form id="edit-tx-form" data-id="${id}"><h2>Edit ${t.type}</h2>
    <div class="row2"><label>Amount<input class="field" name="amount" type="number" min="0.01" step="0.01" value="${t.amount}" required></label><label>Category<select class="field" name="category">${opts(cats.includes(t.category) ? cats : [...cats, t.category], t.category)}</select></label></div>
    <label>Note<input class="field" name="note" value="${esc(t.note)}"></label>
    <label>Date<input class="field" type="date" name="date" value="${esc(t.date)}" max="${today()}" required></label>
    <div class="modal-actions"><button type="button" class="secondary-btn" data-act="close-modal">Cancel</button><button class="primary-btn" type="submit">Save</button></div></form>`);
}
function deleteTask(id) {
  const t = state.tasks.find(x => x.id === id); if (!t) return;
  snapshot();
  state.tasks = state.tasks.filter(x => x.id !== id);
  if (t.seriesId) state.tasks.forEach(x => { if (x.seriesId === t.seriesId) { x.repeat = 'None'; x.seriesId = ''; } });
  commit(); toast(t.repeat !== 'None' ? 'Task deleted and repeating stopped' : 'Task deleted', { undo: true });
}
function deleteTx(id) { snapshot(); state.transactions = state.transactions.filter(x => x.id !== id); commit(); toast('Transaction deleted', { undo: true }); }

document.addEventListener('click', e => {
  const el = e.target.closest('[data-act]'); if (!el) { if (e.target === $('#modal-backdrop')) closeModal(); return; }
  const a = el.dataset.act;
  if (a === 'toggle') return;               /* handled on change */
  if (a === 'go') setPage(el.dataset.page);
  else if (a === 'tab') { ui.todo.tab = el.dataset.tab; ui.todo.page = 1; render(); }
  else if (a === 'mode') { const v = viewOf(el.dataset.scope); v.mode = el.dataset.mode; v.page = 1; render(); }
  else if (a === 'shift') { shiftView(viewOf(el.dataset.scope), +el.dataset.dir); render(); }
  else if (a === 'today') { const v = viewOf(el.dataset.scope); v.date = today(); v.page = 1; render(); }
  else if (a === 'page') { viewOf(el.dataset.scope).page = +el.dataset.n; render(); $('.list-panel')?.scrollIntoView({ block: 'nearest' }); }
  else if (a === 'edit-task') editTaskModal(el.dataset.id);
  else if (a === 'edit-tx') editTxModal(el.dataset.id);
  else if (a === 'del-task') deleteTask(el.dataset.id);
  else if (a === 'del-tx') deleteTx(el.dataset.id);
  else if (a === 'close-modal') closeModal();
});
document.addEventListener('change', e => {
  const el = e.target.closest('[data-act="toggle"]'); if (el) return toggleTask(el.dataset.id, el.checked);
  const d = e.target.closest('[data-act="date"]');
  if (d && /^\d{4}-\d\d-\d\d$/.test(d.value)) { const v = viewOf(d.dataset.scope); v.date = d.value; v.page = 1; render(); }
});
document.addEventListener('submit', async e => {
  const f = e.target; if (!f.id || f.id === 'auth-form') return;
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
    state.tasks.push(makeTask({ title: cleanTitle, due: fd.get('due') === today() && r.due ? r.due : (fd.get('due') || r.due), priority: fd.get('priority') || r.priority, category: fd.get('category') || r.category, repeat }));
    commit(); toast('Task added to Due', { undo: true });
  } else if (f.id === 'tx-form') {
    const note = String(fd.get('note') || '').trim(), type = fd.get('type'), amount = Number(fd.get('amount'));
    let category = fd.get('category');
    if (type === 'income' && !category) category = 'Other';
    if (!category) category = note ? (await aiClassify(`${note} ${amount}`)).txCategory : 'Other';
    snapshot();
    const date = /^\d{4}-\d\d-\d\d$/.test(fd.get('date') || '') ? fd.get('date') : today();
    state.transactions.push(makeTx({ type, amount, category, note, date }));
    commit(); toast(`${type === 'income' ? 'Income' : 'Expense'} added · ${category}${date !== today() ? ' · ' + dueLabel(date) : ''}`, { undo: true });
  } else if (f.id === 'limit-form') {
    state.settings.dailyLimit = Math.max(0, Number(fd.get('limit')) || 0); save(); render();
    toast(state.settings.dailyLimit ? `Daily limit set to ${money(state.settings.dailyLimit)}` : 'Daily limit turned off');
  } else if (f.id === 'edit-task-form') {
    const t = state.tasks.find(x => x.id === f.dataset.id); if (!t) return closeModal();
    snapshot();
    const repeat = fd.get('repeat');
    Object.assign(t, { title: String(fd.get('title')).trim() || t.title, due: fd.get('due') || '', priority: fd.get('priority'), category: fd.get('category'), notes: String(fd.get('notes') || '').trim() });
    if (repeat !== t.repeat) {
      if (repeat === 'None') { state.tasks.forEach(x => { if (x.seriesId && x.seriesId === t.seriesId) { x.repeat = 'None'; x.seriesId = ''; } }); t.repeat = 'None'; t.seriesId = ''; }
      else { const sid = t.seriesId || uid(); state.tasks.forEach(x => { if (x.seriesId === sid) x.repeat = repeat; }); t.repeat = repeat; t.seriesId = sid; if (!t.due) t.due = today(); }
    }
    closeModal(); commit(); toast('Task updated', { undo: true });
  } else if (f.id === 'edit-tx-form') {
    const t = state.transactions.find(x => x.id === f.dataset.id); if (!t) return closeModal();
    snapshot(); Object.assign(t, { amount: Number(fd.get('amount')), category: fd.get('category'), note: String(fd.get('note') || '').trim(), date: /^\d{4}-\d\d-\d\d$/.test(fd.get('date') || '') ? fd.get('date') : t.date });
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
  const old = ui.lastDay; ui.lastDay = today();
  if (ui.todo.date === old) ui.todo.date = today();
  if (ui.fin.date === old) ui.fin.date = today();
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
function showAuth() { $('.sync-card strong').textContent = 'Local workspace'; $('.sync-card small').textContent = 'Autosave is on'; document.body.classList.add('auth-locked'); $('#auth-screen').hidden = false; $('#account-chip').hidden = true; }
function showApp(user) { $('.sync-card strong').textContent = 'Cloud workspace'; $('.sync-card small').textContent = 'Synced to ' + (user.email || 'your account'); document.body.classList.remove('auth-locked'); $('#auth-screen').hidden = true; $('#account-chip').hidden = false; $('#account-email').textContent = user.email || 'Signed in'; }
function queueCloudSave() {
  if (!currentUser || applyingCloud) return;
  if (canon(state) === lastSynced) return;
  clearTimeout(cloudTimer);
  cloudTimer = setTimeout(async () => {
    try { const sent = canon(state); await setDoc(doc(db, 'users', currentUser.uid), { data: state, updatedAt: serverTimestamp() }); lastSynced = sent; $('#save-status').textContent = 'Synced to cloud'; }
    catch (err) { console.error('Cloud save failed', err); $('#save-status').textContent = 'Saved on this device · cloud sync error'; }
  }, 650);
}
async function loadCloudForUser(user) {
  const ref = doc(db, 'users', user.uid);
  try {
    const snap = await getDoc(ref);
    let owner = null; try { owner = localStorage.getItem(OWNER_KEY); } catch (e) {}
    if (owner && owner !== user.uid && !(snap.exists() && snap.data()?.data)) { state = seed(); try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {} }
    try { localStorage.setItem(OWNER_KEY, user.uid); } catch (e) {}
    if (snap.exists() && snap.data()?.data) { applyingCloud = true; state = normalize(snap.data().data); ensureRecurring(state.tasks, today(), uid); try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {} applyingCloud = false; }
    else { ensureRecurring(state.tasks, today(), uid); await setDoc(ref, { data: state, updatedAt: serverTimestamp() }); lastSynced = canon(state); }
    if (cloudUnsub) cloudUnsub();
    cloudUnsub = onSnapshot(ref, s => {
      if (s.metadata.hasPendingWrites) return;
      const remote = s.data()?.data; if (!remote) return;
      const next = normalize(remote), str = canon(next);
      if (str === lastSynced || str === canon(state)) { lastSynced = str; return; }
      lastSynced = str; applyingCloud = true; state = next; try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {} applyingCloud = false;
      if (userIsInteracting()) pendingRemoteRender = true; else render();
    }, err => console.warn('Cloud listener error', err));
    save(); render();       /* save() pushes the cleaned-up (3-section) data back to the cloud */
  } catch (err) { applyingCloud = false; console.error(err); toast('Could not connect to cloud data. Check Firestore setup and rules.'); render(); }
}
$('#auth-form').addEventListener('submit', async e => {
  e.preventDefault(); authError('');
  const email = $('#auth-email').value.trim(), password = $('#auth-password').value;
  $('#auth-submit').disabled = true;
  try { if (authMode === 'signup') await createUserWithEmailAndPassword(auth, email, password); else await signInWithEmailAndPassword(auth, email, password); }
  catch (err) { authError(friendlyAuthError(err)); } finally { $('#auth-submit').disabled = false; }
});
$('#auth-toggle').addEventListener('click', () => {
  authMode = authMode === 'signin' ? 'signup' : 'signin';
  $('#auth-title').textContent = authMode === 'signup' ? 'Create your LIFEOS account' : 'Welcome back';
  $('#auth-subtitle').textContent = authMode === 'signup' ? 'Create one account to access your LIFEOS data across devices.' : 'Sign in to securely access your personal command center on any device.';
  $('#auth-submit').textContent = authMode === 'signup' ? 'Create account' : 'Sign in';
  $('#auth-toggle').textContent = authMode === 'signup' ? 'I already have an account' : 'Create an account';
  $('#auth-password').autocomplete = authMode === 'signup' ? 'new-password' : 'current-password'; authError('');
});
$('#google-signin').addEventListener('click', async () => { authError(''); try { await signInWithPopup(auth, new GoogleAuthProvider()); } catch (err) { authError(friendlyAuthError(err)); } });
$('#auth-reset').addEventListener('click', async () => {
  const email = $('#auth-email').value.trim(); if (!email) { authError('Enter your email address first.'); return; }
  try { await sendPasswordResetEmail(auth, email); authError('Password reset email sent. Check your inbox.'); } catch (err) { authError(friendlyAuthError(err)); }
});
$('#auth-logout').addEventListener('click', () => signOut(auth));
onAuthStateChanged(auth, async user => {
  const prev = currentUser; currentUser = user;
  if (user) { showApp(user); await loadCloudForUser(user); }
  else {
    if (cloudUnsub) { cloudUnsub(); cloudUnsub = null; }
    clearTimeout(cloudTimer);
    if (prev) { state = seed(); lastSynced = ''; try { localStorage.removeItem(KEY); localStorage.removeItem(LEGACY_KEY); localStorage.removeItem(OWNER_KEY); } catch (e) {} ui.page = 'dashboard'; render(); }
    showAuth();
  }
});

ensureRecurring(state.tasks, today(), uid);
render();
})();
