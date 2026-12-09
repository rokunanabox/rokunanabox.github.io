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
  $('name').value = store.get('nm-vote-name');

  const isOpen = () => pub && pub.open === true && pub.exp > Date.now();
  function render() {
    if (!pub) return;
    $('ttl').textContent = dayText(pub.date) + 'のお店';
    $('lead').textContent = (pub.nick ? pub.nick + 'さん' : '飲みドコの人') + 'から、お店の候補が届いています。';
    const e = new Date(pub.exp); $('due').textContent = isOpen() ? `受付は ${e.getMonth() + 1}月${e.getDate()}日 ${e.getHours()}時まで` : '';
    $('closed').classList.toggle('hide', isOpen());
    const g = pub.go !== '' && pub.shops[+pub.go];
    $('dec').classList.toggle('hide', !g);
    if (g) { $('decN').textContent = g.name; const u = safeUrl(g.url); $('decMap').href = u || '#'; $('decMap').classList.toggle('hide', !u); }
    const others = votes.filter(v => v.id !== uid);
    $('list').innerHTML = pub.shops.map((s, i) => {
      const k = String(i), my = mine[k], u = safeUrl(s.url);
      const w = others.filter(v => v.v[k] === 2).map(v => v.name), o = others.filter(v => v.v[k] === 1).map(v => v.name);
      const btn = (val, label) => `<button class="vb${my === val ? ' on' + val : ''}" data-i="${k}" data-v="${val}"${isOpen() ? '' : ' disabled'}>${label}</button>`;
      return `<div class="shop${g && +pub.go === i ? ' go' : ''}"><div class="nm">${esc(s.name)}</div>${s.area ? `<div class="ar">${esc(s.area)}</div>` : ''}
        <div class="row">${u ? `<a href="${esc(u)}" target="_blank" rel="noopener">地図・お店の情報 ↗</a>` : '<span style="margin-right:auto"></span>'}${btn(2, '◎')}${btn(1, '○')}${btn(0, '×')}</div>
        ${w.length || o.length ? `<div class="who">${w.length ? `<b>◎ ${esc(w.join('、'))}</b>` : ''}${w.length && o.length ? '　' : ''}${o.length ? '○ ' + esc(o.join('、')) : ''}</div>` : ''}</div>`;
    }).join('');
    $('send').disabled = !isOpen(); $('send').classList.toggle('hide', !isOpen());   // 締め切ったら「送る」を出さない(下に重なって見づらいため)
  }
  $('list').addEventListener('click', e => {
    const b = e.target.closest('.vb'); if (!b || b.disabled) return;
    const i = b.dataset.i, v = +b.dataset.v; if (mine[i] === v) delete mine[i]; else mine[i] = v;
    dirty = true; render();
  });
  const say = (t, ok) => { $('msg').textContent = t; $('msg').className = 'msg ' + (ok ? 'ok' : 'ng'); };
  $('send').addEventListener('click', async () => {
    const name = $('name').value.replace(/\s+/g, ' ').trim().slice(0, 20);
    if (!name) { say('名前を入れてください', false); $('name').focus(); return; }
    if (!Object.keys(mine).length) { say('どれかのお店に ◎・○・× を付けてください', false); return; }
    $('send').disabled = true; say('送っています…', true);
    try {
      const u = auth.currentUser || (await auth.signInAnonymously()).user; uid = u.uid;
      const v = {}; for (const k of Object.keys(mine)) if (/^[0-9]$/.test(k) && [0, 1, 2].includes(mine[k])) v[k] = mine[k];
      await db.doc(`pub/${key}/votes/${uid}`).set({ name, v, at: Date.now() });
      store.set('nm-vote-name', name); dirty = false;
      say('送りました。変えたいときは、付け直してもう一度「送る」を押してください。', true);
    } catch (err) {
      console.warn(err); say(isOpen() ? '送れませんでした。通信状態を確かめて、もう一度お試しください。' : '投票は締め切られました。', false);
    }
    render();
  });

  db.doc('pub/' + key).onSnapshot(d => {
    if (!d.exists) { pub = null; show('gone'); return; }
    pub = d.data(); show('main'); render();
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
