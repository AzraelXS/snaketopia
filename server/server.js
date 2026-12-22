// Snaketopia server: serves the game, and runs one island that everyone shares.
// The rules (../sim.js) run here, so all players see the same bonks. Players send where they want to
// go; 30 times a second they get back where every snake is, and which bits came and went.
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path');
const { WebSocketServer } = require('ws'), qrcode = require('qrcode-generator');
const { Sim, LEVELS, scripted } = require('../sim.js');

const PORT = +process.env.PORT || 8090;
const PUBLIC = process.env.PUBLIC_URL || '';  // set this if people should join by a name instead of the IP
const MAX = 12;                               // players at once
const AWAY = 45;                              // seconds a paused or disconnected player's snake steers itself
const ROOT = path.join(__dirname, '..');

/* ---------- web page ---------- */
const lanIP = () => Object.values(os.networkInterfaces()).flat().find(i => i.family === 'IPv4' && !i.internal && !/^172\.1[7-9]\./.test(i.address))?.address || 'localhost';
// People see the address they themselves used (home network or VPN), so the code works for whoever is beside them.
const where = req => PUBLIC || `http://${/^(localhost|127\.|\[::1\])/.test(req.headers.host || 'localhost') ? `${lanIP()}:${PORT}` : req.headers.host}`;
// Only these files are ever served.
const FILES = {
  '/index.html': 'text/html; charset=utf-8', '/welcome.html': 'text/html; charset=utf-8', '/docs/screenshot.png': 'image/png',
  '/sim.js': 'text/javascript; charset=utf-8', '/net.js': 'text/javascript; charset=utf-8', '/game.js': 'text/javascript; charset=utf-8',
};
const server = http.createServer((req, res) => {
  const send = (type, body) => { res.writeHead(200, { 'content-type': type, 'cache-control': 'no-store' }); res.end(body); };
  let url = req.url.split('?')[0]; if (url === '/') url = '/index.html';
  try {
    if (url === '/index.html') return send(FILES[url], fs.readFileSync(path.join(ROOT, url), 'utf8').replace('</head>', '<script>window.LAN=1</script></head>'));
    if (Object.hasOwn(FILES, url)) return send(FILES[url], fs.readFileSync(path.join(ROOT, url)));
    if (url === '/where') return send('text/plain; charset=utf-8', where(req));
    if (url === '/who') return send('application/json', JSON.stringify({ level, names: [...players.values()].filter(p => p.snake).map(p => p.name) }));
    if (url === '/qr.svg') { const q = qrcode(0, 'M'); q.addData(where(req)); q.make(); return send('image/svg+xml', q.createSvgTag({ cellSize: 4, margin: 12, scalable: true })); }
  } catch (e) { console.error(url, e.message); res.writeHead(500); return res.end(); }
  res.writeHead(404); res.end();
});

/* ---------- the island ---------- */
const players = new Map(); // secret id from the player's browser -> { id, ws, name, skin, snake, away, since, fresh }
let sim = null, level = 'playful', last = 0, owed = 0, known = new Set(); // known: snakes everyone has been told about
const r2 = v => Math.round(v * 100) / 100, r3 = v => Math.round(v * 1000) / 1000;
const tell = (p, s) => { if (p.ws && p.ws.readyState === 1) p.ws.send(s); };

function island(l) { level = l; sim = new Sim({ level }); sim.log = { add: [], gone: [] }; known = new Set(); for (const p of players.values()) { p.snake = null; p.fresh = true; } }
const packBit = f => [f.id, r2(f.x), r2(f.z), f.v, f.c, f.big ? 1 : 0, r3(f.t)];
const packSnake = s => ({ id: s.id, bot: s.bot ? 1 : 0, name: s.name, skin: s.skin, x: r2(s.x), z: r2(s.z), a: r3(s.a), h: r2(s.h), len: r2(s.len), rest: r3(s.rest), age: r2(s.age), kills: s.kills, path: s.path.flatMap(q => [r2(q[0]), r2(q[1]), r2(q[2])]) });

function spawn(p, wanted) {
  // whoever starts on an empty island picks how the other snakes behave
  if (!sim || (!sim.people.length && wanted !== level)) island(wanted);
  sim.index(); p.snake = sim.addPlayer({ name: p.name, skin: p.skin });
  console.log(`${p.name} is playing (${sim.people.length} on the island)`);
}
function autopilot(p, on) { // the snake looks after itself while its player is paused or reconnecting
  const s = p.snake; p.away = on; p.since = Date.now(); if (!s) return;
  s.careful = on; s.brain = on ? scripted : null; s.out = { angle: s.a, boost: false }; if (on) s.wander = s.a;
}
function leave(p) { if (p.snake && sim) sim.remove(p.snake); p.snake = null; }

