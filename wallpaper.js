'use strict';
{
const D = window.PORTRAIT_DATA;
const canvas = document.getElementById('wallpaper');
const controls = document.getElementById('controls');
const viewButton = document.getElementById('view');
const gl = canvas.getContext('webgl', { alpha: false, antialias: false });
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---- Settings you may want to change ----
const REVEAL = 5;          // seconds for the characters to fall into place
const HOLD = 2;            // seconds the full portrait stays before the zoom
const ZOOM = 3.4;          // seconds the zoom takes
const WIND = 1;            // hair movement: 0 = none, 2 = strong
const FACES = { x: 578, y: 462, w: 600, h: 530 };   // close-up area, in poster pixels
const WHOLE = { x: 560, w: 1030, top: 200, bottom: 1100 };

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const ease = t => { t = clamp(t, 0, 1); return t * t * t * (t * (t * 6 - 15) + 10); };

const VERTEX = `
precision highp float;
attribute vec2 aPos; attribute vec4 aCell; attribute vec3 aSeed; attribute vec4 aEye;
uniform vec2 uView, uOffset; uniform float uScale, uDpr, uTime, uReveal, uWind, uCell; uniform mediump float uGlow;
uniform vec4 uCursor; uniform vec4 uRipple[6]; uniform vec4 uEye[4]; uniform vec3 uGaze[4];
varying float vLum, vGlyph;
void main() {
  vec2 p = aPos; float lum = aCell.x, region = aCell.y, w = aCell.z, t = uTime;
  bool eye = region > 9.5; float give = 0.55, shine = 0.0;

  // falling into place, top to bottom
  float row = (p.y - 200.0) / 930.0;
  float lock = 0.6 + row * 3.9 + sin(p.x * 0.02 + p.y * 0.01) * 0.14 + (aSeed.x - 0.5) * 0.3;
  float k = clamp((uReveal - lock + 0.6 + aSeed.y * 0.6) / (0.6 + aSeed.y * 0.6), 0.0, 1.0);
  float inv = 1.0 - k;
  float glyphShift = 0.0;

  if (region > 3.5 && region < 4.5) {            // her hair: waves travel down the strands
    float s = floor(p.x / 13.0) * 0.8;
    float a = sin(p.y * 0.021 - t * 1.75 + s), b = sin(p.y * 0.043 - t * 2.8 + s * 1.6);
    float gust = 0.75 + 0.3 * sin(t * 0.41) + 0.2 * sin(t * 0.73 + 1.4);
    p.x += (a * 5.0 + b * 1.9 + sin(t * 0.33) * 2.5) * w * gust * uWind;
    p.y += cos(p.y * 0.021 - t * 1.75 + s) * 1.6 * w * uWind;
    lum += (a * 0.65 + b * 0.35) * 0.15 * (0.25 + w) * uWind; shine = max(a, 0.0) * w; give = 1.5;
  } else if (region > 2.5 && region < 3.5) {     // his hair: a light ruffle
    float a = sin(p.x * 0.035 - t * 1.5 + p.y * 0.03);
    p.x += a * 2.2 * w * uWind; p.y += cos(p.x * 0.03 - t * 1.3) * 0.9 * w * uWind;
    lum += a * 0.07 * uWind; give = 1.2;
  } else if (region > 4.5 && region < 5.5) {     // earrings swing from the ear
    p.x += sin(t * 1.9 + (p.x > 700.0 ? 0.0 : 1.0)) * 5.0 * w * uWind;
    lum += pow(max(sin(t * 1.3 + aSeed.x * 6.28), 0.0), 12.0) * 0.5; give = 1.0;
  } else if (region < 1.5) {
    p.y += sin(t * 1.05 + (p.x > 470.0 ? 0.9 : 0.0)) * 1.1 * smoothstep(620.0, 800.0, p.y) * uWind; give = 0.9;
  }

  if (eye) {
    int n = int(region - 9.5); vec4 e; vec3 g;
    if (n == 0) { e = uEye[0]; g = uGaze[0]; } else if (n == 1) { e = uEye[1]; g = uGaze[1]; }
    else if (n == 2) { e = uEye[2]; g = uGaze[2]; } else { e = uEye[3]; g = uGaze[3]; }
    // aEye = (u, v, upper lid, lower lid) around the line between the eye corners
    float s = 1.0 - aEye.x * aEye.x, top = aEye.z * s, bottom = -aEye.w * s;
    vec2 q = (aPos - (e.xy + g.xy)) / e.z;
    float iris = 1.0 - smoothstep(0.72, 1.05, length(q));
    float open = mix(0.84, 0.50, abs(aEye.x));
    open *= 1.0 - 0.45 * smoothstep(top - 4.0, top, aEye.y);
    lum = mix(open, 0.07 + 0.10 * smoothstep(0.3, 0.9, length(q)), iris);
    lum = mix(lum, 1.0, 1.0 - smoothstep(0.12, 0.42, length(q - vec2(-0.12, -0.32))));
    float lid = mix(top, bottom, g.z);
    if (aEye.y > lid) lum = mix(0.70, 0.56, abs(aEye.x));
    lum = mix(lum, 0.09, (1.0 - smoothstep(0.8, 2.8, abs(aEye.y - lid))));
    give = 0.2;
  } else if (region < 2.5 && region > 1.5) give = 0.35;

  lum += sin(t * (1.6 + aSeed.x * 2.8) + aSeed.y * 62.8) * 0.028 * step(0.12, lum);

  // the cursor parts the characters; ripples push outward
  vec2 d = p - uCursor.xy; float r = length(d) + 0.001, f = max(0.0, 1.0 - r / uCursor.z);
  f = f * f * (3.0 - 2.0 * f) * uCursor.w;
  p += (d / r + vec2(-d.y, d.x) / r * 0.25) * f * 17.0 * give; lum += f * 0.10 * give;
  for (int i = 0; i < 6; i++) {
    vec4 q = uRipple[i]; if (q.w <= 0.0) continue;
    vec2 c = p - q.xy; float l = length(c) + 0.001, b = max(0.0, 1.0 - abs(l - q.z) / 34.0);
    p += c / l * b * b * q.w * 11.0 * give; lum += b * b * q.w * 0.28;
  }

  if (k < 1.0) {
    p.y -= inv * inv * inv * (120.0 + aSeed.z * 240.0); p.x += inv * inv * (aSeed.x - 0.5) * 60.0;
    lum = max(lum, 0.45) * smoothstep(0.0, 0.25, k) * (0.4 + 0.6 * k);
    glyphShift = floor(mod(uTime * 14.0 + aSeed.y * 10.0, 7.0)) - 3.0;
  } else lum += 0.28 * pow(max(0.0, 1.0 - (uReveal - lock) / 0.45), 2.0);

  lum = clamp(lum, 0.0, 1.0);
  vGlyph = lum < 0.035 ? 0.0 : clamp(floor(pow(lum, 0.9) * 18.0 + glyphShift + 0.35), 1.0, 18.0);
  vLum = 0.18 + lum * 1.0;
  gl_PointSize = uCell * uScale * uDpr * 1.24;
  if (uGlow > 0.5) {
    float g = lum * lum * 0.95 + lum * 0.2 + shine * lum * 0.5;
    vLum = g; gl_PointSize *= 2.0;
    if (g < 0.02) vGlyph = 0.0;
  }
  vec2 s2 = (uOffset + p * uScale) / uView * 2.0 - 1.0;
  gl_Position = vGlyph < 0.5 ? vec4(3.0, 3.0, 0.0, 1.0) : vec4(s2.x, -s2.y, 0.0, 1.0);
}`;
const FRAGMENT = `
precision mediump float;
uniform sampler2D uAtlas; uniform float uGlow; varying float vLum, vGlyph;
void main() {
  if (uGlow > 0.5) {
    float d = length(gl_PointCoord - 0.5) * 2.0, a = max(0.0, 1.0 - d);
    gl_FragColor = vec4(vec3(0.90, 0.95, 1.0) * a * a * vLum * 0.13, 0.0); return;
  }
  float n = floor(vGlyph + 0.5);
  vec2 uv = (vec2(mod(n, 8.0), floor(n / 8.0)) + gl_PointCoord) / vec2(8.0, 4.0);
  float a = texture2D(uAtlas, uv, -0.6).r;
  gl_FragColor = vec4(min(vec3(1.0), vec3(0.965, 0.985, 1.0) * vLum * a * 1.25), a);
}`;

function start() {
  const program = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]]) {
    const sh = gl.createShader(type); gl.shaderSource(sh, src); gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh));
    gl.attachShader(program, sh);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  const U = name => gl.getUniformLocation(program, name);
  const u = Object.fromEntries(['uView','uOffset','uScale','uDpr','uTime','uReveal','uWind','uGlow','uCell','uCursor','uRipple','uEye','uGaze'].map(n => [n, U(n)]));

  // ---- one point per character ----
  const bytes = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  const lum = bytes(D.lum), region = bytes(D.region), weight = bytes(D.weight);
  const hash = n => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
  const pts = [];
  for (let i = 0; i < region.length; i++) {
    if (!region[i]) continue;
    const x = D.x0 + (i % D.cols + .5) * D.cw, y = D.y0 + (Math.floor(i / D.cols) + .5) * D.ch;
    let eye = [0, 0, 0, 0];
    if (region[i] >= 10) {
      const e = D.eyes[region[i] - 10], mx = (e.a[0] + e.b[0]) / 2, my = (e.a[1] + e.b[1]) / 2;
      const h = Math.hypot(e.b[0] - e.a[0], e.b[1] - e.a[1]) / 2, dx = (e.b[0] - e.a[0]) / 2 / h, dy = (e.b[1] - e.a[1]) / 2 / h;
      eye = [((x - mx) * dx + (y - my) * dy) / h, (x - mx) * dy - (y - my) * dx, e.up, e.down];
    }
    pts.push(x, y, lum[i] / 255, region[i], weight[i] / 255, 0, hash(i * 1.13), hash(i * 2.71 + 5), hash(i * 4.37 + 9), ...eye);
  }
  const STRIDE = 13, count = pts.length / STRIDE;
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(pts), gl.STATIC_DRAW);
  [['aPos', 2, 0], ['aCell', 4, 2], ['aSeed', 3, 6], ['aEye', 4, 9]].forEach(([n, size, at]) => {
    const l = gl.getAttribLocation(program, n);
    gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, size, gl.FLOAT, false, STRIDE * 4, at * 4);
  });

  // ---- the characters themselves, drawn once ----
  const atlas = document.createElement('canvas'); atlas.width = 512; atlas.height = 256;
  const a = atlas.getContext('2d');
  a.fillStyle = '#000'; a.fillRect(0, 0, 512, 256); a.fillStyle = '#fff';
  a.font = '600 54px Menlo, Consolas, "DejaVu Sans Mono", "Liberation Mono", monospace';
  a.textAlign = 'center'; a.textBaseline = 'middle';
  [...D.ramp].forEach((c, i) => a.fillText(c, i % 8 * 64 + 32, Math.floor(i / 8) * 64 + 34));
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, atlas);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.enable(gl.BLEND); gl.clearColor(0, 0, 0, 1);
  gl.uniform1f(u.uCell, D.ch); gl.uniform1f(u.uWind, still ? 0 : WIND);
  gl.uniform4fv(u.uEye, D.eyes.flatMap(e => [e.iris[0], e.iris[1], e.r, 0]));

  // ---- state ----
  let vw, vh, dpr, clock = still ? 20 : 0, last = 0, close = 0, wantClose = null, closeFrom = 0, closeAt = 0;
  const cam = { s: 1, x: 0, y: 0 };
  const cur = { x: 0, y: 0, tx: 0, ty: 0, on: false, power: 0, idle: 9, sinceRipple: 9 };
  const ripples = [];
  const people = [{ next: 6.2, at: -9, gx: 0, gy: 0, ix: 0, iy: 0, wait: 2 }, { next: 7.9, at: -9, gx: 0, gy: 0, ix: 0, iy: 0, wait: 3 }];
  const middle = [0, 1].map(w => { const es = D.eyes.filter(e => e.who === w); return [(es[0].iris[0] + es[1].iris[0]) / 2, (es[0].iris[1] + es[1].iris[1]) / 2]; });

  function resize() {
    vw = innerWidth; vh = innerHeight; dpr = Math.min(devicePixelRatio || 1, 2.5);
    canvas.width = Math.round(vw * dpr); canvas.height = Math.round(vh * dpr);
    gl.viewport(0, 0, canvas.width, canvas.height);
  }
  function camera() {
    const s0 = Math.min(vw / WHOLE.w, vh * .97 / (WHOLE.bottom - WHOLE.top));
    const s1 = Math.max(s0 * 1.15, Math.min(vw / FACES.w, vh / FACES.h));
    const target = wantClose === null ? ease((clock - REVEAL - HOLD) / ZOOM) : closeFrom + ((wantClose ? 1 : 0) - closeFrom) * ease((clock - closeAt) / 1.8);
    close = still && wantClose === null ? 0 : target;
    const live = still ? 0 : close, t = clock;
    cam.s = s0 * Math.pow(s1 / s0, close) * (1 + live * Math.sin(t * .34) * .02);
    const fx = FACES.x + live * Math.sin(t * .23) * 7, fy = FACES.y + live * Math.cos(t * .29) * 4;
    const h = (WHOLE.bottom - WHOLE.top) * s0, y0 = Math.max(vh - h, (vh - h) * .5) - WHOLE.top * s0;
    const slack = vh - h > vh * .1 ? (vh - h) / 2 : 0;
    // move the point that stays centred, so the zoom path is a straight glide
    const cx = WHOLE.x + (fx - WHOLE.x) * close, cy0 = (vh / 2 - (y0 - slack)) / s0, cy = cy0 + (fy - cy0) * close;
    cam.x = vw / 2 - cx * cam.s; cam.y = vh / 2 - cy * cam.s;
  }
  function eyes(dt) {
    const out = [];
    const looking = cur.on && cur.idle < 4;
    people.forEach((p, w) => {
      if (clock > p.next) { p.at = clock; p.next = clock + (Math.random() < .16 ? .34 : 2.6 + Math.random() * 4); }
      const b = clock - p.at;
      const blink = still || b < 0 || b > .3 ? 0 : b < .09 ? ease(b / .09) : b < .135 ? 1 : 1 - ease((b - .135) / .165);
      p.wait -= dt;
      if (p.wait < 0) {          // idle glances: now and then they look at each other
        const each = Math.random() < .35;
        p.ix = each ? (w ? -1 : 1) : (Math.random() - .5) * .9; p.iy = each ? (w ? -.3 : .5) : (Math.random() - .5) * .5;
        p.wait = 1.6 + Math.random() * 2.6;
        if (Math.random() < .45) { p.ix = p.iy = 0; }
      }
      const tx = still ? 0 : looking ? Math.atan((cur.x - middle[w][0]) / 130) / 1.57 : p.ix;
      const ty = still ? 0 : looking ? Math.atan((cur.y - middle[w][1]) / 130) / 1.57 : p.iy;
      const k = 1 - Math.exp(-dt * 7); p.gx += (tx - p.gx) * k; p.gy += (ty - p.gy) * k;
      const reach = w ? [5, 2] : [7.5, 2.4];
      const g = [p.gx * reach[0], p.gy * reach[1], force.blink ?? blink]; out.push(...g, ...g);
    });
    gl.uniform3fv(u.uGaze, out);
  }
  const force = {};
  function draw(dt) {
    camera();
    const k = 1 - Math.exp(-dt * 11);
    cur.idle += dt; cur.sinceRipple += dt;
    const px = (cur.tx - cam.x) / cam.s, py = (cur.ty - cam.y) / cam.s;
    const speed = Math.hypot(px - cur.x, py - cur.y);
    if (cur.power < .02) { cur.x = px; cur.y = py; } else { cur.x += (px - cur.x) * k; cur.y += (py - cur.y) * k; }
    cur.power += ((cur.on && !still ? 1 : 0) - cur.power) * (1 - Math.exp(-dt * 4));
    if (cur.on && speed > 60 && cur.sinceRipple > .5) ripple(px, py, .4);
    const rs = new Float32Array(24);
    for (let i = ripples.length - 1; i >= 0; i--) { ripples[i].age += dt; if (ripples[i].age > 1.7) ripples.splice(i, 1); }
    ripples.forEach((r, i) => rs.set([r.x, r.y, r.age * 270, r.power * (1 - r.age / 1.7)], i * 4));
    gl.uniform4fv(u.uRipple, rs);
    gl.uniform4f(u.uCursor, cur.x, cur.y, 74, cur.power);
    eyes(dt);
    gl.uniform2f(u.uView, vw, vh); gl.uniform2f(u.uOffset, cam.x, cam.y);
    gl.uniform1f(u.uScale, cam.s); gl.uniform1f(u.uDpr, dpr);
    gl.uniform1f(u.uTime, still ? 0 : clock); gl.uniform1f(u.uReveal, clock);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_COLOR);
    gl.uniform1f(u.uGlow, 0); gl.drawArrays(gl.POINTS, 0, count);
    gl.uniform1f(u.uGlow, 1); gl.drawArrays(gl.POINTS, 0, count);
    viewButton.textContent = (wantClose ?? (clock > REVEAL + HOLD && !still)) ? 'Full view' : 'Close-up';
    controls.classList.toggle('idle', cur.idle > 3);
  }
  function ripple(x, y, power) { if (still) return; if (ripples.length > 5) ripples.shift(); ripples.push({ x, y, power, age: 0 }); cur.sinceRipple = 0; }

  let frozen = false;
  function frame(now) {
    const dt = Math.min(.05, (now - last) / 1000 || 0); last = now;
    if (!frozen) { clock += dt; draw(dt); }
    requestAnimationFrame(frame);
  }
  addEventListener('resize', resize);
  addEventListener('pointermove', e => { cur.tx = e.clientX; cur.ty = e.clientY; cur.on = true; cur.idle = 0; });
  document.addEventListener('pointerleave', () => { cur.on = false; });
  for (const n of ['pointerup', 'pointercancel']) addEventListener(n, e => { if (e.pointerType !== 'mouse') cur.on = false; });
  canvas.addEventListener('pointerdown', e => {
    cur.tx = e.clientX; cur.ty = e.clientY; cur.on = true; cur.idle = 0;
    ripple((e.clientX - cam.x) / cam.s, (e.clientY - cam.y) / cam.s, 1);
  });
  viewButton.addEventListener('click', () => {
    const now = wantClose ?? (clock > REVEAL + HOLD && !still);
    clock = Math.max(clock, REVEAL + .5); closeFrom = close; closeAt = still ? clock - 9 : clock; wantClose = !now; cur.idle = 0;
  });
  document.getElementById('replay').addEventListener('click', () => {
    if (still) return;
    clock = 0; wantClose = null; people[0].next = 6.2; people[1].next = 7.9; people.forEach(p => { p.at = -9; }); ripples.length = 0;
  });
  resize(); requestAnimationFrame(frame);
  // for checking single frames from the console
  window.portrait = { at(t, blink) { frozen = true; clock = t; force.blink = blink; draw(.016); }, look(x, y) { cur.tx = x; cur.ty = y; cur.on = true; cur.idle = 0; for (let i = 0; i < 90; i++) draw(.016); }, play() { frozen = false; force.blink = undefined; } };
}
if (gl) start(); else { document.getElementById('message').hidden = false; controls.hidden = true; }
}
