"use strict";

globalThis.CorridorStudy = (() => {
  const corridor = { length: 16, width: 4, radius: .27 };
  const dt = 1 / 40;
  const duration = 50;
  const lookAhead = 1.4;
  const clearance = .76;
  const policies = {
    straight: "No avoidance",
    reactive: "Separation only",
    predictive: "Look-ahead + separation"
  };

  function arrivals(density, seed) {
    const count = density === "busy" ? 26 : 13;
    const interval = density === "busy" ? .96 : 1.9;
    let state = seed >>> 0;
    const random = () => {
      state = (Math.imul(1664525, state) + 1013904223) >>> 0;
      return state / 4294967296;
    };
    const schedule = [];
    for (let i = 0; i < count; i++) {
      for (const direction of [1, -1]) {
        const time = i * interval + .30 * random();
        const speed = 1.06 + .44 * random();
        const lane = .55 + (corridor.width - 1.1) * random();
        schedule.push({ id: schedule.length, time, direction, speed, lane });
      }
    }
    return schedule.sort((a, b) => a.time - b.time);
  }

  function pairForces(a, b, predictive) {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const distance = Math.hypot(dx, dy);
    if (distance > 3.8) return;

    const side = a.direction === b.direction ? (a.id < b.id ? 1 : -1) : a.direction;
    let fx = 0;
    let fy = 0;
    if (distance < clearance) {
      const push = 5 * (clearance - distance) / clearance;
      fx -= distance ? push * dx / distance : 0;
      fy -= distance ? push * dy / distance : -push * side;
    }
    if (predictive) {
      const vx = b.vx - a.vx;
      const vy = b.vy - a.vy;
      const untilClosest = -(dx * vx + dy * vy) / (vx * vx + vy * vy + .001);
      if (untilClosest > 0 && untilClosest < lookAhead) {
        const closestX = dx + untilClosest * vx;
        const closestY = dy + untilClosest * vy;
        const gap = Math.hypot(closestX, closestY);
        if (gap < clearance) {
          const urgency = 1 - untilClosest / lookAhead;
          const steer = 3.6 * urgency * (1 - gap / clearance);
          fx -= gap >= .08 ? steer * closestX / gap : 0;
          fy -= gap >= .08 ? steer * closestY / gap : -steer * side;
        }
      }
    }
    a.ax += fx;
    a.ay += fy;
    b.ax -= fx;
    b.ay -= fy;
  }

  function run(schedule, policy, record = false) {
    const { length, width, radius } = corridor;
    const diameter = 2 * radius;
    const walkers = [];
    const frames = [];
    let previous = new Set();
    let next = 0;
    let events = 0;
    let finished = 0;
    let crossingTotal = 0;
    const steps = Math.round(duration / dt);

    for (let step = 0; step <= steps; step++) {
      const t = step * dt;
      while (next < schedule.length && schedule[next].time <= t) {
        const entry = schedule[next++];
        const { direction, speed, lane } = entry;
        walkers.push({
          ...entry, born: t, x: direction > 0 ? radius : length - radius, y: lane,
          vx: direction * speed, vy: 0
        });
      }

      const contacts = new Set();
      const touched = record ? new Set() : null;
      for (const [i, a] of walkers.entries()) {
        for (let j = i + 1; j < walkers.length; j++) {
          const b = walkers[j];
          if (Math.abs(a.x - b.x) >= diameter || Math.hypot(a.x - b.x, a.y - b.y) >= diameter) continue;
          const key = a.id * schedule.length + b.id;
          contacts.add(key);
          if (!previous.has(key)) events++;
          if (touched) {
            touched.add(a.id);
            touched.add(b.id);
          }
        }
      }
      previous = contacts;
      if (record && step % 2 === 0) {
        frames.push({
          points: walkers.map(w => [w.x, w.y, w.direction, touched.has(w.id), w.vx, w.vy]),
          events, finished, crossingSeconds: finished ? crossingTotal / finished : null
        });
      }
      if (step === steps) break;

      for (const w of walkers) {
        w.ax = (w.speed * w.direction - w.vx) * 2.2;
        w.ay = .72 * (w.lane - w.y) - 1.85 * w.vy;
      }
      if (policy !== "straight") {
        for (const [i, a] of walkers.entries()) {
          for (let j = i + 1; j < walkers.length; j++) pairForces(a, walkers[j], policy === "predictive");
        }
      }

      for (let index = walkers.length - 1; index >= 0; index--) {
        const w = walkers[index];
        const acceleration = Math.hypot(w.ax, w.ay);
        const scale = Math.min(1, 3.2 / (acceleration || 1));
        w.vx += w.ax * dt * scale;
        w.vy += w.ay * dt * scale;
        w.x += w.vx * dt;
        w.y += w.vy * dt;
        if (w.y < radius || w.y > width - radius) {
          w.y = Math.max(radius, Math.min(width - radius, w.y));
          w.vy = 0;
        }
        // Keep walkers in the corridor at their entry end until they cross.
        w.x = w.direction > 0 ? Math.max(radius, w.x) : Math.min(length - radius, w.x);
        if (w.direction > 0 ? w.x < length - radius : w.x > radius) continue;
        crossingTotal += (step + 1) * dt - w.born;
        finished++;
        walkers.splice(index, 1);
      }
    }
    return {
      total: schedule.length, events, finished, crossingTotal,
      crossingSeconds: finished ? crossingTotal / finished : null, frames
    };
  }

  return { corridor, duration, frameRate: 1 / (2 * dt), policies, arrivals, run };
})();
