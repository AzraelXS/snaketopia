/* Snaketopia online: a stand-in for Sim that shows the island running on the server (server/server.js).
   It has the same snakes, bits, events, player, time and step() that the drawing code uses. */
(function (root) {
  const { Snake, clamp, wrap } = root.Snaketopia;
  const clock = () => performance.now() / 1000;

  class Remote {
    // on.ready(remote): the island has arrived. on.fail(why): couldn't join, or lost the server for good.
    constructor(me, on) {
      this.me = me; this.on = on; this.snakes = []; this.bits = []; this.events = []; this.player = null; this.time = 0; this.remote = true;
      this.byId = new Map(); this.buf = []; this.ready = false; this.quit = false; this.lost = 0; this.sent = 0; this.said = ''; this.away = false;
      this.connect(false);
    }
    connect(resume) {
      const ws = this.ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host);
      const slow = setTimeout(() => ws.close(), 6000);
      ws.onopen = () => { clearTimeout(slow); this.say({ k: 'play', resume, ...this.me }); if (this.away) this.say({ k: 'away', on: true }); };
      ws.onmessage = e => { if (ws === this.ws) this.hear(JSON.parse(e.data)); };
      ws.onclose = e => {
        clearTimeout(slow); if (this.quit || ws !== this.ws) return;
        if (e.code === 4001) return this.fail('You opened the game somewhere else, so this one stopped.');
        if (e.code === 4002) return this.fail('The island is full right now. Try again in a little while.');
        // the server keeps your snake going for a while, so keep trying
        this.lost ||= clock(); if (!this.ready || clock() - this.lost > 30) return this.fail("Can't reach the island. Is the server on?");
        setTimeout(() => { if (!this.quit) this.connect(true); }, 1000);
      };
    }
    fail(why) { this.quit = true; this.on.fail(why); }
    say(m) { if (this.ws.readyState === 1) this.ws.send(JSON.stringify(m)); }
    rest(on) { this.away = on; this.said = ''; this.say({ k: 'away', on }); }
    again(me) { this.me = me; this.say({ k: 'play', ...me }); }
    leave() { this.quit = true; this.ws.close(1000); }

    hear(m) {
      if (m.k === 'world') { this.lost = 0; this.reset(m); if (!this.ready) this.ready = true; this.on.ready(this); return; }
      if (m.k !== 't' || !this.ready) return;
      // Show things slightly late, just enough to hide uneven arrival. That delay adapts to the connection.
      const off = clock() - m.t; this.off = Math.min(this.off + 0.0005, off); let late = off - this.off;
      if (late > 1) { this.off = off; late = 0; }
      this.jit = Math.max(late, this.jit * 0.99); this.delay += (clamp(this.jit + 0.042, 0.042, 0.4) - this.delay) * 0.05;
      this.buf.push(m); if (this.buf.length > 60) this.apply(this.buf.shift()); // tab was hidden: don't pile up
    }
    reset(m) {
      this.buf.length = 0; this.off = clock() - m.t; this.jit = 0; this.delay = 0.05; this.time = this.at = m.t - this.delay; this.level = m.level;
      this.snakes = []; this.byId.clear(); this.events.length = 0; m.snakes.forEach(s => this.born(s));
      this.bits = m.bits.map(b => this.bit(b)); this.player = this.byId.get(m.me) || null; this.said = '';
    }
    bit([id, x, z, v, c, big, t]) { return { id, x, z, v, c, big: !!big, t, ph: id * 2.399 % (Math.PI * 2) }; }
    born(d) {
      const s = new Snake({ ...d, bot: !!d.bot, path: undefined }); s.path = []; s.age = d.age; s.kills = d.kills; s.h = d.h; s.rest = d.rest;
      for (let i = 0; i < d.path.length; i += 3) s.path.push([d.path[i], d.path[i + 1], d.path[i + 2]]);
      s.was = [s.x, s.z, s.a, s.h]; s.layout(); this.snakes.push(s); this.byId.set(s.id, s); return s;
    }
    move(s, x, z, a, h) { const ox = s.x, oz = s.z; s.x = x; s.z = z; s.a = a; s.h = h; s.trail(ox, oz); if (s !== this.player) s.out.angle = a; }
    apply(m) { // one update from the server, in full
      this.at = m.t;
      for (const [id, x, z, a, h, len, boost] of m.s) { const s = this.byId.get(id); if (!s) continue; this.move(s, x, z, a, h); s.len = len; s.boosting = !!boost; s.was = [x, z, a, h]; }
      for (const d of m.born || []) if (!this.byId.has(d.id)) { const s = this.born(d); if (!s.bot && s !== this.player) this.events.push({ type: 'join', snake: s }); }
      for (const b of m.add || []) this.bits.push(this.bit(b));
      if (m.gone) {
        const gone = new Map(m.gone);
        this.bits = this.bits.filter(f => { if (!gone.has(f.id)) return true; const s = this.byId.get(gone.get(f.id)); if (s) this.events.push({ type: 'eat', snake: s, big: f.big }); return false; });
      }
      for (const [id, byId] of m.die || []) {
        const s = this.byId.get(id), by = this.byId.get(byId) || null; if (!s) continue;
        s.alive = false; if (by) by.kills++; this.events.push({ type: 'die', snake: s, by }); this.byId.delete(id); this.snakes = this.snakes.filter(o => o !== s);
      }
    }
    step() {
      const was = this.time, to = clock() - this.off - this.delay; if (to <= was) return;
      while (this.buf.length && this.buf[0].t <= to) this.apply(this.buf.shift());
      this.time = this.buf.length ? to : Math.max(was, Math.min(to, this.at)); const dt = this.time - was, next = this.buf[0];
      if (next) { // part way to the next update
        const f = clamp((this.time - this.at) / (next.t - this.at), 0, 1);
        for (const [id, x, z, a, h] of next.s) { const s = this.byId.get(id); if (!s) continue; const w = s.was; this.move(s, w[0] + (x - w[0]) * f, w[1] + (z - w[1]) * f, wrap(w[2] + wrap(a - w[2]) * f), w[3] + (h - w[3]) * f); }
      }
      for (const s of this.snakes) {
        s.age += dt; s.layout(); const reach = s.r + 2.1;
        for (const b of this.bits) { // bits slide toward a hungry mouth, just as on the server
          const dx = s.x - b.x, dz = s.z - b.z; if (Math.abs(dx) > reach || Math.abs(dz) > reach || this.time - b.t < 0.35) continue;
          const q = Math.hypot(dx, dz); if (q < reach && q > 0.1) { const pull = Math.min(q, 13 * dt) / q; b.x += dx * pull; b.z += dz * pull; }
        }
      }
      const p = this.player, t = clock();
      if (p && p.alive && !this.away && t - this.sent > 0.03) {
        const a = Math.round(p.out.angle * 1000) / 1000, b = p.out.boost ? 1 : 0, say = a + '|' + b;
        if (say !== this.said) { this.said = say; this.sent = t; this.say({ k: 's', a, b }); }
      }
    }
  }
  root.Snaketopia.Remote = Remote;
})(window);
