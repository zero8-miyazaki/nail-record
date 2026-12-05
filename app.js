import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.119.2/+esm';
import { SUPABASE_URL, SUPABASE_KEY } from './config.js';

const sb = createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false } });
const BUCKET = 'nail-photos';
const app = document.getElementById('app');

/* ---------- 小道具 ---------- */
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = n => String(n).padStart(2, '0');
const today = () => { const d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
const okDate = s => /^\d{4}-\d{2}-\d{2}$/.test(s || '');
const md = s => { if (!okDate(s)) return ''; const [y, m, d] = s.split('-').map(Number); return (y !== new Date().getFullYear() ? y + '年' : '') + m + '月' + d + '日'; };
const full = s => { if (!okDate(s)) return ''; const [y, m, d] = s.split('-').map(Number); return `${y}年${m}月${d}日（${'日月火水木金土'[new Date(y, m - 1, d).getDay()]}）`; };
const dateField = id => `<div class="datef"><span class="datev" id="${id}-v"></span><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/></svg><input type="date" id="${id}"></div>`;
const syncDate = id => { const i = document.getElementById(id), v = document.getElementById(id + '-v'); if (i && v) v.textContent = okDate(i.value) ? full(i.value) : '日付を選んでください'; };
const yen = n => '¥' + Math.round(+n || 0).toLocaleString('ja-JP');
const AFF = ['千葉中央', 'ちはら台', 'グループホーム', '就労', '相談支援'];
const chip = a => { const i = AFF.indexOf(a); return i < 0 ? '' : `<span class="chip a${i}">${esc(a)}</span>`; };
const I = {
  back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M15 5l-7 7 7 7"/></svg>',
  chev: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M9 5l7 7-7 7"/></svg>'
};
const LOGO = '<img class="logo" src="logo-h.png" alt="Hane NAIL SALON">';
const LOGO_SM = '<img class="logo sm" src="logo-h.png" alt="Hane NAIL SALON">';
const toast = t => { const e = document.getElementById('toast'); e.textContent = t; e.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => e.classList.remove('on'), 2400); };
const errText = e => {
  const m = String(e?.message || e || '');
  if (/Invalid login credentials/i.test(m)) return 'メールアドレスかパスワードが違います。';
  if (/Email not confirmed/i.test(m)) return 'メールアドレスの確認がまだです。届いたメールのリンクを押してから、もう一度ログインしてください。';
  if (/already registered/i.test(m)) return 'このメールアドレスは登録済みです。ログインしてください。';
  if (/Password should be/i.test(m)) return 'パスワードは8文字以上にしてください。';
  if (/rate limit|too many/i.test(m)) return '短時間に何度も操作されたため、少し待ってからお試しください。';
  if (/row-level security|permission|not allowed|403/i.test(m)) return '保存する権限がありません。';
  if (/Failed to fetch|NetworkError|network/i.test(m)) return '通信できませんでした。電波の良い場所でもう一度お試しください。';
  return '保存できませんでした。もう一度お試しください。';
};

/* ---------- 状態 ---------- */
let me = null, isAdmin = false;
let helpers = [], records = [], purchases = [], loaded = false;
const st = { tab: 'helpers', view: 'list', hid: null, rid: null, q: '', aff: '', sort: 'recent', form: null };
const urls = new Map(); let signedAt = 0;
const byDate = (a, b) => (b.date || '').localeCompare(a.date || '') || (b.created_at || '').localeCompare(a.created_at || '');
const recsOf = hid => records.filter(r => r.helper_id === hid).sort(byDate);
const helper = id => helpers.find(h => h.id === id);
const lastOf = hid => recsOf(hid)[0]?.date || '';

