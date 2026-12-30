/* Journal: a private journal. All data lives in this device's IndexedDB. No network calls. */
{
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const pad = n => String(n).padStart(2, '0');
const dayKey = d => `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December'];
const MC = ['var(--slate)','var(--blue)','var(--mus)','var(--rose)','var(--pink)','var(--mus)','var(--blue)','var(--rose)','var(--pink)','var(--char)','var(--slate)','var(--rose)'];
const CT = m => /slate|char/.test(MC[m]) ? '#fff' : 'var(--ink)';
document.documentElement.style.setProperty('--navc', ['var(--slate)','var(--blue)','var(--mus)','var(--rose)','var(--pink)','var(--mus)','var(--blue)','var(--rose)','var(--pink)','var(--char)','var(--slate)','var(--rose)'][new Date().getMonth()]);
const WD = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
const APP_VERSION = 'dev';
const isNative = !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());

/* ---------- database ---------- */
let dbp;
function db() {
  return dbp ??= new Promise((res, rej) => {
    const r = indexedDB.open('daybook', 2);
    r.onupgradeneeded = () => {
      const d = r.result;
      if (!d.objectStoreNames.contains('entries')) d.createObjectStore('entries', { keyPath: 'id' }).createIndex('date', 'date');
      if (!d.objectStoreNames.contains('media')) d.createObjectStore('media', { keyPath: 'id' });
      if (!d.objectStoreNames.contains('notes')) d.createObjectStore('notes', { keyPath: 'id' });
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function tx(store, mode, fn) {
  const d = await db();
  return new Promise((res, rej) => {
    const t = d.transaction(store, mode);
    let out;
    Promise.resolve(fn(t.objectStore(store))).then(v => out = v);
    t.oncomplete = () => res(out);
    t.onerror = () => rej(t.error);
    t.onabort = () => rej(t.error);
  });
}
const req = r => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
const allEntries = () => tx('entries', 'readonly', s => req(s.getAll()));
const putEntry = e => tx('entries', 'readwrite', s => { s.put(e); });
const delEntry = id => tx('entries', 'readwrite', s => { s.delete(id); });
const getMedia = id => tx('media', 'readonly', s => req(s.get(id)));
const putMedia = m => tx('media', 'readwrite', s => { s.put(m); });
const delMedia = ids => tx('media', 'readwrite', s => { ids.forEach(i => s.delete(i)); });
const allMedia = () => tx('media', 'readonly', s => req(s.getAll()));
const allNotes = () => tx('notes', 'readonly', s => req(s.getAll()));
const putNote = n => tx('notes', 'readwrite', s => { s.put(n); });
const delNote = id => tx('notes', 'readwrite', s => { s.delete(id); });

if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});

/* ---------- dialog ---------- */
function ask(msg, yes = 'OK', danger = false) {
  return new Promise(res => {
    $('dlg-msg').textContent = msg;
    $('dlg-yes').textContent = yes;
    $('dlg-yes').className = danger ? 'btn warn' : 'btn';
    $('dlg').classList.add('on');
    const done = v => { $('dlg').classList.remove('on'); $('dlg-yes').onclick = $('dlg-no').onclick = null; res(v); };
    $('dlg-yes').onclick = () => done(true);
    $('dlg-no').onclick = () => done(false);
  });
}

/* ---------- views ---------- */
let view = 'home';
function show(v, push = true) {
  if (view === 'note' && v !== 'note') closeNote();
  view = v;
  document.querySelectorAll('.view').forEach(s => s.classList.toggle('on', s.id === 'v-' + v));
  document.querySelectorAll('nav button').forEach(b => b.classList.toggle('on', b.dataset.v === v || (v === 'note' && b.dataset.v === 'notes')));
  if (v === 'home') renderHome();
  if (v === 'otd') renderOtd();
  if (v === 'notes') renderNotes();
  if (v === 'note' && !curNote) { view = 'notes'; return show('notes', false); }
  if (push) history.pushState({ v }, '');
  if (v === 'list') renderList();
  if (v === 'set') renderAbout();
  window.scrollTo(0, 0);
}
document.querySelectorAll('nav button').forEach(b => b.onclick = async () => { await flush(); listDay = null; show(b.dataset.v); });
addEventListener('popstate', async e => { await flush(); const v = e.state?.v || 'home'; if (v === 'write' && view !== 'write') await openToday(); show(v, false); });
history.replaceState({ v: 'home' }, '');

/* ---------- editor ---------- */
let cur = null, dirty = false, timer = null;
const urls = [];
function blank(key) {
  const n = new Date(), c = new Date(n);
  if (key) { const [y, m, d] = key.split('-').map(Number); c.setFullYear(y, m - 1, d); }
  return { id: null, created: c.getTime(), updated: n.getTime(), date: key || dayKey(n), title: '', body: '', photos: [] };
}
const isTodayEntry = () => !cur || cur.date === dayKey(new Date());

async function openToday() {
  await flush();
  const today = dayKey(new Date());
  if (cur && cur.date === today) return load(cur);
  const list = (await allEntries()).filter(e => e.date === today).sort((a, b) => b.created - a.created);
  load(list[0] || blank());
}
function longDate(key) {
  const [y, m, d] = key.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return { wd: WD[dt.getDay()], md: `${MONTHS[m - 1]} ${d}`, y };
}
async function load(e) {
  cur = e; dirty = false;
  const L = longDate(e.date), thisYear = new Date().getFullYear();
  const H = hijri(keyToDate(e.date));
  $('w-dateline').textContent = (isTodayEntry() ? `Today · ${L.wd}` : `${L.wd}${L.y !== thisYear ? ' · ' + L.y : ''}`) + ` · ${H.d} ${HM[H.m - 1]}`;
  $('w-day').textContent = L.md;
  $('w-date').value = e.date; $('w-date').max = dayKey(new Date());
  $('w-dateline').style.color = 'color-mix(in srgb,' + MC[+e.date.slice(5, 7) - 1] + ' 55%,#000)';
  $('title').value = e.title || '';
  $('body').value = e.body || '';
  $('w-prompt').classList.remove('on');
  $('w-saved').textContent = e.id ? 'Saved' : '';
  fit();
  await renderPhotos();
}
async function renderPhotos() {
  urls.splice(0).forEach(u => URL.revokeObjectURL(u));
  const box = $('w-photos');
  const figs = [];
  for (const id of cur.photos || []) {
    const m = await getMedia(id);
    if (!m) continue;
    const u = URL.createObjectURL(m.blob); urls.push(u);
    figs.push(`<figure><img src="${u}" alt="" data-id="${esc(id)}"><button data-rm="${esc(id)}" aria-label="Remove photo">×</button></figure>`);
  }
  box.innerHTML = figs.join('');
  box.style.display = figs.length ? '' : 'none';
}
$('w-photos').onclick = async ev => {
  const rm = ev.target.closest('[data-rm]');
  if (rm) {
    if (!await ask('Remove this photo from the entry?', 'Remove', true)) return;
    cur.photos = cur.photos.filter(p => p !== rm.dataset.rm);
    await delMedia([rm.dataset.rm]); await save(true); renderPhotos(); return;
  }
  const img = ev.target.closest('img');
  if (img) { $('viewer').querySelector('img').src = img.src; $('viewer').classList.add('on'); }
};
$('viewer').onclick = () => $('viewer').classList.remove('on');

function fit() { const b = $('body'); b.style.height = 'auto'; b.style.height = Math.max(b.scrollHeight, window.innerHeight * .45) + 'px'; }
function changed() {
  dirty = true; $('w-saved').textContent = 'Writing…'; fit();
  clearTimeout(timer); timer = setTimeout(() => save(), 700);
}
async function save(force) {
  clearTimeout(timer);
  if (!cur || (!dirty && !force)) return;
  cur.title = $('title').value.trim() ? $('title').value : '';
  cur.body = $('body').value;
  const empty = !cur.title.trim() && !cur.body.trim() && !(cur.photos || []).length;
  if (empty && !cur.id) { dirty = false; return; }
  if (!cur.id) cur.id = uid();
  cur.updated = Date.now();
  await putEntry({ ...cur });
  dirty = false; $('w-saved').textContent = 'Saved';
}
const flush = () => save();
$('title').addEventListener('input', changed);
$('body').addEventListener('input', changed);
for (const el of [$('title'), $('body')]) {
  el.addEventListener('focus', () => document.body.classList.add('typing'));
  el.addEventListener('blur', () => { document.body.classList.remove('typing'); flush(); });
}
document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); else if (view === 'write' && cur && !cur.id && cur.date !== dayKey(new Date())) openToday(); });
addEventListener('pagehide', flush);

$('w-back').onclick = async () => { await flush(); history.length > 1 ? history.back() : show('home'); };
$('w-date').addEventListener('change', async () => {
  const v = $('w-date').value; if (!v || !cur || v === cur.date) return;
  cur.title = $('title').value; cur.body = $('body').value;
  const [y, m, d] = v.split('-').map(Number), c = new Date(cur.created); c.setFullYear(y, m - 1, d);
  cur.date = v; cur.created = c.getTime(); dirty = true;
  await save(true);
  await load(cur);
  $('w-saved').textContent = cur.id ? 'Date changed' : '';
});
$('w-new').onclick = async () => { await flush(); await load(blank()); show('write'); $('body').focus(); };
$('w-del').onclick = async () => {
  if (!cur.id) { load(blank()); return; }
  if (!await ask('Delete this entry? This cannot be undone.', 'Delete', true)) return;
  await delMedia(cur.photos || []); await delEntry(cur.id);
  cur = null; dirty = false; history.back();
};
$('w-photo').onchange = async ev => {
  const files = [...ev.target.files]; ev.target.value = '';
  for (const f of files) {
    const id = uid();
    await putMedia({ id, blob: await shrink(f), name: f.name });
    (cur.photos ||= []).push(id);
  }
  await save(true); renderPhotos();
};
/* keep photos reasonably small so the journal stays light */
async function shrink(file) {
  try {
    const bmp = await createImageBitmap(file);
    const max = 1800, k = Math.min(1, max / Math.max(bmp.width, bmp.height));
    if (k === 1 && file.size < 1.5e6) return file;
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    return await new Promise(r => c.toBlob(b => r(b || file), 'image/jpeg', .85));
  } catch { return file; }
}

const PROMPTS = [
  'What made you smile today, even a little?', 'What is weighing on your mind right now?',
  'Describe one small moment from today you want to remember.', 'What are three things you are grateful for today?',
  'What did your children say or do today that you want to keep?', 'What would make tomorrow feel lighter?',
  'Who did you think about today, and why?', 'What did you learn about yourself this week?',
  'What is something you are looking forward to?', 'Write a short dua or hope for someone you love.',
  'What drained your energy today, and what restored it?', 'If today had a title, what would it be?',
  'What is one thing you did well today?', 'What are you carrying that you could set down?',
  'Describe where you are right now: the sounds, the light, the feeling.', 'What surprised you today?'
];
$('w-inspire').onclick = () => {
  const p = $('w-prompt');
  p.textContent = PROMPTS[Math.floor(Math.random() * PROMPTS.length)];
  p.classList.add('on');
  if (!$('title').value.trim() && !$('body').value.trim()) $('body').placeholder = 'Take your time…';
};


/* ---------- Islamic date & occasions ---------- */
const HM = ['Muharram','Safar','Rabi al-Awwal','Rabi al-Thani','Jumada al-Ula','Jumada al-Thani','Rajab',"Sha'ban",'Ramadan','Shawwal',"Dhu al-Qa'dah",'Dhu al-Hijjah'];
const OCC_SUNNI = {
  '1-1': 'Islamic New Year', '1-10': 'Ashura', '3-12': 'Mawlid an-Nabi ﷺ', '7-1': 'Rajab begins', '7-27': "Isra and Mi'raj",
  '8-15': "Nisf Sha'ban", '9-1': 'Ramadan begins', '9-27': 'Laylat al-Qadr (27th)', '10-1': 'Eid al-Fitr', '12-9': 'Day of Arafah', '12-10': 'Eid al-Adha'
};
const OCC = {
  '1-1': 'Islamic New Year', '1-10': 'Ashura', '2-20': 'Arbaeen', '2-28': 'Wafat of the Prophet ﷺ and Imam Hasan',
  '3-17': 'Mawlid an-Nabi ﷺ and birth of Imam Jafar al-Sadiq', '6-3': 'Martyrdom of Sayyida Fatima al-Zahra',
  '6-20': 'Birth of Sayyida Fatima al-Zahra', '7-1': 'Rajab begins', '7-13': 'Birth of Imam Ali', '7-27': "Mab'ath",
  '8-3': 'Birth of Imam Husayn', '8-15': "Nisf Sha'ban, birth of Imam al-Mahdi", '9-1': 'Ramadan begins',
  '9-15': 'Birth of Imam Hasan', '9-19': 'Laylat al-Qadr (19th)', '9-21': 'Martyrdom of Imam Ali, Laylat al-Qadr (21st)',
  '9-23': 'Laylat al-Qadr (23rd)', '10-1': 'Eid al-Fitr', '12-9': 'Day of Arafah', '12-10': 'Eid al-Adha',
  '12-18': 'Eid al-Ghadir', '12-24': 'Eid al-Mubahala'
};
const setting = (k, d) => { try { return localStorage.getItem('daybook.' + k) ?? d; } catch { return d; } };
const setSetting = (k, v) => { try { localStorage.setItem('daybook.' + k, v); } catch {} };
let hfmt;
function hijri(date) {
  const d = new Date(date); d.setDate(d.getDate() + (+setting('hadj', 0)));
  try {
    hfmt ??= new Intl.DateTimeFormat('en-u-ca-islamic-umalqura-nu-latn', { day: 'numeric', month: 'numeric', year: 'numeric' });
    const o = {}; hfmt.formatToParts(d).forEach(p => o[p.type] = +p.value);
    return { d: o.day, m: o.month, y: o.year };
  } catch { return { d: '', m: 1, y: '' }; }
}
const occasion = date => { const set = setting('occ', 'shia'); if (set === 'none') return ''; const h = hijri(date); return (set === 'sunni' ? OCC_SUNNI : OCC)[h.m + '-' + h.d] || ''; };
const keyToDate = k => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };

/* ---------- moon phase (calculated on the phone, no internet) ---------- */
function moonPhase(date) {
  const syn = 29.530588853, ref = Date.UTC(2000, 0, 6, 18, 14);
  const d = new Date(date); d.setHours(20, 0, 0, 0);
  const age = (((d - ref) / 864e5) % syn + syn) % syn;
  return { p: age / syn, age, lit: (1 - Math.cos(2 * Math.PI * age / syn)) / 2 };
}
function drawMoon(date) {
  const { p, age, lit } = moonPhase(date), R = 44;
  const names = [[1.85, 'New moon'], [5.54, 'Waxing crescent'], [9.23, 'First quarter'], [12.92, 'Waxing gibbous'], [16.61, 'Full moon'], [20.3, 'Waning gibbous'], [23.99, 'Last quarter'], [27.68, 'Waning crescent'], [99, 'New moon']];
  const name = names.find(n => age < n[0])[1];
  const rx = Math.abs(Math.cos(2 * Math.PI * p)) * R;
  let d;
  if (p < .5) d = `M0,${-R} A${R},${R} 0 0 1 0,${R} A${rx},${R} 0 0 ${p < .25 ? 0 : 1} 0,${-R}Z`;
  else d = `M0,${-R} A${R},${R} 0 0 0 0,${R} A${rx},${R} 0 0 ${p > .75 ? 1 : 0} 0,${-R}Z`;
  $('h-moon').innerHTML = `<circle r="${R}" fill="#e2e2de" stroke="none"/>${lit > .005 ? `<path d="${d}" fill="#f6dd96" stroke="none"/>` : ''}<circle r="${R}" fill="none" stroke="#d2d2cd" stroke-width="1.5"/>`;
  $('h-moonbox').setAttribute('aria-label', name); $('h-moonbox').title = name;
}

/* ---------- home ---------- */
let calY, calM, listDay = null;
async function renderHome() {
  const now = new Date(), today = dayKey(now), H = hijri(now);
  $('h-hijri').textContent = `${H.d} ${HM[H.m - 1]} ${H.y}`;
  $('h-greg').textContent = `${MONTHS[now.getMonth()]} ${now.getDate()}`;
  $('h-wday').textContent = WD[now.getDay()];
  drawMoon(now);
  let occ = occasion(now) ? `<div class="occ">${esc(occasion(now))}</div>` : '';
  if (!occ) for (let i = 1; i <= 10; i++) {
    const d = new Date(now); d.setDate(d.getDate() + i);
    const o = occasion(d);
    if (o) { occ = `<div class="occ soon">${esc(o)} ${i === 1 ? 'tomorrow' : 'in ' + i + ' days'}</div>`; break; }
  }
  $('h-occ').innerHTML = occ;
  const name = setting('name', '').trim();
  $('h-salam').textContent = name ? `Salam, ${name}` : 'Salam';

  const all = await allEntries();
  const todays = all.filter(e => e.date === today).sort((a, b) => b.created - a.created);
  const snip = $('h-snip');
  if (todays.length) { snip.hidden = false; snip.textContent = (todays[0].title || todays[0].body || '').trim().slice(0, 160) || 'Photo entry'; $('h-cta').textContent = 'Continue writing'; }
  else { snip.hidden = true; $('h-cta').textContent = 'Start writing'; }

  if (calY == null) { calY = now.getFullYear(); calM = now.getMonth(); }
  renderCal(all);

  const md = today.slice(5), yr = now.getFullYear();
  const past = all.filter(e => e.date.slice(5) === md && +e.date.slice(0, 4) < yr).sort((x, y) => y.date.localeCompare(x.date));
  $('h-peek').hidden = false; $('h-peek').dataset.go = 'otd';
  if (!past.length) {
    const notes = (await allNotes()).filter(n => n.title.trim() || n.items.some(i => i.text.trim())).sort((a, b) => b.updated - a.updated);
    const n = notes[0];
    if (n) {
      const st = n.items.filter(i => i.text.trim()), last = st.map(i => i.date).sort().pop();
      $('h-peek').dataset.go = 'note:' + n.id;
      $('h-peek').style.setProperty('--c', noteColor(n));
      $('peek-ago').textContent = `Ongoing note · ${st.length} ${st.length === 1 ? 'story' : 'stories'}${last ? ' · last added ' + shortDate(last) : ''}`;
      $('peek-txt').textContent = n.title.trim() || 'Untitled note';
    } else {
      $('h-peek').dataset.go = 'new-note';
      $('h-peek').style.setProperty('--c', 'var(--mus)');
      $('peek-ago').textContent = 'Ongoing notes';
      $('peek-txt').textContent = 'Start a topic you keep adding stories to';
    }
  } else {
    const n = yr - +past[0].date.slice(0, 4);
    $('peek-ago').textContent = `On this day · ${n === 1 ? '1 year ago' : n + ' years ago'}${past.length > 1 ? ` · +${past.length - 1} more` : ''}`;
    $('h-peek').style.setProperty('--c', MC[+past[0].date.slice(5, 7) - 1]);
    $('peek-txt').textContent = (past[0].title || past[0].body || 'Photo entry').trim().split('\n')[0];
  }
}
async function renderOtd() {
  const now = new Date(), today = dayKey(now), all = await allEntries();
  $('otd-sub').textContent = `${MONTHS[now.getMonth()]} ${now.getDate()} in past years`;
  const md = today.slice(5), yr = now.getFullYear();
  const past = all.filter(e => e.date.slice(5) === md && +e.date.slice(0, 4) < yr).sort((a, b) => b.date.localeCompare(a.date));
  $('h-otd').innerHTML = past.length ? past.map(e => {
    const n = yr - +e.date.slice(0, 4);
    return `<button class="card" data-id="${esc(e.id)}"><div class="t"><div class="ago"><span class="tab" style="--c:${MC[+e.date.slice(5, 7) - 1]};--ct:${CT(+e.date.slice(5, 7) - 1)}">${n === 1 ? '1 year ago' : n + ' years ago'} · ${e.date.slice(0, 4)}</span></div>${e.title ? `<h3>${esc(e.title)}</h3>` : ''}<p>${esc((e.body || '').slice(0, 220)) || '<i>Photo entry</i>'}</p></div></button>`;
  }).join('') : `<p class="muted" style="margin:0 4px 20px">Entries you wrote on ${MONTHS[now.getMonth()]} ${now.getDate()} in past years will show up here.</p>`;
}
$('h-peek').onclick = async () => {
  const g = $('h-peek').dataset.go || 'otd';
  if (g === 'otd') show('otd');
  else if (g === 'new-note') { show('notes'); await newNote(); }
  else await openNote(g.slice(5));
};
$('otd-back').onclick = () => history.back();
$('h-hello').onclick = async () => { await openToday(); show('write'); };
$('h-otd').onclick = async ev => { const c = ev.target.closest('.card'); if (!c) return; const e = (await allEntries()).find(x => x.id === c.dataset.id); if (e) { await load(e); show('write'); } };
$('c-prev').onclick = async () => { if (--calM < 0) { calM = 11; calY--; } renderCal(await allEntries()); };
$('c-next').onclick = async () => { if (++calM > 11) { calM = 0; calY++; } renderCal(await allEntries()); };

function monthEntries(all, y, m) { const p = `${y}-${pad(m + 1)}-`; return all.filter(e => e.date.startsWith(p)); }
function renderCal(all) {
  const now = new Date(), today = dayKey(now);
  const isCur = calY === now.getFullYear() && calM === now.getMonth();
  $('c-title').textContent = `${MONTHS[calM]} ${calY}`;
  document.querySelector('.cal').style.setProperty('--mc', MC[calM]); document.querySelector('.cal').style.setProperty('--mct', CT(calM));
  $('c-next').style.visibility = isCur ? 'hidden' : '';
  const ms = monthEntries(all, calY, calM);
  const count = {}; ms.forEach(e => count[e.date] = (count[e.date] || 0) + 1);
  const first = new Date(calY, calM, 1), days = new Date(calY, calM + 1, 0).getDate();
  let g = ['S','M','T','W','T','F','S'].map(d => `<span class="wd">${d}</span>`).join('');
  for (let i = 0; i < first.getDay(); i++) g += '<span></span>';
  for (let d = 1; d <= days; d++) {
    const k = `${calY}-${pad(calM + 1)}-${pad(d)}`, dt = new Date(calY, calM, d), o = occasion(dt);
    const cls = [count[k] ? 'has' : '', count[k] > 1 ? 'many' : '', k === today ? 'today' : '', k > today ? 'future' : '', o ? 'occ-d' : ''].join(' ');
    g += `<button class="${cls}" data-k="${k}" aria-label="${MONTHS[calM]} ${d}${count[k] ? ', ' + count[k] + ' entries' : ''}${o ? ', ' + esc(o) : ''}" title="${esc(o)}">${d}</button>`;
  }
  $('c-grid').innerHTML = g;
  $('c-ins').innerHTML = insights(all, ms, isCur);
}
$('c-grid').onclick = async ev => {
  const b = ev.target.closest('button[data-k]'); if (!b) return;
  if (!b.classList.contains('has')) {
    if (b.classList.contains('future')) return;
    if (b.dataset.k === dayKey(new Date())) { await openToday(); show('write'); return; }
    const L = longDate(b.dataset.k);
    if (!await ask(`Write an entry for ${L.wd}, ${L.md}${L.y !== new Date().getFullYear() ? ', ' + L.y : ''}?`, 'Write')) return;
    await flush(); await load(blank(b.dataset.k)); show('write'); $('body').focus(); return;
  }
  const list = (await allEntries()).filter(e => e.date === b.dataset.k);
  if (list.length === 1) { await load(list[0]); show('write'); }
  else { listDay = b.dataset.k; $('q').value = ''; show('list'); }
};
function insights(all, ms, isCur) {
  if (ms.length < 3) return isCur ? 'Write on a few more days to see your rhythm.' : `Not enough entries in ${MONTHS[calM]} to show a rhythm.`;
  const wd = Array(7).fill(0); ms.forEach(e => wd[keyToDate(e.date).getDay()]++);
  const max = Math.max(...wd);
  const tops = wd.map((n, i) => n === max && n > 1 ? WD[i] + 's' : '').filter(Boolean);
  const TB = [['in the morning', h => h >= 5 && h < 12], ['in the afternoon', h => h >= 12 && h < 17], ['in the evening', h => h >= 17 && h < 22], ['late at night', () => true]];
  const tc = [0, 0, 0, 0];
  ms.forEach(e => { const hr = new Date(e.created).getHours(); tc[TB.findIndex(t => t[1](hr))]++; });
  const tTop = tc.indexOf(Math.max(...tc));
  const tod = tc[tTop] / ms.length >= .5 ? `<b>${TB[tTop][0]}</b>` : '';
  const days = tops.length && tops.length <= 2 ? `<b>${tops.join(' and ')}</b>` : '';
  const lead = isCur ? 'You tend to write' : `In ${MONTHS[calM]} you mostly wrote`;
  if (days && tod) return `${lead} on ${days}, ${tod}.`;
  if (days) return `${lead} on ${days}.`;
  if (tod) return `${lead} ${tod}.`;
  return isCur ? 'No set rhythm yet this month. You write whenever something is on your mind.' : `No set rhythm in ${MONTHS[calM]}.`;
}

/* ---------- settings: name & Islamic date ---------- */
$('s-name').value = setting('name', '');
$('s-name').addEventListener('input', () => setSetting('name', $('s-name').value));
$('s-adj').value = String(setting('hadj', 0));
$('s-adj').onchange = () => setSetting('hadj', $('s-adj').value);
$('s-occ').value = setting('occ', 'shia');
$('s-occ').onchange = () => setSetting('occ', $('s-occ').value);

/* ---------- welcome & tour (shown once) ---------- */
let oStep = 0;
function oGo(n) {
  oStep = Math.max(0, Math.min(7, n));
  document.querySelectorAll('.ostep').forEach(el => el.classList.toggle('on', +el.dataset.s === oStep));
  const name = $('o-name').value.trim();
  $('o-salam').textContent = name ? `Salam, ${name}` : 'Salam';
  $('o-ready').textContent = name ? `You're all set, ${name}` : "You're all set";
  if (oStep === 2) oHijri();
  $('onb').scrollTop = 0;
  if (oStep === 1) setTimeout(() => $('o-name').focus(), 150);
}
function oHijri() {
  setSetting('hadj', $('o-adj').value);
  const H = hijri(new Date());
  $('o-hpre').textContent = `Today will show as ${H.d} ${HM[H.m - 1]} ${H.y}.`;
}
function openTour(fromSettings) {
  $('o-name').value = setting('name', '');
  const occ = setting('occ', 'shia');
  document.querySelectorAll('input[name=o-occ]').forEach(r => r.checked = r.value === occ);
  $('o-adj').value = String(setting('hadj', 0));
  $('onb').classList.add('on');
  oGo(fromSettings ? 3 : 0);
}
async function closeTour(then) {
  setSetting('name', $('o-name').value.trim());
  const occ = document.querySelector('input[name=o-occ]:checked'); if (occ) setSetting('occ', occ.value);
  setSetting('hadj', $('o-adj').value);
  setSetting('onboarded', '1');
  $('onb').classList.remove('on');
  $('s-name').value = setting('name', ''); $('s-occ').value = setting('occ', 'shia'); $('s-adj').value = String(setting('hadj', 0));
  if (then === 'write') { await openToday(); show('write'); }
  else if (then === 'import') { show('set'); setTimeout(() => $('gj-file').closest('.panel').scrollIntoView({ block: 'start' }), 60); }
  else show('home');
}
$('onb').addEventListener('click', ev => {
  if (ev.target.closest('[data-next]')) oGo(oStep + 1);
  else if (ev.target.closest('[data-back]')) oGo(oStep - 1);
  else { const d = ev.target.closest('[data-done]'); if (d) { if (oStep < 7 && !$('onb').dataset.again) oGo(7); else closeTour(d.dataset.done); } }
});
$('o-name').addEventListener('keydown', ev => { if (ev.key === 'Enter') { ev.preventDefault(); oGo(2); } });
$('o-adj').onchange = oHijri;
$('s-tour').onclick = () => { $('onb').dataset.again = '1'; openTour(true); };

