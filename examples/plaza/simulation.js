"use strict";

globalThis.PlazaSimulation = (() => {
  const startHour = 9;
  const minutes = 12 * 60;
  const seconds = minutes * 60 - 1;
  const profiles = {
    midday: { seed: 1357, peaks: [[195, 40, 50], [480, 72, 12]] },
    evening: { seed: 2017, peaks: [[205, 68, 13], [560, 52, 51]] }
  };
  const sampleOffsets = [0, 15, 30, 45];
  const cache = new WeakMap();

  function randomGenerator(seed) {
    let state = seed >>> 0;
    return () => {
      state = (Math.imul(1664525, state) + 1013904223) >>> 0;
      return state / 4294967296;
    };
  }

  function measure(points) {
    const distances = [0];
    for (let i = 1; i < points.length; i++) {
      distances.push(distances[i - 1] + Math.hypot(
        points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]
      ));
    }
    return { points, distances, length: distances.at(-1) };
  }

  function geometry(area) {
    if (cache.has(area)) return cache.get(area);
    const sensors = area.sensors.map(sensor => {
      const x = sensor.outline.map(point => point[0]);
      const y = sensor.outline.map(point => point[1]);
      return {
        ...sensor,
        bounds: [Math.min(...x), Math.min(...y), Math.max(...x), Math.max(...y)]
      };
    });
    const result = {
      routes: area.routes.map(measure).filter(route => route.length > 1),
      wander: area.wander.map(measure).filter(route => route.length > 1),
      sensors
    };
    cache.set(area, result);
    return result;
  }

  function inView(sensor, x, y) {
    const [left, top, right, bottom] = sensor.bounds;
    if (x < left || x > right || y < top || y > bottom) return false;
    let inside = false;
    const polygon = sensor.outline;
    for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
      const [ax, ay] = polygon[i];
      const [bx, by] = polygon[j];
      if ((ay > y) !== (by > y) && x < ax + (bx - ax) * (y - ay) / (by - ay)) {
        inside = !inside;
      }
    }
    return inside;
  }

  function position(walker, t) {
    const { distances, points, length } = walker.route;
    const travelled = (t - walker.born) * walker.speed;
    const d = walker.wanders ? travelled % length : Math.min(length, travelled);
    let low = 0;
    let high = distances.length - 1;
    while (high - low > 1) {
      const mid = (low + high) >>> 1;
      if (distances[mid] <= d) low = mid;
      else high = mid;
    }
    const fraction = (d - distances[low]) / (distances[high] - distances[low] || 1);
    const [ax, ay] = points[low];
    const [bx, by] = points[high];
    return [ax + (bx - ax) * fraction, ay + (by - ay) * fraction];
  }

  function pulse(minute, center, spread) {
    return Math.exp(-0.5 * ((minute - center) / spread) ** 2);
  }

  function arrivalRate(area, profile, minute, reference) {
    const shift = reference ? 6 : 0;
    const phase = (area.seed % 19) - 9;
    const t = minute - shift - phase;
    let rate = 24 + 9 * pulse(t, 73, 43);
    for (const [center, spread, strength] of profile.peaks) {
      rate += strength * pulse(t, center, spread);
    }
    return rate * (reference ? 1.04 : 1);
  }

  function buildSession(area, scenario, reference = false) {
    const profile = profiles[scenario];
    const random = randomGenerator(area.seed + profile.seed + (reference ? 4789 : 0));
    const map = geometry(area);
    const active = Array.from({ length: minutes }, () => []);
    let nextId = 0;

    for (let minute = -12; minute < minutes; minute++) {
      const rate = arrivalRate(area, profile, minute, reference);
      const arrivals = Math.round(rate * (0.77 + 0.46 * random()));
      for (let i = 0; i < arrivals; i++) {
        const wanders = random() < 0.18;
        const routes = wanders ? map.wander : map.routes;
        const route = routes[Math.floor(random() * routes.length)];
        const born = 60 * minute + 60 * random();
        const speed = wanders ? 0.43 + 0.35 * random() : 0.75 + 0.68 * random();
        const end = born + (wanders ? 85 + 255 * random() : route.length / speed);
        const walker = { id: nextId++, route, born, speed, end, wanders };
        const first = Math.max(0, Math.floor(born / 60));
        const last = Math.min(minutes - 1, Math.floor(end / 60));
        for (let m = first; m <= last; m++) active[m].push(walker);
      }
    }
    return { active, sensors: map.sensors };
  }

  function snapshot(session, t, withPeople = false) {
    const time = Math.max(0, Math.min(seconds, t));
    const counts = new Array(session.sensors.length).fill(0);
    const people = withPeople ? [] : null;
    for (const walker of session.active[Math.floor(time / 60)]) {
      if (walker.born > time || walker.end <= time) continue;
      const [x, y] = position(walker, time);
      let mask = 0;
      for (let i = 0; i < session.sensors.length; i++) {
        if (inView(session.sensors[i], x, y)) {
          counts[i]++;
          mask |= 1 << i;
        }
      }
      if (people) people.push({ x, y, mask, id: walker.id, wanders: walker.wanders });
    }
    return { counts, people };
  }

  function minuteMean(session, minute, through = 59) {
    const means = new Array(session.sensors.length).fill(0);
    let samples = 0;
    for (const offset of sampleOffsets) {
      if (offset > through) break;
      const { counts } = snapshot(session, 60 * minute + offset);
      counts.forEach((count, i) => { means[i] += count; });
      samples++;
    }
    return means.map(mean => mean / samples);
  }

  function series(session) {
    const result = session.sensors.map(() => []);
    for (let minute = 0; minute < minutes; minute++) {
      minuteMean(session, minute).forEach((mean, i) => result[i].push(mean));
    }
    return result;
  }

  return { startHour, minutes, seconds, buildSession, snapshot, minuteMean, series, inView };
})();
