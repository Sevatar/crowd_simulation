"use strict";

(() => {
  const study = CorridorStudy;
  const get = id => document.getElementById(id);
  const density = get("density");
  const policy = get("policy");
  const time = get("time");
  const play = get("play");
  const clock = get("clock");
  const demoSeed = 3;

  const panels = ["baseline", "comparison"].map(id => ({
    canvas: get(id + "-view"), events: get(id + "-events"),
    completed: get(id + "-completed"), crossing: get(id + "-crossing")
  }));
  let t = 0;
  let playing = !matchMedia("(prefers-reduced-motion: reduce)").matches;
  let lastFrame = 0;

  function stroke(context, x1, y1, x2, y2) {
    context.beginPath();
    context.moveTo(x1, y1);
    context.lineTo(x2, y2);
    context.stroke();
  }

  function paint({ canvas, events, completed, crossing, run }) {
    const frame = run.frames[Math.round(t * study.frameRate)];
    const context = canvas.getContext("2d");
    const ratio = Math.min(2, devicePixelRatio || 1);
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    const { length, width, radius } = study.corridor;
    const scale = Math.min((w - 36) / length, (h - 44) / width);
    const x0 = (w - length * scale) / 2;
    const y0 = (h - width * scale) / 2;
    const x1 = x0 + length * scale;
    const y1 = y0 + width * scale;

    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.fillStyle = "#eef1ec";
    context.fillRect(0, 0, w, h);
    context.fillStyle = "#fbfcf8";
    context.fillRect(x0, y0, length * scale, width * scale);
    context.lineWidth = 1;
    context.font = "11px system-ui";
    context.textAlign = "center";
    for (let metre = 0; metre <= length; metre += 4) {
      const x = x0 + metre * scale;
      context.strokeStyle = "#e0e6df";
      stroke(context, x, y0, x, y1);
      context.fillStyle = "#50655a";
      context.fillText(metre + " m", x, y1 + 17);
    }
    context.strokeStyle = "#cdd9cf";
    context.setLineDash([5, 5]);
    stroke(context, x0, (y0 + y1) / 2, x1, (y0 + y1) / 2);
    context.setLineDash([]);
    context.strokeStyle = "#6d8377";
    context.lineWidth = 2;
    stroke(context, x0, y0, x1, y0);
    stroke(context, x0, y1, x1, y1);

    for (const [x, y, direction, touching, vx, vy] of frame.points) {
      const px = x0 + x * scale;
      const py = y0 + y * scale;
      const fill = direction > 0 ? "#176780" : "#a96320";
      context.strokeStyle = fill;
      context.lineWidth = 1.3;
      stroke(context, px, py, px + vx * scale * .47, py + vy * scale * .47);
      context.fillStyle = fill;
      context.beginPath();
      context.arc(px, py, radius * scale, 0, 2 * Math.PI);
      context.fill();
      if (touching) {
        context.strokeStyle = "#c03950";
        context.lineWidth = 1.8;
        context.beginPath();
        context.arc(px, py, radius * scale + 2, 0, 2 * Math.PI);
        context.stroke();
      }
    }
    events.textContent = frame.events;
    completed.textContent = frame.finished + " / " + run.total;
    crossing.textContent = frame.crossingSeconds === null ? "—" : frame.crossingSeconds.toFixed(2) + " s";
  }

  function render() {
    time.value = t;
    clock.textContent = t.toFixed(1) + " s / " + study.duration + " s";
    time.setAttribute("aria-valuetext", t.toFixed(1) + " seconds");
    for (const panel of panels) paint(panel);
  }

  function resize() {
    const ratio = Math.min(2, devicePixelRatio || 1);
    for (const { canvas } of panels) {
      canvas.width = Math.round(canvas.clientWidth * ratio);
      canvas.height = Math.round(canvas.clientHeight * ratio);
    }
    render();
  }

  function chooseRuns() {
    const shared = study.arrivals(density.value, demoSeed);
    panels[0].run = study.run(shared, "straight", true);
    panels[1].run = study.run(shared, policy.value, true);
    get("comparison-title").textContent = study.policies[policy.value];
    panels[1].canvas.setAttribute("aria-label", "Animated corridor using " + study.policies[policy.value]);
    t = 0;
    render();
  }

  function setPlaying(value) {
    playing = value;
    play.textContent = value ? "Pause" : "Play";
  }

  function advance(now) {
    if (playing && lastFrame) {
      t = Math.min(study.duration, t + Math.min(.1, (now - lastFrame) / 1000));
      render();
      if (t === study.duration) setPlaying(false);
    }
    lastFrame = now;
    requestAnimationFrame(advance);
  }

  density.addEventListener("change", chooseRuns);
  policy.addEventListener("change", chooseRuns);
  time.addEventListener("input", () => {
    t = time.valueAsNumber;
    render();
  });
  play.addEventListener("click", () => {
    if (t === study.duration) t = 0;
    setPlaying(!playing);
    render();
  });

  setPlaying(playing);
  chooseRuns();
  resize();
  const observer = new ResizeObserver(resize);
  panels.forEach(({ canvas }) => observer.observe(canvas));
  document.body.dataset.ready = "true";
  requestAnimationFrame(advance);
})();
