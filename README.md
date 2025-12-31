# Crowd Simulation

Animate individual pedestrians around obstacles and compare crowd flow across virtual camera views.

## Quba Avenue, Madinah

[![Animated Quba Avenue dashboard showing pedestrians, virtual camera views, and six live count charts](examples/plaza/quba-avenue.gif)](examples/plaza/index.html#quba-avenue)

The dashboard shows the midday surge across all six camera views.

## Grand Mosque west forecourt, Makkah

[![Close-up animation of pedestrians walking through the Grand Mosque west forecourt and its virtual camera views](examples/plaza/haram-west.gif)](examples/plaza/index.html#haram-west)

The map close-up follows the evening surge at a slower playback speed.

## Run locally

Open [the map explorer](examples/plaza/index.html#quba-avenue) from your local checkout in a modern browser. It runs offline. Select a location and a synthetic demand scenario, then play, change speed, or drag the time slider. Click a numbered camera to highlight its field of view. Each camera shows its live headcount, running minute mean, and a reference curve, with fixed axes across scenarios.

## All locations

The map explorer includes five locations.

| City | Locations |
| --- | --- |
| Madinah | Quba Avenue, Prophet’s Mosque north forecourt |
| Makkah | Grand Mosque west forecourt, Ajyad south approach, Al-Marwah approach |

Each scenario simulates 12 hours of activity from 09:00 to 21:00. A shared crowd follows wall-checked routes and some pedestrians wander within a small walkable region. A camera counts each pedestrian whose current position lies inside its virtual footprint. Minute means use four snapshots spaced 15 seconds apart. The reference is a second simulated run with its own seed and arrival profile. Pedestrians, camera placements, and arrival rates are synthetic.

The original [sandbox](index.html) is available alongside the map explorer.

## Map data and licensing

The base maps use OpenStreetMap buildings and paths. See [map data and regeneration](examples/plaza/MAP_DATA.md) for source bounds and build steps. Map data © OpenStreetMap contributors, licensed under the Open Database License. The simulator code is licensed under [Apache 2.0](LICENSE). [OpenStreetMap attribution and licensing](https://www.openstreetmap.org/copyright)
