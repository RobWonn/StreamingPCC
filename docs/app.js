/* CommitStream project page · vanilla JS, no dependencies. Reads window.PROJECT from content.js. */
(function () {
  'use strict';

  var doc = document;
  var P = window.PROJECT || {};
  var D = (P.data && typeof P.data === 'object' && (P.data.hero || P.data.gallery || P.data.results)) ? P.data : P;
  var mq = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  var noop = function () {};
  doc.documentElement.classList.add('js');

  function reduced() { return !!(mq && mq.matches); }
  function $(s, c) { return (c || doc).querySelector(s); }
  function $$(s, c) { return Array.prototype.slice.call((c || doc).querySelectorAll(s)); }
  function txt(v) { return (typeof v === 'string' || typeof v === 'number') && String(v).trim() ? String(v).trim() : ''; }
  function num(v) { if (v === null || v === undefined || v === '') return null; var n = typeof v === 'number' ? v : parseFloat(v); return isFinite(n) ? n : null; }
  function int(v, d) { var n = parseInt(v, 10); return n > 0 ? n : d; }
  function clamp(v, a, b) { return Math.min(b, Math.max(a, v)); }
  function f2(n) { return n === null ? '–' : n.toFixed(2); }
  function signed(n) { if (n === null) return '–'; var s = Math.abs(n).toFixed(2); return (s === '0.00' ? '±' : n > 0 ? '+' : '−') + s; }
  function two(i) { return (i < 10 ? '0' : '') + i; }
  function make(tag, cls, text) { var e = doc.createElement(tag); if (cls) e.className = cls; if (text !== undefined && text !== null) e.textContent = text; return e; }
  function setText(sel, v) { var e = $(sel); if (e) e.textContent = v; }
  function plain(e) { return e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey; }

  var dataName = txt(D.dataName);
  if (dataName) $$('[data-fill="dataName"]').forEach(function (n) { n.textContent = dataName; });

  /* ---------------- hero: one clock, three panels ---------------- */
  var H = (D.hero && typeof D.hero === 'object') ? D.hero : {};
  var N = int(H.frames, 40), COLS = int(H.columns, 8), ROWS = int(H.rows, 5);
  if (COLS * ROWS < N) ROWS = Math.ceil(N / COLS);
  var TW = int(H.width, 400), TH = int(H.height, 250);
  var F0 = clamp(int(H.initial, 15), 1, N);
  var MOMENTS = F0 === N ? [N] : [F0, N];

  var rig = $('#rig'), panesEl = $('#panes'), deck = $('#deck'), note = $('#deck-note');
  var scrub = $('#scrub'), rail = $('#rail'), playBtn = $('#play'), playTxt = $('#play-txt');
  var prevBtn = $('#prev'), nextBtn = $('#next'), blinkBtn = $('#blink');
  var countEl = $('#count'), deltaEl = $('#delta'), live = $('#live');
  var moments = $$('.moment');

  var altObj = (H.alt && typeof H.alt === 'object') ? H.alt : null;
  if (txt(H.alt)) setText('#rig-alt', txt(H.alt));
  if (txt(H.detail)) setText('#detail', txt(H.detail));
  if (panesEl) panesEl.style.setProperty('--ar', TW + ' / ' + TH);

  var panes = ['input', 'left', 'right'].map(function (k) {
    var node = $('.pane[data-key="' + k + '"]'), lab = $('[data-label="' + k + '"]');
    if (lab && txt(H[k + 'Label'])) lab.textContent = txt(H[k + 'Label']);
    var cv = node ? $('canvas', node) : null;
    return {
      key: k, node: node, img: node ? $('img', node) : null, cv: cv,
      ctx: cv && cv.getContext ? cv.getContext('2d') : null,
      label: lab ? lab.textContent : k, src: txt(H[k]), sheet: null
    };
  });

  var digits = String(N).length;
  function pad(f) { var s = String(f); while (s.length < digits) s = '0' + s; return s; }
  function pos(f) { return N > 1 ? (f - 1) / (N - 1) : 0; }
  function altFor(p, f) { var base = altObj && txt(altObj[p.key]) ? txt(altObj[p.key]) : p.label; return base + ', frame ' + f + ' of ' + N; }

  var S = { f: F0, ready: false, playing: false, blink: 0, sweep: 0, raf: 0, last: 0, acc: 0, hold: 0 };

  function draw(f) {
    if (!S.ready) return;
    var i = f - 1, c = i % COLS, r = Math.floor(i / COLS);
    for (var k = 0; k < panes.length; k++) {
      var p = panes[k], im = p.sheet, tw = im.naturalWidth / COLS, th = im.naturalHeight / ROWS;
      p.ctx.clearRect(0, 0, p.cv.width, p.cv.height);
      p.ctx.drawImage(im, c * tw, r * th, tw, th, 0, 0, p.cv.width, p.cv.height);
    }
  }

  function paint(f) {
    S.f = f;
    draw(f);
    if (String(scrub.value) !== String(f)) scrub.value = f;
    scrub.setAttribute('aria-valuetext', 'Frame ' + f + ' of ' + N);
    countEl.textContent = pad(f);
    var after = f - F0;
    rail.style.setProperty('--a', pos(F0).toFixed(4));
    rail.style.setProperty('--w', (after > 0 ? pos(f) - pos(F0) : 0).toFixed(4));
    deltaEl.textContent = after > 0 ? after + (after === 1 ? ' update' : ' updates') + ' after frame ' + F0
      : after === 0 ? 'reference frame' : (-after) + ' before frame ' + F0;
    deltaEl.classList.toggle('after', after > 0);
    moments.forEach(function (b) {
      var on = Number(b.dataset.go) === f;
      b.classList.toggle('on', on);
      if (on) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current');
    });
  }

  function updateAlts() { panes.forEach(function (p) { if (S.ready && p.cv) p.cv.setAttribute('aria-label', altFor(p, S.f)); }); }
  function settle() {
    updateAlts();
    if (live) live.textContent = 'Frame ' + S.f + ' of ' + N + (S.f > F0 ? ', ' + (S.f - F0) + ' after frame ' + F0 : '');
  }

  function setPlayUI() { playBtn.dataset.state = S.playing ? 'playing' : 'paused'; playTxt.textContent = S.playing ? 'Pause' : 'Play'; }
  function tick(t) {
    if (!S.playing) return;
    if (!S.last) S.last = t;
    var dt = Math.min(250, t - S.last), step = 1000 / 8;
    S.last = t;
    if (t >= S.hold) {
      S.acc += dt;
      while (S.acc >= step) {
        S.acc -= step;
        var nf = S.f >= N ? 1 : S.f + 1;
        paint(nf);
        if (nf === N) { S.hold = t + 900; S.acc = 0; break; }
      }
    }
    S.raf = requestAnimationFrame(tick);
  }
  function play() { if (!S.ready) return; stopBlink(); stopSweep(); S.playing = true; S.last = 0; S.acc = 0; S.hold = 0; setPlayUI(); S.raf = requestAnimationFrame(tick); }
  function pause(quiet) { if (!S.playing) return; S.playing = false; cancelAnimationFrame(S.raf); setPlayUI(); if (!quiet) settle(); }
  function togglePlay() { if (S.playing) pause(); else play(); }

  function stopSweep() { if (S.sweep) { cancelAnimationFrame(S.sweep); S.sweep = 0; } }
  function go(target) {
    if (!S.ready) return;
    target = clamp(target, 1, N);
    pause(true); stopBlink(); stopSweep();
    var from = S.f, dist = Math.abs(target - from);
    if (dist <= 1 || reduced()) { paint(target); settle(); return; }
    var dur = Math.min(900, 60 + dist * 26), t0 = 0;
    function step(t) {
      if (!t0) t0 = t;
      var k = Math.min(1, (t - t0) / dur), e = k < .5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
      paint(Math.round(from + (target - from) * e));
      if (k < 1) S.sweep = requestAnimationFrame(step);
      else { S.sweep = 0; paint(target); settle(); }
    }
    S.sweep = requestAnimationFrame(step);
  }
  function stepBy(d) { if (!S.ready) return; pause(true); stopBlink(); stopSweep(); paint(clamp(S.f + d, 1, N)); settle(); }

  function startBlink() {
    if (!S.ready || MOMENTS.length < 2) return;
    pause(true); stopSweep();
    paint(S.f === N ? F0 : N);
    S.blink = setInterval(function () { paint(S.f === N ? F0 : N); }, reduced() ? 1100 : 520);
    blinkBtn.setAttribute('aria-pressed', 'true');
    if (live) live.textContent = 'Blinking between frames ' + F0 + ' and ' + N;
  }
  function stopBlink() { if (!S.blink) return; clearInterval(S.blink); S.blink = 0; blinkBtn.setAttribute('aria-pressed', 'false'); }
  function toggleBlink() { if (S.blink) { stopBlink(); settle(); } else startBlink(); }

  function enable(on) {
    [playBtn, prevBtn, nextBtn, blinkBtn, scrub].concat(moments).forEach(function (b) { if (b) b.disabled = !on; });
  }
  function staticNote() {
    if (deck) deck.hidden = true;
    if (note) { note.textContent = 'Static preview at frame ' + F0 + ' of ' + N + '.'; note.hidden = false; }
  }
  function loadSheet(p) {
    return new Promise(function (res, rej) {
      var im = new Image();
      im.decoding = 'async';
      im.onload = function () {
        var d = im.decode ? im.decode().catch(noop) : Promise.resolve();
        d.then(function () { res(im); });
      };
      im.onerror = function () { rej(new Error('Missing sprite sheet: ' + p.key)); };
      im.src = p.src;
    });
  }

  var heroOk = rig && panesEl && deck && scrub && rail && playBtn && countEl && deltaEl;
  if (heroOk) {
    scrub.max = String(N);
    rail.style.setProperty('--n1', String(Math.max(1, N - 1)));
    setText('#count-n', String(N));
    moments.forEach(function (b, i) {
      var f = MOMENTS[i];
      if (f === undefined) { b.hidden = true; return; }
      b.dataset.go = String(f);
      b.style.setProperty('--p', pos(f).toFixed(4));
      var bEl = $('b', b); if (bEl) bEl.textContent = String(f);
      b.addEventListener('click', function () { go(f); });
    });
    if (MOMENTS.length < 2) blinkBtn.hidden = true;
    setText('#blink-sub', F0 + '↔' + N);
    setText('#blink-sr', ' frames ' + F0 + ' and ' + N);

    var canPlay = typeof Promise !== 'undefined' && panes.every(function (p) { return p.src && p.ctx; });
    if (canPlay) {
      deck.hidden = false;
      paint(F0);
      deltaEl.textContent = 'loading ' + N + ' frames…';
      Promise.all(panes.map(loadSheet)).then(function (sheets) {
        sheets.forEach(function (im, i) {
          var p = panes[i];
          p.sheet = im;
          p.cv.width = Math.round(im.naturalWidth / COLS) || TW;
          p.cv.height = Math.round(im.naturalHeight / ROWS) || TH;
          p.cv.removeAttribute('aria-hidden');
          p.cv.setAttribute('role', 'img');
          if (p.img) p.img.setAttribute('aria-hidden', 'true');
        });
        S.ready = true;
        rig.classList.add('live');
        enable(true);
        panesEl.tabIndex = 0;
        panesEl.setAttribute('role', 'group');
        panesEl.setAttribute('aria-label', 'Comparison viewer. Left and right arrows step frames, Space plays, B blinks frames ' + F0 + ' and ' + N + '.');
        paint(S.f);
        updateAlts();
      }).catch(staticNote);
    } else {
      staticNote();
    }

    playBtn.addEventListener('click', togglePlay);
    prevBtn.addEventListener('click', function () { stepBy(-1); });
    nextBtn.addEventListener('click', function () { stepBy(1); });
    blinkBtn.addEventListener('click', toggleBlink);
    scrub.addEventListener('input', function () { pause(true); stopBlink(); stopSweep(); paint(clamp(Number(scrub.value), 1, N)); });
    scrub.addEventListener('change', settle);
    rig.addEventListener('keydown', function (e) {
      if (!S.ready || e.altKey || e.ctrlKey || e.metaKey) return;
      var tag = e.target.tagName, k = e.key;
      if (k === ' ' || k === 'Spacebar') {
        if (tag === 'BUTTON' || tag === 'A' || tag === 'SUMMARY') return;
        e.preventDefault(); togglePlay();
      } else if (k === 'k' || k === 'K') { e.preventDefault(); togglePlay(); }
      else if (k === 'b' || k === 'B') { e.preventDefault(); toggleBlink(); }
      else if (tag !== 'INPUT' && (k === 'ArrowLeft' || k === 'ArrowRight')) { e.preventDefault(); stepBy(k === 'ArrowLeft' ? -1 : 1); }
      else if (tag !== 'INPUT' && (k === 'Home' || k === 'End')) { e.preventDefault(); go(k === 'Home' ? 1 : N); }
    });
  }

  /* ---------------- examples: picture-led selection ---------------- */
  var G = Array.isArray(D.gallery) ? D.gallery.filter(function (g) { return g && (txt(g.poster) || txt(g.video)); }) : [];
  var ex = $('#ex'), plates = $('#plates'), vid = $('#ex-video'), vbox = $('#vbox');
  var FILE = /\.(glb|gltf|ply|obj|stl|off|usdz|fbx|npz|npy|pcd|xyz|las|laz|zip)([?#].*)?$/i;
  if (ex && plates && vid && vbox && G.length) {
    ex.hidden = false;
    var cur = -1, started = false, resume = false, inView = false;
    var buttons = G.map(function (g, i) {
      var li = make('li'), b = make('button', 'plate-btn');
      b.type = 'button';
      b.setAttribute('aria-pressed', 'false');
      b.setAttribute('aria-controls', 'ex-viewer');
      if (txt(g.poster)) {
        var im = make('img');
        im.src = txt(g.poster); im.alt = ''; im.loading = 'eager'; im.fetchPriority = 'low'; im.decoding = 'async'; im.width = 320; im.height = 200;
        b.appendChild(im);
      }
      var meta = make('span', 'pl-meta');
      meta.appendChild(make('span', 'pl-n', two(i + 1)));
      meta.appendChild(make('span', 'pl-l', txt(g.label) || 'Object ' + (i + 1)));
      b.appendChild(meta);
      b.addEventListener('click', function () { select(i, true); });
      li.appendChild(b);
      plates.appendChild(li);
      return b;
    });
    vid.addEventListener('loadedmetadata', function () {
      if (vid.videoWidth && vid.videoHeight) vbox.style.setProperty('--vr', vid.videoWidth + ' / ' + vid.videoHeight);
    });
    var select = function (i, user) {
      var g = G[i];
      if (i === cur) { if (user && vid.paused && txt(g.video)) vid.play().catch(noop); return; }
      cur = i;
      buttons.forEach(function (b, j) { b.setAttribute('aria-pressed', j === i ? 'true' : 'false'); });
      vid.pause();
      if (txt(g.poster)) vid.poster = txt(g.poster); else vid.removeAttribute('poster');
      if (txt(g.video)) vid.src = txt(g.video); else vid.removeAttribute('src');
      vid.setAttribute('aria-label', txt(g.alt) || txt(g.label) || 'Example clip');
      setText('#ex-num', two(i + 1));
      setText('#ex-name', txt(g.label) || 'Object ' + (i + 1));
      setText('#ex-alt', txt(g.alt));
      var mEl = $('#ex-model'), m = txt(g.model);
      mEl.textContent = '';
      if (m && FILE.test(m)) { var a = make('a', '', '3D model ↓'); a.href = m; a.setAttribute('download', ''); mEl.appendChild(a); }
      else if (m) mEl.textContent = m;
      vid.load();
      if ((user || inView) && !reduced() && txt(g.video)) vid.play().catch(noop);
    };
    select(0, false);
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(function (es) {
        es.forEach(function (en) {
          inView = en.isIntersecting;
          if (!inView) { resume = !vid.paused; if (resume) vid.pause(); }
          else if (!reduced() && (resume || !started) && txt(G[cur].video)) { started = true; vid.play().catch(noop); }
        });
      }, { threshold: 0.45 }).observe(vbox);
    }
  }

  /* ---------------- scan: acquisition video ---------------- */
  var SC = (D.scan && typeof D.scan === 'object') ? D.scan : {};
  var scFig = $('#sc-fig'), scVid = $('#scan-video'), scBox = $('#sc-box');
  if (scFig && scVid && (txt(SC.video) || txt(SC.poster))) {
    scFig.hidden = false;
    if (txt(SC.poster)) scVid.poster = txt(SC.poster);
    if (txt(SC.video)) scVid.src = txt(SC.video);
    if (txt(SC.alt)) { scVid.setAttribute('aria-label', txt(SC.alt)); setText('#sc-cap', txt(SC.alt)); }
    scVid.addEventListener('loadedmetadata', function () {
      if (scVid.videoWidth && scVid.videoHeight) scBox.style.setProperty('--vr', scVid.videoWidth + ' / ' + scVid.videoHeight);
    });
  }

  /* ---------------- results: chart + exact table ---------------- */
  var RL = (D.resultLabels && typeof D.resultLabels === 'object') ? D.resultLabels : {};
  var LH = txt(RL.held) || 'Held', LT = txt(RL.take) || 'Take-back';
  var R = Array.isArray(D.results) ? D.results.filter(Boolean).map(function (r, i) {
    var o = { i: i, name: txt(r.name) || 'Backbone ' + (i + 1), h0: num(r.held0), h1: num(r.held1), t0: num(r.take0), t1: num(r.take1) };
    o.dh = o.h0 !== null && o.h1 !== null ? o.h1 - o.h0 : null;
    o.dt = o.t0 !== null && o.t1 !== null ? o.t1 - o.t0 : null;
    return o;
  }) : [];

  function domain(vals, held) {
    vals = vals.filter(function (v) { return v !== null; });
    if (!vals.length) return [0, held ? 100 : 10];
    var lo = Math.min.apply(null, vals), hi = Math.max.apply(null, vals), s = held ? 10 : 5;
    lo = held ? Math.max(0, Math.floor(lo / s) * s) : Math.min(0, Math.floor(lo / s) * s);
    hi = Math.ceil(hi / s) * s;
    if (hi <= lo) hi = lo + s;
    return [lo, hi];
  }
  function xpos(v, d) { return v === null ? null : clamp((v - d[0]) / (d[1] - d[0]), 0, 1); }
  function tickTxt(v) { return Math.abs(v - Math.round(v)) < 1e-9 ? String(Math.round(v)) : v.toFixed(1); }
  function hasArrow(s) { return /[↑↓]/.test(s); }

  var reEl = $('#re'), rowsEl = $('#rows'), tbl = $('#tbl');
  if (reEl && rowsEl && tbl && R.length) {
    var DH = domain(R.reduce(function (a, r) { return a.concat([r.h0, r.h1]); }, []), true);
    var DT = domain(R.reduce(function (a, r) { return a.concat([r.t0, r.t1]); }, []), false);

    var axis = function (el, label, hint, d) {
      el.textContent = '';
      var b = make('b', '', label + ' ');
      b.appendChild(make('span', 'hint', hint));
      el.appendChild(b);
      [d[0], (d[0] + d[1]) / 2, d[1]].forEach(function (v, i) {
        var t = make('span', 'tk t' + i, tickTxt(v));
        t.style.left = (i * 50) + '%';
        el.appendChild(t);
      });
    };
    axis($('#ax-h'), LH, hasArrow(LH) ? '' : '↑ higher is better', DH);
    axis($('#ax-t'), LT, hasArrow(LT) ? '' : '↓ lower is better', DT);

    var track = function (cls, a, b, d) {
      var t = make('span', 'trk ' + cls), xa = xpos(a, d), xb = xpos(b, d);
      if (xa !== null && xb !== null) {
        var seg = make('i', 'seg' + (xb < xa ? ' rev' : ''));
        seg.style.left = (Math.min(xa, xb) * 100).toFixed(2) + '%';
        seg.style.width = (Math.abs(xb - xa) * 100).toFixed(2) + '%';
        t.appendChild(seg);
      }
      if (xa !== null) { var n = make('i', 'dot n'); n.style.left = (xa * 100).toFixed(2) + '%'; t.appendChild(n); }
      if (xb !== null) { var o = make('i', 'dot o'); o.style.left = (xb * 100).toFixed(2) + '%'; t.appendChild(o); }
      return t;
    };
    var dv = function (d, up) {
      var s = make('span', 'dv', signed(d));
      if (d !== null && Math.abs(d) >= 0.005) s.classList.add((up ? d > 0 : d < 0) ? 'good' : 'bad');
      return s;
    };
    var renderRows = function (order) {
      var list = R.slice(), lowest = -Infinity;
      if (order === 'held') list.sort(function (a, b) { return (b.dh === null ? lowest : b.dh) - (a.dh === null ? lowest : a.dh); });
      else if (order === 'take') list.sort(function (a, b) { return (a.dt === null ? Infinity : a.dt) - (b.dt === null ? Infinity : b.dt); });
      else if (order === 'name') list.sort(function (a, b) { return a.name.localeCompare(b.name); });
      else list.sort(function (a, b) { return a.i - b.i; });
      rowsEl.textContent = '';
      list.forEach(function (r) {
        var li = make('li', 'row');
        li.appendChild(make('span', 'sr', r.name + ': ' + LH + ' ' + f2(r.h0) + ' native, ' + f2(r.h1) + ' wrapped; ' + LT + ' ' + f2(r.t0) + ' native, ' + f2(r.t1) + ' wrapped.'));
        var bb = make('span', 'bb', r.name); bb.title = r.name;
        [bb, track('held', r.h0, r.h1, DH), dv(r.dh, true), track('take', r.t0, r.t1, DT), dv(r.dt, false)].forEach(function (v) {
          v.setAttribute('aria-hidden', 'true');
          li.appendChild(v);
        });
        rowsEl.appendChild(li);
      });
    };
    renderRows('list');
    var sortSel = $('#sort');
    if (sortSel) sortSel.addEventListener('change', function () { renderRows(sortSel.value); });

    var mean = function (a) { a = a.filter(function (v) { return v !== null; }); return a.length ? a.reduce(function (s, v) { return s + v; }, 0) / a.length : null; };
    var stat = function (label, m0, m1, wins, n, word) {
      var box = make('div', 'stat');
      box.appendChild(make('dt', '', label));
      var dd = make('dd'), big = make('span', 'sum-big');
      big.appendChild(make('span', 'n', f2(m0)));
      big.appendChild(make('span', 'ar', ' → '));
      big.appendChild(make('span', 'o', f2(m1)));
      dd.appendChild(big);
      dd.appendChild(make('span', 'sum-sub', 'Mean of ' + n + ' backbones, native → wrapped. Wrapped is ' + word + ' on ' + wins + ' of ' + n + '.'));
      box.appendChild(dd);
      return box;
    };
    var sum = $('#summary');
    if (sum) {
      sum.textContent = '';
      var hv = R.filter(function (r) { return r.dh !== null; }), tv = R.filter(function (r) { return r.dt !== null; });
      if (hv.length) sum.appendChild(stat(LH, mean(hv.map(function (r) { return r.h0; })), mean(hv.map(function (r) { return r.h1; })), hv.filter(function (r) { return r.dh > 0; }).length, hv.length, 'higher'));
      if (tv.length) sum.appendChild(stat(LT, mean(tv.map(function (r) { return r.t0; })), mean(tv.map(function (r) { return r.t1; })), tv.filter(function (r) { return r.dt < 0; }).length, tv.length, 'lower'));
    }

    tbl.textContent = '';
    tbl.appendChild(make('caption', '', LH + ' (higher is better) and ' + LT + ' (lower is better), in percent, for ' + R.length + ' frozen backbones. Δ is wrapped minus native.'));
    var cg = make('colgroup'); cg.appendChild(make('col')); tbl.appendChild(cg);
    [0, 1].forEach(function () { var g = make('colgroup'); g.span = 3; tbl.appendChild(g); });
    var thead = make('thead'), r1 = make('tr'), r2 = make('tr');
    var th0 = make('th', '', 'Backbone'); th0.rowSpan = 2; th0.scope = 'col'; r1.appendChild(th0);
    [[LH, '↑'], [LT, '↓']].forEach(function (p) {
      var th = make('th', 'grp', hasArrow(p[0]) ? p[0] : p[0] + ' ' + p[1]); th.colSpan = 3; th.scope = 'colgroup'; r1.appendChild(th);
    });
    ['native', 'wrapped', 'Δ', 'native', 'wrapped', 'Δ'].forEach(function (l) {
      var th = make('th', '', l); th.scope = 'col';
      if (l === 'Δ') th.appendChild(make('span', 'sr', ' change'));
      r2.appendChild(th);
    });
    thead.appendChild(r1); thead.appendChild(r2); tbl.appendChild(thead);
    var cell = function (v, best) { var td = make('td', best ? 'best' : '', f2(v)); return td; };
    var dcell = function (d, up) { var td = make('td', '', signed(d)); if (d !== null && Math.abs(d) >= 0.005 && (up ? d > 0 : d < 0)) td.className = 'good'; return td; };
    var tbody = make('tbody');
    R.forEach(function (r) {
      var tr = make('tr'), th = make('th', '', r.name); th.scope = 'row'; tr.appendChild(th);
      var hb = r.dh !== null && Math.abs(r.dh) >= 0.005, tb = r.dt !== null && Math.abs(r.dt) >= 0.005;
      tr.appendChild(cell(r.h0, hb && r.dh < 0)); tr.appendChild(cell(r.h1, hb && r.dh > 0)); tr.appendChild(dcell(r.dh, true));
      tr.appendChild(cell(r.t0, tb && r.dt > 0)); tr.appendChild(cell(r.t1, tb && r.dt < 0)); tr.appendChild(dcell(r.dt, false));
      tbody.appendChild(tr);
    });
    tbl.appendChild(tbody);
    var mh0 = mean(R.map(function (r) { return r.dh === null ? null : r.h0; })), mh1 = mean(R.map(function (r) { return r.dh === null ? null : r.h1; }));
    var mt0 = mean(R.map(function (r) { return r.dt === null ? null : r.t0; })), mt1 = mean(R.map(function (r) { return r.dt === null ? null : r.t1; }));
    var tf = make('tfoot'), fr = make('tr'), fth = make('th', '', 'Mean'); fth.scope = 'row'; fr.appendChild(fth);
    fr.appendChild(cell(mh0, false)); fr.appendChild(cell(mh1, false)); fr.appendChild(dcell(mh0 !== null && mh1 !== null ? mh1 - mh0 : null, true));
    fr.appendChild(cell(mt0, false)); fr.appendChild(cell(mt1, false)); fr.appendChild(dcell(mt0 !== null && mt1 !== null ? mt1 - mt0 : null, false));
    tf.appendChild(fr); tbl.appendChild(tf);

    reEl.hidden = false;
    var exact = $('#exact');
    if (exact) exact.hidden = false;
    setText('#exact-n', '· ' + R.length + ' backbones · 2 decimals');
  }

  /* ---------------- resources from content.js ---------------- */
  var linksEl = $('#links');
  if (linksEl && Array.isArray(D.resources)) {
    var have = $$('a', linksEl).map(function (a) { return a.getAttribute('href'); });
    D.resources.forEach(function (r) {
      if (!r) return;
      var href = txt(r.href), label = txt(r.label);
      if (!href || !label || have.indexOf(href) > -1) return;
      have.push(href);
      var li = make('li'), a = make('a');
      a.href = href;
      a.appendChild(make('span', 'l-k', label));
      a.appendChild(make('span', 'l-v', href.replace(/^[a-z]+:\/\//i, '').replace(/\/$/, '')));
      a.appendChild(make('span', 'l-a', '↗')).setAttribute('aria-hidden', 'true');
      li.appendChild(a);
      linksEl.appendChild(li);
    });
  }

  /* ---------------- method figure: zoom dialog ---------------- */
  var dlg = $('#lightbox'), figLink = $('#fig-link');
  if (dlg && figLink && typeof dlg.showModal === 'function') {
    var view = $('.lb-view', dlg), big = $('img', view), zbtn = $$('[data-z]', dlg), z = 'fit', drag = null, moved = false;
    setText('#fig-hint', 'Select the figure to zoom; drag or scroll to pan.');
    var setZoom = function (v) {
      var rx = (view.scrollLeft + view.clientWidth / 2) / Math.max(1, view.scrollWidth);
      var ry = (view.scrollTop + view.clientHeight / 2) / Math.max(1, view.scrollHeight);
      z = v;
      view.classList.toggle('fit', v === 'fit');
      big.style.width = v === 'fit' ? '' : Math.round((big.naturalWidth || 2000) * v) + 'px';
      zbtn.forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.z === String(v))); });
      view.scrollLeft = rx * view.scrollWidth - view.clientWidth / 2;
      view.scrollTop = ry * view.scrollHeight - view.clientHeight / 2;
    };
    var levels = ['fit', 1, 2];
    var nudge = function (dir) { var i = levels.indexOf(z); setZoom(levels[clamp((i < 0 ? 0 : i) + dir, 0, levels.length - 1)]); };
    var open = function () {
      if (!big.getAttribute('src')) big.src = figLink.getAttribute('href');
      dlg.showModal();
      setZoom('fit');
      view.focus();
    };
    figLink.addEventListener('click', function (e) { if (!plain(e)) return; e.preventDefault(); open(); });
    big.addEventListener('load', function () { if (z !== 'fit') setZoom(z); });
    zbtn.forEach(function (b) { b.addEventListener('click', function () { setZoom(b.dataset.z === 'fit' ? 'fit' : parseFloat(b.dataset.z)); }); });
    $('[data-close]', dlg).addEventListener('click', function () { dlg.close(); });
    dlg.addEventListener('close', function () { figLink.focus(); });
    dlg.addEventListener('keydown', function (e) {
      if (e.key === '+' || e.key === '=') { e.preventDefault(); nudge(1); }
      else if (e.key === '-' || e.key === '_') { e.preventDefault(); nudge(-1); }
      else if (e.key === '0') { e.preventDefault(); setZoom('fit'); }
    });
    view.addEventListener('pointerdown', function (e) {
      moved = false;
      if (e.pointerType !== 'mouse' || e.button !== 0 || z === 'fit') return;
      drag = { x: e.clientX, y: e.clientY, l: view.scrollLeft, t: view.scrollTop };
      view.setPointerCapture(e.pointerId);
      view.classList.add('drag');
      e.preventDefault();
    });
    view.addEventListener('pointermove', function (e) {
      if (!drag) return;
      var dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (Math.abs(dx) + Math.abs(dy) > 3) moved = true;
      view.scrollLeft = drag.l - dx;
      view.scrollTop = drag.t - dy;
    });
    var endDrag = function () { drag = null; view.classList.remove('drag'); };
    view.addEventListener('pointerup', endDrag);
    view.addEventListener('pointercancel', endDrag);
    view.addEventListener('click', function (e) {
      if (moved) return;
      if (e.target === big) setZoom(z === 'fit' ? 1 : 'fit');
      else if (z === 'fit') dlg.close();
    });
  }

  /* ---------------- nav: mark the section in view ---------------- */
  if ('IntersectionObserver' in window) {
    var navLinks = $$('.nav a'), map = {};
    navLinks.forEach(function (a) { map[a.getAttribute('href').slice(1)] = a; });
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (en) {
        if (!en.isIntersecting) return;
        navLinks.forEach(function (a) { a.classList.remove('here'); });
        if (map[en.target.id]) map[en.target.id].classList.add('here');
      });
    }, { rootMargin: '-45% 0px -50% 0px' });
    Object.keys(map).forEach(function (id) { var s = doc.getElementById(id); if (s) io.observe(s); });
  }
})();
