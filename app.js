'use strict';
(function () {
  const DATA = window.FRASE_DEMO;
  const NS = 'http://www.w3.org/2000/svg';
  const fmt = v => (v == null || !isFinite(v) ? '–' : (v < 0 ? '−' : '') + Math.abs(v).toFixed(1));

  /* ---------- theme ---------- */
  const toggle = document.getElementById('theme-toggle');
  if (toggle) toggle.addEventListener('click', () => {
    const root = document.documentElement;
    const dark = root.dataset.theme ? root.dataset.theme === 'dark'
      : window.matchMedia('(prefers-color-scheme: dark)').matches;
    root.dataset.theme = dark ? 'light' : 'dark';
    try { localStorage.setItem('frase-theme', root.dataset.theme); } catch (e) {}
  });

  /* ---------- dom helpers ---------- */
  function el(name, attrs, parent) {
    const node = document.createElementNS(NS, name);
    for (const k in attrs) node.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(node);
    return node;
  }
  function h(tag, attrs, children) {
    const node = document.createElement(tag);
    for (const k in attrs || {}) {
      if (k === 'text') node.textContent = attrs[k];
      else node.setAttribute(k, attrs[k]);
    }
    (children || []).forEach(c => c && node.appendChild(c));
    return node;
  }

  /* ---------- top view ----------
     Page convention: the listener faces up; angles in degrees from the front, positive toward the left. */
  function makeGeom(rmax, size) {
    const c = size / 2, s = (size / 2 - 10) / rmax;
    const pt = (r, th) => {
      const a = th * Math.PI / 180;
      return [c - r * s * Math.sin(a), c - r * s * Math.cos(a)];
    };
    return { c, s, rmax, pt };
  }
  function circlePath(g, r) {
    const [x0, y0] = g.pt(r, 0), [x1, y1] = g.pt(r, 180), R = r * g.s;
    return `M${x0},${y0}A${R},${R} 0 1 0 ${x1},${y1}A${R},${R} 0 1 0 ${x0},${y0}Z`;
  }
  function arcPath(g, r, a1, a2, move) {
    const [x1, y1] = g.pt(r, a1), [x2, y2] = g.pt(r, a2), R = r * g.s;
    const large = Math.abs(a2 - a1) > 180 ? 1 : 0, sweep = a2 > a1 ? 0 : 1;
    return `${move ? 'M' : 'L'}${x1},${y1}A${R},${R} 0 ${large} ${sweep} ${x2},${y2}`;
  }
  function shapePaths(g, shape) {
    switch (shape.kind) {
      case 'disk': return [{ d: circlePath(g, shape.r) }];
      case 'annulus': return [{ d: circlePath(g, shape.r_out) + circlePath(g, shape.r_in), rule: 'evenodd' }];
      case 'window':
      case 'sector': {
        const r = shape.kind === 'window' ? g.rmax * 3 : shape.r;
        if (shape.width >= 360) return [{ d: circlePath(g, r) }];
        const a1 = shape.center - shape.width / 2, a2 = shape.center + shape.width / 2;
        return [{ d: `M${g.c},${g.c}` + arcPath(g, r, a1, a2, false) + 'Z' }];
      }
      case 'annular_sector': {
        const a1 = shape.center - shape.width / 2, a2 = shape.center + shape.width / 2;
        return [{ d: arcPath(g, shape.r_out, a1, a2, true) + arcPath(g, shape.r_in, a2, a1, false) + 'Z' }];
      }
      case 'union': return shape.parts.flatMap(p => shapePaths(g, p));
      default: return [];
    }
  }
  let clipSerial = 0;
  function topView(scene, opts) {
    const size = 300, k = (opts && opts.compact) ? 1.9 : 1;
    const g = makeGeom(scene.rmax, size);
    const svg = el('svg', { viewBox: `0 0 ${size} ${size}`, class: 'topview', role: 'img' });
    svg.setAttribute('aria-label', scene.alt || 'Top view of the scene');
    if (scene.tooltip) el('title', {}, svg).textContent = scene.tooltip;
    const clipId = 'clip' + (++clipSerial);
    el('rect', { x: 0, y: 0, width: size, height: size, rx: 12 }, el('clipPath', { id: clipId }, el('defs', {}, svg)));
    el('rect', { x: 0.5, y: 0.5, width: size - 1, height: size - 1, rx: 12, fill: 'var(--soft)', stroke: 'var(--line)' }, svg);
    const body = el('g', { 'clip-path': `url(#${clipId})` }, svg);
    for (let r = 1; r <= g.rmax; r += 1) {
      el('circle', { cx: g.c, cy: g.c, r: r * g.s, fill: 'none', stroke: 'var(--line)', 'stroke-dasharray': '3 4' }, body);
    }
    const regionLayer = el('g', {}, body);
    const drawRegions = selectedId => {
      regionLayer.textContent = '';
      (scene.regions || []).forEach(reg => {
        const on = selectedId == null || reg.id === selectedId;
        const color = reg.color || 'var(--accent)';
        const grp = el('g', {}, regionLayer);
        const fill = el('g', { opacity: on ? 0.22 : 0 }, grp);
        const paths = shapePaths(g, reg.shape);
        paths.forEach(p => el('path', { d: p.d, fill: color, 'fill-rule': p.rule || 'nonzero' }, fill));
        paths.forEach(p => el('path', {
          d: p.d, fill: 'none', 'fill-rule': p.rule || 'nonzero', stroke: color,
          'stroke-width': (on ? 2 : 1) * k, 'stroke-opacity': on ? 0.95 : 0.3,
          'stroke-dasharray': reg.dashed ? '6 5' : 'none'
        }, grp));
      });
    };
    drawRegions(opts && opts.selected);
    const head = el('g', {}, body);
    el('path', { d: `M${g.c - 5 * k},${g.c - 9 * k}L${g.c},${g.c - 16 * k}L${g.c + 5 * k},${g.c - 9 * k}Z`, fill: 'var(--ink)' }, head);
    el('circle', { cx: g.c, cy: g.c, r: 10 * k, fill: 'var(--card)', stroke: 'var(--ink)', 'stroke-width': 2 * k }, head);
    const spkLayer = el('g', {}, body);
    const drawSpeakers = insideSet => {
      spkLayer.textContent = '';
      const placed = [];
      scene.speakers.forEach(sp => {
        const inside = insideSet ? insideSet.has(sp.label) : sp.inside;
        const x = g.c + sp.x * g.s, y = g.c - sp.y * g.s;
        const off = 12 * k;
        const near = scene.speakers.some(o => o !== sp && Math.hypot((g.c + o.x * g.s) - x, (g.c - o.y * g.s) - y) < 22 * k);
        let right = sp.x >= 0, dy = 0;
        const clash = r => placed.some(p => Math.abs(p.y - y) < 16 * k && Math.abs(p.x - (x + (r ? off : -off))) < 20 * k && p.r === r);
        if (near && clash(right)) right = !right;
        if (near && clash(right)) dy = 15 * k;
        placed.push({ x: x + (right ? off : -off), y: y + dy, r: right });
        const color = sp.role === 'after' ? 'var(--warm)' : (inside ? 'var(--accent)' : 'var(--outside)');
        el('circle', { cx: x, cy: y, r: 8.5 * k, fill: color, stroke: 'var(--card)', 'stroke-width': 2 * k }, spkLayer);
        if (k === 1 || (opts && opts.labels)) el('text', {
          x: x + (right ? off : -off), y: y + 5 * k + dy, 'font-size': 15 * k, 'font-weight': 700,
          fill: color, 'text-anchor': right ? 'start' : 'end'
        }, spkLayer).textContent = sp.label;
      });
    };
    drawSpeakers(opts && opts.inside);
    return { svg, select(id, insideSet) { drawRegions(id); drawSpeakers(insideSet); } };
  }

  /* ---------- player ---------- */
  const allAudio = new Set();
  function makePlayer(tracks, label) {
    let list = tracks, active = (tracks.find(t => t.src) || {}).key;
    const wrap = h('div', { class: 'player' });
    const buttons = h('div', { class: 'source-buttons', role: 'group', 'aria-label': `Audio source for ${label}` });
    const audio = h('audio', { controls: '', preload: 'none' });
    allAudio.add(audio);
    audio.addEventListener('play', () => allAudio.forEach(a => { if (a !== audio) a.pause(); }));
    const spec = h('div', { class: 'spectrogram' });
    const img = h('img', { alt: '', loading: 'lazy', width: 1000, height: 200 });
    const head = h('div', { class: 'playhead' });
    spec.append(img, head);
    wrap.append(buttons, audio, spec);

    let raf = 0;
    const tick = () => {
      const d = audio.duration;
      head.style.left = d ? (100 * audio.currentTime / d) + '%' : '0';
      if (!audio.paused) raf = requestAnimationFrame(tick);
    };
    audio.addEventListener('play', () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(tick); });
    audio.addEventListener('pause', tick);
    audio.addEventListener('seeked', tick);
    spec.addEventListener('click', ev => {
      const r = spec.getBoundingClientRect();
      if (audio.duration) audio.currentTime = audio.duration * (ev.clientX - r.left) / r.width;
    });

    function show(key, keepTime) {
      const t = list.find(x => x.key === key && x.src);
      if (!t) return;
      const time = audio.currentTime, playing = !audio.paused;
      const resume = keepTime && (time > 0 || playing);
      active = key;
      if (resume) {
        audio.preload = 'auto';
        audio.addEventListener('loadedmetadata', function once() {
          audio.removeEventListener('loadedmetadata', once);
          audio.currentTime = Math.min(time, audio.duration || time);
          if (playing) audio.play().catch(() => {});
        });
      }
      audio.src = t.src;
      if (resume) audio.load();
      audio.setAttribute('aria-label', `${label}: ${t.label}`);
      img.src = t.spec || '';
      img.alt = `Spectrogram: ${t.label}`;
      spec.hidden = !t.spec;
      buttons.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.key === key)));
      tick();
    }
    function render() {
      buttons.textContent = '';
      list.forEach(t => {
        const b = h('button', { type: 'button', class: 'source-button', 'data-key': t.key, 'aria-pressed': 'false', text: t.label });
        if (!t.src) { b.disabled = true; b.title = 'Silent for an empty region'; }
        b.addEventListener('click', () => show(t.key, true));
        buttons.appendChild(b);
      });
    }
    render();
    if (active) show(active, false);
    return {
      node: wrap, audio,
      setTracks(next) {
        list = next; render();
        show(list.find(t => t.key === active && t.src) ? active : list.find(t => t.src).key, true);
      }
    };
  }
  function trackList(ex, region) {
    const r = region || ex;
    return [
      { key: 'mixture', label: 'Mixture', src: ex.audio.mixture, spec: ex.spec && ex.spec.mixture },
      { key: 'reference', label: 'Target', src: r.audio.reference, spec: r.spec && r.spec.reference },
      { key: 'frase', label: 'FRASE', src: r.audio.frase, spec: r.spec && r.spec.frase },
      { key: 'crezero', label: 'C-ReZero', src: r.audio.crezero, spec: r.spec && r.spec.crezero }
    ];
  }
  function scoreLine(m, kind, label) {
    const p = h('p', { class: 'score' });
    p.append(
      h('span', { class: 'score-label', text: label || (kind === 'rempty' ? 'Residual, lower is better' : 'SI-SDRi') }),
      h('span', { class: 'score-frase', text: `FRASE ${fmt(m.frase)}` }),
      h('span', { class: 'score-base', text: `C-ReZero ${fmt(m.crezero)} dB` })
    );
    return p;
  }

  /* ---------- compact card ---------- */
  function card(ex) {
    const node = h('article', { class: 'card', id: ex.id });
    const view = topView({ rmax: ex.rmax, speakers: ex.speakers, regions: [{ id: 'r', shape: ex.region }], alt: ex.alt, tooltip: ex.detail }, { compact: true, labels: !!ex.verdict });
    const text = h('div', { class: 'card-text' }, [
      h('h4', { text: ex.title }),
      h('p', { class: 'brief', text: ex.brief }),
      scoreLine(ex.metrics, ex.kind),
      ex.verdict ? h('p', { class: 'verdict', text: ex.verdict }) : null
    ]);
    node.append(h('div', { class: 'card-head' }, [view.svg, text]), makePlayer(trackList(ex), ex.title).node);
    return node;
  }

  /* ---------- estimates chart ---------- */
  function estimatesChart(heads, speakers, opts) {
    const W = 640, H = 290, padL = 44, padR = 10, panelH = 105, gap = 36, top = 18;
    const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', class: 'chart' });
    svg.setAttribute('aria-label', 'Estimated azimuth and distance of each stream over time');
    const T = heads.duration, dt = heads.hop;
    const x = t => padL + (W - padL - padR) * t / T;
    const panels = [
      { key: 'az', label: 'Azimuth (°)', lo: -180, hi: 180, y0: top, ticks: [-180, -90, 0, 90, 180] },
      { key: 'd', label: 'Distance (m)', lo: 0, hi: opts.dMax, y0: top + panelH + gap, ticks: [1, 2, 3, 4].filter(v => v < opts.dMax) }
    ];
    const bandLayer = el('g', {}, svg);
    panels.forEach(p => {
      p.y = v => p.y0 + panelH * (1 - (v - p.lo) / (p.hi - p.lo));
      el('rect', { x: padL, y: p.y0, width: W - padL - padR, height: panelH, fill: 'none', stroke: 'var(--line)' }, svg);
      el('text', { x: padL, y: p.y0 - 5, 'font-size': 10.5, fill: 'var(--muted)' }, svg).textContent = p.label;
      p.ticks.forEach(v => {
        el('line', { x1: padL, x2: W - padR, y1: p.y(v), y2: p.y(v), stroke: 'var(--line)', 'stroke-dasharray': '2 4' }, svg);
        el('text', { x: padL - 4, y: p.y(v) + 3.5, 'font-size': 9.5, fill: 'var(--muted)', 'text-anchor': 'end' }, svg).textContent = v;
      });
      speakers.forEach(sp => {
        const v = p.key === 'az' ? sp.az : sp.d;
        if (v < p.lo || v > p.hi) return;
        el('line', { x1: padL, x2: W - padR, y1: p.y(v), y2: p.y(v), stroke: 'var(--ink)', 'stroke-opacity': 0.35, 'stroke-dasharray': '6 3' }, svg);
        el('text', { x: W - padR - 2, y: p.y(v) - 3, 'font-size': 9.5, fill: 'var(--muted)', 'text-anchor': 'end' }, svg).textContent = sp.label;
      });
    });
    const colors = ['var(--stream-1)', 'var(--stream-2)', 'var(--stream-3)'];
    const w = Math.max(1, x(dt) - x(0));
    heads.streams.forEach((st, k) => {
      const g = el('g', {}, svg);
      st.act.forEach((a, i) => {
        if (a < 0.05) return;
        const t = i * dt;
        [['az', st.az, st.saz], ['d', st.d, st.sd]].forEach(([key, mu, sg]) => {
          const p = panels.find(q => q.key === key);
          const m = mu[i], s = sg[i];
          const yTop = p.y(Math.min(p.hi, m + s)), yBot = p.y(Math.max(p.lo, m - s));
          if (yBot > yTop) el('rect', { x: x(t), y: yTop, width: w, height: yBot - yTop, fill: colors[k], 'fill-opacity': 0.12 * a }, g);
          if (m >= p.lo && m <= p.hi) el('rect', { x: x(t), y: p.y(m) - 1.2, width: w, height: 2.4, fill: colors[k], 'fill-opacity': a }, g);
        });
      });
    });
    el('text', { x: W - padR, y: H - 2, 'font-size': 10, fill: 'var(--muted)', 'text-anchor': 'end' }, svg).textContent = 'time (s)';
    const playhead = el('line', { x1: padL, x2: padL, y1: top, y2: top + 2 * panelH + gap, stroke: 'var(--ink)', 'stroke-width': 1.2, 'stroke-opacity': 0.7 }, svg);
    if (opts.switchAt != null) {
      el('line', { x1: x(opts.switchAt), x2: x(opts.switchAt), y1: top, y2: top + 2 * panelH + gap, stroke: 'var(--warm)', 'stroke-width': 1.5 }, svg);
    }
    return {
      svg,
      setBand(band) {
        bandLayer.textContent = '';
        (band || []).forEach(b => {
          const p = panels.find(q => q.key === b.axis);
          const lo = Math.max(p.lo, b.lo), hi = Math.min(p.hi, b.hi);
          if (hi <= lo) return;
          el('rect', { x: x(b.t0 || 0), y: p.y(hi), width: x(b.t1 == null ? T : b.t1) - x(b.t0 || 0), height: p.y(lo) - p.y(hi), fill: 'var(--accent)', 'fill-opacity': 0.13 }, bandLayer);
        });
      },
      setTime(t) { playhead.setAttribute('x1', x(t)); playhead.setAttribute('x2', x(t)); }
    };
  }
  function bandFor(shape, t0, t1) {
    const out = [];
    const add = s => {
      if (s.kind === 'disk') out.push({ axis: 'd', lo: 0, hi: s.r, t0, t1 });
      if (s.kind === 'annulus') out.push({ axis: 'd', lo: s.r_in, hi: s.r_out, t0, t1 });
      if (s.kind === 'window' || s.kind === 'sector' || s.kind === 'annular_sector') {
        let lo = s.center - s.width / 2, hi = s.center + s.width / 2;
        if (hi > 180) { out.push({ axis: 'az', lo: -180, hi: hi - 360, t0, t1 }); hi = 180; }
        if (lo < -180) { out.push({ axis: 'az', lo: lo + 360, hi: 180, t0, t1 }); lo = -180; }
        out.push({ axis: 'az', lo, hi, t0, t1 });
        if (s.kind === 'sector') out.push({ axis: 'd', lo: 0, hi: s.r, t0, t1 });
        if (s.kind === 'annular_sector') out.push({ axis: 'd', lo: s.r_in, hi: s.r_out, t0, t1 });
      }
      if (s.kind === 'union') s.parts.forEach(add);
    };
    add(shape);
    return out;
  }
  function moreDetails(ex, chart, players) {
    const d = h('details', { class: 'more' });
    d.appendChild(h('summary', { text: 'What the network outputs' }));
    d.appendChild(h('p', { class: 'chart-note', text: 'Streams are output slots, not speakers. At every 10 ms frame, each talking speaker is placed in one slot, so a slot can carry different speakers at different times; the selection follows each slot\u2019s estimated position frame by frame.' }));
    if (chart) {
      const key = h('p', { class: 'chart-key' });
      key.innerHTML = [1, 2, 3].map(i => `<span><i style="background:var(--stream-${i})"></i>stream ${i}</span>`).join('') +
        '<span>band: target region</span><span>dashed: true position</span>';
      d.append(chart.svg, key);
    }
    if (ex.streams && ex.streams.length) {
      const sp = makePlayer(ex.streams.map((s, i) => ({ key: 's' + i, label: `Stream ${i + 1}`, src: s.src, spec: s.spec })), ex.title + ' streams');
      d.appendChild(sp.node);
      players.push(sp.audio);
    }
    return d;
  }

  /* ---------- eight regions ---------- */
  function multiCard(ex) {
    const node = h('article', { class: 'wide', id: ex.id });
    let current = ex.regions.find(r => r.kind !== 'rempty') || ex.regions[0];
    const view = topView({ rmax: ex.rmax, speakers: ex.speakers, regions: ex.regions.map(r => ({ id: r.id, shape: r.shape })), alt: ex.alt, tooltip: ex.detail },
      { selected: current.id, inside: new Set(current.inside) });
    const main = h('div', { class: 'wide-main' });
    const picker = h('div', { class: 'region-picker', role: 'group', 'aria-label': 'Choose a target region' });
    const player = makePlayer(trackList(ex, current), ex.title);
    const scoreHost = h('div');
    const chart = ex.heads ? estimatesChart(ex.heads, ex.speakers, { dMax: Math.max(4.5, Math.ceil(Math.max(...ex.speakers.map(s => s.d)) + 0.5)) }) : null;
    function select(reg) {
      current = reg;
      view.select(reg.id, new Set(reg.inside));
      picker.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.id === reg.id)));
      player.setTracks(trackList(ex, reg));
      scoreHost.textContent = '';
      scoreHost.appendChild(scoreLine(reg.metrics, reg.kind, reg.kind === 'rempty' ? 'Empty region, residual' : 'SI-SDRi'));
      if (chart) chart.setBand(bandFor(reg.shape));
    }
    ex.regions.forEach(reg => {
      const b = h('button', { type: 'button', class: 'region-chip', 'data-id': reg.id, 'aria-pressed': 'false', text: reg.label });
      if (reg.kind === 'rempty') b.classList.add('empty');
      b.addEventListener('click', () => select(reg));
      picker.appendChild(b);
    });
    const players = [player.audio];
    main.append(h('h4', { text: ex.title }), h('p', { class: 'brief', text: ex.passes }), picker, player.node, scoreHost, moreDetails(ex, chart, players));
    if (chart) players.forEach(a => a.addEventListener('timeupdate', () => chart.setTime(a.currentTime)));
    node.append(h('div', { class: 'wide-side' }, [view.svg]), main);
    select(current);
    return node;
  }

  /* ---------- conversation ---------- */
  function windowChart(wins, switchAt, duration) {
    const t0 = Math.floor(Math.min(...wins.map(w => w.t0)) / 5) * 5;
    const W = 640, H = 150, padL = 36, padR = 10, top = 10, ph = 108;
    const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', class: 'chart' });
    svg.setAttribute('aria-label', 'SI-SDRi of FRASE and C-ReZero in windows around the region switch');
    const vals = wins.flatMap(w => [w.frase, w.crezero]).filter(v => v != null && isFinite(v));
    const lo = Math.min(0, Math.floor(Math.min(...vals) / 5) * 5), hi = Math.ceil(Math.max(...vals) / 5) * 5;
    const x = t => padL + (W - padL - padR) * (t - t0) / (duration - t0), y = v => top + ph * (1 - (v - lo) / (hi - lo));
    for (let v = lo; v <= hi; v += 5) {
      el('line', { x1: padL, x2: W - padR, y1: y(v), y2: y(v), stroke: 'var(--line)', 'stroke-dasharray': '2 4' }, svg);
      el('text', { x: padL - 4, y: y(v) + 3.5, 'font-size': 9.5, fill: 'var(--muted)', 'text-anchor': 'end' }, svg).textContent = v;
    }
    el('line', { x1: x(switchAt), x2: x(switchAt), y1: top, y2: top + ph, stroke: 'var(--warm)', 'stroke-width': 1.5 }, svg);
    [['frase', 'var(--accent)', 'none'], ['crezero', 'var(--muted)', '5 3']].forEach(([k, c, dash]) => {
      wins.forEach(w => {
        const v = w[k];
        if (v == null || !isFinite(v)) return;
        el('line', { x1: x(w.t0) + 1, x2: x(w.t1) - 1, y1: y(v), y2: y(v), stroke: c, 'stroke-width': 3, 'stroke-dasharray': dash }, svg);
      });
    });
    [0, 5, 10, 15, 20, 25, 30].filter(t => t >= t0 && t <= duration).forEach(t => {
      el('text', { x: x(t), y: top + ph + 13, 'font-size': 9.5, fill: 'var(--muted)', 'text-anchor': 'middle' }, svg).textContent = t + ' s';
    });
    const playhead = el('line', { x1: padL, x2: padL, y1: top, y2: top + ph, stroke: 'var(--ink)', 'stroke-opacity': 0.7 }, svg);
    return {
      svg,
      setTime(t) { playhead.style.display = t < t0 ? 'none' : ''; playhead.setAttribute('x1', x(t)); playhead.setAttribute('x2', x(t)); }
    };
  }
  function conversationCard(ex) {
    const node = h('article', { class: 'wide', id: ex.id });
    const view = topView({
      rmax: ex.rmax, speakers: ex.speakers, alt: ex.alt, tooltip: ex.detail,
      regions: [{ id: 'before', shape: ex.before.shape }, { id: 'after', shape: ex.after.shape, color: 'var(--warm)', dashed: true }]
    });
    const side = h('div', { class: 'wide-side' }, [view.svg]);
    const legend = h('p', { class: 'chart-key' });
    legend.innerHTML = `<span><i style="background:var(--accent)"></i>before ${ex.switchAt} s</span><span><i style="background:var(--warm)"></i>after</span>`;
    side.appendChild(legend);
    const main = h('div', { class: 'wide-main' });
    const player = makePlayer(trackList(ex), ex.title);
    const players = [player.audio];
    main.append(h('h4', { text: ex.title }), player.node);
    if (ex.windows) {
      const wc = windowChart(ex.windows, ex.switchAt, ex.duration);
      const key = h('p', { class: 'chart-key' });
      key.innerHTML = '<span><i style="background:var(--accent)"></i>FRASE</span><span><i style="background:var(--muted)"></i>C-ReZero</span><span>SI-SDRi (dB) in windows around the switch</span>';
      main.append(wc.svg, key);
      player.audio.addEventListener('timeupdate', () => wc.setTime(player.audio.currentTime));
    }
    if (ex.metrics) main.appendChild(scoreLine(ex.metrics, 'sisdri', 'First 0.5 s after the switch'));
    let chart = null;
    if (ex.heads) {
      chart = estimatesChart(ex.heads, ex.speakers, { dMax: 4.5, switchAt: ex.switchAt });
      chart.setBand(bandFor(ex.before.shape, 0, ex.switchAt).concat(bandFor(ex.after.shape, ex.switchAt, ex.duration)));
    }
    main.appendChild(moreDetails(ex, chart, players));
    if (chart) players.forEach(a => a.addEventListener('timeupdate', () => chart.setTime(a.currentTime)));
    node.append(side, main);
    return node;
  }

  /* ---------- render ---------- */
  if (!DATA) return;
  document.querySelectorAll('[data-group]').forEach(host => {
    const group = host.dataset.group;
    (DATA.examples || []).filter(e => e.group === group).forEach(e => host.appendChild(card(e)));
    if (group === 'multi') (DATA.multi || []).forEach(e => host.appendChild(multiCard(e)));
    if (group === 'conversation' && DATA.conversation) host.appendChild(conversationCard(DATA.conversation));
  });
})();
