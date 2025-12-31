require("./simulation.js");

const study = globalThis.CorridorStudy;
const rows = [];
for (const density of ["quiet", "busy"]) {
  const schedules = Array.from({ length: 8 }, (_, index) => study.arrivals(density, index + 1));
  for (const [policy, label] of Object.entries(study.policies)) {
    const result = { arrivals: 0, completed: 0, overlaps: 0, crossingSeconds: 0 };
    for (const schedule of schedules) {
      const run = study.run(schedule, policy);
      result.arrivals += run.total;
      result.completed += run.finished;
      result.overlaps += run.events;
      result.crossingSeconds += run.crossingTotal;
    }
    rows.push({
      density, policy: label, overlaps: result.overlaps,
      completed: result.completed + "/" + result.arrivals,
      meanSeconds: (result.crossingSeconds / result.completed).toFixed(2)
    });
  }
}
console.table(rows);