/* ---------- entries list ---------- */
let listUrls = [];
const io = 'IntersectionObserver' in window ? new IntersectionObserver(async ents => {
  for (const en of ents) {
    if (!en.isIntersecting) continue;
    io.unobserve(en.target);
    const m = await getMedia(en.target.dataset.mid);
    if (m) { const u = URL.createObjectURL(m.blob); listUrls.push(u); en.target.src = u; }
  }
}, { rootMargin: '300px' }) : null;

function snippet(text, q) {
  const t = text.replace(/\s+/g, ' ').trim();
  if (!q) return esc(t.slice(0, 220));
  const i = t.toLowerCase().indexOf(q);
  if (i < 0) return esc(t.slice(0, 220));
  const s = Math.max(0, i - 60), part = t.slice(s, s + 220), j = i - s;
  return (s ? '…' : '') + esc(part.slice(0, j)) + '<mark>' + esc(part.slice(j, j + q.length)) + '</mark>' + esc(part.slice(j + q.length));
}
async function renderList() {
  listUrls.splice(0).forEach(u => URL.revokeObjectURL(u));
  const q = $('q').value.trim().toLowerCase();
  let all = (await allEntries()).sort((a, b) => b.date.localeCompare(a.date) || b.created - a.created);
  const total = all.length;
  if (q) all = all.filter(e => (e.title + '\n' + e.body).toLowerCase().includes(q));
  if (listDay) all = all.filter(e => e.date === listDay);
  $('stats').textContent = q ? `${all.length} of ${total} entries` : total ? `${total} ${total === 1 ? 'entry' : 'entries'}` : '';
  if (listDay) { const L = longDate(listDay); $('stats').innerHTML = `Showing ${esc(L.wd)}, ${esc(L.md)}, ${L.y} · <button id="clr" style="color:var(--olive);font-weight:600;min-height:32px">Show all</button>`; $('clr').onclick = () => { listDay = null; renderList(); }; }
  if (!all.length) {
    $('list').innerHTML = `<div class="empty">${q ? 'Nothing matches that search.' : 'Your entries will appear here.<br>Tap Today to start writing.'}</div>`;
    return;
  }
  let lastM = '', html = '';
  for (const e of all) {
    const [y, m, d] = e.date.split('-').map(Number);
    const mk = `${MONTHS[m - 1]} ${y}`;
    if (mk !== lastM) { html += `<div class="month"><span class="tab" style="--c:${MC[m - 1]};--ct:${CT(m - 1)}">${mk}</span></div>`; lastM = mk; }
    const wd = WD[new Date(y, m - 1, d).getDay()].slice(0, 3);
    const title = e.title?.trim() ? `<h3>${snippet(e.title, q)}</h3>` : '';
    const thumb = e.photos?.length ? `<img alt="" data-mid="${esc(e.photos[0])}">` : '';
    html += `<button class="card" style="--c:${MC[m - 1]}" data-id="${esc(e.id)}"><div class="d"><b>${d}</b><span>${wd}</span></div><div class="t">${title}<p>${snippet(e.body || '', q) || '<i>Photo entry</i>'}</p></div>${thumb}</button>`;
  }
  $('list').innerHTML = html;
  $('list').querySelectorAll('img[data-mid]').forEach(img => io ? io.observe(img) : getMedia(img.dataset.mid).then(m => m && (img.src = URL.createObjectURL(m.blob))));
}
$('q').addEventListener('input', () => { clearTimeout(renderList.t); renderList.t = setTimeout(renderList, 150); });
$('list').onclick = async ev => {
  const c = ev.target.closest('.card'); if (!c) return;
  await flush();
  const e = (await allEntries()).find(x => x.id === c.dataset.id);
  if (e) { await load(e); show('write'); }
};

