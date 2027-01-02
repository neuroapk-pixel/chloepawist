// ChloePawist: shared to-do app for two people.
// Data lives in Firebase Firestore under households/{code}/{items|lists|meta}.
// With no Firebase settings in config.js it runs in demo mode on this phone only.

const FB_VER = '10.14.1';
const COLLS = ['items', 'lists', 'meta'];
const APP_VERSION = '1.35';

const PALETTE = {
  sky: ['Sky', '#BFDDF7', '#3B7FC4'],
  rose: ['Rose', '#F7C6D0', '#C4566F'],
  mint: ['Mint', '#C3EBD7', '#3E9B6E'],
  lavender: ['Lavender', '#D9D3F5', '#6E5FC2'],
  peach: ['Peach', '#FAD7BF', '#C77A45'],
  lemon: ['Lemon', '#F6EDB0', '#A8901F'],
  aqua: ['Aqua', '#BDEBEA', '#2F9895'],
  lilac: ['Lilac', '#EBCDEF', '#9C55A8'],
  sage: ['Sage', '#D5E3C8', '#6B8A4E'],
  sand: ['Sand', '#EADFCB', '#9A7D4E'],
};
const KINDS = {
  general: 'Ordinary list',
  cover: 'Cover shifts',
  birthday: 'Birthdays',
  feast: 'Feasts and days',
  shopping: 'Shopping',
  longterm: 'Longer term (no dates)',
  checklist: 'Reusable checklist',
};
// What each kind of list does, in plain words.
const KIND_HELP = {
  general: 'Works like any to-do list. Items can have a date and repeat if you want.',
  cover: 'Cover shifts that have passed tick themselves off. The list counts covers for the next 5 weeks, this year and all time.',
  birthday: 'Each birthday repeats every year by itself. Add a birth year to see the age they turn.',
  feast: "Each feast stays every year. After it passes it waits under Date needed, so you only pick next year's date.",
  shopping: 'Lives in the Shop tab, with stores and regular items.',
  longterm: 'For things with no date. Sorted by priority and your own order.',
  checklist: 'For lists you use again and again, like packing. Ticked things stay on the list, and Reset unticks them all for next time.',
};
// Lists whose items never have dates.
const noDateKind = k => k === 'longterm' || k === 'checklist';
// One clean line per entry from pasted text, without bullets, ticks or numbers in front.
function pasteLines(text) {
  return String(text || '').split(/\r?\n/).map(s => s.replace(/^\s*(?:[-*\u2022\u00b7\u25aa\u25e6\u2023\u2013\u2014\u2610\u2611\u2612\u2713\u2714]|\[\s?[xX]?\s?\]|\d{1,3}[.)])\s*/, '').replace(/\s+/g, ' ').trim()).filter(Boolean).slice(0, 300);
}
const LIST_ICONS = ['🏥', '🗑️', '💊', '🎂', '☕', '🏠', '🛒', '✨', '🌱', '📋', '✈️', '🎁', '💼', '🧾', '🐾', '🚗', '📚', '⛪', '🕯️', '🌙', '🎉', '💪', '🧳', '🏕️'];
const DEFAULT_LISTS = [
  ['Cover shifts', 'cover', '🏥'],
  ['Birthdays', 'birthday', '🎂'],
  ['Friend catchups', 'general', '☕'],
  ['Household', 'general', '🏠'],
  ['Shopping', 'shopping', '🛒'],
  ['Feasts and days', 'feast', '✨'],
  ['Longer term', 'longterm', '🌱'],
];
const REPEATS = { none: 'Does not repeat', daily: 'Every day', weekly: 'Every week', fortnightly: 'Every fortnight',
  monthly: 'Every month', quarterly: 'Every 3 months', yearly: 'Every year', weekdays: 'Set days of the week', ndays: 'Every few days, weeks or months' };
// "Every 3 days" for an every-few-days repeat, else the plain name.
const repName = r => (r?.type === 'ndays' ? `Every ${r.n || 3} ${r.unit || 'days'}` : REPEATS[r?.type] || '');
const REP_UNITS = ['days', 'weeks', 'months'];
// "every 3 weeks" and friends. Uses the plain repeats where one fits.
function repEvery(n, unit) {
  if (!(n >= 1)) return null;
  if (unit === 'years') return n === 1 ? { type: 'yearly' } : n <= 5 ? { type: 'ndays', n: n * 12, unit: 'months' } : null;
  if (unit === 'days') return n === 1 ? { type: 'daily' } : n === 7 ? { type: 'weekly' } : n === 14 ? { type: 'fortnightly' } : n <= 99 ? { type: 'ndays', n } : null;
  if (unit === 'weeks') return n === 1 ? { type: 'weekly' } : n === 2 ? { type: 'fortnightly' } : n <= 52 ? { type: 'ndays', n, unit: 'weeks' } : null;
  if (unit === 'months') return n === 1 ? { type: 'monthly' } : n === 3 ? { type: 'quarterly' } : n === 12 ? { type: 'yearly' } : n <= 36 ? { type: 'ndays', n, unit: 'months' } : null;
  return null;
}
const unitWord = w => (/^(d|days?)$/.test(w) ? 'days' : /^(w|wks?|weeks?)$/.test(w) ? 'weeks' : /^(m|mths?|mnths?|mos?|months?)$/.test(w) ? 'months' : /^(y|yrs?|years?)$/.test(w) ? 'years' : null);
const NUM_WORDS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12 };
// The first day a repeat with no date is due: today, or the next of its set days.
function firstDue(rep, from = todayStr()) {
  if (rep?.type === 'weekdays' && rep.days?.length && !rep.days.includes(parseYmd(from).getDay())) return nextDate(rep, from);
  return from;
}
const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

// ---------- helpers ----------
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = (n = 16) => {
  const a = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
  const r = crypto.getRandomValues(new Uint8Array(n));
  return Array.from(r, x => a[x % a.length]).join('');
};
const pad2 = n => String(n).padStart(2, '0');
const ymd = d => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
const parseYmd = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const todayStr = () => ymd(new Date());
const addDays = (s, n) => { const d = parseYmd(s); d.setDate(d.getDate() + n); return ymd(d); };
const diffDays = (a, b) => Math.round((parseYmd(a) - parseYmd(b)) / 86400000); // a - b
const daysInMonth = (y, m) => new Date(y, m + 1, 0).getDate();
const nowIso = () => new Date().toISOString();

// dom: the day of the month the item is meant for, so 31 Jan goes to 28 Feb and then back to 31 Mar.
function addMonths(s, n, dom) {
  const d = parseYmd(s);
  const day = dom || d.getDate();
  const t = new Date(d.getFullYear(), d.getMonth() + n, 1);
  t.setDate(Math.min(day, daysInMonth(t.getFullYear(), t.getMonth())));
  return ymd(t);
}
function nextDate(repeat, from) {
  const t = repeat?.type;
  if (!t || t === 'none') return from;
  if (t === 'daily') return addDays(from, 1);
  if (t === 'weekly') return addDays(from, 7);
  if (t === 'fortnightly') return addDays(from, 14);
  if (t === 'ndays') {
    const n = Math.max(1, +repeat.n || 3);
    if (repeat.unit === 'weeks') return addDays(from, 7 * n);
    if (repeat.unit === 'months') return addMonths(from, n, repeat.dom);
    return addDays(from, n);
  }
  if (t === 'monthly') return addMonths(from, 1, repeat.dom);
  if (t === 'quarterly') return addMonths(from, 3, repeat.dom);
  if (t === 'yearly') return addMonths(from, 12, repeat.dom);
  if (t === 'weekdays') {
    const days = repeat.days?.length ? repeat.days : [0, 1, 2, 3, 4, 5, 6];
    for (let i = 1; i <= 7; i++) {
      const c = addDays(from, i);
      if (days.includes(parseYmd(c).getDay())) return c;
    }
  }
  return from;
}
// Same month and day, on or after today.
function nextYearly(s, ref = todayStr(), dom) {
  let c = s;
  let guard = 0;
  while (c < ref && guard++ < 200) c = addMonths(c, 12, dom);
  return c;
}
function fmtDate(s, withDow = true) {
  if (!s) return '';
  const d = parseYmd(s);
  const y = d.getFullYear() !== new Date().getFullYear() ? ` ${d.getFullYear()}` : '';
  return `${withDow ? DOW[d.getDay()] + ' ' : ''}${d.getDate()} ${MONTHS[d.getMonth()]}${y}`;
}
function fmtTime(t) {
  if (!t) return '';
  const [h, m] = t.split(':').map(Number);
  const ap = h >= 12 ? 'pm' : 'am';
  const hh = h % 12 || 12;
  return `${hh}${m ? ':' + pad2(m) : ''}${ap}`;
}
function relDays(s) {
  const n = diffDays(s, todayStr());
  if (n === 0) return 'today';
  if (n === 1) return 'tomorrow';
  if (n === -1) return 'yesterday';
  if (n > 1) return `in ${n} days`;
  return `${-n} days ago`;
}
// Local calendar day of a stored time. Times are saved in UTC, so slicing them would give yesterday before about 10:30am in Adelaide.
const localDay = s => !s ? '' : s.length <= 10 ? s : ymd(new Date(s));
function fmtDDMMYY(s) { if (!s) return ''; const [y, m, d] = localDay(s).split('-'); return `${d}/${m}/${y.slice(2)}`; }

// ---------- state ----------
const LS = {
  get: k => localStorage.getItem('cp_' + k),
  set: (k, v) => localStorage.setItem('cp_' + k, v),
  del: k => localStorage.removeItem('cp_' + k),
};
const S = {
  code: null, me: LS.get('me'), filter: LS.get('filter') || 'all',
  items: new Map(), lists: new Map(), settings: null,
  loaded: new Set(), view: 'today', listId: null, reorder: false, listEdit: false, dragging: false, showDone: {},
  demo: !window.CP_CONFIG?.firebase, online: navigator.onLine, housekept: '', recipes: new Map(), shopTab: 'list', addStore: LS.get('addStore') || '',
  trash: [], qOwner: {}, since: null, photos: [],
  planMode: LS.get('planMode') === 'month' ? 'month' : 'list', calMonth: null, calDay: null, hist: 0,
};

function people() {
  const p = S.settings?.people || {};
  return {
    pav: { name: p.pav?.name || 'Pav', color: p.pav?.color || 'sky' },
    chloe: { name: p.chloe?.name || 'Chloe', color: p.chloe?.color || 'rose' },
    shared: { name: p.shared?.name || 'Shared', color: p.shared?.color || 'mint' },
  };
}
const ownerName = o => people()[o]?.name || 'Shared';
const ownerColor = (o, deep = false) => (PALETTE[people()[o]?.color] || PALETTE.mint)[deep ? 2 : 1];
const byName = id => S.lists.get(id);
const sortedLists = (incArchived = false) => [...S.lists.values()].filter(l => incArchived || !l.archived)
  .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
// One shopping list. Each item can say which store it is bought at.
const shopLists = () => sortedLists().filter(l => l.kind === 'shopping');
const shopList = () => shopLists()[0];
const isShopItem = i => { if (i.trip) return false; const l = byName(i.listId); return !!l && l.kind === 'shopping' && !l.archived; };
const DEFAULT_STORES = ['Woolworths', 'Asian grocer', 'Chemist Warehouse'];
const normStore = s => (s || '').trim().replace(/\s+/g, ' ').toLowerCase();
// The store an item is bought at. Items in a second shopping list count as that list's store.
function itemStore(i) {
  if (i.store && i.store.trim()) return i.store.trim();
  const l = byName(i.listId); const main = shopList();
  return l && main && l.kind === 'shopping' && l.id !== main.id ? l.name : '';
}
// Every store an item is sold at: its main store first, then any others ticked in its sheet.
function itemStores(i) {
  const main = itemStore(i); if (!main) return [];
  const out = [main]; const seen = new Set([normStore(main)]);
  for (const s of i.alsoAt || []) { const k = normStore(s); if (k && !seen.has(k)) { seen.add(k); out.push(String(s).trim()); } }
  return out;
}
// Store fields to copy from one item to another.
const storeFields = i => { const s = itemStores(i); return s.length ? { store: s[0], ...(s.length > 1 ? { alsoAt: s.slice(1) } : {}) } : {}; };
function storeNames() {
  const out = []; const seen = new Set();
  const add = s => { const k = normStore(s); if (k && !seen.has(k)) { seen.add(k); out.push(s.trim()); } };
  (S.settings?.stores || DEFAULT_STORES).forEach(add);
  allItems().filter(isShopItem).forEach(i => itemStores(i).forEach(add));
  return out;
}
const addStore = () => { const k = normStore(S.addStore); return k ? (storeNames().find(n => normStore(n) === k) || '') : ''; };
// Items split by store, in the stores' order, with Any store last. With every set, an item sold at
// several stores shows under each of them.
function byStore(arr, every = false) {
  const groups = new Map(storeNames().map(n => [normStore(n), { name: n, items: [] }]));
  const none = { name: '', items: [] };
  for (const i of arr) {
    const ks = every ? itemStores(i).map(normStore) : [normStore(itemStore(i))];
    const gs = ks.map(k => k && groups.get(k)).filter(Boolean);
    (gs.length ? gs : [none]).forEach(g => g.items.push(i));
  }
  return [...groups.values(), none].filter(g => g.items.length);
}
// Asks for a new store's name and adds it to the household's stores.
function askStore() {
  const name = (prompt('Name of the store, e.g. Aldi') || '').trim().replace(/\s+/g, ' ').slice(0, 40);
  if (!name) return '';
  const have = storeNames().find(n => normStore(n) === normStore(name));
  if (have) return have;
  const st = JSON.parse(JSON.stringify(S.settings || { people: {} }));
  st.stores = [...(S.settings?.stores || DEFAULT_STORES), name];
  saveSettings(st);
  return name;
}
const allItems = () => [...S.items.values()];
const activeItems = () => allItems().filter(i => !i.done);
const matchesFilter = i => S.filter === 'all' || (i.owner || 'shared') === S.filter;

// ---------- storage ----------
class LocalStore {
  constructor(code) { this.code = code; }
  key(c) { return `cp_data_${this.code}_${c}`; }
  read(c) { try { return JSON.parse(localStorage.getItem(this.key(c)) || '{}'); } catch { return {}; } }
  async start(onData) {
    this.onData = onData;
    for (const c of COLLS) onData(c, Object.values(this.read(c)));
  }
  async put(c, obj) {
    const all = this.read(c); all[obj.id] = clean(obj);
    localStorage.setItem(this.key(c), JSON.stringify(all));
    this.onData(c, Object.values(all));
  }
  async patch(c, id, fields) {
    const all = this.read(c); if (!all[id]) return;
    all[id] = clean({ ...all[id], ...fields });
    localStorage.setItem(this.key(c), JSON.stringify(all));
    this.onData(c, Object.values(all));
  }
  async del(c, id) {
    const all = this.read(c); delete all[id];
    localStorage.setItem(this.key(c), JSON.stringify(all));
    this.onData(c, Object.values(all));
  }
}
class FireStore {
  constructor(code, cfg) { this.code = code; this.cfg = cfg; }
  async start(onData) {
    const base = `https://www.gstatic.com/firebasejs/${FB_VER}`;
    const [{ initializeApp, getApps }, auth, fs] = await Promise.all([
      import(`${base}/firebase-app.js`), import(`${base}/firebase-auth.js`), import(`${base}/firebase-firestore.js`)]);
    this.fs = fs;
    const app = getApps().length ? getApps()[0] : initializeApp(this.cfg); // Try again after a failed start reuses it.
    let db;
    try {
      db = fs.initializeFirestore(app, { localCache: fs.persistentLocalCache({ tabManager: fs.persistentMultipleTabManager() }) });
    } catch (e) { db = fs.getFirestore(app); }
    this.db = db;
    const a = auth.getAuth(app);
    await new Promise((res, rej) => {
      const un = auth.onAuthStateChanged(a, u => { if (u) { un(); res(u); } });
      auth.signInAnonymously(a).catch(err => { if (!a.currentUser) rej(err); });
    });
    for (const c of COLLS) {
      fs.onSnapshot(fs.collection(db, 'households', this.code, c), { includeMetadataChanges: true }, snap => {
        onData(c, snap.docs.map(d => d.data()), snap.metadata);
      }, err => showBanner('Could not load: ' + err.message));
    }
  }
  put(c, obj) { return this.fs.setDoc(this.fs.doc(this.db, 'households', this.code, c, obj.id), clean(obj)).catch(e => toast('Not saved: ' + e.message)); }
  // Writes only the named fields, so a change on one phone leaves the other phone's changes to other fields alone.
  patch(c, id, fields) {
    const f = clean(fields);
    return this.fs.setDoc(this.fs.doc(this.db, 'households', this.code, c, id), f, { mergeFields: Object.keys(f) }).catch(e => toast('Not saved: ' + e.message));
  }
  del(c, id) { return this.fs.deleteDoc(this.fs.doc(this.db, 'households', this.code, c, id)).catch(e => toast('Not deleted: ' + e.message)); }
}
function clean(o) {
  const r = {};
  for (const [k, v] of Object.entries(o)) if (v !== undefined) r[k] = v;
  return r;
}
let store = null;
// Changes waiting to reach the server. A note shows if they wait more than a few seconds.
const pendingBy = {}; let pendingTimer = null;
function notePending(c, p) {
  pendingBy[c] = p;
  const any = Object.values(pendingBy).some(Boolean);
  if (any && !pendingTimer && !S.showPending) pendingTimer = setTimeout(() => { pendingTimer = null; if (Object.values(pendingBy).some(Boolean)) { S.showPending = true; render(); } }, 3000);
  if (!any) { clearTimeout(pendingTimer); pendingTimer = null; if (S.showPending) { S.showPending = false; setTimeout(render, 0); } }
}

function onData(c, docs, meta) {
  if (c === 'items') S.items = new Map(docs.map(d => [d.id, d]));
  if (c === 'lists') S.lists = new Map(docs.map(d => [d.id, d]));
  if (c === 'meta') {
    S.settings = docs.find(d => d.id === 'settings') || S.settings;
    S.recipes = new Map(docs.filter(d => d.kind === 'recipe').map(d => [d.id, d]));
    S.photos = docs.filter(d => d.kind === 'photo' && d.data).sort((a, b) => (a.createdAt || '').localeCompare(b.createdAt || ''));
    S.trash = docs.filter(d => d.kind === 'trash').sort((a, b) => (b.deletedAt || '').localeCompare(a.deletedAt || ''));
  }
  if (meta) notePending(c, meta.hasPendingWrites);
  S.loaded.add(c);
  if (S.loaded.size === COLLS.length) { housekeep(); render(); }
}

const saveItem = it => { it.updatedAt = nowIso(); it.updatedBy = S.me; S.items.set(it.id, it); return store.put('items', it); };
// Changes only the given fields of an item that already exists.
const patchItem = (id, fields) => {
  const cur = S.items.get(id);
  if (!cur) return;
  const f = { ...fields, updatedAt: nowIso(), updatedBy: S.me };
  S.items.set(id, { ...cur, ...f });
  return store.patch('items', id, f);
};
const pick = (o, keys) => Object.fromEntries(keys.map(k => [k, o[k] === undefined ? null : o[k]]));
// Fields that differ between two versions of an item.
function diffFields(base, next) {
  const f = {};
  for (const k of new Set([...Object.keys(base), ...Object.keys(next)])) {
    if (k === 'updatedAt' || k === 'updatedBy' || k === 'id') continue;
    if (JSON.stringify(base[k] ?? null) !== JSON.stringify(next[k] ?? null)) f[k] = next[k] === undefined ? null : next[k];
  }
  return f;
}
const deleteItem = id => { S.items.delete(id); return store.del('items', id); };

// ---------- photos ----------
// A photo is shrunk on the phone and kept with the household's settings and recipes, so it syncs like an item and needs no paid storage.
// It belongs to one item (itemId), or to one section of a list, like a trip (listId and sec; sec '' is the whole list).
const photosOfItem = id => S.photos.filter(p => p.itemId === id);
const photosOfSec = (listId, sec) => S.photos.filter(p => !p.itemId && p.listId === listId && normSec(p.sec) === normSec(sec));
function photoThumbs(ps, act) {
  return ps.map(p => `<button type="button" class="pthumb" ${act}="photoView" data-pid="${esc(p.id)}" aria-label="Open photo"><img src="${p.data}" alt=""></button>`).join('');
}
// Makes the picture at most 1280 pixels on its long side, as a JPEG small enough to keep (under about 700 KB).
function shrinkPhoto(file) {
  return new Promise((res, rej) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      let max = 1280; let out = null; let w = 0; let h = 0;
      for (let tries = 0; tries < 6; tries++) {
        const r = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
        w = Math.max(1, Math.round(img.naturalWidth * r)); h = Math.max(1, Math.round(img.naturalHeight * r));
        const c = document.createElement('canvas'); c.width = w; c.height = h;
        c.getContext('2d').drawImage(img, 0, 0, w, h);
        out = c.toDataURL('image/jpeg', tries < 2 ? 0.72 : 0.6);
        if (out.length < 700000) break;
        max = Math.round(max * 0.8);
      }
      out && out.length < 900000 ? res({ data: out, w, h }) : rej(new Error('too big'));
    };
    img.onerror = () => { URL.revokeObjectURL(url); rej(new Error('not a picture')); };
    img.src = url;
  });
}
// Opens the phone's own picker, which offers the camera and the gallery.
function pickPhoto(where, after) {
  const inp = document.createElement('input');
  inp.type = 'file'; inp.accept = 'image/*';
  inp.onchange = async () => {
    const f = inp.files && inp.files[0]; if (!f) return;
    try {
      const s = await shrinkPhoto(f);
      const p = { id: 'p_' + uid(), kind: 'photo', ...where, data: s.data, w: s.w, h: s.h, createdAt: nowIso(), createdBy: S.me };
      S.photos = [...S.photos, p];
      store.put('meta', p);
      toast('Photo added');
      after && after(p);
    } catch (e) { toast(e.message === 'too big' ? 'That photo is too big to keep' : 'That file is not a photo'); }
  };
  inp.click();
}
function deletePhoto(id) {
  const p = S.photos.find(z => z.id === id); if (!p) return false;
  if (!confirm('Delete this photo from both phones?')) return false;
  S.photos = S.photos.filter(z => z.id !== id);
  store.del('meta', id);
  toast('Photo deleted', () => { S.photos = [...S.photos, p]; store.put('meta', p); render(); });
  return true;
}
function openPhoto(id) {
  const p = S.photos.find(z => z.id === id); if (!p) return;
  openSheet(`<div class="sheetHead"><h3>Photo</h3><button class="iconBtn" data-x="close">✕</button></div>
    <img class="pbig" src="${p.data}" alt="">
    <p class="note">Added by ${esc(ownerName(p.createdBy))}, ${esc(fmtDate((p.createdAt || '').slice(0, 10)))}</p>
    <div class="btns"><button class="btn light" data-x="pdel">Delete photo</button></div>`, sheet => {
    sheet.onclick = e => {
      const x = e.target.closest('[data-x]')?.dataset.x;
      if (x === 'close') closeSheet();
      if (x === 'pdel' && deletePhoto(id)) { closeSheet(); render(); }
    };
  });
}
const saveList = l => { S.lists.set(l.id, l); return store.put('lists', l); };
const deleteList = id => { S.lists.delete(id); return store.del('lists', id); };
const saveSettings = st => { st.id = 'settings'; S.settings = st; return store.put('meta', st); };

