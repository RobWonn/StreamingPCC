(() => {
  'use strict';

  document.documentElement.classList.replace('no-js', 'js');

  const P = window.PROJECT || {};
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');


  const $ = (selector, scope = document) => scope.querySelector(selector);
  const $$ = (selector, scope = document) => Array.from(scope.querySelectorAll(selector));
  const clamp = (n, min, max) => Math.min(max, Math.max(min, n));

  function toNumber(value) {
    if (value == null || value === '') return null;
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
  }

  function toInt(value, fallback) {
    const n = toNumber(value);
    return n == null ? fallback : Math.round(n);
  }

  // h('a', { href: '#x', text: 'Label' }, [children]) -> element
  function h(tag, props = {}, children = []) {
    const node = document.createElement(tag);
    Object.entries(props).forEach(([key, value]) => {
      if (value == null || value === false) return;
      if (key === 'text') node.textContent = value;
      else if (key === 'class') node.className = value;
      else node.setAttribute(key, value);
    });
    children.forEach((child) => { if (child) node.append(child); });
    return node;
  }

  function hideSection(id) {
    const section = document.getElementById(id);
    const link = $(`.nav a[href="#${id}"]`);
    if (section) section.hidden = true;
    if (link) link.parentElement.hidden = true;
  }

  // Keep the pre-rendered collection name; only fill empty or unreplaced tokens.
  function fillCollection(name) {
    if (!name) return;
    $$('[data-collection]').forEach((node) => {
      const text = node.textContent.trim();
      if (!text || text.includes('{{')) node.textContent = name;
    });
  }


  function initStage(hero) {
    const stage = $('#compare');
    if (!stage) return;
    const controls = $$('.transport button, .transport input', stage);
    const setEnabled = (on) => controls.forEach((control) => { control.disabled = !on; });

    if (!hero || !hero.left || !hero.right) {
      $$('[data-status]', stage).forEach((node) => { node.textContent = 'Comparison frames are not available.'; });
      setEnabled(false);
      return;
    }

    // Grid geometry comes from the contract; tile pixels are measured from each sheet.
    const columns = Math.max(1, toInt(hero.columns, 1));
    const requested = Math.max(1, toInt(hero.frames, 1));
    const rows = Math.max(1, toInt(hero.rows, Math.ceil(requested / columns)));
    const frames = Math.min(requested, columns * rows);
    const fps = clamp(toNumber(hero.fps) || 12, 1, 60);

    const range = $('[data-range]', stage);
    const playButton = $('[data-play]', stage);
    const playText = $('[data-play-text]', stage);
    const now = $('[data-now]', stage);

    let frame = clamp(toInt(hero.initial, 1) - 1, 0, frames - 1); // zero-based tile index
    let playing = false;
    let rafId = 0;
    let last = 0;

    range.min = "1";
    range.max = String(frames);
    $('[data-total]', stage).textContent = String(frames);
    now.style.minWidth = `${String(frames).length}ch`;
    buildRuler($('[data-ruler]', stage), frames);

    if (hero.detail) {
      $('[data-detail-text]', stage).textContent = hero.detail;
      $('[data-detail]', stage).hidden = false;
    }

    setEnabled(false); // until the first sheet has loaded
    const panes = ['left', 'right'].map((side) => makePane(side));

    function makePane(side) {
      const figure = $(`.pane[data-side="${side}"]`, stage);
      const canvas = $('canvas', figure);
      const status = $('[data-status]', figure);
      const label = hero[`${side}Label`] || '';
      const pane = { canvas, ctx: canvas.getContext('2d'), img: new Image(), ready: false, tw: 0, th: 0 };

      if (label) $('[data-label]', figure).textContent = label;
      canvas.setAttribute('aria-label', [label, hero.alt].filter(Boolean).join(': ') || 'Comparison view');

      // Reserve the tile's aspect ratio before the sheet arrives.
      const w = toInt(hero.width, 0);
      const ht = toInt(hero.height, 0);
      if (w > 0 && ht > 0) { canvas.width = w; canvas.height = ht; }

      figure.dataset.state = 'loading';
      pane.img.decoding = 'async';
      pane.img.addEventListener('load', () => {
        pane.tw = pane.img.naturalWidth / columns;
        pane.th = pane.img.naturalHeight / rows;
        pane.ready = pane.tw >= 1 && pane.th >= 1;
        if (!pane.ready) { fail(); return; }
        canvas.width = Math.round(pane.tw);
        canvas.height = Math.round(pane.th);
        figure.dataset.state = 'ready';
        draw(pane);
        setEnabled(panes.every((view) => view.ready));
      });
      pane.img.addEventListener('error', fail);
      pane.img.src = hero[side];

      function fail() {
        figure.dataset.state = 'error';
        status.textContent = `These frames could not be loaded.${hero.alt ? ` (${hero.alt})` : ''}`;
      }
      return pane;
    }

    function draw(pane) {
      if (!pane.ready) return; // sheet still loading or failed
      const { ctx, canvas, img, tw, th } = pane;
      const sx = (frame % columns) * tw;          // row-major, chronological
      const sy = Math.floor(frame / columns) * th;
      ctx.clearRect(0, 0, canvas.width, canvas.height); // RGBA tiles: clear first
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, sx, sy, tw, th, 0, 0, canvas.width, canvas.height);
    }

    function show(index) {
      frame = ((index % frames) + frames) % frames;
      range.value = String(frame + 1);
      now.textContent = String(frame + 1);
      range.setAttribute('aria-valuetext', `Frame ${frame + 1} of ${frames}`);
      panes.forEach(draw);
    }

    function setPlaying(on) {
      playing = on;
      playButton.dataset.state = on ? 'playing' : 'paused';
      playText.textContent = on ? 'Pause' : 'Play';
      cancelAnimationFrame(rafId);
      last = 0;
      if (on) rafId = requestAnimationFrame(tick);
    }

    function tick(time) {
      const step = 1000 / fps;
      if (!last || time - last > 1000) last = time; // first tick, or back from a hidden tab
      const due = Math.floor((time - last) / step);
      if (due > 0) {
        last += due * step;
        show(frame + due);
      }
      rafId = requestAnimationFrame(tick);
    }

    playButton.addEventListener('click', () => setPlaying(!playing));
    range.addEventListener('input', () => {
      if (playing) setPlaying(false); // scrubbing takes over the clock
      show(Number(range.value) - 1);
    });
    $$('[data-step]', stage).forEach((button) => {
      button.addEventListener('click', () => {
        setPlaying(false);
        show(frame + Number(button.dataset.step));
      });
    });
    if (reducedMotion.addEventListener) {
      reducedMotion.addEventListener('change', (event) => { if (event.matches) setPlaying(false); });
    }

    show(frame); // start paused on the initial frame; never autoplay
  }

  function buildRuler(ruler, frames) {
    if (!ruler || frames < 2) return;
    const every = frames > 24 ? 5 : 1;
    for (let i = 0; i < frames; i += 1) {
      const major = i === 0 || i === frames - 1 || (i + 1) % every === 0;
      const mark = h('span', { class: major ? 'tick major' : 'tick' });
      mark.style.setProperty('--p', String(i / (frames - 1)));
      ruler.append(mark);
    }
  }


  function initGallery(list) {
    const section = $('#examples');
    if (!section) return;
    const items = Array.isArray(list) ? list.filter((item) => item && item.video) : [];
    if (!items.length) { hideSection('examples'); return; }

    const video = $('[data-video]', section);
    const picker = $('[data-picker]', section);
    const pager = $('[data-pager]', section);
    const errorNote = $('[data-video-err]', section);
    const fileLinks = $$('[data-video-link]', section);
    const nameOf = (item, i) => item.label || `Example ${i + 1}`;
    let active = -1;

    const buttons = items.map((item, i) => {
      const thumb = item.poster
        ? h('img', { src: item.poster, alt: '', loading: 'lazy', decoding: 'async' })
        : h('span', { class: 'pick-blank' });
      const button = h('button', { type: 'button', class: 'pick', 'aria-pressed': 'false' }, [
        thumb,
        h('span', { class: 'pick-t', text: nameOf(item, i) }),
        item.model ? h('span', { class: 'pick-m', text: item.model }) : null,
      ]);
      button.addEventListener('click', () => select(i, true));
      picker.append(h('li', {}, [button]));
      return button;
    });

    if (items.length < 2) {
      $('[data-pager-wrap]', section).hidden = true;
      picker.hidden = true;
    }

    $$('[data-go]', section).forEach((button) => {
      button.addEventListener('click', () => select(active + Number(button.dataset.go), true));
    });
    video.addEventListener('error', () => { errorNote.hidden = false; });

    // One <video>: switching replaces its source, so only one motion is ever loaded.
    function select(index, byUser) {
      const i = ((index % items.length) + items.length) % items.length;
      if (i === active) return;
      const resume = byUser && active > -1 && !video.paused && !video.ended && !reducedMotion.matches;
      const item = items[i];
      active = i;

      buttons.forEach((button, j) => button.setAttribute('aria-pressed', String(j === i)));
      errorNote.hidden = true;
      video.pause();
      if (item.poster) video.poster = item.poster;
      else video.removeAttribute('poster');
      video.setAttribute('aria-label', item.alt || nameOf(item, i));
      video.src = item.video; // preload="none": nothing downloads until play
      fileLinks.forEach((link) => { link.href = item.video; });

      $('[data-cap-label]', section).textContent = nameOf(item, i);
      $('[data-cap-model]', section).textContent = item.model || '';
      pager.textContent = `Example ${i + 1} of ${items.length}`;
      reveal(buttons[i].parentElement);
      if (resume) video.play().catch(() => {});
    }

    function reveal(li) {
      if (picker.hidden) return;
      const left = li.offsetLeft - (picker.clientWidth - li.offsetWidth) / 2;
      picker.scrollTo({ left: Math.max(0, left), behavior: reducedMotion.matches ? 'auto' : 'smooth' });
    }

    select(0, false);
    pager.setAttribute('aria-live', 'polite'); // announce later changes, not the first fill
  }


  function initScan(scan) {
    const section = $('#scan');
    if (!section) return;
    const figure = $('.player', section);
    if (!scan || !scan.video) { figure.hidden = true; return; } // keep the text, drop the empty player

    const video = $('[data-scan]', section);
    if (scan.poster) video.poster = scan.poster;
    video.setAttribute('aria-label', scan.alt || 'Scan video');
    video.src = scan.video;
    $$('[data-scan-link]', section).forEach((link) => { link.href = scan.video; });
    video.addEventListener('error', () => { $('[data-scan-err]', section).hidden = false; });
  }


  const two = (n) => n.toFixed(2);

  function missingCell(className) {
    return h('td', { class: className }, [
      h('span', { 'aria-hidden': 'true', text: '—' }),
      h('span', { class: 'sr', text: 'Not available' }),
    ]);
  }

  function valueCell(n, className) {
    return n == null ? missingCell(className) : h('td', { class: className, text: two(n) });
  }

  function changeCell(n, direction) {
    if (n == null) return missingCell('chg');
    const text = n > 0 ? `+${two(n)}` : n < 0 ? `\u2212${two(-n)}` : two(0);
    const preferred = direction !== 0 && n !== 0 && Math.sign(n) === direction;
    return h('td', { class: preferred ? 'chg good' : 'chg', text });
  }

  function initResults(rows, labels) {
    const section = $('#results');
    if (!section) return;
    const wrap = $('[data-results-wrap]', section);
    const table = $('[data-results]', section);
    const data = Array.isArray(rows) ? rows.filter(Boolean) : [];
    if (!data.length) { wrap.hidden = true; return; }

    const text = labels || {};
    // Field suffix 0 = before, 1 = after. An arrow in a label gives the preferred direction.
    const groups = [
      { key: 'held', label: text.held || 'Held (%)' },
      { key: 'take', label: text.take || 'Take-back (%)' },
    ].map((g) => ({ ...g, direction: g.label.includes('↑') ? 1 : g.label.includes('↓') ? -1 : 0 }));

    table.insertBefore(h('colgroup'), table.tHead);
    groups.forEach(() => table.insertBefore(h('colgroup', { span: '3' }), table.tHead));

    const top = h('tr', {}, [h('th', { scope: 'col', rowspan: '2', class: 'name', text: text.name || 'Backbone' })]);
    const sub = h('tr');
    groups.forEach((g) => {
      top.append(h('th', { scope: 'colgroup', colspan: '3', class: 'grp', text: g.label }));
      sub.append(
        h('th', { scope: 'col', class: 'start', text: 'Native' }),
        h('th', { scope: 'col', text: 'CommitStream' }),
        h('th', { scope: 'col', text: 'Change' }),
      );
    });
    table.tHead.append(top, sub);

    data.forEach((row) => {
      const tr = h('tr', {}, [h('th', { scope: 'row', text: row.name == null ? '' : String(row.name) })]);
      groups.forEach((g) => {
        const before = toNumber(row[`${g.key}0`]);
        const after = toNumber(row[`${g.key}1`]);
        const change = before == null || after == null ? null : Math.round((after - before) * 100) / 100;
        tr.append(valueCell(before, 'start'), valueCell(after), changeCell(change, g.direction));
      });
      table.tBodies[0].append(tr);
    });

    if (groups.some((g) => g.direction !== 0)) {
      table.caption.append(' Arrows show the preferred direction.');
    }
  }


  function initResources(list) {
    const ul = $('[data-resources]');
    if (!ul) return;
    const items = Array.isArray(list) ? list.filter((r) => r && r.href) : [];
    if (!items.length) { ul.hidden = true; return; }

    items.forEach((r) => {
      const external = /^https?:\/\//i.test(r.href);
      ul.append(h('li', {}, [
        h('a', { href: r.href }, [
          h('span', { class: 'link-l', text: r.label || r.href }),
          h('span', { class: 'link-h', 'aria-hidden': 'true', text: r.href.replace(/^https?:\/\//i, '') }),
          h('span', { class: 'link-a', 'aria-hidden': 'true', text: external ? '↗' : '→' }),
        ]),
      ]));
    });
  }


  [
    () => fillCollection(P.dataName),
    () => initStage(P.hero),
    () => initGallery(P.gallery),
    () => initScan(P.scan),
    () => initResults(P.results, P.resultLabels),
    () => initResources(P.resources),
  ].forEach((run) => {
    try { run(); } catch (error) { console.error(error); } // one broken block must not blank the page
  });
})();
