"""Convert local OpenStreetMap XML extracts into offline crowd example maps."""

import argparse
import json
from pathlib import Path
from xml.etree import ElementTree as ET

import numpy as np
from scipy.sparse import csr_matrix
from scipy.sparse.csgraph import connected_components, shortest_path
from shapely import (
    LineString, Point, Polygon, box, contains_xy, intersects_xy, make_valid, union_all,
)


AREAS = {
    "nabawi-north": (
        "Prophet’s Mosque north forecourt", "Madinah", "North forecourt",
        (39.6080, 24.46972, 39.6132, 24.47215),
    ),
    "quba-avenue": (
        "Quba Avenue", "Madinah", "Pedestrian avenue",
        (39.6096, 24.4616, 39.6132, 24.46495),
    ),
    "haram-west": (
        "Grand Mosque west forecourt", "Makkah", "West forecourt",
        (39.8228, 21.42145, 39.82575, 21.42415),
    ),
    "ajyad-south": (
        "Ajyad south approach", "Makkah", "South approach",
        (39.8253, 21.42010, 39.82895, 21.42235),
    ),
    "al-marwah": (
        "Al-Marwah approach", "Makkah", "Northeast approach",
        (39.8270, 21.42320, 39.83055, 21.42580),
    ),
}
PATH_WIDTH = {"pedestrian": 14, "footway": 9, "path": 7, "steps": 4}
METRES_PER_DEGREE = 111_195


def parts(geometry, kind):
    if geometry.geom_type == kind:
        yield geometry
    elif hasattr(geometry, "geoms"):
        for member in geometry.geoms:
            yield from parts(member, kind)


def points(line):
    return [[round(x, 2), round(y, 2)] for x, y, *_ in line.coords]


def graph_for(space, width, height):
    spacing = 3.4
    columns, rows = np.meshgrid(np.arange(spacing, width, spacing), np.arange(spacing, height, spacing))
    xy = np.column_stack((columns.ravel(), rows.ravel()))
    usable = contains_xy(space, xy[:, 0], xy[:, 1])
    nodes = xy[usable]
    index = np.full(len(xy), -1)
    index[usable] = np.arange(len(nodes))
    index = index.reshape(columns.shape)
    links = []
    for row, col in zip(*np.where(index >= 0), strict=True):
        a = index[row, col]
        for dy, dx in ((0, 1), (1, 0), (1, 1), (1, -1)):
            ys, xs = row + dy, col + dx
            if not (0 <= ys < index.shape[0] and 0 <= xs < index.shape[1]):
                continue
            b = index[ys, xs]
            if b < 0 or not space.covers(LineString([nodes[a], nodes[b]])):
                continue
            distance = float(np.linalg.norm(nodes[a] - nodes[b]))
            links.extend(((a, b, distance), (b, a, distance)))
    if not links:
        raise ValueError("Extract has no connected pedestrian paths.")
    starts, ends, lengths = zip(*links)
    graph = csr_matrix((lengths, (starts, ends)), shape=(len(nodes), len(nodes)))
    _, groups = connected_components(graph)
    largest = groups == np.argmax(np.bincount(groups))
    return nodes[largest], graph[largest][:, largest]


def prune(path, space):
    """Remove unnecessary waypoints when a direct segment remains walkable."""
    i = 0
    result = [path[0]]
    while i < len(path) - 1:
        stop = min(i + 12, len(path) - 1)
        while stop > i + 1 and not space.covers(LineString([path[i], path[stop]])):
            stop -= 1
        result.append(path[stop])
        i = stop
    return np.round(result, 2).tolist()


def make_routes(grid, graph, walking, rng):
    roots = rng.choice(len(grid), 65, replace=False)
    costs, previous = shortest_path(graph, directed=False, indices=roots, return_predecessors=True)
    routes = []
    wander = []
    for index, source in enumerate(roots):
        distance = costs[index]
        far = np.flatnonzero((distance > min(55, np.percentile(distance, 68))) & (distance < 255))
        if len(far) < 2:
            far = np.argsort(distance)[-2:]
        for destination in rng.choice(far, 2, replace=False):
            route = [int(destination)]
            while route[-1] != source:
                route.append(int(previous[index, route[-1]]))
            routes.append(prune(grid[route[::-1]], walking))

        # Preserve turns in the wandering route and prefer a direction
        # other than the one the pedestrian just walked.
        route = [int(source)]
        for _ in range(29):
            last = route[-1]
            neighbours = graph.indices[graph.indptr[last]:graph.indptr[last + 1]]
            local = [int(node) for node in neighbours if distance[node] < 22]
            least_recent = [node for node in local if node not in route[-4:]]
            no_retrace = [node for node in local if node not in route[-2:]]
            route.append(int(rng.choice(least_recent or no_retrace or local)))
        while route[-1] != source:
            route.append(int(previous[index, route[-1]]))
        wander.append(np.round(grid[route], 2).tolist())
    return routes, wander


def route_samples(routes):
    samples = []
    for route in routes:
        for a, b in zip(route, route[1:]):
            steps = max(1, int(np.linalg.norm(np.subtract(b, a)) / 5))
            samples.extend(np.linspace(a, b, steps, endpoint=False))
    return np.asarray(samples)


