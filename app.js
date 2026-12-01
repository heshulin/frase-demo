'use strict';
(function () {
  const DATA = window.FRASE_DEMO;
  const NS = 'http://www.w3.org/2000/svg';
  const fmt = v => (v == null || !isFinite(v) ? '–' : (v >= 0 ? '' : '−') + Math.abs(v).toFixed(1));

  /* ---------- theme ---------- */
  const toggle = document.getElementById('theme-toggle');
  if (toggle) toggle.addEventListener('click', () => {
    const root = document.documentElement;
    const dark = root.dataset.theme ? root.dataset.theme === 'dark'
      : window.matchMedia('(prefers-color-scheme: dark)').matches;
    root.dataset.theme = dark ? 'light' : 'dark';
    try { localStorage.setItem('frase-theme', root.dataset.theme); } catch (e) {}
  });

  /* ---------- svg helpers ---------- */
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
      else if (k === 'html') node.innerHTML = attrs[k];
      else node.setAttribute(k, attrs[k]);
    }
    (children || []).forEach(c => c && node.appendChild(c));
    return node;
  }

  /* Page convention: angle in degrees from the front (up), positive toward the left. */
  function makeGeom(rmax, size) {
    const c = size / 2, s = (size / 2 - 14) / rmax;
    const pt = (r, th) => {
      const a = th * Math.PI / 180;
      return [c - r * s * Math.sin(a), c - r * s * Math.cos(a)];
    };
    return { c, s, size, rmax, pt };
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
    const far = g.rmax * 3;
    switch (shape.kind) {
      case 'disk': return [{ d: circlePath(g, shape.r) }];
      case 'annulus': return [{ d: circlePath(g, shape.r_out) + circlePath(g, shape.r_in), rule: 'evenodd' }];
      case 'window':
      case 'sector': {
        const r = shape.kind === 'window' ? far : shape.r;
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
    const size = 300;
    const g = makeGeom(scene.rmax, size);
    const svg = el('svg', { viewBox: `0 0 ${size} ${size}`, class: 'topview', role: 'img' });
    svg.setAttribute('aria-label', scene.alt || 'Top view of the scene');
    const clipId = 'clip' + (++clipSerial);
    const defs = el('defs', {}, svg);
    el('rect', { x: 0, y: 0, width: size, height: size, rx: 10 }, el('clipPath', { id: clipId }, defs));
    el('rect', { x: 0.5, y: 0.5, width: size - 1, height: size - 1, rx: 10, fill: 'var(--soft)', stroke: 'var(--line)' }, svg);
    const body = el('g', { 'clip-path': `url(#${clipId})` }, svg);
    for (let r = 1; r <= g.rmax; r += 1) {
      el('circle', { cx: g.c, cy: g.c, r: r * g.s, fill: 'none', stroke: 'var(--line)', 'stroke-dasharray': '3 4' }, body);
      const [lx, ly] = g.pt(r, -90);
      el('text', { x: lx - 3, y: ly - 4, 'font-size': 10, fill: 'var(--muted)', 'text-anchor': 'end' }, body).textContent = r + ' m';
    }
    const regionLayer = el('g', {}, body);
    const drawRegions = (selectedId) => {
      regionLayer.textContent = '';
      (scene.regions || []).forEach(reg => {
        const on = selectedId == null || reg.id === selectedId;
        const color = reg.color || 'var(--accent)';
        const grp = el('g', { opacity: on ? 1 : 0.9 }, regionLayer);
        const fillGroup = el('g', { opacity: on ? 0.22 : 0 }, grp);
        const paths = shapePaths(g, reg.shape);
        paths.forEach(p => el('path', { d: p.d, fill: color, 'fill-rule': p.rule || 'nonzero' }, fillGroup));
        paths.forEach(p => el('path', {
          d: p.d, fill: 'none', 'fill-rule': p.rule || 'nonzero', stroke: color,
          'stroke-width': on ? 1.6 : 0.8, 'stroke-opacity': on ? 0.95 : 0.35,
          'stroke-dasharray': reg.dashed ? '5 4' : 'none'
        }, grp));
      });
    };
    drawRegions(opts && opts.selected);
    // listener
    const head = el('g', {}, body);
    el('ellipse', { cx: g.c - 9, cy: g.c, rx: 2.5, ry: 4, fill: 'var(--card)', stroke: 'var(--ink)', 'stroke-width': 1.2 }, head);
    el('ellipse', { cx: g.c + 9, cy: g.c, rx: 2.5, ry: 4, fill: 'var(--card)', stroke: 'var(--ink)', 'stroke-width': 1.2 }, head);
    el('path', { d: `M${g.c - 3.5},${g.c - 7}L${g.c},${g.c - 12}L${g.c + 3.5},${g.c - 7}Z`, fill: 'var(--ink)' }, head);
    el('circle', { cx: g.c, cy: g.c, r: 8, fill: 'var(--card)', stroke: 'var(--ink)', 'stroke-width': 1.4 }, head);
    el('text', { x: g.c, y: 14, 'font-size': 10, fill: 'var(--muted)', 'text-anchor': 'middle' }, body).textContent = 'front';
    // speakers
    const spkLayer = el('g', {}, body);
    const drawSpeakers = (insideSet) => {
      spkLayer.textContent = '';
      const placed = [];
      scene.speakers.forEach(sp => {
        const inside = insideSet ? insideSet.has(sp.label) : sp.inside;
        const x = g.c + sp.x * g.s, y = g.c - sp.y * g.s;
        const near = scene.speakers.some(o => o !== sp && Math.hypot((g.c + o.x * g.s) - x, (g.c - o.y * g.s) - y) < 18);
        let right = sp.x >= 0, dy = 0;
        const clash = (r, d) => placed.some(p => Math.abs(p.y - (y + d)) < 12 && Math.abs(p.x - (x + (r ? 9 : -9))) < 16 && p.r === r);
        if (near && clash(right, 0)) right = !right;
        if (near && clash(right, 0)) dy = 12;
        placed.push({ x: x + (right ? 9 : -9), y: y + dy, r: right });
        const fill = sp.role === 'after' ? 'var(--warm)' : (inside ? 'var(--accent)' : 'var(--outside)');
        el('circle', { cx: x, cy: y, r: 6.5, fill, stroke: 'var(--card)', 'stroke-width': 1.5 }, spkLayer);
        el('text', {
          x: x + (right ? 9 : -9), y: y + 4 + dy, 'font-size': 11.5, 'font-weight': 700,
          fill: sp.role === 'after' ? 'var(--warm)' : (inside ? 'var(--accent-strong)' : 'var(--muted)'), 'text-anchor': right ? 'start' : 'end'
        }, spkLayer).textContent = sp.label;
      });
    };
    drawSpeakers(opts && opts.inside);
    return {
      svg,
      select(id, insideSet) { drawRegions(id); drawSpeakers(insideSet); }
    };
  }

  /* ---------- audio player ---------- */
  const allAudio = new Set();
  function makePlayer(tracks, label) {
    let list = tracks, active = tracks.find(t => t.src) ? tracks.find(t => t.src).key : null;
    const wrap = h('div', { class: 'player' });
    const buttons = h('div', { class: 'source-buttons', role: 'group', 'aria-label': `Audio source for ${label}` });
    const audio = h('audio', { controls: '', preload: 'metadata' });
    allAudio.add(audio);
    audio.addEventListener('play', () => allAudio.forEach(a => { if (a !== audio) a.pause(); }));
    const spec = h('div', { class: 'spectrogram' });
    const img = h('img', { alt: '', loading: 'lazy', width: 1000, height: 240 });
    const head = h('div', { class: 'playhead' });
    spec.append(img, head);
    const caption = h('div', { class: 'player-caption' });
    const capLeft = h('span'), capRight = h('a', { class: 'download', download: '' });
    caption.append(capLeft, capRight);
    wrap.append(buttons, audio, spec, caption);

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
      active = key;
      audio.src = t.src;
      audio.setAttribute('aria-label', `${label}: ${t.label}`);
      if (keepTime) {
        audio.addEventListener('loadedmetadata', function once() {
          audio.removeEventListener('loadedmetadata', once);
          audio.currentTime = Math.min(time, audio.duration || time);
          if (playing) audio.play().catch(() => {});
        });
      }
      img.src = t.spec || '';
      img.alt = `Spectrogram of ${t.label}`;
      spec.hidden = !t.spec;
      capLeft.textContent = t.label + (t.note ? ` · ${t.note}` : '');
      capRight.textContent = 'Download';
      capRight.href = t.src;
      buttons.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.key === key)));
      tick();
    }
    function render() {
      buttons.textContent = '';
      list.forEach(t => {
        const b = h('button', { type: 'button', class: 'source-button', 'data-key': t.key, 'aria-pressed': 'false', text: t.label });
        if (!t.src) { b.disabled = true; b.title = 'Not available for this region'; }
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
        const keep = list.find(t => t.key === active && t.src) ? active : list.find(t => t.src).key;
        show(keep, true);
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

  function metricsTable(m, kind, caption) {
    const t = h('table', { class: 'metrics' });
    t.appendChild(h('caption', { text: caption || (kind === 'rempty' ? 'Output energy relative to the mixture (dB, lower is better)' : 'SI-SDR improvement (dB, higher is better)') }));
    const body = h('tbody');
    [['FRASE', m.frase], ['C-ReZero', m.crezero]].forEach(([name, v]) => {
      body.appendChild(h('tr', {}, [h('th', { scope: 'row', text: name }), h('td', { text: fmt(v) })]));
    });
    t.appendChild(body);
    return t;
  }

  function legend(withRegion) {
    const cap = h('p', { class: 'topview-caption' });
    cap.innerHTML = '<span><i class="legend-dot inside"></i>inside</span><span><i class="legend-dot outside"></i>outside</span>' +
      (withRegion ? '<span><i class="legend-swatch"></i>target region</span>' : '') + '<span>head not to scale</span>';
    return cap;
  }

  /* ---------- single example ---------- */
  function singleExample(ex) {
    const card = h('article', { class: 'example', id: ex.id });
    const side = h('div', { class: 'example-side' });
    const view = topView({ rmax: ex.rmax, speakers: ex.speakers, regions: [{ id: 'r', shape: ex.region }], alt: ex.alt });
    side.append(view.svg, legend(true));
    const main = h('div', { class: 'example-main' });
    main.append(
      h('p', { class: 'subset', text: ex.subset }),
      h('h3', { text: ex.title }),
      h('p', { class: 'detail', text: ex.detail })
    );
    if (ex.selection) main.appendChild(h('p', { class: 'selection', text: ex.selection }));
    const player = makePlayer(trackList(ex), ex.title);
    main.append(player.node, metricsTable(ex.metrics, ex.kind));
    card.append(side, main);
    return card;
  }

  /* ---------- estimates chart ---------- */
  function estimatesChart(heads, speakers, opts) {
    const W = 640, H = 290, padL = 44, padR = 10, panelH = 105, gap = 36, top = 18;
    const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img' });
    svg.setAttribute('aria-label', 'Per-stream azimuth and distance estimates over time, with their uncertainty and activity');
    const T = heads.duration, dt = heads.hop;
    const x = t => padL + (W - padL - padR) * t / T;
    const panels = [
      { key: 'az', label: 'Azimuth (°)', lo: opts.azRange[0], hi: opts.azRange[1], y0: top },
      { key: 'd', label: 'Distance (m)', lo: 0, hi: opts.dMax, y0: top + panelH + gap }
    ];
    const bandLayer = el('g', {}, svg);
    panels.forEach(p => {
      p.y = v => p.y0 + panelH * (1 - (v - p.lo) / (p.hi - p.lo));
      el('rect', { x: padL, y: p.y0, width: W - padL - padR, height: panelH, fill: 'none', stroke: 'var(--line)' }, svg);
      el('text', { x: padL, y: p.y0 - 5, 'font-size': 10.5, fill: 'var(--muted)' }, svg).textContent = p.label;
      const ticks = p.key === 'az' ? opts.azTicks : opts.dTicks;
      ticks.forEach(v => {
        el('line', { x1: padL, x2: W - padR, y1: p.y(v), y2: p.y(v), stroke: 'var(--line)', 'stroke-dasharray': '2 4' }, svg);
        el('text', { x: padL - 4, y: p.y(v) + 3.5, 'font-size': 9.5, fill: 'var(--muted)', 'text-anchor': 'end' }, svg).textContent = v;
      });
      // true positions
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
    el('text', { x: W - padR, y: H - 2, 'font-size': 10, fill: 'var(--muted)', 'text-anchor': 'end' }, svg).textContent = `time (s), 0 to ${T.toFixed(0)}`;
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
  function streamKey() {
    const k = h('div', { class: 'stream-key' });
    k.innerHTML = [1, 2, 3].map(i => `<span><i style="background:var(--stream-${i})"></i>stream ${i}</span>`).join('') +
      '<span>shading: ±σ, opacity: activity</span><span>dashed: true position</span>';
    return k;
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
  function chartRanges(ex) {
    const azs = ex.speakers.map(s => s.az);
    return {
      azRange: [-180, 180], azTicks: [-180, -90, 0, 90, 180],
      dMax: Math.max(4.5, Math.ceil(Math.max(...ex.speakers.map(s => s.d)) + 0.5)),
      dTicks: [1, 2, 3, 4], azs
    };
  }

  /* ---------- multi-region example ---------- */
  function multiExample(ex) {
    const card = h('article', { class: 'example multi', id: ex.id });
    const side = h('div', { class: 'example-side' });
    const regions = ex.regions.map(r => ({ id: r.id, shape: r.shape }));
    let current = ex.regions.find(r => r.kind !== 'rempty') || ex.regions[0];
    const view = topView({ rmax: ex.rmax, speakers: ex.speakers, regions, alt: ex.alt },
      { selected: current.id, inside: new Set(current.inside) });
    side.append(view.svg, legend(true));
    const main = h('div', { class: 'example-main' });
    main.append(h('p', { class: 'subset', text: ex.subset }), h('h3', { text: ex.title }), h('p', { class: 'detail', text: ex.detail }));
    if (ex.selection) main.appendChild(h('p', { class: 'selection', text: ex.selection }));
    const picker = h('div', { class: 'region-picker', role: 'group', 'aria-label': 'Choose a target region' });
    const player = makePlayer(trackList(ex, current), ex.title);
    const metricHost = h('div');
    const chart = ex.heads ? estimatesChart(ex.heads, ex.speakers, chartRanges(ex)) : null;
    function select(reg) {
      current = reg;
      view.select(reg.id, new Set(reg.inside));
      picker.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.id === reg.id)));
      player.setTracks(trackList(ex, reg));
      metricHost.textContent = '';
      metricHost.appendChild(metricsTable(reg.metrics, reg.kind, reg.kind === 'rempty'
        ? `Target: ${reg.description}. Nobody is inside, so the output should be silent. Output energy relative to the mixture (dB, lower is better)`
        : `Target: ${reg.description}, holding ${reg.inside.join(' and ')}. SI-SDR improvement (dB, higher is better)`));
      if (chart) chart.setBand(bandFor(reg.shape));
    }
    ex.regions.forEach(reg => {
      const b = h('button', { type: 'button', class: 'region-chip', 'data-id': reg.id, 'aria-pressed': 'false' });
      b.textContent = reg.label;
      if (reg.kind === 'rempty') b.appendChild(h('span', { class: 'chip-note', text: '(empty)' }));
      b.addEventListener('click', () => select(reg));
      picker.appendChild(b);
    });
    main.append(picker, player.node, metricHost);
    if (chart) {
      const est = h('div', { class: 'estimates' });
      est.append(h('h4', { text: 'What the network estimates' }),
        h('p', { text: 'Each stream’s estimated azimuth and distance over time. The shaded band is the selected region; a stream is kept at a frame in proportion to how much of its estimate falls inside the band and how likely it is to be active.' }),
        chart.svg, streamKey());
      main.appendChild(est);
      player.audio.addEventListener('timeupdate', () => chart.setTime(player.audio.currentTime));
    }
    if (ex.streams) {
      const sp = makePlayer(ex.streams.map((s, i) => ({ key: 's' + i, label: `Stream ${i + 1}`, src: s.src, spec: s.spec })), ex.title + ' streams');
      const box = h('div', { class: 'estimates' });
      box.append(h('h4', { text: 'The three output streams' }),
        h('p', { text: 'A stream is not tied to one speaker: whoever is talking at a frame is placed in one of the streams, and the selection decides frame by frame which streams belong to the region.' }),
        sp.node);
      main.appendChild(box);
      if (chart) sp.audio.addEventListener('timeupdate', () => chart.setTime(sp.audio.currentTime));
    }
    card.append(side, main);
    select(current);
    return card;
  }

  /* ---------- conversation ---------- */
  function windowChart(wins, switchAt, duration) {
    const t0 = Math.floor(Math.min(...wins.map(w => w.t0)) / 5) * 5;
    const W = 640, H = 170, padL = 44, padR = 10, top = 14, ph = 118;
    const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img' });
    svg.setAttribute('aria-label', 'SI-SDR improvement of FRASE and C-ReZero in windows around the region switch');
    const vals = wins.flatMap(w => [w.frase, w.crezero]).filter(v => v != null && isFinite(v));
    const lo = Math.min(0, Math.floor(Math.min(...vals) / 5) * 5), hi = Math.ceil(Math.max(...vals) / 5) * 5;
    const x = t => padL + (W - padL - padR) * (t - t0) / (duration - t0), y = v => top + ph * (1 - (v - lo) / (hi - lo));
    el('rect', { x: padL, y: top, width: W - padL - padR, height: ph, fill: 'none', stroke: 'var(--line)' }, svg);
    for (let v = lo; v <= hi; v += 5) {
      el('line', { x1: padL, x2: W - padR, y1: y(v), y2: y(v), stroke: 'var(--line)', 'stroke-dasharray': '2 4' }, svg);
      el('text', { x: padL - 4, y: y(v) + 3.5, 'font-size': 9.5, fill: 'var(--muted)', 'text-anchor': 'end' }, svg).textContent = v;
    }
    el('text', { x: padL, y: top - 4, 'font-size': 10.5, fill: 'var(--muted)' }, svg).textContent = `SI-SDRi (dB) in windows from ${t0} s`;
    el('line', { x1: x(switchAt), x2: x(switchAt), y1: top, y2: top + ph, stroke: 'var(--warm)', 'stroke-width': 1.5 }, svg);
    el('text', { x: x(switchAt) - 4, y: top + 12, 'font-size': 10, fill: 'var(--warm)', 'text-anchor': 'end' }, svg).textContent = 'switch';
    [['frase', 'var(--accent)', 'FRASE', 'none'], ['crezero', 'var(--muted)', 'C-ReZero', '5 3']].forEach(([k, c, name, dash], j) => {
      wins.forEach(w => {
        const v = w[k];
        if (v == null || !isFinite(v)) return;
        el('line', { x1: x(w.t0) + 1, x2: x(w.t1) - 1, y1: y(v), y2: y(v), stroke: c, 'stroke-width': 3, 'stroke-dasharray': dash, 'stroke-linecap': 'butt' }, svg);
      });
      el('line', { x1: padL + 8 + j * 92, x2: padL + 26 + j * 92, y1: H - 12, y2: H - 12, stroke: c, 'stroke-width': 3, 'stroke-dasharray': dash }, svg);
      el('text', { x: padL + 30 + j * 92, y: H - 8, 'font-size': 10.5, fill: c, 'font-weight': 700 }, svg).textContent = name;
    });
    el('text', { x: W - padR, y: H - 8, 'font-size': 10, fill: 'var(--muted)', 'text-anchor': 'end' }, svg).textContent = 'time (s)';
    [0, 5, 10, 15, 20, 25, 30].filter(t => t >= t0 && t <= duration).forEach(t => {
      el('text', { x: x(t), y: top + ph + 12, 'font-size': 9.5, fill: 'var(--muted)', 'text-anchor': 'middle' }, svg).textContent = t;
    });
    const playhead = el('line', { x1: padL, x2: padL, y1: top, y2: top + ph, stroke: 'var(--ink)', 'stroke-opacity': 0.7 }, svg);
    return {
      svg,
      setTime(t) {
        playhead.style.display = t < t0 ? 'none' : '';
        playhead.setAttribute('x1', x(t)); playhead.setAttribute('x2', x(t));
      }
    };
  }
  function conversationExample(ex) {
    const card = h('article', { class: 'example multi', id: ex.id });
    const side = h('div', { class: 'example-side' });
    const regions = [
      { id: 'before', shape: ex.before.shape },
      { id: 'after', shape: ex.after.shape, color: 'var(--warm)', dashed: true }
    ];
    const view = topView({ rmax: ex.rmax, speakers: ex.speakers, regions, alt: ex.alt });
    side.append(view.svg);
    const cap = h('p', { class: 'topview-caption' });
    cap.innerHTML = `<span><i class="legend-swatch"></i>target before ${ex.switchAt} s</span><span><i class="legend-swatch" style="background:rgba(180,83,42,.18);border-color:var(--warm)"></i>after ${ex.switchAt} s</span><span>head not to scale</span>`;
    side.appendChild(cap);
    const main = h('div', { class: 'example-main' });
    main.append(h('p', { class: 'subset', text: ex.subset }), h('h3', { text: ex.title }), h('p', { class: 'detail', text: ex.detail }));
    if (ex.selection) main.appendChild(h('p', { class: 'selection', text: ex.selection }));
    const player = makePlayer(trackList(ex), ex.title);
    main.appendChild(player.node);
    if (ex.windows) {
      const wc = windowChart(ex.windows, ex.switchAt, ex.duration);
      const box = h('div', { class: 'timeline' });
      box.append(wc.svg);
      main.appendChild(box);
      player.audio.addEventListener('timeupdate', () => wc.setTime(player.audio.currentTime));
    }
    if (ex.metrics) main.appendChild(metricsTable(ex.metrics, 'sisdri', ex.metricsCaption));
    if (ex.streams && ex.streams.length) {
      const sp = makePlayer(ex.streams.map((s, i) => ({ key: 's' + i, label: `Stream ${i + 1}`, src: s.src, spec: s.spec })), ex.title + ' streams');
      const box = h('div', { class: 'estimates' });
      box.append(h('h4', { text: 'The three output streams' }), sp.node);
      main.appendChild(box);
    }
    if (ex.heads) {
      const chart = estimatesChart(ex.heads, ex.speakers, Object.assign(chartRanges(ex), { switchAt: ex.switchAt }));
      chart.setBand(bandFor(ex.before.shape, 0, ex.switchAt).concat(bandFor(ex.after.shape, ex.switchAt, ex.duration)));
      const est = h('div', { class: 'estimates' });
      est.append(h('h4', { text: 'What the network estimates' }),
        h('p', { text: 'The network never sees the region, so nothing changes inside it at the switch; only the band used by the selection moves.' }),
        chart.svg, streamKey());
      main.appendChild(est);
      player.audio.addEventListener('timeupdate', () => chart.setTime(player.audio.currentTime));
    }
    card.append(side, main);
    return card;
  }

  /* ---------- render ---------- */
  if (!DATA) return;
  document.querySelectorAll('.example-list').forEach(host => {
    const group = host.dataset.group;
    (DATA.examples || []).filter(e => e.group === group).forEach(e => host.appendChild(singleExample(e)));
    if (group === 'multi') (DATA.multi || []).forEach(e => host.appendChild(multiExample(e)));
    if (group === 'conversation' && DATA.conversation) host.appendChild(conversationExample(DATA.conversation));
  });
  const note = document.getElementById('selection-note');
  if (note && DATA.selectionNote) note.textContent = DATA.selectionNote;
})();
