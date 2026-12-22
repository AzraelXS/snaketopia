/* Snaketopia: drawing, input, sound and menus. The rules live in sim.js. */
{
const $ = id => document.getElementById(id), { Sim, clamp } = Snaketopia;
const calm = matchMedia('(prefers-reduced-motion:reduce)').matches, touchy = matchMedia('(pointer:coarse)').matches;
const store = { get(k, d) { try { return JSON.parse(localStorage.getItem('snaketopia.' + k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem('snaketopia.' + k, JSON.stringify(v)); } catch {} } };

// Each skin is a repeating run of band colours.
const SKINS = [
  ['#f0473e', '#f0473e', '#f0473e', '#fff3d6'], ['#2166d1', '#2166d1', '#7fd4ff', '#7fd4ff'],
  ['#7a35c4', '#7a35c4', '#7a35c4', '#ffb3e6'], ['#128a4b', '#128a4b', '#c9f05a', '#128a4b'],
  ['#ff5fa8', '#ff5fa8', '#ffffff', '#ffffff'], ['#1d2b3a', '#1d2b3a', '#1d2b3a', '#ffd83d'],
  ['#f0473e', '#ff9a2e', '#ffe14d', '#2fb866', '#2b7de0', '#8a45d6'], ['#0b8f94', '#0b8f94', '#ff7a4d', '#0b8f94'],
];
const lin = h => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; };
const SK = SKINS.map(s => s.map(lin)), CANDY = ['#e0214f', '#2468dd', '#7a2fc9', '#ffffff', '#0d9a63'].map(lin);

/* ---------- world ---------- */
const canvas = $('view'), gl = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
let dpr = Math.min(devicePixelRatio || 1, 2); gl.setPixelRatio(dpr);
gl.shadowMap.enabled = true; gl.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene(); scene.background = new THREE.Color('#129c9c'); scene.fog = new THREE.Fog('#129c9c', 90, 190);
const cam = new THREE.PerspectiveCamera(46, 1, 1, 400);
scene.add(new THREE.HemisphereLight('#fff6e0', '#d99b5e', 2.1));
const sun = new THREE.DirectionalLight('#fff0cf', 2.6); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.05;
scene.add(sun, sun.target);
const R = 75, M = (c, o) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.85, ...o });

