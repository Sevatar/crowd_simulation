# Crowd Simulation

Animate individual pedestrians around obstacles and compare crowd flow across virtual camera views.

## Quba Avenue, Madinah

![Quba Avenue simulation with map, pedestrians, camera views, and six time series](examples/plaza/quba-avenue.png)

Open [the map explorer](examples/plaza/index.html#quba-avenue) from your local checkout in a modern browser. It runs offline. Choose a location and a Friday or Saturday scenario, then play, change speed, or drag the time slider. Click a camera on the map or in the right panel to highlight its field of view. Each camera shows its live headcount, running minute mean, and a reference curve, with fixed axes when switching days.

## Grand Mosque west forecourt, Makkah

![Grand Mosque west forecourt simulation with a shared crowd, six virtual camera views, and minute-average plots](examples/plaza/haram-west.png)

[Open the Makkah example in your local checkout](examples/plaza/index.html#haram-west).

## All locations

The map explorer includes five locations.

| City | Locations |
| --- | --- |
| Madinah | Quba Avenue, Prophet’s Mosque north forecourt |
| Makkah | Grand Mosque west forecourt, Ajyad south approach, Al-Marwah approach |

Each scenario runs from 11:00 through 21:14. A shared crowd follows wall-checked routes and some pedestrians wander within a small walkable region. A camera counts each pedestrian whose current position lies inside its virtual footprint. Minute means use four snapshots spaced 15 seconds apart. The reference is a second simulated run with its own seed and arrival profile. Pedestrians, camera placements, and arrival rates are synthetic.

The original [sandbox](index.html) is available alongside the map explorer.

## Map data and licensing

The base maps use OpenStreetMap buildings and paths. See [map data and regeneration](examples/plaza/MAP_DATA.md) for source bounds and build steps. Map data © OpenStreetMap contributors, licensed under the Open Database License. The simulator code is licensed under [Apache 2.0](LICENSE). [OpenStreetMap attribution and licensing](https://www.openstreetmap.org/copyright)
