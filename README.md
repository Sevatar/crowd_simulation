# Crowd Simulation

Animate individual pedestrians around obstacles and compare crowd flow across virtual camera views.

## Quba Avenue, Madinah

[![Animated Quba Avenue dashboard showing pedestrians, virtual camera views, and six live count charts](examples/plaza/quba-avenue.gif)](examples/plaza/index.html#quba-avenue)

The dashboard shows exact one-second headcounts during the midday surge.

## Grand Mosque west forecourt, Makkah

[![Close-up animation of pedestrians walking through the Grand Mosque west forecourt and its virtual camera views](examples/plaza/haram-west.gif)](examples/plaza/index.html#haram-west)

The map close-up follows the evening surge at a slower playback speed with a 47-second averaging window.

## Collision avoidance study

[![Side-by-side animation of pedestrians crossing a busy corridor with and without collision avoidance](examples/collision-study/busy-corridor.gif)](examples/collision-study/index.html)

Open [the corridor study](examples/collision-study/index.html) locally to replay the full run, change the arrival rate, or compare separation alone with look-ahead steering. Red rings mark overlapping pedestrians. The study adapts the sandbox's bidirectional corridor and its time-to-closest-approach idea into a controlled 16 m × 4 m model.

Each policy receives the same arrival times, starting lanes, speeds, and directions for a given seed. Separation pushes nearby pedestrians apart. Look-ahead steering also predicts whether two moving pedestrians will come within 0.76 m of each other in the next 1.4 seconds and steers them apart before they meet.

| Arrival rate | Policy | Overlap events | Completed crossings | Mean crossing time |
| --- | --- | ---: | ---: | ---: |
| Quiet | No avoidance | 394 | 208/208 | 12.23 s |
| Quiet | Separation only | 291 | 208/208 | 12.52 s |
| Quiet | Look-ahead + separation | 46 | 208/208 | 12.37 s |
| Busy | No avoidance | 1,401 | 416/416 | 12.24 s |
| Busy | Separation only | 846 | 416/416 | 12.57 s |
| Busy | Look-ahead + separation | 153 | 416/416 | 12.41 s |

Across eight seeds per arrival rate, look-ahead steering reduced overlap events by 89% in the busy runs and added 0.17 s to the mean crossing time relative to the baseline. An event begins when two simulated body discs overlap and can recur after the pair separates. The metrics describe this corridor model.

Rerun the study table from the repository root with Node.js.

```sh
node examples/collision-study/report.cjs
```

## Run locally

Open [the map explorer](examples/plaza/index.html#quba-avenue) from your local checkout in a modern browser. It runs offline. Select a location and a synthetic demand scenario, then play, change speed, or drag the time slider. Click a numbered camera to highlight its field of view. Set **Window (seconds)** to any whole number from **1 to 120**. At **1**, the chart shows exact headcounts. Larger values average successive one-second samples over the same windows for the simulation and reference. The axes stay fixed across scenarios and window sizes.

## All locations

The map explorer includes five locations.

| City | Locations |
| --- | --- |
| Madinah | Quba Avenue, Prophet’s Mosque north forecourt |
| Makkah | Grand Mosque west forecourt, Ajyad south approach, Al-Marwah approach |

Each scenario simulates 12 hours of activity from 09:00 to 21:00. A shared crowd follows wall-checked routes and some pedestrians wander within a small walkable region. A camera counts each pedestrian inside its virtual footprint once per second. Averaging windows start at 09:00. The last window uses the remaining samples when the chosen size does not divide the full day. The reference is a second simulated run with its own seed and arrival profile. Pedestrians, camera placements, and arrival rates are synthetic.

The original [sandbox](index.html) is available alongside the map explorer.

## Map data and licensing

The base maps use OpenStreetMap buildings and paths. See [map data and regeneration](examples/plaza/MAP_DATA.md) for source bounds and build steps. Map data © OpenStreetMap contributors, licensed under the Open Database License. The simulator code is licensed under [Apache 2.0](LICENSE). [OpenStreetMap attribution and licensing](https://www.openstreetmap.org/copyright)
