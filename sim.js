/* Snaketopia rules. No graphics in here, so it runs in the page or in Node:
     const { Sim } = require('./sim.js')
   A "brain" is any function (snake, sim) -> { angle, boost }.
   sim.sense(snake) gives it a fixed-size view of the world, ready for a trained model. */
(function (root) {
  const TAU = Math.PI * 2, R = 75, STEP = 0.3, CELL = 3, W = Math.ceil((R * 2 + 12) / CELL);
  const RAYS = [0, -0.3, 0.3, -0.65, 0.65, -1.1, 1.1, -1.7, 1.7], SIGHT = 15;
  const wrap = a => { a = (a + Math.PI) % TAU; return (a < 0 ? a + TAU : a) - Math.PI; };
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const cellOf = v => clamp(Math.floor((v + R + 6) / CELL), 0, W - 1);

  const LEVELS = {
    // cap: how big rivals may get compared with you. slip: chance per second of a careless moment.
    sleepy:  { speed: 0.78, cap: 0.6,  slip: 0.45, hunt: 0,    bots: 11 },
    playful: { speed: 0.95, cap: 0.85, slip: 0.28, hunt: 0.25, bots: 14 },
    sneaky:  { speed: 1.0,  cap: 1.5,  slip: 0.1,  hunt: 0.7,  bots: 17 },
  };
  const NAMES = ['Noodle', 'Pickle', 'Waffles', 'Sir Hiss', 'Biscuit', 'Zigzag', 'Spaghetti', 'Mochi', 'Slinky',
    'Dumpling', 'Pretzel', 'Wiggles', 'Taffy', 'Bean', 'Ravioli', 'Squiggle', 'Doodle', 'Churro', 'Ribbon', 'Pudding'];

  class Grid { // linked lists in typed arrays, rebuilt every tick
    constructor(max) { this.head = new Int32Array(W * W); this.next = new Int32Array(max); this.n = 0; }
    clear() { this.head.fill(-1); this.n = 0; }
    add(x, z) { const c = cellOf(z) * W + cellOf(x), i = this.n++; this.next[i] = this.head[c]; this.head[c] = i; return i; }
    near(x, z, d, fn) {
      const x0 = cellOf(x - d), x1 = cellOf(x + d), z0 = cellOf(z - d), z1 = cellOf(z + d);
      for (let j = z0; j <= z1; j++) for (let i = x0; i <= x1; i++)
        for (let k = this.head[j * W + i]; k >= 0; k = this.next[k]) if (fn(k) === true) return;
    }
  }

  class Snake {
    constructor(o) {
      Object.assign(this, { alive: true, kills: 0, age: 0, h: 0, boosting: false, drip: 0, rest: 0, think: 0, slipT: 0, out: { angle: o.a, boost: false } }, o);
      this.path = []; // oldest first: x, z, height
      const n = Math.ceil((this.len + 3) * this.gap / STEP);
      for (let i = n; i >= 0; i--) this.path.push([this.x - Math.cos(this.a) * i * STEP, this.z - Math.sin(this.a) * i * STEP, 0]);
      this.seg = []; this.layout();
    }
    get r() { return 0.62 * Math.pow(1 + this.len / 110, 0.42); }
    get gap() { return this.r * 0.72; }
    layout() { // place body segments along the path the head has travelled
      const n = Math.ceil(this.len), p = this.path, gap = this.gap, last = p.length - 1;
      while (this.seg.length < n) this.seg.push([0, 0, 0]);
      this.seg.length = n;
      const s0 = this.seg[0]; s0[0] = this.x; s0[1] = this.z; s0[2] = this.h;
      for (let i = 1; i < n; i++) {
        const d = Math.max(0, (i * gap - this.rest) / STEP), k = Math.max(0, last - Math.floor(d)), f = d - Math.floor(d);
        const a = p[k], b = p[Math.max(0, k - 1)], s = this.seg[i];
        s[0] = a[0] + (b[0] - a[0]) * f; s[1] = a[1] + (b[1] - a[1]) * f; s[2] = a[2] + (b[2] - a[2]) * f;
      }
      const need = Math.ceil((n + 4) * gap / STEP) + 4;
      if (p.length > need * 1.5 + 60) p.splice(0, p.length - need);
    }
    trail(ox, oz) { // the head just moved here from (ox, oz): remember the way it came
      const mv = Math.hypot(this.x - ox, this.z - oz); let left = this.rest + mv;
      while (left >= STEP) { left -= STEP; const f = mv ? clamp(1 - left / mv, 0, 1) : 1; this.path.push([ox + (this.x - ox) * f, oz + (this.z - oz) * f, this.h]); }
      this.rest = left;
    }
  }

  class Sim {
    constructor({ level = 'playful', rand = Math.random, player = null } = {}) {
      this.rand = rand; this.level = LEVELS[level]; this.time = 0; this.nextId = 1;
      this.snakes = []; this.bits = []; this.events = []; this.player = null; this.queue = []; this.nextBit = 1;
      this.log = null; // set to { add: [], gone: [] } to be told about every bit that comes and goes (the server does)
      this.bodies = new Grid(60000); this.owner = []; this.segRef = []; this.idx = [];
      this.food = new Grid(4000);
      for (let i = 0; i < 480; i++) this.scatter();
      this.index();
      if (player) { this.addPlayer(player); this.index(); }
      for (let i = 0; i < this.level.bots; i++) this.addBot();
    }
    get R() { return R; }
    get people() { return this.snakes.filter(s => !s.bot && s.alive); } // one when playing alone, several on a server
    addBit(x, z, v, c, big) {
      if (this.bits.length >= 2600) return;
      const d = Math.hypot(x, z), m = R - 1.5; if (d > m) { x *= m / d; z *= m / d; }
      const f = { id: this.nextBit++, x, z, v, c, big: !!big, t: this.time, ph: this.rand() * TAU };
      this.bits.push(f); if (this.log) this.log.add.push(f);
    }
    scatter() { const a = this.rand() * TAU, d = Math.sqrt(this.rand()) * (R - 2); this.addBit(Math.cos(a) * d, Math.sin(a) * d, 0.5, Math.floor(this.rand() * 5)); }
    spot(clear) { // an empty place, well away from any player's head
      let best = null, bs = -1; const people = this.people;
      for (let t = 0; t < 24; t++) {
        const a = this.rand() * TAU, d = Math.sqrt(this.rand()) * (R - 14), x = Math.cos(a) * d, z = Math.sin(a) * d;
        let m = 30; this.bodies.near(x, z, 12, k => { const s = this.segRef[k]; m = Math.min(m, Math.hypot(s[0] - x, s[1] - z)); });
        if (people.some(p => Math.hypot(p.x - x, p.z - z) < clear)) m = 0;
        if (m > bs) { bs = m; best = { x, z }; }
      }
      return best;
    }
    addBot() {
      const p = this.spot(34), used = new Set(this.snakes.map(s => s.name));
      const free = NAMES.filter(n => !used.has(n)), cap = this.cap();
      const s = new Snake({ ...p, a: this.rand() * TAU, len: Math.min(cap, 7 + this.rand() * Math.min(26, cap * 0.6)), id: this.nextId++, bot: true,
        name: free[Math.floor(this.rand() * free.length)] || 'Snek', skin: Math.floor(this.rand() * 8), brain: scripted,
        nerve: this.rand(), greed: 0.5 + this.rand(), wander: this.rand() * TAU });
      this.snakes.push(s); return s;
    }
    addPlayer({ name = 'You', skin = 0, brain = null } = {}) {
      const p = this.spot(0), a = Math.atan2(-p.z, -p.x);
      this.player = new Snake({ ...p, a, len: 14, id: this.nextId++, bot: false, name, skin, brain });
      this.snakes.push(this.player); return this.player;
    }
    cap() { // with several players, rivals are sized for the average one
      const p = this.people; return p.length ? Math.max(12, p.reduce((n, s) => n + s.len, 0) / p.length * this.level.cap) : 45;
    }
    remove(s) { if (s.alive) { this.kill(s, null); this.snakes = this.snakes.filter(o => o !== s); } } // someone left
    index() {
      const b = this.bodies; b.clear(); this.owner.length = this.segRef.length = this.idx.length = 0;
      for (const s of this.snakes) for (let i = 0; i < s.seg.length; i++) { b.add(s.seg[i][0], s.seg[i][1]); this.owner.push(s); this.segRef.push(s.seg[i]); this.idx.push(i); }
      this.food.clear(); for (const f of this.bits) this.food.add(f.x, f.z);
    }
    look(s, ang) { // clear distance along one direction, ignoring your own body
      const cx = Math.cos(ang), cz = Math.sin(ang);
      for (let d = 1.5; d <= SIGHT; d += 1.2) {
        const x = s.x + cx * d, z = s.z + cz * d;
        if (Math.hypot(x, z) > R - 1) return d;
        let hit = false;
        this.bodies.near(x, z, 2, k => { const o = this.owner[k]; if (o !== s) { const q = this.segRef[k], m = o.r + s.r * 0.9; if ((q[0] - x) ** 2 + (q[1] - z) ** 2 < m * m) return hit = true; } });
        if (hit) return d;
      }
      return SIGHT;
    }
    sense(s) {
      const rays = RAYS.map(o => this.look(s, s.a + o)); let best = null, bs = 0;
      this.food.near(s.x, s.z, 14, k => {
        const f = this.bits[k], d = Math.hypot(f.x - s.x, f.z - s.z), off = Math.abs(wrap(Math.atan2(f.z - s.z, f.x - s.x) - s.a));
        const v = f.v * (f.big ? 2.2 : 1) / (3 + d + off * 3); if (v > bs) { bs = v; best = f; }
      });
      return { rays, rayAngles: RAYS, sight: SIGHT, size: s.len, food: best && { dist: Math.hypot(best.x - s.x, best.z - s.z), angle: wrap(Math.atan2(best.z - s.z, best.x - s.x) - s.a), big: best.big } };
    }
    kill(s, by) {
      s.alive = false; if (by) by.kills++;
      // every body segment becomes a bit, right where it was
      for (const q of s.seg) this.addBit(q[0] + (this.rand() - 0.5) * 0.7, q[1] + (this.rand() - 0.5) * 0.7, 0.7, 10 + s.skin, true);
      this.events.push({ type: 'die', snake: s, by });
      if (s.bot) this.queue.push(this.time + 1.5 + this.rand() * 2);
    }
    step(dt) {
      this.time += dt; this.index();
      const cap = this.cap();
      for (const s of this.snakes) {
        s.age += dt;
        if (s.brain && (s.think -= dt) <= 0) { s.think = 0.09 + this.rand() * 0.04; s.out = s.brain(s, this) || s.out; }
        s.boosting = !!s.out.boost && s.len > 10;
        const turn = (s.bot ? 3.6 : 4.6) * dt / Math.pow(s.r / 0.62, 0.5);
        s.a = wrap(s.a + clamp(wrap(s.out.angle - s.a), -turn, turn));
        const v = 10.5 * (s.bot ? this.level.speed : 1) * (s.boosting ? 1.75 : 1) * dt, ox = s.x, oz = s.z;
        s.x += Math.cos(s.a) * v; s.z += Math.sin(s.a) * v;
        const d = Math.hypot(s.x, s.z), m = R - s.r; if (d > m) { s.x *= m / d; s.z *= m / d; } // the edge is a soft wall
        // climb over your own coils
        let want = 0; const r = s.r;
        this.bodies.near(s.x, s.z, r * 3, k => {
          if (this.owner[k] !== s || this.idx[k] < 9) return;
          const q = this.segRef[k], t = clamp((3 * r - Math.hypot(q[0] - s.x, q[1] - s.z)) / (1.9 * r), 0, 1);
          want = Math.max(want, (Math.min(q[2], 3 * r) + 1.7 * r) * t * t * (3 - 2 * t));
        });
        s.h += (want - s.h) * Math.min(1, dt * 14);
        s.trail(ox, oz);
        if (s.boosting) { s.len -= 2 * dt; if ((s.drip += dt) > 0.28) { s.drip = 0; const q = s.seg[s.seg.length - 1]; this.addBit(q[0], q[1], 0.4, 10 + s.skin); } }
        // slurp
        const reach = r + 2.1;
        this.food.near(s.x, s.z, reach, k => {
          const f = this.bits[k]; if (f.gone) return;
          const dx = s.x - f.x, dz = s.z - f.z, q = Math.hypot(dx, dz);
          if (q < r + 0.45) { f.gone = true; f.by = s.id; if (!s.bot || s.len < cap) s.len += f.v * 90 / (90 + s.len); this.events.push({ type: 'eat', snake: s, big: f.big }); }
          else if (q < reach && this.time - f.t > 0.35) { const pull = Math.min(q, 13 * dt) / q; f.x += dx * pull; f.z += dz * pull; }
        });
        s.layout();
      }
      this.bits = this.bits.filter(f => {
        if (!f.gone && !(f.big && this.time - f.t > 50)) return true;
        if (this.log) this.log.gone.push(f); return false;
      });
      let loose = 0; for (const f of this.bits) if (!f.big) loose++;
      for (let i = 0; i < 4 && loose < 480; i++, loose++) this.scatter();
      // bonks: your head against anyone else's body. Your own body never counts.
      this.index(); const dead = [];
      for (const s of this.snakes) {
        if (s.age < (s.bot ? 0.8 : 3)) continue;
        let by = null;
        this.bodies.near(s.x, s.z, s.r + 2.5, k => {
          const o = this.owner[k]; if (o === s || o.age < 0.8) return;
          const q = this.segRef[k], m = o.r * 0.9 + s.r * (s.bot ? 0.85 : 0.65);
          if ((q[0] - s.x) ** 2 + (q[1] - s.z) ** 2 < m * m) {
            if (this.idx[k] < 2 && o.len < s.len) return; // nose to nose: the smaller one loses
            by = o; return true;
          }
        });
        if (by) dead.push([s, by]);
      }
      for (const [s, by] of dead) this.kill(s, by);
      if (dead.length) this.snakes = this.snakes.filter(s => s.alive);
      while (this.queue.length && this.queue[0] <= this.time) { this.queue.shift(); this.addBot(); }
      this.queue.sort((a, b) => a - b);
    }
  }

  // The hand-written brain. Swap it per snake: snake.brain = myModel
  function scripted(s, sim) {
    const L = sim.level, v = sim.sense(s); let p = null, pd = 1e9;
    for (const o of sim.snakes) if (!o.bot && o.alive && o !== s) { const d = Math.hypot(o.x - s.x, o.z - s.z); if (d < pd) { pd = d; p = o; } }
    if (s.slipT > 0) s.slipT -= 0.11; else if (!s.careful && sim.rand() < L.slip * 0.11) s.slipT = 0.5 + sim.rand() * 0.8;
    s.wander += (sim.rand() - 0.5) * 0.5;
    let goal = s.wander, boost = false;
    if (v.food) { goal = s.a + v.food.angle; boost = v.food.big && v.food.dist > 5 && s.greed > 1 && s.len > 14; }
    if (p && s.nerve < L.hunt && s.len > 11) { // dart across the player's nose
      const lead = 9 + s.nerve * 5, tx = p.x + Math.cos(p.a) * lead, tz = p.z + Math.sin(p.a) * lead, d = Math.hypot(tx - s.x, tz - s.z);
      if (d < 24 && d > 3) { goal = Math.atan2(tz - s.z, tx - s.x); boost = d < 16 && s.len > 14; }
    }
    if (s.slipT > 0) return { angle: goal, boost }; // not looking where it's going
    let best = -1e9, ang = goal;
    for (let i = 0; i < v.rays.length; i++) {
      const a = s.a + v.rayAngles[i], c = v.rays[i];
      const score = Math.min(c, 9) * 1.1 - Math.abs(wrap(a - goal)) * 2.6 - (c < 4 ? 9 : 0);
      if (score > best) { best = score; ang = a; }
    }
    const ahead = v.rays[0];
    if (ahead > 9 && Math.abs(wrap(goal - s.a)) < 0.35) ang = goal;
    if (v.rays.every(c => c < 5)) boost = false;
    return { angle: ang, boost: boost && ahead > 7 };
  }

  const api = { Sim, Snake, LEVELS, STEP, scripted, wrap, clamp };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Snaketopia = api;
})(typeof window !== 'undefined' ? window : globalThis);