// ---------- daily tidy ----------
// Past cover shifts count as done. Passed birthdays move to next year.
// Passed feasts stay on the list but wait for next year's date.
function housekeep() {
  // 1.8: the only shopping list was called Chemist warehouse, which read as a store. It becomes plain Shopping, once.
  const sls = shopLists();
  if (sls.length === 1 && normStore(sls[0].name) === 'chemist warehouse' && !S.settings?.mig18) {
    saveList({ ...sls[0], name: 'Shopping', icon: '🛒' });
    const st = JSON.parse(JSON.stringify(S.settings || { people: {} })); st.mig18 = true; saveSettings(st);
  }
  // 1.10: Pav asked for his WCH and his own lists to start new items as his. Once, and only lists with no person set.
  if (!S.settings?.mig110 && S.lists.size) {
    for (const l of sortedLists(true)) if (l.kind !== 'shopping' && !('owner' in l) && (/\bwch\b/i.test(l.name) || /^pav'?s?\b/i.test(l.name.trim()))) saveList({ ...l, owner: 'pav' });
    const st = JSON.parse(JSON.stringify(S.settings || { people: {} })); st.mig110 = true; saveSettings(st);
  }
  const t = todayStr();
  if (S.housekept === t) return;
  S.housekept = t;
  for (const it of activeItems()) {
    const l = byName(it.listId);
    if (!l || !it.date || (it.endDate || it.date) >= t) continue;
    if (l.kind === 'cover') { const d = parseYmd(it.date); d.setHours(23); patchItem(it.id, { done: true, doneAt: d.toISOString(), doneBy: 'auto' }); }
    else if (l.kind === 'birthday') {
      const dom = anchorDom(it, { type: 'yearly' });
      const f = { date: nextYearly(it.date, t, dom) };
      if (dom > 28 && it.repeat?.dom !== dom) f.repeat = { ...(it.repeat || {}), type: 'yearly', dom };
      patchItem(it.id, f);
    }
    else if (l.kind === 'feast') patchItem(it.id, { lastDate: it.date, lastEnd: it.endDate || null, date: null, endDate: null, dateNeeded: true });
  }
  // Recently deleted things are kept for 30 days.
  const cutoff = new Date(Date.now() - 30 * 86400000).toISOString();
  for (const tr of S.trash) if ((tr.deletedAt || '') < cutoff) store.del('meta', tr.id);
}

// ---------- quick add parsing ----------
const DAY_WORDS = [
  [/^(sun|sund|sunz|suns|sunday)$/i, 0], [/^(mon|mond|monz|mons|monday)$/i, 1],
  [/^(tue|tues|tuez|tuesday)$/i, 2], [/^(wed|weds|wedz|wednesday)$/i, 3],
  [/^(thu|thur|thurs|thurz|thursday)$/i, 4], [/^(fri|friz|fris|friday)$/i, 5],
  [/^(sat|satz|sats|saturday)$/i, 6],
];
function monthIdx(w) {
  const i = MONTHS.findIndex(m => w.toLowerCase().startsWith(m.toLowerCase()));
  return w.length >= 3 && i >= 0 && MONTHS_LONG[i].toLowerCase().startsWith(w.toLowerCase()) ? i : -1;
}
function futureDate(y, m, d, hadYear) {
  if (m < 0 || m > 11 || d < 1 || d > daysInMonth(y, m)) return null;
  let s = ymd(new Date(y, m, d));
  if (!hadYear && s < todayStr()) s = ymd(new Date(y + 1, m, d));
  return s;
}
// Reads dates, repeats, times and priority out of quick-add text.
// Returns marks (character ranges) so the bar can highlight what it read, like Todoist.
// opts.noDate / noRepeat / noTime / noPrio keep those words as plain text.
function parseQuick(text, opts = {}) {
  const toks = [...String(text).matchAll(/\S+/g)];
  const words = toks.map(m => m[0]);
  const out = { date: null, repeat: null, priority: 'normal', time: null, owner: null, marks: [] };
  const used = new Set();
  const kindOf = {};
  const take = (kind, ...idx) => { for (const i of idx) { used.add(i); kindOf[i] = kind; } };
  const t = todayStr();
  const yNow = new Date().getFullYear();
  const lw = i => (words[i] || '').toLowerCase().replace(/[,.]$/, '');
  const dayWord = w => DAY_WORDS.find(([re]) => re.test(w));
  const upcoming = d => addDays(t, (d - parseYmd(t).getDay() + 7) % 7);
  // #section, @person and !high at either end don't stop a day word from counting as first or last.
  let firstIdx = 0; while (firstIdx < words.length - 1 && /^[#@!]/.test(words[firstIdx])) firstIdx++;
  let lastIdx = words.length - 1; while (lastIdx > 0 && /^[#@!]/.test(words[lastIdx])) lastIdx--;
  for (let i = 0; i < words.length; i++) {
    const w = lw(i);
    const nx = lw(i + 1);
    let m;
    // "@chloe" or "@pav" makes the item that person's.
    if (!opts.noWho && !out.owner && (m = w.match(/^@([a-z]+)$/))) {
      const pp = people();
      const who = ['pav', 'chloe', 'shared'].find(k => k === m[1] || pp[k].name.toLowerCase() === m[1]);
      if (who) { out.owner = who; take('who', i); continue; }
    }
    if (!opts.noDate && (!out.date || out.dayWordIdx !== undefined)) {
      const fromDay = out.dayWordIdx !== undefined;
      const takeDate = (...idx) => {
        // An exact date beats a weekday word read earlier; that word goes back to being plain text.
        if (fromDay) { used.delete(out.dayWordIdx); delete kindOf[out.dayWordIdx]; delete out.dayWordIdx; }
        take('date', ...idx);
      };
      if (!fromDay && ['today', 'tod', 'tdy', 'tonight'].includes(w)) { out.date = t; take('date', i); if (w === 'tonight') used.delete(i); continue; }
      if (!fromDay && ['tomorrow', 'tmr', 'tmrw', 'tmro', 'tomoz'].includes(w)) { out.date = addDays(t, 1); take('date', i); continue; }
      if (!fromDay && w === 'this' && dayWord(nx)) { out.date = upcoming(dayWord(nx)[1]); take('date', i, i + 1); i++; continue; }
      if (!fromDay && w === 'next' && dayWord(nx)) { out.date = addDays(upcoming(dayWord(nx)[1]), 7); take('date', i, i + 1); i++; continue; }
      if (!fromDay && w === 'next' && nx === 'week') { out.date = addDays(upcoming(1), parseYmd(t).getDay() === 1 ? 7 : 0); take('date', i, i + 1); i++; continue; }
      if ((m = w.match(/^(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?$/))) {
        let y = m[3] ? +m[3] : yNow; if (y < 100) y += 2000;
        const s = futureDate(y, +m[2] - 1, +m[1], !!m[3]);
        if (s) { out.date = s; takeDate(i); continue; }
      }
      if ((m = w.match(/^(\d{4})-(\d{2})-(\d{2})$/))) { out.date = w; takeDate(i); continue; }
      if (/^\d{1,2}(st|nd|rd|th)?$/.test(w) && monthIdx(nx) >= 0) {
        const yr = /^\d{4}$/.test(lw(i + 2)) ? +lw(i + 2) : null;
        const s = futureDate(yr || yNow, monthIdx(nx), parseInt(w, 10), !!yr);
        if (s) { out.date = s; takeDate(i, i + 1); if (yr) take('date', i + 2); i += yr ? 2 : 1; continue; }
      }
      if (monthIdx(w) >= 0 && /^\d{1,2}(st|nd|rd|th)?$/.test(nx)) {
        const yr = /^\d{4}$/.test(lw(i + 2)) ? +lw(i + 2) : null;
        const s = futureDate(yr || yNow, monthIdx(w), parseInt(nx, 10), !!yr);
        if (s) { out.date = s; takeDate(i, i + 1); if (yr) take('date', i + 2); i += yr ? 2 : 1; continue; }
      }
      const dw = dayWord(w);
      // A bare day word ("sun", "sat") only counts at the start or end, or next to a time, so "Buy sun cream" stays as typed.
      const dayPos = i === 0 || i === words.length - 1 || i === firstIdx || i === lastIdx || ['on', 'by', 'due', 'till', 'until', 'before'].includes(lw(i - 1))
        || /^\d{1,2}(:\d{2})?(am|pm)$/.test(nx) || ['cover', 'covers', 'morning', 'arvo', 'afternoon', 'evening', 'night', 'lunch', 'dinner', 'tonight'].includes(nx);
      if (dw && !fromDay && dayPos) { out.date = upcoming(dw[1]); out.dayWordIdx = i; take('date', i); continue; }
    }
    if (!opts.noRepeat && !out.repeat) {
      if (w === 'every' || w === 'each') {
        const map = { day: 'daily', week: 'weekly', wk: 'weekly', fortnight: 'fortnightly', month: 'monthly', mth: 'monthly', year: 'yearly', yr: 'yearly', quarter: 'quarterly' };
        if (map[nx]) { out.repeat = { type: map[nx] }; take('repeat', i, i + 1); i++; continue; }
        // every other week, every 3 weeks, every three months, every 3wks
        const nn = nx === 'other' ? 2 : /^\d{1,2}$/.test(nx) ? +nx : NUM_WORDS[nx];
        if (nn && unitWord(lw(i + 2))) { const r = repEvery(nn, unitWord(lw(i + 2))); if (r) { out.repeat = r; take('repeat', i, i + 1, i + 2); i += 2; continue; } }
        const glued = nx.match(/^(\d{1,2})([a-z]+)$/);
        if (glued && unitWord(glued[2])) { const r = repEvery(+glued[1], unitWord(glued[2])); if (r) { out.repeat = r; take('repeat', i, i + 1); i++; continue; } }
        if (dayWord(nx)) {
          const d = dayWord(nx)[1];
          out.repeat = { type: 'weekdays', days: [d] }; take('repeat', i, i + 1); i++;
          if (!out.date && !opts.noDate) out.date = upcoming(d);
          continue;
        }
      }
      if (['daily', 'weekly', 'fortnightly', 'monthly', 'quarterly', 'yearly', 'annually'].includes(w)) {
        out.repeat = { type: w === 'annually' ? 'yearly' : w }; take('repeat', i); continue;
      }
    }
    // "#family" puts the item in that section of its list. The start of a section's name is enough.
    if (!opts.noSec && !out.section && opts.sections?.length && (m = w.match(/^#(.+)$/))) {
      const key = m[1].replace(/[-_]/g, ' ');
      const flat = s => normSec(s).replace(/\s/g, '');
      const hit = opts.sections.find(s => normSec(s) === normSec(key)) || (key.length >= 2 && opts.sections.find(s => flat(s).startsWith(flat(key))));
      if (hit) { out.section = hit; take('sec', i); continue; }
    }
    if (!opts.noPrio && out.priority === 'normal') {
      if (['!high', '!!', 'p1', '!urgent'].includes(w)) { out.priority = 'high'; take('prio', i); continue; }
      if (['!low', 'p3', 'p4'].includes(w)) { out.priority = 'low'; take('prio', i); continue; }
    }
    if (!opts.noTime && !out.time && (m = w.match(/^(\d{1,2})(?::(\d{2}))?(am|pm)$/))) {
      let h = +m[1] % 12; if (m[3] === 'pm') h += 12;
      out.time = `${pad2(h)}:${m[2] || '00'}`; take('time', i); continue;
    }
  }
  const keep = new Set();
  // "tonight" stays in the title. A weekday word with "cover" ("Tuez cover") also stays.
  words.forEach((w, i) => { if (/^tonight[,.]?$/i.test(w)) { keep.add(i); kindOf[i] = 'date'; } });
  if (out.dayWordIdx !== undefined && words.some((w, i) => !used.has(i) && /cover/i.test(w))) keep.add(out.dayWordIdx);
  let title = words.filter((_, i) => !used.has(i) || keep.has(i)).join(' ').trim();
  out.title = title || String(text).trim();
  for (const i of Object.keys(kindOf).map(Number)) {
    if (!used.has(i) && !keep.has(i)) continue;
    out.marks.push({ s: toks[i].index, e: toks[i].index + words[i].length, kind: kindOf[i] });
  }
  out.marks.sort((a, b) => a.s - b.s);
  delete out.dayWordIdx;
  return out;
}

// ---------- actions ----------
let undoFn = null;
function toast(msg, undo, ms) {
  const el = $('#toast');
  el.innerHTML = `<span>${esc(msg)}</span>${undo ? '<button id="undoBtn">Undo</button>' : ''}`;
  el.classList.remove('hidden');
  undoFn = undo || null;
  if (undo) $('#undoBtn').onclick = () => { const f = undoFn; undoFn = null; el.classList.add('hidden'); f && f(); };
  clearTimeout(toast.t);
  toast.t = setTimeout(() => el.classList.add('hidden'), ms || (undo ? 6000 : 2500));
}
// True while the box showing this marker is still open, so an Undo can put the thing back in the box.
const boxShows = mark => !$('#sheetWrap').classList.contains('hidden') && ($('#sheet').innerHTML || '').includes(mark);
function showBanner(msg) { const b = $('#banner'); b.textContent = msg; b.classList.toggle('hidden', !msg); }

// Optional sections inside a list (e.g. Family, Friends, Work), set in Edit list.
const normSec = s => String(s || '').trim().replace(/\s+/g, ' ').toLowerCase();
const listSections = l => (l && l.kind !== 'shopping' && l.kind !== 'cover' && Array.isArray(l.sections)) ? l.sections.filter(s => normSec(s)) : [];
const secOf = (l, s) => listSections(l).find(x => normSec(x) === normSec(s)) || null;
// In a checklist with sections (like Trips), an item can be in more than one section, so a shared item is stored once.
const itemSecs = (l, i) => { const out = []; for (const s of [i.section, ...(Array.isArray(i.alsoIn) ? i.alsoIn : [])]) { const x = secOf(l, s); if (x && !out.includes(x)) out.push(x); } return out; };
const inSec = (l, i, s) => itemSecs(l, i).some(x => normSec(x) === normSec(s));
const secChips = l => !!l && l.kind === 'checklist' && listSections(l).length > 0;
const secPicks = () => { try { return JSON.parse(LS.get('secPick') || '{}') || {}; } catch (e) { return {}; } };
const pickedSec = l => secChips(l) ? secOf(l, secPicks()[l.id]) : null;
// Bags inside a trip: each trip of a checklist has its own bags, and an item sits in one bag per trip.
// The list keeps { trip: [bags] } and each item keeps { trip: bag }, both keyed by the trip's name.
const bagKey = s => normSec(s);
function bagsOf(l, sec) { return sec && Array.isArray(l?.bags?.[bagKey(sec)]) ? l.bags[bagKey(sec)] : []; }
function bagOf(l, it, sec) { const b = it?.bags?.[bagKey(sec)]; return b ? bagsOf(l, sec).find(x => normSec(x) === normSec(b)) || null : null; }
const bagMode = l => { const p = pickedSec(l); return p && bagsOf(l, p).length ? p : null; };
const bagSuggest = sec => /tesla|camp|car|road/i.test(sec) ? ['Car boot', 'On person'] : ['Suitcase', 'Carry-on', 'On person'];
function setItemBag(it, sec, bag) {
  const m = { ...(it.bags || {}) };
  if (bag) m[bagKey(sec)] = bag; else delete m[bagKey(sec)];
  patchItem(it.id, { bags: m });
}
function saveBags(listId, sec, arr) {
  const l = byName(listId); if (!l) return;
  saveList({ ...l, bags: { ...(l.bags || {}), [bagKey(sec)]: arr } });
}
function setPickedSec(id, s) { const p = secPicks(); if (s) p[id] = s; else delete p[id]; LS.set('secPick', JSON.stringify(p)); }
// Puts an item in one more section of its list; its first section stays as it was.
function addToSec(i, s) {
  const l = byName(i.listId); if (!s || inSec(l, i, s)) return false;
  if (!secOf(l, i.section)) patchItem(i.id, { section: s });
  else patchItem(i.id, { alsoIn: [...(Array.isArray(i.alsoIn) ? i.alsoIn.filter(z => secOf(l, z)) : []), s] });
  return true;
}
// The person a list's new items are for, set in Edit list. Shared when none is set.
const listOwner = id => { const o = byName(id)?.owner; return o === 'pav' || o === 'chloe' ? o : 'shared'; };
const listPrio = id => { const l = byName(id); const p = l?.prio; return l && l.kind !== 'shopping' && (p === 'high' || p === 'low') ? p : 'normal'; };
// Who the quick add bar starts on: the person picked on its button, else the default of the list it adds to.
const qOwnerOf = (id, text = '') => S.qOwner[id] || listOwner(quickTarget(id, text));
const qwhoHtml = o => `<i class="dot" style="background:${ownerColor(o, true)}"></i>${esc(ownerName(o))}`;
function newItem(fields) {
  const l = byName(fields.listId);
  return {
    id: uid(), title: '', listId: fields.listId, owner: listOwner(fields.listId), date: null, time: null,
    repeat: l && (l.kind === 'birthday' || l.kind === 'feast') ? { type: 'yearly' } : null,
    priority: listPrio(fields.listId), notes: '', checklist: [], staple: false, done: false,
    order: Date.now(), createdAt: nowIso(), createdBy: S.me, ...fields,
  };
}
function isRepeating(it) {
  const l = byName(it.listId);
  return (it.repeat && it.repeat.type && it.repeat.type !== 'none') || l?.kind === 'feast' || l?.kind === 'birthday';
}
// Next date on the item's own schedule that is after today. Missed dates are skipped, never counted from the tick day.
// The day of the month a monthly, 3-monthly or yearly item belongs on (kept once a short month has moved it).
function anchorDom(it, rep = it.repeat) {
  if (!rep || !(['monthly', 'quarterly', 'yearly'].includes(rep.type) || (rep.type === 'ndays' && rep.unit === 'months')) || !it.date) return undefined;
  return it.repeat?.dom || parseYmd(it.date).getDate();
}
function nextDue(repeat, from) {
  const t = todayStr();
  let n = nextDate(repeat, from);
  for (let i = 0; n && n <= t && i < 2000; i++) n = nextDate(repeat, n);
  return n;
}
function tick(it) {
  if (it.staple) return;
  // In a reusable checklist a tick stays on the list until Reset.
  if (byName(it.listId)?.kind === 'checklist' && !it.done) { patchItem(it.id, { checked: !it.checked, checkedBy: it.checked ? null : S.me, ...(it.skipped ? { skipped: false } : {}) }); render(); return; }
  const before = { ...it };
  // Ticking the other person's item goes through, but the toast says whose it was and stays up longer.
  const theirs = (it.owner === 'pav' || it.owner === 'chloe') && S.me && it.owner !== S.me;
  const tmsg = m => theirs ? `Ticked ${ownerName(it.owner)}'s item${m === 'Done' ? '' : '. ' + m.replace(/^Done\. /, '')}` : m;
  const tms = theirs ? 10000 : undefined;
  const l = byName(it.listId);
  if (isRepeating(it)) {
    const log = { ...it, id: uid(), done: true, doneAt: nowIso(), doneBy: S.me, logOf: it.id, prevDate: it.date || null,
      repeat: null, checklist: (it.checklist || []).map(c => ({ ...c })) };
    let next;
    if (l?.kind === 'feast') next = { lastDate: it.date, lastEnd: it.endDate || null, date: null, endDate: null, dateNeeded: true };
    else if (l?.kind === 'birthday' && !it.date) next = {};
    else {
      const rep = it.repeat?.type ? { ...it.repeat } : { type: 'yearly' };
      const dom = anchorDom(it, rep);
      if (dom) rep.dom = dom;
      next = { date: nextDue(rep, it.date || todayStr()), checklist: (it.checklist || []).map(c => ({ ...c, done: false })) };
      if (dom > 28 && it.repeat?.dom !== dom) next.repeat = rep;
    }
    saveItem(log);
    if (Object.keys(next).length) patchItem(it.id, next);
    const keys = Object.keys(next);
    const msg = l?.kind === 'feast' ? 'Done. It stays for next year' : (next.date || it.date) ? `Done. Next: ${fmtDate(next.date || it.date)}` : 'Done. It stays on the list';
    toast(tmsg(msg), () => { deleteItem(log.id); if (keys.length) patchItem(it.id, pick(before, keys)); }, tms);
  } else {
    patchItem(it.id, { done: true, doneAt: nowIso(), doneBy: S.me });
    toast(tmsg(it.trip ? 'Done. The shopping items stay until you tick them' : 'Done'), () => patchItem(it.id, pick(before, ['done', 'doneAt', 'doneBy'])), tms);
  }
}
function untick(it) {
  if (it.logOf) {
    deleteItem(it.id);
    const orig = S.items.get(it.logOf);
    let keys = [];
    if (orig && !orig.done) {
      const fix = { date: it.prevDate || orig.date };
      if (orig.dateNeeded) { fix.dateNeeded = false; fix.date = it.prevDate || null; fix.endDate = it.endDate || null; }
      keys = Object.keys(fix);
      patchItem(orig.id, fix);
    }
    toast('Brought back', () => { saveItem(it); if (orig && keys.length) patchItem(orig.id, pick(orig, keys)); });
  } else {
    const before = { ...it };
    const l = byName(it.listId);
    // A past cover shift brought back would be marked done again tomorrow, so keep it but note that.
    patchItem(it.id, { done: false, doneAt: null, doneBy: null });
    toast(l?.kind === 'cover' && it.date && it.date < todayStr() ? 'Brought back (past covers count as done)' : 'Brought back', () => patchItem(it.id, pick(before, ['done', 'doneAt', 'doneBy'])));
  }
}
// Deleted things go to Recently deleted (Settings) for 30 days.
function toTrash(what, title, data, items) {
  const plain = v => JSON.parse(JSON.stringify(v));
  const tr = { id: 't_' + uid(), kind: 'trash', what, title: title || '', data: data ? plain(data) : null, items: plain(items || []), deletedAt: nowIso(), deletedBy: S.me };
  S.trash.unshift(tr);
  store.put('meta', tr);
  return tr;
}
function dropTrash(tr) { S.trash = S.trash.filter(x => x.id !== tr.id); store.del('meta', tr.id); }
function removeItem(it) {
  deleteItem(it.id);
  const tr = toTrash('item', it.title, it);
  toast('Deleted', () => { saveItem(it); dropTrash(tr); render(); });
}
function restoreTrash(tr) {
  if (tr.what === 'list' && tr.data) saveList(tr.data);
  if (tr.what === 'recipe' && tr.data) saveRecipe(tr.data);
  if (tr.what === 'item' && tr.data) saveItem(tr.data);
  (tr.items || []).forEach(i => saveItem(i));
  dropTrash(tr);
}

// ---------- rendering pieces ----------
// Due date colours, as in Todoist: green today, purple in the next 7 days, red overdue, grey later.
function dueCls(date) {
  const n = diffDays(date, todayStr());
  if (n < 0) return 'late d-late';
  if (n === 0) return 'd-today';
  if (n <= 6) return 'd-week';
  return 'd-later';
}
function itemRow(it, opts = {}) {
  const l = byName(it.listId);
  const meta = [];
  const t = todayStr();
  if (it.done && !opts.noDoneMeta) {
    const who = it.doneBy === 'auto' ? '' : ` by ${esc(ownerName(it.doneBy))}`;
    meta.push(`<span>Done ${esc(fmtDate(localDay(it.doneAt), false))}${who}</span>`);
    if (it.date && l?.kind === 'cover') meta.push(`<span>${esc(fmtDate(it.date))}</span>`);
    const orig = it.logOf && S.items.get(it.logOf);
    if (orig && !orig.done && orig.date) meta.push(`<span>↻ Next: ${esc(fmtDate(orig.date))}</span>`);
  } else if (it.date && it.endDate && it.endDate > it.date) {
    // A feast that runs several days.
    const n = diffDays(t, it.date);
    const len = diffDays(it.endDate, it.date) + 1;
    let label = `${esc(fmtDate(it.date))} to ${esc(fmtDate(it.endDate))}`;
    if (n >= 0 && it.endDate >= t) meta.push(`<span class="d-today">${label} · day ${n + 1} of ${len}</span>`);
    else meta.push(`<span class="${dueCls(it.date)}">${label} · ${esc(relDays(it.date))}</span>`);
  } else if (it.date) {
    let label = esc(fmtDate(it.date));
    if (it.time) label += ' ' + esc(fmtTime(it.time));
    if (opts.rel || ['birthday', 'feast'].includes(l?.kind)) label += ` · ${esc(relDays(it.date))}`;
    meta.push(`<span class="${dueCls(it.date)}">${label}</span>`);
  } else if (it.dateNeeded) {
    meta.push(`<span class="need">Date needed${it.lastDate ? ' for ' + (parseYmd(it.lastDate).getFullYear() + 1) : ''}</span>`);
  }
  if (l?.kind === 'birthday' && it.birthYear && it.date) meta.push(`<span>Turns ${parseYmd(it.date).getFullYear() - it.birthYear}</span>`);
  // Birthdays and feasts always come back each year; say so on each one.
  if ((l?.kind === 'birthday' || l?.kind === 'feast') && !it.done && !it.logOf) meta.push('<span>↻ yearly</span>');
  if (it.repeat && it.repeat.type && it.repeat.type !== 'none' && l?.kind !== 'birthday' && l?.kind !== 'feast' && !it.done) meta.push(`<span>↻ ${esc(repName(it.repeat).replace('Every ', '').replace('Set days of the week', daysLabel(it.repeat.days)))}</span>`);
  if (opts.showList && l) meta.push(`<span>${esc(l.icon || '')} ${esc(l.name)}</span>`);
  if (opts.showList && l?.kind === 'shopping' && !it.trip && itemStore(it)) meta.push(`<span>🏪 ${esc(itemStores(it).join(', '))}</span>`);
  if (it.priority === 'high') meta.push('<span class="flag">⚑ High</span>');
  if (it.priority === 'low') meta.push('<span class="flag low">Low</span>');
  // Steps open under the item with a tap on their count, so they can be ticked without opening it.
  const stepsOpen = !it.done && !opts.noSteps && it.checklist?.length && S.openSteps?.has(it.id);
  if (it.checklist?.length) {
    // Skipped items inside don't count toward the total.
    const live = it.checklist.filter(c => !c.skipped);
    const cnt = `☑ ${live.filter(c => c.done).length}/${live.length}`;
    meta.push(it.done || opts.noSteps ? `<span>${cnt}</span>` : `<button class="stepsBtn" data-act="steps" aria-expanded="${stepsOpen ? 'true' : 'false'}">${cnt} ${it.checklist.length === 1 ? 'item' : 'items'} ${stepsOpen ? '▴' : '▾'}</button>`);
  }
  { const np = photosOfItem(it.id).length; if (np) meta.push(`<span>📷 ${np}</span>`); }
  // In a trip with bags, a small label says which bag it's in; tapping it picks another.
  if (opts.bagSec && !it.done && !S.reorder && !bagOf(l, it, opts.bagSec)) meta.unshift(`<button class="bagLbl none" data-act="bag">🎒 Pick a bag</button>`);
  if (it.owner && it.owner !== 'shared' && !it.done) meta.push(`<span><i class="dot" style="background:${ownerColor(it.owner, true)}"></i> ${esc(ownerName(it.owner))}</span>`);
  // The start of the note, on the same small line. Its lines are joined, and "…" shows where it is cut.
  if (it.notes) {
    const flat = String(it.notes).split(/\n+/).map(s => s.trim()).filter(Boolean).join(' · ');
    if (flat) meta.push(`<span class="noteSnip">✎ ${esc(flat.length > 160 ? flat.slice(0, 160) + '…' : flat)}</span>`);
  }
  const right = opts.right || '';
  const fresh = isFresh(it);
  if (fresh) meta.unshift(`<span class="newTag" style="background:${ownerColor(fresh)}">New from ${esc(ownerName(fresh))}</span>`);
  const isCk = l?.kind === 'checklist' && !it.done;
  const ck = isCk && !!it.checked;
  // Optional items show lighter, and get Skip beside the tick box; a skipped one is crossed out in grey.
  const skipped = isCk && !ck && !!it.skipped;
  if (isCk && it.optional) meta.unshift(skipped ? '<span class="optTag">skipped</span>' : '<span class="optTag">optional</span>');
  const skipBtn = isCk && it.optional && !ck && !S.reorder ? `<button class="skipBtn" data-act="skip" aria-pressed="${skipped ? 'true' : 'false'}">${skipped ? 'Unskip' : 'Skip'}</button>` : '';
  const steps = stepsOpen ? `<div class="steps">${it.checklist.map((c, i) => `<div class="${['stepRow', c.optional ? 'opt' : '', c.skipped && !c.done ? 'skipped' : ''].filter(Boolean).join(' ')}"><button class="step ${c.done ? 'on' : ''}" data-act="step" data-i="${i}" aria-pressed="${c.done ? 'true' : 'false'}"><span class="sbox"></span><span class="stxt">${esc(c.text)}</span>${c.optional ? `<span class="optTag">${c.skipped && !c.done ? 'skipped' : 'optional'}</span>` : ''}</button>${c.optional && !c.done ? `<button class="skipBtn" data-act="stepSkip" data-i="${i}" aria-pressed="${c.skipped ? 'true' : 'false'}">${c.skipped ? 'Unskip' : 'Skip'}</button>` : ''}</div>`).join('')}</div>` : '';
  const cls = ['item', it.done || ck ? 'done' : '', isCk && it.optional ? 'opt' : '', skipped ? 'skipped' : ''].filter(Boolean).join(' ');
  return `<div class="${cls}" data-id="${esc(it.id)}">
    <div class="stripe" style="background:${ownerColor(it.owner || 'shared')}"></div>
    <button class="tick ${it.priority === 'high' ? 'hi' : ''}" data-act="${it.done ? 'untick' : 'tick'}" aria-label="${it.done || ck ? 'Untick' : 'Tick off'}"><span></span></button>${skipBtn}
    <div class="body" data-act="open"><div class="ttl">${esc(it.title)}</div>${meta.length ? `<div class="meta">${meta.join('')}</div>` : ''}${steps}</div>
    ${right}
  </div>`;
}
// Added or ticked by the other person since this phone last opened the app. Returns who did it.
function isFresh(it) {
  if (!S.since || !S.me) return null;
  if (it.done) return it.doneBy && it.doneBy !== 'auto' && it.doneBy !== S.me && (it.doneAt || '') > S.since ? it.doneBy : null;
  // A new item stays tagged for a day, even after switching apps, until it's opened on this phone.
  const dayAgo = new Date(Date.now() - 864e5).toISOString();
  const since = S.since < dayAgo ? S.since : dayAgo;
  return it.createdBy && it.createdBy !== S.me && !it.logOf && (it.createdAt || '') > since && !openedIds().includes(it.id) ? it.createdBy : null;
}
const openedIds = () => { try { return JSON.parse(LS.get('openedItems') || '[]'); } catch (e) { return []; } };
function markOpened(id) {
  const ids = openedIds().filter(z => z !== id); ids.push(id);
  LS.set('openedItems', JSON.stringify(ids.slice(-200)));
}
const partner = () => (S.me === 'pav' ? 'chloe' : 'pav');
const inLiveList = i => !byName(i.listId)?.archived;
// Shown at the top when a person filter is on, so a short list never looks like lost items.
function filterNote() {
  if (S.filter === 'all') return '';
  return `<div class="filterNote"><span>Showing only ${esc(ownerName(S.filter))}'s items</span><button data-act="clearFilter">Show all</button></div>`;
}
function daysLabel(days) { return (days || []).slice().sort().map(d => DOW[d]).join(', ') || 'set days'; }
function card(rows, emptyMsg) {
  return rows.length ? `<div class="card">${rows.join('')}</div>` : (emptyMsg ? `<div class="empty">${esc(emptyMsg)}</div>` : '');
}
function sec(title, extra = '', cls = '') { return `<h2 class="sec ${cls}"><span>${esc(title)}</span>${extra}</h2>`; }
function sortByDate(a, b) {
  return (a.date || '9999').localeCompare(b.date || '9999') || (a.time || '').localeCompare(b.time || '') || prioRank(a) - prioRank(b) || (a.order ?? 0) - (b.order ?? 0);
}
const prioRank = it => ({ high: 0, normal: 1, low: 2 }[it.priority || 'normal']);
function quickBar(placeholder, id = 'quickIn', preview = true) {
  if (preview) {
    const o = qOwnerOf(id);
    return `<div class="quick"><div class="qin"><div class="qhl" id="${id}_hl" aria-hidden="true"></div><input id="${id}" data-qp="1" type="text" placeholder="${esc(placeholder)}" enterkeyhint="done" autocomplete="off"></div><button class="qwho" data-act="qwho" data-for="${id}" aria-label="Who it is for: ${esc(ownerName(o))}. Tap to change"><i class="dot" style="background:${ownerColor(o, true)}"></i>${esc(ownerName(o))}</button><button data-act="quickAdd" data-for="${id}">Add</button></div><div class="qchips" id="${id}_chips"></div>`;
  }
  return `<div class="quick"><input id="${id}" type="text" placeholder="${esc(placeholder)}" enterkeyhint="done" autocomplete="off"><button data-act="quickAdd" data-for="${id}">Add</button></div>`;
}

// ---------- views ----------
// Planner: one tab for overdue, the next week by day, then the year ahead by month.
// (Today and Upcoming were two tabs until 1.18; the view is still called 'today' inside.)
function viewToday() {
  const t = todayStr();
  const weekEnd = addDays(t, 6);
  const limit = addDays(t, 400);
  const items = activeItems().filter(i => !i.staple && i.date && i.date <= limit && inLiveList(i) && matchesFilter(i)).sort(sortByDate);
  const days = new Map([['Overdue', []], ['Today', []]]);
  const months = new Map();
  for (const it of items) {
    if (it.date < t && it.endDate && it.endDate >= t) { days.get('Today').push(it); continue; }
    if (it.date < t) { days.get('Overdue').push(it); continue; }
    if (it.date <= weekEnd) {
      const k = it.date === t ? 'Today' : it.date === addDays(t, 1) ? 'Tomorrow' : fmtDate(it.date);
      if (!days.has(k)) days.set(k, []);
      days.get(k).push(it); continue;
    }
    const d = parseYmd(it.date); const now = parseYmd(t);
    const k = d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear() ? `Later in ${MONTHS_LONG[d.getMonth()]}` : `${MONTHS_LONG[d.getMonth()]} ${d.getFullYear()}`;
    if (!months.has(k)) months.set(k, []);
    months.get(k).push(it);
  }
  if (S.planMode === 'month') return viewMonth();
  let h = planSwitch() + filterNote() + quickBar('Add, e.g. "Bins tonight"');
  h += `<div class="hint">${S.hintMore ? `Add a day or date to plan ahead: "fri", "5 jan", "12/3", "every 3 weeks". ${defaultListId() ? `It goes to ${esc(byName(defaultListId()).name)} unless you pick another list.` : 'It goes in no list and shows by its date, unless you pick a list.'} Tap the name button to make it someone's, or type @pav or @chloe.` : 'Type a day to plan ahead, e.g. "fri" or "5 jan".'} <button class="linkBtn hintBtn" data-act="hintMore">${S.hintMore ? 'Less' : 'More'}</button></div>`;
  const fresh = allItems().filter(i => i.done && isFresh(i));
  if (fresh.length) h += `<div class="noticeCard fresh"><span>${esc(ownerName(partner()))} ticked off ${fresh.length} thing${fresh.length > 1 ? 's' : ''} since you last looked</span><button data-act="seeDone">See</button></div>`;
  const need = activeItems().filter(i => i.dateNeeded && inLiveList(i));
  if (need.length) h += `<div class="noticeCard"><span>${need.length} feast${need.length > 1 ? 's need' : ' needs'} next year's date</span><button data-act="goList" data-id="${esc(need[0].listId)}">Open</button></div>`;
  if (!items.length) return h + `<div class="empty">Nothing with a date yet${S.filter !== 'all' ? ` for ${esc(ownerName(S.filter))}` : ''}.</div>`;
  if (!days.get('Overdue').length && !days.get('Today').length) h += sec('Today') + `<div class="empty">Nothing due today.</div>`;
  for (const [k, arr] of days) if (arr.length) h += sec(k, k === 'Overdue' ? '<button class="secBtn" data-act="overdueToday">Move all to today</button>' : '', k === 'Overdue' ? 'overdue' : '') + card(arr.map(i => itemRow(i, { showList: true })));
  for (const [k, arr] of months) h += sec(k) + card(arr.map(i => itemRow(i, { showList: true, rel: true })));
  return h;
}
const viewUpcoming = viewToday;
// Overdue items shown in Planner all move to today, keeping their times. Undo puts the dates back.
function moveOverdue() {
  const t = todayStr();
  const its = activeItems().filter(i => !i.staple && i.date && i.date < t && !(i.endDate && i.endDate >= t) && inLiveList(i) && matchesFilter(i));
  if (!its.length) return;
  const before = its.map(i => ({ id: i.id, date: i.date }));
  its.forEach(i => patchItem(i.id, { date: t }));
  render();
  toast(`Moved ${its.length} to today`, () => { before.forEach(b => patchItem(b.id, { date: b.date })); render(); });
}
function planSwitch() {
  return `<div class="tabs2"><button data-act="planMode" data-mode="list" class="${S.planMode === 'month' ? '' : 'on'}">List</button><button data-act="planMode" data-mode="month" class="${S.planMode === 'month' ? 'on' : ''}">Month</button></div>`;
}
// The dated items on each day of a month, with repeats shown on each day they fall.
function monthItems(ym) {
  const first = ym + '-01'; const y = +ym.slice(0, 4); const m = +ym.slice(5, 7) - 1;
  const last = `${ym}-${String(daysInMonth(y, m)).padStart(2, '0')}`;
  const map = new Map();
  const put = (d, it, extra) => { if (d < first || d > last) return; if (!map.has(d)) map.set(d, []); map.get(d).push({ it, ...extra }); };
  for (const it of allItems()) {
    if (it.staple || !it.date || !inLiveList(it) || !matchesFilter(it)) continue;
    if (it.done && it.logOf && S.items.get(it.logOf)?.date === it.date) continue;
    const end = it.endDate && it.endDate > it.date ? it.endDate : it.date;
    if (end < first || it.date > last) { if (it.done || !(it.repeat?.type && it.repeat.type !== 'none')) continue; }
    for (let d = it.date, n = 0; d <= end && n < 40; d = addDays(d, 1), n++) put(d, it);
    // A repeating item has one date saved; show where it falls again this month.
    const l = byName(it.listId);
    if (!it.done && it.repeat?.type && it.repeat.type !== 'none' && l?.kind !== 'feast' && l?.kind !== 'birthday') {
      const rep = { ...it.repeat }; const dom = anchorDom(it, rep); if (dom) rep.dom = dom;
      let d = nextDate(rep, it.date);
      for (let n = 0; d && d <= last && n < 400; n++, d = nextDate(rep, d)) put(d, it, { again: true });
    }
  }
  return map;
}
// The day picked in the month view: the tapped day, else today in this month, else the 1st.
function calSelDay() {
  const t = todayStr(); const ym = S.calMonth || t.slice(0, 7);
  return S.calDay && S.calDay.startsWith(ym) ? S.calDay : (t.startsWith(ym) ? t : ym + '-01');
}
// The date a new item gets in Planner: the picked day in the month view, otherwise today.
const planDay = () => S.planMode === 'month' ? calSelDay() : todayStr();
function viewMonth() {
  const t = todayStr();
  const ym = S.calMonth || t.slice(0, 7);
  const y = +ym.slice(0, 4); const m = +ym.slice(5, 7) - 1;
  const map = monthItems(ym);
  const day = calSelDay();
  let h = planSwitch() + filterNote() + quickBar('Add, e.g. "Bins tonight"');
  h += `<div class="calHead"><button class="iconBtn" data-act="calMove" data-dir="-1" aria-label="Previous month">‹</button><b>${MONTHS_LONG[m]} ${y}</b>${t.startsWith(ym) ? '' : '<button class="secBtn" data-act="calToday">This month</button>'}<button class="iconBtn" data-act="calMove" data-dir="1" aria-label="Next month">›</button></div>`;
  // Weeks start on Monday.
  const lead = (new Date(y, m, 1).getDay() + 6) % 7;
  const cells = [];
  for (let i = 0; i < lead; i++) cells.push('<div class="calCell blank"></div>');
  const order = ['pav', 'chloe', 'shared'];
  for (let n = 1; n <= daysInMonth(y, m); n++) {
    const d = `${ym}-${String(n).padStart(2, '0')}`;
    const list = map.get(d) || [];
    const live = list.filter(x => !x.it.done);
    const owners = order.filter(o => live.some(x => (x.it.owner || 'shared') === o));
    const cover = list.some(x => byName(x.it.listId)?.kind === 'cover');
    const cls = ['calCell', d === t ? 'today' : '', d === day ? 'sel' : '', d < t ? 'past' : '', cover ? 'cover' : ''].join(' ');
    cells.push(`<button class="${cls}" data-act="calDay" data-d="${d}" aria-label="${esc(fmtDate(d))}${list.length ? ', ' + list.length + ' item' + (list.length > 1 ? 's' : '') : ''}${cover ? ', cover shift' : ''}"><span class="calN">${n}</span>${cover ? '<span class="calCover">Cover</span>' : ''}<span class="calDots">${owners.map(o => `<i style="background:${ownerColor(o, true)}"></i>`).join('')}</span></button>`);
  }
  h += `<div class="calGrid" id="cal">${['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(w => `<div class="calW">${w}</div>`).join('')}${cells.join('')}</div>`;
  const rows = (map.get(day) || []).sort((a, b) => (a.it.done ? 1 : 0) - (b.it.done ? 1 : 0) || sortByDate(a.it, b.it));
  h += sec(day === t ? 'Today' : day === addDays(t, 1) ? 'Tomorrow' : fmtDate(day), `<button class="secBtn" data-act="calAdd" data-d="${day}">+ Add on this day</button>`);
  h += card(rows.map(x => itemRow(x.it, { showList: true, noDoneMeta: false })), 'Nothing on this day.');
  return h;
}
// Your own order of lists. Saved in each list's order field, so both phones show the same order.
function saveListOrder(ids) {
  const first = ids.map(byName).filter(Boolean);
  const rest = sortedLists(true).filter(l => !ids.includes(l.id));
  [...first, ...rest].forEach((z, n) => { if (z.order !== n) saveList({ ...z, order: n }); });
}
// Shopping lives in the Shop tab only, so the Lists screen shows the to-do lists.
const todoLists = () => sortedLists().filter(l => l.kind !== 'shopping');
function moveList(id, dir) {
  const ids = todoLists().map(l => l.id);
  const i = ids.indexOf(id); const j = dir === 'up' ? i - 1 : i + 1;
  if (i < 0 || j < 0 || j >= ids.length) return;
  [ids[i], ids[j]] = [ids[j], ids[i]];
  saveListOrder(ids); render();
}
function viewListsEdit() {
  const ls = todoLists();
  const rows = ls.map((l, k) => `<div class="listRow editing" data-lid="${esc(l.id)}"><span class="drag" data-drag aria-label="Drag to move">☰</span><span class="li">${esc(l.icon || '📋')}</span><span class="ln">${esc(l.name)}</span><div class="reord"><button data-act="listUp" data-id="${esc(l.id)}" aria-label="Move up"${k === 0 ? ' disabled' : ''}>▲</button><button data-act="listDown" data-id="${esc(l.id)}" aria-label="Move down"${k === ls.length - 1 ? ' disabled' : ''}>▼</button></div></div>`);
  return sec('Your lists', `<button class="secBtn" data-act="toggleListEdit">Finish</button>`)
    + `<p class="hint">Drag ☰ or use the arrows. The order is the same on both phones.</p>` + card(rows, 'No lists yet.');
}
// Reordering works on exactly the rows the list shows: the same filter, the picked trip, and the same sort.
// In a checklist only the order counts; in other lists priority sorts first.
const prioFirst = l => !l || l.kind !== 'checklist';
const ordCmp = l => prioFirst(l) ? (a, b) => prioRank(a) - prioRank(b) || (a.order ?? 0) - (b.order ?? 0) : (a, b) => (a.order ?? 0) - (b.order ?? 0);
function shownForOrder(listId, it = null) {
  const l = byName(listId); const all = !l || noDateKind(l.kind); const mp = pickedSec(l);
  // In a trip with bags, an item moves among the items in its own bag.
  const bm = l?.kind === 'checklist' ? bagMode(l) : null; const myBag = bm && it ? bagOf(l, it, bm) : null;
  return activeItems().filter(i => (l ? i.listId === l.id : !byName(i.listId)) && !i.staple && !i.trip && matchesFilter(i) && (all || !i.date) && (!mp || inSec(l, i, mp)) && (!bm || !it || bagOf(l, i, bm) === myBag)).sort(ordCmp(l));
}
// Two items with the same order can't be swapped, so first give every item in the list its own number, keeping how they show now.
function uniqueOrders(listId) {
  const l = byName(listId);
  const its = allItems().filter(i => l ? i.listId === l.id : !byName(i.listId)).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const seen = new Set(); let dup = false;
  for (const i of its) { const o = i.order ?? 0; if (seen.has(o)) { dup = true; break; } seen.add(o); }
  if (!dup) return;
  its.forEach((i, k) => { if (i.order !== k) patchItem(i.id, { order: k }); });
}
// The order of items after a drag: the dragged rows take the same order numbers between them, in their new places.
function saveItemOrder(ids) {
  const first = S.items.get(ids[0]); if (!first) return;
  uniqueOrders(first.listId);
  const its = ids.map(id => S.items.get(id)).filter(Boolean);
  if (its.length < 2) return;
  const slots = its.map(i => i.order ?? 0).sort((a, b) => a - b);
  its.forEach((i, k) => { if ((i.order ?? 0) !== slots[k]) patchItem(i.id, { order: slots[k] }); });
  if (prioFirst(byName(first.listId)) && its.some((i, k) => k && prioRank(its[k - 1]) > prioRank(i))) toast('Change its priority to move it past that one');
}
function startListDrag(e) {
  const h = e.target.closest('[data-drag]'); if (!h) return;
  const lr = h.closest('[data-lid]'); const ir = h.closest('.item');
  const row = lr && S.view === 'lists' && S.listEdit ? lr : ir && S.reorder ? ir : null;
  const box = row && row.parentElement; if (!box) return;
  e.preventDefault();
  S.dragging = true; row.classList.add('dragging');
  const mid = r => { const b = r.getBoundingClientRect(); return b.top + b.height / 2; };
  const move = ev => {
    const y = ev.clientY;
    // Move the neighbours, never the dragged row, so the finger keeps hold of it.
    for (let n = 0; n < 30; n++) {
      const p = row.previousElementSibling, nx = row.nextElementSibling;
      if (p && y < mid(p)) box.insertBefore(p, row.nextElementSibling);
      else if (nx && y > mid(nx)) box.insertBefore(nx, row);
      else break;
    }
    if (y < 70) window.scrollBy(0, -10); else if (y > window.innerHeight - 110) window.scrollBy(0, 10);
  };
  const end = () => {
    window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', end); window.removeEventListener('pointercancel', end);
    row.classList.remove('dragging'); S.dragging = false;
    if (row === lr) saveListOrder([...box.querySelectorAll('[data-lid]')].map(r => r.dataset.lid));
    else saveItemOrder([...box.querySelectorAll('.item')].map(r => r.dataset.id));
    render();
  };
  window.addEventListener('pointermove', move); window.addEventListener('pointerup', end); window.addEventListener('pointercancel', end);
}
function viewLists() {
  if (S.listEdit) return viewListsEdit();
  const ls = todoLists();
  const rows = ls.map(l => {
    const n = activeItems().filter(i => i.listId === l.id && !i.staple).length;
    return `<button class="listRow" data-act="goList" data-id="${esc(l.id)}"><span class="li">${esc(l.icon || '📋')}</span><span class="ln">${esc(l.name)}</span><span class="lc">${n}</span></button>`;
  });
  const loose = activeItems().filter(i => !byName(i.listId) && !i.staple).length;
  if (loose) rows.push(`<button class="listRow" data-act="goList" data-id="__none"><span class="li">📥</span><span class="ln">No list</span><span class="lc">${loose}</span></button>`);
  const btns = `<span class="secBtns">${ls.length > 1 ? `<button class="secBtn" data-act="toggleListEdit">Edit</button>` : ''}<button class="secBtn" data-act="newList">+ New list</button></span>`;
  let h = sec('Your lists', btns) + card(rows, 'No lists yet.');
  const arch = sortedLists(true).filter(l => l.archived);
  if (arch.length) h += sec('Archived') + card(arch.map(l => `<button class="listRow" data-act="goList" data-id="${esc(l.id)}"><span class="li">${esc(l.icon || '📋')}</span><span class="ln">${esc(l.name)}</span><span class="lc">archived</span></button>`));
  return h;
}
function doneSection(listItems, key, extra = '') {
  const done = listItems.filter(i => i.done).sort((a, b) => (b.doneAt || '').localeCompare(a.doneAt || ''));
  if (!done.length) return '';
  const open = S.showDone[key];
  let h = sec(`Done (${done.length})`, `<span class="secBtns">${extra}<button class="secBtn" data-act="toggleDone" data-key="${esc(key)}">${open ? 'Hide' : 'Show'}</button></span>`);
  if (open) h += card(done.slice(0, 100).map(i => itemRow(i)));
  return h;
}
// iPhones have no Back button, so each list has its own way back.
const BACK_LISTS = '<button class="backBtn" data-act="backLists">‹ Lists</button>';
// ☰ to drag, and arrows, on each row while reordering.
const reordBtns = () => S.reorder ? '<div class="reord"><span class="drag" data-drag data-act="drag" aria-label="Drag to move">☰</span><button data-act="up" aria-label="Move up">▲</button><button data-act="down" aria-label="Move down">▼</button></div>' : '';
function viewLoose() {
  const all = allItems().filter(i => !byName(i.listId) && !i.staple);
  const act = all.filter(i => !i.done && matchesFilter(i)).sort(sortByDate);
  let h = BACK_LISTS + `<div class="sheetHead"><h3>📥 No list</h3></div>` + filterNote();
  h += quickBar('Add with no list');
  h += `<div class="hint">Items not in any list. Dated ones also show in Planner. Open one to move it to a list.</div>`;
  h += card(act.map(i => itemRow(i)), 'Nothing here.');
  h += doneSection(all, '__none');
  return h;
}
function viewList(id) {
  if (id === '__none') return viewLoose();
  const l = byName(id);
  if (!l) { S.view = 'lists'; return viewLists(); }
  if (l.kind === 'shopping') { S.shopTab = 'list'; return viewShop(); }
  const t = todayStr();
  const all = allItems().filter(i => i.listId === id);
  const act = all.filter(i => !i.done && matchesFilter(i));
  let h = BACK_LISTS + `<div class="sheetHead"><h3>${esc(l.icon || '')} ${esc(l.name)}</h3><button class="secBtn" data-act="editList" data-id="${esc(id)}">Edit list</button></div>` + (l.kind === 'shopping' ? '' : filterNote());
  h += quickBar(l.kind === 'cover' ? 'e.g. "Tuez cover 5 jan"' : l.kind === 'birthday' ? 'e.g. "Mum 12 mar"' : l.kind === 'feast' ? 'e.g. "Feast name 6 jan"' : 'Add to ' + l.name);
  const pick = pickedSec(l);
  if (secChips(l)) h += `<div class="chips secChips"><button class="chip ${pick ? '' : 'on'}" data-act="secPick" data-sec="">All</button>${listSections(l).map(s => `<button class="chip ${normSec(s) === normSec(pick) ? 'on' : ''}" data-act="secPick" data-sec="${esc(s)}">${esc(s)}</button>`).join('')}<button class="chip" data-act="secNew" data-id="${esc(id)}">+ New</button></div>`;
  if (l.kind === 'checklist') {
    const mine = pick ? act.filter(i => inSec(l, i, pick)) : act;
    const n = mine.filter(i => i.checked).length;
    const nSk = mine.filter(i => !i.checked && i.skipped).length;
    h += `<div class="ckBar"><span>${n} of ${mine.length - nSk} ticked${pick ? ' in ' + esc(pick) : ''}${nSk ? `, ${nSk} skipped` : ''}</span><span><button class="secBtn" data-act="photoAdd" data-id="${esc(id)}" data-sec="${esc(pick || '')}">📷 Photo</button><button class="secBtn" data-act="addMany" data-id="${esc(id)}">Add many</button>${n || nSk || mine.some(i => (i.checklist || []).some(c => c.done || c.skipped)) ? `<button class="secBtn" data-act="resetChecklist" data-id="${esc(id)}">Reset</button>` : ''}</span></div>`;
  } else if (l.kind === 'longterm') h += `<div class="ckBar"><span></span><button class="secBtn" data-act="addMany" data-id="${esc(id)}">Add many</button></div>`;
  if (l.kind === 'checklist') { const lp = photosOfSec(id, pick || ''); if (lp.length) h += `<div class="pstrip">${photoThumbs(lp, 'data-act')}</div>`; }
  // A list with sections shows each section with its items, still by date, and items with no section under Other.
  const secs = listSections(l);
  // A picked trip with bags shows a heading for each bag, with Not sorted yet first.
  const bm = l.kind === 'checklist' ? bagMode(l) : null;
  if (bm) { h += bagGroups(l, bm, act.filter(i => inSec(l, i, bm))); return h + doneSection(all, id); }
  if (secs.length && !S.reorder) {
    const groups = secs.map(s => ({ name: s, items: [] })); const other = { name: 'Other', items: [] };
    // An item in more than one section shows in each. With a section picked, only that section shows.
    for (const i of act) { const ss = l.kind === 'checklist' ? itemSecs(l, i) : [secOf(l, i.section)].filter(Boolean); if (!ss.length) other.items.push(i); for (const s of ss) groups.find(g => g.name === s)?.items.push(i); }
    if (pick) { groups.forEach(g => { if (g.name !== pick) g.items = []; }); other.items = []; }
    const ord = l.kind === 'checklist' ? (a, b) => (a.order ?? 0) - (b.order ?? 0)
      : l.kind === 'longterm' ? (a, b) => prioRank(a) - prioRank(b) || (a.order ?? 0) - (b.order ?? 0)
      : (a, b) => (a.date ? 0 : 1) - (b.date ? 0 : 1) || sortByDate(a, b);
    const row = i => l.kind === 'feast' && !i.date ? itemRow(i, { right: `<button class="rowBtn" data-act="open">Set date</button>` }) : itemRow(i);
    const shown = [...groups, other].filter(g => g.items.length);
    const bagBtn = pick && l.kind === 'checklist' ? `<button class="secBtn" data-act="bagEdit" data-id="${esc(id)}">🎒 Bags</button>` : '';
    shown.forEach((g, n) => { h += sec(`${g.name} (${g.items.length})`, n === 0 ? `<span class="secBtns">${bagBtn}${noDateKind(l.kind) && act.length > 1 ? `<button class="secBtn" data-act="toggleReorder">Reorder</button>` : ''}</span>` : '') + card(g.items.sort(ord).map(row)); });
    if (!shown.length && bagBtn) h += sec(pick, bagBtn);
    if (!shown.length) h += `<div class="empty">${pick ? `Nothing in ${esc(pick)} yet. Add lets you type one thing, and Add many lets you paste a whole list.` : 'Nothing here yet.'}</div>`;
    return h + doneSection(all, id);
  }
  if (l.kind === 'cover') {
    const covers = all.filter(i => i.date);
    const year = String(new Date().getFullYear());
    const doneYr = covers.filter(i => i.date <= t && i.date.startsWith(year)).length;
    const doneAll = covers.filter(i => i.date <= t).length;
    const soon = act.filter(i => i.date && i.date >= t && i.date <= addDays(t, 35)).sort(sortByDate);
    h += `<div class="stats"><div class="stat"><b>${soon.length}</b><span>Next 5 weeks</span></div><div class="stat"><b>${doneYr}</b><span>Done in ${year}</span></div><div class="stat"><b>${doneAll}</b><span>All time</span></div></div>`;
    h += sec('Next 5 weeks') + card(soon.map(i => itemRow(i, { rel: true })), 'No covers in the next 5 weeks.');
    const later = act.filter(i => !i.date || i.date > addDays(t, 35)).sort(sortByDate);
    if (later.length) h += sec('Later') + card(later.map(i => itemRow(i)));
    h += doneSection(all, id);
    return h;
  }
  if (l.kind === 'birthday') {
    h += sec('Coming up') + card(act.sort(sortByDate).map(i => itemRow(i)), 'No birthdays yet.');
    return h + doneSection(all, id);
  }
  if (l.kind === 'feast') {
    const dated = act.filter(i => i.date).sort(sortByDate);
    const need = act.filter(i => !i.date).sort((a, b) => (a.lastDate || '').slice(5).localeCompare((b.lastDate || '').slice(5)) || a.title.localeCompare(b.title));
    h += sec('Dates set') + card(dated.map(i => itemRow(i)), 'No feast dates set yet.');
    if (need.length) h += sec('Date needed', '', '') + card(need.map(i => itemRow(i, { right: `<button class="rowBtn" data-act="open">Set date</button>` })));
    return h + doneSection(all, id);
  }
  if (l.kind === 'checklist') {
    const arr = (pick ? act.filter(i => inSec(l, i, pick)) : act).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
    h += sec(pick || 'Checklist', act.length > 1 ? `<button class="secBtn" data-act="toggleReorder">${S.reorder ? 'Finish' : 'Reorder'}</button>` : '');
    h += card(arr.map(i => itemRow(i, { right: reordBtns() })), 'Nothing here yet. Add many lets you paste a whole list.');
    return h + doneSection(all, id);
  }
  if (l.kind === 'longterm') {
    const arr = act.sort((a, b) => prioRank(a) - prioRank(b) || (a.order ?? 0) - (b.order ?? 0));
    h += sec('Things to do', `<button class="secBtn" data-act="toggleReorder">${S.reorder ? 'Finish' : 'Reorder'}</button>`);
    h += card(arr.map(i => itemRow(i, { right: reordBtns() })), 'Nothing here yet.');
    return h + doneSection(all, id);
  }
  const dated = act.filter(i => i.date).sort(sortByDate);
  const undated = act.filter(i => !i.date).sort((a, b) => prioRank(a) - prioRank(b) || (a.order ?? 0) - (b.order ?? 0));
  if (dated.length) h += sec('With a date') + card(dated.map(i => itemRow(i)));
  if (undated.length || !dated.length) h += sec(dated.length ? 'No date' : 'To do', undated.length > 1 ? `<button class="secBtn" data-act="toggleReorder">${S.reorder ? 'Finish' : 'Reorder'}</button>` : '') + card(undated.map(i => itemRow(i, { right: reordBtns() })), 'Nothing here yet.');
  return h + doneSection(all, id);
}
function bagGroups(l, pick, items) {
  const bags = bagsOf(l, pick); const ord = (a, b) => (a.order ?? 0) - (b.order ?? 0);
  const groups = [{ name: '', items: [] }, ...bags.map(b => ({ name: b, items: [] }))];
  for (const i of items) { const b = bagOf(l, i, pick); (b ? groups.find(g => g.name === b) : groups[0]).items.push(i); }
  let h = ''; let first = true;
  for (const g of groups) {
    if (!g.name && !g.items.length) continue;
    const live = g.items.filter(i => i.checked || !i.skipped); const t = live.filter(i => i.checked).length;
    const title = g.name ? (g.items.length ? `${g.name} · ${t} of ${live.length}` : `${g.name} · empty`) : `Not sorted yet (${g.items.length})`;
    const btns = [];
    if (first) { btns.push(`<button class="secBtn" data-act="bagEdit" data-id="${esc(l.id)}">🎒 Bags</button>`); if (items.length > 1) btns.push(`<button class="secBtn" data-act="toggleReorder">${S.reorder ? 'Finish' : 'Reorder'}</button>`); }
    if (g.name && !S.reorder) btns.push(`<button class="secBtn" data-act="bagAdd" data-id="${esc(l.id)}" data-bag="${esc(g.name)}" aria-label="Add to ${esc(g.name)}">+ Add</button>`);
    h += sec(title, btns.length ? `<span class="secBtns">${btns.join('')}</span>` : '', g.items.length ? '' : 'bagEmpty');
    const right = S.reorder ? reordBtns().replace(/<\/div>$/, '<button class="bagMove" data-act="bag" aria-label="Move to another bag">Move</button></div>') : '';
    h += card(g.items.sort(ord).map(i => itemRow(i, { bagSec: pick, right })), '');
    first = false;
  }
  return h;
}
function shopTabs() {
  const t = S.shopTab === 'recipes' ? 'recipes' : 'list';
  return `<div class="tabs2"><button data-act="shopTab" data-tab="list" class="${t === 'list' ? 'on' : ''}">Shopping list</button><button data-act="shopTab" data-tab="recipes" class="${t === 'recipes' ? 'on' : ''}">Recipes (${S.recipes.size})</button></div>`;
}
// Chips that pick the store new items are added at. Any store means no store.
const storeKey = s => normStore(s).replace(/[^a-z0-9]/g, '') || 'any';
// A planned shopping trip is a dated task in the shopping list. It shows in Planner,
// is not a thing to buy, and ticking it never touches the shopping items.
const tripTitle = st => (st ? `Shop at ${st}` : 'Shopping trip');
function goShop(store) {
  S.addStore = store || ''; LS.set('addStore', S.addStore); S.shopTab = 'list';
  navTo('shop');
  const el = store && document.getElementById('sh_' + storeKey(store));
  if (el && el.scrollIntoView) el.scrollIntoView({ block: 'start' });
}
function openTrip(trip) {
  const l = shopList();
  if (!l) { toast('Make a shopping list first'); return; }
  const isNew = !trip;
  const d = trip ? { store: itemStore(trip), date: trip.date || '', owner: trip.owner || 'shared' }
    : { store: addStore(), date: addDays(todayStr(), 1), owner: 'shared' };
  const p = people();
  const draw = () => {
    $('#sheet').innerHTML = `<div class="sheetHead"><h3>${isNew ? 'Plan a shopping trip' : 'Shopping trip'}</h3><button class="iconBtn" data-x="close">✕</button></div>
      <p class="note">It shows in Planner on its day. Ticking it off marks the trip done. The shopping items stay until you tick them.</p>
      <div class="field"><label>Store (optional)</label><select id="trStore"><option value="" ${d.store ? '' : 'selected'}>Any store</option>${storeNames().map(z => `<option value="${esc(z)}" ${normStore(z) === normStore(d.store) ? 'selected' : ''}>${esc(z)}</option>`).join('')}<option value="__new">New store…</option></select></div>
      <div class="field"><label>When</label><input id="trWhen" type="text" placeholder="Type a day, e.g. tmr, sat, 5 jan" autocomplete="off" enterkeyhint="done"><input id="trDate" type="date" value="${esc(d.date || '')}" style="margin-top:8px"></div>
      <div class="field"><label>Who is going</label>${segHtml('trOwner', [['shared', p.shared.name, ownerColor('shared')], ['pav', p.pav.name, ownerColor('pav')], ['chloe', p.chloe.name, ownerColor('chloe')]], d.owner)}</div>
      <div class="btns"><button class="btn" data-x="save">${isNew ? 'Plan trip' : 'Save'}</button></div>
      ${isNew ? '' : `<div class="btns"><button class="btn light" data-x="go">Open the shop list</button><button class="btn danger" data-x="del">Delete trip</button></div>`}`;
  };
  openSheet('', draw);
  const sheet = $('#sheet');
  sheet.oninput = e => {
    if (e.target.id !== 'trWhen') return;
    const q = parseQuick(e.target.value, { noSec: true });
    if (q.date) { d.date = q.date; const di = document.getElementById('trDate'); if (di) di.value = q.date; }
  };
  sheet.onchange = e => {
    if (e.target.id === 'trDate') d.date = e.target.value;
    if (e.target.id === 'trStore') {
      if (e.target.value === '__new') { d.store = askStore() || d.store; draw(); } else d.store = e.target.value;
    }
  };
  sheet.onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.closest('[data-seg="trOwner"]')) { d.owner = b.dataset.v; draw(); return; }
    const x = b.dataset.x;
    if (x === 'close') closeSheet();
    if (x === 'go') { closeSheet(); goShop(d.store); }
    if (x === 'del') { closeSheet(); removeItem(trip); render(); }
    if (x === 'save') {
      if (!d.date) { toast('Pick a day for the trip'); return; }
      const f = { title: tripTitle(d.store), date: d.date, owner: d.owner, store: d.store || null };
      if (isNew) saveItem(newItem({ listId: l.id, trip: true, ...f }));
      else patchItem(trip.id, f);
      closeSheet(); toast(`${f.title}: ${fmtDate(f.date)}`); render();
    }
  };
}
const foldedStores = () => { try { return new Set(JSON.parse(LS.get('foldStores') || '[]')); } catch (e) { return new Set(); } };
// The name of a shop item without an amount in brackets, e.g. "Soy sauce (2 tbsp)" is Soy sauce.
const bareName = t => String(t || '').replace(/\s*\([^()]*\)\s*$/, '').trim();
// The regular item with the same name as this shop item, if there is one.
const regularFor = i => regularItems().find(s => normSec(s.title) === normSec(bareName(i.title)));
// Puts a regular item on this week's shop, at its own store.
function addStapleToShop(st) {
  const sl = shopList(); if (!st || !sl) return null;
  const exists = activeItems().some(i => isShopItem(i) && !i.staple && i.title.trim().toLowerCase() === st.title.trim().toLowerCase());
  if (exists) { toast(`${st.title} is already on this week's shop`); return null; }
  const where = itemStores(st).join(', ');
  const it = newItem({ listId: sl.id, title: st.title, ...storeFields(st) }); saveItem(it);
  toast(`${st.title} added${where ? ' at ' + where : ''}`, () => { deleteItem(it.id); render(); }); render();
  return it;
}
// Tapping a regular item puts it on this week's shop, and tapping it again (green) takes it off.
function toggleStaple(st) {
  if (!st) return null;
  const on = activeItems().filter(i => isShopItem(i) && !i.staple && i.title.trim().toLowerCase() === st.title.trim().toLowerCase());
  if (!on.length) return addStapleToShop(st);
  on.forEach(i => deleteItem(i.id));
  render();
  toast(`${st.title} taken off this week's shop`, () => { on.forEach(i => saveItem(i)); render(); });
  return null;
}
// Suggestions under the shop's add bar: regular items that match the last thing typed.
function shopSugs() {
  const inp = document.getElementById('shopIn'); const box = document.getElementById('shopSug'); if (!inp || !box) return;
  const q = (inp.value.split(/[,;]/).pop() || '').trim().toLowerCase();
  if (q.length < 2) { box.innerHTML = ''; return; }
  const onList = new Set(activeItems().filter(i => isShopItem(i) && !i.staple).map(i => i.title.trim().toLowerCase()));
  const m = regularItems().filter(s => s.title.toLowerCase().includes(q))
    .sort((a, b) => (b.title.toLowerCase().startsWith(q) ? 1 : 0) - (a.title.toLowerCase().startsWith(q) ? 1 : 0) || a.title.localeCompare(b.title)).slice(0, 5);
  box.innerHTML = m.map(s => `<button type="button" class="sug${onList.has(s.title.trim().toLowerCase()) ? ' onlist' : ''}" data-act="sugStaple" data-id="${esc(s.id)}">${esc(s.title)}${itemStore(s) ? ` <small>· ${esc(itemStores(s).join(', '))}</small>` : ''}${onList.has(s.title.trim().toLowerCase()) ? ' <small>✓ on list</small>' : ''}</button>`).join('');
}
function storeChips() {
  const cur = normStore(addStore());
  return `<div class="chips storeChips"><span class="chipLbl">Buy at</span><button class="chip ${cur ? '' : 'on'}" data-act="shopStore" data-store="">Any store</button>${storeNames().map(n => `<button class="chip ${normStore(n) === cur ? 'on' : ''}" data-act="shopStore" data-store="${esc(n)}">${esc(n)}</button>`).join('')}<button class="chip" data-act="editStores">✎ Stores</button></div>`;
}
function viewShop() {
  if (S.shopTab === 'recipes') return shopTabs() + viewRecipes();
  const l = shopList();
  if (!l) return shopTabs() + `<div class="empty">No shopping list yet.</div><div class="btns"><button class="btn" data-act="newShopList">Make a shopping list</button></div>`;
  const all = allItems().filter(isShopItem);
  const now = all.filter(i => !i.done && !i.staple).sort((a, b) => prioRank(a) - prioRank(b) || (a.order ?? 0) - (b.order ?? 0));
  const staples = all.filter(i => i.staple).sort((a, b) => a.title.localeCompare(b.title));
  const onList = new Set(now.map(i => i.title.trim().toLowerCase()));
  const at = addStore();
  // The store chips and the add bar stay at the top while you scroll the shop.
  let h = shopTabs() + `<div class="shopTop">${storeChips()}${quickBar(at ? `Add for ${at}` : 'Add items, commas for several', 'shopIn', false)}<div id="shopSug" class="sugs"></div></div>`;
  const star = i => regularFor(i) ? '' : `<button class="rowBtn star" data-act="makeRegular" aria-label="Save as a regular item" title="Save as a regular item">☆</button>`;
  const reord = reordBtns();
  const atStore = i => itemStores(i).some(z => normStore(z) === normStore(at));
  // Reordering shows the whole list, so the order makes sense.
  const nowShown = at && !S.reorder ? now.filter(i => atStore(i) || !itemStore(i)) : now;
  const hidden = now.length - nowShown.length;
  const groups = at ? [{ name: at, items: nowShown.filter(atStore) }, { name: '', items: nowShown.filter(i => !itemStore(i)) }].filter(g => g.items.length) : byStore(now, true);
  h += sec(`This week's shop (${hidden ? nowShown.length + ' of ' + now.length : now.length})`, now.length > 1 ? `<button class="secBtn" data-act="toggleReorder">${S.reorder ? 'Finish' : 'Reorder'}</button>` : '');
  if (hidden) h += `<div class="hint">Showing ${esc(at)} and Any store. ${hidden} more at other stores. <button class="linkBtn hintBtn" data-act="shopStore" data-store="">Show all</button></div>`;
  if (!now.length) h += `<div class="empty">Nothing on the list. Tap a regular item below to add it.</div>`;
  else if (!nowShown.length) h += `<div class="empty">Nothing for ${esc(at)} this week.</div>`;
  else if (!S.reorder && groups.some(g => g.name)) h += groups.map(g => `<div class="storeHead" id="sh_${esc(storeKey(g.name))}">${esc(g.name || 'Any store')}</div>` + card(g.items.map(i => itemRow(i, { right: star(i) })))).join('');
  else h += card(nowShown.map(i => itemRow(i, { right: S.reorder ? reord : star(i) })));
  h += sec('Regular items', `<button class="secBtn" data-act="toggleStapleEdit">${S.stapleEdit ? 'Finish' : 'Edit'}</button>`);
  const chip = s => `<button class="staple ${onList.has(s.title.trim().toLowerCase()) ? 'onlist' : ''}" data-act="${S.stapleEdit ? 'editStaple' : 'addStaple'}" data-id="${esc(s.id)}">${esc(s.title)}${itemStores(s).length > 1 ? `<small class="also">also ${esc(itemStores(s).slice(1).join(', '))}</small>` : ''}${S.stapleEdit ? '<span class="x">✎</span>' : ''}</button>`;
  // Picking a store shows only that store's regular items. Each store heading folds, and stays folded on this phone.
  const shown = at ? staples.filter(s => atStore(s) || !itemStore(s)) : staples;
  const sg = at ? [{ name: at, items: shown.filter(atStore) }, { name: '', items: shown.filter(s => !itemStore(s)) }].filter(g => g.items.length) : byStore(shown); const named = sg.some(g => g.name); const folded = foldedStores();
  const head = g => { const k = storeKey(g.name); const f = folded.has(k);
    return `<button class="stapleHead foldHead" data-act="foldStore" data-k="${esc(k)}" aria-expanded="${f ? 'false' : 'true'}"><span>${esc(g.name || 'Any store')} <small>(${g.items.length})</small></span><span class="fold">${f ? '▸' : '▾'}</span></button>`; };
  if (at && staples.length) h += `<div class="hint">Showing regular items for ${esc(at)} and Any store. Pick Any store to see them all.</div>`;
  h += shown.length ? `<div class="card staplesCard">${sg.map(g => `${named ? head(g) : ''}${named && folded.has(storeKey(g.name)) ? '' : `<div class="staples">${g.items.map(chip).join('')}</div>`}`).join('')}</div>`
    : `<div class="card"><div class="staples"><span class="note">${staples.length ? `No regular items for ${esc(at)} yet.` : "Add the things you buy often. They never get ticked off. Tap ☆ on an item in this week's shop to save it here."}</span></div></div>`;
  if (S.stapleEdit) h += quickBar(at ? `Regular item for ${at}` : 'New regular item, e.g. Milk', 'stapleIn', false);
  h += `<div class="hint">${S.stapleEdit ? 'Tap a regular item to rename it, change its store or delete it.' : "Tap a regular item to put it on this week's shop. Green ones are already on it, and tapping one again takes it off. Tap ☆ on an item in this week's shop to save it as a regular item."}</div>`;
  const trips = activeItems().filter(i => i.trip && i.listId === l.id).sort(sortByDate);
  // The button sits on the left under the trips, so the + button never covers it.
  h += sec('Shopping trips');
  h += trips.length ? card(trips.map(i => itemRow(i, { rel: true, right: `<button class="rowBtn" data-act="editTrip">Edit</button>` })))
    : `<div class="hint">Plan a day to go shopping, e.g. Woolworths tomorrow. It shows in Planner.</div>`;
  h += `<div class="leftBtn"><button class="btn light sm" data-act="planTrip">+ Plan a trip</button></div>`;
  h += doneSection(all.filter(i => !i.staple), 'shop', `<button class="secBtn" data-act="clearShopDone">Clear</button>`);
  return h;
}
// Add or remove stores. Removing one moves its items to Any store.
function openStores() {
  const using = n => allItems().filter(i => isShopItem(i) && itemStores(i).some(z => normStore(z) === normStore(n)));
  const draw = () => {
    const names = storeNames();
    $('#sheet').innerHTML = `<div class="sheetHead"><h3>Stores</h3><button class="iconBtn" data-x="close">✕</button></div>
      <p class="note">A store is optional. Items with no store show under Any store.</p>
      ${names.length ? `<div class="card">${names.map(n => { const c = using(n).filter(i => !i.done).length; return `<div class="trashRow"><div class="body"><div class="ttl">${esc(n)}</div>${c ? `<div class="meta"><span>${c} item${c > 1 ? 's' : ''}</span></div>` : ''}</div><button class="rowBtn" data-rm="${esc(n)}">Remove</button></div>`; }).join('')}</div>` : '<div class="empty">No stores yet.</div>'}
      <div class="btns"><button class="btn" data-x="add">Add a store</button></div>`;
  };
  openSheet('', draw);
  $('#sheet').onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.x === 'close') closeSheet();
    if (b.dataset.x === 'add') { if (askStore()) { draw(); render(); } }
    if (b.dataset.rm !== undefined) {
      const n = b.dataset.rm; const its = using(n); const main = shopList();
      if (its.length && !confirm(`Remove ${n}? Its ${its.length} item${its.length > 1 ? 's' : ''} will move to Any store.`)) return;
      const before = its.map(i => ({ id: i.id, store: i.store || null, alsoAt: i.alsoAt || null, listId: i.listId }));
      const storesBefore = [...(S.settings?.stores || DEFAULT_STORES)]; const addBefore = S.addStore;
      its.forEach(i => { const rest = itemStores(i).filter(z => normStore(z) !== normStore(n));
        patchItem(i.id, { store: rest[0] || null, alsoAt: rest.length > 1 ? rest.slice(1) : null, ...(main ? { listId: main.id } : {}) }); });
      const st = JSON.parse(JSON.stringify(S.settings || { people: {} }));
      st.stores = (S.settings?.stores || DEFAULT_STORES).filter(s => normStore(s) !== normStore(n));
      saveSettings(st);
      if (normStore(S.addStore) === normStore(n)) { S.addStore = ''; LS.set('addStore', ''); }
      draw(); render();
      toast(`${n} removed`, () => {
        const st2 = JSON.parse(JSON.stringify(S.settings || { people: {} })); st2.stores = storesBefore; saveSettings(st2);
        before.forEach(w => patchItem(w.id, { store: w.store, alsoAt: w.alsoAt, listId: w.listId }));
        if (addBefore && !S.addStore) { S.addStore = addBefore; LS.set('addStore', addBefore); }
        if (boxShows('<h3>Stores</h3>')) draw(); render();
      });
    }
  };
}
// ---------- recipes ----------
const sortedRecipes = () => [...S.recipes.values()].sort((a, b) => (a.name || '').localeCompare(b.name || ''));
function cookedLabel(d) {
  if (!d) return 'not cooked yet';
  const n = diffDays(todayStr(), d);
  if (n <= 0) return 'cooked today';
  if (n === 1) return 'cooked yesterday';
  if (n < 14) return `cooked ${n} days ago`;
  if (n < 70) return `cooked ${Math.round(n / 7)} weeks ago`;
  return `cooked ${fmtDate(d, false)}`;
}
function viewRecipes() {
  const rs = sortedRecipes();
  let h = quickBar('New recipe, e.g. Chicken curry', 'recipeIn', false);
  h += sec(`Recipes (${rs.length})`) + card(rs.map(r => {
    const n = (r.ingredients || []).length;
    return `<button class="listRow recipeRow" data-act="openRecipe" data-id="${esc(r.id)}"><span class="li">🍲</span><span class="ln">${esc(r.name || 'Untitled')}${r.draft ? ' <span class="draftTag">Draft</span>' : ''}<small>${n} ingredient${n === 1 ? '' : 's'} · ${esc(cookedLabel(r.lastCooked))}</small></span><span class="lc">›</span></button>`;
  }), 'No recipes yet. Type a name above to start one.');
  h += `<div class="hint">Open a recipe to add its website, ingredients for a week's batch and notes. Add to shop puts the ingredients on this week's shop.</div>`;
  return h;
}
function newRecipe(name) {
  return { id: 'r_' + uid(), kind: 'recipe', name, links: [], ingredients: [], notes: '', lastCooked: null, createdBy: S.me, createdAt: nowIso() };
}
const saveRecipe = r => { r.updatedAt = nowIso(); S.recipes.set(r.id, r); return store.put('meta', r); };
const deleteRecipe = id => { S.recipes.delete(id); return store.del('meta', id); };
function cleanLink(t) {
  t = String(t || '').trim();
  const m = t.match(/https?:\/\/[^\s<>"']+/i);
  if (m) return m[0];
  const w = t.match(/^www\.[^\s<>"']+/i);
  return w ? 'https://' + w[0] : '';
}
function linkLabel(u) { try { const x = new URL(u); return x.hostname.replace(/^www\./, '') + (x.pathname.length > 1 ? x.pathname.replace(/\/$/, '').slice(0, 40) : ''); } catch { return u; } }
const ingLine = g => g.qty ? `${g.name} (${g.qty})` : g.name;
function openRecipe(r, isNew = false, parent = null) {
  const d = JSON.parse(JSON.stringify(r));
  d.links = d.links || []; d.ingredients = d.ingredients || [];
  const grab = () => {
    const sh = $('#sheet'); if (!sh.querySelector('#rcName')) return;
    d.name = sh.querySelector('#rcName').value.trim();
    d.notes = sh.querySelector('#rcNotes').value;
    d.lastCooked = sh.querySelector('#rcCooked').value || null;
    sh.querySelectorAll('[data-ing]').forEach(row => {
      const g = d.ingredients.find(x => x.id === row.dataset.ing); if (!g) return;
      g.name = row.querySelector('.ingN').value.trim(); g.qty = row.querySelector('.ingQ').value.trim();
    });
  };
  const draw = focus => {
    $('#sheet').innerHTML = `<div class="sheetHead" data-box="${esc(d.id)}"><h3>${isNew ? 'New recipe' : 'Recipe'}</h3><button class="iconBtn" data-x="close">✕</button></div>
      <div class="field"><label>Name</label><input type="text" id="rcName" value="${esc(d.name)}" placeholder="Recipe name"></div>
      <div class="field"><label>Websites</label>
        ${d.links.map((u, i) => `<div class="linkRow"><a href="${esc(u)}" target="_blank" rel="noopener noreferrer">${esc(linkLabel(u))}</a><button type="button" class="iconBtn" data-x="delLink" data-i="${i}" aria-label="Remove link">×</button></div>`).join('')}
        <div class="addRow"><input type="url" id="rcLink" placeholder="Paste a recipe link" inputmode="url"><button type="button" class="btn light sm" data-x="addLink">Add</button></div></div>
      <div class="field"><label>Ingredients for a week's batch</label>
        ${d.ingredients.map(g => `<div class="ingRow" data-ing="${esc(g.id)}"><input class="ingN" value="${esc(g.name)}" placeholder="Ingredient"><input class="ingQ" value="${esc(g.qty)}" placeholder="Amount"><button type="button" class="iconBtn" data-x="delIng" data-id="${esc(g.id)}" aria-label="Remove">×</button></div>`).join('')}
        <div class="ingRow add"><input class="ingN" id="rcIngN" placeholder="Add ingredient, e.g. Chicken thighs" autocomplete="off"><input class="ingQ" id="rcIngQ" placeholder="e.g. 1.5 kg"><button type="button" class="iconBtn" data-x="addIng" aria-label="Add">+</button></div>
        <div id="rcSug" class="sugs"></div></div>
      <div class="field"><label>Notes</label><textarea id="rcNotes" rows="3" placeholder="Method, changes you make, serves how many">${esc(d.notes)}</textarea></div>
      <div class="field"><label>Last cooked</label><div class="addRow"><input type="date" id="rcCooked" value="${esc(d.lastCooked || '')}"><button type="button" class="btn light sm" data-x="cookedToday">Today</button></div></div>
      <div class="btns"><button class="btn" data-x="save">Save</button><button class="btn light" data-x="toShop">Add to shop</button></div>
      ${isNew ? '' : '<div class="btns"><button class="btn danger" data-x="delete">Delete recipe</button></div>'}`;
    if (focus) { const f = $('#sheet').querySelector(focus); f && f.focus(); }
  };
  // Regular items that match what's typed show under the box with their store; picking one links it.
  let link = null;
  const sugs = () => {
    const box = $('#rcSug'); const inp = $('#rcIngN'); if (!box || !inp) return;
    const q = inp.value.trim().toLowerCase();
    if (link && (S.items.get(link)?.title || '').trim().toLowerCase() !== q) link = null;
    if (q.length < 2 || link) { box.innerHTML = ''; return; }
    const m = regularItems().filter(s => s.title.toLowerCase().includes(q))
      .sort((a, b) => (b.title.toLowerCase().startsWith(q) ? 1 : 0) - (a.title.toLowerCase().startsWith(q) ? 1 : 0) || a.title.localeCompare(b.title)).slice(0, 4);
    box.innerHTML = m.map(s => `<button type="button" class="sug" data-x="sug" data-id="${esc(s.id)}">${esc(s.title)}${itemStore(s) ? ` <small>· ${esc(itemStores(s).join(', '))}</small>` : ''}</button>`).join('');
  };
  const addIng = () => {
    const n = $('#rcIngN').value.trim(); if (!n) return false;
    d.ingredients.push({ id: uid(8), name: n, qty: $('#rcIngQ').value.trim(), ...(link ? { staple: link, linkName: n } : {}) });
    link = null;
    return true;
  };
  const addLink = () => {
    const raw = $('#rcLink').value; if (!raw.trim()) return false;
    const u = cleanLink(raw);
    if (!u) { toast('That does not look like a web link'); return false; }
    if (!d.links.includes(u)) d.links.push(u);
    return true;
  };
  const commit = () => { grab(); addIng(); if (!d.name) { toast('Give the recipe a name'); return false; } if ($('#rcLink').value.trim() && !addLink()) return false; d.draft = false; saveRecipe(d); return true; };
  // Keep what's typed: save as you go. A new recipe stays marked as a draft until Save is pressed.
  let timer = null; let lastSaved = JSON.stringify(r);
  if (isNew) d.draft = true;
  const autosave = (final = false) => {
    clearTimeout(timer);
    if (!$('#sheet').querySelector('#rcName')) return;
    grab();
    if (final) {
      if ($('#rcIngN')?.value.trim()) addIng();
      const lk = $('#rcLink')?.value; if (lk && cleanLink(lk) && !d.links.includes(cleanLink(lk))) d.links.push(cleanLink(lk));
    }
    const empty = !d.name && !d.ingredients.length && !d.links.length && !d.notes.trim();
    if (empty) return;
    if (!d.name) d.name = 'Untitled recipe';
    const now = JSON.stringify(d);
    if (now === lastSaved) return;
    lastSaved = now; saveRecipe({ ...d, ingredients: d.ingredients.map(g => ({ ...g })), links: [...d.links] });
    if (final) toast(d.draft ? 'Kept as a draft in Recipes' : 'Changes kept');
  };
  // Undo puts a removed ingredient or website back: in the box if it is still open, or on the saved recipe.
  const restoreIn = (key, gone, at, same) => {
    if (boxShows(`data-box="${d.id}"`)) { grab(); if (!d[key].some(same)) d[key].splice(Math.min(at, d[key].length), 0, gone); draw(); autosave(); return; }
    const cur = S.recipes.get(d.id); if (!cur) return;
    const arr = [...(cur[key] || [])]; if (arr.some(same)) return;
    arr.splice(Math.min(at, arr.length), 0, gone); saveRecipe({ ...cur, [key]: arr }); render();
  };
  openSheet('', () => draw(isNew ? (d.name ? '#rcIngN' : '#rcName') : null), parent, true);
  sheetOnClose = () => autosave(true);
  const sheet = $('#sheet');
  sheet.oninput = e => { if (e?.target?.id === 'rcIngN') sugs(); clearTimeout(timer); timer = setTimeout(() => autosave(false), 800); };
  sheet.onkeydown = e => {
    if (e.key !== 'Enter') return;
    if (e.target.id === 'rcIngN' || e.target.id === 'rcIngQ') { e.preventDefault(); grab(); if (addIng()) { draw('#rcIngN'); autosave(); } }
    if (e.target.id === 'rcLink') { e.preventDefault(); grab(); if (addLink()) draw('#rcLink'); }
  };
  sheet.onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    const x = b.dataset.x; if (!x) return;
    if (x === 'close') { closeSheet(); return; }
    grab();
    if (x === 'sug') { const s = S.items.get(b.dataset.id); if (s) { $('#rcIngN').value = s.title; link = s.id; sugs(); $('#rcIngQ')?.focus(); } return; }
    if (x === 'addIng') { if (addIng()) { draw('#rcIngN'); autosave(); } }
    if (x === 'delIng') {
      const at = d.ingredients.findIndex(g => g.id === b.dataset.id); const gone = d.ingredients[at];
      d.ingredients = d.ingredients.filter(g => g.id !== b.dataset.id); draw(); autosave();
      if (gone) toast(`Removed ${gone.name || 'ingredient'}`, () => restoreIn('ingredients', gone, at, z => z.id === gone.id));
    }
    if (x === 'addLink') { if (addLink()) draw('#rcLink'); }
    if (x === 'delLink') {
      const at = +b.dataset.i; const [gone] = d.links.splice(at, 1); draw(); autosave();
      if (gone) toast('Website removed', () => restoreIn('links', gone, at, z => z === gone));
    }
    if (x === 'cookedToday') { d.lastCooked = todayStr(); draw(); }
    if (x === 'save') { if (commit()) { clearTimeout(timer); sheetOnClose = null; closeSheet(); isNew && (S.view = 'shop', S.shopTab = 'recipes'); render(); toast('Recipe saved'); } }
    if (x === 'toShop') { if (commit()) { clearTimeout(timer); openAddToShop(d); } }
    if (x === 'delete') {
      if (!confirm(`Delete the recipe "${d.name || r.name}"?`)) return;
      const keep = S.recipes.get(r.id);
      clearTimeout(timer); sheetOnClose = null;
      deleteRecipe(r.id); closeSheet(); render();
      const tr = keep ? toTrash('recipe', keep.name, keep) : null;
      toast('Recipe deleted', keep ? () => { saveRecipe(keep); dropTrash(tr); render(); } : null);
    }
  };
}
// Regular shopping items, used to suggest ingredients and to know their store.
const regularItems = () => activeItems().filter(i => i.staple && byName(i.listId)?.kind === 'shopping');
// The store an ingredient is bought at: from the regular item it was linked to, or one with the same name.
function ingReg(g) {
  const linked = g.staple && g.linkName === g.name && S.items.get(g.staple);
  return (linked && linked.staple && !linked.done ? linked : null) || regularItems().find(x => normSec(x.title) === normSec(g.name)) || null;
}
const ingStore = g => { const s = ingReg(g); return s ? itemStores(s).join(', ') : ''; };
function openAddToShop(r) {
  const back = () => openRecipe(S.recipes.get(r.id) || r);
  const l = shopList();
  if (!l) { toast('Make a list with the type Shopping first'); return; }
  const ings = (r.ingredients || []).filter(g => g.name);
  if (!ings.length) { toast('Add some ingredients to this recipe first'); return; }
  let at = addStore();
  const onList = activeItems().filter(i => isShopItem(i) && !i.staple).map(i => i.title.trim().toLowerCase());
  const have = g => onList.some(t => t === g.name.toLowerCase() || t.startsWith(g.name.toLowerCase() + ' ('));
  const pick = new Map(ings.map(g => [g.id, !have(g)]));
  const draw = () => {
    const n = [...pick.values()].filter(Boolean).length;
    $('#sheet').innerHTML = `<div class="sheetHead"><h3>Add to shop</h3><button class="iconBtn" data-x="close">✕</button></div>
      <p class="note">${esc(r.name)}. Untick anything you already have.</p>
      <div class="field"><label>${ings.some(g => ingStore(g)) ? 'Store for the rest (optional)' : 'Store (optional)'}</label><select id="atsStore"><option value="" ${at ? '' : 'selected'}>Any store</option>${storeNames().map(z => `<option value="${esc(z)}" ${normStore(z) === normStore(at) ? 'selected' : ''}>${esc(z)}</option>`).join('')}</select></div>
      <div class="card">${ings.map(g => `<label class="pickRow"><input type="checkbox" data-g="${esc(g.id)}" ${pick.get(g.id) ? 'checked' : ''}><span>${esc(g.name)}${g.qty ? ` <small>${esc(g.qty)}</small>` : ''}${ingStore(g) ? ` <small class="storeTag">· ${esc(ingStore(g))}</small>` : ''}${have(g) ? ' <small class="onlistTag">already on the shop</small>' : ''}</span></label>`).join('')}</div>
      <div class="btns"><button class="btn light sm" data-x="all">Tick all</button><button class="btn light sm" data-x="none">Untick all</button></div>
      <div class="btns"><button class="btn" data-x="add" ${n ? '' : 'disabled'}>${n ? `Add ${n} to shop` : 'Nothing ticked'}</button></div>
      <div class="btns"><button class="btn light" data-x="back">Back to recipe</button></div>`;
  };
  openSheet('', draw, back);
  const sheet = $('#sheet');
  sheet.onchange = e => {
    if (e.target.id === 'atsStore') { at = e.target.value; return; }
    const c = e.target.closest('[data-g]'); if (c) { pick.set(c.dataset.g, c.checked); draw(); }
  };
  sheet.onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    const x = b.dataset.x;
    if (x === 'close') closeSheet();
    if (x === 'back') sheetBack(() => openRecipe(S.recipes.get(r.id) || r));
    if (x === 'all' || x === 'none') { ings.forEach(g => pick.set(g.id, x === 'all')); draw(); }
    if (x === 'add') {
      const chosen = ings.filter(g => pick.get(g.id));
      if (!chosen.length) return;
      const added = chosen.map((g, k) => { const reg = ingReg(g); const sf = reg && itemStore(reg) ? storeFields(reg) : (at ? { store: at } : {});
        return newItem({ listId: l.id, title: ingLine(g), notes: `For ${r.name}`, order: Date.now() + k, ...sf }); });
      added.forEach(saveItem);
      closeSheet(); S.view = 'shop'; S.shopTab = 'list'; render();
      toast(`Added ${added.length} to the shop${at && !chosen.some(g => ingStore(g)) ? ' at ' + at : ''}`, () => { added.forEach(i => deleteItem(i.id)); render(); });
    }
  };
}

function viewDone() {
  const done = allItems().filter(i => i.done && !isShopItem(i) && matchesFilter(i)).sort((a, b) => (b.doneAt || '').localeCompare(a.doneAt || ''));
  if (!done.length) return filterNote() + '<div class="empty">Ticked items will show here, with who ticked them. Shopping shows on the Shop tab.</div>';
  const shown = done.slice(0, S.doneLimit || 150);
  const groups = new Map();
  for (const it of shown) {
    const d = localDay(it.doneAt);
    const k = d === todayStr() ? 'Today' : d === addDays(todayStr(), -1) ? 'Yesterday' : fmtDate(d);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(it);
  }
  let h = filterNote();
  for (const [k, arr] of groups) h += sec(k) + card(arr.map(i => itemRow(i, { showList: true })));
  if (done.length > shown.length) h += `<div style="text-align:center;margin:14px"><button class="btn light" data-act="moreDone">Show more</button></div>`;
  return h;
}

// ---------- main render ----------
function renderChips() {
  const p = people();
  const opts = [['all', 'All', null], ['shared', p.shared.name, 'shared'], ['pav', p.pav.name, 'pav'], ['chloe', p.chloe.name, 'chloe']];
  $('#chips').innerHTML = opts.map(([k, label, o]) => `<button class="chip ${S.filter === k ? 'on' : ''}" data-filter="${k}">${o ? `<i class="dot" style="background:${ownerColor(o)}"></i>` : ''}${esc(label)}</button>`).join('');
}
function render() {
  if (S.dragging) return; // a drag on the Lists screen renders when it ends
  if (!S.code) return renderWelcome();
  if (!S.me) return renderWho();
  $('#app').classList.remove('hidden');
  $('#nav').classList.remove('hidden'); $('#fab').classList.remove('hidden'); $('#top').classList.remove('hidden');
  document.documentElement.style.setProperty('--me', ownerColor(S.me));
  $('#title').innerHTML = `ChloePawist <i class="dot" style="background:${ownerColor(S.me, true)};vertical-align:middle;margin-left:4px" title="${esc(ownerName(S.me))}"></i>`;
  renderChips();
  // The person chips don't change the shopping, so the Shop tab has more room without them.
  $('#chips').classList.toggle('hidden', S.view === 'shop');
  const banners = [];
  if (S.demo) banners.push('Demo mode: saving on this phone only.');
  if (!S.online) banners.push('No signal. Changes save when you are back online.');
  else if (S.showPending && !S.demo) banners.push('Not sent to the other phone yet. It sends by itself when it can.');
  showBanner(banners.join(' '));
  const navView = S.view.startsWith('list') ? 'lists' : S.view;
  document.querySelectorAll('#nav button').forEach(b => b.classList.toggle('on', b.dataset.view === navView));
  // Until the lists have loaded, say so rather than showing empty views.
  if (S.loaded.size < COLLS.length) {
    $('#main').innerHTML = S.connectFailed
      ? `<div class="loading"><p>Can't reach your lists right now.</p><button class="btn light" data-act="retryConnect">Try again</button></div>`
      : '<div class="loading">Loading your lists…</div>';
    return;
  }
  const y = window.scrollY;
  const keepFocus = document.activeElement?.id;
  const keepVal = keepFocus ? document.activeElement.value : null;
  let h;
  if (S.view === 'today') h = viewToday();
  else if (S.view === 'lists') h = viewLists();
  else if (S.view === 'list') h = viewList(S.listId);
  else if (S.view === 'shop') h = viewShop();
  else h = viewDone();
  $('#main').innerHTML = h;
  if (keepFocus && document.getElementById(keepFocus)) {
    const el = document.getElementById(keepFocus); el.value = keepVal; el.focus();
  }
  document.querySelectorAll('#main input[data-qp]').forEach(updatePreview);
  if (S.view === 'shop') { shopSugs(); const t = $('#top'); if (t?.offsetHeight) document.documentElement.style.setProperty('--topH', t.offsetHeight + 'px'); }
  window.scrollTo(0, y);
}
function renderWelcome() {
  $('#nav').classList.add('hidden'); $('#fab').classList.add('hidden'); $('#top').classList.add('hidden');
  $('#main').innerHTML = `<div class="welcome"><img src="icons/icon-192.png" alt=""><h2>ChloePawist</h2>
    <p>Your shared to-do list.</p>
    <div class="who"><button class="btn" data-act="startNew">Start ChloePawist</button></div>
    <p class="note" style="margin-top:22px">Only tap Start once, on the first phone.</p>
    <div class="setCard" style="margin-top:18px;text-align:left"><h4>Joining your partner's list?</h4>
      <p class="note">Open the invite link they sent you, or paste it here.</p>
      <div class="quick"><input id="joinIn" type="text" placeholder="Paste invite link" autocomplete="off"><button data-act="joinPaste">Join</button></div></div></div>`;
}
function renderWho() {
  $('#nav').classList.add('hidden'); $('#fab').classList.add('hidden'); $('#top').classList.add('hidden');
  if (S.loaded.size < COLLS.length) { $('#main').innerHTML = '<div class="welcome"><p>Loading…</p></div>'; return; }
  const p = people();
  $('#main').innerHTML = `<div class="welcome"><img src="icons/icon-192.png" alt=""><h2>Who is using this phone?</h2>
    <div class="who">${['pav', 'chloe'].map(k => `<button data-act="pickMe" data-who="${k}" style="background:${ownerColor(k)}"><i class="dot" style="background:${ownerColor(k, true)}"></i>${esc(p[k].name)}</button>`).join('')}</div>
    <p class="note" style="margin-top:18px">You can change this later in Settings.</p></div>`;
}

// ---------- sheets ----------
// One entry for each box open on top of another. A box opened from another one (parent) adds a Back step,
// and Back reopens the one under it. With any, every way of closing it goes back there.
const sheetStack = [];
let sheetOnClose = null; // runs when a sheet closes by any route (back button, ✕, tapping outside)
function openSheet(html, onMount, parent = null, any = false) {
  sheetOnClose = null;
  $('#sheet').innerHTML = html;
  $('#sheetWrap').classList.remove('hidden');
  if (!sheetStack.length) { history.pushState({ sheet: 1 }, ''); sheetStack.push({}); }
  else if (parent) { history.pushState({ sheet: sheetStack.length + 1 }, ''); sheetStack.push({ parent, any }); }
  onMount && onMount($('#sheet'));
}
function closeSheet(fromPop = false) {
  if ($('#sheetWrap').classList.contains('hidden')) return;
  const f = sheetOnClose; sheetOnClose = null;
  if (f) { try { f(); } catch (e) { console.error(e); } }
  const top = sheetStack[sheetStack.length - 1];
  if (sheetStack.length > 1 && top.parent && (fromPop || top.any)) {
    sheetStack.pop();
    if (!fromPop) { ignorePop = true; history.back(); }
    top.parent(); return;
  }
  $('#sheetWrap').classList.add('hidden');
  $('#sheet').innerHTML = '';
  const n = sheetStack.length; sheetStack.length = 0;
  const steps = fromPop ? n - 1 : n;
  if (steps > 0) { ignorePop = true; history.go(-steps); }
}
// The Back button inside a box opened from another box.
const sheetBack = fallback => { if (sheetStack.length > 1) history.back(); else fallback(); };
let ignorePop = false;

function segHtml(name, opts, val) {
  return `<div class="seg" data-seg="${name}">${opts.map(([v, label, color]) => `<button type="button" data-v="${esc(v)}" class="${v === val ? 'on' : ''}">${color ? `<i class="dot" style="background:${color}"></i>` : ''}${esc(label)}</button>`).join('')}</div>`;
}
function openEditor(it, isNew = false, restored = false, parent = null) {
  if (!isNew) markOpened(it.id);
  const p = people();
  const ls = sortedLists();
  let draft = JSON.parse(JSON.stringify(it));
  draft.checklist = draft.checklist || [];
  const base = JSON.parse(JSON.stringify(draft));
  let viewPid = null; // a photo shown large inside the box
  let clOrder = false; // ▲▼ on the items inside show only after Reorder, so nothing moves by accident
  const kindOf = () => byName(draft.listId)?.kind || 'general';
  const draw = () => {
    const k = kindOf();
    const rep = draft.repeat?.type || 'none';
    const html = `<div class="sheetHead"><h3>${isNew ? 'New item' : 'Edit item'}</h3><div class="headBtns"><button class="btn sm" data-x="save">Save</button><button class="iconBtn" data-x="close">✕</button></div></div>
    ${restored ? '<div class="draftNote"><span>Draft kept</span><button class="linkBtn" data-x="discard">Discard</button></div>' : ''}
    <div class="field"><div class="edq"><div class="qhl" id="edTitle_hl" aria-hidden="true"></div><input type="text" id="edTitle" placeholder="What needs doing?" value="${esc(draft.title)}" autocomplete="off"></div><div class="qchips" id="edTitle_chips"></div></div>
    ${draft.staple || k === 'shopping' ? '' : `<div class="field"><label>Who it's for</label>${segHtml('owner', [['shared', p.shared.name, ownerColor('shared')], ['pav', p.pav.name, ownerColor('pav')], ['chloe', p.chloe.name, ownerColor('chloe')]], draft.owner || 'shared')}</div>`}
    ${k === 'shopping' ? `<div class="field"><label>Store (optional)</label><select id="edStore"><option value="" ${itemStore(draft) ? '' : 'selected'}>Any store</option>${storeNames().map(n => `<option value="${esc(n)}" ${normStore(n) === normStore(itemStore(draft)) ? 'selected' : ''}>${esc(n)}</option>`).join('')}<option value="__new">New store…</option></select></div>${itemStore(draft) && storeNames().length > 1 ? `<div class="field"><label>Also sold at</label><div class="alsoAt">${storeNames().filter(n => normStore(n) !== normStore(itemStore(draft))).map(n => `<label class="alsoChip"><input type="checkbox" data-also="${esc(n)}" ${(draft.alsoAt || []).some(z => normStore(z) === normStore(n)) ? 'checked' : ''}> ${esc(n)}</label>`).join('')}</div></div>` : ''}` : `<div class="field"><label>List</label><select id="edList"><option value="" ${byName(draft.listId) ? '' : 'selected'}>📥 No list</option>${ls.map(l => `<option value="${esc(l.id)}" ${l.id === draft.listId ? 'selected' : ''}>${esc(l.icon || '')} ${esc(l.name)}</option>`).join('')}${byName(draft.listId)?.archived ? `<option value="${esc(draft.listId)}" selected>${esc(byName(draft.listId).icon || '')} ${esc(byName(draft.listId).name)} (archived)</option>` : ''}</select></div>`}
    ${secChips(byName(draft.listId)) ? `<div class="field"><label>In which sections</label><div class="alsoAt">${listSections(byName(draft.listId)).map(s => { const on = inSec(byName(draft.listId), draft, s), bs = bagsOf(byName(draft.listId), s); return bs.length ? `<div class="secWithBag${on ? ' on' : ''}"><label class="alsoChip"><input type="checkbox" data-insec="${esc(s)}" ${on ? 'checked' : ''}> ${esc(s)}</label><label class="bagPickRow"${on ? '' : ' hidden'}>Bag <select class="bagSel" data-bagfor="${esc(s)}" aria-label="Bag in ${esc(s)}"><option value="">Not sorted yet</option>${bs.map(b => `<option value="${esc(b)}" ${bagOf(byName(draft.listId), draft, s) === b ? 'selected' : ''}>${esc(b)}</option>`).join('')}</select></label></div>` : `<label class="alsoChip"><input type="checkbox" data-insec="${esc(s)}" ${on ? 'checked' : ''}> ${esc(s)}</label>`; }).join('')}</div></div>` : listSections(byName(draft.listId)).length ? `<div class="field"><label>Section</label><select id="edSection"><option value="" ${secOf(byName(draft.listId), draft.section) ? '' : 'selected'}>None (shows under Other)</option>${listSections(byName(draft.listId)).map(s => `<option value="${esc(s)}" ${normSec(s) === normSec(draft.section) ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select></div>` : ''}
    ${k === 'checklist' ? `<div class="field"><label><input type="checkbox" id="edOptional" ${draft.optional ? 'checked' : ''}> Optional, so it can be skipped</label></div>` : ''}
    ${k === 'shopping' ? `<div class="field"><label><input type="checkbox" id="edStaple" ${draft.staple ? 'checked' : ''}> Regular item (never ticked off)</label></div>` : ''}
    ${draft.staple || noDateKind(k) ? '' : `<div class="field"><label>${k === 'feast' ? "This year's date" : 'Date'}</label><div class="row2"><input type="date" id="edDate" value="${esc(draft.date || '')}">${k === 'cover' || k === 'birthday' || k === 'feast' ? '' : `<input type="time" id="edTime" value="${esc(draft.time || '')}">`}</div>
      ${draft.date ? '<button class="linkBtn" data-x="noDate">Remove date</button>' : ''}</div>`}
    ${k === 'feast' && draft.date ? `<div class="field"><label>Last day, if it runs several days</label><input type="date" id="edEnd" min="${esc(draft.date)}" value="${esc(draft.endDate || '')}"></div>` : ''}
    ${k === 'feast' ? '<p class="note">Feasts stay on the list every year. After the last day passes it waits for next year\'s date.</p>' : ''}
    ${k === 'birthday' ? `<p class="note">Repeats every year.</p><div class="field"><label>Year of birth (optional, shows the age they turn)</label><input type="number" id="edBirth" inputmode="numeric" value="${esc(draft.birthYear || '')}" placeholder="e.g. 1990"></div>` : ''}
    ${draft.staple || k === 'birthday' || k === 'feast' || noDateKind(k) ? '' : `<div class="field"><label>Repeat</label><select id="edRepeat">${Object.entries(REPEATS).map(([v, l]) => `<option value="${v}" ${v === rep ? 'selected' : ''}>${l}</option>`).join('')}</select>
      <div class="row2" id="edEveryRow" style="margin-top:8px;align-items:center${rep === 'ndays' ? '' : ';display:none'}"><span>Every</span><input type="number" id="edEvery" inputmode="numeric" min="2" max="99" value="${esc(String(draft.repeat?.n || 3))}"><select id="edUnit">${REP_UNITS.map(u => `<option value="${u}" ${(draft.repeat?.unit || 'days') === u ? 'selected' : ''}>${u}</option>`).join('')}</select></div>
      ${rep === 'weekdays' ? `<div class="days">${DOW.map((d, i) => `<button type="button" data-day="${i}" class="${(draft.repeat.days || []).includes(i) ? 'on' : ''}">${d}</button>`).join('')}</div>` : ''}</div>`}
    ${draft.staple || k === 'shopping' ? '' : `<div class="field"><label>Priority</label>${segHtml('priority', [['high', 'High'], ['normal', 'Normal'], ['low', 'Low']], draft.priority || 'normal')}</div>`}
    <div class="field"><div class="clHead"><label>Items inside</label>${draft.checklist.length > 1 ? `<button type="button" class="secBtn" data-x="clOrder">${clOrder ? 'Finish' : 'Reorder'}</button>` : ''}</div><div id="clRows" data-box="${esc(draft.id)}">${draft.checklist.map((c, i) => `<div class="cl">${clOrder ? `<span class="reord"><button type="button" data-clup="${i}" aria-label="Move up" ${i === 0 ? 'disabled' : ''}>▲</button><button type="button" data-cldn="${i}" aria-label="Move down" ${i === draft.checklist.length - 1 ? 'disabled' : ''}>▼</button></span>` : ''}<input type="checkbox" data-cl="${i}" ${c.done ? 'checked' : ''}><input type="text" data-clt="${i}" value="${esc(c.text)}">${clOrder ? '' : `<button type="button" class="optChip ${c.optional ? 'on' : ''}" data-clopt="${i}" aria-pressed="${c.optional ? 'true' : 'false'}">Optional</button>`}<button class="rm" data-clrm="${i}">×</button></div>`).join('')}</div>
      <div class="cl"><textarea id="clNew" rows="1" placeholder="Add an item, or paste several lines"></textarea><button class="linkBtn" data-x="clAdd">Add</button></div></div>
    <div class="field"><label>Notes</label><textarea id="edNotes">${esc(draft.notes || '')}</textarea><button type="button" class="linkBtn" data-x="notesToSteps">Turn note lines into items</button></div>
    <div class="field"><label>Photos</label>${(() => { const vp = viewPid && S.photos.find(p => p.id === viewPid); return vp ? `<img class="pbig" src="${vp.data}" alt=""><div class="row2"><button type="button" class="linkBtn" data-x="photoClose">Back to photos</button><button type="button" class="linkBtn" data-x="photoDel">Delete photo</button></div>` : ''; })()}<div class="pstrip">${photoThumbs(photosOfItem(draft.id), 'data-x')}<button type="button" class="pthumb padd" data-x="photoAdd" aria-label="Add a photo">📷<span>Add</span></button></div></div>
    <div class="btns"><button class="btn" data-x="save">Save</button></div>
    ${isNew ? '' : `<div class="btns">${draft.staple ? '' : `<button class="btn light" data-x="${draft.done ? 'untick' : 'tick'}">${draft.done || (k === 'checklist' && draft.checked) ? 'Untick' : 'Tick off'}</button>`}<button class="btn danger" data-x="delete">Delete</button></div>`}
    ${!isNew && draft.createdBy ? `<p class="note" style="margin-top:12px">Added by ${esc(ownerName(draft.createdBy))}${draft.createdAt ? ' on ' + esc(fmtDDMMYY(draft.createdAt)) : ''}.</p>` : ''}`;
    $('#sheet').innerHTML = html;
    if (touched) readTitle();
    if (isNew && !draft.title) setTimeout(() => $('#edTitle')?.focus(), 50);
  };
  // The title box reads dates, times, repeats, priority and @names as you type, like quick add.
  // It only starts once the title is typed in, so opening an item never changes it.
  const EQ = {}; let touched = !!restored;
  const kept = { date: draft.date, time: draft.time, rep: null };
  const auto = { date: false, time: false, rep: false };
  // Shows a typed repeat in the Repeat box while typing; puts the box back if the words go.
  function showRepeat(r) {
    const rs = document.getElementById('edRepeat'); if (!rs) return;
    rs.value = r ? r.type : 'none';
    const row = document.getElementById('edEveryRow'); if (row) row.style.display = r?.type === 'ndays' ? '' : 'none';
    const ev = document.getElementById('edEvery'); if (ev && r?.type === 'ndays') ev.value = String(r.n || 3);
    const un = document.getElementById('edUnit'); if (un && r?.type === 'ndays') un.value = r.unit || 'days';
  }
  // Only a new item reads date words from its title. Editing an existing item's words never changes its date,
  // repeat, priority, person or section; those change in their own boxes.
  const reads = () => touched && isNew && !draft.staple && kindOf() !== 'shopping';
  function setField(f, val) {
    draft[f] = val;
    const el = document.getElementById(f === 'date' ? 'edDate' : 'edTime'); if (el) el.value = val || '';
  }
  function readTitle() {
    const inp = document.getElementById('edTitle');
    const hl = document.getElementById('edTitle_hl'); const chips = document.getElementById('edTitle_chips');
    const text = inp ? inp.value : '';
    let p = null;
    if (inp && reads() && text.trim()) {
      const k = kindOf(); const yearly = k === 'birthday' || k === 'feast';
      p = parseQuick(text, { ...EQ, sections: listSections(byName(draft.listId)), noDate: EQ.noDate || noDateKind(k), noTime: EQ.noTime || yearly || k === 'cover' || noDateKind(k), noRepeat: EQ.noRepeat || yearly || noDateKind(k) });
    }
    for (const f of ['date', 'time']) {
      if (p && p[f]) { if (!auto[f]) kept[f] = draft[f]; auto[f] = true; setField(f, p[f]); if (f === 'date') draft.dateNeeded = false; }
      else if (auto[f]) { auto[f] = false; setField(f, kept[f]); }
    }
    if (p && p.repeat) { if (!auto.rep) kept.rep = draft.repeat; auto.rep = true; showRepeat(p.repeat); }
    else if (auto.rep) { auto.rep = false; showRepeat(kept.rep); }
    if (hl) { hl.innerHTML = p ? markHtml(text, p.marks) : ''; hl.scrollLeft = inp.scrollLeft; }
    if (chips) {
      const x = k => `<button class="qx" data-eqx="${k}" aria-label="Remove">✕</button>`;
      const c = [];
      if (p?.date) c.push(`<span class="qchip ${dueCls(p.date)}">📅 ${esc(fmtDate(p.date))}${x('date')}</span>`);
      if (p?.time) c.push(`<span class="qchip">🕑 ${esc(fmtTime(p.time))}${x('time')}</span>`);
      if (p?.repeat) c.push(`<span class="qchip">↻ ${esc(p.repeat.type === 'weekdays' ? 'Every ' + daysLabel(p.repeat.days) : repName(p.repeat))}${x('repeat')}</span>`);
      if (p?.repeat && !p.date && !draft.date) c.push(`<span class="qchip faint">📅 From ${esc(fmtDate(firstDue(p.repeat)))}</span>`);
      if (p && p.priority !== 'normal') c.push(`<span class="qchip">⚑ ${p.priority === 'high' ? 'High' : 'Low'}${x('prio')}</span>`);
      if (p?.owner) c.push(`<span class="qchip"><i class="dot" style="background:${ownerColor(p.owner, true)}"></i> For ${esc(ownerName(p.owner))}${x('who')}</span>`);
      if (p?.section) c.push(`<span class="qchip"># ${esc(p.section)}${x('sec')}</span>`);
      chips.innerHTML = c.join('');
    }
    return p;
  }
  const grab = () => {
    const v = id => document.getElementById(id);
    if (v('edTitle')) draft.title = v('edTitle').value;
    if (v('edList')) draft.listId = v('edList').value || null;
    if (v('edStore') && v('edStore').value !== '__new') draft.store = v('edStore').value || null;
    if (v('edStore')) {
      const ticks = [...document.querySelectorAll('#sheet [data-also]')];
      if (ticks.length) draft.alsoAt = ticks.filter(c => c.checked).map(c => c.dataset.also);
      if (draft.alsoAt) draft.alsoAt = draft.alsoAt.filter(z => normStore(z) !== normStore(draft.store));
      if (!draft.store || !draft.alsoAt?.length) draft.alsoAt = null;
    }
    if (v('edSection')) draft.section = v('edSection').value || null;
    if (v('edOptional')) { if (v('edOptional').checked) draft.optional = true; else if (draft.optional) { draft.optional = false; draft.skipped = false; } }
    {
      const ticks = [...document.querySelectorAll('#sheet [data-insec]')];
      if (ticks.length) {
        const on = ticks.filter(c => c.checked).map(c => c.dataset.insec);
        const first = on.find(s => normSec(s) === normSec(draft.section)) || on[0] || null;
        draft.section = first; draft.alsoIn = on.filter(s => s !== first);
      }
    }
    {
      // The bag for each trip, chosen beside it.
      const sels = [...document.querySelectorAll('#sheet [data-bagfor]')];
      if (sels.length) {
        const m = { ...(draft.bags || {}) };
        const ticked = s => { const c = [...document.querySelectorAll('#sheet [data-insec]')].find(x => normSec(x.dataset.insec) === normSec(s)); return !c || c.checked; };
        sels.forEach(el => { const k = bagKey(el.dataset.bagfor); if (el.value && ticked(el.dataset.bagfor)) m[k] = el.value; else delete m[k]; });
        const same = JSON.stringify(Object.entries(m).sort()) === JSON.stringify(Object.entries(draft.bags || {}).sort());
        if (!same) draft.bags = m;
      }
    }
    if (draft.alsoIn && (!draft.section || !secChips(byName(draft.listId)))) draft.alsoIn = null;
    if (draft.alsoIn) { const l0 = byName(draft.listId); draft.alsoIn = draft.alsoIn.filter(s => secOf(l0, s) && normSec(s) !== normSec(draft.section)); if (!draft.alsoIn.length) draft.alsoIn = null; }
    if (v('edDate')) draft.date = v('edDate').value || null;
    if (v('edTime')) draft.time = v('edTime').value || null;
    if (v('edEnd')) draft.endDate = v('edEnd').value || null;
    if (!draft.date || (draft.endDate && draft.endDate <= draft.date)) draft.endDate = null;
    if (v('edNotes')) draft.notes = v('edNotes').value;
    if (v('edBirth')) draft.birthYear = v('edBirth').value ? +v('edBirth').value : null;
    if (v('edStaple')) draft.staple = v('edStaple').checked;
    if (v('edRepeat')) {
      const r = v('edRepeat').value;
      draft.repeat = r === 'none' ? null : { type: r, days: r === 'weekdays' ? (draft.repeat?.days || []) : undefined };
      if (draft.repeat && !draft.repeat.days) delete draft.repeat.days;
      if (r === 'ndays') {
        draft.repeat.n = Math.min(99, Math.max(2, Math.round(+v('edEvery')?.value || +base.repeat?.n || 3)));
        const u = v('edUnit')?.value; if (u === 'weeks' || u === 'months') draft.repeat.unit = u;
      }
    }
    document.querySelectorAll('[data-clt]').forEach(el => { draft.checklist[+el.dataset.clt].text = el.value; });
    document.querySelectorAll('[data-cl]').forEach(el => { draft.checklist[+el.dataset.cl].done = el.checked; });
  };
  openSheet('', () => draw(), parent, true);
  // A new item closed by Back or ✕ keeps what was typed on this phone, and the next + opens it again.
  let saved = false;
  if (isNew) sheetOnClose = () => {
    if (saved || S.items.has(draft.id)) { LS.del('itemDraft'); return; }
    try { grab(); } catch (e) { /* the sheet is already gone */ }
    for (const t of pasteLines(document.getElementById('clNew')?.value)) draft.checklist.push({ id: uid(6), text: t, done: false });
    if ((draft.title || '').trim() || (draft.notes || '').trim() || draft.checklist.length || photosOfItem(draft.id).length) LS.set('itemDraft', JSON.stringify(draft));
    else if (restored) LS.del('itemDraft');
  };
  // An item that already exists keeps changes made here when the box closes by Back, ✕ or tapping outside.
  else sheetOnClose = () => {
    if (saved || !S.items.has(it.id)) return;
    let f = null;
    try { f = commit(true); } catch (e) { return; }
    if (!f || f === true || !Object.keys(f).length) return;
    const prev = Object.fromEntries(Object.keys(f).map(k => [k, base[k] === undefined ? null : base[k]]));
    toast('Saved', () => { patchItem(it.id, prev); render(); });
    render();
  };
  const sheet = $('#sheet');
  sheet.oninput = e => { if (e.target.id === 'edTitle') { touched = true; readTitle(); } };
  sheet.addEventListener('scroll', e => { if (e.target.id === 'edTitle') { const hl = document.getElementById('edTitle_hl'); if (hl) hl.scrollLeft = e.target.scrollLeft; } }, true);
  sheet.onchange = e => {
    if (e.target.id === 'edDate') { EQ.noDate = true; auto.date = false; }
    if (e.target.id === 'edTime') { EQ.noTime = true; auto.time = false; }
    if (e.target.id === 'edRepeat') EQ.noRepeat = true;
    if (e.target.id === 'edSection') EQ.noSec = true;
    if (e.target.dataset?.insec != null) { const w = e.target.closest?.('.secWithBag'); if (w) { w.classList.toggle('on', e.target.checked); const r = w.querySelector('.bagPickRow'); if (r) r.hidden = !e.target.checked; } }
    if (e.target.id === 'edStore' && e.target.value === '__new') { grab(); const n = askStore(); if (n) draft.store = n; draw(); return; }
    if (e.target.id === 'edStore') { grab(); draw(); return; }
    if (['edList', 'edRepeat', 'edStaple', 'edDate'].includes(e.target.id)) {
      grab();
      const k = kindOf();
      if (e.target.id === 'edList') {
        if (isNew && !EQ.noWho && !draft.staple) draft.owner = listOwner(draft.listId);
        if (isNew && !EQ.noPrio) draft.priority = listPrio(draft.listId);
        if ((k === 'birthday' || k === 'feast')) draft.repeat = { type: 'yearly' };
        if (noDateKind(k)) { draft.date = null; draft.repeat = null; }
      }
      if (e.target.id === 'edDate' && draft.date) draft.dateNeeded = false;
      draw();
    }
  };
  sheet.onclick = e => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.eqx) { const k = b.dataset.eqx; EQ['no' + k[0].toUpperCase() + k.slice(1)] = true; readTitle(); $('#edTitle')?.focus(); return; }
    if (b.closest('[data-seg]')) { const sg = b.closest('[data-seg]').dataset.seg; if (sg === 'owner') EQ.noWho = true; if (sg === 'priority') EQ.noPrio = true; grab(); draft[sg] = b.dataset.v; draw(); return; }
    if (b.dataset.day !== undefined) {
      grab(); const d = +b.dataset.day; const days = new Set(draft.repeat?.days || []);
      days.has(d) ? days.delete(d) : days.add(d); draft.repeat = { type: 'weekdays', days: [...days].sort() }; draw(); return;
    }
    if (b.dataset.clopt !== undefined) {
      grab(); const c = draft.checklist[+b.dataset.clopt];
      if (c) { if (c.optional) { delete c.optional; delete c.skipped; } else c.optional = true; }
      draw(); return;
    }
    if (b.dataset.clup !== undefined || b.dataset.cldn !== undefined) {
      grab(); const i = +(b.dataset.clup ?? b.dataset.cldn); const j = b.dataset.clup !== undefined ? i - 1 : i + 1;
      if (j >= 0 && j < draft.checklist.length) [draft.checklist[i], draft.checklist[j]] = [draft.checklist[j], draft.checklist[i]];
      draw(); return;
    }
    if (b.dataset.clrm !== undefined) {
      grab(); const at = +b.dataset.clrm; const [gone] = draft.checklist.splice(at, 1); draw();
      if (gone) toast(`Removed ${gone.text || 'item'}`, () => {
        if (boxShows(`data-box="${draft.id}"`)) { grab(); if (!draft.checklist.some(c => c.id === gone.id)) draft.checklist.splice(Math.min(at, draft.checklist.length), 0, gone); draw(); return; }
        // The box was closed and saved, so put the step back on the saved item.
        const cur = S.items.get(draft.id); if (!cur) return;
        const cl = [...(cur.checklist || [])]; if (cl.some(c => c.id === gone.id)) return;
        cl.splice(Math.min(at, cl.length), 0, gone); patchItem(cur.id, { checklist: cl }); render();
      });
      return;
    }
    const x = b.dataset.x;
    if (x === 'close') closeSheet();
    if (x === 'noDate') { grab(); EQ.noDate = true; auto.date = false; draft.date = null; draft.time = null; draft.endDate = null; draw(); }
    // Each line of the note becomes a step with its own tick box. Bullets, dashes, numbers and a last full stop are dropped.
    if (x === 'notesToSteps') {
      grab();
      const lines = pasteLines(draft.notes).map(t => t.replace(/(?<!\.)\.$/, '').trim()).filter(Boolean);
      if (!lines.length) { toast('Write one thing per line in Notes first'); return; }
      for (const t of lines) draft.checklist.push({ id: uid(6), text: t, done: false });
      draft.notes = '';
      draw(); toast(`${lines.length} item${lines.length > 1 ? 's' : ''} made from the note`);
      return;
    }
    if (x === 'photoAdd') { grab(); pickPhoto({ itemId: draft.id, listId: draft.listId || null }, () => { if ($('#sheet') && document.getElementById('edTitle')) { grab(); draw(); } }); return; }
    if (x === 'photoView') { grab(); viewPid = b.dataset.pid; draw(); return; }
    if (x === 'photoClose') { grab(); viewPid = null; draw(); return; }
    if (x === 'photoDel') { grab(); if (deletePhoto(viewPid)) viewPid = null; draw(); return; }
    if (x === 'clOrder') { grab(); clOrder = !clOrder; draw(); return; }
    if (x === 'clAdd') { grab(); for (const t of pasteLines($('#clNew').value)) draft.checklist.push({ id: uid(6), text: t, done: false }); draw(); setTimeout(() => $('#clNew')?.focus(), 30); }
    if (x === 'save') { if (commit()) { saved = true; if (isNew) LS.del('itemDraft'); closeSheet(); toast(isNew ? 'Added' : 'Saved'); } }
    if (x === 'discard') { saved = true; LS.del('itemDraft'); if (!S.items.has(draft.id)) photosOfItem(draft.id).forEach(p => store.del('meta', p.id)), S.photos = S.photos.filter(p => p.itemId !== draft.id); closeSheet(); setTimeout(newFromFab, 30); }
    if (x === 'delete') { saved = true; removeItem(S.items.get(it.id) || it); closeSheet(); }
    // Keep anything changed in the sheet, then tick.
    if (x === 'tick' || x === 'untick') {
      if (!commit()) return;
      saved = true;
      const cur = S.items.get(it.id) || it;
      x === 'tick' ? tick(cur) : untick(cur);
      closeSheet();
    }
  };
  // Saves the sheet. An existing item only gets the fields changed here, so the other phone's changes to it stay.
  // quiet: closing the box, so an empty title just isn't saved. An existing item returns the fields it changed.
  function commit(quiet = false) {
    grab();
    const pq = readTitle();
    if (pq) {
      draft.title = pq.title;
      if (pq.repeat) { draft.repeat = pq.repeat; if (!draft.date && !['longterm', 'checklist', 'birthday', 'feast'].includes(kindOf())) draft.date = firstDue(pq.repeat); }
      if (pq.priority !== 'normal') draft.priority = pq.priority;
      if (pq.owner) draft.owner = pq.owner;
      if (pq.section) draft.section = pq.section;
    }
    for (const t of pasteLines($('#clNew')?.value)) draft.checklist.push({ id: uid(6), text: t, done: false });
    if (!draft.title.trim()) { if (!quiet) toast('Give it a title first'); return false; }
    draft.title = draft.title.trim();
    const k = kindOf();
    if (k === 'birthday' || k === 'feast') draft.repeat = { type: 'yearly' };
    if (k !== 'feast') draft.endDate = null;
    if (draft.staple) { draft.date = null; draft.repeat = null; draft.owner = 'shared'; }
    draft.section = secOf(byName(draft.listId), draft.section);
    // Shopping items all live in the one shopping list; the store says where.
    if (k === 'shopping') { const main = shopList(); if (main && draft.listId !== main.id) { draft.store = draft.store || itemStore(draft) || null; draft.listId = main.id; } }
    if (draft.date) draft.dateNeeded = false;
    // A changed date or repeat starts a new day of the month.
    if (draft.repeat) {
      draft.repeat = { ...draft.repeat };
      if (base.repeat?.dom && draft.date === base.date && draft.repeat.type === base.repeat.type) draft.repeat.dom = base.repeat.dom;
      else delete draft.repeat.dom;
    }
    if (isNew || !S.items.get(it.id)) { saveItem(draft); return true; }
    // Empty and unset count as the same, so opening and closing an item changes nothing.
    const f = diffFields(base, draft);
    for (const k of Object.keys(f)) if (!f[k] && !base[k] && f[k] !== 0) delete f[k];
    // The same stores ticked in another order is no change.
    if (f.alsoAt && Array.isArray(base.alsoAt) && f.alsoAt.length === base.alsoAt.length && f.alsoAt.every(z => base.alsoAt.includes(z))) delete f.alsoAt;
    if (f.alsoIn && Array.isArray(base.alsoIn) && f.alsoIn.length === base.alsoIn.length && f.alsoIn.every(z => base.alsoIn.includes(z))) delete f.alsoIn;
    if (Object.keys(f).length) patchItem(it.id, f);
    return f;
  }
  sheet.onkeydown = e => {
    if (e.key === 'Enter' && e.target.id === 'clNew') { e.preventDefault(); sheet.querySelector('[data-x="clAdd"]').click(); }
    if (e.key === 'Enter' && e.target.id === 'edTitle') { e.preventDefault(); sheet.querySelector('[data-x="save"]')?.click(); }
  };
  // Pasting several lines adds each one as a step.
  sheet.onpaste = e => { if (e.target.id === 'clNew') setTimeout(() => { if (/\n/.test($('#clNew')?.value || '')) sheet.querySelector('[data-x="clAdd"]')?.click(); }, 0); };
}
function openListEditor(l, preset) {
  const isNew = !l;
  let showType = false;
  const d = l ? { ...l } : { id: uid(), name: '', kind: 'general', icon: '📋', order: Date.now(), archived: false, ...(preset || {}) };
  const draw = () => {
    $('#sheet').innerHTML = `<div class="sheetHead"><h3>${isNew ? 'New list' : 'Edit list'}</h3><button class="iconBtn" data-x="close">✕</button></div>
      <div class="field"><label>Name</label><input type="text" id="lnName" value="${esc(d.name)}" placeholder="List name"></div>
      <div class="field"><label>Icon</label><div class="icons">${LIST_ICONS.map(ic => `<button type="button" data-icon="${ic}" class="${ic === d.icon ? 'on' : ''}">${ic}</button>`).join('')}</div></div>
      ${d.kind === 'shopping' ? '' : `<div class="field"><label>New items are for</label>${segHtml('lnOwner', [['shared', people().shared.name, ownerColor('shared')], ['pav', people().pav.name, ownerColor('pav')], ['chloe', people().chloe.name, ownerColor('chloe')]], d.owner || 'shared')}<p class="note">You can still change it on each item.</p></div><div class="field"><label>New items priority</label>${segHtml('lnPrio', [['high', 'High'], ['normal', 'Normal'], ['low', 'Low']], d.prio === 'high' || d.prio === 'low' ? d.prio : 'normal')}<p class="note">Items already in the list keep their priority.</p></div>`}
      ${d.kind === 'shopping' || d.kind === 'cover' ? '' : `<div class="field"><label>Sections (optional)</label><input type="text" id="lnSecs" value="${esc((d.sections || []).join(', '))}" placeholder="e.g. Family, Friends, Work"><p class="note">Separate them with commas. Items are grouped under these inside the list, and items with no section show under Other.</p></div>`}
      ${isNew || showType ? `<div class="field"><label>What kind of list</label><select id="lnKind">${Object.entries(KINDS).filter(([k]) => k !== 'shopping' || d.kind === 'shopping').map(([k, v]) => `<option value="${k}" ${k === d.kind ? 'selected' : ''}>${v}</option>`).join('')}</select>
      <p class="note">${esc(KIND_HELP[d.kind] || '')}</p></div>`
      : `<div class="field"><p class="note">Kind of list: ${esc(KINDS[d.kind] || KINDS.general)}. <button class="linkBtn" data-x="showType">Change type</button></p></div>`}
      <div class="btns"><button class="btn" data-x="save">Save</button></div>
      ${isNew ? '' : `<p class="note">To change the order of lists, tap Edit on the Lists screen.</p>
      <div class="btns"><button class="btn light" data-x="archive">${d.archived ? 'Unarchive' : 'Archive'}</button><button class="btn danger" data-x="delete">Delete list</button></div>`}`;
  };
  openSheet('', draw);
  const sheet = $('#sheet');
  const grab = () => {
    d.name = $('#lnName').value.trim(); const kd = document.getElementById('lnKind'); if (kd) d.kind = kd.value;
    const se = document.getElementById('lnSecs');
    if (se) { const seen = new Set(); d.sections = se.value.split(/[,\n]+/).map(s => s.trim().replace(/\s+/g, ' ').slice(0, 30)).filter(s => s && !seen.has(normSec(s)) && seen.add(normSec(s))).slice(0, 20); }
  };
  sheet.onchange = e => { if (e.target.id === 'lnKind') { grab(); draw(); } };
  sheet.onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.icon) { grab(); d.icon = b.dataset.icon; draw(); return; }
    if (b.closest('[data-seg="lnOwner"]')) { grab(); d.owner = b.dataset.v === 'shared' ? null : b.dataset.v; draw(); return; }
    if (b.closest('[data-seg="lnPrio"]')) { grab(); d.prio = b.dataset.v === 'normal' ? null : b.dataset.v; draw(); return; }
    const x = b.dataset.x;
    if (x === 'close') closeSheet();
    if (x === 'showType') { grab(); showType = true; draw(); return; }
    if (x === 'save') {
      grab(); if (!d.name) { toast('Give the list a name'); return; } saveList(d); closeSheet();
      if (isNew && d.kind === 'shopping') { S.shopTab = 'list'; S.view = 'shop'; }
      else if (isNew) { S.view = 'list'; S.listId = d.id; }
      render();
    }
    if (x === 'archive') { grab(); d.archived = !d.archived; saveList(d); closeSheet(); S.view = 'lists'; render(); }
    if (x === 'delete') {
      const its = allItems().filter(i => i.listId === d.id);
      if (!confirm(`Delete "${d.name}"${its.length ? ` and its ${its.length} items` : ''}?`)) return;
      its.forEach(i => deleteItem(i.id)); deleteList(d.id); closeSheet(); S.view = 'lists'; render();
      const tr = toTrash('list', d.name, l || d, its);
      toast('List deleted', () => { saveList(l || d); its.forEach(i => saveItem(i)); dropTrash(tr); render(); });
    }
  };
}
function openSearch(q0 = '') {
  openSheet(`<div class="sheetHead"><h3>Search</h3><button class="iconBtn" data-x="close">✕</button></div>
    <div class="field"><input type="search" id="srch" placeholder="Search every list and recipe, including done" value="${esc(q0)}"></div><div id="srchRes"></div>`, s => {
    const inp = $('#srch');
    const run = () => {
      const q = inp.value.trim().toLowerCase();
      if (!q) { $('#srchRes').innerHTML = ''; return; }
      const res = allItems().filter(i => (i.title + ' ' + (i.notes || '') + ' ' + (i.checklist || []).map(c => c.text).join(' ')).toLowerCase().includes(q))
        .sort((a, b) => (a.done - b.done) || sortByDate(a, b)).slice(0, 80);
      const rcs = [...S.recipes.values()].filter(r => ((r.name || '') + ' ' + (r.notes || '') + ' ' + (r.ingredients || []).map(g => g.name).join(' ')).toLowerCase().includes(q)).slice(0, 20);
      $('#srchRes').innerHTML = (res.length || !rcs.length ? card(res.map(i => itemRow(i, { showList: true })), 'Nothing found.') : '')
        + (rcs.length ? sec('Recipes') + `<div class="card">${rcs.map(r => `<button class="listRow recipeRow" data-rid="${esc(r.id)}"><span class="li">🍲</span><span class="ln">${esc(r.name || 'Untitled')}</span><span class="lc">›</span></button>`).join('')}</div>` : '');
    };
    inp.oninput = run;
    if (q0) run();
    setTimeout(() => inp.focus(), 50);
    // An item or recipe opened from here comes back to the search when it closes.
    const back = () => openSearch(inp.value);
    s.onclick = e => {
      const b = e.target.closest('[data-x="close"]'); if (b) return closeSheet();
      const rb = e.target.closest('[data-rid]');
      if (rb) { const r = S.recipes.get(rb.dataset.rid); if (r) openRecipe(r, false, back); return; }
      const row = e.target.closest('.item'); const it = row && S.items.get(row.dataset.id);
      const act = e.target.closest('[data-act]')?.dataset.act;
      if (it && !it.trip && (!act || act === 'open' || act === 'steps')) { openEditor(it, false, false, back); return; }
      handleItemClick(e, true);
    };
  });
}
function openSettings() {
  const draw = () => {
    const p = people();
    const link = inviteLink();
    $('#sheet').innerHTML = `<div class="sheetHead"><h3>Settings</h3><button class="iconBtn" data-x="close">✕</button></div>
    <div class="setCard"><h4>This phone is</h4>${segHtml('me', [['pav', p.pav.name, ownerColor('pav')], ['chloe', p.chloe.name, ownerColor('chloe')]], S.me)}</div>
    ${['pav', 'chloe', 'shared'].map(k => `<div class="setCard"><h4>${k === 'shared' ? 'Shared items' : 'Person'}</h4>
      <div class="field"><input type="text" data-pname="${k}" value="${esc(p[k].name)}"></div>
      <div class="swatches">${Object.entries(PALETTE).map(([c, v]) => `<button class="sw ${p[k].color === c ? 'on' : ''}" title="${v[0]}" data-pc="${k}" data-c="${c}" style="background:${v[1]}"></button>`).join('')}</div></div>`).join('')}
    <div class="setCard"><h4>New items go to</h4>
      <div class="field"><select id="setDefList"><option value="">No list (shows in Planner by its date)</option>${sortedLists().filter(l => l.kind !== 'shopping').map(l => `<option value="${esc(l.id)}" ${l.id === defaultListId() ? 'selected' : ''}>${esc(l.icon || '')} ${esc(l.name)}</option>`).join('')}</select></div>
      <p class="note">Used when you add from Planner or the + button without picking a list. Typing "cover" still sends it to your cover list.</p></div>
    <div class="setCard"><h4>Invite your partner</h4>
      ${S.demo ? '<p class="note">Invites work once the app is connected to its online database. Right now it is in demo mode.</p>' : `<p class="note">Send this link to your partner only. Anyone with it can see and change your lists.</p>
      <div class="btns"><button class="btn" data-x="share">Share invite link</button></div><p class="note" style="word-break:break-all;margin-top:8px">${esc(link)}</p>`}</div>
    <div class="setCard"><h4>Backup and import</h4>
      <div class="btns"><button class="btn light" data-x="excel">Download Excel backup</button></div>
      <div class="btns"><button class="btn light" data-x="import">Import from Todoist</button></div>
      <div class="btns"><button class="btn light" data-x="trash">Recently deleted (${S.trash.length})</button></div>
      <p class="note" style="margin-top:8px">In Todoist on a computer, open a project, click the three dots, choose Export as a template, then Export as a file. Import that CSV file here.</p></div>
    <p class="note" style="text-align:center">ChloePawist ${APP_VERSION}${S.demo ? ' · demo mode' : ''}</p>`;
  };
  openSheet('', draw);
  const sheet = $('#sheet');
  sheet.onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.closest('[data-seg="me"]')) { S.me = b.dataset.v; LS.set('me', S.me); draw(); render(); return; }
    if (b.dataset.pc) {
      const st = JSON.parse(JSON.stringify(S.settings || { people: {} }));
      st.people = st.people || {}; st.people[b.dataset.pc] = { ...people()[b.dataset.pc], ...(st.people[b.dataset.pc] || {}), color: b.dataset.c };
      saveSettings(st); draw(); render(); return;
    }
    const x = b.dataset.x;
    if (x === 'close') closeSheet();
    if (x === 'share') shareInvite();
    if (x === 'excel') exportExcel();
    if (x === 'import') openImport();
    if (x === 'trash') openTrash();
  };
  sheet.onchange = e => {
    if (e.target.id === 'setDefList') {
      const st = JSON.parse(JSON.stringify(S.settings || { people: {} }));
      st.defaultList = e.target.value || null;
      saveSettings(st); render(); toast(e.target.value ? 'New items go to ' + byName(e.target.value).name : 'New items go in no list'); return;
    }
    if (e.target.dataset.pname) {
      const k = e.target.dataset.pname;
      const st = JSON.parse(JSON.stringify(S.settings || { people: {} }));
      st.people = st.people || {}; st.people[k] = { ...people()[k], ...(st.people[k] || {}), name: e.target.value.trim() || people()[k].name };
      saveSettings(st); render();
    }
  };
}
function openTrash() {
  const label = tr => tr.what === 'list' ? `List: ${tr.title} (${(tr.items || []).length} items)` : tr.what === 'recipe' ? `Recipe: ${tr.title}` : tr.title;
  const draw = () => {
    $('#sheet').innerHTML = `<div class="sheetHead"><h3>Recently deleted</h3><button class="iconBtn" data-x="close">✕</button></div>
      <p class="note">Things deleted on either phone in the last 30 days. Restore puts them back where they were.</p>
      ${S.trash.length ? `<div class="card">${S.trash.map(tr => `<div class="trashRow"><div class="body"><div class="ttl">${esc(label(tr))}</div><div class="meta"><span>Deleted ${esc(fmtDate(localDay(tr.deletedAt), false))}${tr.deletedBy ? ' by ' + esc(ownerName(tr.deletedBy)) : ''}</span></div></div><button class="rowBtn" data-x="restore" data-id="${esc(tr.id)}">Restore</button></div>`).join('')}</div>` : '<div class="empty">Nothing deleted in the last 30 days.</div>'}
      <div class="btns"><button class="btn light" data-x="back">Back to settings</button></div>`;
  };
  openSheet('', draw, openSettings);
  $('#sheet').onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    const x = b.dataset.x;
    if (x === 'close') closeSheet();
    if (x === 'back') sheetBack(openSettings);
    if (x === 'restore') { const tr = S.trash.find(z => z.id === b.dataset.id); if (tr) { restoreTrash(tr); toast('Restored'); draw(); render(); } }
  };
}
function inviteLink() { return `${location.origin}${location.pathname}#join=${S.code}`; }
async function shareInvite() {
  const link = inviteLink();
  try {
    if (navigator.share) { await navigator.share({ title: 'ChloePawist', text: 'Join our ChloePawist to-do list', url: link }); return; }
  } catch (e) { if (e.name === 'AbortError') return; }
  try { await navigator.clipboard.writeText(link); toast('Invite link copied'); } catch { toast('Copy the link shown below'); }
}

// ---------- Excel backup ----------
function loadScript(src) {
  return new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = rej; document.head.appendChild(s); });
}
async function exportExcel() {
  try {
    if (!window.XLSX) await loadScript('https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js');
  } catch { toast('Could not load the spreadsheet maker. Check your signal.'); return; }
  const X = window.XLSX;
  const wb = X.utils.book_new();
  const rowOf = i => ({
    Item: i.title, 'Belongs to': ownerName(i.owner || 'shared'), Date: fmtDDMMYY(i.date) + (i.endDate ? ' to ' + fmtDDMMYY(i.endDate) : ''), Time: i.time ? fmtTime(i.time) : '',
    Repeat: i.repeat?.type && i.repeat.type !== 'none' ? repName(i.repeat) : '', Priority: i.priority === 'normal' ? '' : (i.priority || ''),
    Status: i.staple ? 'Regular item' : i.done ? 'Done' : i.dateNeeded ? 'Date needed' : 'To do',
    'Done on': fmtDDMMYY(i.doneAt), 'Done by': i.done && i.doneBy && i.doneBy !== 'auto' ? ownerName(i.doneBy) : '',
    Checklist: (i.checklist || []).map(c => (c.done ? '[x] ' : '[ ] ') + c.text).join('; '), Notes: i.notes || '',
  });
  const used = new Set();
  for (const l of sortedLists(true)) {
    const its = allItems().filter(i => i.listId === l.id).sort((a, b) => (a.done - b.done) || sortByDate(a, b));
    let name = l.name.replace(/[\\/?*[\]:]/g, ' ').slice(0, 31) || 'List';
    while (used.has(name)) name = name.slice(0, 28) + ' ' + used.size;
    used.add(name);
    const ws = X.utils.json_to_sheet(its.length ? its.map(rowOf) : [{ Item: '(empty)' }]);
    ws['!cols'] = [{ wch: 34 }, { wch: 12 }, { wch: 10 }, { wch: 8 }, { wch: 16 }, { wch: 9 }, { wch: 12 }, { wch: 10 }, { wch: 10 }, { wch: 30 }, { wch: 40 }];
    X.utils.book_append_sheet(wb, ws, name);
  }
  const loose = allItems().filter(i => !byName(i.listId)).sort((a, b) => (a.done - b.done) || sortByDate(a, b));
  if (loose.length) X.utils.book_append_sheet(wb, X.utils.json_to_sheet(loose.map(rowOf)), used.has('No list') ? 'No list 2' : 'No list');
  if (S.recipes.size) {
    const ws = X.utils.json_to_sheet(sortedRecipes().map(r => ({
      Recipe: r.name, Ingredients: (r.ingredients || []).map(ingLine).join('; '), Websites: (r.links || []).join(' '),
      'Last cooked': fmtDDMMYY(r.lastCooked), Notes: r.notes || '',
    })));
    ws['!cols'] = [{ wch: 28 }, { wch: 60 }, { wch: 40 }, { wch: 12 }, { wch: 40 }];
    X.utils.book_append_sheet(wb, ws, used.has('Recipes') ? 'Recipes 2' : 'Recipes');
  }
  const d = new Date();
  X.writeFile(wb, `ChloePawist backup ${pad2(d.getDate())}-${pad2(d.getMonth() + 1)}-${String(d.getFullYear()).slice(2)}.xlsx`);
  toast('Backup saved to your downloads');
}

