{
  const $ = (id) => document.getElementById(id);
  const fmt = (n) =>
    n >= 1e6
      ? (n / 1e6).toFixed(n >= 1e7 ? 1 : 2) + 'M'
      : n >= 1e4
        ? Math.round(n / 1e3) + 'K'
        : Math.round(n).toLocaleString();
  // Merged reach areas: Turf union (turfjs.org) so overlapping circles share one tint and one outline
  let unionFn = null;
  const turfReady = import('https://cdn.jsdelivr.net/npm/@turf/union@7.2.0/+esm')
    .then((m) => {
      unionFn = m.union || (m.default && m.default.union) || m.default;
    })
    .catch(() => {});
  const merged = (polys) => {
    if (unionFn && polys.length > 1) {
      try {
        const u = unionFn({ type: 'FeatureCollection', features: polys });
        if (u) return { type: 'FeatureCollection', features: [u] };
      } catch (e) {}
    }
    return { type: 'FeatureCollection', features: polys };
  };
  // Animated numbers: NumberFlow (number-flow.barvian.me) when it loads, else a steady count with a fixed unit
  let NF = false;
  const nfReady = import('https://cdn.jsdelivr.net/npm/number-flow@0.5.12/+esm')
    .then(() => customElements.whenDefined('number-flow'))
    .then(() => {
      NF = true;
    })
    .catch(() => {});
  const FMT = {
    people: (v) => ({
      notation: 'compact',
      maximumFractionDigits: v >= 1e7 ? 1 : v >= 1e6 ? 2 : 0,
    }),
    pct: () => ({ style: 'percent', maximumFractionDigits: 0 }),
    gain: (v) => ({ notation: 'compact', maximumFractionDigits: v >= 1e7 ? 1 : v >= 1e6 ? 2 : 0 }),
  };
  const steady = (kind, to) => {
    // unit and decimals fixed by the target, so the width does not jump mid-count
    if (kind === 'pct') return (v) => Math.round(v) + '%';
    const u = to >= 1e6 ? 1e6 : to >= 1e4 ? 1e3 : 1,
      d = to >= 1e7 ? 1 : to >= 1e6 ? 2 : 0,
      sfx = u === 1e6 ? 'M' : u === 1e3 ? 'K' : '';
    return (v) =>
      (kind === 'gain' ? '+' : '') +
      (u === 1 ? Math.round(v).toLocaleString() : (v / u).toFixed(d) + sfx);
  };
  const tween = (el, to, kind = 'people') => {
    if (!el) return;
    if (NF) {
      let f = el._flow;
      if (!f) {
        f = document.createElement('number-flow');
        f.respectMotionPreference = false;
        f.transformTiming = {
          duration: 750,
          easing:
            'linear(0, 0.0036, 0.0141 1.1%, 0.0569, 0.1239 4.6%, 0.2365 7.3%, 0.5157 13.1%, 0.6402, 0.7451 19.5%, 0.8305 23%, 0.8938, 0.9392 30.6%, 0.9731 35.6%, 0.9928 41.5%, 1.0011 48.9%, 1.0013 61.6%, 1)',
        };
        f.spinTiming = { duration: 750, easing: 'cubic-bezier(.22,1,.36,1)' };
        f.opacityTiming = { duration: 350, easing: 'ease-out' };
        if (kind === 'gain') f.numberPrefix = '+';
        el.textContent = '';
        el.appendChild(f);
        el._flow = f;
      }
      const val = kind === 'pct' ? to / 100 : to;
      f.format = FMT[kind](to);
      f.update(val);
      el._v = to;
      return;
    }
    const from = el._v ?? to,
      f = steady(kind, to);
    el._v = to;
    cancelAnimationFrame(el._raf);
    if (from === to) {
      el.textContent = f(to);
      return;
    }
    const t0 = performance.now(),
      D = 700;
    const step = (t) => {
      const k = Math.min(1, (t - t0) / D),
        e = 1 - Math.pow(1 - k, 4);
      el.textContent = f(from + (to - from) * e);
      if (k < 1) el._raf = requestAnimationFrame(step);
    };
    el._raf = requestAnimationFrame(step);
  };
  const esc = (s) =>
    String(s ?? '').replace(
      /[&<>"']/g,
      (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
    );
  const ISOS = ['KEN', 'ZMB', 'BEN', 'SEN'];
  const OFFX = { KEN: 0, ZMB: 1e5, BEN: 2e5, SEN: 3e5 };
  const GS = [1, 2, 5, 10, 25, 50];
  // Always opens on all four countries with new shops off. Only G and R are remembered between visits
  const st = { G: 5, R: 40, N: 0, scope: 'ALL', sites: [] };
  try {
    const s = JSON.parse(localStorage.getItem('spz4') || '{}');
    ['G', 'R'].forEach((k) => {
      if (s[k] != null) st[k] = s[k];
    });
  } catch (e) {}
  if (!GS.includes(st.G)) st.G = 5;
  $('reach').value = st.R;
  $('nsite').value = st.N;
  $('gth').innerHTML = GS.map((g) => `<button type="button" data-g="${g}">${g}</button>`).join('');
  const paintRange = (el) =>
    el.style.setProperty('--p', (100 * (el.value - el.min)) / (el.max - el.min) + '%');

  const getJ = async (u) => {
    const r = await fetch('data/' + u);
    if (!r.ok) throw new Error(u + ' ' + r.status);
    return r.json();
  };
  const img = (u) => 'images/' + u;
  const getB = async (u) => {
    const r = await fetch('data/' + u);
    if (!r.ok) throw new Error(u + ' ' + r.status);
    return r.arrayBuffer();
  };

  let C, corners, hex, shops, cx, cy, uArr;
  const wide = () => innerWidth > 860;
  // room for the title and notes on the left, and a note on the right
  const pad = () =>
    !wide()
      ? { top: 225, bottom: 215, left: 20, right: 20 }
      : innerWidth > 1240
        ? { top: 84, bottom: 50, left: innerWidth * 0.23, right: innerWidth * 0.174 }
        : { top: 84, bottom: 60, left: 280, right: 200 };
  const map = new maplibregl.Map({
    container: 'map',
    attributionControl: false,
    maxZoom: 11,
    minZoom: 1.2,
    fadeDuration: 0,
    renderWorldCopies: false,
    pixelRatio: Math.min(window.devicePixelRatio || 1, 2),
    maxTileCacheZoomLevels: 8,
    refreshExpiredTiles: false,
    bounds: [
      [-18.5, -19],
      [42.5, 17.5],
    ],
    fitBoundsOptions: { padding: pad() },
    style: {
      version: 8,
      sources: {},
      layers: [], // no background: the page shows through where there is no land
    },
  });
  map.addControl(
    new maplibregl.AttributionControl({
      compact: true,
      customAttribution:
        'WorldPop, KPLC, World Bank/ZESCO, KTH, Gridfinder (Senegal grid modelled), Solar Panda, Natural Earth, WorldClim',
    }),
    'bottom-right',
  );

  const circle = (lon, lat, km, n = 48) => {
    const c = [],
      kx = 111.32 * Math.cos((lat * Math.PI) / 180),
      ky = 110.57;
    for (let i = 0; i <= n; i++) {
      const a = (2 * Math.PI * i) / n;
      c.push([lon + (km * Math.cos(a)) / kx, lat + (km * Math.sin(a)) / ky]);
    }
    return c;
  };

  const slide = (box, sel, first) => {
    if (!box) return;
    let t = box.querySelector(':scope > .thumb');
    if (!t) {
      t = document.createElement('div');
      t.className = 'thumb';
      box.prepend(t);
      first = true;
    }
    const b = box.querySelector(sel);
    if (!b) {
      t.style.opacity = '0';
      return;
    }
    if (first) {
      t.style.transition = 'none';
    }
    t.style.opacity = '1';
    t.style.width = b.offsetWidth + 'px';
    t.style.height = b.offsetHeight + 'px';
    t.style.transform = `translate(${b.offsetLeft}px, ${b.offsetTop}px)`;
    if (first) {
      t.offsetWidth;
      t.style.transition = '';
    }
  };
  const slideAll = (first) => {
    slide($('chips'), 'button[aria-pressed=true]');
    if (!$('settings').hidden) slide($('gth'), 'button[aria-pressed=true]', first === true);
  };
  addEventListener('resize', slideAll);
  document.fonts && document.fonts.ready.then(() => slideAll());
  const GRID = ['grid', 'gridmod', 'gridd'];
  const hexRamp = (a) => [
    'step',
    ['coalesce', ['feature-state', 'u'], 0],
    'rgba(0,0,0,0)',
    150,
    `rgba(235,163,174,${a})`,
    500,
    `rgba(217,103,123,${a})`,
    1500,
    `rgba(184,48,74,${a})`,
    4000,
    `rgba(138,20,48,${a})`,
    10000,
    `rgba(77,7,22,${a})`,
  ];
  const setScopeUI = () => {
    document
      .querySelectorAll('#chips button')
      .forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.iso === st.scope)));
    document
      .querySelectorAll('#gth button')
      .forEach((b) => b.setAttribute('aria-pressed', String(+b.dataset.g === st.G)));
    slideAll();
    // Dimming lives in the colours, so each layer's opacity stays a plain number that can fade smoothly
    const s = st.scope,
      on = (iso) => ['any', ['==', s, 'ALL'], ['==', iso, s]],
      dim = (rgb) => ['case', on(['get', 'iso']), `rgba(${rgb},1)`, `rgba(${rgb},0.25)`];
    if (map.getLayer('lakes')) {
      map.setPaintProperty('land', 'fill-opacity', s === 'ALL' ? 1 : 0.4);
      map.setPaintProperty('africa', 'line-opacity', s === 'ALL' ? 0.6 : 0.18);
      map.setPaintProperty('lakes', 'fill-opacity', s === 'ALL' ? 1 : 0.45);
      ISOS.forEach((i) =>
        map.setPaintProperty('rel_' + i, 'raster-opacity', s === 'ALL' || s === i ? 1 : 0.25),
      );
    }
    if (map.getLayer('reachfill')) {
      map.setPaintProperty('reachfill', 'fill-color', dim('255,194,14'));
      map.setPaintProperty('reach', 'line-color', dim('122,90,0'));
      map.setPaintProperty('shops', 'circle-color', dim('255,194,14'));
    }
    if (map.getLayer('hex')) {
      map.setPaintProperty('hex', 'fill-color', [
        'case',
        on(['get', 'iso']),
        hexRamp(1),
        hexRamp(0.25),
      ]);
      const cls = [
        'match',
        ['get', 'class'],
        'Distribution 11-20 kV',
        0.85,
        'Distribution 30-33 kV',
        0.95,
        'Modelled MV line',
        0.9,
        'Voltage not tagged',
        0.8,
        1,
      ];
      const alpha = ['case', on(['coalesce', ['get', 'iso'], ['get', 'iso3']]), cls, ['*', 0.25, cls]];
      GRID.forEach(
        (l) => map.getLayer(l) && map.setPaintProperty(l, 'line-color', ['rgba', 30, 63, 115, alpha]),
      );
    }
  };
  // Settings and Layers have no box behind them, so when the open one would sit on top of the
  // chosen country, the country moves over to the free space. Otherwise it stays centred
  let movedByHand = false;
  const fly = () => {
    const b = st.scope === 'ALL' ? [-18.5, -19, 42.5, 17.5] : C[st.scope].bbox,
      box = [
        [b[0], b[1]],
        [b[2], b[3]],
      ],
      p = pad(),
      card = document.querySelector('.card:not([hidden])');
    if (card && wide()) {
      const z = map.cameraForBounds(box, { padding: p }).zoom,
        half = ((b[2] - b[0]) / 360) * 512 * 2 ** z * 0.5,
        room = card.offsetWidth + 60;
      if ((p.left + innerWidth - p.right) / 2 + half > innerWidth - room) p.right = room;
    } else if (card) {
      p.top = card.offsetTop + card.offsetHeight + 16;
      p.bottom = 120;
    }
    movedByHand = false;
    map.fitBounds(box, { padding: p, duration: 900 });
  };
  const byHand = () => (movedByHand = true);
  map.on('dragstart', byHand);
  ['wheel', 'dblclick', 'touchmove'].forEach((ev) =>
    map.getCanvasContainer().addEventListener(ev, byHand, { passive: true }),
  );

  // ---------- hand-drawn arrows from the map to its notes ----------
  const spots = { fUn: [], fCov: [], fNew: [] },
    aim = {};
  // where the notes sit, as a share of the screen from its left and top. They are staggered on purpose,
  // and each country has its own set to suit its shape
  const PLACE = {
    ALL: { fUn: [0.028, 0.44], fCov: [0.215, 0.615], fNew: [0.835, 0.555] },
    KEN: { fUn: [0.065, 0.41], fCov: [0.155, 0.655], fNew: [0.835, 0.52] },
    ZMB: { fUn: [0.085, 0.405], fCov: [0.03, 0.665], fNew: [0.825, 0.62] },
    BEN: { fUn: [0.105, 0.42], fCov: [0.225, 0.66], fNew: [0.7, 0.34] },
    SEN: { fUn: [0.03, 0.42], fCov: [0.095, 0.665], fNew: [0.845, 0.6] },
  };
  const placeNotes = () => {
    for (const [id, [x, y]] of Object.entries(PLACE[st.scope])) {
      const e = $(id).parentNode;
      e.style.left = Math.min(x * innerWidth, innerWidth - 24 - e.offsetWidth) + 'px';
      // never over the key
      const key = document.querySelector('.legend').getBoundingClientRect(),
        low = x * innerWidth < key.right ? key.top - e.offsetHeight - 12 : innerHeight;
      e.style.top = Math.min(y * innerHeight, low) + 'px';
    }
  };
  const tipOf = (id) => {
    const b = $(id),
      r = b.getBoundingClientRect(),
      flow = b.querySelector('number-flow'),
      w = flow ? flow.getBoundingClientRect().width : r.width;
    return id === 'fNew' ? [r.left - 14, r.top + r.height / 2] : [r.left + w + 14, r.top + r.height / 2];
  };
  // each arrow starts from the nearest good example to its note
  const aimArrows = () => {
    if (!shown) return; // still on the opening arrows, or the map is moving
    placeNotes();
    for (const id in spots) {
      const [x, y] = tipOf(id);
      let best = Infinity;
      aim[id] = null;
      for (const ll of spots[id]) {
        const p = map.project(ll),
          d = Math.hypot(p.x - x, p.y - y);
        if (d < best && p.x > 0 && p.y > 0 && p.x < innerWidth && p.y < innerHeight) {
          best = d;
          aim[id] = ll;
        }
      }
    }
    drawArrows();
  };
  // one curve from a to b, bent towards q, thin at the start and thicker towards the tip
  const curve = (a, [bx, by], qx, qy) => {
    const L = [],
      Rt = [];
    for (let i = 0; i <= 30; i++) {
      const t = i / 30,
        x = (1 - t) ** 2 * a.x + 2 * t * (1 - t) * qx + t * t * bx,
        y = (1 - t) ** 2 * a.y + 2 * t * (1 - t) * qy + t * t * by,
        u = 2 * (1 - t) * (qx - a.x) + 2 * t * (bx - qx),
        v = 2 * (1 - t) * (qy - a.y) + 2 * t * (by - qy),
        m = Math.hypot(u, v) || 1,
        h = 0.5 + t;
      L.push(`${(x - (v / m) * h).toFixed(1)},${(y + (u / m) * h).toFixed(1)}`);
      Rt.unshift(`${(x + (v / m) * h).toFixed(1)},${(y - (u / m) * h).toFixed(1)}`);
    }
    const w = Math.atan2(by - qy, bx - qx),
      at = (l, k) => `${(bx - l * Math.cos(w + k)).toFixed(1)},${(by - l * Math.sin(w + k)).toFixed(1)}`;
    return (
      `<path d="M${L.join('L')}L${Rt.join('L')}Z"/>` +
      `<path class="tip" d="M${at(15, 0.62)}Q${at(7.5, 0.46)} ${bx.toFixed(1)},${by.toFixed(1)}Q${at(8, -0.38)} ${at(16, -0.5)}"/>`
    );
  };
  const drawArrows = () => {
    let out = '';
    for (const id in aim) {
      if (!aim[id] || !wide() || getComputedStyle($(id)).visibility === 'hidden') continue;
      const a = map.project(aim[id]),
        [bx, by] = tipOf(id),
        side = id === 'fNew' ? 1 : -1,
        dx = bx - a.x,
        dy = by - a.y,
        len = Math.hypot(dx, dy);
      if (dx * side < 8 || len < 45 || a.y < 0 || a.y > innerHeight) continue; // too close, or off the screen
      const qx = a.x + dx * 0.55,
        qy = (a.y + by) / 2 - len * (id === 'fCov' ? -0.16 : 0.2),
        gap = id === 'fNew' ? 18 / (Math.hypot(qx - a.x, qy - a.y) || 1) : 0;
      // leave the numbered dot of a new shop clear
      a.x += (qx - a.x) * gap;
      a.y += (qy - a.y) * gap;
      out += curve(a, [bx, by], qx, qy);
    }
    $('arrows').innerHTML = out;
  };
  map.on('move', () => drawArrows());
  addEventListener('resize', () => (phase === 'intro' ? drawIntro() : aimArrows()));

  // ---------- guide ----------
  // intro: no data yet, two arrows point at the country buttons and at Settings and Layers.
  // live:  data on, arrows point from the map to the reach and coverage notes. They fade out while the
  //        map moves, the coloured areas soften with them, and both come back when it stops.
  let phase = 'intro',
    shown = false,
    settleT = 0;
  const app = document.querySelector('.app'),
    calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const drawIntro = () => {
    const chips = $('chips').getBoundingClientRect(),
      tools = document.querySelector('.tools').getBoundingClientRect(),
      pick = $('hPick'),
      set = $('hSet'),
      mid = (chips.left + chips.right) / 2,
      put = (e, x, y) => {
        e.style.left = x + 'px';
        e.style.top = y + 'px';
      };
    let a, b;
    if (wide()) {
      put(pick, mid - pick.offsetWidth - 30, chips.bottom + 74);
      put(set, innerWidth - set.offsetWidth - 28, tools.bottom + 92);
      a = { x: mid - 22, y: chips.bottom + 88 };
      b = { x: innerWidth - 28 - set.offsetWidth * 0.62, y: tools.bottom + 82 };
    } else {
      put(pick, mid - pick.offsetWidth - 6, chips.bottom + 52);
      put(set, tools.left - set.offsetWidth - 24, tools.top + 4);
      a = { x: mid, y: chips.bottom + 62 };
      b = { x: tools.left - 20, y: tools.top + 15 };
    }
    const ta = [mid + 14, chips.bottom + 12],
      tb = wide() ? [(tools.left + tools.right) / 2, tools.bottom + 8] : [tools.left + 6, tools.top + 24];
    $('introArrows').innerHTML =
      curve(a, ta, ta[0] + 6, a.y - 4) + (wide() ? curve(b, tb, b.x - 16, (b.y + tb[1]) / 2 - 8) : curve(b, tb, b.x + 14, b.y - 2));
  };
  const fade = (id, prop, value, ms) => {
    if (!map.getLayer(id)) return;
    map.setPaintProperty(id, prop + '-transition', { duration: calm ? 0 : ms, delay: 0 });
    map.setPaintProperty(id, prop, value);
  };
  const showAreas = (on) => {
    const ms = on ? 700 : 250,
      k = on ? 1 : 0.3;
    shown = on;
    app.classList.toggle('moving', !on);
    fade('hex', 'fill-opacity', 0.72 * k, ms);
    fade('reachfill', 'fill-opacity', 0.24 * k, ms);
    fade('reach', 'line-opacity', 0.75 * k, ms);
    fade('sitereach', 'fill-opacity', 0.42 * k, ms);
    fade('sitereachl', 'line-opacity', k, ms);
  };
  // the map has stopped: bring everything back, aimed at what is now in view
  const settle = (ms) => {
    clearTimeout(settleT);
    settleT = setTimeout(() => {
      if (map.isMoving()) return;
      const first = app.classList.contains('intro');
      showAreas(true);
      if (!first) return aimArrows();
      app.classList.remove('intro');
      GRID.forEach((l) =>
        fade(l, 'line-opacity', ['interpolate', ['linear'], ['zoom'], 2.5, 0.32, 4.5, 0.42, 6, 0.52, 8, 0.6], 700),
      );
      fade('shops', 'circle-opacity', 1, 700);
      recompute();
    }, ms);
  };
  // the first country click, map move or press of Settings or Layers ends the intro
  const begin = () => {
    if (phase !== 'intro' || !app.classList.contains('ready')) return;
    phase = 'live';
    app.classList.remove('ready');
    settle(350);
  };
  const startGuide = () => {
    drawIntro();
    app.classList.add('ready');
    map.on('movestart', (e) => {
      if (phase === 'intro') {
        if (!e.originalEvent) return;
        begin();
      }
      clearTimeout(settleT);
      if (shown) showAreas(false);
    });
    map.on('moveend', () => phase === 'live' && settle(160));
  };

  const recompute = () => {
    const G = st.G,
      R = st.R,
      f = hex.features,
      n = f.length,
      k = 'o' + G;
    const un = new Float64Array(n),
      off = {},
      unr = {};
    ISOS.forEach((i) => {
      off[i] = 0;
      unr[i] = 0;
    });
    for (let i = 0; i < n; i++) {
      const p = f[i].properties,
        o = p[k] || 0;
      off[p.iso] += o;
      if (p.dshop > R) {
        un[i] = o;
        unr[p.iso] += o;
      }
    }
    const inScope = (i) => st.scope === 'ALL' || f[i].properties.iso === st.scope;
    const B = R,
      bk = new Map();
    for (let i = 0; i < n; i++)
      if (un[i] > 0 && inScope(i)) {
        const kk = Math.floor(cx[i] / B) + ',' + Math.floor(cy[i] / B);
        (bk.get(kk) || bk.set(kk, []).get(kk)).push(i);
      }
    const near = (i) => {
      const gx = Math.floor(cx[i] / B),
        gy = Math.floor(cy[i] / B),
        out = [];
      for (let a = -1; a <= 1; a++)
        for (let b = -1; b <= 1; b++) {
          const L = bk.get(gx + a + ',' + (gy + b));
          if (L)
            for (const j of L) {
              const dx = cx[j] - cx[i],
                dy = cy[j] - cy[i];
              if (dx * dx + dy * dy <= R * R) out.push(j);
            }
        }
      return out;
    };
    const left = Float64Array.from(un),
      sites = [];
    for (let s = 0; s < st.N; s++) {
      let best = -1,
        gain = 0;
      for (const L of bk.values())
        for (const i of L) {
          if (left[i] <= 0) continue;
          let g = 0;
          for (const j of near(i)) g += left[j];
          if (g > gain) {
            gain = g;
            best = i;
          }
        }
      if (best < 0 || gain < 1) break;
      for (const j of near(best)) left[j] = 0;
      const p = f[best].properties;
      sites.push({ gain, ll: [p.lon, p.lat], area: p.area, region: p.region, iso: p.iso });
    }
    st.sites = sites;
    for (let i = 0; i < n; i++) {
      const v = left[i];
      if (v !== uArr[i]) {
        uArr[i] = v;
        map.setFeatureState({ source: 'hex', id: i }, { u: v });
      }
    }
    try {
      localStorage.setItem('spz4', JSON.stringify({ G: st.G, R: st.R }));
    } catch (e) {}
    const S = st.scope === 'ALL' ? ISOS : [st.scope];
    const offT = S.reduce((a, i) => a + off[i], 0),
      unT = S.reduce((a, i) => a + unr[i], 0),
      gainT = sites.reduce((a, b) => a + b.gain, 0);
    app.classList.toggle('newshops', st.N > 0);
    tween($('fOff'), offT);
    if (phase === 'live') {
      tween($('fUn'), unT);
      tween($('fCov'), offT ? (100 * (offT - unT)) / offT : 0, 'pct');
      if (st.N) tween($('fNew'), gainT, 'gain');
    }
    $('sG').textContent = G + ' km';
    $('sWhere').textContent = st.scope === 'ALL' ? 'the four countries' : C[st.scope].name;
    $('pUn').innerHTML = `of them have <strong>no shop</strong> within ${R}&nbsp;km.`;
    $('pCov').innerHTML = `of them have a <strong>shop within&nbsp;reach</strong>.`;
    $('pNew').innerHTML = `people within reach if <strong>${st.N} new shop${st.N === 1 ? '' : 's'}</strong> opened.`;
    $('story').hidden = $('notes').hidden = false;
    // where each arrow can start: the emptiest areas, the shops, and the suggested sites
    const worst = [];
    for (let i = 0; i < n; i++) if (un[i] > 0 && inScope(i)) worst.push(i);
    worst.sort((a, b) => un[b] - un[a]);
    spots.fUn = worst.slice(0, 60).map((i) => [f[i].properties.lon, f[i].properties.lat]);
    spots.fCov = shops.features
      .filter((s) => s.properties.iso === (st.scope === 'ALL' ? 'BEN' : st.scope)) // Benin, so the arrows don't bunch up
      .map((s) => s.geometry.coordinates);
    spots.fNew = sites.map((s) => s.ll);
    aimArrows();
    const ol = $('sites');
    while (ol.children.length < sites.length) {
      const li = document.createElement('li');
      li.innerHTML = `<i>${ol.children.length + 1}</i><span><em class="sa"></em><small></small></span><b class="num"></b>`;
      ol.appendChild(li);
    }
    while (ol.children.length > sites.length) ol.lastChild.remove();
    sites.forEach((s, i) => {
      const li = ol.children[i];
      li.querySelector('.sa').textContent = s.area;
      li.querySelector('small').textContent =
        s.region === C[s.iso].name ? C[s.iso].name : s.region + ', ' + C[s.iso].name;
      tween(li.querySelector('b'), s.gain, 'gain');
    });
    if (window.__lastR !== R || window.__lastU !== !!unionFn) {
      window.__lastR = R;
      window.__lastU = !!unionFn;
      const byC = {};
      shops.features.forEach((s) => {
        const iso =
          { Kenya: 'KEN', Zambia: 'ZMB', Benin: 'BEN', Senegal: 'SEN' }[s.properties.country] ||
          'OTH';
        (byC[iso] = byC[iso] || []).push({
          type: 'Feature',
          properties: {},
          geometry: { type: 'Polygon', coordinates: [circle(...s.geometry.coordinates, R)] },
        });
      });
      map
        .getSource('reach')
        .setData({
          type: 'FeatureCollection',
          features: Object.entries(byC).flatMap(([iso, polys]) =>
            merged(polys).features.map((f) => ({ ...f, properties: { iso } })),
          ),
        });
    }
    map
      .getSource('sites')
      .setData({
        type: 'FeatureCollection',
        features: sites.map((s, i) => ({
          type: 'Feature',
          properties: { n: i + 1, gain: Math.round(s.gain), area: s.area, country: C[s.iso].name },
          geometry: { type: 'Point', coordinates: s.ll },
        })),
      });
    (window.__mk || []).forEach((m) => m.remove());
    window.__mk = sites.map((s, i) => {
      const el = document.createElement('div');
      el.className = 'site';
      el.textContent = i + 1;
      return new maplibregl.Marker({ element: el }).setLngLat(s.ll).addTo(map);
    });
    map
      .getSource('sitereach')
      .setData(
        merged(
          sites.map((s) => ({
            type: 'Feature',
            properties: {},
            geometry: { type: 'Polygon', coordinates: [circle(...s.ll, R)] },
          })),
        ),
      );
    if (map.getLayer('dots'))
      map.setPaintProperty('dots', 'circle-color', [
        'case',
        ['>', ['get', 'g'], G],
        '#b3263e',
        '#5d6b82',
      ]);
    $('reachO').textContent = R + ' km';
    $('nsiteO').textContent = st.N || 'Off';
    $('gthO').textContent = G + ' km';
    paintRange($('reach'));
    paintRange($('nsite'));
    const tip = (id, t) => ($(id).dataset.tip = t);
    tip('iG', 'How far from the nearest power line someone must live to count as off-grid.');
    tip('iR', 'How far people travel to reach a shop, measured in a straight line.');
    const nd = (st.scope === 'ALL' ? ISOS : [st.scope]).reduce((a, i) => a + C[i].n_dots, 0);
    tip(
      'iDots',
      `Each dot is 200 people. This view loads ${fmt(nd)} dots, so the map may run slower while they are on.`,
    );
    tip('iN', 'Sites picked one by one, each where it reaches the most people still out of reach.');
    setScopeUI();
  };
  const fitTip = (b) => {
    const P = (b.closest('.card') || document.body).getBoundingClientRect(),
      r = b.getBoundingClientRect(),
      w = Math.min(220, innerWidth - 48);
    b.style.setProperty('--dx', Math.min(0, P.right - 12 - (r.left - 10 + w)) + 'px');
  };
  document.addEventListener('pointerover', (e) => {
    if (e.target.classList && e.target.classList.contains('info')) fitTip(e.target);
  });
  document.addEventListener('focusin', (e) => {
    if (e.target.classList && e.target.classList.contains('info')) fitTip(e.target);
  });
  document.addEventListener('click', (e) => {
    if (e.target.classList && e.target.classList.contains('info')) fitTip(e.target);
    document.querySelectorAll('.info[aria-expanded=true]').forEach((b) => {
      if (b !== e.target) b.setAttribute('aria-expanded', 'false');
    });
    if (e.target.classList.contains('info')) {
      e.preventDefault();
      e.target.setAttribute(
        'aria-expanded',
        String(e.target.getAttribute('aria-expanded') !== 'true'),
      );
    }
  });
  // Settings and Layers: one card open at a time. Press the button again, or Escape, to close
  const tools = [...document.querySelectorAll('.tool')];
  const openCard = (btn) => {
    begin();
    tools.forEach((t) => {
      const on = t === btn && t.getAttribute('aria-expanded') !== 'true';
      t.setAttribute('aria-expanded', String(on));
      $(t.getAttribute('aria-controls')).hidden = !on;
    });
    slideAll(true);
    drawArrows();
    // leave the view alone if someone has already moved the map themselves
    if (C && !movedByHand) fly();
  };
  tools.forEach((t) => t.addEventListener('click', () => openCard(t)));
  document.addEventListener('keydown', (e) => {
    const open = tools.find((t) => t.getAttribute('aria-expanded') === 'true');
    if (e.key !== 'Escape' || !open) return;
    openCard(null);
    open.focus();
  });
  const setScope = (s) => {
    st.scope = s;
    begin();
    document
      .querySelectorAll('#chips button')
      .forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.iso === s)));
    slideAll();
    fly();
    requestAnimationFrame(() => {
      recompute();
      if ($('lDots').checked) loadDots();
    });
  };

  const dotsLoaded = new Set(),
    dotsFC = { type: 'FeatureCollection', features: [] };
  const loadDots = async () => {
    const want = st.scope === 'ALL' ? ISOS : [st.scope];
    for (const i of want) {
      if (dotsLoaded.has(i)) continue;
      dotsLoaded.add(i);
      $('status').textContent = `Loading people in ${C[i].name}`;
      try {
        const buf = await getB('dots_' + i + '.bin'),
          dv = new DataView(buf);
        const x0 = dv.getFloat32(0, true),
          y0 = dv.getFloat32(4, true),
          sp = dv.getFloat32(8, true) / 65535,
          n = dv.getUint32(12, true);
        const X = new Uint16Array(buf.slice(16, 16 + 2 * n)),
          Y = new Uint16Array(buf.slice(16 + 2 * n, 16 + 4 * n)),
          Gk = new Uint8Array(buf, 16 + 4 * n, n);
        for (let j = 0; j < n; j++)
          dotsFC.features.push({
            type: 'Feature',
            properties: { g: Gk[j] },
            geometry: { type: 'Point', coordinates: [x0 + X[j] * sp, y0 + Y[j] * sp] },
          });
        map.getSource('dots').setData(dotsFC);
      } catch (e) {
        dotsLoaded.delete(i);
        $('status').textContent = 'Could not load people dots';
        return;
      }
    }
    $('status').textContent = '';
  };

  map.on('load', async () => {
    const files = [
      'countries.json',
      'relief_corners.json',
      'africa.geojson',
      'shops.geojson',
      ...ISOS.flatMap((i) => ['hexc_' + i + '.json', 'gridm_' + i + '.geojson']),
    ];
    const d = {};
    let done = 0;
    try {
      await Promise.all(
        files.map(async (u) => {
          d[u] = await getJ(u);
          $('status').textContent = `Loading map ${Math.round((100 * ++done) / files.length)}%`;
        }),
      );
    } catch (e) {
      $('status').textContent = 'Could not load the map data (' + e.message + ').';
      return;
    }
    C = d['countries.json'];
    corners = d['relief_corners.json'];
    shops = d['shops.geojson'];
    shops.features.forEach(
      (f) =>
        (f.properties.iso =
          { Kenya: 'KEN', Zambia: 'ZMB', Benin: 'BEN', Senegal: 'SEN' }[f.properties.country] ||
          'OTH'),
    );
    $('chips').innerHTML =
      `<button type="button" data-iso="ALL">All four</button>` +
      ISOS.map((i) => `<button type="button" data-iso="${i}">${esc(C[i].name)}</button>`).join('');
    document
      .querySelectorAll('#chips button')
      .forEach((b) => b.addEventListener('click', () => setScope(b.dataset.iso)));
    document.querySelectorAll('#gth button').forEach((b) =>
      b.addEventListener('click', () => {
        st.G = +b.dataset.g;
        document
          .querySelectorAll('#gth button')
          .forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
        slideAll();
        requestAnimationFrame(() => recompute());
      }),
    );
    const K = ['pop', 'o1', 'o2', 'o5', 'o10', 'o25', 'o50', 'dshop'];
    hex = { type: 'FeatureCollection', features: [] };
    ISOS.forEach((iso) => {
      const H = d['hexc_' + iso + '.json'];
      for (const r of H.rows) {
        const [lon, lat, ai] = r,
          kx = 111.32 * Math.cos((lat * Math.PI) / 180),
          ky = 110.57;
        const ring = H.tmpl.map(([dx, dy]) => [lon + dx / kx, lat + dy / ky]);
        ring.push(ring[0]);
        const props = { iso, lon, lat, area: H.areas[ai][0], region: H.areas[ai][1] };
        K.forEach((k, j) => (props[k] = r[3 + j]));
        hex.features.push({
          type: 'Feature',
          id: hex.features.length,
          properties: props,
          geometry: { type: 'Polygon', coordinates: [ring] },
        });
      }
    });
    uArr = new Float64Array(hex.features.length).fill(-1);
    cx = new Float64Array(hex.features.length);
    cy = new Float64Array(hex.features.length);
    hex.features.forEach((h, i) => {
      const p = h.properties;
      cx[i] = p.lon * 111.32 * Math.cos((C[p.iso].lat0 * Math.PI) / 180) + OFFX[p.iso];
      cy[i] = p.lat * 110.57;
    });
    const box = (c) => [c[0], c[1], c[2], c[3]];
    // Africa as a flat cut-out. The four countries sit on top of it in relief
    map.addSource('africa', {
      type: 'geojson',
      data: d['africa.geojson'],
      buffer: 16,
      tolerance: 0.6,
      maxzoom: 8,
    });
    map.addLayer({
      id: 'land',
      type: 'fill',
      source: 'africa',
      paint: { 'fill-color': '#d5d8d9' },
    });
    ISOS.forEach((i) => {
      map.addSource('rel_' + i, {
        type: 'image',
        url: img('relief_' + i + '.webp'),
        coordinates: box(corners[i]),
      });
      map.addLayer({
        id: 'rel_' + i,
        type: 'raster',
        source: 'rel_' + i,
        paint: {
          'raster-opacity': 1,
          'raster-fade-duration': 0,
          'raster-saturation': -0.45,
          'raster-brightness-min': 0.12,
        },
      });
    });
    map.addLayer({
      id: 'africa',
      type: 'line',
      source: 'africa',
      paint: { 'line-color': '#8c8576', 'line-width': 0.6, 'line-opacity': 0.8 },
    });
    map.addSource('lakes', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    map.addLayer({
      id: 'lakes',
      type: 'fill',
      source: 'lakes',
      paint: { 'fill-color': '#9fc3de', 'fill-outline-color': '#5e95c4' },
    });
    map.addSource('hex', { type: 'geojson', data: hex, buffer: 16, tolerance: 0.2, maxzoom: 9 });
    map.addLayer({
      id: 'hex',
      type: 'fill',
      source: 'hex',
      paint: {
        'fill-color': hexRamp(1),
        'fill-opacity': 0,
      },
    });
    map.addSource('admin', {
      type: 'geojson',
      data: { type: 'FeatureCollection', features: [] },
      buffer: 16,
      tolerance: 0.6,
      maxzoom: 9,
    });
    map.addLayer({
      id: 'admin',
      type: 'line',
      source: 'admin',
      minzoom: 5,
      paint: {
        'line-color': '#5e5a50',
        'line-width': 0.6,
        'line-dasharray': [3, 2],
        'line-opacity': 0.6,
      },
    });
    map.addLayer({
      id: 'four',
      type: 'line',
      source: 'africa',
      filter: ['in', ['get', 'iso'], ['literal', ISOS]],
      paint: {
        'line-color': '#3e382f',
        'line-width': ['interpolate', ['linear'], ['zoom'], 3, 0.6, 8, 1.1],
        'line-opacity': 0.35,
      },
    });
    const gridFC = {
      type: 'FeatureCollection',
      features: ISOS.flatMap((i) => d['gridm_' + i + '.geojson'].features),
    };
    map.addSource('grid', {
      type: 'geojson',
      data: gridFC,
      buffer: 16,
      tolerance: 0.8,
      maxzoom: 9,
    });
    const gridDFC = { type: 'FeatureCollection', features: [] };
    map.addSource('gridd', {
      type: 'geojson',
      data: gridDFC,
      buffer: 16,
      tolerance: 1,
      maxzoom: 9,
    });
    const w = [
      'interpolate',
      ['linear'],
      ['zoom'],
      2.5,
      [
        'match',
        ['get', 'class'],
        'Distribution 11-20 kV',
        0.15,
        'Distribution 30-33 kV',
        0.25,
        'Modelled MV line',
        0.25,
        'Voltage not tagged',
        0.15,
        'Sub-transmission 66-132 kV',
        0.5,
        0.7,
      ],
      4,
      [
        'match',
        ['get', 'class'],
        'Distribution 11-20 kV',
        0.4,
        'Distribution 30-33 kV',
        0.65,
        'Modelled MV line',
        0.65,
        'Voltage not tagged',
        0.4,
        'Sub-transmission 66-132 kV',
        1.3,
        1.8,
      ],
      8,
      [
        'match',
        ['get', 'class'],
        'Distribution 11-20 kV',
        1.0,
        'Distribution 30-33 kV',
        1.5,
        'Modelled MV line',
        1.5,
        'Voltage not tagged',
        0.9,
        'Sub-transmission 66-132 kV',
        2.6,
        3.4,
      ],
    ];
    map.addLayer({
      id: 'gridd',
      type: 'line',
      source: 'gridd',
      minzoom: 4.5,
      paint: { 'line-color': '#1e3f73', 'line-width': w, 'line-opacity': 0 },
    });
    map.addLayer({
      id: 'grid',
      type: 'line',
      source: 'grid',
      filter: ['!=', ['get', 'class'], 'Modelled MV line'],
      paint: { 'line-color': '#1e3f73', 'line-width': w, 'line-opacity': 0 },
    });
    map.addLayer({
      id: 'gridmod',
      type: 'line',
      source: 'grid',
      filter: ['==', ['get', 'class'], 'Modelled MV line'],
      paint: { 'line-color': '#1e3f73', 'line-width': w, 'line-dasharray': [2, 1.5], 'line-opacity': 0 },
    });
    map.addSource('dots', { type: 'geojson', data: dotsFC, buffer: 8, maxzoom: 8 });
    map.addLayer({
      id: 'dots',
      type: 'circle',
      source: 'dots',
      layout: { visibility: 'none' },
      paint: {
        'circle-radius': [
          'interpolate',
          ['exponential', 1.6],
          ['zoom'],
          4,
          0.6,
          6,
          1.1,
          8,
          2.2,
          10,
          4.5,
          11,
          6,
        ],
        'circle-color': '#5d6b82',
      },
    });
    map.addSource('reach', {
      type: 'geojson',
      data: { type: 'FeatureCollection', features: [] },
      buffer: 16,
      maxzoom: 9,
    });
    map.addLayer(
      {
        id: 'reachfill',
        type: 'fill',
        source: 'reach',
        paint: { 'fill-color': '#ffc20e', 'fill-opacity': 0, 'fill-antialias': false },
      },
      'hex',
    );
    map.addLayer({
      id: 'reach',
      type: 'line',
      source: 'reach',
      paint: {
        'line-color': '#7a5a00',
        'line-width': 1.1,
        'line-dasharray': [1, 2],
        'line-opacity': 0,
      },
    });
    map.addSource('shops', { type: 'geojson', data: shops });
    map.addLayer({
      id: 'shops',
      type: 'circle',
      source: 'shops',
      paint: {
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 3, 1.8, 6, 2.6, 9, 4],
        'circle-color': '#ffc20e',
        'circle-stroke-width': 0,
        'circle-opacity': 0,
      },
    });
    map.addSource('sitereach', {
      type: 'geojson',
      data: { type: 'FeatureCollection', features: [] },
    });
    map.addLayer({
      id: 'sitereach',
      type: 'fill',
      source: 'sitereach',
      paint: { 'fill-color': '#f2782d', 'fill-opacity': 0, 'fill-antialias': false },
    });
    map.addLayer({
      id: 'sitereachl',
      type: 'line',
      source: 'sitereach',
      paint: { 'line-color': '#e0601a', 'line-width': 1.6, 'line-dasharray': [2, 1.5], 'line-opacity': 0 },
    });
    map.addSource('sites', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    map.addLayer({
      id: 'sites',
      type: 'circle',
      source: 'sites',
      paint: { 'circle-radius': 13, 'circle-color': '#ffffff', 'circle-opacity': 0.01 },
    });
    $('status').textContent = '';
    // data credits start folded behind their "i" button
    const credit = document.querySelector('.maplibregl-ctrl-attrib');
    if (credit) {
      credit.classList.remove('maplibregl-compact-show');
      credit.removeAttribute('open');
    }
    await Promise.race([
      Promise.all([nfReady, turfReady]),
      new Promise((r) => setTimeout(r, 1500)),
    ]);
    recompute();
    fly();
    startGuide();
    // Scale bar: four alternating segments with round-number labels, redrawn as the map moves
    const drawScale = () => {
      const el = $('scalebar');
      if (!el) return;
      const c = map.getCanvas(),
        w = c.clientWidth,
        h = c.clientHeight,
        target = wide() ? 200 : 150;
      const y = h - 60,
        x0 = Math.max(0, w / 2 - target / 2);
      const a = map.unproject([x0, y]),
        b2 = map.unproject([x0 + target, y]);
      const R = 6371.0088,
        toR = (d) => (d * Math.PI) / 180,
        dLat = toR(b2.lat - a.lat),
        dLon = toR(b2.lng - a.lng);
      const km =
        2 *
        R *
        Math.asin(
          Math.sqrt(
            Math.sin(dLat / 2) ** 2 +
              Math.cos(toR(a.lat)) * Math.cos(toR(b2.lat)) * Math.sin(dLon / 2) ** 2,
          ),
        );
      if (!(km > 0)) return;
      const raw = km / 4,
        p10 = Math.pow(10, Math.floor(Math.log10(raw)));
      const step =
        [1, 2, 2.5, 5, 10]
          .map((m) => m * p10)
          .filter((v) => v <= raw)
          .pop() || p10;
      const seg = (target * step) / km,
        W = seg * 4,
        H = 8,
        top = 16;
      const lab = (v) => (v >= 1 ? Math.round(v * 10) / 10 : Math.round(v * 1000) + '').toString();
      const unitKm = step >= 1,
        val = (i) => (unitKm ? lab(step * i) : Math.round(step * 1000 * i));
      let rects = '',
        ticks = '';
      for (let i = 0; i < 4; i++) {
        rects += `<rect x="${(i * seg).toFixed(1)}" y="${i % 2 ? top + H / 2 : top}" width="${seg.toFixed(1)}" height="${H / 2}" fill="#141412"/><rect x="${(i * seg).toFixed(1)}" y="${i % 2 ? top : top + H / 2}" width="${seg.toFixed(1)}" height="${H / 2}" fill="#fff"/>`;
      }
      for (let i = 0; i <= 4; i += wide() ? 1 : 2)
        ticks += `<text x="${(i * seg).toFixed(1)}" y="${top - 5}" text-anchor="middle">${val(i)}</text>`;
      const SW = W + String(val(4)).length * 3.4 + 32;
      el.innerHTML = `<svg width="${(SW + 8).toFixed(0)}" height="${top + H + 2}" viewBox="-8 0 ${(SW + 8).toFixed(0)} ${top + H + 2}">${rects}<rect x="0" y="${top}" width="${W.toFixed(1)}" height="${H}" fill="none" stroke="#141412" stroke-width="1.2"/>${ticks}<text x="${(W + String(val(4)).length * 3.4 + 6).toFixed(1)}" y="${top - 5}" text-anchor="start">${unitKm ? 'km' : 'm'}</text></svg>`;
    };
    const siteSize = () => {
      const z = map.getZoom(),
        px = Math.max(12, Math.min(30, 12 + (z - 3) * 3.2));
      document.documentElement.style.setProperty('--s', px.toFixed(1) + 'px');
    };
    map.on('zoom', siteSize);
    siteSize();
    let scaleRaf = 0;
    map.on('move', () => {
      if (!scaleRaf)
        scaleRaf = requestAnimationFrame(() => {
          scaleRaf = 0;
          drawScale();
        });
    });
    map.on('resize', drawScale);
    drawScale();
    map.once('idle', async () => {
      document.body.dataset.ready = '1';
      // second wave, after first paint: water, boundaries, then dense 11 kV lines
      try {
        map.getSource('lakes').setData(await getJ('lakes.geojson'));
        const ad = await Promise.all(ISOS.map((i) => getJ('admin_' + i + '.geojson')));
        map
          .getSource('admin')
          .setData({ type: 'FeatureCollection', features: ad.flatMap((x) => x.features) });
        for (const i of st.scope === 'ALL'
          ? ISOS
          : [st.scope, ...ISOS.filter((x) => x !== st.scope)]) {
          const g = await getJ('gridd_' + i + '.geojson');
          gridDFC.features.push(...g.features);
        }
        map.getSource('gridd').setData(gridDFC);
      } catch (e) {}
    });
    ['reach', 'nsite'].forEach((id) =>
      $(id).addEventListener('input', () => {
        st.R = +$('reach').value;
        st.N = +$('nsite').value;
        $('reachO').textContent = st.R + ' km';
        $('nsiteO').textContent = st.N || 'Off';
        paintRange($('reach'));
        paintRange($('nsite'));
        clearTimeout(window.__t);
        window.__t = setTimeout(recompute, 80);
      }),
    );
    const vis = (cb, ids) =>
      $(cb).addEventListener('change', (e) =>
        ids.forEach((i) =>
          map.setLayoutProperty(i, 'visibility', e.target.checked ? 'visible' : 'none'),
        ),
      );
    vis('lHex', ['hex']);
    vis('lDots', ['dots']);
    vis('lGrid', ['grid', 'gridmod', 'gridd']);
    vis('lShop', ['shops', 'reach', 'reachfill']);
    vis('lRel', ISOS.map((i) => 'rel_' + i));
    $('lDots').addEventListener('change', (e) => {
      if (e.target.checked) loadDots();
    });
    const pop = new maplibregl.Popup({
      closeButton: false,
      closeOnClick: false,
      maxWidth: '240px',
    });
    let hovRaf = 0,
      hovE = null;
    map.on('movestart', () => pop.remove());
    map.on('mousemove', 'hex', (e) => {
      if (!shown) return;
      hovE = { lngLat: e.lngLat, f: e.features[0] };
      if (hovRaf) return;
      hovRaf = requestAnimationFrame(() => {
        hovRaf = 0;
        if (!shown) return;
        const e = { lngLat: hovE.lngLat, features: [hovE.f] };
        const p = e.features[0].properties;
        map.getCanvas().style.cursor = 'pointer';
        pop
          .setLngLat(e.lngLat)
          .setHTML(
            `<b>${esc(p.area)}</b>, ${esc(C[p.iso].name)}<br>${fmt(+p.pop)} people, ${fmt(+p['o' + st.G] || 0)} off-grid<br>Nearest shop ${(+p.dshop).toFixed(0)} km<br><b style="color:#b3263e">${fmt(uArr[e.features[0].id] || 0)} out of reach</b>`,
          )
          .addTo(map);
      });
    });
    map.on('mouseleave', 'hex', () => {
      map.getCanvas().style.cursor = '';
      pop.remove();
    });
    map.on('mouseenter', 'shops', () => (map.getCanvas().style.cursor = 'pointer'));
    map.on('mouseleave', 'shops', () => (map.getCanvas().style.cursor = ''));
    map.on('click', 'shops', (e) => {
      if (phase === 'intro') return;
      const p = e.features[0].properties;
      new maplibregl.Popup({ maxWidth: '240px' })
        .setLngLat(e.lngLat)
        .setHTML(`<b>Solar Panda ${esc(p.name)}</b><br>${esc(p.country)}<br>${esc(p.address)}`)
        .addTo(map);
    });
    map.on('click', 'sites', (e) => {
      const p = e.features[0].properties;
      new maplibregl.Popup({ maxWidth: '240px' })
        .setLngLat(e.lngLat)
        .setHTML(
          `<b>New shop ${p.n}</b><br>${esc(p.area)}, ${esc(p.country)}<br><b style="color:#c4500a">+${fmt(+p.gain)} people</b>`,
        )
        .addTo(map);
    });
  });
}
