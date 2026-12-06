'use strict';

/* =========================================================
   Closet Sort — everything runs in the browser.
   No server, no AI service, no keys. Data is stored in
   IndexedDB (the browser's built-in database) on this device.
   ========================================================= */

/* ---------- Fixed lists ---------- */
const CATEGORIES = {
  top: 'Top', bottom: 'Bottom', dress: 'Dress',
  outerwear: 'Outerwear', shoes: 'Shoes', accessory: 'Accessory',
};

// "neutral" colors go with anything when building outfits.
const COLORS = {
  black:  { label: 'Black',  hex: '#1f1f1f', neutral: true },
  white:  { label: 'White',  hex: '#ffffff', neutral: true },
  gray:   { label: 'Gray',   hex: '#9a9a9a', neutral: true },
  navy:   { label: 'Navy',   hex: '#1f2a44', neutral: true },
  beige:  { label: 'Beige / tan', hex: '#d8c3a5', neutral: true },
  brown:  { label: 'Brown',  hex: '#7a5230', neutral: true },
  denim:  { label: 'Denim',  hex: '#4a6c8c', neutral: true },
  red:    { label: 'Red',    hex: '#c0392b' },
  pink:   { label: 'Pink',   hex: '#e89ab5' },
  orange: { label: 'Orange', hex: '#e67e22' },
  yellow: { label: 'Yellow', hex: '#f1c40f' },
  green:  { label: 'Green',  hex: '#3c8d5a' },
  blue:   { label: 'Blue',   hex: '#3a7bd5' },
  purple: { label: 'Purple', hex: '#8e5ea2' },
  pattern:{ label: 'Pattern / print', hex: 'conic-gradient(#c0392b,#f1c40f,#3a7bd5,#c0392b)' },
};

const CONDITIONS = {
  nwt: 'New with tags', likenew: 'Like new', good: 'Good', worn: 'Worn / flawed',
};

const STYLES = {
  everyday: 'Everyday basic', trendy: 'Trendy', vintage: 'Vintage', designer: 'Designer / luxury',
};

const STATUSES = { undecided: 'Undecided', keep: 'Keep', sell: 'Sell', donate: 'Donate' };

// Brands treated as "designer" even if the style menu wasn't set.
const LUXURY_BRANDS = [
  'gucci', 'prada', 'chanel', 'louis vuitton', 'hermes', 'dior', 'burberry',
  'saint laurent', 'ysl', 'balenciaga', 'fendi', 'valentino', 'bottega veneta',
  'celine', 'loewe', 'miu miu', 'givenchy', 'versace', 'moncler', 'canada goose',
  'max mara', 'alexander mcqueen', 'chloe', 'jimmy choo', 'manolo blahnik',
];

// Display order of outfit pieces (each slot = one category).
const SLOT_ORDER = ['outerwear', 'top', 'dress', 'bottom', 'shoes', 'accessory'];

/* ---------- Preview mode ----------
   design-preview.html opens the app with ?demo so it can show
   sample clothes without touching your real closet. */
const params = new URLSearchParams(location.search);
const DEMO = params.has('demo');

/* ---------- App state ---------- */
const state = {
  items: [],
  outfits: [],
  filter: 'all',
  editingId: null,
  pendingPhoto: null,
  detailId: null,
  outfit: {},          // { category: itemId }
  locked: new Set(),   // categories the user locked
};

/* ---------- Small helpers ---------- */
const $ = (sel) => document.querySelector(sel);

function esc(text) {
  return String(text ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

function newId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

function pick(list) {
  return list.length ? list[Math.floor(Math.random() * list.length)] : undefined;
}

function itemById(id) {
  return state.items.find((i) => i.id === id);
}

function itemTitle(item) {
  const color = COLORS[item.color]?.label ?? '';
  const cat = CATEGORIES[item.category] ?? '';
  return `${color} ${cat.toLowerCase()}`.trim();
}

function dot(colorKey) {
  const hex = COLORS[colorKey]?.hex ?? '#ccc';
  return `<span class="dot" style="background:${hex}"></span>`;
}

let toastTimer;
function toast(message) {
  const el = $('#toast');
  el.textContent = message;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, 2400);
}

/* ---------- Database (IndexedDB) ---------- */
let dbPromise;
function openDB() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open('closet-sort', 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('items')) db.createObjectStore('items', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('outfits')) db.createObjectStore('outfits', { keyPath: 'id' });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  return dbPromise;
}