// ---------- Todoist import ----------
function parseCsv(text) {
  const rows = []; let row = []; let f = ''; let q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(f); f = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(f); rows.push(row); row = []; f = ''; }
    else f += c;
  }
  if (f || row.length) { row.push(f); rows.push(row); }
  return rows.filter(r => r.some(x => x.trim()));
}
function parseTodoistDate(str) {
  const out = { date: null, time: null, repeat: null };
  if (!str) return out;
  const s = str.toLowerCase().replace(/!/g, '');
  if (/\bevery\b|\beach\b|\bdaily\b|\bweekly\b|\bmonthly\b|\bquarterly\b|\byearly\b|\bannually\b/.test(s)) {
    let nd;
    if ((nd = s.match(/\bevery\s+(\d{1,2})\s+(days?|weeks?|months?|years?)\b/)) && repEvery(+nd[1], unitWord(nd[2]))) out.repeat = repEvery(+nd[1], unitWord(nd[2]));
    else if (/year|annual/.test(s)) out.repeat = { type: 'yearly' };
    else if (/\b(3|three) months?\b|quarter/.test(s)) out.repeat = { type: 'quarterly' };
    else if (/2 weeks|fortnight|other week/.test(s)) out.repeat = { type: 'fortnightly' };
    else if (/month/.test(s)) out.repeat = { type: 'monthly' };
    else if (/week/.test(s)) out.repeat = { type: 'weekly' };
    else if (/day\b|daily/.test(s) && !/(mon|tues|wednes|thurs|fri|satur|sun)day/.test(s)) out.repeat = { type: 'daily' };
    else {
      const days = DAY_WORDS.map(([re, n]) => (s.split(/[\s,]+/).some(w => re.test(w)) ? n : -1)).filter(n => n >= 0);
      if (days.length) out.repeat = { type: 'weekdays', days };
    }
  }
  let m;
  const yNow = new Date().getFullYear();
  if ((m = s.match(/(\d{4})-(\d{2})-(\d{2})(?:[t ](\d{2}):(\d{2}))?/))) {
    out.date = `${m[1]}-${m[2]}-${m[3]}`; if (m[4]) out.time = `${m[4]}:${m[5]}`;
  } else if ((m = [...s.matchAll(/\b([a-z]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?\b(?:,?\s+(\d{4}))?/g)].find(x => monthIdx(x[1]) >= 0))) {
    out.date = futureDate(m[3] ? +m[3] : yNow, monthIdx(m[1]), +m[2], !!m[3]);
  } else if ((m = [...s.matchAll(/\b(\d{1,2})(?:st|nd|rd|th)?\s+([a-z]{3,9})\b\.?(?:,?\s+(\d{4}))?/g)].find(x => monthIdx(x[2]) >= 0))) {
    out.date = futureDate(m[3] ? +m[3] : yNow, monthIdx(m[2]), +m[1], !!m[3]);
  } else if ((m = s.match(/\b(\d{1,2})\/(\d{1,2})\/(\d{2,4})\b/))) {
    let y = +m[3]; if (y < 100) y += 2000; out.date = futureDate(y, +m[2] - 1, +m[1], true);
  } else if (/\btoday\b/.test(s)) out.date = todayStr();
  else if (/\btomorrow\b/.test(s)) out.date = addDays(todayStr(), 1);
  if ((m = s.match(/\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/))) { let h = +m[1] % 12; if (m[3] === 'pm') h += 12; out.time = `${pad2(h)}:${m[2] || '00'}`; }
  if (out.repeat && !out.date && out.repeat.type === 'weekdays') {
    const cur = parseYmd(todayStr()).getDay();
    const n = Math.min(...out.repeat.days.map(d => (d - cur + 7) % 7));
    out.date = addDays(todayStr(), n);
  }
  return out;
}
function todoistRows(text) {
  const rows = parseCsv(text.replace(/^\uFEFF/, ''));
  if (!rows.length) return [];
  const head = rows[0].map(h => h.trim().toUpperCase());
  const col = n => head.indexOf(n);
  const ci = { type: col('TYPE'), content: col('CONTENT'), desc: col('DESCRIPTION'), prio: col('PRIORITY'), indent: col('INDENT'), date: col('DATE'),
    list: col('LIST'), who: col('RESPONSIBLE'), time: col('TIME') };
  if (ci.content < 0) return [];
  const out = [];
  for (const r of rows.slice(1)) {
    const type = ci.type >= 0 ? (r[ci.type] || '').trim().toLowerCase() : 'task';
    if (type && type !== 'task') continue;
    const title = (r[ci.content] || '').trim();
    if (!title) continue;
    const d = parseTodoistDate(ci.date >= 0 ? r[ci.date] : '');
    const pr = ci.prio >= 0 ? +r[ci.prio] : 1;
    const row = { title, notes: ci.desc >= 0 ? (r[ci.desc] || '').trim() : '', indent: ci.indent >= 0 ? +r[ci.indent] || 1 : 1,
      priority: pr >= 3 ? 'high' : 'normal', rawDate: ci.date >= 0 ? (r[ci.date] || '').trim() : '', ...d,
      list: ci.list >= 0 ? (r[ci.list] || '').trim() : '', owner: ci.who >= 0 ? whoFromText(r[ci.who]) : null };
    if (ci.time >= 0 && /^\d{1,2}:\d{2}$/.test((r[ci.time] || '').trim())) row.time = (r[ci.time] || '').trim().padStart(5, '0');
    out.push(row);
  }
  return out;
}
// "Chloe (2)" or "Pav" in Todoist's Responsible column, or Shared.
function whoFromText(s) {
  const w = String(s || '').replace(/\(.*?\)/g, '').trim().toLowerCase();
  if (!w) return null;
  const p = people();
  for (const k of ['pav', 'chloe', 'shared']) if (w === k || w === p[k].name.toLowerCase()) return k;
  return null;
}
// Words that say what a task is, for spotting one that is already in the app.
const DUP_SKIP = new Set(['with', 'from', 'this', 'that', 'have', 'into', 'about', 'time', 'appt', 'appointment', 'party', 'birthday', 'bday', 'meet', 'catch', 'catchup']);
const normTitle = s => String(s || '').toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
const keyWords = s => new Set(normTitle(s).split(' ').filter(w => w.length >= 4 && !DUP_SKIP.has(w) && !/^\d+$/.test(w)));
// An item already in ChloePawist that looks like the same task: same title, or same day and a shared key word.
function findExisting(p) {
  const nt = normTitle(p.title); const kw = keyWords(p.title);
  let best = null;
  for (const it of allItems()) {
    if (it.logOf) continue;
    if (normTitle(it.title) === nt && (!p.date || !it.date || it.date === p.date || isRepeating(it))) return it;
    if (p.date && it.date === p.date && [...keyWords(it.title)].some(w => kw.has(w))) best = best || it;
  }
  return best;
}
// The list a name in the file goes to: same name, else one whose first word matches.
function guessList(name) {
  const n = normTitle(name); if (!n) return '';
  const ls = sortedLists();
  const exact = ls.find(l => normTitle(l.name) === n);
  if (exact) return exact.id;
  const first = n.split(' ')[0];
  const loose = first.length >= 4 && ls.find(l => normTitle(l.name).split(' ').includes(first));
  return loose ? loose.id : '__new';
}
function readText(f) {
  return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result || '')); r.onerror = rej; r.readAsText(f); });
}
function openImport() {
  let parsed = null; let fileName = '';
  let groups = [];   // [{ name, target }] when the file names a list for each task
  let addAnyway = new Set(); // rows that look like they're already in the app but are to be added anyway
  const ownerLine = () => {
    const c = {}; for (const p of parsed) if (p.indent <= 1) { const o = p.owner || 'shared'; c[o] = (c[o] || 0) + 1; }
    return Object.entries(c).map(([o, n]) => `${esc(ownerName(o))}: ${n}`).join(', ');
  };
  const listOpts = sel => `<option value="__new" ${sel === '__new' ? 'selected' : ''}>A new list</option><option value="__none" ${sel === '__none' ? 'selected' : ''}>No list</option>${sortedLists().map(l => `<option value="${esc(l.id)}" ${sel === l.id ? 'selected' : ''}>${esc(l.icon || '')} ${esc(l.name)}</option>`).join('')}`;
  const draw = () => {
    const ls = sortedLists();
    const dups = parsed ? parsed.map((p, i) => ({ p, i, ex: p.indent <= 1 ? findExisting(p) : null })).filter(d => d.ex) : [];
    const toAdd = parsed ? parsed.filter((p, i) => p.indent <= 1 && !(dups.some(d => d.i === i) && !addAnyway.has(i))).length : 0;
    $('#sheet').innerHTML = `<div class="sheetHead"><h3>Import from Todoist</h3><button class="iconBtn" data-x="close">✕</button></div>
      <p class="note">Choose a Todoist CSV export file. Each Todoist project is its own file.</p>
      <div class="field"><input type="file" id="impFile" accept=".csv,text/csv"></div>
      ${parsed ? `<div class="setCard"><b>${parsed.filter(p => p.indent <= 1).length} items found</b> in ${esc(fileName)}.
        <p class="note">${parsed.filter(p => p.date).length} with dates, ${parsed.filter(p => p.repeat).length} repeating. Sub-tasks become items inside.${parsed.some(p => p.owner) ? ` For: ${ownerLine()}.` : ''}</p></div>
        ${groups.length ? `<div class="setCard"><h4>Where they go</h4>${groups.map((g, gi) => `<div class="field"><label>${esc(g.name || 'No list given')} (${parsed.filter(p => p.indent <= 1 && p.list === g.name).length})</label><select data-grp="${gi}">${listOpts(g.target)}</select>${g.target === '__new' ? `<p class="note">Makes a new list called "${esc(g.name || fileName)}".</p>` : ''}</div>`).join('')}</div>`
          : `<div class="field"><label>Put them in</label><select id="impList"><option value="__new">A new list called "${esc(fileName)}"</option>${ls.map(l => `<option value="${esc(l.id)}">${esc(l.icon || '')} ${esc(l.name)}</option>`).join('')}</select></div>`}
        ${dups.length ? `<div class="setCard"><h4>Looks already in ChloePawist (${dups.length})</h4><p class="note">These are left out. Tick any you want added anyway.</p>
          ${dups.map(d => `<label class="dupRow"><input type="checkbox" data-dup="${d.i}" ${addAnyway.has(d.i) ? 'checked' : ''}><span><b>${esc(d.p.title)}</b>${d.p.date ? ` · ${esc(fmtDate(d.p.date))}` : ''}<br><small>Already there: ${esc(d.ex.title)}${d.ex.date ? ` · ${esc(fmtDate(d.ex.date))}` : ''}</small></span></label>`).join('')}</div>` : ''}
        <div class="btns"><button class="btn" data-x="go" ${toAdd ? '' : 'disabled'}>Import ${toAdd} items</button></div>` : ''}`;
    const sel = $('#impList');
    if (sel && !groups.length) {
      const match = ls.find(l => l.name.toLowerCase().includes(fileName.toLowerCase().split(' ')[0]) || fileName.toLowerCase().includes(l.name.toLowerCase().split(' ')[0]));
      if (match) sel.value = match.id;
    }
  };
  openSheet('', draw, openSettings);
  const sheet = $('#sheet');
  sheet.onchange = async e => {
    if (e.target.dataset.grp != null) { groups[+e.target.dataset.grp].target = e.target.value; draw(); return; }
    if (e.target.dataset.dup != null) { const i = +e.target.dataset.dup; e.target.checked ? addAnyway.add(i) : addAnyway.delete(i); draw(); return; }
    if (e.target.id !== 'impFile' || !e.target.files[0]) return;
    const f = e.target.files[0];
    fileName = f.name.replace(/\.csv$/i, '').replace(/[_]/g, ' ').trim() || 'Imported';
    parsed = todoistRows(await readText(f));
    addAnyway = new Set();
    if (!parsed.length) { toast('No tasks found in that file'); parsed = null; }
    groups = parsed && parsed.some(p => p.list) ? [...new Set(parsed.filter(p => p.indent <= 1).map(p => p.list))].map(name => ({ name, target: name ? guessList(name) : '__none' })) : [];
    draw();
  };
  sheet.onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.x === 'close') closeSheet();
    if (b.dataset.x === 'go' && parsed) {
      const made = {};
      const listFor = p => {
        if (!groups.length) {
          const v = $('#impList').value;
          if (v !== '__new') return v;
          return made[fileName] || (made[fileName] = (() => { const l = { id: uid(), name: fileName, kind: 'general', icon: '📋', order: Date.now(), archived: false }; saveList(l); return l.id; })());
        }
        const g = groups.find(x => x.name === p.list);
        if (!g || g.target === '__none') return null;
        if (g.target !== '__new') return g.target;
        const nm = g.name || fileName;
        return made[nm] || (made[nm] = (() => { const l = { id: uid(), name: nm, kind: 'general', icon: '📋', order: Date.now() + Object.keys(made).length, archived: false }; saveList(l); return l.id; })());
      };
      // Decide what is already there before adding anything, so tasks in the same file don't count as each other's copies.
      const skip = new Set(parsed.map((p, i) => (p.indent <= 1 && !addAnyway.has(i) && findExisting(p) ? i : -1)));
      let last = null; let n = 0; let skipKids = false; const touched = new Set();
      parsed.forEach((p, i) => {
        if (p.indent > 1) { if (last && !skipKids) last.checklist.push({ id: uid(6), text: p.title, done: false }); return; }
        if (last) saveItem(last);
        last = null; skipKids = false;
        if (skip.has(i)) { skipKids = true; return; }
        const listId = listFor(p); touched.add(listId);
        const kind = byName(listId)?.kind;
        let repeat = p.repeat;
        if (kind === 'birthday' || kind === 'feast') repeat = { type: 'yearly' };
        let date = p.date;
        if (kind === 'longterm') { date = null; repeat = null; }
        const notes = [p.notes, !p.date && p.rawDate ? `Todoist date: ${p.rawDate}` : ''].filter(Boolean).join('\n');
        last = newItem({ listId, title: p.title, notes, priority: p.priority, date, time: kind === 'cover' ? null : p.time, repeat, owner: p.owner || 'shared', order: Date.now() + n++ });
      });
      if (last) saveItem(last);
      closeSheet(); S.housekept = ''; housekeep();
      if (touched.size === 1) { const id = [...touched][0]; S.view = 'list'; S.listId = id === null ? '__none' : id; } else S.view = 'today';
      render();
      toast(`Imported ${n} items`);
    }
  };
}