function sandTexture() {
  const c = document.createElement('canvas'), n = c.width = c.height = 512, g = c.getContext('2d');
  g.fillStyle = '#f7cf8b'; g.fillRect(0, 0, n, n); g.lineCap = 'round';
  for (let i = 0; i < 16; i++) { // wind ripples; the wave has whole periods so the tile repeats
    const y0 = (i + 0.5) * n / 16; g.strokeStyle = i % 2 ? '#f2c57c' : '#fbd99c'; g.lineWidth = i % 3 ? 7 : 11; g.beginPath();
    for (let x = -10; x <= n + 10; x += 8) { const y = y0 + Math.sin(x / n * Math.PI * 4 + i * 0.4) * 9; x < 0 ? g.moveTo(x, y) : g.lineTo(x, y); } g.stroke();
  }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(7, 7); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
function disc(r, y, mat) { const m = new THREE.Mesh(new THREE.CircleGeometry(r, 96), mat); m.rotation.x = -Math.PI / 2; m.position.y = y; m.receiveShadow = true; scene.add(m); return m; }
disc(400, -1.6, new THREE.MeshBasicMaterial({ color: '#129c9c' }));
disc(R + 22, -1.2, new THREE.MeshBasicMaterial({ color: '#3dbdb2' }));
const foam = disc(R + 16.5, -0.9, new THREE.MeshBasicMaterial({ color: '#d8f5e4' }));
disc(R + 15, -0.4, M('#efb970'));
disc(R + 0.5, 0, M('#ffffff', { map: sandTexture() }));

const D = new THREE.Object3D();
function scatterMesh(geo, mat, places) {
  const m = new THREE.InstancedMesh(geo, mat, places.length); m.castShadow = true; m.receiveShadow = true;
  places.forEach((p, i) => { D.position.set(p[0], p[1], p[2]); D.rotation.set(p[3] || 0, p[4] || 0, p[5] || 0, 'YXZ'); D.scale.set(p[6] || 1, p[7] || p[6] || 1, p[8] || p[6] || 1); D.updateMatrix(); m.setMatrixAt(i, D.matrix); });
  m.frustumCulled = false; scene.add(m);
}
{ // the rim and its scenery
  let sd = 7; const rnd = () => (sd = sd * 16807 % 2147483647) / 2147483647;
  const stones = [], trunks = [], fronds = [], nuts = [], cact = [], arms = [];
  for (let i = 0; i < 110; i++) { const a = i / 110 * Math.PI * 2; stones.push([Math.cos(a) * (R + 1.8), 0.3, Math.sin(a) * (R + 1.8), rnd() * 0.3, rnd() * 6, 0, 2 + rnd() * 0.5, 1.2 + rnd() * 0.9, 1.7]); }
  for (let i = 0; i < 34; i++) {
    const a = (i + rnd() * 0.6) / 34 * Math.PI * 2, d = R + 7 + rnd() * 5, x = Math.cos(a) * d, z = Math.sin(a) * d;
    if (i % 3) {
      const h = 7 + rnd() * 3, bx = rnd() - 0.5, bz = rnd() - 0.5;
      for (let k = 0; k < 6; k++) { const t = k / 6; trunks.push([x + bx * t * t * 5, h * (t + 0.08), z + bz * t * t * 5, bz * t * 0.7, 0, -bx * t * 0.7, 1 - t * 0.35, h / 6, 1 - t * 0.35]); }
      const tx = x + bx * 5, tz = z + bz * 5, ph = rnd() * 6;
      for (let k = 0; k < 8; k++) { const f = ph + k / 8 * Math.PI * 2; fronds.push([tx + Math.sin(f) * 2.2, h + 0.35, tz + Math.cos(f) * 2.2, 0.35, f, 0, 0.75, 0.16, 2.7]); }
      for (let k = 0; k < 3; k++) nuts.push([tx + Math.sin(ph + k * 2) * 0.6, h - 0.2, tz + Math.cos(ph + k * 2) * 0.6, 0, 0, 0, 0.5]);
    } else {
      const s = 1 + rnd() * 0.5, f = rnd() * 6; cact.push([x, 2.2 * s, z, 0, f, 0, s]);
      for (const q of [-1, 1]) { const ax = Math.cos(f) * 1.5 * s * q, az = -Math.sin(f) * 1.5 * s * q; arms.push([x + ax, (q > 0 ? 3 : 2.4) * s, z + az, 0, 0, 0, s]); arms.push([x + ax * 0.6, (q > 0 ? 2.3 : 1.7) * s, z + az * 0.6, 0, f, Math.PI / 2, s * 0.9]); }
    }
  }
  scatterMesh(new THREE.DodecahedronGeometry(1, 0), M('#d9824a', { flatShading: true }), stones);
  scatterMesh(new THREE.CylinderGeometry(0.42, 0.55, 1.06, 9), M('#a5673a'), trunks);
  scatterMesh(new THREE.SphereGeometry(1, 10, 6), M('#1f8f4e'), fronds);
  scatterMesh(new THREE.SphereGeometry(1, 8, 6), M('#5e3519'), nuts);
  scatterMesh(new THREE.CapsuleGeometry(0.85, 3, 4, 10), M('#2f9a5a'), cact);
  scatterMesh(new THREE.CapsuleGeometry(0.42, 1, 4, 8), M('#2f9a5a'), arms);
}

/* ---------- things that move, all instanced ---------- */
function pool(geo, mat, max, shadow) {
  const m = new THREE.InstancedMesh(geo, mat, max); m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(max * 3).fill(1), 3);
  m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.frustumCulled = false; m.castShadow = shadow; m.count = 0; scene.add(m);
  const a = m.instanceMatrix.array, c = m.instanceColor.array; let n = 0;
  return { m, begin() { n = 0; }, end() { m.count = n; m.instanceMatrix.needsUpdate = m.instanceColor.needsUpdate = true; },
    // yaw turns local +x toward the snake's heading
    put(x, y, z, sx, sy, sz, yaw, col, k = 1) { if (n >= max) return; const o = n * 16, i = n * 3, cs = Math.cos(yaw), sn = Math.sin(yaw);
      a[o] = cs * sx; a[o + 1] = 0; a[o + 2] = sn * sx; a[o + 3] = 0; a[o + 4] = 0; a[o + 5] = sy; a[o + 6] = 0; a[o + 7] = 0;
      a[o + 8] = -sn * sz; a[o + 9] = 0; a[o + 10] = cs * sz; a[o + 11] = 0; a[o + 12] = x; a[o + 13] = y; a[o + 14] = z; a[o + 15] = 1;
      c[i] = col[0] * k; c[i + 1] = col[1] * k; c[i + 2] = col[2] * k; n++; } };
}
const body = pool(new THREE.SphereGeometry(1, 16, 11), M('#ffffff', { roughness: 0.38 }), 7000, true);
const eyes = pool(new THREE.SphereGeometry(1, 12, 9), M('#ffffff', { roughness: 0.2 }), 160, false);
const tongues = pool(new THREE.BoxGeometry(1, 1, 1), M('#ffffff'), 80, false);
const bits = pool(new THREE.IcosahedronGeometry(1, 1), M('#ffffff', { roughness: 0.3, emissive: '#ffffff', emissiveIntensity: 0.06 }), 2700, true);
const bubbleGeo = new THREE.SphereGeometry(1, 24, 16), bubbleMat = new THREE.MeshStandardMaterial({ color: '#dffcff', transparent: true, opacity: 0.35, roughness: 0.1, depthWrite: false });
const bubbles = Array.from({ length: 12 }, () => { const b = new THREE.Mesh(bubbleGeo, bubbleMat); scene.add(b); return b; });
const WHITE = [1, 1, 1], INK = lin('#14202b'), PINK = lin('#e0214f');

