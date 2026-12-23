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
  const st = { G: 5, R: 40, N: 5, scope: 'ALL', sites: [] };
  try {
    const s = JSON.parse(localStorage.getItem('spz4') || '{}');
    ['G', 'R', 'N', 'scope'].forEach((k) => {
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
  const pad = () => (wide() ? { top: 100, bottom: 60, left: 40, right: 420 } : 20);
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
      layers: [{ id: 'bg', type: 'background', paint: { 'background-color': '#cddfeb' } }],
    },
  });
  map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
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
  const slideAll = () => {
    slide($('chips'), 'button[aria-pressed=true]');
    slide($('gth'), 'button[aria-pressed=true]');
    slide($('ctab'), '.crow[aria-pressed=true]');
  };
  addEventListener('resize', slideAll);
  document.fonts && document.fonts.ready.then(() => slideAll());
  const setScopeUI = () => {
    document
      .querySelectorAll('#chips button')
      .forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.iso === st.scope)));
    document
      .querySelectorAll('#ctab .crow')
      .forEach((r) => r.setAttribute('aria-pressed', String(r.dataset.iso === st.scope)));
    document
      .querySelectorAll('#gth button')
      .forEach((b) => b.setAttribute('aria-pressed', String(+b.dataset.g === st.G)));
    slideAll();
    const s = st.scope,
      op = ['case', ['any', ['==', s, 'ALL'], ['==', ['get', 'iso'], s]], 1, 0.25];
    if (map.getLayer('reachfill')) {
      map.setPaintProperty('reachfill', 'fill-opacity', ['*', 0.24, op]);
      map.setPaintProperty('reach', 'line-opacity', ['*', 0.75, op]);
      map.setPaintProperty('shops', 'circle-opacity', op);
    }
    if (map.getLayer('hex')) {
      map.setPaintProperty('hex', 'fill-opacity', ['*', 0.72, op]);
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
      const lopC = [
        'case',
        ['any', ['==', s, 'ALL'], ['==', ['coalesce', ['get', 'iso'], ['get', 'iso3']], s]],
        1,
        0.25,
      ];
      const lop = [
        'interpolate',
        ['linear'],
        ['zoom'],
        2.5,
        ['*', 0.32, cls, lopC],
        4.5,
        ['*', 0.42, cls, lopC],
        6,
        ['*', 0.52, cls, lopC],
        8,
        ['*', 0.6, cls, lopC],
      ];
      ['grid', 'gridmod', 'gridd'].forEach(
        (l) => map.getLayer(l) && map.setPaintProperty(l, 'line-opacity', lop),
      );
    }
  };
  const fly = () => {
    const b = st.scope === 'ALL' ? [-18.5, -19, 42.5, 17.5] : C[st.scope].bbox;
    map.fitBounds(
      [
        [b[0], b[1]],
        [b[2], b[3]],
      ],
      { padding: pad(), duration: 900 },
    );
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
      localStorage.setItem('spz4', JSON.stringify({ G: st.G, R: st.R, N: st.N, scope: st.scope }));
    } catch (e) {}
    const S = st.scope === 'ALL' ? ISOS : [st.scope];
    const offT = S.reduce((a, i) => a + off[i], 0),
      unT = S.reduce((a, i) => a + unr[i], 0),
      gainT = sites.reduce((a, b) => a + b.gain, 0);
    tween($('fOff'), offT);
    tween($('fUn'), unT);
    tween($('fCov'), offT ? (100 * (offT - unT)) / offT : 0, 'pct');
    tween($('fNew'), st.N ? gainT : 0, 'gain');
    $('hTxt').textContent =
      st.scope === 'ALL'
        ? 'people off‑grid and out of reach'
        : 'off‑grid and out of reach in ' + C[st.scope].name;
    tween($('hNum'), unT);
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
    if (!$('ctab').querySelector('.crow')) {
      $('ctab').innerHTML = ISOS.map(
        (i) =>
          `<button type="button" class="crow" data-iso="${i}"><span class="nm">${esc(C[i].name)}</span><span class="bar"><i style="width:0%"></i></span><span class="v">0%</span></button>`,
      ).join('');
      document
        .querySelectorAll('#ctab .crow')
        .forEach((r) =>
          r.addEventListener('click', () =>
            setScope(st.scope === r.dataset.iso ? 'ALL' : r.dataset.iso),
          ),
        );
    }
    document.querySelectorAll('#ctab .crow').forEach((r) => {
      const po = (100 * off[r.dataset.iso]) / C[r.dataset.iso].total_pop;
      r.querySelector('.bar i').style.width = po.toFixed(1) + '%';
      tween(r.querySelector('.v'), po, 'pct');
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
    $('nsiteO').textContent = st.N;
    $('gthO').textContent = G + ' km';
    paintRange($('reach'));
    paintRange($('nsite'));
    const tip = (id, t) => ($(id).dataset.tip = t);
    tip('iOff', `People living more than ${G} km from a power line.`);
    tip('iUn', `Off-grid people with no Solar Panda shop within ${R} km.`);
    tip('iCov', `Share of off-grid people with a shop within ${R} km.`);
    tip('iNew', 'Off-grid people the suggested new shops would bring within reach.');
    tip(
      'iShare',
      `Percent of each country's people more than ${G} km from a power line. Tap a country to focus on it.`,
    );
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
    const P = (b.closest('.panel') || document.body).getBoundingClientRect(),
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
  const setScope = (s) => {
    st.scope = s;
    document
      .querySelectorAll('#chips button')
      .forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.iso === s)));
    document
      .querySelectorAll('#ctab .crow')
      .forEach((r) => r.setAttribute('aria-pressed', String(r.dataset.iso === s)));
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
    map.addSource('afr_relief', {
      type: 'image',
      url: img('relief_AFR.webp'),
      coordinates: box(corners.AFR),
    });
    map.addLayer({
      id: 'afr_relief',
      type: 'raster',
      source: 'afr_relief',
      paint: { 'raster-opacity': 0.9, 'raster-fade-duration': 0 },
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
    map.addSource('africa', {
      type: 'geojson',
      data: d['africa.geojson'],
      buffer: 16,
      tolerance: 0.6,
      maxzoom: 8,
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
        'fill-color': [
          'step',
          ['coalesce', ['feature-state', 'u'], 0],
          'rgba(0,0,0,0)',
          150,
          '#eba3ae',
          500,
          '#d9677b',
          1500,
          '#b8304a',
          4000,
          '#8a1430',
          10000,
          '#4d0716',
        ],
        'fill-opacity': 0.72,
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
      paint: { 'line-color': '#1e3f73', 'line-width': w },
    });
    map.addLayer({
      id: 'grid',
      type: 'line',
      source: 'grid',
      filter: ['!=', ['get', 'class'], 'Modelled MV line'],
      paint: { 'line-color': '#1e3f73', 'line-width': w },
    });
    map.addLayer({
      id: 'gridmod',
      type: 'line',
      source: 'grid',
      filter: ['==', ['get', 'class'], 'Modelled MV line'],
      paint: { 'line-color': '#1e3f73', 'line-width': w, 'line-dasharray': [2, 1.5] },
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
        paint: { 'fill-color': '#ffc20e', 'fill-opacity': 0.24, 'fill-antialias': false },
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
        'line-opacity': 0.75,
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
      paint: { 'fill-color': '#f2782d', 'fill-opacity': 0.42, 'fill-antialias': false },
    });
    map.addLayer({
      id: 'sitereachl',
      type: 'line',
      source: 'sitereach',
      paint: { 'line-color': '#e0601a', 'line-width': 1.6, 'line-dasharray': [2, 1.5] },
    });
    map.addSource('sites', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    map.addLayer({
      id: 'sites',
      type: 'circle',
      source: 'sites',
      paint: { 'circle-radius': 13, 'circle-color': '#ffffff', 'circle-opacity': 0.01 },
    });
    $('status').textContent = '';
    await Promise.race([
      Promise.all([nfReady, turfReady]),
      new Promise((r) => setTimeout(r, 1500)),
    ]);
    recompute();
    fly();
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
      for (let i = 0; i <= 4; i++)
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
        $('nsiteO').textContent = st.N;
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
    vis('lRel', ['afr_relief', ...ISOS.map((i) => 'rel_' + i)]);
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
    map.on('mousemove', 'hex', (e) => {
      hovE = { lngLat: e.lngLat, f: e.features[0] };
      if (hovRaf) return;
      hovRaf = requestAnimationFrame(() => {
        hovRaf = 0;
        const e = { lngLat: hovE.lngLat, features: [hovE.f] };
        const p = e.features[0].properties;
        map.getCanvas().style.cursor = 'pointer';
        pop
          .setLngLat(e.lngLat)
          .setHTML(
            `<b>${esc(p.area)}</b>, ${esc(C[p.iso].name)}<br>${fmt(+p.pop)} people, ${fmt(+p['o' + st.G] || 0)} off-grid<br>Nearest shop ${(+p.dshop).toFixed(0)} km<br><b style="color:#E8455F">${fmt(uArr[e.features[0].id] || 0)} out of reach</b>`,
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
          `<b>New shop ${p.n}</b><br>${esc(p.area)}, ${esc(p.country)}<br><b style="color:#F2782D">+${fmt(+p.gain)} people</b>`,
        )
        .addTo(map);
    });
  });
}
