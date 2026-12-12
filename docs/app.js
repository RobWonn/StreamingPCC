/* Local, frame-aligned renders with progressive playback. */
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
    let active, source, recent;
    const isPair = n => n === initial || n === frames;
    const sequence = () => source && (source.sheets || source.motion);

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

    function position(n) {
      scrub.value = n;
      scrub.style.setProperty('--progress', (n-1)/(frames-1)*100 + '%');
      scrub.setAttribute('aria-valuetext', 'Frame ' + n + ' of ' + frames);
    }
    function render(next) {
      frame = clamp(next, 1, frames);
      const i = frame - 1;
      views.forEach((v, pane) => {
        const draw = (image, x, y, w, h) => v.ctx.drawImage(image, x*w, y*h, w, h, 0, 0, width, height);
        if (source.sheets) {
          draw(source.sheets[pane], i % columns, Math.floor(i / columns), width, height);
        } else if (source.pair && isPair(frame)) {
          draw(source.pair, pane, frame === initial ? 0 : 1, 360, 222);
        } else {
          draw(source.motion, (i % 4) * views.length + pane, Math.floor(i / 4), 300, 185);
        }
        v.canvas.setAttribute('aria-label', current.label + ', ' + $('.tag', v.el).textContent +
          ', frame ' + frame + ' of ' + frames);
        v.value.textContent = v.key === 'input'
          ? current.observations[i].toLocaleString('en-US')
          : current[v.key][i] + ' / ' + current.reference;
      });
      $('#count').textContent = String(frame).padStart(2, '0');
      position(frame);
      first.setAttribute('aria-current', String(frame === initial));
      last.setAttribute('aria-current', String(frame === frames));
    }
    function stop() {
      clearTimeout(timer);
      if (source && source.resume) {
        source.resume = null;
        position(frame);
      }
      mode = '';
      play.dataset.state = 'paused';
      play.setAttribute('aria-label', 'Play');
      blink.setAttribute('aria-pressed', 'false');
    }
    function oncePlayable(then) {
      if (sequence()) return then();
      if (source.retry || active !== source) {
        stop();
        position(frame);
        return;
      }
      source.resume = then;
      play.dataset.state = 'waiting';
      play.setAttribute('aria-label', 'Cancel pending playback');
      motionFor(source);
    }
    function go(n) {
      stop();
      n = clamp(n, 1, frames);
      if (!sequence() && !isPair(n)) {
        position(n);
        return oncePlayable(() => go(n));
      }
      render(n);
      $('#live').textContent = current.label + ', frame ' + frame + ' of ' + frames;
    }
    function toggle(action) {
      const wasPlaying = mode === action || (action === 'play' && source && source.resume);
      stop();
      if (wasPlaying || pending || !current) return;
      mode = action;
      if (action === 'blink') blink.setAttribute('aria-pressed', 'true');
      function tick() {
        if (action === 'play') {
          render(frame === frames ? 1 : frame + 1);
          timer = setTimeout(tick, frame === frames ? 900 : 125);
        } else {
          render(frame === frames ? initial : frames);
          timer = setTimeout(tick, reduced.matches ? 1400 : 850);
        }
      }
      if (action === 'play') oncePlayable(() => {
        play.dataset.state = 'playing';
        play.setAttribute('aria-label', 'Pause');
        tick();
      });
      else tick();
    }

    // A small, single request covers both comparison frames in every pane.
    // Preload only those pairs near the viewport, never 24 full replays.
    const pairs = new Map(), visited = new Set();
    const connection = navigator.connection;
    const conserve = connection && (connection.saveData || /2g|3g/.test(connection.effectiveType));
    const pathFor = (item, name) => 'media/replays/' + item.id + '/' + name + '.webp';
    function pairFor(item, priority = 'low') {
      let entry = pairs.get(item);
      if (!entry) {
        const img = new Image();
        img.fetchPriority = priority;
        img.src = pathFor(item, 'preview');
        const ready = img.decode().then(() => {
          if (img.naturalWidth !== 1080 || img.naturalHeight !== 444) throw Error('Bad preview');
          return img;
        }).catch(() => {
          pairs.delete(item);
          return null; // The original sheets can load independently.
        });
        entry = {img, ready};
        pairs.set(item, entry);
      }
      if (priority === 'high') entry.img.fetchPriority = priority;
      return entry.ready;
    }

    // Using the same image URLs lets the browser reuse its decoded image
    // cache. Drop in-flight references when another selection takes over.
    async function imageFor(job, key, w, h) {
      const img = new Image();
      const {signal} = job.controller;
      const cancel = () => img.removeAttribute('src');
      signal.addEventListener('abort', cancel);
      img.fetchPriority = key === 'motion' ? 'high' : 'low';
      img.src = pathFor(job.item, key);
      try {
        await img.decode();
        if (img.naturalWidth !== w || img.naturalHeight !== h) throw Error('Bad sheet');
        return img;
      } finally {
        signal.removeEventListener('abort', cancel);
      }
    }

    function controls() {
      const busy = !!pending || !current;
      $$('button', deck).forEach(el => el.disabled = busy);
      scrub.disabled = busy;
      save.disabled = busy;
    }

    function failed(job) {
      if (job !== active) return;
      job.retry = true;
      if (pending) {
        pending = null;
        active = null;
        showSelection();
      }
      stop();
      rig.removeAttribute('aria-busy');
      buttons.forEach(b => b.classList.remove('loading'));
      controls();
      const item = job.item;
      status.textContent = 'Could not load the replay. ';
      const a = make('a', '', item.animation ? 'Watch the ' + item.label.toLowerCase() + ' animation' : 'View frames 15 and 40');
      a.href = item.animation ? (item.id === 'table' ? 'leg-replay' : item.id) + '.gif'
        : pathFor(item, 'comparison');
      status.appendChild(a);
      status.hidden = false;
    }

    // Only request the compact 40-frame sheet when a non-key frame is
    // needed before the originals arrive, or as a fallback if they fail.
    function motionFor(job) {
      if (job.motionTask) return job.motionTask;
      job.motionTask = imageFor(job, 'motion', 3600, 1850).then(img => {
        if (active !== job || job.sheets) return;
        job.motion = img;
        display(job);
      }, () => null);
      return job.motionTask;
    }

    function fullReplay(job) {
      if (active !== job) return;
      const sheets = views.map(v => imageFor(job, v.key, columns * width, Math.ceil(frames / columns) * height));
      Promise.all(sheets).then(images => {
        if (active !== job) return;
        visited.add(job.item);
        job.sheets = images;
        job.motion = null;
        recent = {item: job.item, sheets: images};
        display(job);
        job.controller.abort();
      }, async () => {
        if (active !== job) return;
        await motionFor(job);
        if (active !== job) return;
        job.controller.abort();
        if (!job.motion) failed(job);
      });
    }

    function choose(item, share = true) {
      if (active && item === active.item && !active.retry) {
        status.hidden = true;
        return;
      }
      stop();
      if (active) {
        clearTimeout(active.start);
        active.controller.abort();
      }
      const job = {item, share, controller: new AbortController()};
      active = pending = job;
      status.hidden = true;
      rig.setAttribute('aria-busy', 'true');
      controls();
      buttons.forEach((b, i) => b.classList.toggle('loading', item === examples[i]));
      if (recent && recent.item === item) {
        job.sheets = recent.sheets;
        display(job);
        return;
      }
      if (isPair(frame)) {
        pairFor(item, 'high').then(img => {
          if (!img || active !== job || source === job) return;
          job.pair = img;
          display(job);
        });
      } else {
        motionFor(job);
      }
      // Skip expensive requests when browsing through many thumbnails.
      job.start = setTimeout(() => fullReplay(job), share && !visited.has(item) ? 150 : 0);
    }

    function display(job) {
      if (job !== active) return;
      const {item} = job;
      rig.dataset.quality = job.sheets ? 'full' : job.motion ? 'motion' : 'preview';
      if (source !== job) {
        source = job;
        current = item;
        pending = null;
        $('#object-name').textContent = item.label;
        const clip = $('#clip'), paper = $('#paper-figure');
        clip.href = item.animation || pathFor(item, 'comparison');
        clip.textContent = item.animation ? 'Open the original animation ↗' : 'View frame 15 above frame 40 ↗';
        paper.hidden = !item.figure;
        if (item.figure) {
          const [figure, row] = item.figure.split('.');
          paper.href = 'media/figures/' + figure.toLowerCase() + '.webp';
          paper.textContent = 'Fig. ' + figure + ' · Row ' + row + ' ↗';
          paper.dataset.alt = 'Figure ' + figure + ' at frames 15 and 40. ' + item.label + ' appears in row ' + row + '.';
        }
        $('#live').textContent = title(item) + ', frame ' + frame + ' of ' + frames;
        $('#model').textContent = item.model;
        $('.model-prefix').textContent = item.model + ' + ';
        $('#caption').textContent = item.id === 'table'
          ? 'By frame 40, AdaPoinTr loses part of the table leg. CommitStream keeps it in place.'
          : (item.detail || item.label) + ' · Frame 40 · ' + item.native[frames - 1] + ' → ' +
            item.method[frames - 1] + ' of ' + item.reference + ' local matches.';
        if (job.share) updateLink(item);
        views.forEach(v => {
          v.canvas.removeAttribute('aria-hidden');
          v.canvas.setAttribute('role', 'img');
          const stage = $('.stage', v.el);
          const old = $('.focus', stage);
          if (old) old.remove();
          stage.insertAdjacentHTML('beforeend', focusArea(item));
        });
        showSelection();
        rig.classList.add('ready');
        rig.removeAttribute('aria-busy');
        buttons.forEach(b => b.classList.remove('loading'));
      }
      // Once visible, upgrades only repaint the current frame. They never
      // restart the clock, change the selected object or move the scrubber.
      render(frame);
      controls();
      if (job.resume && sequence()) {
        const resume = job.resume;
        job.resume = null;
        resume();
      }
    }

    // The same replay can be reached from several collections.
    const gallery = $('#gallery'), filters = $$('#collections button');
    const save = $('#save-choice'), copy = $('#copy-list'), note = $('#save-note');
    const message = $('#save-message'), manual = $('#manual-copy');
    const storageKey = 'commitstream.saved.v1';
    const byId = new Map(examples.map(item => [item.id, item]));
    const number = item => String(examples.indexOf(item) + 1).padStart(2, '0');
    const title = item => '#' + number(item) + ' · ' + (item.shortName || item.label) + ' · ' + item.model +
      (item.figure ? ' · Fig. ' + item.figure.split('.')[0] + ', row ' + item.figure.split('.')[1] : '');
    const saved = new Set();
    let collection = 'featured', persistent = true;
    try {
      const list = JSON.parse(localStorage.getItem(storageKey) || '[]');
      if (Array.isArray(list)) list.forEach(id => { if (byId.has(id)) saved.add(id); });
    } catch (_) { persistent = false; }

    const members = name => {
      if (name === 'all') return examples;
      if (name === 'saved') return examples.filter(item => saved.has(item.id));
      return D[name].map(id => byId.get(id));
    };
    function updateLink(item) {
      // Share the selected replay, never the viewer's private saved list.
      const url = new URL(location.href);
      url.searchParams.set('example', item.id);
      if (collection === 'appendix' || collection === 'all') url.searchParams.set('collection', collection);
      else url.searchParams.delete('collection');
      try { history.replaceState(history.state, '', url); } catch (_) {}
    }
    function showSelection() {
      const marked = current && saved.has(current.id);
      save.disabled = !!pending || !current;
      save.setAttribute('aria-pressed', String(!!marked));
      $('span', save).textContent = marked ? 'Saved' : 'Save';
      save.title = current ? (marked ? 'Remove ' : 'Save ') + title(current) : 'Save example';
      save.setAttribute('aria-label', save.title);
      $('#saved-total').textContent = saved.size || '';
      buttons.forEach((b, i) => {
        b.setAttribute('aria-pressed', String(current === examples[i]));
        b.classList.toggle('is-saved', saved.has(examples[i].id));
        b.title = title(examples[i]) + (saved.has(examples[i].id) ? ' · Saved' : '');
        b.setAttribute('aria-label', b.title);
      });
    }
    function showCollection(name) {
      collection = name;
      gallery.dataset.collection = name;
      filters.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.set === name)));
      const items = members(name);
      plates.replaceChildren(...items.map(item => {
        const b = buttons[examples.indexOf(item)];
        const thumb = $('img', b);
        if (!thumb.hasAttribute('src')) thumb.src = 'media/replays/' + item.id + '/object.webp';
        $('.label', b).textContent = name === 'featured' && item.shortName ? item.shortName : item.label;
        $('.ref', b).textContent = name === 'appendix' ? item.figure : '#' + number(item);
        return b;
      }));
      plates.hidden = !items.length;
      note.hidden = name !== 'saved';
      copy.hidden = !saved.size;
      manual.hidden = true;
      message.textContent = !saved.size ? 'Use the bookmark to save examples here.' :
        persistent ? 'Saved in this browser.' : 'Saved for this visit only.';
      showSelection();
      return items;
    }
    const near = !conserve && 'IntersectionObserver' in window && new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        near.unobserve(entry.target);
        pairFor(byId.get(entry.target.dataset.id));
      }
    }, {rootMargin: '64px 0px'});
    const buttons = examples.map(item => {
      const b = make('button', 'choice');
      b.type = 'button';
      b.dataset.id = item.id;
      if (near) near.observe(b);
      if (!conserve) {
        b.onpointerenter = b.onfocus = () => pairFor(item);
      }
      b.setAttribute('aria-controls', 'rig');
      const thumb = new Image(96, 56);
      thumb.alt = '';
      b.append(thumb, make('span', 'label', item.label), make('span', 'ref'));
      b.onclick = () => {
        choose(item);
        if (rig.getBoundingClientRect().top < 0) rig.scrollIntoView({block: 'start'});
      };
      return b;
    });
    filters.forEach(b => {
      b.setAttribute('aria-controls', 'plates');
      b.onclick = () => {
        const items = showCollection(b.dataset.set);
        const next = items.includes(current) ? current : items[0];
        if (next) choose(next);
        if (next && next === current && !pending) updateLink(next);
      };
    });
    save.onclick = () => {
      if (!current || pending) return;
      if (saved.has(current.id)) saved.delete(current.id);
      else saved.add(current.id);
      try {
        localStorage.setItem(storageKey, JSON.stringify([...saved]));
        persistent = true;
      } catch (_) { persistent = false; }
      const items = showCollection(collection);
      if (collection === 'saved' && items.length && !items.includes(current)) choose(items[0]);
      $('#live').textContent = title(current) + (saved.has(current.id) ? ' saved' : ' removed');
    };
    copy.onclick = async () => {
      const text = members('saved').map(title).join('\n');
      if (!text) return;
      try {
        await navigator.clipboard.writeText(text);
        message.textContent = 'Copied ' + saved.size + (saved.size === 1 ? ' example.' : ' examples.');
      } catch (_) {
        manual.value = text;
        manual.hidden = false;
        manual.select();
        message.textContent = 'Copy the selected list below.';
      }
    };
    $('#appendix-total').textContent = D.appendix.length;
    $('#total').textContent = examples.length;
    gallery.hidden = deck.hidden = false;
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
    const query = new URLSearchParams(location.search);
    const requested = byId.get(query.get('example'));
    let group = query.get('collection');
    if (!['featured', 'appendix', 'all'].includes(group) || (requested && !members(group).includes(requested))) {
      group = !requested || D.featured.includes(requested.id) ? 'featured' :
        D.appendix.includes(requested.id) ? 'appendix' : 'all';
    }
    const items = showCollection(group);
    choose(requested || items[0], false);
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

  /* ---------------- paper figures and method diagram ---------------- */
  var dlg = $('#lightbox'), figLink;
  if (dlg && typeof dlg.showModal === 'function') {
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
    var open = function (link) {
      figLink = link;
      big.src = link.href;
      big.alt = link.dataset.alt || 'Enlarged CommitStream method diagram';
      dlg.setAttribute('aria-label', big.alt);
      $('.lb-bar a', dlg).href = link.href;
      dlg.showModal();
      setZoom('fit');
      view.focus();
    };
    $$('.zoom-link').forEach(link => link.addEventListener('click', e => {
      if (!plain(e)) return;
      e.preventDefault();
      open(link);
    }));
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