async function run(storeName, mode, action) {
  if (DEMO) return mode === 'readonly' ? [] : undefined; // preview mode never saves
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, mode);
    const request = action(tx.objectStore(storeName));
    tx.oncomplete = () => resolve(request.result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

const dbGetAll = (store) => run(store, 'readonly', (s) => s.getAll());
const dbPut = (store, value) => run(store, 'readwrite', (s) => s.put(value));
const dbDelete = (store, id) => run(store, 'readwrite', (s) => s.delete(id));

async function loadAll() {
  state.items = (await dbGetAll('items')).sort((a, b) => b.created - a.created);
  state.outfits = (await dbGetAll('outfits')).sort((a, b) => b.created - a.created);
}

/* ---------- Photo resizing ----------
   Phone photos are several MB. We shrink each to max 800px
   and save as JPEG (~60–120 KB), so hundreds fit on the device. */
function resizeImage(file, maxSize = 800) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      resolve(canvas.toDataURL('image/jpeg', 0.75));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Could not read that image.'));
    };
    img.src = url;
  });
}

/* =========================================================
   SELL OR DONATE? — simple, transparent rules (no AI)
   ========================================================= */
function isLuxuryBrand(brand) {
  const b = String(brand || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  return b !== '' && LUXURY_BRANDS.some((name) => b.includes(name));
}

function suggest(item) {
  const price = Number(item.price) || 0;
  const designer = item.style === 'designer' || isLuxuryBrand(item.brand);
  const trendyOrVintage = item.style === 'trendy' || item.style === 'vintage';

  // Points: higher = more worth selling.
  let score = { nwt: 3, likenew: 2, good: 1, worn: -2 }[item.condition] ?? 0;
  if (price >= 150) score += 3;
  else if (price >= 60) score += 2;
  else if (price >= 25) score += 1;
  else if (price > 0) score -= 1;          // unknown price: no penalty
  if (designer) score += 2;
  if (trendyOrVintage) score += 1;

  let action = score >= 3 ? 'sell' : 'donate';
  // Worn items are hard to sell unless they're valuable designer pieces.
  if (item.condition === 'worn' && !(designer && price >= 150)) action = 'donate';

  // Plain-language reason.
  const bits = [CONDITIONS[item.condition]];
  if (price > 0) bits.push(`paid about $${price}`);
  if (designer) bits.push('designer brand');
  else if (trendyOrVintage) bits.push(STYLES[item.style].toLowerCase());
  let reason;
  if (action === 'sell') {
    reason = `${bits.join(', ')} — likely worth listing.`;
  } else if (item.condition === 'worn') {
    reason = `${bits.join(', ')} — visible wear makes it hard to sell, so donating is quicker.`;
  } else {
    reason = `${bits.join(', ')} — resale value is probably low, so it may not be worth the time to list.`;
  }

  // Where to sell / donate.
  const places = [];
  if (action === 'sell') {
    if (designer || price >= 300) {
      places.push(['The RealReal', 'consigns luxury pieces and handles the listing for you']);
      places.push(['Vestiaire Collective', 'authenticated designer resale']);
    } else if (trendyOrVintage) {
      places.push(['Depop', 'popular for vintage and trendy pieces']);
      places.push(['Poshmark', 'large audience for clothing']);
    } else if ((item.category === 'shoes' || item.category === 'outerwear') && price >= 60) {
      places.push(['Facebook Marketplace', 'sell locally and skip shipping bulky items']);
      places.push(['eBay', 'good reach for shoes and coats']);
    } else {
      places.push(['Poshmark', 'easy for mall and mid-range brands']);
      places.push(['eBay', 'wide audience, flexible pricing']);
    }
    if (!designer) places.push(['ThredUp', 'lowest effort: mail it in and they list it (lower payout)']);
  } else {
    places.push(['Local thrift store or charity drop-off', 'quick and keeps it in use']);
    if (item.condition === 'worn') places.push(['Textile recycling bin', 'for items too worn to wear again']);
  }

  return { action, reason, places };
}

/* =========================================================
   CLOSET VIEW
   ========================================================= */
function renderFilters() {
  const counts = { all: state.items.length };
  for (const key of Object.keys(STATUSES)) counts[key] = state.items.filter((i) => i.status === key).length;
  const options = { all: 'All', ...STATUSES };
  $('#filters').innerHTML = Object.entries(options).map(([key, label]) => `
    <button type="button" data-filter="${key}" aria-pressed="${state.filter === key}">
      ${label} <span class="count">${counts[key]}</span>
    </button>`).join('');
}

function renderCloset() {
  renderFilters();
  const list = state.filter === 'all' ? state.items : state.items.filter((i) => i.status === state.filter);
  $('#grid').innerHTML = list.map((item) => `
    <button type="button" class="card" data-id="${esc(item.id)}" aria-label="${esc(itemTitle(item))}">
      <img src="${esc(item.photo)}" alt="" loading="lazy">
      <span class="badge ${item.status}">${STATUSES[item.status]}</span>
      <span class="cap">${dot(item.color)} ${esc(CATEGORIES[item.category])}${item.brand ? ' · ' + esc(item.brand) : ''}</span>
    </button>`).join('');
  const empty = $('#emptyCloset');
  empty.hidden = list.length > 0;
  empty.querySelector('p').textContent = state.items.length === 0
    ? 'Your closet is empty. Add a photo of something you own to get started.'
    : 'No items in this group.';
  empty.querySelector('button').hidden = state.items.length > 0;
}

/* ---------- Item details pop-up ---------- */
function openDetail(id) {
  const item = itemById(id);
  if (!item) return;
  state.detailId = id;
  const s = suggest(item);
  const price = item.price ? ` · paid ~$${esc(item.price)}` : '';
  const brand = item.brand ? ` · ${esc(item.brand)}` : '';
  $('#detailBody').innerHTML = `
    <img class="detail-photo" src="${esc(item.photo)}" alt="">
    <h2 style="margin-top:12px">${dot(item.color)} ${esc(itemTitle(item))}</h2>
    <p class="meta">${CONDITIONS[item.condition]}${brand}${price} · ${STYLES[item.style]}</p>

    <div class="suggest ${s.action}">
      <strong>Suggestion: ${s.action === 'sell' ? 'Sell' : 'Donate'}</strong>
      <p>${esc(s.reason)}</p>
      <ul>${s.places.map(([name, why]) => `<li><strong>${esc(name)}</strong> — ${esc(why)}</li>`).join('')}</ul>
    </div>

    <p class="label">Your decision</p>
    <div class="status-row">
      ${Object.entries(STATUSES).map(([key, label]) =>
        `<button type="button" data-status="${key}" class="${item.status === key ? 'on' : ''}">${label}</button>`).join('')}
    </div>

    <div class="row">
      <button type="button" data-act="edit">Edit</button>
      <button type="button" data-act="delete" class="danger">Delete</button>
      <button type="button" data-act="close" autofocus>Close</button>
    </div>`;
  const dlg = $('#detailDialog');
  if (!dlg.open) dlg.showModal();
}

async function setStatus(id, status) {
  const item = itemById(id);
  if (!item || item.status === status) return;
  item.status = status;
  await dbPut('items', item);
  renderCloset();
  openDetail(id); // refresh buttons
  toast(`Marked as ${STATUSES[status]}`);
}

async function deleteItem(id) {
  const item = itemById(id);
  if (!item) return;
  if (!confirm(`Delete this ${itemTitle(item)}? This can't be undone (unless you have a backup).`)) return;
  await dbDelete('items', id);
  state.items = state.items.filter((i) => i.id !== id);
  for (const [slot, itemId] of Object.entries(state.outfit)) {
    if (itemId === id) { delete state.outfit[slot]; state.locked.delete(slot); }
  }
  $('#detailDialog').close();
  renderCloset();
  toast('Item deleted');
}

/* =========================================================
   ADD / EDIT FORM
   ========================================================= */
function fillSelect(select, options) {
  select.innerHTML = Object.entries(options).map(([key, val]) =>
    `<option value="${key}">${esc(typeof val === 'string' ? val : val.label)}</option>`).join('');
}

function resetForm() {
  const form = $('#itemForm');
  form.reset();
  state.editingId = null;
  state.pendingPhoto = null;
  $('#formTitle').textContent = 'Add an item';
  $('#cancelEdit').hidden = true;
  $('#photoPreview').hidden = true;
  $('#photoPreview').removeAttribute('src');
  $('#photoHint').hidden = false;
  $('#photoHint').textContent = 'Tap to take or choose a photo';
  form.elements.style.value = 'everyday';
  form.elements.condition.value = 'good';
}

function startEdit(id) {
  const item = itemById(id);
  if (!item) return;
  resetForm();
  state.editingId = id;
  const f = $('#itemForm').elements;
  f.category.value = item.category;
  f.color.value = item.color;
  f.brand.value = item.brand || '';
  f.style.value = item.style;
  f.condition.value = item.condition;
  f.price.value = item.price ?? '';
  $('#photoPreview').src = item.photo;
  $('#photoPreview').hidden = false;
  $('#photoHint').hidden = true;
  $('#formTitle').textContent = 'Edit item';
  $('#cancelEdit').hidden = false;
  $('#detailDialog').close();
  showView('add');
}

async function onPhotoChosen(event) {
  const file = event.target.files[0];
  event.target.value = ''; // allow choosing the same file again
  if (!file) return;
  $('#photoHint').hidden = false;
  $('#photoHint').textContent = 'Processing photo…';
  try {
    state.pendingPhoto = await resizeImage(file);
    $('#photoPreview').src = state.pendingPhoto;
    $('#photoPreview').hidden = false;
    $('#photoHint').hidden = true;
  } catch (err) {
    $('#photoHint').textContent = 'Tap to take or choose a photo';
    toast(err.message);
  }
}

async function onSave(event) {
  event.preventDefault();
  const f = event.target.elements;
  const existing = state.editingId ? itemById(state.editingId) : null;
  const photo = state.pendingPhoto || existing?.photo;
  if (!photo) { toast('Add a photo first'); return; }
  const priceText = f.price.value.trim();
  const price = priceText === '' ? null : Math.max(0, Math.round(Number(priceText)));

  const item = {
    id: existing?.id ?? newId(),
    photo,
    category: f.category.value,
    color: f.color.value,
    brand: f.brand.value.trim().slice(0, 60),
    style: f.style.value,
    condition: f.condition.value,
    price: Number.isFinite(price) ? price : null,
    status: existing?.status ?? 'undecided',
    created: existing?.created ?? Date.now(),
  };

  try {
    await dbPut('items', item);
  } catch (err) {
    toast('Could not save — your device storage may be full.');
    return;
  }
  if (existing) Object.assign(existing, item);
  else state.items.unshift(item);

  resetForm();
  showView('closet');
  renderCloset();
  if (existing) toast('Changes saved');
  else openDetail(item.id); // show the suggestion right away
}

/* =========================================================
   OUTFIT MAKER
   ========================================================= */
function keepItems(category) {
  return state.items.filter((i) => i.status === 'keep' && (!category || i.category === category));
}

// At most one bold (non-neutral) color among the main pieces.
// Accessories are allowed to be the "pop" of color, so they're skipped.
function colorsWork(outfit) {
  const bold = new Set();
  for (const [slot, id] of Object.entries(outfit)) {
    if (slot === 'accessory') continue;
    const item = itemById(id);
    if (item && !COLORS[item.color]?.neutral) bold.add(item.color);
  }
  return bold.size <= 1;
}

function buildOutfit() {
  const locked = {};
  for (const slot of state.locked) if (state.outfit[slot]) locked[slot] = state.outfit[slot];

  const hasDress = keepItems('dress').length > 0;
  const hasSeparates = keepItems('top').length > 0 && keepItems('bottom').length > 0;
  let fallback = null;

  for (let attempt = 0; attempt < 80; attempt++) {
    const o = { ...locked };
    let useDress;
    if (o.dress) useDress = true;
    else if (o.top || o.bottom) useDress = false;
    else if (hasDress && hasSeparates) useDress = Math.random() < 0.35;
    else useDress = hasDress;

    if (useDress) {
      o.dress ??= pick(keepItems('dress'))?.id;
    } else {
      o.top ??= pick(keepItems('top'))?.id;
      o.bottom ??= pick(keepItems('bottom'))?.id;
    }
    o.shoes ??= pick(keepItems('shoes'))?.id;
    if (!o.outerwear && Math.random() < 0.5) o.outerwear = pick(keepItems('outerwear'))?.id;
    if (!o.accessory && Math.random() < 0.5) o.accessory = pick(keepItems('accessory'))?.id;

    for (const k of Object.keys(o)) if (!o[k]) delete o[k];
    if (colorsWork(o)) return o;
    fallback = o;
  }
  return fallback ?? {};
}

function shuffle() {
  if (keepItems().length === 0) {
    toast('Mark some items as Keep first');
    return;
  }
  state.outfit = buildOutfit();
  // Drop locks for slots that no longer exist (e.g. switched to a dress).
  for (const slot of [...state.locked]) if (!state.outfit[slot]) state.locked.delete(slot);
  renderOutfits();
}

function pruneOutfit() {
  for (const [slot, id] of Object.entries(state.outfit)) {
    const item = itemById(id);
    if (!item || item.status !== 'keep' || item.category !== slot) {
      delete state.outfit[slot];
      state.locked.delete(slot);
    }
  }
}

function renderOutfits() {
  pruneOutfit();
  const board = $('#outfitBoard');
  const slots = SLOT_ORDER.filter((s) => state.outfit[s]);

  if (slots.length === 0) {
    const n = keepItems().length;
    board.innerHTML = `<div class="empty">${n === 0
      ? 'No items marked Keep yet. Open an item in your closet and tap Keep.'
      : `You have ${n} item${n === 1 ? '' : 's'} marked Keep. Tap Shuffle to build an outfit.`}</div>`;
  } else {
    const missing = !state.outfit.dress && !(state.outfit.top && state.outfit.bottom)
      ? '<div class="empty">Tip: keep at least one top and one bottom, or a dress, for a full outfit.</div>' : '';
    board.innerHTML = slots.map((slot) => {
      const item = itemById(state.outfit[slot]);
      const locked = state.locked.has(slot);
      return `
        <button type="button" class="piece ${locked ? 'locked' : ''}" data-slot="${slot}"
          aria-pressed="${locked}" aria-label="${esc(itemTitle(item))}, ${locked ? 'locked' : 'tap to lock'}">
          <img src="${esc(item.photo)}" alt="">
          <span class="cap"><span>${dot(item.color)} ${CATEGORIES[slot]}</span><span>${locked ? '🔒' : ''}</span></span>
        </button>`;
    }).join('') + missing;
  }
  renderSaved();
}

async function saveOutfit() {
  const ids = SLOT_ORDER.map((s) => state.outfit[s]).filter(Boolean);
  if (ids.length < 2) { toast('Shuffle an outfit with at least 2 pieces first'); return; }
  const outfit = { id: newId(), itemIds: ids, created: Date.now() };
  await dbPut('outfits', outfit);
  state.outfits.unshift(outfit);
  renderSaved();
  toast('Outfit saved');
}

function renderSaved() {
  const el = $('#savedOutfits');
  const rows = state.outfits.map((o) => {
    const items = o.itemIds.map(itemById).filter(Boolean);
    if (items.length === 0) return '';
    const date = new Date(o.created).toLocaleDateString();
    return `
      <div class="saved-row">
        <div class="thumbs">${items.map((i) => `<img src="${esc(i.photo)}" alt="${esc(itemTitle(i))}">`).join('')}</div>
        <div class="actions">
          <button type="button" class="small" data-load="${esc(o.id)}">Show</button>
          <button type="button" class="small ghost danger" data-del-outfit="${esc(o.id)}" aria-label="Delete outfit from ${date}">Delete</button>
        </div>
      </div>`;
  }).join('');
  el.innerHTML = rows || '<p class="hint">No saved outfits yet.</p>';
}

function loadOutfit(id) {
  const o = state.outfits.find((x) => x.id === id);
  if (!o) return;
  state.outfit = {};
  state.locked.clear();
  for (const itemId of o.itemIds) {
    const item = itemById(itemId);
    if (item) state.outfit[item.category] = item.id;
  }
  renderOutfits();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

async function deleteOutfit(id) {
  if (!confirm('Delete this saved outfit?')) return;
  await dbDelete('outfits', id);
  state.outfits = state.outfits.filter((o) => o.id !== id);
  renderSaved();
}

/* =========================================================
   BACKUP (export / import a JSON file)
   ========================================================= */
function exportBackup() {
  const data = {
    app: 'closet-sort', version: 1, exported: new Date().toISOString(),
    items: state.items, outfits: state.outfits,
  };
  const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `closet-sort-backup-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  toast(`Backup downloaded (${state.items.length} items)`);
}

function cleanItem(raw) {
  if (!raw || typeof raw.id !== 'string') return null;
  if (typeof raw.photo !== 'string' || !raw.photo.startsWith('data:image/')) return null;
  if (!CATEGORIES[raw.category] || !COLORS[raw.color] || !CONDITIONS[raw.condition]) return null;
  const price = Number(raw.price);
  return {
    id: raw.id,
    photo: raw.photo,
    category: raw.category,
    color: raw.color,
    brand: String(raw.brand ?? '').slice(0, 60),
    style: STYLES[raw.style] ? raw.style : 'everyday',
    condition: raw.condition,
    price: raw.price != null && Number.isFinite(price) ? Math.max(0, Math.round(price)) : null,
    status: STATUSES[raw.status] ? raw.status : 'undecided',
    created: Number(raw.created) || Date.now(),
  };
}

async function importBackup(event) {
  const file = event.target.files[0];
  event.target.value = '';
  if (!file) return;
  let data;
  try {
    data = JSON.parse(await file.text());
  } catch {
    toast("That file isn't a Closet Sort backup");
    return;
  }
  if (!data || data.app !== 'closet-sort' || !Array.isArray(data.items)) {
    toast("That file isn't a Closet Sort backup");
    return;
  }
  let count = 0;
  try {
    for (const raw of data.items) {
      const item = cleanItem(raw);
      if (item) { await dbPut('items', item); count++; }
    }
    for (const raw of Array.isArray(data.outfits) ? data.outfits : []) {
      if (raw && typeof raw.id === 'string' && Array.isArray(raw.itemIds)) {
        await dbPut('outfits', {
          id: raw.id,
          itemIds: raw.itemIds.filter((x) => typeof x === 'string'),
          created: Number(raw.created) || Date.now(),
        });
      }
    }
  } catch {
    toast('Restore stopped — your device storage may be full.');
  }
  await loadAll();
  renderCloset();
  renderOutfits();
  $('#backupDialog').close();
  toast(`Restored ${count} item${count === 1 ? '' : 's'}`);
}

/* =========================================================
   NAVIGATION + EVENT WIRING
   ========================================================= */
function showView(name) {
  document.querySelectorAll('.view').forEach((v) => { v.hidden = v.id !== `view-${name}`; });
  document.querySelectorAll('.tabbar button').forEach((b) => {
    if (b.dataset.view === name) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  });
  window.scrollTo(0, 0);
  if (name === 'outfits') renderOutfits();
}

function wireEvents() {
  // Bottom tabs
  $('.tabbar').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-view]');
    if (!btn) return;
    if (btn.dataset.view === 'add' && !state.editingId) resetForm();
    showView(btn.dataset.view);
  });
  document.addEventListener('click', (e) => {
    const go = e.target.closest('[data-goto]');
    if (go) { resetForm(); showView(go.dataset.goto); }
  });

  // Closet filters and cards
  $('#filters').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-filter]');
    if (!btn) return;
    state.filter = btn.dataset.filter;
    renderCloset();
  });
  $('#grid').addEventListener('click', (e) => {
    const card = e.target.closest('.card');
    if (card) openDetail(card.dataset.id);
  });

  // Detail pop-up buttons
  const detail = $('#detailDialog');
  detail.addEventListener('click', (e) => {
    if (e.target === detail) { detail.close(); return; } // tapped the dark backdrop
    const statusBtn = e.target.closest('[data-status]');
    if (statusBtn) { setStatus(state.detailId, statusBtn.dataset.status); return; }
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (act === 'close') detail.close();
    if (act === 'edit') startEdit(state.detailId);
    if (act === 'delete') deleteItem(state.detailId);
  });

  // Form
  $('#photoInput').addEventListener('change', onPhotoChosen);
  $('#itemForm').addEventListener('submit', onSave);
  $('#cancelEdit').addEventListener('click', () => { resetForm(); showView('closet'); });

  // Outfits
  $('#shuffleBtn').addEventListener('click', shuffle);
  $('#saveOutfitBtn').addEventListener('click', saveOutfit);
  $('#outfitBoard').addEventListener('click', (e) => {
    const piece = e.target.closest('[data-slot]');
    if (!piece) return;
    const slot = piece.dataset.slot;
    if (state.locked.has(slot)) state.locked.delete(slot); else state.locked.add(slot);
    renderOutfits();
  });
  $('#savedOutfits').addEventListener('click', (e) => {
    const load = e.target.closest('[data-load]');
    if (load) loadOutfit(load.dataset.load);
    const del = e.target.closest('[data-del-outfit]');
    if (del) deleteOutfit(del.dataset.delOutfit);
  });

  // Backup
  const backup = $('#backupDialog');
  $('#backupBtn').addEventListener('click', () => backup.showModal());
  backup.addEventListener('click', (e) => {
    if (e.target === backup || e.target.closest('[data-close]')) backup.close();
  });
  $('#exportBtn').addEventListener('click', exportBackup);
  $('#importInput').addEventListener('change', importBackup);
}

async function init() {
  const f = $('#itemForm').elements;
  fillSelect(f.category, CATEGORIES);
  fillSelect(f.color, COLORS);
  fillSelect(f.style, STYLES);
  fillSelect(f.condition, CONDITIONS);
  resetForm();
  wireEvents();
  if (DEMO) {
    loadDemo();
  } else {
    try {
      await loadAll();
    } catch {
      toast('This browser blocked storage. Try a normal (non-private) window.');
    }
  }
  renderCloset();
  if (DEMO) {
    const view = params.get('view');
    if (view === 'outfits' || view === 'add') showView(view);
    if (params.get('detail')) openDetail(params.get('detail'));
  }
}

/* ---------- Sample clothes for preview mode ---------- */
const GARMENT_SHAPES = {
  top: 'M30 22 L44 14 Q50 24 56 14 L70 22 L86 36 L76 46 L68 40 L68 88 L32 88 L32 40 L24 46 L14 36 Z',
  bottom: 'M30 12 L70 12 L75 90 L56 90 L50 42 L44 90 L25 90 Z',
  dress: 'M40 10 L60 10 L58 30 L66 40 L82 90 L18 90 L34 40 L42 30 Z',
  outerwear: 'M36 12 L50 22 L64 12 L82 22 L88 80 L75 80 L72 48 L72 90 L28 90 L28 48 L25 80 L12 80 L18 22 Z',
  shoes: 'M14 58 L36 56 L52 68 L80 70 Q90 72 88 84 L14 84 Z',
  accessory: 'M26 42 L74 42 L80 86 L20 86 Z',
};

function garmentPicture(category, colorKey) {
  const fill = colorKey === 'pattern' ? '#c06c84' : COLORS[colorKey].hex;
  const extra = category === 'accessory'
    ? '<path d="M38 42 Q50 16 62 42" fill="none" stroke="#5b5048" stroke-width="3"/>'
    : category === 'outerwear' ? '<path d="M50 22 L50 90" stroke="#5b5048" stroke-width="1.5"/>' : '';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="#f3efe9"/><path d="${GARMENT_SHAPES[category]}" fill="${fill}" stroke="#5b5048" stroke-width="1.5" stroke-linejoin="round"/>${extra}</svg>`;
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}

function loadDemo() {
  const rows = [
    ['d1', 'top', 'navy', 'Madewell', 'everyday', 'likenew', 70, 'keep'],
    ['d2', 'bottom', 'denim', "Levi's", 'everyday', 'good', 40, 'keep'],
    ['d3', 'dress', 'red', 'Gucci', 'designer', 'good', 900, 'sell'],
    ['d4', 'shoes', 'white', '', 'everyday', 'likenew', 65, 'keep'],
    ['d5', 'outerwear', 'brown', '', 'everyday', 'likenew', 180, 'keep'],
    ['d6', 'top', 'pink', '', 'vintage', 'nwt', null, 'undecided'],
    ['d7', 'bottom', 'green', 'Old Navy', 'everyday', 'good', 15, 'donate'],
    ['d8', 'accessory', 'beige', '', 'everyday', 'good', 35, 'keep'],
  ];
  state.items = rows.map(([id, category, color, brand, style, condition, price, status], n) => ({
    id, photo: garmentPicture(category, color), category, color, brand, style, condition, price, status,
    created: Date.now() - n * 1000,
  }));
  state.outfits = [{ id: 'o1', itemIds: ['d5', 'd1', 'd2', 'd4'], created: Date.now() }];
  state.outfit = { outerwear: 'd5', top: 'd1', bottom: 'd2', shoes: 'd4', accessory: 'd8' };
  state.locked = new Set(['top']);
}

init();
