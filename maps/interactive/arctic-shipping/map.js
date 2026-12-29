{
  const $ = (s) => document.querySelector(s),
    still = matchMedia('(prefers-reduced-motion:reduce)').matches;
  const cv = $('#gl'),
    ink = $('#ink'),
    T = ink.getContext('2d'),
    stc = $('#still'),
    gl = cv.getContext('webgl2', {
      antialias: false,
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
  const wide = () => W > 1000;
  const scr = (v) => [cx + R * dot(v, R_), cy - R * dot(v, U_)];
  const size = () => {
    W = innerWidth;
    H = innerHeight;
    dpr = Math.min(devicePixelRatio || 1, 2);
    if (wide()) {
      // the whole disc fits between the top of the screen and the timeline, a little right of the middle
      const r = Math.min((H - (W > 1500 ? 215 : 190)) / 2, W * 0.23);
      R = r / 0.665;
      cx = W * 0.54 + 0.147 * R;
      cy = 24 + r + 0.1 * R;
    } else {
      // between the title and the timeline
      R = Math.min(W * 0.455, (H - 400) / 2) / 0.665;
      cx = W * 0.5 + 0.147 * R;
      cy = 136 + (H - 400) / 2 + 0.1 * R;
    }
    fit();
    scale();
    place();
    if (D) {
      bake();
      lines(stc.getContext('2d'), (l) => !l.m);
    }
    if (phase === 'intro') drawIntro();
    thumbs();
    dirty = true;
  };
  // Scale bar, drawn like the one on the Solar Panda map. The view is a globe seen from space, so R pixels
  // is one Earth radius at the middle of the view, and the scale is true there
  const scale = () => {
    const total = wide() ? 1000 : 2000,
      seg = (total / 4 / RE) * R,
      w = seg * 4;
    let s = '';
    for (let i = 0; i < 4; i++)
      for (const j of [0, 1])
        s += `<rect x="${(i * seg).toFixed(1)}" y="${16 + 4 * j}" width="${seg.toFixed(1)}" height="4" fill="${(i + j) % 2 ? '#141412' : '#fff'}"/>`;
    for (const km of w > 70 ? [0, total / 2, total] : [0, total])
      s += `<text x="${((km / total) * w).toFixed(1)}" y="11" text-anchor="middle">${km}</text>`;
    $('#scalebar').innerHTML =
      `<svg width="${Math.round(w + 46)}" height="26" viewBox="-6 0 ${Math.round(w + 46)} 26">${s}<rect x="0" y="16" width="${w.toFixed(1)}" height="8" fill="none" stroke="#141413" stroke-width="1.2"/><text x="${(w + 20).toFixed(1)}" y="11">km</text></svg>`;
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
  vec2 q=KN*t*.70710678*vec2(d.y+d.x,d.x-d.y),dx=dFdx(q),dy=dFdy(q); float f=smoothstep(.7385,.7415,e.z), km=6371./R; if(r2>=1.||f<=0.) return;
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
  vec2 p=vec2(gl_FragCoord.x-C.x,gl_FragCoord.y-C.y)/R; float r2=dot(p,p), r=sqrt(r2), px=1./R, edge=smoothstep(1.+px,1.-px,r); if(edge<=0.){ o=vec4(0); return; }
  ivec2 at=ivec2(gl_FragCoord.xy); float w=sqrt(max(1.-r2,0.)), lk=0.; vec3 c=vec3(0); vec4 m=texelFetch(b1,at,0);
  if(m.a>0.){ vec4 A=texelFetch(b0,at,0); c=mix(A.rgb,vec3(.30,.52,.72),.18);
    if(A.a<1.){ vec4 z=texelFetch(b2,at,0),l=texelFetch(b3,at,0); float km=6371./R;
      if(z.a>.5){ vec4 q=texelFetch(b4,at,0)*255.; vec2 u=vec2(q.x*256.+q.y,q.z*256.+q.w)/65535.; c=mix(c,ramp(min(m.r*255./6.,k0)/38.),m.g*l0);
        int y0=int(floor(yf)),y1=min(y0+1,47); float s=(mix(fld(u,y0),fld(u,y1),fract(yf))*255.-128.)*2.5; lk=smoothstep(-km*.9-3.,km*.9+3.,s); c=mix(c,vec3(1),lk); }
      c=mix(c,l.rgb,l.a*(S.z*(1.-z.r-z.g-z.b)+S.x*z.r+S.y*z.g+S.w*z.b)); c*=1.-m.b*.28; }
    c=mix(c,vec3(.835,.845,.85),A.a); lk*=1.-A.a; }
  float a=edge*m.a; o=vec4(c*a,a);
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
    lvl = (z) => (z >= 0.74 ? LV : 0); // nothing past the edge of the disc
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
    facts();
  };
  // ---------- the notes beside the globe ----------
  // the place each arrow starts from: longitude and latitude. Russia and Canada move to the nearest point on their route
  const SPOT = { cI: [-128, 80], cC: [-108, 69.5], cR: [80, 72.5] },
    ROW = { cI: 0.385, cC: 0.635, cR: 0.075 }, // how far down the screen each note starts
    BEND = { cI: -0.12, cC: 0.14, cR: -0.2 }, // how much each arrow curves: minus is up
    // staggered on purpose: how far each note stands off the globe (on a 1440 wide screen), and how wide it runs
    OUT = { cI: 84, cC: 6, cR: 22 },
    WIDE = { cI: 225, cC: 195, cR: 250 },
    HUG = 110; // how far a note reaches in under the curve of the globe
  // the disc is a circle of its own, with a margin round it. This is its left or right edge at a given height
  const lit = () => [cx - 0.147 * R, cy - 0.1 * R, 0.67 * R + 26];
  const edgeAt = (y, side, out = 0) => {
    const [x0, y0, r0] = lit(),
      r = r0 + out;
    return x0 + side * Math.sqrt(Math.max(0, r * r - (y - y0) ** 2));
  };
  const facts = () => {
    if (!wide()) return;
    const [x0, y0, r0] = lit();
    for (const id of ['cI', 'cC', 'cR']) {
      const e = $('#' + id),
        side = id === 'cI' || id === 'cC' ? -1 : 1,
        fs = parseFloat(getComputedStyle(e).fontSize),
        // on short screens the ice note moves up, and Canada's always stays clear of the timeline
        y = Math.round(
          id === 'cC'
            ? Math.min(
                H * ROW.cC,
                $('.panel').getBoundingClientRect().top - $('#nC').offsetHeight - fs * 4.4 - 12,
              )
            : H * (id === 'cI' && H < 720 ? 0.345 : ROW[id]),
        ),
        wide1 = WIDE[id] * Math.max(1, W / 1440),
        out = OUT[id] * Math.min(1.25, W / 1440),
        r = r0 + out,
        near = edgeAt(y + 50, side, out),
        x = Math.round(side < 0 ? Math.max(28, near - wide1) : near - HUG),
        w = side < 0 ? near + HUG - x : Math.min(W - 28 - x, wide1 + HUG);
      e.style.transform = `translate(${x}px,${y}px)`;
      e.style.width = w + 'px';
      const hug = e.querySelector('.edge');
      hug.style.width = Math.min(w, 2 * HUG) + 'px';
      const fx = side < 0 ? x + w - Math.min(w, 2 * HUG) : x;
      hug.style.shapeOutside = `circle(${r}px at ${x0 - fx}px ${y0 - y}px)`;
      // the tip stops just short of the number
      const h = $('#n' + id[1]).offsetHeight,
        ends = [edgeAt(y, side, out), edgeAt(y + h, side, out)];
      e._tip = [(side < 0 ? Math.min(...ends) + 14 : Math.max(...ends) - 14), y + h / 2];
    }
    dirty = true;
  };
  // hand-drawn arrows from the map to its notes: one curve, thin at the start and thicker towards the tip
  const pointers = () => {
    T.globalAlpha = now.tips;
    for (const id of ['cI', 'cC', 'cR']) {
      const e = $('#' + id);
      if (!e._tip) continue;
      const [ax, ay] = scr(SPOT[id].route || ll(...SPOT[id])),
        [bx, by] = e._tip,
        dx = bx - ax,
        dy = by - ay,
        len = Math.hypot(dx, dy),
        qx = (ax + bx) / 2,
        qy = (ay + by) / 2 + len * BEND[id] * 2,
        P = (t) => [
          (1 - t) ** 2 * ax + 2 * t * (1 - t) * qx + t * t * bx,
          (1 - t) ** 2 * ay + 2 * t * (1 - t) * qy + t * t * by,
        ],
        aim = Math.atan2(by - qy, bx - qx),
        n = 40,
        L = [],
        Rt = [];
      for (let i = 0; i <= n; i++) {
        const t = i / n,
          [x, y] = P(t),
          [u, v] = [2 * (1 - t) * (qx - ax) + 2 * t * (bx - qx), 2 * (1 - t) * (qy - ay) + 2 * t * (by - qy)],
          m = Math.hypot(u, v),
          h = 0.5 + 1 * t;
        L.push([x - (v / m) * h, y + (u / m) * h]);
        Rt.unshift([x + (v / m) * h, y - (u / m) * h]);
      }
      T.fillStyle = '#141413';
      T.beginPath();
      [...L, ...Rt].forEach((q, i) => T[i ? 'lineTo' : 'moveTo'](...q));
      T.fill();
      T.lineCap = T.lineJoin = 'round';
      T.lineWidth = 2.6;
      T.strokeStyle = '#141413';
      T.beginPath();
      for (const [a, l] of [
        [0.62, 15],
        [-0.5, 16],
      ]) {
        const [x, y] = [bx - l * Math.cos(aim + a), by - l * Math.sin(aim + a)],
          [mx, my] = [bx - l * 0.5 * Math.cos(aim + a * 0.75), by - l * 0.5 * Math.sin(aim + a * 0.75)];
        T.moveTo(x, y);
        T.quadraticCurveTo(mx, my, bx, by);
      }
      T.stroke();
    }
  };
  // ---------- guide, same as the Solar Panda map ----------
  // intro: the ice and the globe only, with an arrow to the timeline.
  // live:  shipping lanes on, notes beside the globe. The notes and their arrows fade out while the
  //        years are moving, and come back when they stop.
  let phase = 'intro',
    settleT = 0,
    tick = 0;
  const now = { lanes: 0, tips: 0 }, // how visible the lanes and the arrows are, 0 to 1
    want = { lanes: 0, tips: 0 },
    body = document.body.classList;
  // one curve from a to b, bent towards q, thin at the start and thicker towards the tip
  const curve = ([ax, ay], [bx, by], qx, qy) => {
    const L = [],
      Rt = [];
    for (let i = 0; i <= 30; i++) {
      const t = i / 30,
        x = (1 - t) ** 2 * ax + 2 * t * (1 - t) * qx + t * t * bx,
        y = (1 - t) ** 2 * ay + 2 * t * (1 - t) * qy + t * t * by,
        u = 2 * (1 - t) * (qx - ax) + 2 * t * (bx - qx),
        v = 2 * (1 - t) * (qy - ay) + 2 * t * (by - qy),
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
  const drawIntro = () => {
    const box = $('.panel').getBoundingClientRect(),
      bars = $('#ch').getBoundingClientRect(),
      e = $('#hPick'),
      // above the timeline; on phones, in the space that the figures fill later
      left = wide() ? Math.max(28, bars.left + bars.width * 0.1 - e.offsetWidth - 30) : box.right - 52 - e.offsetWidth,
      top = wide() ? box.top - 118 : box.top + 14,
      right = left + e.offsetWidth,
      tip = wide() ? [right + 40, box.top - 10] : [box.right - 22, bars.top - 6];
    e.style.left = left + 'px';
    e.style.top = top + 'px';
    $('#introArrow').innerHTML = curve([right + 10, top + 14], tip, tip[0] + 2, top + 12);
  };
  // the years have stopped: bring the notes and arrows back
  const settle = (ms) => {
    clearTimeout(settleT);
    settleT = setTimeout(() => {
      if (cur !== yr) return;
      body.remove('intro', 'moving');
      want.tips = 1;
      facts();
    }, ms);
  };
  // the first year picked ends the intro
  const begin = () => {
    if (phase !== 'intro' || !D) return;
    phase = 'live';
    body.remove('ready');
    want.lanes = 1;
    settle(350);
  };
  // moves the two fades on by one frame
  const fades = (t) => {
    const dt = Math.min(50, t - tick);
    tick = t;
    for (const id in now) {
      if (now[id] === want[id]) continue;
      const up = want[id] > now[id];
      now[id] = still ? want[id] : Math.max(0, Math.min(1, now[id] + (up ? dt / 600 : -dt / 200)));
      dirty = true;
      if (id === 'lanes') lines(stc.getContext('2d'), (l) => !l.m);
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
        T.globalAlpha = now.lanes * al * (l.k / LV) * mx(0.5, 0.3 + 0.7 * s);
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
    gl.uniform4f(U.S, ...[sR, sC, sA, sO].map((q) => q * now.lanes));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    lines(T, (l) => l.m, [sA, sR, sC, sO]);
    T.lineCap = 'butt';
    T.globalAlpha = 1;
    if (wide() && now.tips) pointers();
  };
  const loop = (t) => {
    if (D) fades(t);
    if (D && cur !== yr) {
      const p = Math.max(0, Math.min(1, (t - t0) / dur)),
        e = long ? p : p < 0.5 ? 2 * p * p : 1 - (2 - 2 * p) ** 2 / 2;
      cur = p >= 1 ? yr : from + (yr - from) * e;
      if (p >= 1) settle(160);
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
    [1979, 'In the 1980s ice filled the Arctic. Ships followed <em>icebreakers</em>.'],
    [1987, 'The <em>Soviet peak</em> came in 1987, at 6.6 million tonnes past Russia.'],
    [1992, 'The Soviet Union fell, and cargo dropped by <em>three quarters</em>.'],
    [2008, 'Since 2008 the way past Russia has opened <em>every September</em>.'],
    [
      2018,
      () =>
        shown === 2026
          ? "Now Russia's route carries <em>six times</em> its Soviet peak."
          : `By ${shown} Russia's route carried <em>${(D.rows[shown - 1979][2] / D.rows[8][2]).toFixed(1)} times</em> its Soviet peak.`,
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
    for (const n of ['vI', 'nI']) setNum($('#' + n), r[1], { dec: 1, q });
    const plus = y === 2026 ? '+' : '',
      co = r[8] ?? D.rows[45][8],
      cd = co && co < 1 ? 2 : co ? 1 : 0,
      est = y < 2003 || y === 2005 || (y > 2011 && y < 2015);
    // the red "!": how Canada's figure was made this year, and why it does not match Russia's
    const how =
      y < 1982
        ? 'Not like for like with Russia, which counts all cargo. This estimates ore from one Canadian mine, Nanisivik. Supplies for Arctic towns are left out.'
        : y < 2003
          ? 'Not like for like with Russia, which counts all cargo. This estimates ore from two Canadian mines, Nanisivik and Polaris. Supplies for Arctic towns are left out.'
          : y < 2012
            ? `The closest match to Russia, which also counts all cargo. This is ${y === 2005 ? 'an estimate from the years either side, based on' : 'from'} Statistics Canada’s count of cargo loaded and unloaded in Nunavut. Other Arctic ports are left out.`
            : y < 2015
              ? 'An estimate. Canada’s official count for Nunavut stopped after 2011, so this carries that year’s figure forward.'
              : 'Not like for like with Russia, which counts all cargo. This is iron ore from one Canadian mine, Mary River. Fuel and supplies are left out: about 0.4 million tonnes in 2011, the last year they were counted.';
    for (const n of ['iC', 'iC2']) $('#' + n).dataset.tip = how;
    const put = (n, v, o) => {
      const e = $('#' + n);
      if (v == null) {
        e.textContent = '–';
        e._v = null;
      } else {
        if (e.textContent === '–') e.textContent = '';
        setNum(e, v, { ...o, q });
      }
    };
    for (const n of ['vR', 'nR']) put(n, r[2], { dec: y === 2026 ? 0 : 1, suf: plus });
    for (const n of ['vC', 'nC']) put(n, co, { dec: cd, pre: est ? '~' : '' });
    // the notes: a short sentence that carries on from each number
    const less = Math.round((1 - r[1] / D.rows[0][1]) * 100),
      so = y === 2026 ? ' so far' : '';
    $('#pI').innerHTML =
      'million km² of sea ice in September' +
      (y === 1979
        ? ', the first year of this&nbsp;record.'
        : less > 0
          ? `, ${less}% less than in&nbsp;1979.`
          : less < 0
            ? `, ${-less}% more than in&nbsp;1979.`
            : ', the same as in&nbsp;1979.');
    $('#pR').innerHTML =
      r[2] == null
        ? 'No figure was found for cargo past Russia this&nbsp;year.'
        : `million tonnes of cargo past Russia${so}.`;
    $('#pC').innerHTML = `million tonnes of cargo through Arctic Canada${y > 2024 ? ' in 2024, the latest&nbsp;figure' : est ? ', an&nbsp;estimate' : ''}.`;
    facts();
    const s = $('#ch');
    s.setAttribute('aria-valuenow', y);
    s.setAttribute(
      'aria-valuetext',
      `${y}: ${r[1]} million square km of ice, ${r[2] ?? 'no figure for'} million tonnes of cargo past Russia`,
    );
    paint();
    let i = ERA.length - 1;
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
        [0.65, 120, 198, 228],
        [0.93, 160, 216, 238],
        [1, 160, 216, 238],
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
        bg.setAttribute('fill', s ? 'rgba(20,20,19,.1)' : 'transparent');
        i.setAttribute('fill', iceC(y));
        b.setAttribute('fill', b.dataset.n ? 'rgba(20,20,19,.15)' : '#F07A1E');
        c.setAttribute('fill', '#FF3D62');
        for (const e of [i, b, c]) e.setAttribute('opacity', y <= shown ? 1 : 0.28);
      });
  const chart = () => {
    // ice, Russia and Canada all stand on the same line, so the ice falls as the ships rise.
    // Full height is 7.67 million km² for ice and 41 million tonnes for both cargoes
    const h = 190,
      top = 184;
    $('#ch').setAttribute('viewBox', '0 0 480 190');
    $('#ch').innerHTML = D.rows
      .map((o, i) => {
        const x = i * 10 + 1,
          a = (o[1] / 7.67) * top,
          v = o[2],
          b = v == null ? 2 : (v / 41) * top,
          c = ((o[8] || 0) / 41) * top;
        return `<g data-y="${o[0]}"><rect x="${i * 10}" y="0" width="10" height="${h}"/><rect x="${x}" y="${(h - a).toFixed(1)}" width="8.6" height="${a.toFixed(1)}"/><rect x="${x}" y="${(h - b).toFixed(1)}" width="5" height="${b.toFixed(1)}"${v == null ? ' data-n="1"' : ''}/><rect x="${x + 5}" y="${(h - c).toFixed(1)}" width="3.6" height="${c.toFixed(1)}"/></g>`;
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
    clearTimeout(settleT);
    body.add('moving');
    want.tips = 0;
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
      begin();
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
      begin();
      go(yr + d, 220);
    }
  };
  document
    .querySelectorAll('#era button')
    .forEach(
      (b) =>
        (b.onclick = () => {
          begin();
          go(+b.dataset.y, Math.max(700, Math.min(5200, Math.abs(+b.dataset.y - cur) * 112)));
        }),
    );
  // the "!" opens on hover, focus or a press. Press again, press elsewhere or Escape to close
  const closeTips = (but) =>
    document.querySelectorAll('.info').forEach((b) => b !== but && b.setAttribute('aria-expanded', 'false'));
  document.addEventListener('click', (e) => {
    const b = e.target.closest('.info');
    closeTips(b);
    if (b) b.setAttribute('aria-expanded', String(b.getAttribute('aria-expanded') !== 'true'));
  });
  document.addEventListener('keydown', (e) => e.key === 'Escape' && closeTips());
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
    for (const [id, z] of [
      ['cR', 1],
      ['cC', 2],
    ]) {
      const a = ll(...SPOT[id]);
      let b = 9;
      for (const l of lanes)
        if (l.z === z && l.m > 0.9)
          for (const v of l.p) {
            const d = Math.hypot(v[0] - a[0], v[1] - a[1], v[2] - a[2]);
            if (d < b) {
              b = d;
              SPOT[id].route = v;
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
        facts();
        if (phase === 'intro') drawIntro();
        body.toggle('ready', phase === 'intro');
        dirty = true;
      });
    document.body.dataset.ready = 1;
  };
  window.__g = { go };
  start().catch((e) => console.error(e));
  requestAnimationFrame(loop);
}