def make_sensors(nodes, width, height, buildings, trails, rng):
    # Select illustrative views that see the generated paths and are spread across the area.
    candidates = rng.choice(len(nodes), min(len(nodes), 100), replace=False)
    headings = np.deg2rad(np.arange(0, 360, 15))
    half_angle = np.deg2rad(40)
    distance_steps = np.arange(1., 59.)
    views = []
    for index in candidates:
        center = nodes[index]
        x, y = center
        relative = trails - center
        distance = np.linalg.norm(relative, axis=1)
        nearby = relative[(distance > 3) & (distance < 58)]
        if len(nearby) < 12:
            continue
        angles = np.arctan2(nearby[:, 0], -nearby[:, 1])
        offset = (angles[:, None] - headings + np.pi) % (2 * np.pi) - np.pi
        direction_scores = (abs(offset) < half_angle).sum(axis=0)
        best = None
        for i in np.argsort(direction_scores)[-4:]:
            angle = headings[i]
            arc = np.linspace(angle - half_angle, angle + half_angle, 29)
            dx, dy = np.sin(arc), -np.cos(arc)
            tx = x + dx[:, None] * distance_steps
            ty = y + dy[:, None] * distance_steps
            blocked = (tx < 0) | (tx > width) | (ty < 0) | (ty > height)
            blocked |= intersects_xy(buildings, tx, ty)
            extent = np.where(blocked.any(axis=1), blocked.argmax(axis=1), 58)
            outline = np.vstack((center, np.column_stack((x + extent * dx, y + extent * dy))))
            visible = contains_xy(Polygon(outline), x + nearby[:, 0], y + nearby[:, 1]).sum()
            if best is None or visible > best[0]:
                best = (visible, center, int(np.rad2deg(angle).round()), outline)
        if best[0] > 0:
            views.append(best)
    chosen = []
    while len(chosen) < 6:
        def coverage(view):
            gap = min((float(np.linalg.norm(view[1] - other[1])) for other in chosen), default=90)
            return min(gap / 75, 1.2) * np.sqrt(view[0])

        if not views:
            raise ValueError("Extract has too few visible pedestrian paths for six virtual views.")
        selected = max(range(len(views)), key=lambda index: coverage(views[index]))
        chosen.append(views.pop(selected))
    return [
        dict(id=chr(65 + i), position=np.round(center, 2).tolist(), heading=heading,
             angle=80, outline=np.round(outline, 2).tolist())
        for i, (_, center, heading, outline) in enumerate(chosen)
    ]


def convert(key, source, seed):
    title, city, description, bounds = AREAS[key]
    west, south, east, north = bounds
    longitude_scale = METRES_PER_DEGREE * np.cos(np.deg2rad((north + south) / 2))
    width = (east - west) * longitude_scale
    height = (north - south) * METRES_PER_DEGREE
    viewport = box(0, 0, width, height)
    osm = ET.parse(source).getroot()
    nodes = {
        n.attrib["id"]: (
            (float(n.attrib["lon"]) - west) * longitude_scale,
            (north - float(n.attrib["lat"])) * METRES_PER_DEGREE,
        )
        for n in osm.findall("node")
    }

    structures = []
    roads = []
    walkways = []
    for way in osm.findall("way"):
        tags = {tag.attrib["k"]: tag.attrib["v"] for tag in way.findall("tag")}
        refs = [node.attrib["ref"] for node in way.findall("nd")]
        if len(refs) < 2 or any(ref not in nodes for ref in refs):
            continue
        coords = [nodes[ref] for ref in refs]
        if len(coords) >= 4 and refs[0] == refs[-1] and tags.get("building") not in (None, "no"):
            building = make_valid(Polygon(coords)).intersection(viewport)
            structures.extend(parts(building, "Polygon"))
        kind = tags.get("highway")
        if not kind:
            continue
        line = LineString(coords).intersection(viewport)
        for piece in parts(line, "LineString"):
            if piece.length < 1:
                continue
            roads.append([kind, points(piece.simplify(.2))])
            if kind in PATH_WIDTH and tags.get("layer", "0") in ("0", ""):
                walkways.append(piece.buffer(PATH_WIDTH[kind]))

    buildings = union_all(structures)
    walking = union_all(walkways).buffer(.5).intersection(viewport.buffer(-2.))
    walking = walking.difference(buildings.buffer(1.35))
    grid, graph = graph_for(walking, width, height)
    if len(grid) < 65:
        raise ValueError(f"{key} has insufficient connected walking space.")
    rng = np.random.default_rng(seed)
    routes, wander = make_routes(grid, graph, walking, rng)
    connected = union_all([Point(x, y).buffer(6) for x, y in grid]).intersection(walking)
    surfaces = [points(p.exterior) for p in parts(connected, "Polygon") if p.area > 15]
    tolerance = walking.buffer(.02)
    for path in routes + wander:
        assert all(tolerance.covers(LineString([a, b])) for a, b in zip(path, path[1:])), key
    return dict(
        id=key, name=title, city=city, description=description,
        width=round(width, 2), height=round(height, 2), bounds=list(bounds),
        buildings=[points(p.exterior) for p in structures if p.area > 5],
        roads=roads, paths=surfaces, routes=routes, wander=wander,
        sensors=make_sensors(grid, width, height, buildings, route_samples(routes + wander), rng),
        seed=seed,
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("extracts", type=Path)
    parser.add_argument("--output", type=Path, default=Path(__file__).with_name("areas.js"))
    options = parser.parse_args()
    complete = []
    for index, key in enumerate(AREAS):
        scene = convert(key, options.extracts / (key + ".osm"), 8171 + 317 * index)
        complete.append(scene)
        print(key, len(scene["routes"]), "through routes,", len(scene["wander"]), "wandering routes", flush=True)
    marker = "// Map features © OpenStreetMap contributors, ODbL https://www.openstreetmap.org/copyright\n"
    payload = json.dumps(complete, ensure_ascii=False, separators=(",", ":"))
    options.output.write_text(marker + "globalThis.PLAZA_AREAS = " + payload + ";\n", encoding="utf-8")