// ---------- events ----------
// ---------- quick-add preview ----------
const QA = {}; // per input: { noDate, noRepeat, noTime, noPrio, list }
// The list new items go to when none is picked: the one chosen in Settings, else no list (null).
function defaultListId() {
  const d = S.settings?.defaultList;
  const l = d && byName(d);
  return l && !l.archived && l.kind !== 'shopping' ? l.id : null;
}
const listLabel = id => { const l = byName(id); return l ? `${l.icon || ''} ${l.name}`.trim() : 'No list'; };
// Where a quick add goes: the open list; else the list picked on its chip; else a cover list if the text says cover; else the default (may be no list).
function quickTarget(inputId, text) {
  if (S.view === 'list' && S.listId === '__none') return null;
  if (S.view === 'list' && byName(S.listId)) return S.listId;
  const q = QA[inputId];
  if (q && 'list' in q) return q.list && byName(q.list) ? q.list : null;
  if (isCoverText(text)) { const c = sortedLists().find(l => l.kind === 'cover'); if (c) return c.id; }
  return defaultListId();
}
// "Sat cover" is a cover shift; "cover letter" or "book cover" is not.
function isCoverText(text) {
  return /\bcovers?\b/i.test(text) && !/\bcover\s+(letters?|up|page|photo|art|song|version|charge|sheet|note)\b/i.test(text)
    && !/\b(book|bed|seat|pillow|car|phone|cushion|duvet|ground|insurance|table|bbq)\s+covers?\b/i.test(text);
}
// The typed text with the words that were read shaded by kind.
function markHtml(text, marks0) {
  let h = ''; let pos = 0;
  const marks = [];
  for (const m of [...marks0].sort((a, b) => a.s - b.s)) {
    const last = marks[marks.length - 1];
    if (last && last.kind === m.kind && !text.slice(last.e, m.s).trim()) last.e = m.e; else marks.push({ ...m });
  }
  for (const m of marks) { h += esc(text.slice(pos, m.s)) + `<mark class="mk-${m.kind}">${esc(text.slice(m.s, m.e))}</mark>`; pos = m.e; }
  return h + esc(text.slice(pos)) + ' ';
}
function updatePreview(inp) {
  const id = inp.id; const text = inp.value;
  const hl = document.getElementById(id + '_hl'); const chips = document.getElementById(id + '_chips');
  if (!hl || !chips) return;
  const wb = document.querySelector(`[data-act="qwho"][data-for="${id}"]`);
  if (wb && !S.qOwner[id]) { const o = qOwnerOf(id, text); wb.innerHTML = qwhoHtml(o); wb.setAttribute('aria-label', `Who it is for: ${ownerName(o)}. Tap to change`); }
  if (!text.trim()) { delete QA[id]; hl.innerHTML = ''; chips.innerHTML = ''; return; }
  const q = QA[id] || (QA[id] = {});
  const listId = quickTarget(id, text); const l = byName(listId);
  const p = parseQuick(text, { ...q, ...(noDateKind(l?.kind) ? { noDate: true, noTime: true, noRepeat: true } : {}), sections: listSections(l) });
  hl.innerHTML = markHtml(text, p.marks);
  hl.scrollLeft = inp.scrollLeft;
  const c = [];
  const x = k => `<button class="qx" data-qx="${k}" data-for="${esc(id)}" aria-label="Remove">✕</button>`;
  if (S.view === 'list') c.push(`<span class="qchip">${esc(listLabel(listId))}</span>`);
  else c.push(`<label class="qchip qsel">${esc(l?.icon || '📥')} <select data-qlist="${esc(id)}"><option value="" ${listId ? '' : 'selected'}>No list</option>${sortedLists().filter(z => z.kind !== 'shopping').map(z => `<option value="${esc(z.id)}" ${z.id === listId ? 'selected' : ''}>${esc(z.name)}</option>`).join('')}</select></label>`);
  const noDates = noDateKind(l?.kind);
  if (p.date) c.push(`<span class="qchip ${noDates ? 'off' : dueCls(p.date)}">📅 ${esc(fmtDate(p.date))}${noDates ? ' (no dates here)' : ''}${x('date')}</span>`);
  else if ((S.view === 'today' || (p.repeat && !['birthday', 'feast'].includes(l?.kind))) && !noDates) c.push(`<span class="qchip faint">📅 ${p.repeat && S.view !== 'today' ? 'From ' + esc(fmtDate(firstDue(p.repeat))) : planDay() === todayStr() ? 'Today' : esc(fmtDate(planDay()))}</span>`);
  if (p.repeat && !noDates) c.push(`<span class="qchip">↻ ${esc(p.repeat.type === 'weekdays' ? 'Every ' + daysLabel(p.repeat.days) : repName(p.repeat))}${x('repeat')}</span>`);
  if (p.time && l?.kind !== 'cover') c.push(`<span class="qchip">🕑 ${esc(fmtTime(p.time))}${x('time')}</span>`);
  if (p.priority !== 'normal') c.push(`<span class="qchip">⚑ ${p.priority === 'high' ? 'High' : 'Low'}${x('prio')}</span>`);
  if (p.owner) c.push(`<span class="qchip"><i class="dot" style="background:${ownerColor(p.owner, true)}"></i> For ${esc(ownerName(p.owner))}${x('who')}</span>`);
  if (p.section) c.push(`<span class="qchip"># ${esc(p.section)}${x('sec')}</span>`);
  chips.innerHTML = c.join('');
}
function quickAdd(inputId) {
  const inp = document.getElementById(inputId);
  const text = inp?.value.trim();
  if (!text) return;
  const sl = shopList();
  if (inputId === 'stapleIn' || inputId === 'shopIn') {
    if (!sl) return;
    // "milk, eggs, bread" adds three.
    const parts = text.split(/[\n,;]+/).map(s => s.trim()).filter(Boolean);
    const staple = inputId === 'stapleIn';
    const at = addStore();
    const have = new Set((staple ? regularItems() : activeItems().filter(i => isShopItem(i) && !i.staple)).map(i => normSec(i.title)));
    const added = []; const skipped = [];
    parts.forEach((t, k) => { const reg = !staple && !at && regularFor({ title: t }); const sf = at ? { store: at } : reg ? storeFields(reg) : {};
      const title = reg ? reg.title : t;
      if (have.has(normSec(title))) { skipped.push(title); return; }
      have.add(normSec(title));
      const it = newItem({ listId: sl.id, title, staple, order: Date.now() + k, ...sf }); saveItem(it); added.push(it); });
    inp.value = '';
    const where = added.length === 1 ? itemStores(added[0]).join(', ') : at;
    let msg = '';
    if (added.length) msg = (staple ? (added.length > 1 ? `${added.length} regular items added` : `${added[0].title} saved as a regular item`) : `Added ${added.length > 1 ? added.length + ' to the shop' : added[0].title}`) + (where ? ' at ' + where : '');
    if (skipped.length) msg += (msg ? '. ' : '') + (skipped.length > 1 ? `${skipped.length} were already ${staple ? 'regular items' : 'on the list'}` : `${skipped[0]} is already ${staple ? 'a regular item' : 'on the list'}`);
    toast(msg, added.length ? () => { added.forEach(i => deleteItem(i.id)); render(); } : null);
    render(); document.getElementById(inputId)?.focus(); shopSugs(); return;
  }
  if (inputId === 'recipeIn') { inp.value = ''; openRecipe(newRecipe(text), true); return; }
  const listId = quickTarget(inputId, text) || null;
  const l = byName(listId);
  const p = parseQuick(text, { ...(QA[inputId] || {}), ...(noDateKind(l?.kind) ? { noDate: true, noTime: true, noRepeat: true } : {}), sections: listSections(l) });
  if (S.view === 'today' && !p.date && !noDateKind(l?.kind)) p.date = planDay();
  if (noDateKind(l?.kind)) { p.date = null; p.repeat = null; p.time = null; }
  if (p.repeat && !p.date && l?.kind !== 'birthday' && l?.kind !== 'feast') p.date = firstDue(p.repeat);
  const pick = S.view === 'list' && S.listId === listId ? pickedSec(l) : null;
  if (pick && !p.section) p.section = pick;
  // In a checklist with sections, typing a thing that's already in another section adds this section to it.
  if (secChips(l) && p.section) {
    const got = activeItems().find(i => i.listId === listId && normSec(i.title) === normSec(p.title));
    if (got) {
      inp.value = ''; delete QA[inputId]; delete S.qOwner[inputId];
      if (addToSec(got, p.section)) toast(`${got.title} is now in ${p.section} too`, () => patchItem(got.id, { section: got.section || null, alsoIn: got.alsoIn || null }));
      else toast(`${got.title} is already in ${p.section}`);
      render(); document.getElementById(inputId)?.focus(); return;
    }
  }
  const owner = p.owner || S.qOwner[inputId] || listOwner(listId);
  const it = newItem({ listId, title: p.title, date: p.date, time: p.time, priority: p.priority !== 'normal' ? p.priority : listPrio(listId), owner, ...(p.repeat ? { repeat: p.repeat } : {}), ...(p.section ? { section: p.section } : {}) });
  if (l?.kind === 'birthday' || l?.kind === 'feast') it.repeat = { type: 'yearly' };
  if (l?.kind === 'cover') it.time = null;
  saveItem(it);
  inp.value = ''; delete QA[inputId]; delete S.qOwner[inputId];
  toast(`Added${owner !== 'shared' ? ' for ' + ownerName(owner) : ''}${l ? ' to ' + l.name : ''}${it.date ? ', ' + fmtDate(it.date) : ''}`);
  render();
  document.getElementById(inputId)?.focus();
}
// A reusable checklist keeps its ticks until Reset unticks them all.
function resetChecklist(id) {
  const l = byName(id);
  const pick = pickedSec(l);
  // Reset unticks the items and the steps inside them, so the whole checklist is fresh for next time.
  // Skips are cleared too.
  const stepsOn = i => (i.checklist || []).some(c => c.done || c.skipped);
  const on = activeItems().filter(i => i.listId === id && (i.checked || i.skipped || stepsOn(i)) && (!pick || inSec(l, i, pick)));
  if (!on.length) return;
  const nItems = on.filter(i => i.checked).length;
  const nSteps = on.reduce((n, i) => n + (i.checklist || []).filter(c => c.done).length, 0);
  const nSkip = on.filter(i => i.skipped && !i.checked).length + on.reduce((n, i) => n + (i.checklist || []).filter(c => c.skipped && !c.done).length, 0);
  const ticks = [nItems ? `${nItems} item${nItems > 1 ? 's' : ''}` : '', nSteps ? `${nSteps} item${nSteps > 1 ? 's' : ''} inside items` : ''].filter(Boolean).join(' and ');
  const what = ticks ? ticks + (nSkip ? `, and clear ${nSkip} skipped` : '') : `${nSkip} skipped`;
  if (!confirm(`${ticks ? 'Untick' : 'Clear'} ${what} in ${pick || l?.name || 'this list'}?`)) return;
  const was = on.map(i => ({ id: i.id, checked: !!i.checked, checkedBy: i.checkedBy || null, skipped: !!i.skipped, checklist: JSON.parse(JSON.stringify(i.checklist || [])) }));
  on.forEach(i => patchItem(i.id, { checked: false, checkedBy: null, skipped: false, ...(stepsOn(i) ? { checklist: i.checklist.map(c => { const z = { ...c, done: false }; delete z.skipped; return z; }) } : {}) }));
  toast(`${ticks ? 'Unticked' : 'Cleared'} ${what}`, () => was.forEach(w => patchItem(w.id, { checked: w.checked, checkedBy: w.checkedBy, skipped: w.skipped, checklist: w.checklist })));
  render();
}
// Reads pasted text: one entry per line, and a line ending in a colon starts a section.
// In a checklist with sections, a thing already in another section is added to this one too, not copied.
function readMany(text, l, start = '') {
  const have = new Map(activeItems().filter(i => i.listId === l.id).map(i => [normSec(i.title), i]));
  const known = listSections(l);
  const share = l.kind === 'checklist';
  const out = []; const newSecs = []; const links = []; const already = []; let skipped = 0; let sec = start || '';
  const seen = new Set();
  for (const t of pasteLines(text)) {
    const m = t.match(/^(.{1,40}?)\s*:$/);
    if (m) { sec = known.find(s => normSec(s) === normSec(m[1])) || newSecs.find(s => normSec(s) === normSec(m[1])) || m[1]; if (!known.concat(newSecs).some(s => normSec(s) === normSec(sec))) newSecs.push(sec); continue; }
    const key = normSec(t);
    if (seen.has(key + '|' + normSec(sec))) { skipped++; continue; }
    seen.add(key + '|' + normSec(sec));
    const got = have.get(key);
    const dup = out.find(p => normSec(p.title) === key);
    if (got || dup) {
      const secsNow = got ? [got.section, ...(got.alsoIn || [])].map(normSec) : [];
      if (share && sec && !secsNow.includes(normSec(sec)) && !(dup && normSec(dup.section) === normSec(sec))) {
        if (got) links.push({ item: got, section: sec }); else (dup.more = dup.more || []).push(sec);
      } else { skipped++; if (got && sec) already.push(got); }
      continue;
    }
    out.push({ title: t, section: sec || null });
  }
  return { out, newSecs, skipped, links, already };
}
// Picks the bag an item goes in, for the trip that's picked.
function openBagPick(it) {
  const l = byName(it.listId); const pick = pickedSec(l); if (!pick) return;
  const cur = bagOf(l, it, pick);
  openSheet(`<div class="sheetHead"><h3>Which bag?</h3><button class="iconBtn" data-x="close">✕</button></div>
    <p class="note">${esc(it.title)} in ${esc(pick)}. Other trips keep their own bag for it.</p>
    <div class="card">${[...bagsOf(l, pick), ''].map(b => `<button class="listRow ${normSec(b) === normSec(cur || '') ? 'on' : ''}" data-bagpick="${esc(b)}"><span class="li">${b ? '🎒' : '📥'}</span><span class="ln">${esc(b || 'Not sorted yet')}</span><span class="lc">${normSec(b) === normSec(cur || '') ? '✓' : ''}</span></button>`).join('')}</div>
    <div class="btns"><button class="btn light" data-x="bagEdit">Change the bags</button></div>`, sh => {
    sh.onclick = e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.x === 'close') { closeSheet(); return; }
      if (b.dataset.x === 'bagEdit') { closeSheet(); openBags(l.id); return; }
      if (b.dataset.bagpick === undefined) return;
      const bag = b.dataset.bagpick || null;
      const now = S.items.get(it.id); if (!now) return;
      closeSheet();
      if (normSec(bag || '') === normSec(cur || '')) return;
      setItemBag(now, pick, bag); render();
      toast(bag ? `${it.title} is in ${bag}` : `${it.title} is in Not sorted yet`, () => { const z = S.items.get(it.id); if (z) { setItemBag(z, pick, cur); render(); } });
    };
  });
}
// Each trip's bags: add, rename, move and remove. A trip with none starts with a suggested set.
function openBags(listId) {
  const l0 = byName(listId); const pick = pickedSec(l0); if (!pick) return;
  const fresh = !bagsOf(l0, pick).length;
  if (fresh) saveBags(listId, pick, bagSuggest(pick));
  const bags = () => bagsOf(byName(listId), pick);
  const itemsIn = name => activeItems().filter(i => i.listId === listId && normSec(i.bags?.[bagKey(pick)] || '') === normSec(name));
  const rename = (old, nu) => {
    saveBags(listId, pick, bags().map(b => b === old ? nu : b));
    itemsIn(old).forEach(i => setItemBag(i, pick, nu));
  };
  // Typed names are kept when anything else is pressed and when the box closes.
  const commitNames = () => {
    const inputs = [...document.querySelectorAll('#sheet [data-bagi]')];
    inputs.forEach(el => {
      const old = bags()[+el.dataset.bagi]; const nu = (el.value || '').trim().replace(/\s+/g, ' ').slice(0, 30);
      if (!old || !nu || nu === old) return;
      if (bags().some(b => b !== old && normSec(b) === normSec(nu))) { toast(`There's already a bag called ${nu}`); return; }
      rename(old, nu);
    });
  };
  const draw = () => {
    const bs = bags();
    $('#sheet').innerHTML = `<div class="sheetHead"><h3>Bags for ${esc(pick)}</h3><button class="iconBtn" data-x="close">✕</button></div>
      <p class="note">${fresh ? 'I started you with these. Rename, move or remove any of them.' : `These are only for ${esc(pick)}. Other trips have their own bags.`}</p>
      ${bs.length ? `<div class="card">${bs.map((b, i) => `<div class="bagRow"><input type="text" data-bagi="${i}" value="${esc(b)}" aria-label="Bag name"><span class="reord"><button type="button" data-bup="${i}" aria-label="Move up" ${i === 0 ? 'disabled' : ''}>▲</button><button type="button" data-bdn="${i}" aria-label="Move down" ${i === bs.length - 1 ? 'disabled' : ''}>▼</button></span><button type="button" class="rm" data-brm="${i}" aria-label="Remove">×</button></div>`).join('')}</div>` : `<div class="empty">No bags, so ${esc(pick)} shows as one list.</div>`}
      <div class="addRow"><input type="text" id="bagNew" placeholder="Add a bag, e.g. Backpack" autocomplete="off"><button type="button" class="btn light sm" data-x="bagNew">Add</button></div>
      <div class="btns"><button class="btn" data-x="close">Done</button></div>`;
  };
  openSheet('', () => {
    draw();
    sheetOnClose = () => { commitNames(); render(); };
    $('#sheet').onclick = e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.x === 'close') { closeSheet(); return; }
      commitNames();
      const bs = bags();
      if (b.dataset.x === 'bagNew') {
        const nm = (document.getElementById('bagNew')?.value || '').trim().replace(/\s+/g, ' ').slice(0, 30);
        if (!nm) return;
        if (bs.some(z => normSec(z) === normSec(nm))) { toast(`There's already a bag called ${nm}`); return; }
        saveBags(listId, pick, [...bs, nm]); draw(); render(); setTimeout(() => document.getElementById('bagNew')?.focus(), 30); return;
      }
      if (b.dataset.bup !== undefined || b.dataset.bdn !== undefined) {
        const i = +(b.dataset.bup ?? b.dataset.bdn); const j = b.dataset.bup !== undefined ? i - 1 : i + 1;
        if (j < 0 || j >= bs.length) return;
        const arr = [...bs]; [arr[i], arr[j]] = [arr[j], arr[i]]; saveBags(listId, pick, arr); draw(); render(); return;
      }
      if (b.dataset.brm !== undefined) {
        const name = bs[+b.dataset.brm]; if (!name) return;
        const its = itemsIn(name);
        saveBags(listId, pick, bs.filter(z => z !== name)); its.forEach(i => setItemBag(i, pick, null));
        draw(); render();
        toast(its.length ? `${name} removed. Its ${its.length} item${its.length > 1 ? 's are' : ' is'} in Not sorted yet` : `${name} removed`, () => {
          saveBags(listId, pick, bs); its.forEach(i => { const z = S.items.get(i.id); if (z) setItemBag(z, pick, name); });
          if (boxShows(`Bags for ${esc(pick)}`)) draw(); render();
        });
      }
    };
  });
}
// + New on the section chips adds a section, like a new trip, and picks it.
function newSection(id) {
  const l = byName(id); if (!l) return;
  const name = (prompt(`New section in ${l.name}, like International:`) || '').trim().replace(/\s+/g, ' ').slice(0, 30);
  if (!name) return;
  const have = secOf(l, name);
  if (!have) { if (listSections(l).length >= 20) { toast('A list can have up to 20 sections'); return; } saveList({ ...l, sections: [...listSections(l), name] }); }
  setPickedSec(id, have || name); render();
}
function openAddMany(listId, text = '', bag = '') {
  const l = byName(listId);
  if (!l) return;
  const pick = pickedSec(l);
  if (!pick || !bagsOf(l, pick).includes(bag)) bag = '';
  openSheet(`<div class="sheetHead"><h3>Add ${bag ? '' : 'many '}to ${esc(pick || l.name)}${bag ? ' · ' + esc(bag) : ''}</h3><button class="iconBtn" data-x="close">✕</button></div>
    <p class="note">${pick ? `Paste or type one thing per line. They go in ${esc(pick)}. Anything already in another section of ${esc(l.name)} is added to ${esc(pick)} too, not copied.` : secChips(l) ? `Paste or type one thing per line. A line ending in a colon, like ${esc(listSections(l)[0])}:, puts the lines under it in that section. Tap a section at the top of ${esc(l.name)} to add straight to it.` : 'Paste or type one thing per line. A line ending in a colon, like Toiletries:, starts a section for the lines under it.'}</p>
    <div class="field"><textarea id="amText" rows="10" placeholder="${esc('Passport\nPhone charger\nToiletries:\nToothbrush\nSunscreen')}">${esc(text)}</textarea></div>
    <p class="note" id="amCount"></p>
    <div class="btns"><button class="btn" data-x="amSave">Add them</button></div>`, sheet => {
    const count = () => {
      if (!$('#amText')) return;
      const r = readMany($('#amText').value, l, pick);
      const parts = [];
      if (r.out.length) parts.push(`${r.out.length} to add`);
      if (r.links.length) parts.push(`${r.links.length} already in another section, so shared`);
      if (r.newSecs.length) parts.push(`${r.newSecs.length} new section${r.newSecs.length > 1 ? 's' : ''}`);
      if (r.skipped) parts.push(`${r.skipped} already on the list, so left out`);
      $('#amCount').textContent = parts.join(', ');
    };
    count();
    sheet.oninput = count;
    sheet.onclick = e => {
      if (!$('#amText')) return;
      const x = e.target.closest('[data-x]')?.dataset.x;
      if (x === 'close') closeSheet();
      if (x !== 'amSave') return;
      const r = readMany($('#amText').value, l, pick);
      if (!r.out.length && !r.links.length && !(bag && r.already.length)) { toast(r.skipped ? 'Those are all there already' : 'Nothing to add yet'); return; }
      if (r.newSecs.length) saveList({ ...l, sections: [...(Array.isArray(l.sections) ? l.sections : []), ...r.newSecs] });
      const base = Date.now();
      // From a bag's + Add, what goes in this trip goes in that bag, including things already in the trip.
      const inBag = sec => bag && normSec(sec || '') === normSec(pick);
      r.out.forEach((p, k) => saveItem(newItem({ listId: l.id, title: p.title, order: base + k, ...(p.section ? { section: p.section } : {}), ...(p.more ? { alsoIn: p.more } : {}), ...(inBag(p.section) ? { bags: { [bagKey(pick)]: bag } } : {}) })));
      if (bag) { for (const k of r.links) if (inBag(k.section)) setItemBag(S.items.get(k.item.id) || k.item, pick, bag); for (const it of r.already || []) setItemBag(S.items.get(it.id) || it, pick, bag); }
      // One change per shared item, with every section it joins.
      const joins = new Map();
      for (const k of r.links) { const j = joins.get(k.item.id) || { item: k.item, secs: [] }; j.secs.push(k.section); joins.set(k.item.id, j); }
      for (const { item, secs } of joins.values()) {
        if (!item.section) patchItem(item.id, { section: secs[0], ...(secs.length > 1 ? { alsoIn: [...(item.alsoIn || []), ...secs.slice(1)] } : {}) });
        else patchItem(item.id, { alsoIn: [...(item.alsoIn || []), ...secs] });
      }
      closeSheet();
      const bits = [];
      if (r.out.length) bits.push(`Added ${r.out.length}`);
      if (r.links.length) bits.push(`${bits.length ? 'shared' : 'Shared'} ${r.links.length} already in another section`);
      if (bag) { const n = r.out.length + r.links.length + r.already.length; toast(`${n} put in ${bag}${r.already.length ? `, ${r.already.length} of them already in ${pick}` : ''}`); }
      else toast(`${bits.join(', ')} to ${pick || l.name}${r.skipped ? `. ${r.skipped} were already there` : ''}`);
      render();
    };
  });
}
function handleItemClick(e, inSheet = false) {
  const row = e.target.closest('.item');
  if (!row) return false;
  const it = S.items.get(row.dataset.id);
  if (!it) return true;
  const act = e.target.closest('[data-act]')?.dataset.act;
  if (act === 'drag') return true;
  if (act === 'tick') { tick(it); if (inSheet) closeSheet(); return true; }
  if (act === 'untick') { untick(it); if (inSheet) closeSheet(); return true; }
  if (act === 'up' || act === 'down') { moveItem(it, act); return true; }
  if (act === 'editTrip') { openTrip(it); return true; }
  if (act === 'makeRegular') {
    if (regularFor(it)) { toast('Already a regular item'); return true; }
    const where = itemStores(it).join(', '); const name = bareName(it.title) || it.title;
    const st = newItem({ listId: it.listId, title: name, staple: true, ...storeFields(it) }); saveItem(st);
    toast(`${name} saved as a regular item${where ? ' at ' + where : ''}`, () => { deleteItem(st.id); render(); }); render();
    return true;
  }
  if (act === 'steps') {
    if (inSheet) { closeSheet(); setTimeout(() => openEditor(it), 30); return true; }
    S.openSteps = S.openSteps || new Set();
    if (S.openSteps.has(it.id)) S.openSteps.delete(it.id); else S.openSteps.add(it.id);
    render(); return true;
  }
  if (act === 'step') {
    const i = +e.target.closest('[data-act]').dataset.i;
    const cl = (it.checklist || []).map(c => ({ ...c }));
    if (cl[i]) { cl[i].done = !cl[i].done; if (cl[i].done) delete cl[i].skipped; patchItem(it.id, { checklist: cl }); if (cl[i].done && cl.every(c => c.done || c.skipped)) toast("Everything inside is ticked. Tick the item off when it's done"); render(); }
    return true;
  }
  if (act === 'stepSkip') {
    const i = +e.target.closest('[data-act]').dataset.i;
    const cl = (it.checklist || []).map(c => ({ ...c }));
    if (cl[i]) { if (cl[i].skipped) delete cl[i].skipped; else cl[i].skipped = true; patchItem(it.id, { checklist: cl }); render(); }
    return true;
  }
  if (act === 'skip') { patchItem(it.id, { skipped: !it.skipped }); render(); return true; }
  if (act === 'bag') { openBagPick(it); return true; }
  if (it.trip && (act === 'open' || !act)) {
    if (inSheet) closeSheet();
    if (S.view === 'shop' && !inSheet && !it.done) openTrip(it); else goShop(itemStore(it));
    return true;
  }
  if (act === 'open' || !act) { if (inSheet) closeSheet(); setTimeout(() => openEditor(it), inSheet ? 30 : 0); return true; }
  return true;
}
function moveItem(it, dir) {
  uniqueOrders(it.listId);
  const arr = shownForOrder(it.listId, it);
  const i = arr.findIndex(z => z.id === it.id); const j = dir === 'up' ? i - 1 : i + 1;
  if (i < 0 || j < 0 || j >= arr.length) return;
  if (prioFirst(byName(it.listId)) && prioRank(arr[i]) !== prioRank(arr[j])) { toast('Change its priority to move it past that one'); return; }
  const a = arr[i].order ?? 0; const b = arr[j].order ?? 0;
  patchItem(arr[i].id, { order: b }); patchItem(arr[j].id, { order: a });
  render();
}
function calMove(dir) {
  const ym = S.calMonth || todayStr().slice(0, 7);
  const d = new Date(+ym.slice(0, 4), +ym.slice(5, 7) - 1 + dir, 1);
  S.calMonth = ymd(d).slice(0, 7); S.calDay = null; render();
}
// The + button: opens a kept draft if there is one, else a new item for where you are.
function newFromFab() {
  if (S.view === 'shop' && S.shopTab === 'recipes') { openRecipe(newRecipe(''), true); return; }
  const dr = LS.get('itemDraft');
  if (dr) {
    try {
      const d = JSON.parse(dr);
      if (d && d.id) {
        if (d.listId && !byName(d.listId)) d.listId = null;
        // A kept draft with no list goes to the list that's open.
        const here = S.view === 'list' && byName(S.listId);
        if (!d.listId && here && here.kind !== 'shopping') {
          d.listId = here.id;
          if (!d.owner || d.owner === 'shared') d.owner = listOwner(here.id);
          if (noDateKind(here.kind)) { d.date = null; d.time = null; d.repeat = null; }
          if (here.kind === 'birthday' || here.kind === 'feast') d.repeat = { type: 'yearly' };
        }
        d.checklist = d.checklist || []; openEditor(d, true, true); return;
      }
    } catch (e) { /* a broken draft is dropped */ }
    LS.del('itemDraft');
  }
  // Inside a list, + adds to that list. In No list it adds to no list.
  let listId = S.view === 'list' ? (byName(S.listId) ? S.listId : null) : defaultListId();
  if (S.view === 'shop') listId = shopList()?.id || null;
  const kind = byName(listId)?.kind;
  const at = S.view === 'shop' ? addStore() : '';
  const ps = S.view === 'list' ? pickedSec(byName(listId)) : null;
  openEditor(newItem({ listId, date: S.view === 'today' && !noDateKind(kind) ? planDay() : null, ...(at ? { store: at } : {}), ...(ps ? { section: ps } : {}) }), true);
}
function navTo(view, listId) {
  const was = S.view;
  S.view = view; S.listId = listId || null; S.reorder = false; S.listEdit = false; S.stapleEdit = false; S.modeEntry = false; S.subEntry = false;
  // The phone's Back button goes from a list to Lists, and from another tab to Planner, before it leaves the app.
  if (view === 'today') { if (S.hist > 0) { ignorePop = true; history.go(-S.hist); S.hist = 0; } }
  else if (view === 'list' && was !== 'list') { history.pushState({ list: true }, ''); S.hist++; }
  else if (view !== 'list' && was === 'today') { history.pushState({ tab: true }, ''); S.hist++; }
  else if (view !== 'list' && was === 'list') history.replaceState({ tab: true }, '');
  render(); window.scrollTo(0, 0);
}

