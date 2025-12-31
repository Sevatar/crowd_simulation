# Map data and regeneration

The map features embedded in `areas.js` are derived from OpenStreetMap and available under the Open Database License 1.0. The coordinates are projected to local metres. Pedestrian paths are buffered and clipped against building outlines before generating routes. Virtual camera positions, sightlines, routes, and crowd profiles are illustrative. © OpenStreetMap contributors. [OpenStreetMap copyright and license](https://www.openstreetmap.org/copyright) · [ODbL 1.0 text](https://opendatacommons.org/licenses/odbl/1-0/)

To rebuild the bundled maps, save each bounding-box extract from the [OpenStreetMap map API](https://wiki.openstreetmap.org/wiki/API_v0.6#Retrieving_map_data_by_bounding_box) as the named XML file in an `extracts` directory. Coordinates below are west, south, east, north.

| Extract | Bounding box |
| --- | --- |
| `nabawi-north.osm` | `39.6080,24.46972,39.6132,24.47215` |
| `quba-avenue.osm` | `39.6096,24.4616,39.6132,24.46495` |
| `haram-west.osm` | `39.8228,21.42145,39.82575,21.42415` |
| `ajyad-south.osm` | `39.8253,21.42010,39.82895,21.42235` |
| `al-marwah.osm` | `39.8270,21.42320,39.83055,21.42580` |

Run these commands from the repository root.

```sh
python -m pip install numpy scipy "shapely>=2"
python examples/plaza/build_areas.py extracts
```

The exporter writes `areas.js`. The viewer loads that file directly and needs no tile service or API key at runtime. Changes in OpenStreetMap may change the resulting routes.