/* ---------- 写真 ---------- */
async function signAll(force) {
  const paths = [...records, ...purchases].flatMap(r => r.photos || []);
  const need = force ? paths : paths.filter(p => !urls.has(p));
  if (!need.length) return;
  for (let i = 0; i < need.length; i += 100) {
    const { data, error } = await sb.storage.from(BUCKET).createSignedUrls(need.slice(i, i + 100), 3600);
    if (error) continue;
    for (const d of data || []) if (d.signedUrl && /^https:\/\//.test(d.signedUrl)) urls.set(d.path, d.signedUrl);
  }
  if (force || !signedAt) signedAt = Date.now();
}
const pics = r => (r.photos || []).map(p => ({ path: p, url: urls.get(p) || '' }));
const media = p => p.url ? `<img src="${esc(p.url)}" alt="写真" loading="lazy">` : '';
async function shrink(file) {
  try {
    const b = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const s = Math.min(1, 1600 / Math.max(b.width, b.height)), c = document.createElement('canvas');
    c.width = Math.round(b.width * s); c.height = Math.round(b.height * s);
    c.getContext('2d').drawImage(b, 0, 0, c.width, c.height);
    return await new Promise(r => c.toBlob(x => r(x || file), 'image/jpeg', .85));
  } catch (e) { return file; }
}
async function uploadAll(list, folder, btn) {
  const out = []; const nf = list.filter(x => x.file).length; let k = 0;
  for (const x of list) {
    if (x.path) { out.push(x.path); continue; }
    btn.textContent = `写真を保存中 ${++k} / ${nf}`;
    const b = await shrink(x.file);
    const type = ['image/jpeg', 'image/png', 'image/webp'].includes(b.type) ? b.type : 'image/jpeg';
    const path = `${folder}/${crypto.randomUUID()}.${type.split('/')[1].replace('jpeg', 'jpg')}`;
    const { error } = await sb.storage.from(BUCKET).upload(path, b, { contentType: type, upsert: false });
    if (error) throw error;
    urls.set(path, x.url); out.push(path);
  }
  return out;
}
const removePhotos = async paths => { if (paths.length) await sb.storage.from(BUCKET).remove(paths); };

/* ---------- 読み込み ---------- */
async function loadAll() {
  const [h, r, p] = await Promise.all([
    sb.from('nail_helpers').select('*'),
    sb.from('nail_records').select('*'),
    sb.from('nail_purchases').select('*')
  ]);
  const err = h.error || r.error || p.error; if (err) throw err;
  helpers = h.data; records = r.data; purchases = p.data; loaded = true;
  await signAll(Date.now() - signedAt > 50 * 60 * 1000);
}
async function refresh(quiet) {
  try { await loadAll(); liveRender(); }
  catch (e) { if (!quiet) toast('最新の記録を読み込めませんでした'); }
}

/* ---------- 画面の土台 ---------- */
const top = () => `<div class="hd"><div class="hdr"><div class="brand">${LOGO}<small>株式会社ZERO 福利厚生 <b>ネイル記録</b></small></div><button class="link" data-a="menu">設定</button></div><div class="tabs" role="tablist"><button role="tab" data-tab="helpers" aria-selected="${st.tab === 'helpers'}">ヘルパー</button><button role="tab" data-tab="buy" aria-selected="${st.tab === 'buy'}">商材購入</button></div></div>`;
const bar = (back, title, right = '<span></span>') => `<div class="hd sub">${LOGO_SM}<div class="bar"><button class="icon" data-a="${back}" aria-label="戻る">${I.back}</button><h2>${title}</h2>${right}</div></div>`;
function render() {
  if (!me) return renderAuth();
  if (me === 'denied') return renderDenied();
  if (st.view === 'form') return renderForm();
  if (st.view === 'buyForm') return renderBuyForm();
  ({ list: renderList, hist: renderHist, detail: renderDetail })[st.view]();
}
function go(v, o = {}) { Object.assign(st, { view: v }, o); app.innerHTML = ''; render(); app.scrollTop = 0; }
function liveRender() { if (st.view === 'form' || st.view === 'buyForm' || !me || me === 'denied') return; if (st.view === 'list' && st.tab === 'helpers' && document.getElementById('ls')) renderList(); else { const y = app.scrollTop; app.innerHTML = ''; render(); app.scrollTop = y; } }

/* ---------- ログイン ---------- */
let authMode = 'login';
function renderAuth() {
  const reg = authMode === 'register';
  app.innerHTML = `<div class="view"><div class="hd"><div class="brand">${LOGO}<small>株式会社ZERO 福利厚生 <b>ネイル記録</b></small></div></div>
  <form class="auth" id="af" novalidate><h2>${reg ? 'はじめての登録' : 'ログイン'}</h2><p class="hint">${reg ? '管理者に伝えたメールアドレスで登録してください。「登録する」は1回だけ押してください。' : '登録したメールアドレスとパスワードを入れてください。'}</p>
  <label class="f" for="am">メールアドレス</label><input class="inp" id="am" type="email" inputmode="email" autocomplete="username" autocapitalize="off" required>
  <label class="f" for="ap">パスワード${reg ? '（8文字以上）' : ''}</label><input class="inp" id="ap" type="password" autocomplete="${reg ? 'new-password' : 'current-password'}" required>
  <p class="err" id="aerr" role="alert"></p>
  <button class="btn" id="ab" type="submit">${reg ? '登録する' : 'ログイン'}</button>
  <button class="link" type="button" data-a="authSwitch">${reg ? 'すでに登録した人はこちら（ログイン）' : 'はじめての人はこちら（登録）'}</button></form></div>`;
  document.getElementById('af').onsubmit = async e => {
    e.preventDefault();
    const email = document.getElementById('am').value.trim().toLowerCase(), password = document.getElementById('ap').value, err = document.getElementById('aerr'), b = document.getElementById('ab');
    err.textContent = '';
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return err.textContent = 'メールアドレスを確認してください。';
    if (password.length < (reg ? 8 : 1)) return err.textContent = reg ? 'パスワードは8文字以上にしてください。' : 'パスワードを入れてください。';
    b.disabled = true; b.innerHTML = '<span class="load"></span>' + (reg ? '登録中…' : 'ログイン中…');
    try {
      if (reg) {
        const { data, error } = await sb.auth.signUp({ email, password, options: { emailRedirectTo: location.origin + location.pathname } });
        if (error) throw error;
        if (!data.session) { authMode = 'login'; renderAuth(); document.getElementById('am').value = email; document.getElementById('aerr').textContent = ''; toast('確認メールを送りました'); document.querySelector('.auth .hint').textContent = '確認メールを送りました。メールのリンクを押してから、ここでログインしてください。'; return; }
      } else {
        const { error } = await sb.auth.signInWithPassword({ email, password });
        if (error) throw error;
      }
    } catch (x) { b.disabled = false; b.textContent = reg ? '登録する' : 'ログイン'; err.textContent = errText(x); }
  };
}
function renderDenied() {
  app.innerHTML = `<div class="view"><div class="hd"><div class="brand">${LOGO}<small>株式会社ZERO 福利厚生 <b>ネイル記録</b></small></div></div><div class="empty" style="padding-top:40px">このアカウント（${esc(sb.auth._me || '')}）は、まだ利用を許可されていません。<br>管理者にメールアドレスを伝えて、許可してもらってください。</div><div class="auth"><button class="btn sub" data-a="recheck">許可されたので再読み込み</button><button class="link" data-a="logout">ログアウト</button></div></div>`;
}
async function onSession(session) {
  if (!session) { me = null; isAdmin = false; loaded = false; helpers = records = purchases = []; urls.clear(); signedAt = 0; app.innerHTML = ''; return render(); }
  const email = (session.user.email || '').toLowerCase(); sb.auth._me = email;
  app.innerHTML = `<div class="view"><div class="hd"><div class="brand">${LOGO}<small>株式会社ZERO 福利厚生 <b>ネイル記録</b></small></div></div><p class="empty"><span class="load"></span>読み込み中…</p></div>`;
  const { data, error } = await sb.from('nail_members').select('email,role').eq('email', email).maybeSingle();
  if (error) { app.querySelector('.empty').textContent = '読み込めませんでした。電波の良い場所で開き直してください。'; return; }
  if (!data) { me = 'denied'; return go('list'); }
  me = email; isAdmin = data.role === 'admin';
  try { await loadAll(); } catch (e) { toast('記録を読み込めませんでした'); }
  go(st.view === 'list' ? 'list' : 'list');
}

/* ---------- ヘルパー一覧 ---------- */
function renderList() {
  if (st.tab === 'buy') return renderBuy();
  if (!document.getElementById('ls')) {
    app.innerHTML = `<div class="view">${top()}<div class="seg" role="group" aria-label="並び順"><button data-sort="recent">最近の施術順</button><button data-sort="name">名前順</button><select class="sel" id="aff" aria-label="所属で絞り込み"><option value="">所属：すべて</option>${AFF.map(a => `<option>${a}</option>`).join('')}</select><span id="cnt"></span></div><ul class="list" id="ls"></ul></div><div class="foot end"><div><button class="mini" data-a="addHelper">＋ ヘルパーを追加</button></div></div>`;
    const af = document.getElementById('aff'); af.value = st.aff; af.onchange = () => { st.aff = af.value; renderList(); };
  }
  document.querySelectorAll('[data-sort]').forEach(b => b.setAttribute('aria-pressed', b.dataset.sort === st.sort));
  const nm = h => h.kana || h.name || '';
  let hs = helpers.filter(h => !st.aff || h.aff === st.aff).map(h => ({ ...h, last: lastOf(h.id) }));
  hs.sort(st.sort === 'name' ? (a, b) => nm(a).localeCompare(nm(b), 'ja') : (a, b) => b.last.localeCompare(a.last) || nm(a).localeCompare(nm(b), 'ja'));
  document.getElementById('cnt').textContent = `${hs.length}人`;
  document.getElementById('ls').innerHTML = hs.length ? hs.map(h => `<li><button class="row" data-h="${esc(h.id)}"><span class="av c${[...(h.name || '')].reduce((n, c) => n + c.charCodeAt(0), 0) % 5}">${esc((h.name || '?').trim()[0])}</span><span><b>${esc(h.name)}</b><small>${chip(h.aff)}${h.last ? '最終施術 ' + esc(md(h.last)) : 'まだ記録がありません'}</small></span><span class="chev">${I.chev}</span></button></li>`).join('')
    : `<li class="empty">${!loaded ? '読み込み中…' : st.aff ? 'この所属のヘルパーはいません' : 'ヘルパーがまだいません。右下のボタンから追加してください。'}</li>`;
}

/* ---------- 施術履歴・詳細 ---------- */
function recCard(r, topCard) {
  const ps = pics(r);
  return `<div class="card"><div class="date"><span>${esc(topCard ? md(r.date) : full(r.date))}</span><button class="link" data-a="edit" data-id="${esc(r.id)}">編集</button></div>${ps.length ? `<div class="gal">${ps.map((p, i) => `<button class="ph${p.url ? '' : ' wait'}" data-lb="${i}" data-rec="${esc(r.id)}" aria-label="写真を拡大">${media(p)}</button>`).join('')}</div>${ps.length > 1 ? `<div class="cnt" data-c>1 / ${ps.length}</div>` : ''}` : ''}${r.memo ? `<p class="memo">${esc(r.memo)}</p>` : '<p class="nomemo">メモなし</p>'}</div>`;
}
function bindGal() { app.querySelectorAll('.gal').forEach(g => { const c = g.parentElement.querySelector('[data-c]'); if (!c) return; const n = g.children.length; g.onscroll = () => { c.textContent = `${Math.round(g.scrollLeft / g.clientWidth) + 1} / ${n}`; }; }); }
function renderHist() {
  const h = helper(st.hid); if (!h) return go('list');
  const [lt, ...past] = recsOf(h.id);
  app.innerHTML = `<div class="view">${bar('toList', esc(h.name), '<button class="link" data-a="rename">編集</button>')}${h.aff ? `<p class="affp">${chip(h.aff)}</p>` : ''}
  ${lt ? `<h3 class="sec">最新の施術</h3>${recCard(lt, true)}` : `<div class="empty">まだ記録がありません。<br>下のボタンから最初の記録を追加できます。</div>`}
  ${past.length ? `<h3 class="sec">過去の記録 <small style="color:var(--mute);font-weight:400">${past.length}件</small></h3>${past.map(r => { const p = pics(r)[0]; return `<button class="past" data-r="${esc(r.id)}"><span class="th${p && !p.url ? ' wait' : ''}">${p ? media(p) : 'メモのみ'}</span><span style="flex:1"><b>${esc(md(r.date))}</b><small>${esc(r.memo) || (pics(r).length + '枚の写真')}</small></span><span class="chev">${I.chev}</span></button>`; }).join('')}` : ''}
  </div><div class="foot"><div><button class="btn" data-a="newRec">＋ 記録を追加</button></div></div>`;
  bindGal();
}
function renderDetail() {
  const r = records.find(x => x.id === st.rid), h = r && helper(r.helper_id); if (!r || !h) return go(h ? 'hist' : 'list');
  app.innerHTML = `<div class="view">${bar('toHist', esc(h.name))}${recCard(r, false)}</div>`; bindGal();
}

/* ---------- 記録の入力 ---------- */
function photoGrid(list, rmKey, pickId) {
  return list.map((x, i) => `<div class="tile${x.url ? '' : ' wait'}">${x.url ? `<img src="${esc(x.url)}" alt="写真" data-zoom="${esc(x.url)}">` : ''}<button class="x" data-${rmKey}="${i}" aria-label="この写真を外す">×</button></div>`).join('') + `<label class="add"><span>＋</span>写真を追加<input type="file" id="${pickId}" accept="image/*" multiple></label>`;
}
function bindPick(id, list, redraw) { const pk = document.getElementById(id); if (pk) pk.onchange = () => { for (const file of pk.files) if (/^image\//.test(file.type) || !file.type) list.push({ file, url: URL.createObjectURL(file) }); redraw(); }; }
function renderForm() {
  const f = st.form, h = helper(f.hid); if (!h) return go('list');
  if (!document.getElementById('fdate')) {
    app.innerHTML = `<div class="view">${bar('cancel', f.id ? '記録を編集' : '新しい記録')}<h3 class="sec" style="font-size:20px">${esc(h.name)}</h3>
    <label class="f" for="fdate">施術日</label>${dateField('fdate')}
    <label class="f">デザイン写真</label><div class="grid" id="tiles"></div><p class="hint">カメラで撮影、または写真フォルダから複数枚選べます。</p>
    <label class="f" for="fmemo">次回に向けたメモ</label><textarea class="inp" id="fmemo" placeholder="例：次回はもう少し明るめの色"></textarea>
    <p class="err" id="ferr" role="alert"></p>${f.id ? '<button class="danger" data-a="delRec">この記録を削除</button>' : ''}</div>
    <div class="foot"><div><button class="btn" data-a="save" id="fsave">保存する</button></div></div>`;
    const d = document.getElementById('fdate'), m = document.getElementById('fmemo'); d.value = f.date; m.value = f.memo; syncDate('fdate'); d.oninput = d.onchange = () => { f.date = d.value; syncDate('fdate'); }; m.oninput = () => f.memo = m.value;
  }
  document.getElementById('tiles').innerHTML = photoGrid(f.pics, 'rm', 'fpick');
  bindPick('fpick', f.pics, renderForm);
}
async function save() {
  const f = st.form, err = document.getElementById('ferr'), btn = document.getElementById('fsave'); err.textContent = '';
  f.memo = document.getElementById('fmemo').value; f.date = document.getElementById('fdate').value;
  if (!okDate(f.date)) return err.textContent = '施術日を入力してください。';
  if (!f.memo.trim() && !f.pics.length) return err.textContent = '写真かメモのどちらかを入れてください。';
  btn.disabled = true;
  try {
    const old = f.id ? records.find(r => r.id === f.id) : null;
    const photos = await uploadAll(f.pics, 'records', btn);
    btn.innerHTML = '<span class="load"></span>保存中…';
    const row = { helper_id: f.hid, date: f.date, memo: f.memo.trim(), photos };
    const q = f.id ? sb.from('nail_records').update(row).eq('id', f.id) : sb.from('nail_records').insert(row);
    const { error } = await q; if (error) throw error;
    if (old) await removePhotos((old.photos || []).filter(p => !photos.includes(p))).catch(() => {});
    await refresh(true);
    toast(f.id ? '記録を更新しました' : '記録を保存しました'); go('hist', { hid: f.hid, form: null });
  } catch (e) { btn.disabled = false; btn.textContent = '保存する'; err.textContent = errText(e); }
}

/* ---------- 商材購入 ---------- */
function renderBuy() {
  const ps = [...purchases].sort(byDate), ym = today().slice(0, 7), cur = ps.filter(p => (p.date || '').startsWith(ym));
  const groups = []; ps.forEach(p => { const m = (p.date || '').slice(0, 7); let g = groups[groups.length - 1]; if (!g || g.m !== m) groups.push(g = { m, items: [] }); g.items.push(p); });
  app.innerHTML = `<div class="view">${top()}<div class="sum"><div><small>今月の購入額</small><b>${yen(cur.reduce((s, p) => s + (+p.amount || 0), 0))}</b></div><div><small>今月の購入</small><b>${cur.length}件</b></div></div>
  ${groups.length ? groups.map(g => { const [y, m] = g.m.split('-').map(Number); return `<h3 class="sec mon"><span>${y}年${m}月</span><small>${g.items.length}件　合計 ${yen(g.items.reduce((s, p) => s + (+p.amount || 0), 0))}</small></h3><ul class="list">${g.items.map(p => `<li><button class="row buy" data-p="${esc(p.id)}"><span class="bd"><b>${esc(md(p.date).replace(/^\d+年/, ''))}</b></span><span style="flex:1"><span class="bt">${esc(p.item)}</span><small>${esc(p.shop || '')}${(p.photos || []).length ? `${p.shop ? '・' : ''}写真${p.photos.length}枚` : ''}</small></span><span class="amt">${yen(p.amount)}</span></button></li>`).join('')}</ul>`; }).join('') : `<p class="empty">${loaded ? '購入の記録はまだありません。' : '読み込み中…'}</p>`}
  </div><div class="foot end"><div><button class="mini" data-a="newBuy">＋ 購入を記録</button></div></div>`;
}
const parseAmt = v => { v = String(v).replace(/[０-９]/g, c => String.fromCharCode(c.charCodeAt(0) - 65248)).replace(/[,，¥￥円\s]/g, ''); return /^\d{1,9}$/.test(v) ? +v : null; };
function renderBuyForm() {
  const f = st.form;
  if (!document.getElementById('bat')) {
    app.innerHTML = `<div class="view">${bar('toBuy', f.id ? '購入を編集' : '商材の購入')}
    <label class="f" for="bat">購入日</label>${dateField('bat')}
    <label class="f" for="bitem">購入内容</label><textarea class="inp" id="bitem" style="min-height:96px" placeholder="例：ベースジェル 2本、トップジェル 2本"></textarea>
    <label class="f" for="bamt">金額（税込）</label><div class="yen"><span>¥</span><input class="inp" id="bamt" inputmode="numeric" autocomplete="off" placeholder="0"></div>
    <label class="f" for="bshop">購入先（任意）</label><input class="inp" id="bshop" placeholder="例：ネイル用品店、通販">
    <label class="f">写真（商品やレシートなど・任意）</label><div class="grid" id="btiles"></div><p class="hint">カメラで撮影、または写真フォルダから複数枚選べます。</p>
    <p class="err" id="berr" role="alert"></p>${f.id ? '<button class="danger" data-a="delBuy">この購入を削除</button>' : ''}</div>
    <div class="foot"><div><button class="btn" data-a="saveBuy" id="bsave">保存する</button></div></div>`;
    const g = id => document.getElementById(id);
    g('bat').value = f.date; syncDate('bat'); g('bat').oninput = g('bat').onchange = () => syncDate('bat'); g('bitem').value = f.item; g('bamt').value = f.amount === '' ? '' : Number(f.amount).toLocaleString('ja-JP'); g('bshop').value = f.shop;
    g('bamt').onblur = () => { const n = parseAmt(g('bamt').value); if (n !== null) g('bamt').value = n.toLocaleString('ja-JP'); };
  }
  document.getElementById('btiles').innerHTML = photoGrid(f.pics, 'brm', 'bpick');
  bindPick('bpick', f.pics, renderBuyForm);
}
async function saveBuy() {
  const f = st.form, g = id => document.getElementById(id), err = g('berr'), btn = g('bsave'); err.textContent = '';
  const date = g('bat').value, item = g('bitem').value.trim(), shop = g('bshop').value.trim(), amount = parseAmt(g('bamt').value);
  if (!okDate(date)) return err.textContent = '購入日を入力してください。';
  if (!item) return err.textContent = '購入内容を入力してください。';
  if (amount === null) return err.textContent = '金額を数字で入力してください。';
  btn.disabled = true;
  try {
    const old = f.id ? purchases.find(p => p.id === f.id) : null;
    const photos = await uploadAll(f.pics, 'purchases', btn);
    btn.innerHTML = '<span class="load"></span>保存中…';
    const row = { date, item, shop, amount, photos };
    const { error } = await (f.id ? sb.from('nail_purchases').update(row).eq('id', f.id) : sb.from('nail_purchases').insert(row)); if (error) throw error;
    if (old) await removePhotos((old.photos || []).filter(p => !photos.includes(p))).catch(() => {});
    await refresh(true);
    toast(f.id ? '購入を更新しました' : '購入を記録しました'); go('list', { tab: 'buy', form: null });
  } catch (e) { btn.disabled = false; btn.textContent = '保存する'; err.textContent = errText(e); }
}

/* ---------- シート（確認・入力） ---------- */
function sheet(title, body, okLabel, onOk, danger) {
  const o = document.createElement('div'); o.className = 'ov';
  o.innerHTML = `<div class="sheet" role="dialog" aria-modal="true" aria-label="${esc(title)}"><h3>${esc(title)}</h3>${body}<p class="err" id="serr"></p><div class="two${okLabel ? '' : ' one'}"><button class="btn sub" data-x>${okLabel ? 'キャンセル' : '閉じる'}</button>${okLabel ? `<button class="btn" data-ok ${danger ? 'style="background:var(--warn)"' : ''}>${esc(okLabel)}</button>` : ''}</div></div>`;
  document.body.appendChild(o);
  const close = () => o.remove();
  o.onclick = e => { if (e.target === o || e.target.closest('[data-x]')) close(); };
  const ok = o.querySelector('[data-ok]');
  if (ok) ok.onclick = async () => { ok.disabled = true; try { if (await onOk(o) !== false) close(); else ok.disabled = false; } catch (e) { ok.disabled = false; o.querySelector('#serr').textContent = errText(e); } };
  return o;
}
function helperSheet(h) {
  const o = sheet(h ? 'ヘルパー情報を編集' : 'ヘルパーを追加', `<label class="f" for="hn">氏名</label><input class="inp" id="hn" placeholder="例：佐藤 花子" value="${esc(h?.name || '')}"><label class="f" for="hk">ふりがな（任意・名前順に使います）</label><input class="inp" id="hk" placeholder="例：さとう はなこ" value="${esc(h?.kana || '')}"><label class="f" for="ha">所属</label><select class="inp" id="ha"><option value="">選択してください</option>${AFF.map(a => `<option${h?.aff === a ? ' selected' : ''}>${a}</option>`).join('')}</select>${h ? '<button class="danger" data-a="delHelper" style="margin-top:14px">このヘルパーを削除</button>' : ''}`, h ? '変更する' : '追加する', async o => {
    const name = o.querySelector('#hn').value.trim(), kana = o.querySelector('#hk').value.trim(), aff = o.querySelector('#ha').value, e = o.querySelector('#serr');
    if (!name) { e.textContent = '氏名を入力してください。'; return false; }
    if (!aff) { e.textContent = '所属を選んでください。'; return false; }
    if (!h && helpers.some(x => x.name.replace(/\s/g, '') === name.replace(/\s/g, ''))) { e.textContent = '同じ名前のヘルパーがすでにいます。'; return false; }
    const { error } = await (h ? sb.from('nail_helpers').update({ name, kana, aff }).eq('id', h.id) : sb.from('nail_helpers').insert({ name, kana, aff }));
    if (error) throw error;
    await refresh(true); toast(h ? '変更しました' : name + 'さんを追加しました');
  });
  autoKana(o.querySelector('#hn'), o.querySelector('#hk'));
}
/* 氏名を入力したときの読み（変換前のひらがな）を、ふりがな欄に自動で入れる */
function autoKana(nameEl, kanaEl) {
  if (!nameEl || !kanaEl) return;
  const KANA = /^[ぁ-ゖァ-ヺー・\s　]+$/;
  const toHira = t => t.replace(/[ァ-ヶ]/g, c => String.fromCharCode(c.charCodeAt(0) - 0x60));
  let manual = !!kanaEl.value, parts = [], cur = '', composing = false;
  const put = () => { if (!manual) kanaEl.value = parts.map(p => p.k).join('').replace(/[\s　]+/g, ' ').trim(); };
  const add = k => { parts.push({ k, end: nameEl.value.length }); put(); };
  kanaEl.addEventListener('input', () => { manual = kanaEl.value !== ''; if (!manual) parts = []; });
  nameEl.addEventListener('compositionstart', () => { composing = true; cur = ''; });
  nameEl.addEventListener('compositionupdate', e => { if (e.data && KANA.test(e.data)) cur = toHira(e.data); });
  nameEl.addEventListener('compositionend', e => { composing = false; const d = e.data || ''; if (KANA.test(d)) cur = toHira(d); const k = cur; cur = ''; if (k) setTimeout(() => add(k), 0); });
  nameEl.addEventListener('input', e => {
    const len = nameEl.value.length;
    if (!nameEl.value.trim()) { parts = []; put(); return; }
    if (composing || e.isComposing) return;
    if (e.inputType && e.inputType.startsWith('delete')) { parts = parts.filter(p => p.end <= len); put(); return; }
    if (e.inputType === 'insertText' && e.data) {
      if (/^[\s　]+$/.test(e.data)) add(' ');
      else if (KANA.test(e.data)) add(toHira(e.data));
    }
  });
}
async function membersSheet() {
  const o = sheet('設定', `<p class="hint">ログイン中：${esc(me)}${isAdmin ? '（管理者）' : ''}</p>${isAdmin ? '<h4 style="margin:16px 0 4px">利用を許可する人</h4><div id="mlist"><p class="hint"><span class="load"></span>読み込み中…</p></div><label class="f" for="mnew">メールアドレスを追加</label><div style="display:flex;gap:8px"><input class="inp" id="mnew" type="email" inputmode="email" autocapitalize="off" placeholder="例：nailist@example.com"><button class="mini" data-a="memAdd" style="flex:none">追加</button></div><p class="err" id="merr"></p>' : ''}<button class="btn sub" data-a="logout" style="margin-top:18px">ログアウト</button>`, '', null);
  if (isAdmin) loadMembers(o);
}
async function loadMembers(o) {
  const el = o.querySelector('#mlist'); if (!el) return;
  const { data, error } = await sb.from('nail_members').select('email,role').order('created_at');
  if (error) { el.innerHTML = '<p class="hint">読み込めませんでした。</p>'; return; }
  el.innerHTML = data.map(m => `<div class="mem"><span>${esc(m.email)}${m.role === 'admin' ? '（管理者）' : ''}</span>${m.email === me ? '' : `<button data-memdel="${esc(m.email)}">外す</button>`}</div>`).join('');
}

/* ---------- 操作 ---------- */
document.addEventListener('click', async e => {
  const t = e.target.closest('[data-a],[data-h],[data-r],[data-sort],[data-rm],[data-brm],[data-lb],[data-tab],[data-p],[data-zoom],[data-memdel]'); if (!t) return;
  if (t.dataset.tab) { if (st.tab !== t.dataset.tab) { st.tab = t.dataset.tab; go('list'); } return; }
  if (t.dataset.h) return go('hist', { hid: t.dataset.h });
  if (t.dataset.r) return go('detail', { rid: t.dataset.r });
  if (t.dataset.p) { const p = purchases.find(x => x.id === t.dataset.p); if (p) go('buyForm', { form: { id: p.id, date: p.date, item: p.item || '', shop: p.shop || '', amount: +p.amount || 0, pics: pics(p) } }); return; }
  if (t.dataset.sort) { st.sort = t.dataset.sort; return renderList(); }
  if (t.dataset.rm) { st.form.pics.splice(+t.dataset.rm, 1); return renderForm(); }
  if (t.dataset.brm) { st.form.pics.splice(+t.dataset.brm, 1); return renderBuyForm(); }
  if (t.dataset.lb || t.dataset.zoom) {
    let url = t.dataset.zoom; if (!url) { const r = records.find(x => x.id === t.dataset.rec); url = r && pics(r)[+t.dataset.lb]?.url; }
    if (!url) return; const o = document.createElement('div'); o.className = 'lb'; o.innerHTML = `<img src="${esc(url)}" alt="写真"><button aria-label="閉じる">×</button>`; o.onclick = () => o.remove(); document.body.appendChild(o); return;
  }
  if (t.dataset.memdel) { const em = t.dataset.memdel, o = t.closest('.ov'); const { error } = await sb.from('nail_members').delete().eq('email', em); if (error) o.querySelector('#merr').textContent = errText(error); else { toast(em + ' を外しました'); loadMembers(o); } return; }
  const a = t.dataset.a;
  if (a === 'authSwitch') { authMode = authMode === 'login' ? 'register' : 'login'; renderAuth(); }
  if (a === 'logout') { document.querySelectorAll('.ov').forEach(x => x.remove()); await sb.auth.signOut(); }
  if (a === 'recheck') { const { data } = await sb.auth.getSession(); onSession(data.session); }
  if (a === 'menu') membersSheet();
  if (a === 'memAdd') {
    const o = t.closest('.ov'), inp = o.querySelector('#mnew'), em = inp.value.trim().toLowerCase(), me2 = o.querySelector('#merr'); me2.textContent = '';
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(em)) { me2.textContent = 'メールアドレスを確認してください。'; return; }
    const { error } = await sb.from('nail_members').insert({ email: em, role: 'nailist' });
    if (error) me2.textContent = /duplicate/i.test(error.message) ? 'すでに追加されています。' : errText(error); else { inp.value = ''; toast(em + ' を追加しました'); loadMembers(o); }
  }
  if (a === 'toList') go('list');
  if (a === 'toHist' || a === 'cancel') go('hist', { form: null });
  if (a === 'toBuy') go('list', { tab: 'buy', form: null });
  if (a === 'addHelper') helperSheet();
  if (a === 'rename') helperSheet(helper(st.hid));
  if (a === 'delHelper') {
    const h = helper(st.hid), n = recsOf(h.id).length; t.closest('.ov').remove();
    sheet(`${h.name}さんを削除しますか？`, `<p class="hint">施術の記録${n}件と写真もすべて削除され、元に戻せません。</p>`, '削除する', async () => {
      const paths = recsOf(h.id).flatMap(r => r.photos || []);
      const { error } = await sb.from('nail_helpers').delete().eq('id', h.id); if (error) throw error;
      await removePhotos(paths).catch(() => {}); await refresh(true); toast('削除しました'); go('list');
    }, true);
  }
  if (a === 'newRec') go('form', { form: { hid: st.hid, id: null, date: today(), memo: '', pics: [] } });
  if (a === 'edit') { const r = records.find(x => x.id === t.dataset.id); if (r) go('form', { hid: r.helper_id, form: { hid: r.helper_id, id: r.id, date: r.date, memo: r.memo || '', pics: pics(r) } }); }
  if (a === 'save') save();
  if (a === 'saveBuy') saveBuy();
  if (a === 'newBuy') go('buyForm', { form: { id: null, date: today(), item: '', shop: '', amount: '', pics: [] } });
  if (a === 'delRec') { const f = st.form; sheet('この記録を削除しますか？', '<p class="hint">削除した記録と写真は元に戻せません。</p>', '削除する', async () => { const r = records.find(x => x.id === f.id); const { error } = await sb.from('nail_records').delete().eq('id', f.id); if (error) throw error; await removePhotos(r?.photos || []).catch(() => {}); await refresh(true); toast('記録を削除しました'); go('hist', { hid: f.hid, form: null }); }, true); }
  if (a === 'delBuy') { const f = st.form; sheet('この購入を削除しますか？', '<p class="hint">削除した記録と写真は元に戻せません。</p>', '削除する', async () => { const p = purchases.find(x => x.id === f.id); const { error } = await sb.from('nail_purchases').delete().eq('id', f.id); if (error) throw error; await removePhotos(p?.photos || []).catch(() => {}); await refresh(true); toast('購入を削除しました'); go('list', { tab: 'buy', form: null }); }, true); }
});

/* ---------- 起動 ---------- */
let lastUser;
sb.auth.onAuthStateChange((ev, session) => {
  const uid = session?.user?.id || null;
  if (uid === lastUser && ev !== 'SIGNED_OUT') return;
  lastUser = uid; setTimeout(() => onSession(session), 0);
});
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && me && me !== 'denied') refresh(true); });
