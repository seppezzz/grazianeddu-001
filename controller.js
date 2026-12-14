/* Grazianeddu 001: original objective-control policy, no model calls at runtime. */
(() => {
  const FP = 65536, TURN = 4096;
  let rules, map, goals, fields, side;
  const wrap = a => ((Math.round(a) % TURN) + TURN) % TURN;
  const angle = (x, y) => wrap(Math.atan2(y, x) * TURN / (2 * Math.PI));
  const delta = (a, b) => ((a - b + 6144) % TURN) - 2048;
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const tile = (x, y) => clamp(Math.floor(y / FP), 0, map.height - 1) * map.width
    + clamp(Math.floor(x / FP), 0, map.width - 1);
  const open = i => i >= 0 && i < map.terrain.length && rules.terrainSpeed[map.terrain[i]] > 0;
  const center = i => [(i % map.width + 0.5) * FP, (Math.floor(i / map.width) + 0.5) * FP];

  function neighbors(i) {
    const r = [], x = i % map.width;
    if (x > 0) r.push(i - 1);
    if (x + 1 < map.width) r.push(i + 1);
    if (i >= map.width) r.push(i - map.width);
    if (i + map.width < map.terrain.length) r.push(i + map.width);
    return r;
  }
  function distanceField(goal) {
    const n = map.terrain.length, d = new Int32Array(n); d.fill(1000000);
    const q = new Int32Array(n); let head = 0, tail = 0;
    // All passable cells inside a capture circle are equally useful destinations.
    for (let i = 0; i < n; i++) {
      const [x, y] = center(i);
      if (open(i) && Math.hypot(x - goal.x, y - goal.y) < goal.radius * 0.75) {
        d[i] = 0; q[tail++] = i;
      }
    }
    if (!tail) {
      const g = tile(goal.x, goal.y);
      if (open(g)) { d[g] = 0; q[tail++] = g; }
    }
    while (head < tail) {
      const i = q[head++];
      for (const j of neighbors(i)) if (open(j) && d[j] > d[i] + 1) {
        d[j] = d[i] + 1; q[tail++] = j;
      }
    }
    return d;
  }
  function segmentOpen(x1, y1, x2, y2) {
    const steps = Math.max(1, Math.ceil(Math.hypot(x2 - x1, y2 - y1) / (FP / 4)));
    let prev = tile(x1, y1);
    for (let k = 1; k <= steps; k++) {
      const i = tile(x1 + (x2 - x1) * k / steps, y1 + (y2 - y1) * k / steps);
      if (!open(i)) return false;
      if (i % map.width !== prev % map.width && Math.floor(i / map.width) !== Math.floor(prev / map.width)) {
        if (!open(Math.floor(i / map.width) * map.width + prev % map.width)
          || !open(Math.floor(prev / map.width) * map.width + i % map.width)) return false;
      }
      prev = i;
    }
    return true;
  }
  function waypoint(u, field) {
    let i = tile(u.x, u.y), best = i, cost = field[i];
    // Follow the field, then smooth only over a checked passable segment.
    for (let k = 0; k < 8; k++) {
      let next = i;
      for (const j of neighbors(i)) if (open(j) && field[j] < field[next]) next = j;
      if (next === i) break;
      const [x, y] = center(next);
      if (!segmentOpen(u.x, u.y, x, y)) break;
      i = next; best = i; cost = field[i];
      if (!cost) break;
    }
    return center(best);
  }
  function safeShot(u, x, y, friends) {
    const dx = x - u.x, dy = y - u.y, len2 = dx * dx + dy * dy;
    if (!rules.friendlyFire || !len2) return true;
    return !friends.some(f => {
      if (f.id === u.id || rules.units[f.kind].air) return false;
      const t = ((f.x - u.x) * dx + (f.y - u.y) * dy) / len2;
      return t > 0 && t < 1 && Math.hypot(f.x - u.x - t * dx, f.y - u.y - t * dy) < FP * 0.9;
    });
  }

  globalThis.controller = {
    draft() { return ["apc", "apc", "mbt", "scout"]; },
    hello(h) {
      rules = h.rules; map = h.map; side = h.side; goals = h.objectives;
      fields = goals.map(distanceField);
    },
    tick(o) {
      if (!o.canMove) return { units: [] };
      const alive = o.units.filter(u => u.alive), assigned = goals.map(() => 0);
      const orders = [];
      for (const u of alive) {
        let gi = 0, top = -Infinity;
        for (let g = 0; g < goals.length; g++) {
          const current = o.objectives[g], dist = fields[g][tile(u.x, u.y)];
          const capture = u.kind === "apc" ? 1.4 : 1;
          const score = goals[g].weight * capture * (current.owner === side ? 1 : 1.15)
            / ((dist + 18) * (1 + assigned[g] * 1.8));
          if (score > top) { top = score; gi = g; }
        }
        assigned[gi]++;
        const [wx, wy] = waypoint(u, fields[gi]), dist = Math.hypot(wx - u.x, wy - u.y);
        const desired = angle(wx - u.x, wy - u.y), turn = delta(desired, u.heading);
        const spec = rules.units[u.kind], gun = spec.gun;
        const order = { id: u.id, steer: Math.round(clamp(turn / Math.max(1, spec.turnRate), -1, 1) * FP), throttle: 0 };
        if (fields[gi][tile(u.x, u.y)] > 0 && dist > FP / 4) {
          order.throttle = Math.round(FP * (Math.abs(turn) > 720 ? 0 : Math.abs(turn) > 250 ? 0.4 : 1));
          if (u.blocked && Math.abs(turn) < 100) order.steer = (u.id % 2 ? 1 : -1) * FP;
        }
        let enemy = null, targetCost = Infinity;
        for (const e of o.contacts) {
          const range = Math.hypot(e.x - u.x, e.y - u.y);
          if (!gun || range > gun.maxRange || range < (gun.minRange || 0)) continue;
          if (rules.units[e.kind]?.air && gun.antiAir === false) continue;
          const c = range / FP + e.hpFrac / FP * 5 + (e.kind === "artillery" ? -5 : 0);
          if (c < targetCost) { targetCost = c; enemy = e; }
        }
        if (enemy) {
          const distance = Math.hypot(enemy.x - u.x, enemy.y - u.y);
          const lead = Math.min(20, distance / Math.max(FP, gun.shellSpeed || FP * 3));
          const a = enemy.heading * 2 * Math.PI / TURN;
          const x = Math.round(enemy.x + Math.cos(a) * enemy.speed * lead);
          const y = Math.round(enemy.y + Math.sin(a) * enemy.speed * lead);
          order.aimAt = [x, y];
          if (u.reload === 0 && u.ammo !== 0 && Math.abs(delta(angle(x - u.x, y - u.y), u.turret)) <= (gun.aimTolerance || 50)
            && safeShot(u, x, y, alive)) order.fire = [x, y];
          if (u.kind === "mbt" && distance < gun.maxRange * 0.85) order.throttle = 0;
        }
        orders.push(order);
      }
      return { units: orders };
    }
  };
})();
