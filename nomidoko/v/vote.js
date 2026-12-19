// 飲みドコ「リンクで聞く」の投票ページ: アプリの人(主催)が送った候補に、◎(行きたい)/ ○(いいよ)/ ×(パス)を付ける。
// - 候補: pub/{鍵}(誰でも1件ずつ読める)。票: pub/{鍵}/votes/{自分}(送るときだけ匿名でログインして書く。1人1件で、送り直すと上書き)
// - アプリ側は dev/sakabazu-app の lib/pub.ts、ルールは同じリポジトリの firestore.rules
(function () {
  const CONFIG = { apiKey: 'AIzaSyDWN7YFaE0_UOtvp17wwX9FjrPTxY1_qX4', authDomain: 'sakabazu.firebaseapp.com', projectId: 'sakabazu', storageBucket: 'sakabazu.firebasestorage.app', messagingSenderId: '775299935947', appId: '1:775299935947:web:b4b16acda8cc3a4600b54e' };
  const $ = id => document.getElementById(id);
  const show = id => { ['load', 'gone', 'main'].forEach(x => $(x).classList.toggle('hide', x !== id)); };
  const esc = t => String(t == null ? '' : t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const safeUrl = u => (typeof u === 'string' && /^https:\/\//.test(u) ? u : '');
  const store = { get: k => { try { return localStorage.getItem(k) || ''; } catch { return ''; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch {} } };

  const key = (new URLSearchParams(location.search).get('k') || '').replace(/[^A-Za-z0-9]/g, '').slice(0, 40);
  if (key.length < 16) { show('gone'); return; }
  if (!window.firebase) { show('gone'); $('gone').querySelector('p').textContent = '読み込めませんでした。時間をおいて、開き直してください。'; return; }
  // 試験用: localhost で ?emu を付けると、手元のエミュレータ(プロジェクト demo-sakabazu)につなぐ
  const EMU = /[?&]emu\b/.test(location.search) && /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
  const app = firebase.initializeApp(EMU ? { apiKey: 'demo-key', projectId: 'demo-sakabazu', authDomain: 'localhost' } : CONFIG), auth = app.auth(), db = app.firestore();
  if (EMU) { auth.useEmulator('http://localhost:9099'); db.useEmulator('localhost', 8085); }

  const W = ['日', '月', '火', '水', '木', '金', '土'];
  const dayText = d => { const [y, m, dd] = d.split('-').map(Number); const t = new Date(y, m - 1, dd); return `${m}月${dd}日(${W[t.getDay()]})`; };
  let pub = null, votes = [], mine = {}, uid = '', dirty = false;
  const opened = new Set();   // 開いている店(並びの番号)
  // 写真のない店の頭文字の色(アプリの紋と同じ決め方)
  const PAL = ['#B7282E', '#1F4E79', '#3A7D44', '#B07A12', '#5B3F8C', '#B4566E', '#2E7D7A', '#8A5A2B'];
  const crest = n => { let h = 7; for (const ch of String(n || '')) h = (h * 31 + ch.codePointAt(0)) >>> 0; return PAL[h % PAL.length]; };
  $('name').value = store.get('nm-vote-name');

  const isOpen = () => pub && pub.open === true && pub.exp > Date.now();
  function render() {
    if (!pub) return;
    $('ttl').textContent = dayText(pub.date) + 'のお店';
    $('lead').textContent = (pub.nick ? pub.nick + 'さん' : '飲みドコの人') + 'から、お店の候補が届いています。';
    const e = new Date(pub.exp); $('due').textContent = isOpen() ? `受付は ${e.getMonth() + 1}月${e.getDate()}日 ${e.getHours()}:${String(e.getMinutes()).padStart(2, '0')} まで` : '';
    $('closed').classList.toggle('hide', isOpen());
    const g = pub.go !== '' && pub.shops[+pub.go];
    $('dec').classList.toggle('hide', !g);
    if (g) { $('decN').textContent = g.name; const u = safeUrl(g.url); $('decMap').href = u || '#'; $('decMap').classList.toggle('hide', !u); }
    const others = votes.filter(v => v.id !== uid);
    $('list').innerHTML = pub.shops.map((s, i) => {
      const k = String(i), my = mine[k], u = safeUrl(s.url), h = s.hp && hp[s.hp];
      const w = others.filter(v => v.v[k] === 2).map(v => v.name), o = others.filter(v => v.v[k] === 1).map(v => v.name);
      const btn = (val, label) => `<button class="vb${my === val ? ' on' + val : ''}" data-i="${k}" data-v="${val}"${isOpen() ? '' : ' disabled'}>${label}</button>`;
      // ホットペッパーの店: 写真・ジャンル・予算・営業時間・住所・アクセスを、その場で取って出す(保存はしない)
      const photo = h && safeUrl((h.photo && h.photo.pc && h.photo.pc.l) || (h.photo && h.photo.mobile && h.photo.mobile.l));
      const info = h ? (h.genre && h.genre.name) || '' : (s.genre || '');
      // 詳しい情報: 見出しと中身の表(予算・営業時間・アクセス・住所)。ジャンルは一覧の行に出しているので入れない
      const det = h ? [['予算', h.budget && h.budget.name], ['営業時間', h.open], ['定休日', h.close], ['アクセス', h.mobile_access || h.access], ['住所', h.address]].filter(x => x[1]) : [];
      const hpUrl = h && safeUrl(h.urls && h.urls.pc);
      const links = [u && `<a href="${esc(u)}" target="_blank" rel="noopener">📍 Google マップ</a>`, hpUrl && `<a href="${esc(hpUrl)}" target="_blank" rel="noopener">🍺 ホットペッパー</a>`,
        ...(s.links || []).map(safeUrl).filter(Boolean).map(x => `<a href="${esc(x)}" target="_blank" rel="noopener">🔗 ${esc(linkLabel(x))}</a>`)].filter(Boolean);
      // 一覧の1行: 小さな写真(なければ頭文字)・店名・エリアとジャンル・みんなの票・◎○×。行を押すと開いて、写真・営業時間・住所・リンクが見える
      const thumb = h && safeUrl((h.photo && h.photo.mobile && h.photo.mobile.s) || (h.photo && h.photo.pc && h.photo.pc.s) || photo);
      const on = opened.has(k), hasMore = !!(det.length || links.length);
      return `<div class="shop${g && +pub.go === i ? ' go' : ''}${on ? ' open' : ''}">
        <div class="hd2" data-o="${k}">
          ${thumb ? `<img class="th" src="${esc(thumb)}" alt="" loading="lazy">` : `<div class="th tx" style="background:${crest(s.name)}">${esc([...String(s.name || '?')][0])}</div>`}
          <div class="mid"><div class="nm">${esc(s.name)}</div>${s.area || info ? `<div class="ar">${esc([s.area, info].filter(Boolean).join(' ・ '))}</div>` : ''}
            ${w.length || o.length ? `<div class="who">${w.length ? `<b>◎ ${esc(w.join('、'))}</b>` : ''}${w.length && o.length ? '　' : ''}${o.length ? '○ ' + esc(o.join('、')) : ''}</div>` : ''}</div>
          ${hasMore ? `<span class="chev">${on ? '˄' : '˅'}</span>` : ''}
        </div>
        ${on ? `<div class="more">

          ${det.length ? `<dl class="det">${det.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl>` : ''}
          ${links.length ? `<div class="lk">${links.join('')}</div>` : ''}${thumb ? '<div class="cr">画像提供：ホットペッパー グルメ</div>' : ''}
        </div>` : ''}
        <div class="row">${hasMore && !on ? `<button class="mo" data-o="${k}">詳しく見る</button>` : '<span></span>'}<span class="vbs">${btn(2, '◎')}${btn(1, '○')}${btn(0, '×')}</span></div></div>`;
    }).join('');
    $('hpc').classList.toggle('hide', !pub.shops.some(s => s.hp && hp[s.hp]));
    $('send').disabled = !isOpen(); $('send').classList.toggle('hide', !isOpen());   // 締め切ったら「送る」を出さない(下に重なって見づらいため)
  }
  $('list').addEventListener('click', e => {
    // 行(や「詳しく見る」)を押したら開く・閉じる。◎○× とリンクは除く
    const oh = e.target.closest('[data-o]'); if (oh && !e.target.closest('a')) { const k = oh.dataset.o; if (opened.has(k)) opened.delete(k); else opened.add(k); render(); return; }
    const b = e.target.closest('.vb'); if (!b || b.disabled) return;
    const i = b.dataset.i, v = +b.dataset.v; if (mine[i] === v) delete mine[i]; else mine[i] = v;
    dirty = true; render();
  });
  // 票の時刻。ルールは今の前後10分だけを受け付けるので、端末の時計が1分以上ずれていたらサーバーの時刻を使う
  async function nowMs() {
    const t = Date.now();
    try {
      const c = new AbortController(), w = setTimeout(() => c.abort(), 3000);
      const r = await fetch('vote.js?t=' + t, { method: 'HEAD', cache: 'no-store', signal: c.signal }); clearTimeout(w);
      const s = Date.parse(r.headers.get('date') || ''); if (s && Math.abs(s - t) > 6e4) return s;
    } catch {}
    return t;
  }
  const say = (t, ok) => { $('msg').textContent = t; $('msg').className = 'msg ' + (ok ? 'ok' : 'ng'); };
  $('send').addEventListener('click', async () => {
    const name = $('name').value.replace(/\s+/g, ' ').trim().slice(0, 20);
    if (!name) { say('名前を入れてください', false); $('name').focus(); return; }
    if (!Object.keys(mine).length) { say('どれかのお店に ◎・○・× を付けてください', false); return; }
    $('send').disabled = true; say('送っています…', true);
    try {
      const u = auth.currentUser || (await auth.signInAnonymously()).user; uid = u.uid;
      const v = {}; for (const k of Object.keys(mine)) if (/^[0-9]$/.test(k) && [0, 1, 2].includes(mine[k])) v[k] = mine[k];
      await db.doc(`pub/${key}/votes/${uid}`).set({ name, v, at: await nowMs() });
      store.set('nm-vote-name', name); dirty = false;
      say('送りました。変えたいときは、付け直してもう一度「送る」を押してください。', true);
    } catch (err) {
      console.warn(err); say(isOpen() ? '送れませんでした。通信状態を確かめて、もう一度お試しください。' : '投票は締め切られました。', false);
    }
    render();
  });

  // ホットペッパーの店の情報(写真・予算など)。中継(Cloudflare Worker)にログインの証明を付けて、1軒ずつその場で取る。このページの中だけで覚える
  const PROXY = 'https://sakabazu-hp.masaya-okami.workers.dev/';
  const hp = {}, asked = new Set();
  async function loadHp() {
    const ids = pub.shops.map(s => s.hp).filter(x => typeof x === 'string' && /^[A-Za-z0-9]{1,40}$/.test(x) && !asked.has(x));
    if (!ids.length || EMU && !window._hpTest) return;
    ids.forEach(x => asked.add(x));
    try {
      const u = auth.currentUser || (await auth.signInAnonymously()).user, tok = await u.getIdToken();
      await Promise.all(ids.map(async id => {
        const r = await fetch(PROXY + '?id=' + encodeURIComponent(id), { headers: { Authorization: 'Bearer ' + tok } });
        const d = r.ok ? await r.json() : null, s = d && d.results && Array.isArray(d.results.shop) && d.results.shop[0];
        if (s) hp[id] = s;
      }));
    } catch (e) { console.warn('hp', e); }
    render();
  }
  const linkLabel = u => { try { const h = new URL(u).hostname.replace(/^www\./, ''); const m = [[/tabelog\./, '食べログ'], [/instagram\./, 'Instagram'], [/(^|\.)x\.com$|twitter\./, 'X'], [/retty\./, 'Retty'], [/gnavi\./, 'ぐるなび'], [/facebook\./, 'Facebook'], [/line\.me/, 'LINE']]; for (const [r, l] of m) if (r.test(h)) return l; return h; } catch { return 'リンク'; } };

  db.doc('pub/' + key).onSnapshot(d => {
    if (!d.exists) { pub = null; show('gone'); return; }
    pub = d.data(); show('main'); render(); loadHp();
  }, () => show('gone'));
  db.collection(`pub/${key}/votes`).onSnapshot(s => {
    votes = s.docs.map(d => { const x = d.data() || {}; return { id: d.id, name: String(x.name || '').slice(0, 20), v: x.v && typeof x.v === 'object' ? x.v : {} }; });
    render();
  }, () => {});
  // 前に送った票(この端末で送ったもの)を戻す
  auth.onAuthStateChanged(u => {
    if (!u) return; uid = u.uid;
    db.doc(`pub/${key}/votes/${uid}`).get().then(d => { if (d.exists && !dirty) { const x = d.data() || {}; mine = { ...(x.v || {}) }; if (!$('name').value && x.name) $('name').value = x.name; render(); } }).catch(() => {});
  });
})();