function drawSnake(s, t) {
  const cols = SK[s.skin], n = s.seg.length, r = s.r, glow = s.boosting ? 1.25 + Math.sin(t * 25) * 0.2 : 1;
  for (let i = n - 1; i > 0; i--) {
    const q = s.seg[i], back = s.len - i, k = r * clamp(0.35 + back * 0.09, 0.2, 1) * Math.min(1, back + 0.2);
    body.put(q[0], q[2] + k * 0.95, q[1], k, k * 0.95, k, 0, cols[Math.floor(i / 2) % cols.length], glow);
  }
  const a = s.a, c = Math.cos(a), z = Math.sin(a), y = s.h + r, hr = r * 1.2;
  body.put(s.x, y, s.z, hr * 1.12, hr * 0.95, hr, a, cols[0], glow);
  for (const e of [-1, 1]) {
    const ex = s.x + c * hr * 0.55 - z * hr * 0.5 * e, ez = s.z + z * hr * 0.55 + c * hr * 0.5 * e, ey = y + hr * 0.6, look = s.out.angle;
    eyes.put(ex, ey, ez, hr * 0.4, hr * 0.4, hr * 0.4, 0, WHITE);
    eyes.put(ex + Math.cos(look) * hr * 0.2, ey + hr * 0.17, ez + Math.sin(look) * hr * 0.2, hr * 0.23, hr * 0.23, hr * 0.23, 0, INK);
  }
  const flick = Math.max(0, Math.sin(t * 2.2 + s.id * 1.7) - 0.6) * 2.5;
  if (flick > 0) tongues.put(s.x + c * hr * (1 + flick * 0.4), y - hr * 0.25, s.z + z * hr * (1 + flick * 0.4), hr * flick * 0.9, 0.06, hr * 0.16, a, PINK);
}