// Edit and Reorder modes add one Back step, so the phone's Back button leaves the mode and stays on the tab.
const inMode = () => !!(S.reorder || S.listEdit || S.stapleEdit);
function setMode(key, on) {
  S[key] = on;
  if (inMode() && !S.modeEntry) { history.pushState({ mode: true }, ''); S.hist++; S.modeEntry = true; }
  else if (!inMode() && S.modeEntry) { S.modeEntry = false; S.hist = Math.max(0, S.hist - 1); ignorePop = true; history.back(); }
  render();
}

function bind() {
  $('#nav').onclick = e => { const b = e.target.closest('button'); if (b) navTo(b.dataset.view); };
  $('#chips').onclick = e => { const b = e.target.closest('[data-filter]'); if (b) { S.filter = b.dataset.filter; LS.set('filter', S.filter); render(); } };
  $('#fab').onclick = () => newFromFab();
  $('#searchBtn').onclick = openSearch;
  $('#settingsBtn').onclick = openSettings;
  $('#sheetBack').onclick = () => closeSheet();
  $('#main').onpointerdown = startListDrag;
  $('#main').onpaste = e => {
    if (S.view !== 'list' || !e.target?.dataset?.qp) return;
    const l = byName(S.listId);
    const text = e.clipboardData?.getData('text') || '';
    if (!noDateKind(l?.kind) || pasteLines(text).length < 2) return;
    e.preventDefault(); openAddMany(l.id, text);
  };
  $('#main').onclick = e => {
    if (handleItemClick(e)) return;
    const b = e.target.closest('[data-act]'); if (!b) return;
    const a = b.dataset.act;
    if (a === 'quickAdd') quickAdd(b.dataset.for);
    if (a === 'goList') navTo('list', b.dataset.id);
    if (a === 'newList') openListEditor(null);
    if (a === 'editList') openListEditor(byName(b.dataset.id));
    if (a === 'toggleDone') { S.showDone[b.dataset.key] = !S.showDone[b.dataset.key]; render(); }
    if (a === 'toggleReorder') setMode('reorder', !S.reorder);
    if (a === 'resetChecklist') resetChecklist(b.dataset.id);
    if (a === 'addMany') openAddMany(b.dataset.id);
    if (a === 'toggleListEdit') setMode('listEdit', !S.listEdit);
    if (a === 'listUp' || a === 'listDown') moveList(b.dataset.id, a === 'listUp' ? 'up' : 'down');
    if (a === 'toggleStapleEdit') setMode('stapleEdit', !S.stapleEdit);
    if (a === 'moreDone') { S.doneLimit = (S.doneLimit || 150) + 150; render(); }
    if (a === 'addStaple') toggleStaple(S.items.get(b.dataset.id));
    if (a === 'sugStaple') {
      const inp = document.getElementById('shopIn');
      if (inp) { const parts = inp.value.split(/[,;]/); parts.pop(); inp.value = parts.length ? parts.join(',') + ', ' : ''; }
      addStapleToShop(S.items.get(b.dataset.id));
      const i2 = document.getElementById('shopIn'); if (i2) { i2.focus(); } shopSugs();
    }
    if (a === 'foldStore') {
      const f = foldedStores(); const k = b.dataset.k; f.has(k) ? f.delete(k) : f.add(k);
      LS.set('foldStores', JSON.stringify([...f])); render();
    }
    if (a === 'delStaple') { const st = S.items.get(b.dataset.id); removeItem(st); render(); }
    if (a === 'editStaple') { const st = S.items.get(b.dataset.id); if (st) openEditor(st); }
    if (a === 'photoAdd') { const sec = b.dataset.sec || ''; pickPhoto({ listId: b.dataset.id, sec }, () => render()); return; }
    if (a === 'photoView') { openPhoto(b.dataset.pid); return; }
    // Reorder stays on when another trip is picked, so each trip can be put in order in one go.
    if (a === 'secPick') { setPickedSec(S.listId, b.dataset.sec || ''); render(); return; }
    if (a === 'secNew') { newSection(b.dataset.id); return; }
    if (a === 'bagEdit') { openBags(b.dataset.id); return; }
    if (a === 'bagAdd') { openAddMany(b.dataset.id, '', b.dataset.bag); return; }
    if (a === 'shopStore') { S.addStore = b.dataset.store || ''; LS.set('addStore', S.addStore); render(); }
    if (a === 'editStores') openStores();
    if (a === 'planTrip') openTrip(null);
    if (a === 'newShopList') openListEditor(null, { kind: 'shopping', icon: '🛒', name: 'Shopping' });
    if (a === 'startNew') startNew();
    if (a === 'shopTab') {
      // Recipes adds one Back step, so Back goes to the Shopping list first. An open Edit mode hands its step over.
      if (b.dataset.tab === 'recipes' && S.shopTab !== 'recipes' && !S.subEntry) {
        if (S.modeEntry) { S.modeEntry = false; S.reorder = false; S.listEdit = false; S.stapleEdit = false; }
        else { history.pushState({ sub: true }, ''); S.hist++; }
        S.subEntry = true;
      }
      S.shopTab = b.dataset.tab; render();
    }
    if (a === 'openRecipe') { const r = S.recipes.get(b.dataset.id); if (r) openRecipe(r); }
    if (a === 'joinPaste') {
      const m = ($('#joinIn')?.value || '').match(/join=([A-Za-z0-9]{20,})/);
      if (!m) { toast('That does not look like a ChloePawist invite link'); return; }
      LS.set('code', m[1]); LS.del('me');
      location.replace(`${location.pathname}#join=${m[1]}`); location.reload();
    }
    if (a === 'pickMe') { S.me = b.dataset.who; LS.set('me', S.me); render(); }
    if (a === 'qwho') {
      const id = b.dataset.for; const order = ['shared', 'pav', 'chloe'];
      const o = order[(order.indexOf(qOwnerOf(id, document.getElementById(id)?.value || '')) + 1) % order.length];
      S.qOwner[id] = o;
      b.innerHTML = qwhoHtml(o);
      b.setAttribute('aria-label', `Who it is for: ${ownerName(o)}. Tap to change`);
      document.getElementById(id)?.focus();
    }
    if (a === 'clearFilter') { S.filter = 'all'; LS.set('filter', 'all'); render(); }
    if (a === 'retryConnect') { S.connectFailed = false; render(); connect(); }
    if (a === 'seeDone') navTo('done');
    if (a === 'planMode') { S.planMode = b.dataset.mode === 'month' ? 'month' : 'list'; LS.set('planMode', S.planMode); render(); }
    if (a === 'calMove') calMove(+b.dataset.dir);
    if (a === 'overdueToday') moveOverdue();
    if (a === 'hintMore') { S.hintMore = !S.hintMore; render(); }
    if (a === 'backLists') navTo('lists');
    if (a === 'calToday') { S.calMonth = null; S.calDay = null; render(); }
    if (a === 'calDay') { S.calDay = b.dataset.d; render(); }
    if (a === 'calAdd' && LS.get('itemDraft')) { newFromFab(); return; }
    if (a === 'calAdd') { const id = defaultListId(); openEditor(newItem({ listId: id, date: noDateKind(byName(id)?.kind) ? null : b.dataset.d }), true); }
    if (a === 'clearShopDone') {
      const sl = shopList(); if (!sl) return;
      const its = allItems().filter(i => isShopItem(i) && i.done && !i.staple);
      if (!its.length) return;
      its.forEach(i => deleteItem(i.id));
      const tr = toTrash('items', `${its.length} ticked shop item${its.length > 1 ? 's' : ''}`, null, its);
      render();
      toast(`Cleared ${its.length}`, () => { its.forEach(i => saveItem(i)); dropTrash(tr); render(); });
    }
  };
  $('#main').onkeydown = e => {
    if (e.key === 'Enter' && e.target.matches('.quick input')) { e.preventDefault(); quickAdd(e.target.id); }
  };
  $('#main').onchange = e => {
    if (e.target.dataset.qlist) { const id = e.target.dataset.qlist; (QA[id] || (QA[id] = {})).list = e.target.value; const inp = document.getElementById(id); if (inp) { updatePreview(inp); inp.focus(); } }
  };
  $('#main').addEventListener('input', e => { if (e.target.dataset?.qp) updatePreview(e.target); if (e.target.id === 'shopIn') shopSugs(); });
  $('#main').addEventListener('scroll', e => { if (e.target.dataset?.qp) { const hl = document.getElementById(e.target.id + '_hl'); if (hl) hl.scrollLeft = e.target.scrollLeft; } }, true);
  $('#main').addEventListener('click', e => {
    const b = e.target.closest('[data-qx]'); if (!b) return;
    e.preventDefault(); e.stopPropagation();
    const id = b.dataset.for; const k = b.dataset.qx; const q = QA[id] || (QA[id] = {});
    q['no' + k[0].toUpperCase() + k.slice(1)] = true;
    const inp = document.getElementById(id); if (inp) { updatePreview(inp); inp.focus(); }
  }, true);
  window.addEventListener('popstate', () => {
    if (ignorePop) { ignorePop = false; return; }
    // Back closes an open box. Nothing here adds a history entry, because Chrome skips entries added without a tap,
    // which made Back leave the app.
    if (!$('#sheetWrap').classList.contains('hidden')) { closeSheet(true); return; }
    S.hist = Math.max(0, S.hist - 1);
    if (S.modeEntry) { S.modeEntry = false; S.reorder = false; S.listEdit = false; S.stapleEdit = false; render(); return; }
    if (S.subEntry) { S.subEntry = false; if (S.view === 'shop' && S.shopTab === 'recipes') { S.shopTab = 'list'; render(); return; } }
    if (S.view === 'list' && S.hist > 0) { S.view = 'lists'; S.listId = null; S.reorder = false; render(); return; }
    if (S.view !== 'today') {
      S.view = 'today'; S.listId = null; S.reorder = false; S.listEdit = false; S.stapleEdit = false;
      if (S.hist > 0) { ignorePop = true; history.go(-S.hist); S.hist = 0; }
      render();
    }
  });
  // Swipe left or right on the month to change it.
  let sw = null;
  document.addEventListener('touchstart', e => { sw = e.target?.closest?.('#cal') && e.touches?.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null; }, { passive: true });
  document.addEventListener('touchend', e => {
    if (!sw || !e.changedTouches?.length) return;
    const dx = e.changedTouches[0].clientX - sw.x; const dy = e.changedTouches[0].clientY - sw.y; sw = null;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) calMove(dx < 0 ? 1 : -1);
  }, { passive: true });
  window.addEventListener('online', () => { S.online = true; render(); });
  window.addEventListener('offline', () => { S.online = false; render(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { markSeen(); if (S.loaded.size === COLLS.length) { housekeep(); render(); } } });
}