/* ---------- Google Journal import ---------- */
const MON = { jan:0, feb:1, mar:2, apr:3, may:4, jun:5, jul:6, aug:7, sep:8, oct:9, nov:10, dec:11 };
const MRE = '(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\\.?';
const TRE = '(?:[^\\d\\n]{0,8}(\\d{1,2})[:.](\\d{2})\\s*([ap])?\\.?\\s*m?\\.?)?';
function hm(h, mi, ap) {
  h = h ? +h : 12; mi = mi ? +mi : 0;
  if (ap) { ap = ap.toLowerCase(); if (ap === 'p' && h < 12) h += 12; if (ap === 'a' && h === 12) h = 0; }
  return [h, mi];
}
function findDate(s) {
  if (!s) return null;
  const c = [];
  let m;
  if ((m = /(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/.exec(s))) c.push({ i: m.index, d: new Date(+m[1], m[2] - 1, +m[3], ...(m[4] ? [+m[4], +m[5]] : [12, 0])) });
  if ((m = new RegExp(MRE + '\\s+(\\d{1,2})(?:st|nd|rd|th)?,?\\s+(\\d{4})' + TRE, 'i').exec(s))) c.push({ i: m.index, d: new Date(+m[3], MON[m[1].slice(0, 3).toLowerCase()], +m[2], ...hm(m[4], m[5], m[6])) });
  if ((m = new RegExp('(\\d{1,2})(?:st|nd|rd|th)?\\s+' + MRE + ',?\\s+(\\d{4})' + TRE, 'i').exec(s))) c.push({ i: m.index, d: new Date(+m[3], MON[m[2].slice(0, 3).toLowerCase()], +m[1], ...hm(m[4], m[5], m[6])) });
  if ((m = /\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/.exec(s))) c.push({ i: m.index, d: new Date(+m[3], m[1] - 1, +m[2], 12) });
  if ((m = /\b(20\d{2})(\d{2})(\d{2})(?:[_T-]?(\d{2})(\d{2}))?\b/.exec(s))) c.push({ i: m.index, d: new Date(+m[1], m[2] - 1, +m[3], ...(m[4] ? [+m[4], +m[5]] : [12, 0])) });
  const ok = c.filter(x => !isNaN(x.d) && x.d.getFullYear() > 1990 && x.d.getFullYear() < 2100).sort((a, b) => a.i - b.i);
  return ok[0]?.d || null;
}
const BLOCK = /^(P|DIV|H[1-6]|LI|UL|OL|SECTION|ARTICLE|HEADER|FOOTER|BLOCKQUOTE|PRE|TR|TABLE|FIGURE|FIGCAPTION|HR)$/;
function toText(node) {
  let out = '';
  const walk = n => {
    if (n.nodeType === 3) { out += n.nodeValue.replace(/\s+/g, ' '); return; }
    if (n.nodeType !== 1) return;
    const tag = n.tagName;
    if (/^(SCRIPT|STYLE|HEAD|NOSCRIPT|TEMPLATE|SVG|IMG|VIDEO|AUDIO|BUTTON|NAV)$/.test(tag)) return;
    if (tag === 'BR') { out += '\n'; return; }
    const block = BLOCK.test(tag);
    if (block) out += '\n';
    if (tag === 'LI') out += '• ';
    n.childNodes.forEach(walk);
    if (block) out += '\n';
  };
  walk(node);
  return out.split('\n').map(l => l.trim()).join('\n').replace(/\n{3,}/g, '\n\n').trim();
}
const dateLike = l => l.length < 70 && !!findDate(l);
function joinPath(dir, rel) {
  const parts = (dir ? dir.split('/') : []).concat(rel.split('/'));
  const out = [];
  for (const p of parts) { if (!p || p === '.') continue; if (p === '..') out.pop(); else out.push(p); }
  return out.join('/');
}
const MIME = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', heic: 'image/heic', heif: 'image/heif', avif: 'image/avif' };

let pending = null;
async function parseGoogleZip(file, prog) {
  const zip = await JSZip.loadAsync(file);
  const names = Object.keys(zip.files).filter(n => !zip.files[n].dir);
  const byBase = {};
  names.forEach(n => byBase[n.split('/').pop().toLowerCase()] = n);
  let html = names.filter(n => /\.html?$/i.test(n));
  if (html.length > 1) html = html.filter(n => !/(^|\/)index\.html?$/i.test(n));
  const out = []; let undated = 0, skippedMedia = 0;
  for (let k = 0; k < html.length; k++) {
    prog((k + 1) / html.length);
    const path = html[k], dir = path.split('/').slice(0, -1).join('/');
    const doc = new DOMParser().parseFromString(await zip.file(path).async('string'), 'text/html');
    let nodes = [...doc.querySelectorAll('article')];
    if (nodes.length < 2) {
      const ent = [...doc.querySelectorAll('[class*="entry" i]')].filter(el => !el.parentElement.closest('[class*="entry" i]'));
      nodes = ent.length > 1 ? ent : [doc.body || doc.documentElement];
    }
    const single = nodes.length === 1;
    for (const node of nodes) {
      /* date: explicit markup first, then visible text, then file name, then file time */
      let when = null;
      const t = node.querySelector('time[datetime]') || (single && doc.querySelector('time[datetime]'));
      if (t) when = findDate(t.getAttribute('datetime')) || new Date(t.getAttribute('datetime'));
      if (!when || isNaN(when)) {
        const meta = single && doc.querySelector('meta[name*="date" i],meta[property*="date" i],meta[name*="created" i]');
        when = meta ? findDate(meta.content) : null;
      }
      const dataDate = node.closest('[data-date],[data-timestamp],[data-created]') || node.querySelector('[data-date],[data-timestamp],[data-created]');
      if (!when && dataDate) { const v = dataDate.dataset.date || dataDate.dataset.timestamp || dataDate.dataset.created; when = /^\d{10,13}$/.test(v) ? new Date(+v * (v.length === 10 ? 1000 : 1)) : findDate(v); }
      if (t && t !== node && node.contains(t)) t.remove();
      const text = toText(node);
      if (!when) when = findDate(text.slice(0, 600));
      if (!when) when = findDate(single ? doc.title : '') || findDate(path);
      if (!when) { when = zip.files[path].date || new Date(); undated++; }

      /* title */
      let title = '';
      const h = [...node.querySelectorAll('h1,h2,h3')].map(x => x.textContent.trim()).find(x => x && x.length < 120 && !dateLike(x));
      if (h) title = h;
      else if (single && doc.title && !dateLike(doc.title) && !/^(journal|entry|index|diari)$/i.test(doc.title.trim())) title = doc.title.trim();

      /* body: drop leading date and title lines */
      let lines = text.split('\n');
      while (lines.length && (!lines[0].trim() || dateLike(lines[0]) || lines[0].trim() === title)) lines.shift();
      const body = lines.join('\n').trim();

      /* photos */
      const srcs = new Set();
      node.querySelectorAll('img[src]').forEach(i => srcs.add(i.getAttribute('src')));
      node.querySelectorAll('a[href]').forEach(a => { const h2 = a.getAttribute('href'); if (/\.(jpe?g|png|webp|gif|heic|heif|avif)(\?|#|$)/i.test(h2)) srcs.add(h2); });
      skippedMedia += node.querySelectorAll('video,audio').length;
      const photos = [];
      for (const src of srcs) {
        try {
          let blob;
          if (src.startsWith('data:')) blob = await (await fetch(src)).blob();
          else {
            if (/^[a-z]+:\/\//i.test(src)) continue;
            const rel = decodeURIComponent(src.split(/[?#]/)[0]);
            const zp = zip.file(joinPath(dir, rel)) ? joinPath(dir, rel) : byBase[rel.split('/').pop().toLowerCase()];
            if (!zp || !zip.file(zp)) continue;
            const ext = zp.split('.').pop().toLowerCase();
            blob = new Blob([await zip.file(zp).async('arraybuffer')], { type: MIME[ext] || 'application/octet-stream' });
          }
          photos.push(blob);
        } catch {}
      }
      if (!title && !body && !photos.length) continue;
      out.push({ when, title, body, photos });
    }
  }
  return { entries: out.sort((a, b) => b.when - a.when), undated, skippedMedia };
}

$('gj-file').onchange = async ev => {
  const f = ev.target.files[0]; ev.target.value = '';
  if (!f) return;
  const prev = $('gj-prev'), bar = $('gj-prog');
  bar.style.display = 'block'; prev.textContent = 'Reading your export…';
  try {
    const r = await parseGoogleZip(f, p => bar.firstElementChild.style.width = Math.round(p * 100) + '%');
    bar.style.display = 'none';
    if (!r.entries.length) { prev.innerHTML = 'I couldn\'t find any entries in that file. Make sure it\'s the .zip from Journal\'s "Export your journal" option.'; return; }
    const existing = new Set((await allEntries()).map(e => e.importKey).filter(Boolean));
    r.entries.forEach(e => e.key = dayKey(e.when) + '|' + (e.title + e.body).slice(0, 80));
    const fresh = r.entries.filter(e => !existing.has(e.key));
    pending = fresh;
    const nPhotos = fresh.reduce((n, e) => n + e.photos.length, 0);
    const oldest = r.entries[r.entries.length - 1].when, newest = r.entries[0].when;
    const fmt = d => `${MONTHS[d.getMonth()].slice(0, 3)} ${d.getDate()}, ${d.getFullYear()}`;
    const ex = fresh.slice(0, 3).map(e => `<div class="ex"><b>${fmt(e.when)}</b>${e.title ? ' · ' + esc(e.title) : ''}<br><span class="muted">${esc((e.body || '').slice(0, 120))}${e.body.length > 120 ? '…' : ''}</span></div>`).join('');
    prev.innerHTML = `<p><b>Found ${r.entries.length} entries</b> from ${fmt(oldest)} to ${fmt(newest)}${nPhotos ? `, with ${nPhotos} photo${nPhotos === 1 ? '' : 's'}` : ''}.`
      + (r.entries.length - fresh.length ? ` ${r.entries.length - fresh.length} are already here and will be skipped.` : '')
      + (r.undated ? ` ${r.undated} had no readable date, so they use the file's date.` : '')
      + (r.skippedMedia ? ` Audio and video (${r.skippedMedia}) are not carried over.` : '')
      + `</p><p class="muted">Check that these look right:</p>${ex}`
      + (fresh.length ? `<div class="row" style="margin-top:12px"><button class="btn" id="gj-go">Import ${fresh.length} entries</button></div>` : '');
    const go = $('gj-go');
    if (go) go.onclick = importPending;
  } catch (err) {
    bar.style.display = 'none';
    prev.textContent = 'That file couldn\'t be opened as a zip. (' + (err.message || err) + ')';
  }
};
async function importPending() {
  const list = pending; pending = null;
  if (!list) return;
  const bar = $('gj-prog'); bar.style.display = 'block';
  let n = 0;
  for (const e of list) {
    const ids = [];
    for (const b of e.photos) { const id = uid(); await putMedia({ id, blob: b }); ids.push(id); }
    await putEntry({ id: uid(), created: e.when.getTime(), updated: Date.now(), date: dayKey(e.when), title: e.title, body: e.body, photos: ids, source: 'google-journal', importKey: e.key });
    bar.firstElementChild.style.width = Math.round(++n / list.length * 100) + '%';
  }
  bar.style.display = 'none';
  $('gj-prev').innerHTML = `<p><b>Done. ${n} entries imported.</b> You'll find them under Entries. Once you've checked them, you can delete the export .zip and your Google Journal entries.</p>`;
  renderAbout();
}

/* ---------- backup / restore ---------- */
const extOf = t => ({ 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'image/heic': 'heic' }[t] || 'bin');
$('bk-save').onclick = async () => {
  await flush();
  const out = $('dl'); out.textContent = 'Preparing backup…';
  try {
    const entries = (await allEntries()).sort((a, b) => a.date.localeCompare(b.date) || a.created - b.created);
    const media = await allMedia(), notes = await allNotes();
    const zip = new JSZip();
    const mediaIndex = {};
    for (const m of media) { const p = `media/${m.id}.${extOf(m.blob.type)}`; mediaIndex[m.id] = p; zip.file(p, m.blob); }
    zip.file('daybook-backup.json', JSON.stringify({ app: 'daybook', version: 2, exported: new Date().toISOString(), entries, notes, media: mediaIndex }, null, 1));
    zip.file('Journal.txt', entries.map(e => { const L = longDate(e.date); return `${L.wd}, ${L.md}, ${L.y}${e.title ? '\n' + e.title : ''}\n\n${e.body}\n`; }).join('\n────────\n\n') + (notes.length ? '\n\n════════ Ongoing notes ════════\n\n' + notes.map(n => (n.title || 'Untitled note') + '\n\n' + [...n.items].sort((a, b) => a.date.localeCompare(b.date)).map(i => { const L = longDate(i.date); return `${L.wd}, ${L.md}, ${L.y}\n${i.text}\n`; }).join('\n')).join('\n────────\n\n') : ''));
    const name = `Journal backup ${dayKey(new Date())}.zip`;
    if (isNative) {
      const P = window.Capacitor.Plugins;
      const data = await zip.generateAsync({ type: 'base64' });
      try {
        await P.Filesystem.writeFile({ path: 'Journal/' + name, data, directory: 'DOCUMENTS', recursive: true });
        out.innerHTML = `<p>Saved to <b>Documents/Journal/${esc(name)}</b> on your phone.</p>`;
      } catch {
        const w = await P.Filesystem.writeFile({ path: name, data, directory: 'CACHE' });
        await P.Share.share({ title: name, url: w.uri, dialogTitle: 'Save your backup' });
        out.innerHTML = '<p>Choose where to keep the backup file.</p>';
      }
    } else {
      const blob = await zip.generateAsync({ type: 'blob' });
      const file = new File([blob], name, { type: 'application/zip' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        try { await navigator.share({ files: [file], title: name }); out.innerHTML = '<p>Pick <b>Save to Files</b> to keep your backup.</p>'; return; }
        catch (e) { if (e.name === 'AbortError') { out.textContent = ''; return; } }
      }
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob); a.download = name; a.textContent = 'Download ' + name;
      out.innerHTML = ''; out.append(a); a.click();
    }
  } catch (err) { out.textContent = 'Backup failed: ' + (err.message || err); }
};
$('bk-file').onchange = async ev => {
  const f = ev.target.files[0]; ev.target.value = '';
  if (!f) return;
  const out = $('dl');
  try {
    const zip = await JSZip.loadAsync(f);
    const j = zip.file('daybook-backup.json');
    if (!j) { out.textContent = 'That isn\'t a backup from this app. To bring in Google Journal entries, use Import above.'; return; }
    const data = JSON.parse(await j.async('string'));
    const nn = (data.notes || []).length;
    if (!await ask(`Restore ${data.entries.length} entries${nn ? ` and ${nn} ongoing notes` : ''} from this backup? What's already here is kept.`, 'Restore')) return;
    const have = new Map((await allEntries()).map(e => [e.id, e]));
    let n = 0;
    for (const e of data.entries) {
      const mine = have.get(e.id);
      if (mine && mine.updated >= e.updated) continue;
      for (const id of e.photos || []) {
        const p = data.media[id]; const zf = p && zip.file(p);
        if (zf) { const ext = p.split('.').pop(); await putMedia({ id, blob: new Blob([await zf.async('arraybuffer')], { type: MIME[ext] || '' }) }); }
      }
      await putEntry(e); n++;
    }
    const haveN = new Map((await allNotes()).map(x => [x.id, x]));
    let k = 0;
    for (const x of data.notes || []) { const mine = haveN.get(x.id); if (mine && mine.updated >= x.updated) continue; await putNote(x); k++; }
    out.innerHTML = `<p><b>Restored ${n} entries${k ? ` and ${k} ongoing notes` : ''}.</b></p>`;
    renderAbout();
  } catch (err) { out.textContent = 'Couldn\'t read that backup: ' + (err.message || err); }
};


/* ---------- ongoing notes ---------- */
const NC = ['var(--blue)', 'var(--rose)', 'var(--mus)', 'var(--pink)', 'var(--slate)'];
const noteColor = n => NC[(n.color ?? 0) % NC.length];
const shortDate = k => { const [y, m, d] = k.split('-').map(Number); return `${MONTHS[m - 1].slice(0, 3)} ${d}${y !== new Date().getFullYear() ? ', ' + y : ''}`; };
let curNote = null, nTimer = null;
async function renderNotes() {
  const notes = (await allNotes()).sort((a, b) => b.updated - a.updated);
  $('notes-list').innerHTML = notes.length ? notes.map(n => {
    const st = n.items.filter(i => i.text.trim()).sort((a, b) => a.date.localeCompare(b.date) || a.created - b.created);
    const last = st[st.length - 1];
    return `<button class="ncard" style="--c:${noteColor(n)}" data-id="${esc(n.id)}"><h3>${esc(n.title.trim() || 'Untitled note')}</h3><small>${st.length} ${st.length === 1 ? 'story' : 'stories'}${last ? ' · last added ' + shortDate(last.date) : ''}</small>${last ? `<p>${esc(last.text.trim().slice(0, 200))}</p>` : ''}</button>`;
  }).join('') : '<div class="nempty">No ongoing notes yet. Start one for a topic you keep coming back to, like funny things your kids say, a trip, or a project. Add a dated story to it whenever something new happens.</div>';
}
$('notes-list').onclick = ev => { const c = ev.target.closest('.ncard'); if (c) openNote(c.dataset.id); };
async function newNote() {
  const all = await allNotes();
  curNote = { id: uid(), title: '', created: Date.now(), updated: Date.now(), color: all.length % NC.length, items: [] };
  addStory(false);
  renderNote(); show('note'); requestAnimationFrame(growAll); $('n-title').focus();
}
$('n-new').onclick = newNote;
async function openNote(id) {
  const n = (await allNotes()).find(x => x.id === id);
  if (!n) return;
  curNote = n; renderNote(); show('note');
  requestAnimationFrame(() => { growAll(); window.scrollTo(0, document.body.scrollHeight); });
}
function noteMeta() {
  const st = curNote.items.filter(i => i.text.trim());
  const ds = st.map(i => i.date).sort();
  $('n-meta').textContent = st.length ? `${st.length} ${st.length === 1 ? 'story' : 'stories'} · ${shortDate(ds[0])}${ds.length > 1 ? ' to ' + shortDate(ds[ds.length - 1]) : ''}` : 'Add your first story below.';
}
function grow(t) { t.style.height = 'auto'; t.style.height = t.scrollHeight + 'px'; }
function growAll() { $('n-items').querySelectorAll('textarea').forEach(grow); }
addEventListener('resize', () => { if (view === 'note') growAll(); });
function renderNote() {
  $('n-title').value = curNote.title;
  curNote.items.sort((a, b) => a.date.localeCompare(b.date) || a.created - b.created);
  $('n-items').innerHTML = curNote.items.map(i => {
    const m = +i.date.slice(5, 7) - 1, L = longDate(i.date);
    return `<div class="story" data-id="${esc(i.id)}"><div class="sd"><label><span class="tab" style="--c:${MC[m]};--ct:${CT(m)}">${esc(L.wd.slice(0, 3))}, ${esc(L.md)}, ${L.y}</span><input type="date" value="${esc(i.date)}" aria-label="Change this story's date"></label><button class="icon" data-rm aria-label="Delete story"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div><textarea class="st" placeholder="What happened?" autocapitalize="sentences"></textarea></div>`;
  }).join('');
  $('n-items').querySelectorAll('.story').forEach(el => { const t = el.querySelector('textarea'); t.value = curNote.items.find(i => i.id === el.dataset.id).text; grow(t); });
  noteMeta();
}
function saveNoteSoon() { clearTimeout(nTimer); nTimer = setTimeout(saveNote, 500); }
async function saveNote() {
  clearTimeout(nTimer);
  if (!curNote) return;
  const hasContent = curNote.title.trim() || curNote.items.some(i => i.text.trim());
  if (!hasContent) return;
  curNote.updated = Date.now();
  await putNote(JSON.parse(JSON.stringify(curNote)));
}
async function closeNote() {
  if (!curNote) return;
  curNote.items = curNote.items.filter(i => i.text.trim());
  if (!curNote.title.trim() && !curNote.items.length) await delNote(curNote.id);
  else await saveNote();
  curNote = null;
}
function addStory(focus = true) {
  const today = dayKey(new Date());
  let it = curNote.items.find(i => i.date === today && !i.text.trim());
  if (!it) { it = { id: uid(), date: today, created: Date.now(), text: '' }; curNote.items.push(it); }
  if (focus) { renderNote(); const t = $('n-items').querySelector(`.story[data-id="${it.id}"] textarea`); t?.focus(); t?.scrollIntoView({ block: 'center' }); }
}
$('n-add').onclick = () => addStory(true);
$('n-title').addEventListener('input', () => { curNote.title = $('n-title').value; saveNoteSoon(); });
$('n-items').addEventListener('input', ev => {
  const t = ev.target.closest('textarea'); if (!t) return;
  const it = curNote.items.find(i => i.id === t.closest('.story').dataset.id);
  it.text = t.value; grow(t); noteMeta(); saveNoteSoon();
});
$('n-items').addEventListener('change', ev => {
  const d = ev.target.closest('input[type=date]'); if (!d || !d.value) return;
  const it = curNote.items.find(i => i.id === d.closest('.story').dataset.id);
  it.date = d.value; renderNote(); saveNoteSoon();
});
$('n-items').addEventListener('click', async ev => {
  const b = ev.target.closest('[data-rm]'); if (!b) return;
  const id = b.closest('.story').dataset.id, it = curNote.items.find(i => i.id === id);
  if (it.text.trim() && !await ask('Delete this story? This cannot be undone.', 'Delete', true)) return;
  curNote.items = curNote.items.filter(i => i.id !== id); renderNote(); saveNote();
});
for (const el of [$('n-title')]) { el.addEventListener('focus', () => document.body.classList.add('typing')); el.addEventListener('blur', () => document.body.classList.remove('typing')); }
$('n-items').addEventListener('focusin', ev => { if (ev.target.matches('textarea')) document.body.classList.add('typing'); });
$('n-items').addEventListener('focusout', ev => { if (ev.target.matches('textarea')) { document.body.classList.remove('typing'); saveNote(); } });
$('n-back').onclick = () => history.length > 1 ? history.back() : show('notes');
$('n-del').onclick = async () => {
  if (curNote.title.trim() || curNote.items.some(i => i.text.trim())) { if (!await ask('Delete this whole note and all its stories? This cannot be undone.', 'Delete', true)) return; }
  await delNote(curNote.id); curNote = null; show('notes');
};
document.addEventListener('visibilitychange', () => { if (document.hidden) saveNote(); });

/* ---------- about / wipe ---------- */
async function renderAbout() {
  const [e, m, nt] = await Promise.all([allEntries(), allMedia(), allNotes()]);
  let s = `${e.length} ${e.length === 1 ? 'entry' : 'entries'}, ${nt.length} ongoing ${nt.length === 1 ? 'note' : 'notes'} and ${m.length} ${m.length === 1 ? 'photo' : 'photos'}, stored only on this phone.`;
  try { const est = await navigator.storage.estimate(); s += ` Using about ${(est.usage / 1048576).toFixed(1)} MB.`; } catch {}
  $('about').textContent = s + ' This app has no account, no sync and makes no internet connections. Version ' + APP_VERSION + '.';
}
$('wipe').onclick = async () => {
  if (!await ask('Delete every entry, note and photo in this app? Save a backup first if you might want them later.', 'Delete everything', true)) return;
  await tx('entries', 'readwrite', s => { s.clear(); });
  await tx('media', 'readwrite', s => { s.clear(); });
  await tx('notes', 'readwrite', s => { s.clear(); });
  cur = null; await openToday(); renderAbout();
};

/* ---------- start ---------- */
if (!isNative && 'serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
openToday();
show('home', false);
const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const standalone = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
if (!isNative && isIOS && !standalone && !setting('a2hs-skip', '')) {
  $('a2hs').classList.add('on');
  $('a2hs-skip').onclick = () => { setSetting('a2hs-skip', '1'); $('a2hs').classList.remove('on'); if (!setting('onboarded', '')) openTour(false); };
} else if (!setting('onboarded', '')) openTour(false);
}