/* ---------- sound ---------- */
let ac = null, muted = store.get('mute', false);
function tone(f, to, len, vol = 0.12, type = 'triangle', at = 0) {
  if (muted || !ac) return; const t = ac.currentTime + at, o = ac.createOscillator(), g = ac.createGain();
  o.type = type; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(to, t + len);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + len); o.connect(g).connect(ac.destination); o.start(t); o.stop(t + len);
}
function wake() { try { ac = ac || new (window.AudioContext || webkitAudioContext)(); ac.resume(); } catch {} }

/* ---------- input ---------- */
const keys = new Set(), ptr = { x: 0, y: 0, live: false, down: false, stick: null, id: null }; let zoomBtn = false, usingKeys = false;
const DIRS = { ArrowUp: [0, -1], KeyW: [0, -1], ArrowDown: [0, 1], KeyS: [0, 1], ArrowLeft: [-1, 0], KeyA: [-1, 0], ArrowRight: [1, 0], KeyD: [1, 0] };
addEventListener('keydown', e => {
  if (e.target.id === 'name') { if (e.code === 'Enter') $('go').click(); return; }
  if (state === 'play' && (DIRS[e.code] || e.code === 'Space')) { e.preventDefault(); keys.add(e.code); if (DIRS[e.code]) usingKeys = true; }
  if ((e.code === 'KeyP' || e.code === 'Escape') && !e.repeat) togglePause();
});
addEventListener('keyup', e => keys.delete(e.code));
const REACH = 56; // how far the knob travels from the middle of the stick
canvas.addEventListener('pointerdown', e => {
  if (e.pointerType === 'mouse') ptr.down = true;
  else if (ptr.id === null && state === 'play') { ptr.id = e.pointerId; try { canvas.setPointerCapture(e.pointerId); } catch {} ptr.stick = { ox: e.clientX, oy: e.clientY, dx: 0, dy: 0 }; showStick(); }
  usingKeys = false;
});
addEventListener('pointermove', e => {
  if (e.pointerType === 'mouse') { if (Math.hypot(e.clientX - ptr.x, e.clientY - ptr.y) > 2) usingKeys = false; ptr.x = e.clientX; ptr.y = e.clientY; ptr.live = true; }
  else if (e.pointerId === ptr.id && ptr.stick) { // a thumbstick that appears wherever you touch and follows a long drag
    const k = ptr.stick; k.dx = e.clientX - k.ox; k.dy = e.clientY - k.oy; const d = Math.hypot(k.dx, k.dy);
    if (d > REACH) { const f = 1 - REACH / d; k.ox += k.dx * f; k.oy += k.dy * f; k.dx -= k.dx * f; k.dy -= k.dy * f; }
    showStick();
  }
});
const lift = e => { if (e.pointerType === 'mouse') ptr.down = false; if (e.pointerId === ptr.id) dropStick(); };
addEventListener('pointerup', lift); addEventListener('pointercancel', lift); canvas.addEventListener('lostpointercapture', lift);
function dropStick() { ptr.id = null; ptr.stick = null; showStick(); }
function showStick() { // drawn where the thumb first lands; the knob shows how hard you're pushing
  const el = $('stick'), k = ptr.stick; el.hidden = !k; if (!k) return;
  el.style.transform = `translate(${k.ox}px,${k.oy}px)`; el.firstElementChild.style.transform = `translate(${k.dx}px,${k.dy}px)`;
}
$('zoom').addEventListener('pointerdown', e => { e.preventDefault(); zoomBtn = true; });
for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) $('zoom').addEventListener(ev, () => zoomBtn = false);
addEventListener('contextmenu', e => e.target.id !== 'name' && e.preventDefault());
const ray = new THREE.Raycaster(), ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), hit = new THREE.Vector3(), ndc = new THREE.Vector2();
function steer(p) {
  let x = 0, z = 0;
  for (const k of keys) if (DIRS[k]) { x += DIRS[k][0]; z += DIRS[k][1]; }
  if (x || z) p.out.angle = Math.atan2(z, x);
  else if (ptr.stick) { if (Math.hypot(ptr.stick.dx, ptr.stick.dy) > 8) p.out.angle = Math.atan2(ptr.stick.dy, ptr.stick.dx); }
  else if (ptr.live && !usingKeys) {
    ndc.set(ptr.x / innerWidth * 2 - 1, 1 - ptr.y / innerHeight * 2); ray.setFromCamera(ndc, cam);
    if (ray.ray.intersectPlane(ground, hit) && Math.hypot(hit.x - p.x, hit.z - p.z) > 1) p.out.angle = Math.atan2(hit.z - p.z, hit.x - p.x);
  }
  p.out.boost = ptr.down || zoomBtn || keys.has('Space');
}