// "New" marks show what the other person did since this phone last opened the app.
function markSeen() { S.since = LS.get('seen'); LS.set('seen', nowIso()); }
async function startNew() {
  S.code = uid(24);
  LS.set('code', S.code);
  history.replaceState({ base: true }, '', `${location.pathname}#join=${S.code}`);
  if (!(await connect())) { S.code = null; LS.del('code'); history.replaceState({ base: true }, '', location.pathname); return; }
  saveSettings({ id: 'settings', people: { pav: { name: 'Pav', color: 'sky' }, chloe: { name: 'Chloe', color: 'rose' }, shared: { name: 'Shared', color: 'mint' } }, createdAt: nowIso() });
  DEFAULT_LISTS.forEach(([name, kind, icon], i) => saveList({ id: uid(), name, kind, icon, order: i, archived: false }));
  S.loaded = new Set(COLLS);
  render();
}
async function connect() {
  store = S.demo ? new LocalStore(S.code) : new FireStore(S.code, window.CP_CONFIG.firebase);
  S.connectFailed = false;
  try { await store.start(onData); return true; }
  catch (e) {
    S.connectFailed = true; console.error(e);
    if (S.me && S.loaded.size < COLLS.length) render();
    showBanner('Could not connect: ' + e.message + '. Check your signal and try again.');
    return false;
  }
}