setInterval(() => {
  for (const p of players.values()) {
    if (p.away && Date.now() - p.since > AWAY * 1000) leave(p);
    if (!p.ws && !p.snake) players.delete(p.id);
  }
  if (!sim) return;
  if (!players.size) { sim = null; return; } // nobody here: sleep until someone comes
  const now = performance.now(); owed = Math.min(owed + (now - last) / 1000, 0.1); last = now;
  while (owed >= 1 / 60) { owed -= 1 / 60; sim.step(1 / 60); }

  const m = { k: 't', t: r3(sim.time), s: sim.snakes.map(s => [s.id, r2(s.x), r2(s.z), r3(s.a), r2(s.h), r2(s.len), s.boosting ? 1 : 0]) };
  const fresh = sim.snakes.filter(s => !known.has(s.id)), { add, gone } = sim.log;
  if (fresh.length) m.born = fresh.map(packSnake);
  if (add.length) m.add = add.map(packBit);
  if (gone.length) m.gone = gone.map(f => [f.id, f.by || 0]);
  const die = sim.events.filter(e => e.type === 'die'); if (die.length) m.die = die.map(e => [e.snake.id, e.by ? e.by.id : 0]);
  sim.log = { add: [], gone: [] }; sim.events.length = 0; known = new Set(sim.snakes.map(s => s.id));
  const s = JSON.stringify(m); let world = null;
  for (const p of players.values()) {
    if (p.snake && !p.snake.alive) p.snake = null;
    if (!p.ws) continue;
    if (p.fresh) { // needs the whole picture, not just what changed
      p.fresh = false; world ??= { k: 'world', t: m.t, level, snakes: sim.snakes.map(packSnake), bits: sim.bits.map(packBit) };
      tell(p, JSON.stringify({ ...world, me: p.snake ? p.snake.id : 0 }));
    } else if (p.ws.bufferedAmount > 1 << 20) p.fresh = true; // too far behind: skip ahead
    else tell(p, s);
  }
}, 1000 / 30);

/* ---------- players ---------- */
const clean = v => String(v ?? '').replace(/[\p{C}<>&"]/gu, '').trim().slice(0, 14).trim() || 'Friend';
const wss = new WebSocketServer({ server, maxPayload: 2048 });
wss.on('connection', ws => {
  let me = null; ws.alive = true; ws.on('pong', () => ws.alive = true); ws.on('error', () => {});
  ws.on('message', raw => {
    let m; try { m = JSON.parse(raw); } catch { return; }
    if (!m || typeof m !== 'object') return;
    if (m.k === 'play') {
      if (!me) {
        const id = String(m.id).slice(0, 40); if (id.length < 8) return ws.close(4000, 'no id');
        if (!players.has(id) && players.size >= MAX) return ws.close(4002, 'full');
        me = players.get(id) || { id, snake: null }; players.set(id, me);
        const old = me.ws; me.ws = ws; if (old) old.close(4001, 'opened elsewhere');
      }
      if (me.snake && me.snake.alive) autopilot(me, false); // back again: carry on with the same snake
      else {
        me.snake = null; me.away = false; me.name = clean(m.name); me.skin = Number.isInteger(m.skin) && m.skin >= 0 && m.skin < 8 ? m.skin : 0;
        const l = typeof m.level === 'string' && Object.hasOwn(LEVELS, m.level) ? m.level : 'playful';
        if (!m.resume) spawn(me, l); else if (!sim) island(l);
      }
      me.fresh = true; return;
    }
    if (!me || me.ws !== ws) return;
    if (m.k === 'away') return autopilot(me, !!m.on);
    if (m.k === 's' && me.snake && !me.away && Number.isFinite(m.a)) me.snake.out = { angle: m.a, boost: !!m.b };
  });
  ws.on('close', code => {
    if (!me || me.ws !== ws) return;
    me.ws = null; if (code === 1000) leave(me); else autopilot(me, true); // 1000: they chose to leave
  });
});
setInterval(() => wss.clients.forEach(ws => { if (!ws.alive) return ws.terminate(); ws.alive = false; ws.ping(); }), 8000);

server.listen(PORT, () => console.log(`Snaketopia is up: http://${lanIP()}:${PORT}`));