/* ---------- game flow ---------- */
let state = 'menu', skin = clamp(store.get('skin', 6) | 0, 0, 7), level = store.get('level', 'playful'), best = store.get('best', 0) || 0;
if (!Snaketopia.LEVELS[level]) level = 'playful';
let sim = new Sim({ level: 'playful' }), focus = { x: 0, z: 0 }, dist = 46, shake = 0, toastT = 0, eatN = 0, eatAt = 0, overAt = 0;
const HOW = touchy ? 'Drag anywhere to steer. Hold Zoom to go fast, but it uses up your tail. Crossing your own body is safe.' : 'Mouse or arrow keys to steer. Hold click or space to zoom, but it uses up your tail. Crossing your own body is safe.';
$('how').textContent = HOW;
$('skins').innerHTML = SKINS.map((s, i) => `<button data-i="${i}" aria-label="Snake pattern ${i + 1}" style="background-image:repeating-linear-gradient(100deg,${s.map((c, k) => `${c} ${k * 11}px ${(k + 1) * 11}px`).join()})"></button>`).join('');
$('levels').innerHTML = [['sleepy', 'Sleepy'], ['playful', 'Playful'], ['sneaky', 'Sneaky']].map(l => `<button data-l="${l[0]}">${l[1]}</button>`).join('');
function picks() {
  for (const b of $('skins').children) b.setAttribute('aria-pressed', b.dataset.i == skin);
  for (const b of $('levels').children) b.setAttribute('aria-pressed', b.dataset.l === level);
  $('mute').textContent = muted ? 'Sound off' : 'Sound on';
}
$('skins').onclick = e => { const b = e.target.closest('button'); if (b) { skin = +b.dataset.i; store.set('skin', skin); picks(); } };
$('levels').onclick = e => { const b = e.target.closest('button'); if (b) { level = b.dataset.l; store.set('level', level); picks(); } };
$('mute').onclick = () => { muted = !muted; store.set('mute', muted); wake(); picks(); $('mute').blur(); };
$('pause').onclick = () => togglePause();
$('go').onclick = () => { wake(); if (state === 'pause') togglePause(); else if (performance.now() - overAt > 400) LAN ? join() : start(); };
$('solo').onclick = () => { wake(); if (state === 'pause') leave(); else start(); };
picks();
function show(menu) { $('menu').hidden = !menu; $('pause').hidden = state !== 'play'; $('hud').hidden = state === 'menu'; if (menu && !LAN) $('go').focus({ preventScroll: true }); else document.activeElement?.blur(); }
function start() {
  if (sim.remote) sim.leave();
  sim = new Sim({ level, player: { skin } }); state = 'play'; keys.clear(); ptr.down = zoomBtn = false; dropStick(); ptr.live = false;
  sim.player.kills = 0; focus = { x: sim.player.x, z: sim.player.z }; show(false); toast('Bubble on! Go go go!'); tone(330, 660, 0.25);
}

