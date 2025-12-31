"use strict";

(() => {
  const sim = PlazaSimulation;
  const get = id => document.getElementById(id);
  const place = get("place");
  const scenario = get("scenario");
  const speed = get("speed");
  const slider = get("time");
  const play = get("play");
  const map = get("map");
  const mapLayer = document.createElement("canvas");
  const cache = new Map();
  const startSecond = (12 - sim.startHour) * 3600;
  const timelineEnd = sim.minutes * 60;
  const colors = { mean: "#ae501d", reference: "#5d7795", grid: "#dce3dc", text: "#475c50" };

  let area;
  let session;
  let charts = [];
  let axes;
  let selected = 0;
  let transform;
  let clock = startSecond;
  let playing = !matchMedia("(prefers-reduced-motion: reduce)").matches;
  let previousFrame = 0;
  let lastRender = -1000;

  function frameSize(canvas, width = canvas.clientWidth, height = canvas.clientHeight) {
    const ratio = Math.min(2, devicePixelRatio || 1);
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    const context = canvas.getContext("2d");
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    return { context, width, height };
  }

  function path(context, points, close = false) {
    if (!points.length) return;
    context.beginPath();
    context.moveTo(...transform.screen(...points[0]));
    for (const point of points.slice(1)) context.lineTo(...transform.screen(...point));
    if (close) context.closePath();
  }

  function dot(context, x, y, size, color) {
    context.fillStyle = color;
    context.beginPath();
    context.arc(x, y, size, 0, Math.PI * 2);
    context.fill();
  }

  function drawMapLayer() {
    const { width, height } = frameSize(map);
    const { context } = frameSize(mapLayer, width, height);
    const scale = Math.max(.01, Math.min((width - 38) / area.width, (height - 50) / area.height));
    const offsetX = (width - scale * area.width) / 2;
    const offsetY = (height - scale * area.height) / 2;
    transform = { scale, screen: (x, y) => [offsetX + scale * x, offsetY + scale * y] };

    context.fillStyle = "#f5f3eb";
    context.fillRect(0, 0, width, height);
    context.strokeStyle = "#e6e4d8";
    context.lineWidth = 0.7;
    for (let x = offsetX % (50 * scale); x < width; x += 50 * scale) {
      context.beginPath();
      context.moveTo(x, 0);
      context.lineTo(x, height);
      context.stroke();
    }
    for (let y = offsetY % (50 * scale); y < height; y += 50 * scale) {
      context.beginPath();
      context.moveTo(0, y);
      context.lineTo(width, y);
      context.stroke();
    }

    context.lineJoin = context.lineCap = "round";
    for (const polygon of area.paths) {
      path(context, polygon, true);
      context.fillStyle = "#dbe9da";
      context.fill();
      context.strokeStyle = "#c7dbca";
      context.lineWidth = 0.7;
      context.stroke();
    }
    for (const [kind, points] of area.roads) {
      const pedestrian = ["footway", "pedestrian", "steps", "path"].includes(kind);
      path(context, points);
      context.strokeStyle = pedestrian ? "#b7cdbb" : "#cec7b6";
      context.lineWidth = pedestrian ? 0.9 : 4.4;
      context.stroke();
      if (!pedestrian) {
        context.strokeStyle = "#fcfbf4";
        context.lineWidth = 2.9;
        context.stroke();
      }
    }
    for (const polygon of area.buildings) {
      path(context, polygon, true);
      context.fillStyle = "#e2dace";
      context.fill();
      context.strokeStyle = "#c6bbab";
      context.lineWidth = 0.85;
      context.stroke();
    }

    area.sensors.forEach((sensor, i) => {
      path(context, sensor.outline, true);
      context.fillStyle = i === selected ? "rgba(201,110,43,.28)" : "rgba(208,145,71,.13)";
      context.fill();
      context.strokeStyle = i === selected ? "#a14d21" : "#ad8658";
      context.lineWidth = i === selected ? 1.8 : 0.8;
      context.stroke();
    });

    const span = width > 460 ? 50 : 25;
    const left = 14;
    const bottom = height - 38;
    context.strokeStyle = "#405049";
    context.beginPath();
    context.moveTo(left, bottom - 3);
    context.lineTo(left, bottom);
    context.lineTo(left + span * scale, bottom);
    context.lineTo(left + span * scale, bottom - 3);
    context.stroke();
    context.font = "11px system-ui";
    context.textAlign = "left";
    context.fillStyle = colors.text;
    context.fillText(span + " m", left, bottom - 7);
    const north = width - 21;
    context.beginPath();
    context.moveTo(north, 24);
    context.lineTo(north - 5, 36);
    context.lineTo(north, 32);
    context.lineTo(north + 5, 36);
    context.closePath();
    context.fill();
    context.textAlign = "center";
    context.fillText("N", north, 18);
  }

  function drawMap(people) {
    const width = map.clientWidth;
    const height = map.clientHeight;
    const context = map.getContext("2d");
    context.drawImage(mapLayer, 0, 0, width, height);
    const flag = 1 << selected;
    const radius = Math.min(2.7, Math.max(1.65, transform.scale * 1.4));
    for (const person of people) {
      const [x, y] = transform.screen(person.x, person.y);
      const color = person.mask & flag ? "#a34619" : person.wanders ? "#458168" : "#244a3d";
      dot(context, x, y, radius, color);
    }
    area.sensors.forEach((sensor, i) => {
      const [x, y] = transform.screen(...sensor.position);
      dot(context, x, y, 9.8, "#fff");
      dot(context, x, y, 8.4, i === selected ? "#9a4216" : "#36584a");
      context.font = "bold 10px system-ui";
      context.fillStyle = "#fff";
      context.textAlign = "center";
      context.textBaseline = "middle";
      context.fillText(sensor.id, x, y + .2);
    });
  }

  function chartLayout(width, height) {
    return { left: 26, right: width - 10, top: 6, bottom: height - 16 };
  }

  function chartStatic(chart, index) {
    const { context, width, height } = frameSize(chart.background);
    frameSize(chart.cursor);
    const { left, right, top, bottom } = chartLayout(width, height);
    const maximum = axes[index];
    chart.cursor.setAttribute("aria-description",
      formatClock(0, false) + " to " + formatClock(timelineEnd, false) + ", 0 to " + maximum + " people");
    const px = minute => left + (right - left) * minute / sim.minutes;
    const py = value => bottom - (bottom - top) * value / maximum;
    context.font = "9px system-ui";
    context.strokeStyle = colors.grid;
    context.fillStyle = colors.text;
    context.textAlign = "right";
    context.textBaseline = "middle";
    for (const count of [0, maximum / 2, maximum]) {
      const y = py(count);
      context.beginPath();
      context.moveTo(left, y);
      context.lineTo(right, y);
      context.stroke();
      context.fillText(count, left - 4, y);
    }
    context.textAlign = "center";
    for (const minute of [0, sim.minutes / 4, sim.minutes / 2, 3 * sim.minutes / 4, sim.minutes]) {
      const x = px(minute);
      context.beginPath();
      context.moveTo(x, top);
      context.lineTo(x, bottom);
      context.stroke();
      context.fillText(formatClock(minute * 60, false), x + (minute === sim.minutes ? -8 : 0), bottom + 9);
    }

    function trace(values, color, dashed = false) {
      context.beginPath();
      values.forEach((value, minute) => {
        if (minute === 0) context.moveTo(px(minute), py(value));
        else context.lineTo(px(minute), py(value));
      });
      context.strokeStyle = color;
      context.lineWidth = dashed ? 0.9 : 1.25;
      context.setLineDash(dashed ? [3, 2] : []);
      context.stroke();
      context.setLineDash([]);
    }
    trace(session.reference[index], colors.reference, true);
    trace(session.means[index], colors.mean);
  }

  function formatClock(time, includeSeconds = true) {
    const whole = Math.floor(time);
    const parts = [sim.startHour + Math.floor(whole / 3600), Math.floor(whole / 60) % 60];
    if (includeSeconds) parts.push(whole % 60);
    return parts.map(item => String(item).padStart(2, "0")).join(":");
  }

  function drawAtTime() {
    const { counts, people } = sim.snapshot(session.simulated, clock, true);
    const minute = Math.floor(clock / 60);
    const rolling = sim.minuteMean(session.simulated, minute, clock % 60);
    drawMap(people);
    get("active-count").textContent = people.length;
    slider.value = Math.floor(clock);
    slider.setAttribute("aria-valuetext", formatClock(clock));
    get("clock").textContent = formatClock(clock);
    charts.forEach((chart, i) => {
      chart.count.textContent = counts[i];
      chart.mean.textContent = rolling[i].toFixed(1);
      chart.ref.textContent = session.reference[i][minute].toFixed(1);
      const canvas = chart.cursor;
      const width = canvas.clientWidth;
      const height = canvas.clientHeight;
      const context = canvas.getContext("2d");
      const { left, right, top, bottom } = chartLayout(width, height);
      const x = left + (right - left) * clock / timelineEnd;
      context.clearRect(0, 0, width, height);
      context.strokeStyle = "#325f4d";
      context.beginPath();
      context.moveTo(x, top);
      context.lineTo(x, bottom);
      context.stroke();
    });
  }

  function selectCamera(index) {
    selected = index;
    charts.forEach((chart, i) => {
      chart.root.classList.toggle("selected", i === index);
      chart.button.setAttribute("aria-pressed", String(i === index));
    });
    drawMapLayer();
    drawAtTime();
  }

  function chooseTime(seconds) {
    clock = Math.max(0, Math.min(sim.seconds, seconds));
    drawAtTime();
  }

  function makeCharts() {
    charts = area.sensors.map((sensor, i) => {
      const root = document.createElement("div");
      root.className = "camera";
      root.classList.toggle("selected", i === selected);
      root.innerHTML = '<div class="camera-head"><button class="camera-title" type="button"></button>' +
        '<div class="camera-stats"><span>Live <strong></strong></span><span>Mean <strong></strong></span>' +
        '<span>Ref <strong></strong></span></div></div><div class="chart-stack">' +
        '<canvas aria-hidden="true"></canvas><canvas></canvas></div>';
      const button = root.querySelector("button");
      button.textContent = "Camera " + sensor.id;
      button.setAttribute("aria-pressed", String(i === selected));
      button.addEventListener("click", () => selectCamera(i));
      const [count, mean, ref] = root.querySelectorAll("strong");
      const [background, cursor] = root.querySelectorAll("canvas");
      cursor.setAttribute("aria-label", "Camera " + sensor.id + " minute mean chart");
      cursor.addEventListener("click", event => {
        const { left, right } = chartLayout(cursor.clientWidth, cursor.clientHeight);
        const fraction = (event.offsetX - left) / (right - left);
        chooseTime(Math.round(fraction * sim.minutes) * 60);
      });
      return { root, button, count, mean, ref, background, cursor };
    });
    get("charts").replaceChildren(...charts.map(chart => chart.root));
  }

  function dataForArea() {
    if (cache.has(area.id)) return cache.get(area.id);
    const data = {};
    for (const { value } of scenario.options) {
      const simulated = sim.buildSession(area, value);
      const reference = sim.series(sim.buildSession(area, value, true));
      data[value] = { simulated, reference, means: sim.series(simulated) };
    }
    data.axes = area.sensors.map((_, i) => {
      const candidates = Object.values(data).flatMap(run => [
        ...run.reference[i], ...run.means[i]
      ]);
      return Math.max(4, 2 * Math.ceil(Math.max(...candidates) / 2));
    });
    cache.set(area.id, data);
    return data;
  }

  function resize() {
    drawMapLayer();
    charts.forEach(chartStatic);
    drawAtTime();
  }

  function showArea() {
    if (!area || place.value !== area.id) {
      area = PLAZA_AREAS.find(scene => scene.id === place.value);
      get("area-name").textContent = area.name;
      get("area-description").textContent = area.city + " · " + area.description;
      makeCharts();
      history.replaceState(null, "", "#" + area.id);
    }
    const data = dataForArea();
    axes = data.axes;
    session = data[scenario.value];
    resize();
  }

  function setPlaying(value) {
    playing = value;
    play.textContent = playing ? "Pause" : "Play";
    play.setAttribute("aria-label", playing ? "Pause simulation" : "Play simulation");
  }

  function advance(timestamp) {
    if (playing && previousFrame) clock += Math.min(0.1, (timestamp - previousFrame) / 1000) * +speed.value;
    previousFrame = timestamp;
    if (clock >= sim.seconds && playing) {
      clock = sim.seconds;
      setPlaying(false);
      drawAtTime();
    } else if (playing && timestamp - lastRender >= 30) {
      drawAtTime();
      lastRender = timestamp;
    }
    requestAnimationFrame(advance);
  }

  for (const scene of PLAZA_AREAS) place.add(new Option(scene.name, scene.id));
  const requested = location.hash.slice(1);
  place.value = PLAZA_AREAS.some(scene => scene.id === requested) ? requested : "quba-avenue";
  slider.max = sim.seconds;
  get("first-time").textContent = formatClock(0, false);
  get("last-time").textContent = formatClock(timelineEnd, false);
  place.addEventListener("change", showArea);
  scenario.addEventListener("change", showArea);
  slider.addEventListener("input", () => chooseTime(+slider.value));
  play.addEventListener("click", () => {
    if (clock >= sim.seconds) chooseTime(0);
    setPlaying(!playing);
  });
  map.addEventListener("click", event => {
    const distances = area.sensors.map(sensor => {
      const [x, y] = transform.screen(...sensor.position);
      return Math.hypot(x - event.offsetX, y - event.offsetY);
    });
    const nearest = Math.min(...distances);
    if (nearest <= 15) selectCamera(distances.indexOf(nearest));
  });
  setPlaying(playing);
  showArea();
  const observer = new ResizeObserver(resize);
  observer.observe(get("map"));
  observer.observe(get("charts"));
  document.body.dataset.ready = "true";
  requestAnimationFrame(advance);
})();
