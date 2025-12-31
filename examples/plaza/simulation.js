"use strict";

globalThis.PlazaSimulation = (() => {
  const startHour = 9;
  const minutes = 12 * 60;
  const seconds = minutes * 60 - 1;
  const profiles = {
    midday: { seed: 1357, peaks: [[195, 40, 50], [480, 72, 12]] },
    evening: { seed: 2017, peaks: [[205, 68, 13], [560, 52, 51]] }
  };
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

  function coverageGrid(area, sensors) {
    const columns = Math.ceil(area.width) + 1;
    const rows = Math.ceil(area.height) + 1;
    const inside = new Uint8Array(columns * rows);
    const boundary = new Uint8Array(inside.length);
    sensors.forEach((sensor, i) => {
      const bit = 1 << i;
      const outline = sensor.outline;
      for (let j = 0; j < outline.length; j++) {
        const [ax, ay] = outline[j];
        const [bx, by] = outline[(j + 1) % outline.length];
        const low = Math.min(ay, by);
        const high = Math.max(ay, by);
        for (let y = Math.floor(low); y <= Math.floor(high); y++) {
          const atTop = ay === by ? ax : ax + (bx - ax) * (Math.max(y, low) - ay) / (by - ay);
          const atBottom = ay === by ? bx : ax + (bx - ax) * (Math.min(y + 1, high) - ay) / (by - ay);
          const left = Math.max(0, Math.floor(Math.min(atTop, atBottom) - 1e-9));
          const right = Math.min(columns - 1, Math.floor(Math.max(atTop, atBottom) + 1e-9));
          for (let x = left; x <= right; x++) {
            boundary[y * columns + x] |= bit;
          }
        }
      }
      // Every interior point of a cell untouched by the outline has the same membership.
      const [left, top, right, bottom] = sensor.bounds.map(Math.floor);
      for (let y = top; y <= bottom; y++) {
        for (let x = left; x <= right; x++) {
          const cell = y * columns + x;
          if (!(boundary[cell] & bit) && inView(sensor, x + .5, y + .5)) inside[cell] |= bit;
        }
      }
    });
    return { columns, inside, boundary };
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
      sensors,
      coverage: coverageGrid(area, sensors)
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
    return { active, sensors: map.sensors, coverage: map.coverage };
  }

  function snapshot(session, t, withPeople = false) {
    const time = Math.max(0, Math.min(seconds, t));
    const counts = new Array(session.sensors.length).fill(0);
    const people = withPeople ? [] : null;
    const { columns, inside, boundary } = session.coverage;
    for (const walker of session.active[Math.floor(time / 60)]) {
      if (walker.born > time || walker.end <= time) continue;
      const [x, y] = position(walker, time);
      const cell = Math.floor(y) * columns + Math.floor(x);
      let mask = inside[cell] ?? 0;
      for (let pending = boundary[cell]; pending; pending &= pending - 1) {
        const bit = pending & -pending;
        if (inView(session.sensors[31 - Math.clz32(bit)], x, y)) mask |= bit;
      }
      for (let visible = mask; visible; visible &= visible - 1) {
        counts[31 - Math.clz32(visible & -visible)]++;
      }
      if (people) people.push({ x, y, mask, id: walker.id, wanders: walker.wanders });
    }
    return { counts, people };
  }

  function series(session) {
    const result = session.sensors.map(() => new Uint16Array(seconds + 1));
    for (let second = 0; second <= seconds; second++) {
      const { counts } = snapshot(session, second);
      for (let i = 0; i < counts.length; i++) result[i][second] = counts[i];
    }
    return result;
  }

  function windowMeans(values, width) {
    if (width === 1) return values;
    const means = new Float64Array(Math.ceil(values.length / width));
    for (let i = 0; i < means.length; i++) {
      const start = i * width;
      const end = Math.min(start + width, values.length);
      let sum = 0;
      for (let second = start; second < end; second++) sum += values[second];
      means[i] = sum / (end - start);
    }
    return means;
  }

  return { startHour, minutes, seconds, buildSession, snapshot, series, windowMeans, inView };
})();