/* playing together: only when the page came from server/server.js, which sets window.LAN */
const LAN = !!window.LAN; let joining = null, myId = store.get('id', '');
if (!myId) { myId = Array.from(crypto.getRandomValues(new Uint32Array(4)), n => n.toString(36)).join(''); store.set('id', myId); }
function join() {
  if (joining) return;
  const name = $('name').value.trim(), who = { id: myId, name, skin, level }; store.set('name', name);
  if (sim.remote && !sim.quit && sim.ready) return sim.again(who);
  $('go').textContent = 'Joining...';
  joining = new Snaketopia.Remote(who, { ready: arrive, fail(why) { joining = null; if (!sim.remote || sim.quit) home(why); } });
}
function arrive(r) { // the whole island just came in: on joining, on playing again, and after a dropped connection
  joining = null; sim = r; const p = r.player;
  if (!p && state === 'over') return; // still looking on after a bonk
  if (!p) return home('Your snake wandered off while you were away.');
  focus = { x: p.x, z: p.z }; if (state === 'play' || state === 'pause') return;
  state = 'play'; keys.clear(); ptr.down = zoomBtn = false; dropStick(); ptr.live = false; show(false); toast('Bubble on! Go go go!'); tone(330, 660, 0.25);
}
function leave() { sim.leave(); home('Eat bits. Grow long. Let the other snakes bonk into you, then gobble up the trail.'); }
function home(msg) {
  if (sim.remote) { sim.leave(); sim = new Sim({ level: 'playful' }); }
  state = 'menu'; dropStick(); $('title').textContent = 'Snaketopia'; $('msg').textContent = msg; $('setup').hidden = false; buttons(); show(true);
}
function buttons() { // what the two menu buttons say
  const rest = state === 'pause';
  $('go').textContent = rest ? 'Keep going' : LAN ? 'Play together' : state === 'over' ? 'Play again' : 'Play';
  $('solo').hidden = !(rest ? sim.remote : LAN); $('solo').textContent = rest ? 'Leave the island' : 'Play on my own';
  $('invite').hidden = !LAN || rest;
}
async function whosOn() {
  if (!LAN || state === 'play' || $('menu').hidden) return;
  try {
    const w = await (await fetch('/who')).json(), l = w.level[0].toUpperCase() + w.level.slice(1);
    $('who').textContent = w.names.length ? `On the island now: ${w.names.join(', ')} (${l} snakes).` : 'Nobody is on the island yet. The first one in picks how the snakes behave.';
  } catch { $('who').textContent = "Can't reach the island right now."; }
}
if (LAN) {
  $('name').hidden = false; $('name').value = store.get('name', ''); $('qr').src = '/qr.svg';
  fetch('/where').then(r => r.text()).then(u => $('url').textContent = u.replace(/^https?:\/\//, '')).catch(() => {});
  setInterval(whosOn, 3000); whosOn();
}
buttons();

function togglePause() {
  if (state === 'play') { state = 'pause'; keys.clear(); ptr.down = zoomBtn = false; dropStick(); $('title').textContent = 'Paused'; $('msg').textContent = sim.remote ? 'Your snake looks after itself for 45 seconds, then it leaves the island.' : 'Your snake is having a little rest.'; $('setup').hidden = true; if (sim.remote) sim.rest(true); buttons(); show(true); }
  else if (state === 'pause') { state = 'play'; if (sim.remote) sim.rest(false); show(false); }
}
addEventListener('blur', () => { keys.clear(); ptr.down = zoomBtn = false; if (state === 'play' && !sim.remote) togglePause(); });
document.addEventListener('visibilitychange', () => document.hidden && state === 'play' && togglePause());
function over(p, by) {
  const n = Math.floor(p.len), rec = n > best; if (rec) { best = n; store.set('best', best); }
  state = 'over'; overAt = performance.now(); dropStick(); $('title').textContent = 'Bonk!';
  $('msg').textContent = `${by ? `You bumped into ${by.name}.` : 'Your snake went home for a nap.'} You were ${n} long and ${p.kills} ${p.kills === 1 ? 'snake' : 'snakes'} bonked into you.${rec ? ' That is your longest yet.' : ''}`;
  $('setup').hidden = false; buttons(); show(true); whosOn();
}
function toast(s) { $('toast').textContent = s; $('toast').classList.add('on'); toastT = 2; }
function events() {
  const p = sim.player;
  for (const e of sim.events) {
    if (e.type === 'eat' && e.snake === p) { const now = performance.now(); eatN = now - eatAt < 500 ? Math.min(eatN + 1, 14) : 0; if (now - eatAt > 45 || !eatN) { const f = 420 * Math.pow(2, eatN / 12); tone(f, f * 1.3, 0.07, 0.07); } eatAt = now; }
    if (e.type === 'die') {
      if (e.snake === p) { tone(300, 70, 0.5, 0.2, 'sawtooth'); shake = 1; if (state === 'play' || state === 'pause') over(p, e.by); }
      else if (e.by === p && p) { toast(`${e.snake.name} bonked into you!`); [523, 659, 784].forEach((f, i) => tone(f, f, 0.14, 0.12, 'triangle', i * 0.07)); shake = 0.4; }
      else if (sim.remote && !e.snake.bot) toast(e.by ? `${e.snake.name} bonked into ${e.by.name}!` : `${e.snake.name} left`);
    }
    if (e.type === 'join') { toast(`${e.snake.name} is here!`); tone(440, 880, 0.2); }
  }
  sim.events.length = 0;
}

const esc = s => s.replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);

/* ---------- drawing ---------- */
const tags = new Map(), v3 = new THREE.Vector3();
function drawTags() {
  const seen = new Set();
  for (const s of sim.snakes) {
    if (s === sim.player) continue; seen.add(s.id); let el = tags.get(s.id);
    if (!el) { el = document.createElement('span'); el.textContent = s.name; if (!s.bot) el.className = 'pal'; $('tags').append(el); tags.set(s.id, el); }
    v3.set(s.x, s.h + s.r * 3, s.z).project(cam);
    const on = Math.abs(v3.x) < 1.1 && Math.abs(v3.y) < 1.1 && v3.z < 1 && state === 'play', far = !on && !s.bot && state === 'play'; el.style.display = on || far ? '' : 'none';
    if (on) el.style.transform = `translate(${((v3.x + 1) / 2 * innerWidth).toFixed(1)}px,${((1 - v3.y) / 2 * innerHeight - 16).toFixed(1)}px) translateX(-50%)`;
    if (far) { // a friend who is out of view: their name waits at the edge of the screen, on the side they're on
      const dx = s.x - focus.x, dz = s.z - focus.z, w = innerWidth / 2 - 60, h = innerHeight / 2 - 40, k = Math.min(w / Math.abs(dx || 1e-6), h / Math.abs(dz || 1e-6));
      el.style.transform = `translate(${(innerWidth / 2 + dx * k).toFixed(1)}px,${(innerHeight / 2 + dz * k - 10).toFixed(1)}px) translateX(-50%)`;
    }
  }
  for (const [id, el] of tags) if (!seen.has(id)) { el.remove(); tags.delete(id); }
}
let hudT = 0;
function hud(dt) {
  if (toastT > 0 && (toastT -= dt) <= 0) $('toast').classList.remove('on');
  if ((hudT -= dt) > 0 || state !== 'play' || !sim.player) return; hudT = 0.2; const p = sim.player;
  $('size').textContent = Math.floor(p.len); $('stats').textContent = `Bonks ${p.kills}   Longest ${Math.max(best, Math.floor(p.len))}`;
  const rank = [...sim.snakes].sort((a, b) => b.len - a.len), n = innerWidth < 520 ? 3 : 5, rows = rank.slice(0, n); if (!rows.includes(p)) rows[n - 1] = p;
  $('top').innerHTML = rows.map(s => `<li class="${s === p ? 'me' : s.bot ? '' : 'pal'}"><span>${rank.indexOf(s) + 1}. ${esc(s.name)}</span><span>${Math.floor(s.len)}</span></li>`).join('');
}
function size() { gl.setSize(innerWidth, innerHeight, false); cam.aspect = innerWidth / innerHeight; cam.updateProjectionMatrix(); }
addEventListener('resize', size); size();

function draw(dt, t) {
  const p = sim.player, live = p && p.alive;
  if (live) { focus.x = p.x; focus.z = p.z; }
  else if (!p) { focus.x = Math.cos(t * 0.06) * 34; focus.z = Math.sin(t * 0.06) * 34; }
  const tall = clamp(1.25 / cam.aspect, 1, 1.45), want = (p ? 27 + Math.min(p.r, 2.2) * 9 : 50) * tall; dist += (want - dist) * Math.min(1, dt * 2);
  shake = Math.max(0, shake - dt * 2); const j = calm ? 0 : shake * shake * 0.8;
  cam.position.set(focus.x + Math.sin(t * 61) * j, dist * 0.86, focus.z + dist * 0.52 + Math.cos(t * 53) * j); cam.lookAt(focus.x, 0, focus.z);
  sun.target.position.set(focus.x, 0, focus.z); sun.position.set(focus.x - 28, 48, focus.z - 22);
  const sc = sun.shadow.camera, e = dist * 1.05; if (Math.abs(sc.right - e) > 1) { sc.left = sc.bottom = -e; sc.right = sc.top = e; sc.near = 1; sc.far = 160; sc.updateProjectionMatrix(); }
  if (!calm) foam.scale.setScalar(1 + Math.sin(t * 0.9) * 0.008);
  body.begin(); eyes.begin(); tongues.begin(); bits.begin();
  for (const s of sim.snakes) drawSnake(s, t);
  const far = dist * 1.7;
  for (const f of sim.bits) {
    if (Math.abs(f.x - focus.x) > far || Math.abs(f.z - focus.z) > far) continue;
    const age = sim.time - f.t, pop = age < 0.4 ? Math.sin(age / 0.4 * Math.PI) * 1.6 : 0, fade = f.big ? clamp((50 - age) / 3, 0, 1) : 1;
    const k = (f.big ? 0.5 : f.v < 0.5 ? 0.28 : 0.34) * Math.min(1, age * 5 + 0.2) * fade, sk = f.c >= 10 && SK[f.c - 10];
    bits.put(f.x, k + 0.12 + pop + (calm ? 0 : Math.sin(t * 3 + f.ph) * 0.1), f.z, k, k, k, f.ph, sk ? sk[Math.floor(f.ph * 9) % sk.length] : CANDY[f.c]);
  }
  body.end(); eyes.end(); tongues.end(); bits.end();
  const safe = sim.snakes.filter(s => !s.bot && s.age < 3); // new players can't bonk yet
  bubbles.forEach((b, i) => { const s = safe[i]; b.visible = !!s; if (s) { b.position.set(s.x, s.r, s.z); b.scale.setScalar(s.r * 2.4 * (s.age > 2.2 ? 1 + Math.sin(t * 30) * 0.08 : 1)); } });
  drawTags(); gl.render(scene, cam);
}

let last = 0, slow = 0, frames = 0;
function tick(dt, t) {
  if (state !== 'pause' || sim.remote) { // the shared island never waits
    if (state === 'play' && sim.player?.alive) steer(sim.player);
    const n = Math.max(1, Math.ceil(dt * 60 - 0.05)); for (let i = 0; i < n; i++) sim.step(dt / n);
    events();
  }
  hud(dt); draw(dt, t);
}
function frame(ms) {
  requestAnimationFrame(frame); const raw = (ms - last) / 1000, dt = clamp(raw, 0.001, 0.05); last = ms;
  // slower machine? soften the picture before the game gets choppy
  if (raw < 0.5) { slow += raw; if (++frames === 90) { if (slow / 90 > 0.024) { if (dpr > 1) { dpr = Math.max(1, dpr * 0.75); gl.setPixelRatio(dpr); size(); } else if (sun.shadow.mapSize.x > 1024) { sun.shadow.mapSize.set(1024, 1024); sun.shadow.map?.dispose(); sun.shadow.map = null; } else sun.castShadow = false; } slow = frames = 0; } }
  tick(dt, ms / 1000);
}
window.__snake = { tick, start, get sim() { return sim; }, get state() { return state; } };
if (!window.__hold) requestAnimationFrame(frame);
}
