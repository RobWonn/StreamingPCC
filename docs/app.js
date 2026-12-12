/* Local, frame-aligned renders. Load only the current object's three views. */
(function () {
  'use strict';

  const doc = document;
  const $ = (s, root = doc) => root.querySelector(s);
  const $$ = (s, root = doc) => Array.from(root.querySelectorAll(s));
  const D = window.PROJECT;
  const make = (tag, cls, text) => {
    const el = doc.createElement(tag);
    if (cls) el.className = cls;
    if (text != null) el.textContent = text;
    return el;
  };
  const plain = e => e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;
  const clamp = (val, low, high) => Math.min(high, Math.max(low, val));

  const menu = $('.menu');
  const nav = $('#nav');
  function showMenu(open) {
    menu.setAttribute('aria-expanded', String(open));
    nav.classList.toggle('open', open);
  }
  menu.hidden = false;
  menu.onclick = () => showMenu(!nav.classList.contains('open'));
  doc.addEventListener('click', e => {
    if (nav.classList.contains('open') && !menu.contains(e.target)) showMenu(false);
  });
  doc.addEventListener('keydown', e => {
    if (e.key === 'Escape' && nav.classList.contains('open')) {
      showMenu(false);
      menu.focus();
    }
  });
  $('.bar').addEventListener('focusout', e => {
    if (!e.currentTarget.contains(e.relatedTarget)) showMenu(false);
  });
  const sections = $$('.nav a').map(a => [a, doc.getElementById(a.dataset.section || a.hash.slice(1))]);
  sections[0][0].addEventListener('click', e => {
    if (plain(e)) { e.preventDefault(); location.hash = 'compare'; }
  });
  function updateNav() {
    let active = 0;
    sections.forEach(([, section], i) => {
      if (section.getBoundingClientRect().top <= 105) active = i;
    });
    if (innerHeight + scrollY >= doc.documentElement.scrollHeight - 2) active = sections.length - 1;
    sections.forEach(([link], i) => {
      if (active === i) link.setAttribute('aria-current', 'location');
      else link.removeAttribute('aria-current');
    });
  }
  window.addEventListener('scroll', updateNav, {passive: true});
  window.addEventListener('resize', updateNav);
  updateNav();

  function replay() {
    const {examples, frames, width, height, columns, initial} = D;
    const rig = $('#rig'), plates = $('#plates'), deck = $('#deck'), scrub = $('#scrub');
    const status = $('#status'), play = $('#play'), blink = $('#blink');
    const first = $('.m-first'), last = $('.m-last');
    const views = $$('.pane').map(el => {
      const canvas = $('canvas', el);
      return {
        el, canvas, key: el.dataset.key, ctx: canvas.getContext('2d'),
        value: $('.measurement b', el)
      };
    });
    if (views.some(v => !v.ctx)) return;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    let frame = initial, timer, mode, current, pending;

    function focusArea(item) {
      const [x, y, x1, y1] = item.box;
      const table = item.id === 'table';
      const focus = table
        ? '<rect x="'+x+'" y="'+y+'" width="'+(x1-x)+'" height="'+(y1-y)+'" rx="6"/>'
        : '<circle cx="'+(x+x1)/2+'" cy="'+(y+y1)/2+'" r="'+(x1-x)/2+'"/>';
      const detail = table
        ? '<rect x="464" y="25" width="124" height="320" rx="24"/>'
        : '<circle cx="501" cy="185" r="93"/>';
      const line = 'M' + x1 + ' ' + (y+y1)/2 + 'L' + (table ? 464 : 408) + ' 185';
      return '<svg class="focus" aria-hidden="true" viewBox="0 0 600 370">' +
        '<path d="'+line+'" stroke-dasharray="5 6"/>' + detail + '<g>' + focus + '</g></svg>';
    }

    function render(next) {
      frame = clamp(next, 1, frames);
      const i = frame - 1;
      const x = i % columns * width, y = Math.floor(i / columns) * height;
      views.forEach(v => {
        v.ctx.drawImage(v.sheet, x, y, width, height, 0, 0, width, height);
        v.canvas.setAttribute('aria-label', current.label + ', ' + $('.tag', v.el).textContent +
          ', frame ' + frame + ' of ' + frames);
        v.value.textContent = v.key === 'input'
          ? current.observations[i].toLocaleString('en-US')
          : current[v.key][i] + ' / ' + current.reference;
      });
      $('#count').textContent = String(frame).padStart(2, '0');
      scrub.value = frame;
      scrub.style.setProperty('--progress', (frame-1)/(frames-1)*100 + '%');
      scrub.setAttribute('aria-valuetext', 'Frame ' + frame + ' of ' + frames);
      first.setAttribute('aria-current', String(frame === initial));
      last.setAttribute('aria-current', String(frame === frames));
    }
    function stop() {
      clearTimeout(timer);
      mode = '';
      play.dataset.state = 'paused';
      play.setAttribute('aria-label', 'Play');
      blink.setAttribute('aria-pressed', 'false');
    }
    function go(n) {
      stop();
      render(n);
      $('#live').textContent = current.label + ', frame ' + frame + ' of ' + frames;
    }
    function toggle(action) {
      const wasPlaying = mode === action;
      stop();
      if (wasPlaying || pending || !current) return;
      mode = action;
      if (action === 'play') {
        play.dataset.state = 'playing';
        play.setAttribute('aria-label', 'Pause');
      } else {
        blink.setAttribute('aria-pressed', 'true');
      }
      function tick() {
        if (action === 'play') {
          render(frame === frames ? 1 : frame + 1);
          timer = setTimeout(tick, frame === frames ? 900 : 125);
        } else {
          render(frame === frames ? initial : frames);
          timer = setTimeout(tick, reduced.matches ? 1400 : 850);
        }
      }
      tick();
    }

    function imageFor(id, key) {
      const img = new Image();
      img.src = 'media/replays/' + id + '/' + key + '.webp';
      return img.decode().then(() => {
        if (img.naturalWidth !== columns*width || img.naturalHeight !== Math.ceil(frames/columns)*height) {
          throw Error('Unexpected dimensions for ' + id);
        }
        return img;
      });
    }

    function choose(item) {
      if (item === current && !pending) return;
      const request = {};
      pending = request;
      stop();
      rig.setAttribute('aria-busy', 'true');
      status.hidden = true;
      const loading = setTimeout(() => {
        if (pending !== request) return;
        status.textContent = 'Loading ' + item.label.toLowerCase() + '…';
        status.hidden = false;
      }, 300);
      $$('button,input', deck).forEach(el => el.disabled = true);
      buttons.forEach((b, i) => b.classList.toggle('loading', item === examples[i]));
      Promise.all(views.map(v => imageFor(item.id, v.key))).then(sheets => {
        // A later selection may already be visible if the network reordered the responses.
        if (pending !== request) return;
        current = item;
        $('#object-name').textContent = item.label;
        $('#clip').href = item.id === 'table' ? 'leg-replay.gif' : 'media/' + item.id + '.mp4';
        $('#live').textContent = item.label + ', ' + item.model + ', frame ' + frame + ' of ' + frames;
        $('#model').textContent = item.model;
        $('.model-prefix').textContent = item.model + ' + ';
        $('#caption').textContent = item.id === 'table'
          ? 'By frame 40, AdaPoinTr loses part of the table leg. CommitStream keeps it in place.'
          : 'Compare the highlighted patch at frames 15 and 40. Orange points stay fixed as the scan grows.';
        views.forEach((v, i) => {
          v.sheet = sheets[i];
          v.canvas.removeAttribute('aria-hidden');
          v.canvas.setAttribute('role', 'img');
          const stage = $('.stage', v.el);
          const old = $('.focus', stage);
          if (old) old.remove();
          stage.insertAdjacentHTML('beforeend', focusArea(item));
        });
        render(frame);
        rig.classList.add('ready');
        buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(item === examples[i])));
        status.hidden = true;
      }).catch(() => {
        if (pending !== request) return;
        status.textContent = 'Could not load the replay. ';
        const a = make('a', '', 'Watch the ' + item.label.toLowerCase() + ' animation');
        a.href = (item.id === 'table' ? 'leg-replay' : item.id) + '.gif';
        status.appendChild(a);
        status.hidden = false;
      }).finally(() => {
        clearTimeout(loading);
        if (pending !== request) return;
        pending = null;
        rig.removeAttribute('aria-busy');
        buttons.forEach(b => b.classList.remove('loading'));
        $$('button,input', deck).forEach(el => el.disabled = !current);
      });
    }
    const buttons = examples.map(item => {
      const b = make('button', 'choice');
      b.type = 'button';
      b.setAttribute('aria-controls', 'rig');
      b.setAttribute('aria-pressed', 'false');
      const thumb = new Image(96,56);
      thumb.alt = '';
      thumb.src = 'media/replays/' + item.id + '/object.webp';
      b.append(thumb, make('span', '', item.label));
      b.onclick = () => choose(item);
      plates.appendChild(b);
      return b;
    });
    plates.hidden = deck.hidden = false;
    play.onclick = () => toggle('play');
    blink.onclick = () => toggle('blink');
    first.onclick = () => go(initial);
    last.onclick = () => go(frames);
    $('#prev').onclick = () => go(frame-1);
    $('#next').onclick = () => go(frame+1);
    scrub.oninput = () => go(Number(scrub.value));
    rig.addEventListener('keydown', e => {
      if (!current || pending || e.ctrlKey || e.altKey || e.metaKey) return;
      if (e.key.toLowerCase() === 'k' || (e.key === ' ' && e.target === scrub)) toggle('play');
      else if (e.key.toLowerCase() === 'b') toggle('blink');
      else if (e.target === scrub) return;
      else if (e.key === 'ArrowLeft') go(frame-1);
      else if (e.key === 'ArrowRight') go(frame+1);
      else if (e.key === 'Home') go(1);
      else if (e.key === 'End') go(frames);
      else return;
      e.preventDefault();
    });
    const help = $('.help');
    help.addEventListener('toggle', () => rig.classList.toggle('measuring', help.open));
    doc.addEventListener('visibilitychange', () => { if (doc.hidden) stop(); });
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(([entry]) => { if (!entry.isIntersecting) stop(); }).observe(rig);
    }
    const requested = new URLSearchParams(location.search).get('example');
    choose(examples.find(o => o.id === requested) || examples[0]);
  }
  if (D) replay();

  // Display the poster until playback starts. Only fetch the video near the viewport.
  const movie = $('#scan-video');
  const start = $('#scan-play');
  movie.controls = false;
  start.hidden = false;
  function startScan() {
    movie.play().catch(() => {
      movie.controls = true;
      start.hidden = true;
    });
  }
  start.onclick = startScan;
  movie.addEventListener('play', () => {
    start.hidden = true;
    movie.controls = true;
  });
  if ('IntersectionObserver' in window && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    let firstVisit = true;
    new IntersectionObserver(([entry]) => {
      if (firstVisit && entry.intersectionRatio >= .55) {
        firstVisit = false;
        if (!movie.currentTime && movie.paused) startScan();
      }
      if (!entry.isIntersecting) movie.pause();
    }, { threshold: [0, .55] }).observe(movie);
  }

  function results() {
    const all = D.results.map(r => ({...r, held: r.held1 - r.held0, take: r.take1 - r.take0}));
    const number = v => v.toFixed(2);
    const delta = v => (v > 0 ? '+' : '−') + number(Math.abs(v));
    const metrics = ['held', 'take'];
    const limits = {};
    metrics.forEach(metric => {
      const axis = metric === 'held' ? $('#ax-h') : $('#ax-t');
      const max = Math.max(...all.flatMap(r => [r[metric+'0'], r[metric+'1']]));
      const unit = metric === 'held' ? 10 : 5;
      const end = limits[metric] = Math.ceil(max/unit)*unit;
      axis.append(make('b', '', D.resultLabels[metric]), make('span', '', '0'), make('span', '', end));
    });
    function draw() {
      const list = all.slice();
      switch ($('#sort').value) {
        case 'held': list.sort((a, b) => b.held - a.held); break;
        case 'take': list.sort((a, b) => a.take - b.take); break;
        case 'name': list.sort((a, b) => a.name.localeCompare(b.name)); break;
      }
      const rows = $('#rows');
      rows.textContent = '';
      const tbody = $('#tbl tbody');
      if (tbody) {
        const byName = new Map(Array.from(tbody.rows, row => [row.cells[0].textContent, row]));
        list.forEach(r => tbody.appendChild(byName.get(r.name)));
      }
      list.forEach(r => {
        const row = make('li', 'row');
        row.appendChild(make('span', 'bb', r.name));
        metrics.forEach(metric => {
          const a = r[metric+'0'], b = r[metric+'1'];
          const track = make('span', 'trk ' + metric);
          track.style.setProperty('--from', 100*a/limits[metric]+'%');
          track.style.setProperty('--to', 100*b/limits[metric]+'%');
          track.title = D.resultLabels[metric] + ' · ' + number(a) + ' → ' + number(b);
          track.append(make('span', 'sr', track.title), make('i'));
          row.append(track, make('span', 'dv', delta(r[metric])));
        });
        rows.appendChild(row);
      });
    }
    draw();
    $('#sort').addEventListener('change', draw);
    const table = $('#tbl');
    table.createCaption().textContent = 'Δ is the change in percentage points from the backbone to CommitStream.';
    const head = table.createTHead();
    const label = head.insertRow();
    const sub = head.insertRow();
    const name = make('th', '', 'Backbone');
    name.rowSpan = 2;
    name.scope = 'col';
    label.appendChild(name);
    metrics.forEach(metric => {
      const th = make('th', '', D.resultLabels[metric]);
      th.colSpan = 3;
      th.scope = 'colgroup';
      label.appendChild(th);
      ['Native', '+ CommitStream', 'Δ'].forEach(s => {
        const th = make('th', '', s);
        th.scope = 'col';
        sub.appendChild(th);
      });
    });
    function addRow(parent, r) {
      const tr = parent.insertRow();
      const cell = make('th', '', r.name);
      cell.scope = 'row';
      tr.appendChild(cell);
      metrics.forEach(k => {
        tr.insertCell().textContent = number(r[k+'0']);
        tr.insertCell().textContent = number(r[k+'1']);
        tr.insertCell().textContent = delta(r[k]);
      });
    }
    const body = table.createTBody();
    all.forEach(r => addRow(body, r));
    const mean = {name: 'Mean'};
    for (const k of Object.keys(all[0])) {
      if (k !== 'name') mean[k] = all.reduce((sum,r) => sum + r[k], 0) / all.length;
    }
    addRow(table.createTFoot(), mean);
    $('#re').hidden = false;
    $('#show-table').onclick = function () {
      const show = $('#exact').hidden;
      $('#exact').hidden = !show;
      this.setAttribute('aria-expanded', String(show));
      this.textContent = show ? 'Hide numeric table' : 'Show numeric table';
    };
  }
  if (D) results();

  /* ---------------- method figure: zoom dialog ---------------- */
  var dlg = $('#lightbox'), figLink = $('#fig-link');
  if (dlg && figLink && typeof dlg.showModal === 'function') {
    var view = $('.lb-view', dlg), big = $('img', view), zbtn = $$('[data-z]', dlg), z = 'fit', drag = null, moved = false;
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

})();