async function init() {
  const m = location.hash.match(/join=([A-Za-z0-9]{20,})/);
  if (m) {
    if (LS.get('code') && LS.get('code') !== m[1]) LS.del('me');
    LS.set('code', m[1]);
  }
  S.code = LS.get('code');
  markSeen();
  bind();
  // Keep the household code in the address, so an iPhone home-screen icon added from Safari still knows the household.
  history.replaceState({ base: true }, '', S.code ? `${location.pathname}#join=${S.code}` : location.pathname);
  if (S.code) { render(); await connect(); }
  render();
  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    // Look for a new version each time the app comes back on screen, and switch to it straight away
    // (or once the open sheet is closed and the app is put away, so nothing typed is lost).
    const sw = navigator.serviceWorker; const hadOne = !!sw.controller; let reloading = false;
    const reloadNow = () => { if (!reloading) { reloading = true; location.reload(); } };
    sw.addEventListener('controllerchange', () => { if (!hadOne) return; if ($('#sheetWrap').classList.contains('hidden')) reloadNow(); else S.reloadWanted = true; });
    sw.register('sw.js', { updateViaCache: 'none' }).then(reg => {
      document.addEventListener('visibilitychange', () => {
        if (!document.hidden) reg.update().catch(() => {});
        else if (S.reloadWanted) reloadNow();
      });
    }).catch(() => {});
  }
}
window.__cp = { S, parseQuick, parseTodoistDate, todoistRows, nextDate, nextYearly, quickTarget, defaultListId, dueCls, tick, QA };
init();
