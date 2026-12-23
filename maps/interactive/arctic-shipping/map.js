{
  const $ = (s) => document.querySelector(s),
    still = matchMedia('(prefers-reduced-motion:reduce)').matches;
  const cv = $('#gl'),
    ink = $('#ink'),
    T = ink.getContext('2d'),
    stc = $('#still'),
    gl = cv.getContext('webgl2', {
      antialias: false,
      alpha: false,
      powerPreference: 'high-performance',
    });
  // ---------- numbers ----------
  let NF = false;
  import('https://cdn.jsdelivr.net/npm/number-flow@0.5.12/+esm')
    .then(() => customElements.whenDefined('number-flow'))
    .then(() => {
      NF = true;
    })
    .catch(() => {});
  const setNum = (el, v, o = {}) => {
    const { dec = 0, suf = '', pre = '', plain = 0, q = 0 } = o;
    if (v == null) {
      el.textContent = 'No figure';
      el._v = null;
      return;
    }
    const f0 = { minimumFractionDigits: dec, maximumFractionDigits: dec, useGrouping: !plain };
    if (NF) {
      let f = el.querySelector('number-flow');
      if (!f) {
        el.textContent = '';
        f = document.createElement('number-flow');
        f.respectMotionPreference = false;
        el.append(f);
      }
      f.animated = !q;
      f.format = f0;
      f.numberSuffix = suf;
      f.numberPrefix = pre;
      f.update(v);
      return;
    }
    el.textContent = pre + v.toLocaleString('en', f0) + suf;
  };
  // ---------- fixed view, taken from the framing that was chosen ----------
  const RE = 6371,
    A = 6378.137,
    E2 = 0.00669437999014,
    E = Math.sqrt(E2),
    rad = Math.PI / 180;
  const tt = (p) =>
      Math.tan(Math.PI / 4 - p / 2) / ((1 - E * Math.sin(p)) / (1 + E * Math.sin(p))) ** (E / 2),
    P7 = 70 * rad,
    KN = (A * Math.cos(P7)) / Math.sqrt(1 - E2 * Math.sin(P7) ** 2) / tt(P7);
  const ll = (lo, la) => {
    const c = Math.cos(la * rad);
    return [c * Math.cos(lo * rad), c * Math.sin(lo * rad), Math.sin(la * rad)];
  };
  const unXY = (x, y) => {
    const t = Math.hypot(x, y) / KN;
    let p = Math.PI / 2 - 2 * Math.atan(t);
    for (let i = 0; i < 5; i++)
      p =
        Math.PI / 2 - 2 * Math.atan(t * ((1 - E * Math.sin(p)) / (1 + E * Math.sin(p))) ** (E / 2));
    return ll(Math.atan2(x, y) / rad - 45, p / rad);
  };
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
    cross = (a, b) => [
      a[1] * b[2] - a[2] * b[1],
      a[2] * b[0] - a[0] * b[2],
      a[0] * b[1] - a[1] * b[0],
    ],
    norm = (a) => {
      const l = Math.hypot(...a);
      return a.map((x) => x / l);
    };
  const F_ = norm([0.21866, 0.09906, 0.97076]),
    u0 = [-0.83851, 0.5279, 0.135],
    U_ = norm(u0.map((q, i) => q - F_[i] * dot(u0, F_))),
    R_ = cross(U_, F_);
  let W,
    H,
    dpr,
    cx,
    cy,
    R,
    D,
    k = 1;
  const wide = () => W > 860;
  const scr = (v) => [cx + R * dot(v, R_), cy - R * dot(v, U_)];
  const size = () => {
    W = innerWidth;
    H = innerHeight;
    dpr = Math.min(devicePixelRatio || 1, 2);
    if (wide()) {
      cy = H * 0.52;
      R = 1.2415 * Math.min(W * 0.47, H * 0.68);
      cx =
        W > 1500
          ? W * 0.6
          : Math.max(W * 0.6, $('.panel').getBoundingClientRect().right + 12 + 0.88 * R);
    } else {
      cx = W * 0.5;
      cy = H * 0.4;
      R = Math.min(W * 0.8, H * 0.38);
    }
    fit();
    place();
    if (D) {
      bake();
      lines(stc.getContext('2d'), (l) => !l.m);
    }
    thumbs();
    dirty = true;
  };
  const fit = () => {
    for (const c of [cv, ink, stc]) {
      c.width = Math.round(W * dpr);
      c.height = Math.round(H * dpr);
      c._d = dpr;
    }
  };
  // ---------- where each corridor lies ----------
  const sm = (a, b, x) => {
    const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  const zoneOf = (v) => {
    const lo = Math.atan2(v[1], v[0]) / rad,
      la = Math.asin(v[2]) / rad,
      e = lo < -169.5 ? lo + 360 : lo;
    if (e > -83 && e < -50 && la > 64)
      return 3 + Math.round(5 * sm(50, 55, -e) * sm(64, 66.5, la)) / 10;
    return e > 55 && la > 65.7
      ? 1 + Math.round(5 * sm(55, 63, e) * sm(65.7, 66.6, la)) / 10
      : e > -169.5 && e < -79 && la > 65.7
        ? 2 + Math.round(5 * sm(65.7, 66.6, la)) / 10
        : 0;
  };
  // The map never moves, so everything still (sea floor, coast, glow, which layer sits where) is worked out once and kept.
  const BAKE = `#version 300 es
precision highp float; precision highp sampler2D;
uniform mat3 M; uniform vec2 C; uniform float R; uniform sampler2D sea,land,past,glow;
layout(location=0) out vec4 a0; layout(location=1) out vec4 a1; layout(location=2) out vec4 a2; layout(location=3) out vec4 a3; layout(location=4) out vec4 a4;
const float E=.0818191908, KN=${KN.toFixed(4)};
void main(){
  a0=a1=a2=a3=a4=vec4(0); vec2 p=vec2(gl_FragCoord.x-C.x,gl_FragCoord.y-C.y)/R; float r2=dot(p,p); float w=sqrt(max(1.-r2,0.)); vec3 e=M*vec3(p,w);
  float h=length(e.xy), t=h/(1.+e.z)*pow((1.+E*e.z)/(1.-E*e.z),E*.5); vec2 d=h>1e-7?e.xy/h:vec2(0,1);
  vec2 q=KN*t*.70710678*vec2(d.y+d.x,d.x-d.y),dx=dFdx(q),dy=dFdy(q); float f=smoothstep(.645,.90,e.z), km=6371./R; if(r2>=1.||f<=0.) return;
  vec2 g=q/12000.+.5; vec2 b=vec2(7600.,8700.),u=(q+vec2(3850.,4650.))/b; float in_=float(all(greaterThan(u,vec2(.002)))&&all(lessThan(u,vec2(.998)))); u=clamp(u,0.,1.);
  vec2 i=textureGrad(past,u,dx/b,dy/b).rg*in_;
  float lo=degrees(atan(e.y,e.x)), la=degrees(asin(e.z)), el=lo<-169.5?lo+360.:lo, up=smoothstep(65.,67.,la);
  float z1=smoothstep(54.,60.,el)*up, z2=(1.-smoothstep(-82.,-76.,el))*smoothstep(-171.,-168.,el)*up, z3=smoothstep(-84.,-81.,el)*(1.-smoothstep(-56.,-50.,el))*smoothstep(64.,66.5,la);
  float s=(textureGrad(land,g,dx/12000.,dy/12000.).r*255.-128.)/9.5573, aa=min(max(km*1.2,.25)*(.5+.5/max(w,.25)),15.), L=smoothstep(-aa*.6,aa*.6,s), cs=smoothstep(-min(11.,10.*km),0.,s)*(1.-L);
  a0=vec4(textureGrad(sea,g,dx/12000.,dy/12000.).rgb,L); a1=vec4(i,cs,f); a2=vec4(z1*(1.-z2)*(1.-z3),z2*(1.-z3),z3,in_); a3=textureGrad(glow,g,dx/12000.,dy/12000.);
  vec2 v=floor(u*65535.+.5); a4=vec4(floor(v/256.),mod(v,256.)).xzyw/255.;
}`;
  const FS = `#version 300 es
precision highp float; precision highp sampler2D;
uniform vec2 C; uniform float R,yf,k0,l0; uniform vec4 S; uniform sampler2D b0,b1,b2,b3,b4,ice; out vec4 o;
vec3 ramp(float t){ vec3 a=vec3(18,140,196),b=vec3(70,178,220),c=vec3(140,212,236),d=vec3(205,236,246); return (t<.3?mix(a,b,t/.3):t<.65?mix(b,c,(t-.3)/.35):mix(c,d,min((t-.65)/.35,1.)))/255.; }
float fld(vec2 u,int y){ vec2 g=vec2(304,348); return texture(ice,(vec2(y%7,y/7)*g+clamp(u*g,vec2(.5),g-.5))/vec2(textureSize(ice,0))).r; }
void main(){
  vec2 p=vec2(gl_FragCoord.x-C.x,gl_FragCoord.y-C.y)/R; float r2=dot(p,p), r=sqrt(r2), px=1./R, edge=smoothstep(1.+px,1.-px,r); if(edge<=0.){ o=vec4(0,0,0,1); return; }
  ivec2 at=ivec2(gl_FragCoord.xy); float w=sqrt(max(1.-r2,0.)), lk=0.; vec3 c=vec3(0); vec4 m=texelFetch(b1,at,0);
  if(m.a>0.){ vec4 A=texelFetch(b0,at,0); c=A.rgb;
    if(A.a<1.){ vec4 z=texelFetch(b2,at,0),l=texelFetch(b3,at,0); float km=6371./R;
      if(z.a>.5){ vec4 q=texelFetch(b4,at,0)*255.; vec2 u=vec2(q.x*256.+q.y,q.z*256.+q.w)/65535.; c=mix(c,ramp(min(m.r*255./6.,k0)/38.),m.g*l0);
        int y0=int(floor(yf)),y1=min(y0+1,47); float s=(mix(fld(u,y0),fld(u,y1),fract(yf))*255.-128.)*2.5; lk=smoothstep(-km*.9-3.,km*.9+3.,s); c=mix(c,vec3(1),lk); }
      c=mix(c,l.rgb,l.a*(S.z*(1.-z.r-z.g-z.b)+S.x*z.r+S.y*z.g+S.w*z.b)); c*=1.-m.b*.28; }
    c=mix(c,vec3(.665,.688,.712),A.a)*m.a; lk*=1.-A.a; }
  float lit=.74+.26*smoothstep(0.,.75,w); c*=mix(lit,1.,lk*.8); c+=vec3(.045,.06,.08)*pow(1.-w,3.); o=vec4(c*edge,1);
}`;
  let U = {};
  let PB,
    PF,
    fbo,
    shelf = [];
  const prog = (src) => {
    const P = gl.createProgram();
    for (const [t, s] of [
      [
        gl.VERTEX_SHADER,
        '#version 300 es\nlayout(location=0) in vec2 p; void main(){ gl_Position=vec4(p,0,1); }',
      ],
      [gl.FRAGMENT_SHADER, src],
    ]) {
      const h = gl.createShader(t);
      gl.shaderSource(h, s);
      gl.compileShader(h);
      if (!gl.getShaderParameter(h, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(h));
      gl.attachShader(P, h);
    }
    gl.linkProgram(P);
    if (!gl.getProgramParameter(P, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(P));
    return P;
  };
  const boot = () => {
    PB = prog(BAKE);
    PF = prog(FS);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.useProgram(PB);
    ['sea', 'land', 'past', 'glow'].forEach((n, i) =>
      gl.uniform1i(gl.getUniformLocation(PB, n), i),
    );
    gl.useProgram(PF);
    gl.uniform1i(gl.getUniformLocation(PF, 'ice'), 4);
    for (let i = 0; i < 5; i++) gl.uniform1i(gl.getUniformLocation(PF, 'b' + i), 5 + i);
    for (const n of ['C', 'R', 'S', 'yf', 'k0', 'l0']) U[n] = gl.getUniformLocation(PF, n);
    fbo = gl.createFramebuffer();
  };
  const bake = () => {
    const g = cv._d,
      w = cv.width,
      h = cv.height;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    shelf.forEach((t) => gl.deleteTexture(t));
    shelf = [0, 1, 2, 3, 4].map((i) => {
      const t = gl.createTexture();
      gl.activeTexture(gl.TEXTURE5 + i);
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, w, h);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t, 0);
      return t;
    });
    for (let i = 0; i < 5; i++) {
      gl.activeTexture(gl.TEXTURE5 + i);
      gl.bindTexture(gl.TEXTURE_2D, null);
    }
    gl.drawBuffers(shelf.map((_, i) => gl.COLOR_ATTACHMENT0 + i));
    gl.useProgram(PB);
    const L = (n) => gl.getUniformLocation(PB, n);
    gl.viewport(0, 0, w, h);
    gl.uniformMatrix3fv(L('M'), false, [...R_, ...U_, ...F_]);
    gl.uniform2f(L('C'), cx * g, (H - cy) * g);
    gl.uniform1f(L('R'), R * g);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    shelf.forEach((t, i) => {
      gl.activeTexture(gl.TEXTURE5 + i);
      gl.bindTexture(gl.TEXTURE_2D, t);
    });
    gl.useProgram(PF);
  };
  const upload = (i, b, kind) => {
    gl.activeTexture(gl.TEXTURE0 + i);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    const [a, f] =
      kind === 'rgba' ? [gl.RGBA8, gl.RGBA] : kind === 'rgb' ? [gl.RGB8, gl.RGB] : [gl.R8, gl.RED];
    gl.texImage2D(gl.TEXTURE_2D, 0, a, f, gl.UNSIGNED_BYTE, b);
    for (const w of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T])
      gl.texParameteri(gl.TEXTURE_2D, w, gl.CLAMP_TO_EDGE);
    if (kind === 'ice') {
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    } else {
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    }
  };
  // ---------- lines ----------
  const LV = 6,
    lvl = (z) => Math.max(0, Math.min(LV, Math.round(((z - 0.645) / 0.255) * LV)));
  const pieces = (pts, meta) => {
    const o = [];
    let c = [],
      q = -1,
      z = -1;
    for (const v of pts) {
      const a = lvl(v[2]),
        b = meta.w ? zoneOf(v) : 0;
      if ((a !== q || b !== z) && c.length) {
        c.push(v);
        if (q > 0) o.push({ p: c, k: q, z: Math.floor(z), m: (z % 1) * 2, ...meta });
        c = [];
      }
      c.push(v);
      q = a;
      z = b;
    }
    if (c.length > 1 && q > 0) o.push({ p: c, k: q, z: Math.floor(z), m: (z % 1) * 2, ...meta });
    return o;
  };
  const dense = (p) => {
    const o = [];
    for (let i = 1; i < p.length; i++) {
      const n = Math.max(
        1,
        Math.ceil(
          Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1], p[i][2] - p[i - 1][2]) / 0.008,
        ),
      );
      for (let j = 0; j < n; j++)
        o.push(norm(p[i].map((q, m) => p[i - 1][m] + ((q - p[i - 1][m]) * j) / n)));
    }
    o.push(p[p.length - 1]);
    return o;
  };
  let lanes = [],
    borders = [],
    paths = null,
    bpath = [];
  const place = () => {
    paths = null;
    if (!D) return;
    const mk = (l) => {
      const o = new Path2D();
      l.p.forEach((v, i) => o[i ? 'lineTo' : 'moveTo'](...scr(v)));
      return o;
    };
    paths = lanes.map((l) => [l, mk(l)]);
    bpath = [...Array(LV + 1)].map(() => new Path2D());
    for (const b of borders) bpath[b.k].addPath(mk(b));
    chips();
  };
  // ---------- chips on the map ----------
  const CH = {
      cR: [[112, 66.2], [118, 74.6], 0, -0.5],
      cC: [[-120.5, 65.4], [-122, 70.4], -1, -0.5],
      cA: [[52, 57.5], null, -0.5, -0.5],
    },
    CHp = {
      cR: [[100, 58], [118, 74.6], 0, -0.3],
      cC: [[-100, 52], [-122, 70.4], -0.5, -0.1],
      cA: [[60, 60], null, -0.5, 0],
    };
  const chips = () => {
    for (const [id, [a, b, ax, ay]] of Object.entries(wide() ? CH : CHp)) {
      const pt = (wide() ? CH : CHp)[id][4];
      const e = $('#' + id),
        [x, y] = scr(ll(...a)),
        w = e.offsetWidth,
        h = e.offsetHeight,
        X = Math.max(8, Math.min(W - w - 8, x + ax * w)),
        pb = $('.panel').getBoundingClientRect(),
        Y0 = y + ay * h,
        Y = wide() && X < pb.right + 8 && Y0 + h > pb.top - 8 ? pb.top - 8 - h : Y0;
      e.style.transform = `translate(${Math.round(X)}px,${Math.round(Y)}px)`;
      e._box = [X, Y, w, h, pt && scr(pt)];
    }
  };
  // ---------- state ----------
  let yr = 2026,
    cur = 2026,
    from = 2026,
    t0 = 0,
    dur = 1,
    shown = 2026,
    dirty = true,
    era = -1;
  const val = (m, y) => {
    const r = D.rows,
      i = y - 1979;
    const a = Math.floor(i),
      b = Math.min(47, a + 1),
      g = (j) => {
        if (r[j][m] != null) return r[j][m];
        let p = j,
          n = j;
        while (p >= 0 && r[p][m] == null) p--;
        while (n < 48 && r[n][m] == null) n++;
        return p < 0
          ? r[n]?.[m]
          : n > 47
            ? r[p][m]
            : r[p][m] + ((r[n][m] - r[p][m]) * (j - p)) / (n - p);
      };
    return g(a) + (g(b) - g(a)) * (i - a);
  };
  const RMP = [
      [0, 178, 52, 58],
      [0.18, 222, 66, 52],
      [0.4, 240, 112, 40],
      [0.65, 252, 160, 28],
      [0.85, 255, 206, 48],
      [1, 255, 240, 180],
    ],
    tint = (s) => {
      let i = 1;
      while (i < 5 && s > RMP[i][0]) i++;
      const a = RMP[i - 1],
        b = RMP[i],
        f = Math.min(1, (s - a[0]) / (b[0] - a[0]));
      return `rgb(${[1, 2, 3].map((k) => Math.round(a[k] + (b[k] - a[k]) * f))})`;
    };
  const blend = (a, b, t) => {
    const x = a.match(/[\d.]+/g),
      y = b.match(/[\d.]+/g);
    return `rgb(${[0, 1, 2].map((i) => +x[i] + (y[i] - x[i]) * t)})`;
  };
  const str = (m, y) => Math.pow(val(m, y) / (m === 3 ? 175 : 40), 0.6); // tonnes against 40 million, crossings against Russia's 175
  const lines = (T, want, K = [0.5, 0, 0, 0]) => {
    T.setTransform(dpr, 0, 0, dpr, 0, 0);
    T.clearRect(0, 0, W, H);
    T.lineJoin = 'round';
    T.lineCap = 'butt';
    if (T !== ink.getContext('2d')) {
      T.strokeStyle = '#7C858E';
      T.lineWidth = 0.9;
      bpath.forEach((p, i) => {
        if (i) {
          T.globalAlpha = (0.5 * i) / LV;
          T.stroke(p);
        }
      });
    }
    const z = wide() ? (R / 790) * 1.05 : 0.62,
      CR = K.map((s) => tint(Math.max(0, (s - 0.1) / 0.9))),
      set = paths.filter(([l]) => want(l));
    T.lineCap = 'round';
    for (const [e, al] of [
      [7, 0.1],
      [3.4, 0.2],
      [0, 1],
    ])
      for (const [l, p] of set) {
        const s = K[l.z],
          g = l.m || 0,
          mx = (a, b) => a + (b - a) * g;
        T.globalAlpha = al * (l.k / LV) * mx(0.5, 0.3 + 0.7 * s);
        T.strokeStyle = e
          ? g > 0.5
            ? s > 0.7
              ? '#FF9A1E'
              : '#E0402E'
            : l.g
          : g
            ? blend(l.c, CR[l.z], g)
            : l.c;
        T.lineWidth = Math.max(
          0.8,
          (l.w * 0.62 + e) * z * mx(0.8, (wide() ? 0.5 : 0.6) + 1.45 * s),
        );
        T.stroke(p);
      }
  };
  const draw = () => {
    const g = cv._d,
      sR = 0.1 + 0.9 * str(2, cur),
      sC = 0.1 + 0.9 * str(3, cur),
      sO = 0.1 + 0.9 * str(8, cur),
      sA = 0.5;
    gl.viewport(0, 0, cv.width, cv.height);
    gl.uniform2f(U.C, cx * g, (H - cy) * g);
    gl.uniform1f(U.R, R * g);
    gl.uniform1f(U.yf, cur - 1979);
    gl.uniform1f(U.k0, Math.max(0, cur - 1988));
    gl.uniform1f(U.l0, Math.min(1, (cur - 1979) / 9));
    gl.uniform4f(U.S, sR, sC, sA, sO);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    lines(T, (l) => l.m, [sA, sR, sC, sO]);
    T.lineCap = 'butt';
    T.globalAlpha = 1;
    for (const id of ['cR', 'cC']) {
      const [X, Y, w, h, b] = $('#' + id)._box;
      if (!b) continue;
      const sx = Math.max(X + 14, Math.min(X + w - 14, b[0])),
        sy = b[1] > Y + h ? Y + h : b[1] < Y ? Y : Y + h / 2;
      T.strokeStyle = '#151514';
      T.lineWidth = 2;
      T.beginPath();
      T.moveTo(sx, sy);
      T.lineTo(...b);
      T.stroke();
      T.fillStyle = '#151514';
      T.beginPath();
      T.arc(b[0], b[1], 4.5, 0, 7);
      T.fill();
      T.fillStyle = '#fff';
      T.beginPath();
      T.arc(b[0], b[1], 2.2, 0, 7);
      T.fill();
    }
  };
  const loop = (t) => {
    if (D && cur !== yr) {
      const p = Math.min(1, (t - t0) / dur),
        e = long ? p : p < 0.5 ? 2 * p * p : 1 - (2 - 2 * p) ** 2 / 2;
      cur = p >= 1 ? yr : from + (yr - from) * e;
      dirty = true;
      if (long) {
        const n = Math.round(cur);
        if (n !== shown) {
          shown = n;
          words(0, 1);
        }
      }
    }
    if (dirty && D) {
      dirty = false;
      draw();
    }
    requestAnimationFrame(loop);
  };
  // ---------- words ----------
  const ERA = [
    [1979, 'In the 1980s ice filled the Arctic. Ships followed <em>icebreakers</em>'],
    [1992, 'The Soviet Union fell, and cargo dropped by <em>three quarters</em>'],
    [2008, 'Since 2008 the way past Russia has opened <em>every September</em>'],
    [
      2018,
      () =>
        shown === 2026
          ? "Now Russia's route carries <em>six times</em> its Soviet peak"
          : `By ${shown} Russia's route carried <em>${(D.rows[shown - 1979][2] / D.rows[8][2]).toFixed(1)} times</em> its Soviet peak`,
    ],
  ];
  const thumbs = () => {
    for (const p of document.querySelectorAll('.pills')) {
      const b = p.querySelector('[aria-pressed=true]'),
        t = p.querySelector('.thumb');
      t.style.opacity = b ? 1 : 0;
      if (b) {
        t.style.width = b.offsetWidth + 'px';
        t.style.transform = `translateX(${b.offsetLeft}px)`;
      }
    }
  };
  const words = (first, quick) => {
    const y = shown,
      r = D.rows[y - 1979],
      q = quick ? 1 : 0;
    setNum($('#yr'), y, { plain: 1, q });
    setNum($('#vI'), r[1], { dec: 1, q });
    const plus = y === 2026 ? '+' : '',
      co = r[8] ?? D.rows[45][8],
      cd = co && co < 1 ? 2 : co ? 1 : 0,
      est = y < 2003;
    const put = (n, v, o) => {
      const e = $('#' + n);
      if (v == null) {
        e.textContent = n[0] === 'v' ? '–' : 'No figure';
        e._v = null;
      } else {
        if (/^(–|No figure)$/.test(e.textContent)) e.textContent = '';
        setNum(e, v, { ...o, q });
      }
      if (n[0] === 'n') e.parentNode.querySelector('small').style.display = v == null ? 'none' : '';
    };
    for (const n of ['vR', 'nR']) put(n, r[2], { dec: y === 2026 ? 0 : 1, suf: plus });
    for (const n of ['vC', 'nC']) put(n, co, { dec: cd, pre: est ? '~' : '' });
    const x = r[3] ?? D.rows[46][3],
      tx = (id, t) => {
        $(id).textContent = t;
        $(id).style.display = t && wide() ? '' : 'none';
      };
    $('#tR').textContent = 'cargo past Russia';
    tx('#xR', r[5] ? `${r[5]} full crossings` : '');
    $('#tC').textContent = y > 2024 ? 'ore from Canada in 2024' : 'ore from Canada';
    tx('#xC', `${x} full crossing${x === 1 ? '' : 's'}${y === 2026 ? ' in 2025' : ''}`);
    const av = r[4] ?? (y === 2026 ? D.rows[46][4] : null);
    $('#cA').style.opacity = av ? 1 : 0;
    if (av) {
      setNum($('#nA'), av, { q });
      $('#tA').textContent = y === 2026 ? 'entered the Arctic in 2025' : 'entered the Arctic';
    }
    for (const [id, v] of [
      ['wR', r[6]],
      ['wC', r[7]],
    ]) {
      $('#' + id).textContent = v ? 'Open way in September' : 'Ice in the way in September';
      $('#' + id).classList.toggle('y', !!v);
    }
    chips();
    const s = $('#ch');
    s.setAttribute('aria-valuenow', y);
    s.setAttribute(
      'aria-valuetext',
      `${y}: ${r[1]} million square km of ice, ${r[2] ?? 'no figure for'} million tonnes of cargo past Russia`,
    );
    paint();
    let i = 3;
    while (ERA[i][0] > y) i--;
    const say = typeof ERA[i][1] === 'function' ? ERA[i][1]() : ERA[i][1],
      h = $('#h');
    if (first || still || i === era) {
      if (h._s !== say && !h.classList.contains('swap')) h.innerHTML = say;
    } else {
      h.classList.add('swap');
      clearTimeout(h._t);
      h._t = setTimeout(() => {
        h.innerHTML = h._s;
        h.classList.remove('swap');
      }, 220);
    }
    h._s = say;
    era = i;
    if (first) {
      document
        .querySelectorAll('#era button')
        .forEach((b) => b.setAttribute('aria-pressed', +b.dataset.y === yr));
      thumbs();
    }
  };
  const iceC = (y) => {
    const t = Math.max(0, Math.min(1, (y - 1983.5) / 42)),
      S = [
        [0, 18, 140, 196],
        [0.3, 70, 178, 220],
        [0.65, 140, 212, 236],
        [0.93, 205, 236, 246],
        [1, 255, 255, 255],
      ];
    let i = 1;
    while (i < 4 && t > S[i][0]) i++;
    const a = S[i - 1],
      b = S[i],
      f = (t - a[0]) / (b[0] - a[0]);
    return `rgb(${[1, 2, 3].map((k) => Math.round(a[k] + (b[k] - a[k]) * f))})`;
  };
  const paint = () =>
    $('#ch')
      .querySelectorAll('g')
      .forEach((g) => {
        const y = +g.dataset.y,
          s = y === shown,
          [bg, i, b, c] = g.children;
        bg.setAttribute('fill', s ? 'rgba(255,255,255,.16)' : 'transparent');
        i.setAttribute('fill', iceC(y));
        b.setAttribute('fill', b.dataset.n ? 'rgba(255,255,255,.12)' : '#F07A1E');
        c.setAttribute('fill', '#FF3D62');
        for (const e of [i, b, c]) e.setAttribute('opacity', y <= shown ? 1 : 0.28);
      });
  const chart = () => {
    const h = 190;
    $('#ch').setAttribute('viewBox', '0 0 480 190');
    $('#ch').innerHTML = D.rows
      .map((o, i) => {
        const x = i * 10 + 1,
          a = (o[1] / 7.67) * 88,
          v = o[2],
          b = v == null ? 2 : (v / 40) * 92,
          c = ((o[8] || 0) / 40) * 92;
        return `<g data-y="${o[0]}"><rect x="${i * 10}" y="0" width="10" height="${h}"/><rect x="${x}" y="0" width="8" height="${a.toFixed(1)}"/><rect x="${x}" y="${(h - b).toFixed(1)}" width="5" height="${b.toFixed(1)}"${v == null ? ' data-n="1"' : ''}/><rect x="${x + 5}" y="${(h - c).toFixed(1)}" width="3.6" height="${c.toFixed(1)}"/></g>`;
      })
      .join('');
  };
  const go = (y, ms) => {
    y = Math.max(1979, Math.min(2026, y));
    if (y === yr) return;
    from = cur;
    yr = y;
    dur = still ? 1 : ms;
    t0 = performance.now();
    long = !still && ms > 500;
    document
      .querySelectorAll('#era button')
      .forEach((b) => b.setAttribute('aria-pressed', +b.dataset.y === yr));
    thumbs();
    if (!long) {
      shown = yr;
      words();
    }
  };
  let long = false;
  const ch = $('#ch'),
    pick = (e) => {
      const b = ch.getBoundingClientRect();
      go(1979 + Math.max(0, Math.min(47, Math.floor(((e.clientX - b.left) / b.width) * 48))), 220);
    };
  ch.onpointerdown = (e) => {
    ch.setPointerCapture(e.pointerId);
    pick(e);
  };
  ch.onpointermove = (e) => {
    if (e.buttons) pick(e);
  };
  ch.onkeydown = (e) => {
    const d = {
      ArrowLeft: -1,
      ArrowDown: -1,
      ArrowRight: 1,
      ArrowUp: 1,
      PageUp: 10,
      PageDown: -10,
    }[e.key];
    if (d) {
      e.preventDefault();
      go(yr + d, 220);
    }
  };
  document
    .querySelectorAll('#era button')
    .forEach(
      (b) =>
        (b.onclick = () =>
          go(+b.dataset.y, Math.max(700, Math.min(5200, Math.abs(+b.dataset.y - cur) * 112)))),
    );
  // ---------- load ----------
  const bmp = async (n) => {
    const b = await (await fetch('images/' + n)).blob();
    return createImageBitmap(b, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  };
  const start = async () => {
    if (!gl) {
      $('#h').textContent = 'This map needs WebGL. Please open it in a current browser.';
      return;
    }
    boot();
    const data = await (await fetch('data/rise.json')).json(),
      q = [
        ['sea_far.webp', 'rgb'],
        ['land_far.webp', 'r'],
        ['layers.webp', 'rgb'],
        ['glow.webp', 'rgba'],
        ['ice.webp', 'ice'],
      ],
      im = await Promise.all(q.map((x) => bmp(x[0])));
    q.forEach((x, i) => {
      upload(i, im[i], x[1]);
      im[i].close();
    });
    const S = [
      [7, 222, 66, 52],
      [8.2, 240, 112, 40],
      [8.9, 252, 160, 28],
      [9.4, 255, 206, 48],
      [9.75, 255, 244, 190],
    ];
    lanes = data.lanes
      .map(([t, p]) => {
        let i = 1;
        while (i < 4 && t > S[i][0]) i++;
        const A = S[i - 1],
          B = S[i],
          f = Math.max(0, Math.min(1, (t - A[0]) / (B[0] - A[0])));
        return pieces(dense(p.map(([x, y]) => unXY(x - 6000, y - 4600))), {
          w: Math.max(1.6, 1.6 + (t - 7.4) * 1.5),
          c: `rgb(${[1, 2, 3].map((k) => A[k] + (B[k] - A[k]) * f)})`,
          g: t > 8.8 ? '#FF9A1E' : '#E0402E',
        });
      })
      .flat()
      .sort((p, q) => p.w - q.w);
    for (const p of data.borders)
      borders.push(
        ...pieces(
          p.map((q) => ll(...q)),
          {},
        ),
      );
    D = data;
    for (const C of [CH, CHp])
      for (const [id, z] of [
        ['cR', 1],
        ['cC', 2],
      ]) {
        const a = ll(...C[id][1]);
        let b = 9;
        for (const l of lanes)
          if (l.z === z && l.m > 0.9)
            for (const v of l.p) {
              const d = Math.hypot(v[0] - a[0], v[1] - a[1], v[2] - a[2]);
              if (d < b) {
                b = d;
                C[id][3 + 1] = v;
              }
            }
      }
    chart();
    size();
    words(1);
    addEventListener('resize', size);
    document.fonts &&
      document.fonts.ready.then(() => {
        thumbs();
        chips();
        dirty = true;
      });
    document.body.dataset.ready = 1;
  };
  window.__g = { go };
  start().catch((e) => console.error(e));
  requestAnimationFrame(loop);
}
