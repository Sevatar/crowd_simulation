"""
Replay crowd simulation from CSV files with destinations, fires, agents, and VEHICLES.

This script loads previously recorded agent, obstacle, and vehicle CSV files and
animates a crowd in Blender. Extended to support vehicles from vehicle_record CSV.

The expected CSV files are:

* Agents CSV (e.g. ``crowd_record_YYYY-MM-DDTHH-MM-SS.csv``)
    Columns: ``time_s,agent_id,x,y,z,yaw_deg[,speed_mps]``

* Obstacles CSV (e.g. ``obstacle_record_YYYY-MM-DDTHH-MM-SS.csv``)
    Columns: ``time_added,type,id,x,y,z``.

* Vehicles CSV (e.g. ``vehicle_record_YYYY-MM-DDTHH-MM-SS.csv``)
    Columns: ``time_s,vehicle_id,x,y,z,yaw_deg,speed_mps,spawn_time,despawn_time``

* Vehicle Paths CSV (optional, for road visualization)
    Columns: ``path_id,road_index,sample_index,t,x,y,z,angle_deg,lane_width,length,control_point_index``
"""

import bpy
import csv
import os
import math
import glob
import random

# --------------------------------------------------------------------
# Data library and asset imports

# Define the path to the external Blender file and the collection name
# containing your walker meshes.
filepath = r"C:/Users/infid/Documents/peoplGoingPlaces_wExtraPeople_v1.blend"
collection_name = "Collection"

# Load the library data from the external file (with error handling)
try:
    if os.path.isfile(filepath):
        with bpy.data.libraries.load(filepath, link=False) as (data_from, data_to):
            data_to.collections = ["people textured"]

        # If the collection was successfully loaded, link it to the current scene
        if data_to.collections and data_to.collections[0]:
            appended_collection = data_to.collections[0]
            bpy.context.scene.collection.children.link(appended_collection)
            print(f"Collection '{appended_collection.name}' appended successfully.")
        else:
            print(f"Collection '{collection_name}' not found in '{filepath}'.")
    else:
        print(f"[walkers] People library not found: {filepath} (skipping)")
except Exception as e:
    print(f"[walkers] Error loading people library: {e}")

# Hide the donor material collection by default.
donor = bpy.data.collections.get("people textured")
if donor:
    donor.hide_viewport = True

# --------------------------------------------------------------------
# Configuration

# ============================================================================
# ENABLE/DISABLE SECTIONS - Set to False to skip loading that component
# ============================================================================
ENABLE_AGENTS = True          # Load agents from CSV and create walkers
ENABLE_OBSTACLES = True       # Load obstacles (fires, walls, destinations, buildings, etc.)
ENABLE_VEHICLES = True        # Load vehicles from CSV
ENABLE_ROADS = True           # Load road geometry from vehicle paths CSV
ENABLE_WALKERS = True         # Attach Alembic walker meshes to agents

filename_suffix = "headless_2025-12-08T09-18-48-204Z"  # Optional suffix to append to all output names
# Paths to the recorded CSV files (set to None or "" to skip).
AGENTS_CSV    = f"C:/Users/infid/Documents/crowd_record_{filename_suffix}.csv"
OBSTACLES_CSV = f"C:/Users/infid/Documents/obstacle_record_{filename_suffix}.csv"
VEHICLES_CSV  = f"C:/Users/infid/Documents/vehicle_record_{filename_suffix}.csv"
VEHICLE_PATHS_CSV = f"C:/Users/infid/Documents/vehicle_path_record_{filename_suffix}.csv"

# Per‑person Alembics (export each loop once)
ABC_DIR              = r"C:/Users/infid/Documents/walker_cycle"
ABC_PATTERN          = "walker_*.abc"
RANDOM_SEED          = 1337
UNIQUE_BEFORE_REPEAT = True

# Optional random walker materials
ASSIGN_DONOR_MATERIALS = True
DONOR_COLLECTION_NAME  = "people textured"

# --------------------------------------------------------------------
# FIRE ASSET CONFIGURATION
# --------------------------------------------------------------------
FIRE_ASSET_BLEND = r"C:/Users/infid/Documents/crowd_simulation_assets/fire_small.blend"
FIRE_COLLECTION  = "Fire"
FIRE_IMPORT_METHOD = "APPEND"
FIRE_GLOBAL_SCALE    = 0.1
FIRE_USE_CSV_SCALE   = True
FIRE_UNIFORM_SCALE_COLS = ("fire_scale", "scale", "radius")
FIRE_XYZ_SCALE_COLS     = ("scale_x", "scale_y", "scale_z")
FIRE_RANDOM_Z_ROT   = True
FIRE_INSTANCE_NAME_PREFIX = "FireCSV_"

# --------------------------------------------------------------------
# Destination collection asset
DEST_ASSET_BLEND = r"C:/Users/infid/Documents/destination.blend"
DEST_COLLECTION  = 'Destination'
DEST_GLOBAL_SCALE = 1.0
DEST_RANDOM_Z_ROT = False
DEST_INSTANCE_PREFIX = "Destination_"

# --------------------------------------------------------------------
# CAR ASSET CONFIGURATION (NEW)
# --------------------------------------------------------------------
# List of car blend files - one will be chosen randomly for each vehicle
CAR_ASSET_BLENDS = [
    r"C:/Users/infid/Documents/car_1.blend",
    r"C:/Users/infid/Documents/car_2.blend",
    r"C:/Users/infid/Documents/car_3.blend",
    r"C:/Users/infid/Documents/car_4.blend",
    r"C:/Users/infid/Documents/car_5.blend",
    r"C:/Users/infid/Documents/car_6.blend",
    r"C:/Users/infid/Documents/car_7.blend",
    r"C:/Users/infid/Documents/car_8.blend",
]

# Collection name inside each car blend file (from your screenshot: "car")
CAR_COLLECTION = "car"

# Import method: "APPEND" (copy into scene) or "LINK" (reference)
CAR_IMPORT_METHOD = "APPEND"

# Car scale - adjust to match your scene scale
# Multiplied by 2 to match larger simulation vehicles
CAR_GLOBAL_SCALE = 1  # 2x bigger than original 0.1

# Collection to hold car instances
CARS_COLLECTION = "Cars_From_CSV"

# Prefix for car instance names
CAR_INSTANCE_PREFIX = "Car_"

# Whether to apply Z rotation fix for car orientation
CAR_Z_FACING_FIX_DEG = 0.0  # Adjust if cars face wrong direction

# --------------------------------------------------------------------
# BUILDING ASSET CONFIGURATION
# --------------------------------------------------------------------
# List of building blend files - one will be chosen randomly for each building
BUILDING_ASSET_BLENDS = [
    r"C:/Users/infid/Documents/building_1.blend",
    r"C:/Users/infid/Documents/building_2.blend",
    r"C:/Users/infid/Documents/building_3.blend",
    r"C:/Users/infid/Documents/building_4.blend",
    r"C:/Users/infid/Documents/building_5.blend",
    r"C:/Users/infid/Documents/building_6.blend",
]

# Collection name inside each building blend file
BUILDING_COLLECTION = "building"

# Import method: "APPEND" (copy into scene) or "LINK" (reference)
BUILDING_IMPORT_METHOD = "APPEND"

# Building scale - adjust to match your scene scale
BUILDING_GLOBAL_SCALE = 1.0

# Collection to hold building instances
BUILDINGS_COLLECTION = "Buildings_From_CSV"

# Prefix for building instance names
BUILDING_INSTANCE_PREFIX = "Building_"

# --------------------------------------------------------------------
# DECOR ASSET CONFIGURATION
# --------------------------------------------------------------------
# List of decor blend files - one will be chosen randomly for each decor
DECOR_ASSET_BLENDS = [
    r"C:/Users/infid/Documents/decor_1.blend",
    r"C:/Users/infid/Documents/decor_2.blend",
    r"C:/Users/infid/Documents/decor_3.blend",
]

# Collection name inside each decor blend file
DECOR_COLLECTION = "decor"

# Import method: "APPEND" (copy into scene) or "LINK" (reference)
DECOR_IMPORT_METHOD = "APPEND"

# Decor scale - adjust to match your scene scale
DECOR_GLOBAL_SCALE = 1.0

# Collection to hold decor instances
DECORS_COLLECTION = "Decors_From_CSV"

# Prefix for decor instance names
DECOR_INSTANCE_PREFIX = "Decor_"

# --------------------------------------------------------------------
# STREETLIGHT ASSET CONFIGURATION
# --------------------------------------------------------------------
# List of streetlight blend files - one will be chosen randomly for each streetlight
STREETLIGHT_ASSET_BLENDS = [
    r"C:/Users/infid/Documents/streetlight_1.blend",
]

# Collection name inside each streetlight blend file
STREETLIGHT_COLLECTION = "streetlight"

# Import method: "APPEND" (copy into scene) or "LINK" (reference)
STREETLIGHT_IMPORT_METHOD = "APPEND"

# Streetlight scale - adjust to match your scene scale
STREETLIGHT_GLOBAL_SCALE = 1.0

# Collection to hold streetlight instances
STREETLIGHTS_COLLECTION = "Streetlights_From_CSV"

# Prefix for streetlight instance names
STREETLIGHT_INSTANCE_PREFIX = "Streetlight_"

# --------------------------------------------------------------------
# CROSSWALK ASSET CONFIGURATION
# --------------------------------------------------------------------
CROSSWALK_ASSET_BLEND = r"C:/Users/infid/Documents/crosswalk.blend"
CROSSWALK_COLLECTION = "crosswalk"  # Internal collection name
CROSSWALK_IMPORT_METHOD = "APPEND"
CROSSWALK_GLOBAL_SCALE = 1.0
CROSSWALKS_COLLECTION = "Crosswalks_From_CSV"
CROSSWALK_INSTANCE_PREFIX = "Crosswalk_"

# --------------------------------------------------------------------
# TRAFFIC LIGHT ASSET CONFIGURATION
# --------------------------------------------------------------------
# Three models for different states - all must have "trafficlight" as internal name
TRAFFICLIGHT_RED_BLEND = r"C:/Users/infid/Documents/trafficlight_red.blend"
TRAFFICLIGHT_YELLOW_BLEND = r"C:/Users/infid/Documents/trafficlight_yellow.blend"
TRAFFICLIGHT_GREEN_BLEND = r"C:/Users/infid/Documents/trafficlight_green.blend"
TRAFFICLIGHT_COLLECTION = "trafficlight"  # Internal collection name in all three files
TRAFFICLIGHT_IMPORT_METHOD = "APPEND"
TRAFFICLIGHT_GLOBAL_SCALE = 1.0
TRAFFICLIGHTS_COLLECTION = "TrafficLights_From_CSV"
TRAFFICLIGHT_INSTANCE_PREFIX = "TrafficLight_"

# Traffic light state to color mapping:
# State 0 = cars go = GREEN light
# State 1 = slowdown = YELLOW light
# State 2 = pedestrians go = RED light
# State 3 = halt = RED light

# --------------------------------------------------------------------
# Timing & stride
FPS         = 24
LOOP_FRAMES = 30
STRIDE_M    = 0.75
Z_FACING_FIX_DEG = -90.0

# Coordinate mapping (match your sim)
AGENT_XY_SCALE = 0.1
AGENT_INVERT_Y = False
AGENT_Z_SCALE  = 1.0

# Obstacles mapping
OBST_XY_SCALE = AGENT_XY_SCALE
OBST_INVERT_Y = AGENT_INVERT_Y
OBST_Z_SCALE  = 1.0
OBST_Z_OFFSET = 0.0

# Vehicle mapping (same as agents by default)
VEHICLE_XY_SCALE = AGENT_XY_SCALE
VEHICLE_INVERT_Y = AGENT_INVERT_Y
VEHICLE_Z_SCALE  = 1.0
VEHICLE_Z_OFFSET = 0.0

# --------------------------------------------------------------------
# ROAD ASSET CONFIGURATION (for visualizing vehicle paths)
# --------------------------------------------------------------------
ROAD_ASSET_BLEND = r"C:/Users/infid/Documents/road.blend"
ROAD_COLLECTION = "road"  # Internal collection name in road.blend
ROAD_IMPORT_METHOD = "APPEND"
ROAD_GLOBAL_SCALE = 1  # Base scale for roads
ROADS_COLLECTION = "road"  # Collection to hold road instances
ROAD_INSTANCE_PREFIX = "road"
ROAD_Z_OFFSET = 0.0  # Z offset for roads (usually at ground level)

# Base dimensions of the road.blend model (in Blender units)
# Adjust these to match your actual road model's dimensions
ROAD_BASE_LENGTH = 10.0  # Length of road model along its forward axis
ROAD_BASE_WIDTH = 4.0    # Width of road model

# Shrink factor to prevent overlap at intersections (0.0 = no shrink, 0.5 = half length)
# Each road segment is shortened by this fraction at EACH end
# e.g., 0.1 means 10% shorter on each end = 20% total shrink
ROAD_SHRINK_FACTOR = .30  # Adjust to control gap size at intersections

# Angle tolerance for merging consecutive samples into one road segment (degrees)
# Samples with direction changes less than this are considered "same direction"
ROAD_ANGLE_TOLERANCE = 5.0  # degrees

# GridWall (true 3D cubes)
GRIDWALLS_COLLECTION   = "GridWalls_From_CSV"
GRIDWALL_DEFAULT_SIZE  = (1.0, 1.0, 4.0)
GRIDWALL_SHADER        = "SURFACE"
ASSIGN_GRIDWALL_SKINS  = True
GRIDWALL_SKIN_MODE     = "COLOR"
GRIDWALL_SKIN_COLOR    = (0.0, 0.0, 0.0, 0.0)

# Collections
CARRIERS_COLLECTION = "CSV_Carriers"
WALKERS_COLLECTION  = "CSV_Walkers"
FIRES_COLLECTION    = "Fires_From_CSV"
GRIDWALLS_COLLECTION = "GridWalls_From_CSV"
DESTINATIONS_COLLECTION = "Destinations_From_CSV"
CARRIER_PREFIX      = "agent_"

# Tail‑clean
TAIL_DEDUP_ENABLE     = True
TAIL_POS_TOL_M        = 1e-3
TAIL_YAW_TOL_DEG      = 0.25

# Housekeeping
CLEAN_DEFAULTS      = True
ATTACH_MODE         = "CONSTRAINTS"

# --------------------------------------------------------------------
# Utility functions

CYCLE_SEC = LOOP_FRAMES / float(FPS)
rng = random.Random(RANDOM_SEED)

def log(s): print(s)

# ---------- Scene / utils ----------
def set_cycles_for_all_scenes():
    for sc in bpy.data.scenes:
        sc.render.engine = 'CYCLES'
    log("[scene] Engine -> Cycles")

def ensure_scene_defaults() -> None:
    """Set scene FPS and clean up default objects."""
    bpy.context.scene.render.fps = FPS
    bpy.context.preferences.edit.keyframe_new_interpolation_type = 'LINEAR'
    if CLEAN_DEFAULTS:
        for n in ("Cube", "Camera", "Light"):
            o = bpy.data.objects.get(n)
            if o:
                try:
                    bpy.data.objects.remove(o, do_unlink=True)
                except Exception:
                    pass

def get_or_make_coll(name: str) -> bpy.types.Collection:
    """Get or create a collection by name and link it to the scene."""
    c = bpy.data.collections.get(name)
    if not c:
        c = bpy.data.collections.new(name)
        bpy.context.scene.collection.children.link(c)
    return c

def set_linear(action: bpy.types.Action) -> None:
    """Force linear interpolation on all keyframes in an action."""
    if not action:
        return
    for fcu in action.fcurves:
        for k in fcu.keyframe_points:
            k.interpolation = 'LINEAR'

# ---------- Collection loading helpers ----------
def get_collections_in_blend_file(blend_path):
    """Return list of collection names in a blend file."""
    collections = []
    with bpy.data.libraries.load(blend_path) as (data_from, data_to):
        collections = list(data_from.collections)
    return collections

def ensure_collection_loaded(asset_blend_path, coll_name, method="APPEND"):
    """Load a collection from an external .blend file, with auto-detection fallback."""
    coll = bpy.data.collections.get(coll_name)
    if coll:
        return coll
    
    if not os.path.isfile(asset_blend_path):
        raise RuntimeError(f"Asset .blend not found: {asset_blend_path}")
    
    available_collections = get_collections_in_blend_file(asset_blend_path)
    
    if coll_name not in available_collections:
        # Auto-detect: use first available collection
        if available_collections:
            found_name = available_collections[0]
            print(f"[asset] Collection '{coll_name}' not found. Using: '{found_name}'")
            coll_name = found_name
        else:
            raise RuntimeError(f"No collections found in {asset_blend_path}")
    
    directory = os.path.join(asset_blend_path, "Collection")
    if not directory.endswith(os.sep):
        directory += os.sep
    
    if method.upper() == "LINK":
        bpy.ops.wm.link(
            filepath=os.path.join(directory, coll_name),
            directory=directory,
            filename=coll_name
        )
    else:
        bpy.ops.wm.append(
            filepath=os.path.join(directory, coll_name),
            directory=directory,
            filename=coll_name
        )
    
    coll = bpy.data.collections.get(coll_name)
    if not coll:
        raise RuntimeError(f"Failed to load collection '{coll_name}' from {asset_blend_path}")
    
    print(f"[asset] Loaded collection '{coll_name}' from {asset_blend_path}")
    return coll

def hide_collection_in_all_scenes(coll_name: str, hide: bool = True):
    """Exclude/Include the source asset collection in every view layer."""
    coll = bpy.data.collections.get(coll_name)
    if not coll:
        return
    for sc in bpy.data.scenes:
        for vl in sc.view_layers:
            def walk(lc):
                if lc.collection == coll:
                    lc.exclude = hide
                for ch in lc.children:
                    walk(ch)
            walk(vl.layer_collection)

def add_collection_instance(coll, location=(0,0,0), rotation_euler=(0,0,0), scale=1.0, name=None, parent_coll=None):
    """Create an instance of a collection at a given location."""
    bpy.ops.object.collection_instance_add(collection=coll.name, location=location)
    inst = bpy.context.active_object
    inst.empty_display_size = 0
    inst.rotation_euler = rotation_euler
    if isinstance(scale, (tuple, list)):
        inst.scale = tuple(scale)
    else:
        inst.scale = (scale, scale, scale)
    if name:
        inst.name = name
    if parent_coll:
        for c in list(inst.users_collection):
            c.objects.unlink(inst)
        parent_coll.objects.link(inst)
    return inst

def key_appear_at_time(obj, time_s, fps=24):
    """Hidden at f_show-1, visible at f_show."""
    f_show = max(int(round(time_s * fps)), 1)
    f_hide = max(f_show - 1, 1)

    ad = obj.animation_data
    if ad and ad.action:
        for fcu in list(ad.action.fcurves):
            if fcu.data_path in {"hide_viewport", "hide_render"}:
                ad.action.fcurves.remove(fcu)

    obj.hide_viewport = True;  obj.keyframe_insert("hide_viewport", frame=f_hide)
    obj.hide_render   = True;  obj.keyframe_insert("hide_render",   frame=f_hide)
    obj.hide_viewport = False; obj.keyframe_insert("hide_viewport", frame=f_show)
    obj.hide_render   = False; obj.keyframe_insert("hide_render",   frame=f_show)

    ad = obj.animation_data
    if ad and ad.action:
        for fcu in ad.action.fcurves:
            if fcu.data_path in {"hide_viewport", "hide_render"}:
                for kp in fcu.keyframe_points:
                    kp.interpolation = 'CONSTANT'
    return f_show

def key_disappear_at_time(obj, time_s, fps=24):
    """Visible until f_hide-1, hidden at f_hide."""
    f_hide = max(int(round(time_s * fps)), 1)
    f_visible = max(f_hide - 1, 1)

    obj.hide_viewport = False; obj.keyframe_insert("hide_viewport", frame=f_visible)
    obj.hide_render   = False; obj.keyframe_insert("hide_render",   frame=f_visible)
    obj.hide_viewport = True;  obj.keyframe_insert("hide_viewport", frame=f_hide)
    obj.hide_render   = True;  obj.keyframe_insert("hide_render",   frame=f_hide)

    ad = obj.animation_data
    if ad and ad.action:
        for fcu in ad.action.fcurves:
            if fcu.data_path in {"hide_viewport", "hide_render"}:
                for kp in fcu.keyframe_points:
                    kp.interpolation = 'CONSTANT'
    return f_hide

# --------------------------------------------------------------------
# CAR LOADING FUNCTIONS (NEW)
# --------------------------------------------------------------------

# Cache for loaded car collections (one per blend file)
_car_collections_cache: dict[str, bpy.types.Collection] = {}

def load_car_collection(blend_path: str) -> bpy.types.Collection:
    """Load a car collection from a blend file, caching the result."""
    if blend_path in _car_collections_cache:
        return _car_collections_cache[blend_path]
    
    if not os.path.isfile(blend_path):
        raise RuntimeError(f"Car blend file not found: {blend_path}")
    
    # Get available collections
    available = get_collections_in_blend_file(blend_path)
    
    # Try to find the car collection
    coll_name = CAR_COLLECTION
    if coll_name not in available:
        # Try common alternatives
        for candidate in ["car", "Car", "vehicle", "Vehicle"]:
            if candidate in available:
                coll_name = candidate
                break
        else:
            if available:
                coll_name = available[0]
                print(f"[cars] Collection '{CAR_COLLECTION}' not found in {blend_path}. Using: '{coll_name}'")
            else:
                raise RuntimeError(f"No collections found in {blend_path}")
    
    # Generate unique collection name to avoid conflicts
    base_name = os.path.splitext(os.path.basename(blend_path))[0]
    unique_coll_name = f"_CAR_SRC_{base_name}"
    
    # Check if already loaded with unique name
    existing = bpy.data.collections.get(unique_coll_name)
    if existing:
        _car_collections_cache[blend_path] = existing
        return existing
    
    # Load the collection
    directory = os.path.join(blend_path, "Collection")
    if not directory.endswith(os.sep):
        directory += os.sep
    
    if CAR_IMPORT_METHOD.upper() == "LINK":
        bpy.ops.wm.link(
            filepath=os.path.join(directory, coll_name),
            directory=directory,
            filename=coll_name
        )
    else:
        bpy.ops.wm.append(
            filepath=os.path.join(directory, coll_name),
            directory=directory,
            filename=coll_name
        )
    
    # Find the newly loaded collection
    coll = bpy.data.collections.get(coll_name)
    if not coll:
        raise RuntimeError(f"Failed to load collection '{coll_name}' from {blend_path}")
    
    # Rename to unique name to avoid conflicts between car_1, car_2, car_3
    try:
        coll.name = unique_coll_name
    except Exception:
        pass
    
    # Link to scene if not already
    if coll.name not in [c.name for c in bpy.context.scene.collection.children]:
        bpy.context.scene.collection.children.link(coll)
    
    # Hide the source collection
    hide_collection_in_all_scenes(coll.name, True)
    
    _car_collections_cache[blend_path] = coll
    print(f"[cars] Loaded car collection from {blend_path} as '{coll.name}'")
    return coll

def ensure_all_car_collections_loaded():
    """Pre-load all car collections."""
    loaded = []
    for blend_path in CAR_ASSET_BLENDS:
        try:
            coll = load_car_collection(blend_path)
            loaded.append(coll)
        except Exception as e:
            print(f"[cars] Warning: Could not load {blend_path}: {e}")
    return loaded

def pick_random_car_collection(vehicle_id: str) -> bpy.types.Collection:
    """Pick a random car collection for a vehicle (deterministic by ID)."""
    car_rng = random.Random(f"{RANDOM_SEED}:car:{vehicle_id}")
    
    # Get list of loaded car collections
    loaded_colls = list(_car_collections_cache.values())
    if not loaded_colls:
        # Try to load them
        loaded_colls = ensure_all_car_collections_loaded()
    
    if not loaded_colls:
        raise RuntimeError("No car collections loaded!")
    
    return car_rng.choice(loaded_colls)

def spawn_car_instance(name: str, x: float, y: float, z: float, 
                       yaw_rad: float, vehicle_id: str,
                       parent_coll: bpy.types.Collection = None) -> bpy.types.Object:
    """Spawn a car instance at the given position with random model."""
    car_coll = pick_random_car_collection(vehicle_id)
    
    # Apply Z rotation fix if needed
    rz = yaw_rad - math.radians(CAR_Z_FACING_FIX_DEG)
    
    inst = add_collection_instance(
        car_coll,
        (x, y, z),
        (0.0, 0.0, rz),
        CAR_GLOBAL_SCALE,
        name=name,
        parent_coll=parent_coll
    )
    return inst

# --------------------------------------------------------------------
# BUILDING LOADING FUNCTIONS
# --------------------------------------------------------------------

_building_collections_cache: dict[str, bpy.types.Collection] = {}

def load_building_collection(blend_path: str) -> bpy.types.Collection:
    """Load a building collection from a blend file, caching the result."""
    if blend_path in _building_collections_cache:
        return _building_collections_cache[blend_path]
    
    if not os.path.isfile(blend_path):
        raise RuntimeError(f"Building blend file not found: {blend_path}")
    
    available = get_collections_in_blend_file(blend_path)
    
    coll_name = BUILDING_COLLECTION
    if coll_name not in available:
        for candidate in ["building", "Building", "BUILDING"]:
            if candidate in available:
                coll_name = candidate
                break
        else:
            if available:
                coll_name = available[0]
                print(f"[buildings] Collection '{BUILDING_COLLECTION}' not found in {blend_path}. Using: '{coll_name}'")
            else:
                raise RuntimeError(f"No collections found in {blend_path}")
    
    base_name = os.path.splitext(os.path.basename(blend_path))[0]
    unique_coll_name = f"_BUILDING_SRC_{base_name}"
    
    existing = bpy.data.collections.get(unique_coll_name)
    if existing:
        _building_collections_cache[blend_path] = existing
        return existing
    
    directory = os.path.join(blend_path, "Collection")
    if not directory.endswith(os.sep):
        directory += os.sep
    
    if BUILDING_IMPORT_METHOD.upper() == "LINK":
        bpy.ops.wm.link(
            filepath=os.path.join(directory, coll_name),
            directory=directory,
            filename=coll_name
        )
    else:
        bpy.ops.wm.append(
            filepath=os.path.join(directory, coll_name),
            directory=directory,
            filename=coll_name
        )
    
    coll = bpy.data.collections.get(coll_name)
    if not coll:
        raise RuntimeError(f"Failed to load collection '{coll_name}' from {blend_path}")
    
    try:
        coll.name = unique_coll_name
    except Exception:
        pass
    
    if coll.name not in [c.name for c in bpy.context.scene.collection.children]:
        bpy.context.scene.collection.children.link(coll)
    
    hide_collection_in_all_scenes(coll.name, True)
    
    _building_collections_cache[blend_path] = coll
    print(f"[buildings] Loaded building collection from {blend_path} as '{coll.name}'")
    return coll

def ensure_all_building_collections_loaded():
    """Pre-load all building collections."""
    loaded = []
    for blend_path in BUILDING_ASSET_BLENDS:
        try:
            coll = load_building_collection(blend_path)
            loaded.append(coll)
        except Exception as e:
            print(f"[buildings] Warning: Could not load {blend_path}: {e}")
    return loaded

def pick_random_building_collection(building_id: str) -> bpy.types.Collection:
    """Pick a random building collection (deterministic by ID)."""
    bld_rng = random.Random(f"{RANDOM_SEED}:building:{building_id}")
    
    loaded_colls = list(_building_collections_cache.values())
    if not loaded_colls:
        loaded_colls = ensure_all_building_collections_loaded()
    
    if not loaded_colls:
        raise RuntimeError("No building collections loaded!")
    
    return bld_rng.choice(loaded_colls)

def spawn_building_instance(name: str, x: float, y: float, z: float,
                            yaw_rad: float, building_id: str,
                            parent_coll: bpy.types.Collection = None) -> bpy.types.Object:
    """Spawn a building instance at the given position with random model."""
    bld_coll = pick_random_building_collection(building_id)
    
    inst = add_collection_instance(
        bld_coll,
        (x, y, z),
        (0.0, 0.0, yaw_rad),
        BUILDING_GLOBAL_SCALE,
        name=name,
        parent_coll=parent_coll
    )
    return inst

# --------------------------------------------------------------------
# DECOR LOADING FUNCTIONS
# --------------------------------------------------------------------

_decor_collections_cache: dict[str, bpy.types.Collection] = {}

def load_decor_collection(blend_path: str) -> bpy.types.Collection:
    """Load a decor collection from a blend file, caching the result."""
    if blend_path in _decor_collections_cache:
        return _decor_collections_cache[blend_path]
    
    if not os.path.isfile(blend_path):
        raise RuntimeError(f"Decor blend file not found: {blend_path}")
    
    available = get_collections_in_blend_file(blend_path)
    
    coll_name = DECOR_COLLECTION
    if coll_name not in available:
        for candidate in ["decor", "Decor", "DECOR"]:
            if candidate in available:
                coll_name = candidate
                break
        else:
            if available:
                coll_name = available[0]
                print(f"[decors] Collection '{DECOR_COLLECTION}' not found in {blend_path}. Using: '{coll_name}'")
            else:
                raise RuntimeError(f"No collections found in {blend_path}")
    
    base_name = os.path.splitext(os.path.basename(blend_path))[0]
    unique_coll_name = f"_DECOR_SRC_{base_name}"
    
    existing = bpy.data.collections.get(unique_coll_name)
    if existing:
        _decor_collections_cache[blend_path] = existing
        return existing
    
    directory = os.path.join(blend_path, "Collection")
    if not directory.endswith(os.sep):
        directory += os.sep
    
    if DECOR_IMPORT_METHOD.upper() == "LINK":
        bpy.ops.wm.link(
            filepath=os.path.join(directory, coll_name),
            directory=directory,
            filename=coll_name
        )
    else:
        bpy.ops.wm.append(
            filepath=os.path.join(directory, coll_name),
            directory=directory,
            filename=coll_name
        )
    
    coll = bpy.data.collections.get(coll_name)
    if not coll:
        raise RuntimeError(f"Failed to load collection '{coll_name}' from {blend_path}")
    
    try:
        coll.name = unique_coll_name
    except Exception:
        pass
    
    if coll.name not in [c.name for c in bpy.context.scene.collection.children]:
        bpy.context.scene.collection.children.link(coll)
    
    hide_collection_in_all_scenes(coll.name, True)
    
    _decor_collections_cache[blend_path] = coll
    print(f"[decors] Loaded decor collection from {blend_path} as '{coll.name}'")
    return coll

def ensure_all_decor_collections_loaded():
    """Pre-load all decor collections."""
    loaded = []
    for blend_path in DECOR_ASSET_BLENDS:
        try:
            coll = load_decor_collection(blend_path)
            loaded.append(coll)
        except Exception as e:
            print(f"[decors] Warning: Could not load {blend_path}: {e}")
    return loaded

def pick_random_decor_collection(decor_id: str) -> bpy.types.Collection:
    """Pick a random decor collection (deterministic by ID)."""
    dec_rng = random.Random(f"{RANDOM_SEED}:decor:{decor_id}")
    
    loaded_colls = list(_decor_collections_cache.values())
    if not loaded_colls:
        loaded_colls = ensure_all_decor_collections_loaded()
    
    if not loaded_colls:
        raise RuntimeError("No decor collections loaded!")
    
    return dec_rng.choice(loaded_colls)

def spawn_decor_instance(name: str, x: float, y: float, z: float,
                         yaw_rad: float, decor_id: str,
                         parent_coll: bpy.types.Collection = None) -> bpy.types.Object:
    """Spawn a decor instance at the given position with random model."""
    dec_coll = pick_random_decor_collection(decor_id)
    
    inst = add_collection_instance(
        dec_coll,
        (x, y, z),
        (0.0, 0.0, yaw_rad),
        DECOR_GLOBAL_SCALE,
        name=name,
        parent_coll=parent_coll
    )
    return inst

# --------------------------------------------------------------------
# STREETLIGHT LOADING FUNCTIONS
# --------------------------------------------------------------------

_streetlight_collections_cache: dict[str, bpy.types.Collection] = {}

def load_streetlight_collection(blend_path: str) -> bpy.types.Collection:
    """Load a streetlight collection from a blend file, caching the result."""
    if blend_path in _streetlight_collections_cache:
        return _streetlight_collections_cache[blend_path]
    
    if not os.path.isfile(blend_path):
        raise RuntimeError(f"Streetlight blend file not found: {blend_path}")
    
    available = get_collections_in_blend_file(blend_path)
    
    coll_name = STREETLIGHT_COLLECTION
    if coll_name not in available:
        for candidate in ["streetlight", "Streetlight", "STREETLIGHT", "light", "lamp"]:
            if candidate in available:
                coll_name = candidate
                break
        else:
            if available:
                coll_name = available[0]
                print(f"[streetlights] Collection '{STREETLIGHT_COLLECTION}' not found in {blend_path}. Using: '{coll_name}'")
            else:
                raise RuntimeError(f"No collections found in {blend_path}")
    
    base_name = os.path.splitext(os.path.basename(blend_path))[0]
    unique_coll_name = f"_STREETLIGHT_SRC_{base_name}"
    
    existing = bpy.data.collections.get(unique_coll_name)
    if existing:
        _streetlight_collections_cache[blend_path] = existing
        return existing
    
    directory = os.path.join(blend_path, "Collection")
    if not directory.endswith(os.sep):
        directory += os.sep
    
    if STREETLIGHT_IMPORT_METHOD.upper() == "LINK":
        bpy.ops.wm.link(
            filepath=os.path.join(directory, coll_name),
            directory=directory,
            filename=coll_name
        )
    else:
        bpy.ops.wm.append(
            filepath=os.path.join(directory, coll_name),
            directory=directory,
            filename=coll_name
        )
    
    coll = bpy.data.collections.get(coll_name)
    if not coll:
        raise RuntimeError(f"Failed to load collection '{coll_name}' from {blend_path}")
    
    try:
        coll.name = unique_coll_name
    except Exception:
        pass
    
    if coll.name not in [c.name for c in bpy.context.scene.collection.children]:
        bpy.context.scene.collection.children.link(coll)
    
    hide_collection_in_all_scenes(coll.name, True)
    
    _streetlight_collections_cache[blend_path] = coll
    print(f"[streetlights] Loaded streetlight collection from {blend_path} as '{coll.name}'")
    return coll

def ensure_all_streetlight_collections_loaded():
    """Pre-load all streetlight collections."""
    loaded = []
    for blend_path in STREETLIGHT_ASSET_BLENDS:
        try:
            coll = load_streetlight_collection(blend_path)
            loaded.append(coll)
        except Exception as e:
            print(f"[streetlights] Warning: Could not load {blend_path}: {e}")
    return loaded

def pick_random_streetlight_collection(streetlight_id: str) -> bpy.types.Collection:
    """Pick a random streetlight collection (deterministic by ID)."""
    sl_rng = random.Random(f"{RANDOM_SEED}:streetlight:{streetlight_id}")
    
    loaded_colls = list(_streetlight_collections_cache.values())
    if not loaded_colls:
        loaded_colls = ensure_all_streetlight_collections_loaded()
    
    if not loaded_colls:
        raise RuntimeError("No streetlight collections loaded!")
    
    return sl_rng.choice(loaded_colls)

def spawn_streetlight_instance(name: str, x: float, y: float, z: float,
                               yaw_rad: float, streetlight_id: str,
                               parent_coll: bpy.types.Collection = None) -> bpy.types.Object:
    """Spawn a streetlight instance at the given position with random model."""
    sl_coll = pick_random_streetlight_collection(streetlight_id)
    
    inst = add_collection_instance(
        sl_coll,
        (x, y, z),
        (0.0, 0.0, yaw_rad),
        STREETLIGHT_GLOBAL_SCALE,
        name=name,
        parent_coll=parent_coll
    )
    return inst

# --------------------------------------------------------------------
# CROSSWALK ASSET LOADING AND SPAWNING
# --------------------------------------------------------------------
_crosswalk_collection_cache: bpy.types.Collection = None

def load_crosswalk_collection() -> bpy.types.Collection:
    """Load the crosswalk collection from blend file, caching the result."""
    global _crosswalk_collection_cache
    
    if _crosswalk_collection_cache is not None:
        return _crosswalk_collection_cache
    
    blend_path = CROSSWALK_ASSET_BLEND
    if not os.path.isfile(blend_path):
        raise RuntimeError(f"Crosswalk blend file not found: {blend_path}")
    
    available = get_collections_in_blend_file(blend_path)
    
    coll_name = CROSSWALK_COLLECTION
    if coll_name not in available:
        for candidate in ["crosswalk", "Crosswalk", "CROSSWALK"]:
            if candidate in available:
                coll_name = candidate
                break
        else:
            if available:
                coll_name = available[0]
                print(f"[crosswalks] Collection '{CROSSWALK_COLLECTION}' not found in {blend_path}. Using: '{coll_name}'")
            else:
                raise RuntimeError(f"No collections found in {blend_path}")
    
    unique_coll_name = "_CROSSWALK_SRC"
    existing = bpy.data.collections.get(unique_coll_name)
    if existing:
        _crosswalk_collection_cache = existing
        return existing
    
    directory = os.path.join(blend_path, "Collection")
    if not directory.endswith(os.sep):
        directory += os.sep
    
    if CROSSWALK_IMPORT_METHOD.upper() == "LINK":
        bpy.ops.wm.link(filepath=os.path.join(directory, coll_name), directory=directory, filename=coll_name)
    else:
        bpy.ops.wm.append(filepath=os.path.join(directory, coll_name), directory=directory, filename=coll_name)
    
    coll = bpy.data.collections.get(coll_name)
    if not coll:
        raise RuntimeError(f"Failed to load collection '{coll_name}' from {blend_path}")
    
    try:
        coll.name = unique_coll_name
    except Exception:
        pass
    
    if coll.name not in [c.name for c in bpy.context.scene.collection.children]:
        bpy.context.scene.collection.children.link(coll)
    
    hide_collection_in_all_scenes(coll.name, True)
    
    _crosswalk_collection_cache = coll
    print(f"[crosswalks] Loaded crosswalk collection from {blend_path} as '{coll.name}'")
    return coll

def spawn_crosswalk_instance(name: str, x: float, y: float, z: float,
                              yaw_rad: float, parent_coll: bpy.types.Collection = None) -> bpy.types.Object:
    """Spawn a crosswalk instance at the given position."""
    cw_coll = load_crosswalk_collection()
    
    inst = add_collection_instance(
        cw_coll,
        (x, y, z),
        (0.0, 0.0, yaw_rad),
        CROSSWALK_GLOBAL_SCALE,
        name=name,
        parent_coll=parent_coll
    )
    return inst

# --------------------------------------------------------------------
# TRAFFIC LIGHT ASSET LOADING AND SPAWNING
# --------------------------------------------------------------------
# Cache for the three traffic light collections (red, yellow, green)
_trafficlight_red_cache: bpy.types.Collection = None
_trafficlight_yellow_cache: bpy.types.Collection = None
_trafficlight_green_cache: bpy.types.Collection = None

def load_trafficlight_collection(blend_path: str, color_name: str) -> bpy.types.Collection:
    """Load a traffic light collection from blend file."""
    if not os.path.isfile(blend_path):
        raise RuntimeError(f"Traffic light blend file not found: {blend_path}")
    
    available = get_collections_in_blend_file(blend_path)
    
    coll_name = TRAFFICLIGHT_COLLECTION
    if coll_name not in available:
        for candidate in ["trafficlight", "TrafficLight", "TRAFFICLIGHT", "traffic_light"]:
            if candidate in available:
                coll_name = candidate
                break
        else:
            if available:
                coll_name = available[0]
                print(f"[trafficlights] Collection '{TRAFFICLIGHT_COLLECTION}' not found in {blend_path}. Using: '{coll_name}'")
            else:
                raise RuntimeError(f"No collections found in {blend_path}")
    
    unique_coll_name = f"_TRAFFICLIGHT_SRC_{color_name}"
    existing = bpy.data.collections.get(unique_coll_name)
    if existing:
        return existing
    
    directory = os.path.join(blend_path, "Collection")
    if not directory.endswith(os.sep):
        directory += os.sep
    
    if TRAFFICLIGHT_IMPORT_METHOD.upper() == "LINK":
        bpy.ops.wm.link(filepath=os.path.join(directory, coll_name), directory=directory, filename=coll_name)
    else:
        bpy.ops.wm.append(filepath=os.path.join(directory, coll_name), directory=directory, filename=coll_name)
    
    coll = bpy.data.collections.get(coll_name)
    if not coll:
        raise RuntimeError(f"Failed to load collection '{coll_name}' from {blend_path}")
    
    try:
        coll.name = unique_coll_name
    except Exception:
        pass
    
    if coll.name not in [c.name for c in bpy.context.scene.collection.children]:
        bpy.context.scene.collection.children.link(coll)
    
    hide_collection_in_all_scenes(coll.name, True)
    
    print(f"[trafficlights] Loaded {color_name} traffic light collection from {blend_path} as '{coll.name}'")
    return coll

def ensure_all_trafficlight_collections_loaded():
    """Pre-load all three traffic light collections (red, yellow, green)."""
    global _trafficlight_red_cache, _trafficlight_yellow_cache, _trafficlight_green_cache
    
    try:
        _trafficlight_red_cache = load_trafficlight_collection(TRAFFICLIGHT_RED_BLEND, "red")
    except Exception as e:
        print(f"[trafficlights] Warning: Could not load red traffic light: {e}")
    
    try:
        _trafficlight_yellow_cache = load_trafficlight_collection(TRAFFICLIGHT_YELLOW_BLEND, "yellow")
    except Exception as e:
        print(f"[trafficlights] Warning: Could not load yellow traffic light: {e}")
    
    try:
        _trafficlight_green_cache = load_trafficlight_collection(TRAFFICLIGHT_GREEN_BLEND, "green")
    except Exception as e:
        print(f"[trafficlights] Warning: Could not load green traffic light: {e}")

def spawn_trafficlight_instances(name_prefix: str, x: float, y: float, z: float,
                                  parent_coll: bpy.types.Collection = None) -> dict:
    """
    Spawn all three traffic light instances (red, yellow, green) at the same position.
    Returns a dict with 'red', 'yellow', 'green' keys pointing to the instances.
    All start hidden; animation keyframes will show/hide based on state changes.
    """
    instances = {}
    
    if _trafficlight_red_cache:
        inst_red = add_collection_instance(
            _trafficlight_red_cache,
            (x, y, z),
            (0.0, 0.0, 0.0),
            TRAFFICLIGHT_GLOBAL_SCALE,
            name=f"{name_prefix}_red",
            parent_coll=parent_coll
        )
        if inst_red:
            inst_red.hide_viewport = True
            inst_red.hide_render = True
            instances['red'] = inst_red
    
    if _trafficlight_yellow_cache:
        inst_yellow = add_collection_instance(
            _trafficlight_yellow_cache,
            (x, y, z),
            (0.0, 0.0, 0.0),
            TRAFFICLIGHT_GLOBAL_SCALE,
            name=f"{name_prefix}_yellow",
            parent_coll=parent_coll
        )
        if inst_yellow:
            inst_yellow.hide_viewport = True
            inst_yellow.hide_render = True
            instances['yellow'] = inst_yellow
    
    if _trafficlight_green_cache:
        inst_green = add_collection_instance(
            _trafficlight_green_cache,
            (x, y, z),
            (0.0, 0.0, 0.0),
            TRAFFICLIGHT_GLOBAL_SCALE,
            name=f"{name_prefix}_green",
            parent_coll=parent_coll
        )
        if inst_green:
            inst_green.hide_viewport = True
            inst_green.hide_render = True
            instances['green'] = inst_green
    
    return instances

def get_trafficlight_color_for_state(state: int) -> str:
    """
    Map traffic light state to color.
    State 0 = cars go = GREEN
    State 1 = slowdown = YELLOW
    State 2 = pedestrians go = RED
    State 3 = halt = RED
    """
    if state == 0:
        return 'green'
    elif state == 1:
        return 'yellow'
    else:  # state 2 or 3
        return 'red'

def keyframe_trafficlight_state(instances: dict, frame: int, state: int):
    """
    Keyframe the visibility of traffic light instances based on state.
    Shows the appropriate color and hides the others.
    """
    color = get_trafficlight_color_for_state(state)
    
    for col_name, inst in instances.items():
        if inst is None:
            continue
        
        # Set keyframe just before this frame (to hold previous state)
        inst.keyframe_insert("hide_viewport", frame=frame - 1)
        inst.keyframe_insert("hide_render", frame=frame - 1)
        
        # Set new visibility
        should_show = (col_name == color)
        inst.hide_viewport = not should_show
        inst.hide_render = not should_show
        
        # Keyframe the new state
        inst.keyframe_insert("hide_viewport", frame=frame)
        inst.keyframe_insert("hide_render", frame=frame)

# --------------------------------------------------------------------
# VEHICLE CSV PROCESSING (NEW)
# --------------------------------------------------------------------

def build_vehicles_from_csv(csv_path: str, coll_name: str = CARS_COLLECTION):
    """
    Load vehicles from CSV and create animated car instances.
    
    CSV columns: time_s, vehicle_id, x, y, z, yaw_deg, speed_mps, spawn_time, despawn_time
    
    Vehicles appear at their spawn_time and disappear at despawn_time.
    Position and rotation are keyframed for each timestep.
    """
    if not os.path.isfile(csv_path):
        log(f"[vehicles] CSV not found: {csv_path} (skip)")
        return 0, None, None
    
    # Ensure car collections are loaded
    ensure_all_car_collections_loaded()
    if not _car_collections_cache:
        log("[vehicles] Warning: No car assets loaded, skipping vehicle creation")
        return 0, None, None
    
    coll = get_or_make_coll(coll_name)
    
    # Parse CSV and group by vehicle_id
    from collections import defaultdict
    rows_by_id = defaultdict(list)
    spawn_times = {}
    despawn_times = {}
    
    with open(csv_path, newline='') as f:
        rdr = csv.DictReader(f)
        
        # Check required columns
        needed = ["time_s", "vehicle_id", "x", "y", "z", "yaw_deg"]
        missing = [k for k in needed if k not in rdr.fieldnames]
        if missing:
            raise RuntimeError(f"Vehicle CSV missing columns: {missing}")
        
        has_spawn = "spawn_time" in rdr.fieldnames
        has_despawn = "despawn_time" in rdr.fieldnames
        has_speed = "speed_mps" in rdr.fieldnames
        
        for r in rdr:
            try:
                t = float(r["time_s"])
                vid = str(r["vehicle_id"]).strip()
                
                # Skip the initial 9999 position marker
                x_raw = float(r["x"])
                y_raw = float(r["y"])
                if x_raw == 9999 or y_raw == 9999:
                    # This is the spawn marker, record spawn time
                    if has_spawn and r.get("spawn_time"):
                        try:
                            spawn_times[vid] = float(r["spawn_time"])
                        except:
                            spawn_times[vid] = t
                    else:
                        spawn_times[vid] = t
                    continue
                
                x = x_raw * VEHICLE_XY_SCALE
                y_val = y_raw * VEHICLE_XY_SCALE
                y = -y_val if VEHICLE_INVERT_Y else y_val
                z = float(r["z"]) * VEHICLE_Z_SCALE + VEHICLE_Z_OFFSET
                yaw_deg = float(r["yaw_deg"])
                spd = float(r["speed_mps"]) if has_speed and r.get("speed_mps") else 0.0
                
                rows_by_id[vid].append((t, x, y, z, math.radians(yaw_deg), spd))
                
                # Track spawn/despawn times
                if has_spawn and r.get("spawn_time") and vid not in spawn_times:
                    try:
                        spawn_times[vid] = float(r["spawn_time"])
                    except:
                        pass
                if has_despawn and r.get("despawn_time"):
                    try:
                        despawn_times[vid] = float(r["despawn_time"])
                    except:
                        pass
                        
            except Exception as e:
                print(f"[vehicles] Skipping row: {r} | error: {e}")
                continue
    
    made = 0
    fmin, fmax = None, None
    
    for vid, rows in rows_by_id.items():
        if not rows:
            continue
            
        rows.sort(key=lambda k: k[0])
        
        # Get first position for initial spawn
        first_t, first_x, first_y, first_z, first_yaw, _ = rows[0]
        
        # Create car instance
        car_name = f"{CAR_INSTANCE_PREFIX}{vid}"
        car_inst = spawn_car_instance(
            car_name, first_x, first_y, first_z, first_yaw, vid, parent_coll=coll
        )
        
        # Determine spawn time (use CSV spawn_time or first data time)
        spawn_t = spawn_times.get(vid, first_t)
        
        # Key appear at spawn time
        f_appear = key_appear_at_time(car_inst, spawn_t, FPS)
        
        # Keyframe all positions
        for (t, x, y, z, yaw_rad, spd) in rows:
            frame = round(t * FPS)
            fmin = frame if fmin is None else min(fmin, frame)
            fmax = frame if fmax is None else max(fmax, frame)
            
            car_inst.location = (x, y, z)
            car_inst.keyframe_insert("location", frame=frame)
            
            car_inst.rotation_mode = 'XYZ'
            car_inst.rotation_euler = (0.0, 0.0, yaw_rad - math.radians(CAR_Z_FACING_FIX_DEG))
            car_inst.keyframe_insert("rotation_euler", frame=frame)
        
        # Key disappear at despawn time if specified
        if vid in despawn_times:
            f_disappear = key_disappear_at_time(car_inst, despawn_times[vid], FPS)
            fmax = max(fmax, f_disappear) if fmax else f_disappear
        
        # Set linear interpolation on all keyframes
        if car_inst.animation_data and car_inst.animation_data.action:
            set_linear(car_inst.animation_data.action)
        
        made += 1
    
    log(f"[vehicles] Created {made} vehicles (frames {fmin}..{fmax})")
    return made, fmin, fmax

# --------------------------------------------------------------------
# ROAD PATH VISUALIZATION FUNCTIONS
# --------------------------------------------------------------------

# Cache for loaded road collection
_road_collection_cache = None

def load_road_collection() -> bpy.types.Collection:
    """
    Load the road collection from ROAD_ASSET_BLEND.
    Uses caching to avoid reloading.
    Returns the loaded collection or None if loading fails.
    """
    global _road_collection_cache
    
    if _road_collection_cache is not None:
        return _road_collection_cache
    
    blend_path = ROAD_ASSET_BLEND
    coll_name = ROAD_COLLECTION
    
    if not os.path.isfile(blend_path):
        log(f"[roads] WARNING: Road blend file not found: {blend_path}")
        return None
    
    # Generate unique collection name for the source
    unique_name = f"_ROAD_SRC_{coll_name}"
    
    # Check if already loaded
    if unique_name in bpy.data.collections:
        _road_collection_cache = bpy.data.collections[unique_name]
        return _road_collection_cache
    
    # Load the collection
    try:
        with bpy.data.libraries.load(blend_path, link=(ROAD_IMPORT_METHOD == "LINK")) as (data_from, data_to):
            # Try to find the collection
            if coll_name in data_from.collections:
                data_to.collections = [coll_name]
            else:
                # Try case variations
                for name in data_from.collections:
                    if name.lower() == coll_name.lower():
                        data_to.collections = [name]
                        break
                else:
                    # Use first available collection
                    if data_from.collections:
                        data_to.collections = [data_from.collections[0]]
                        log(f"[roads] Using collection '{data_from.collections[0]}' instead of '{coll_name}'")
        
        if data_to.collections:
            loaded_coll = data_to.collections[0]
            if loaded_coll:
                # Rename to unique name to avoid conflicts
                loaded_coll.name = unique_name
                
                # IMPORTANT: Link collection to scene so instances can reference it
                # Collection must be in scene hierarchy for instances to render
                bpy.context.scene.collection.children.link(loaded_coll)
                
                # Hide the source collection using exclude (same as cars)
                # This hides it from view but allows instances to still render
                hide_collection_in_all_scenes(unique_name, True)
                
                _road_collection_cache = loaded_coll
                log(f"[roads] Loaded road collection from {blend_path}")
                return _road_collection_cache
    except Exception as e:
        log(f"[roads] ERROR loading road collection: {e}")
    
    return None


def spawn_road_instance(name: str, x: float, y: float, z: float,
                        yaw_rad: float, scale_x: float, scale_y: float,
                        parent_coll: bpy.types.Collection) -> bpy.types.Object:
    """
    Create a collection instance of the road at the given position and rotation.
    
    Args:
        name: Name for the instance
        x, y, z: World position
        yaw_rad: Rotation in radians around Z axis
        scale_x: Scale along X (length direction)
        scale_y: Scale along Y (width direction)
        parent_coll: Collection to link the instance to
    
    Returns:
        The created empty object (collection instance)
    """
    road_coll = load_road_collection()
    if road_coll is None:
        return None
    
    # Use the operator to create collection instance (more reliable)
    bpy.ops.object.collection_instance_add(
        collection=road_coll.name,
        location=(x, y, z)
    )
    inst = bpy.context.active_object
    
    # Set properties
    inst.name = name
    inst.empty_display_size = 0  # Hide the axis display
    
    # Set rotation
    inst.rotation_mode = 'XYZ'
    inst.rotation_euler = (0.0, 0.0, yaw_rad)
    
    # Set scale
    inst.scale = (scale_x * ROAD_GLOBAL_SCALE, scale_y * ROAD_GLOBAL_SCALE, ROAD_GLOBAL_SCALE)
    
    # Move to parent collection
    if parent_coll:
        # Unlink from current collections
        for c in list(inst.users_collection):
            c.objects.unlink(inst)
        # Link to parent collection
        parent_coll.objects.link(inst)
    
    return inst


def build_roads_from_csv(csv_path: str, coll_name: str = ROADS_COLLECTION):
    """
    Read the vehicle_path_record CSV and create road instances for continuous straight sections.
    
    CSV format: path_id,road_index,sample_index,t,x,y,z,angle_deg,lane_width,length,control_point_index
    
    Instead of creating one road per sample, this merges consecutive samples with the same
    direction into single road segments. This results in fewer objects and no mid-road overlaps.
    
    Returns:
        (roads_created, error_message or None)
    """
    if not csv_path or not os.path.isfile(csv_path):
        log(f"[roads] Vehicle path CSV not found: {csv_path}")
        return 0, f"File not found: {csv_path}"
    
    # Ensure road collection is loaded
    road_coll = load_road_collection()
    if road_coll is None:
        return 0, "Failed to load road.blend"
    
    # Create or get parent collection for road instances
    if coll_name in bpy.data.collections:
        coll = bpy.data.collections[coll_name]
    else:
        coll = bpy.data.collections.new(coll_name)
        bpy.context.scene.collection.children.link(coll)
    
    # Parse CSV and group samples by path_id
    paths = {}  # path_id -> list of sample records (excluding control points)
    
    with open(csv_path, 'r', newline='') as f:
        reader = csv.DictReader(f)
        for row in reader:
            try:
                path_id = int(row.get('path_id', 0))
                sample_idx = int(row.get('sample_index', 0))
                
                # Skip control points (sample_index = -1), we only want samples
                if sample_idx == -1:
                    continue
                
                t = float(row.get('t', 0))
                x = float(row.get('x', 0))
                y = float(row.get('y', 0))
                z = float(row.get('z', 0))
                angle_deg = float(row.get('angle_deg', 0))
                lane_width = float(row.get('lane_width', 40))
                length_str = row.get('length', '')
                length = float(length_str) if length_str else 0
                
                if path_id not in paths:
                    paths[path_id] = []
                
                record = {
                    'sample_index': sample_idx,
                    't': t,
                    'x': x,
                    'y': y,
                    'z': z,
                    'angle_deg': angle_deg,
                    'lane_width': lane_width,
                    'length': length
                }
                
                paths[path_id].append(record)
                    
            except (ValueError, KeyError) as e:
                continue  # Skip malformed rows
    
    def normalize_angle(angle):
        """Normalize angle to -180 to 180 range."""
        while angle > 180:
            angle -= 360
        while angle < -180:
            angle += 360
        return angle
    
    def angles_match(angle1, angle2):
        """Check if two angles are within tolerance."""
        diff = abs(normalize_angle(angle1 - angle2))
        return diff < ROAD_ANGLE_TOLERANCE or diff > (360 - ROAD_ANGLE_TOLERANCE)
    
    # Create road instances for continuous straight sections
    roads_created = 0
    total_samples = 0
    total_segments = 0
    
    for path_id, samples in paths.items():
        # Sort samples by sample_index
        samples.sort(key=lambda r: r['sample_index'])
        total_samples += len(samples)
        
        if len(samples) < 2:
            continue
        
        # Group consecutive samples with same direction into segments
        # Each segment is a list of samples that form a continuous straight line
        segments = []
        current_segment = [samples[0]]
        
        for i in range(1, len(samples)):
            prev_sample = samples[i - 1]
            curr_sample = samples[i]
            
            # Calculate direction from prev to curr
            dx = curr_sample['x'] - prev_sample['x']
            dy = curr_sample['y'] - prev_sample['y']
            
            if abs(dx) > 1e-6 or abs(dy) > 1e-6:
                # Calculate angle of this segment
                segment_angle = math.degrees(math.atan2(dy, dx))
                
                # Get angle of current segment (from first to second point, or stored angle)
                if len(current_segment) >= 2:
                    first = current_segment[0]
                    second = current_segment[1]
                    base_dx = second['x'] - first['x']
                    base_dy = second['y'] - first['y']
                    if abs(base_dx) > 1e-6 or abs(base_dy) > 1e-6:
                        base_angle = math.degrees(math.atan2(base_dy, base_dx))
                    else:
                        base_angle = first['angle_deg']
                else:
                    base_angle = current_segment[0]['angle_deg']
                
                # Check if direction matches
                if angles_match(segment_angle, base_angle):
                    # Same direction, extend current segment
                    current_segment.append(curr_sample)
                else:
                    # Direction changed, start new segment
                    if len(current_segment) >= 2:
                        segments.append(current_segment)
                    current_segment = [prev_sample, curr_sample]
            else:
                # Zero-length step, just add to current segment
                current_segment.append(curr_sample)
        
        # Don't forget the last segment
        if len(current_segment) >= 2:
            segments.append(current_segment)
        
        total_segments += len(segments)
        
        # Create one road instance per segment
        for seg_idx, segment in enumerate(segments):
            first_sample = segment[0]
            last_sample = segment[-1]
            
            # Calculate total length of this segment
            dx = last_sample['x'] - first_sample['x']
            dy = last_sample['y'] - first_sample['y']
            segment_length = math.hypot(dx, dy)
            
            if segment_length < 1e-6:
                continue
            
            # Apply shrink factor
            segment_length *= (1.0 - 2.0 * ROAD_SHRINK_FACTOR)
            if segment_length < 1e-6:
                continue
            
            # Calculate center position
            center_x = (first_sample['x'] + last_sample['x']) / 2.0
            center_y = (first_sample['y'] + last_sample['y']) / 2.0
            center_z = (first_sample['z'] + last_sample['z']) / 2.0 + ROAD_Z_OFFSET
            
            # Apply coordinate transformation
            center_x = center_x * VEHICLE_XY_SCALE
            if VEHICLE_INVERT_Y:
                center_y = -center_y * VEHICLE_XY_SCALE
            else:
                center_y = center_y * VEHICLE_XY_SCALE
            center_z = center_z * VEHICLE_Z_SCALE + VEHICLE_Z_OFFSET
            
            # Calculate angle from direction
            angle_rad = math.atan2(dy, dx)
            yaw_rad = -angle_rad  # Apply inversion
            
            # Get lane width (use first sample's width)
            lane_width = first_sample['lane_width']
            
            # Calculate scale factors
            scale_x = (segment_length * VEHICLE_XY_SCALE) / ROAD_BASE_LENGTH
            scale_y = (lane_width * VEHICLE_XY_SCALE) / ROAD_BASE_WIDTH
            
            # Create road instance
            road_name = f"{ROAD_INSTANCE_PREFIX}{path_id}_{seg_idx}"
            road_inst = spawn_road_instance(
                road_name, center_x, center_y, center_z,
                yaw_rad, scale_x, scale_y, parent_coll=coll
            )
            
            if road_inst:
                roads_created += 1
    
    log(f"[roads] Created {roads_created} road segments from {total_samples} samples ({total_segments} continuous sections) across {len(paths)} paths")
    return roads_created, None

# --------------------------------------------------------------------
# Alembic / CacheFile functions (unchanged from original)
# --------------------------------------------------------------------

def create_cachefile(filepath: str, name_hint: str = "cf") -> bpy.types.CacheFile:
    """Open an Alembic file and return the new CacheFile object."""
    before = {cf.name for cf in bpy.data.cache_files}
    bpy.ops.cachefile.open(filepath=filepath)
    new = [cf for cf in bpy.data.cache_files if cf.name not in before] or [bpy.data.cache_files[-1]]
    cf = new[-1]
    try:
        cf.name = name_hint
    except Exception:
        pass
    if hasattr(cf, "override_frame"):
        try:
            cf.override_frame = True
        except Exception:
            pass
    if hasattr(cf, "filepath") and not getattr(cf, "filepath", None):
        try:
            cf.filepath = filepath
        except Exception:
            pass
    return cf

def msc_of(obj: bpy.types.Object):
    """Return the first MESH_SEQUENCE_CACHE modifier on an object, if any."""
    for m in obj.modifiers:
        if m.type == 'MESH_SEQUENCE_CACHE':
            return m
    return None

def add_driver_on_cachefile(cf: bpy.types.CacheFile, agent: bpy.types.Object) -> str:
    """Add a driver on the CacheFile to drive its frame/time by agent distance."""
    prop = "frame" if hasattr(cf, "frame") else ("time" if hasattr(cf, "time") else None)
    if not prop:
        raise RuntimeError("CacheFile has no frame/time to drive.")
    try:
        cf.driver_remove(prop)
    except Exception:
        pass
    fcu = cf.driver_add(prop)
    d = fcu.driver
    d.type = 'SCRIPTED'
    for v in list(d.variables):
        d.variables.remove(v)
    v = d.variables.new()
    v.name = "dist"
    v.type = "SINGLE_PROP"
    v.targets[0].id = agent
    v.targets[0].data_path = '["dist_m"]'
    if prop == "time":
        d.expression = f'((dist/{STRIDE_M})*{CYCLE_SEC}) % {CYCLE_SEC}'
    else:
        d.expression = f'(((dist/{STRIDE_M})*{CYCLE_SEC})*{FPS}) % {LOOP_FRAMES}'
    return prop

# ---------- Tail cleaning ----------
def _near(a,b,tol): return abs(a-b) <= tol
def _same_pose(r1, r2, pos_tol=TAIL_POS_TOL_M, yaw_tol_deg=TAIL_YAW_TOL_DEG):
    _,x1,y1,z1,yaw1,_ = r1
    _,x2,y2,z2,yaw2,_ = r2
    return (_near(x1,x2,pos_tol) and _near(y1,y2,pos_tol) and _near(z1,z2,pos_tol)
            and _near(yaw1,yaw2, math.radians(yaw_tol_deg)))

def prune_stationary_tail(rows):
    if not TAIL_DEDUP_ENABLE or len(rows) < 2:
        return rows, None
    last = rows[-1]
    i = len(rows)-2
    found_dup = False
    earliest_dup_idx = len(rows)-1
    while i >= 0 and _same_pose(rows[i], last):
        found_dup = True
        earliest_dup_idx = i
        i -= 1
    if not found_dup:
        return rows, None
    pruned = rows[:earliest_dup_idx+1]
    return pruned, None

# ---------- Carriers from CSV ----------
def build_carriers(csv_path, coll_name):
    if not os.path.isfile(csv_path):
        log(f"[carriers] CSV not found: {csv_path} (skip)")
        return 0, None, None
    coll = get_or_make_coll(coll_name)

    from collections import defaultdict
    rows_by_id = defaultdict(list)
    with open(csv_path, newline='') as f:
        rdr = csv.DictReader(f)
        needed = ["time_s","agent_id","x","y","z","yaw_deg"]
        for n in needed:
            if n not in rdr.fieldnames:
                raise RuntimeError(f"CSV missing column: {n}")
        has_speed = "speed_mps" in rdr.fieldnames
        for r in rdr:
            t = float(r["time_s"])
            aid = str(r["agent_id"])
            x  = float(r["x"]) * AGENT_XY_SCALE
            y_ = float(r["y"]) * AGENT_XY_SCALE
            y  = -y_ if AGENT_INVERT_Y else y_
            z  = float(r["z"]) * AGENT_Z_SCALE
            yaw_deg = float(r["yaw_deg"])
            spd = float(r["speed_mps"]) if has_speed and r.get("speed_mps") not in ("","nan",None) else None
            rows_by_id[aid].append((t,x,y,z,math.radians(yaw_deg),spd))

    made = 0
    fmin, fmax = None, None

    for aid, rows in rows_by_id.items():
        rows.sort(key=lambda k:k[0])
        rows, _ = prune_stationary_tail(rows)

        e = bpy.data.objects.new(f"{CARRIER_PREFIX}{aid}", None)
        e.empty_display_type = 'PLAIN_AXES'
        coll.objects.link(e)

        dist = 0.0
        prev = None
        for (t,x,y,z,yaw_rad,spd) in rows:
            frame = round(t * FPS)
            fmin = frame if fmin is None else min(fmin, frame)
            fmax = frame if fmax is None else max(fmax, frame)

            e.location = (x,y,z); e.keyframe_insert("location", frame=frame)
            e.rotation_mode = 'XYZ'
            e.rotation_euler = (0.0, 0.0, yaw_rad - math.radians(Z_FACING_FIX_DEG))
            e.keyframe_insert("rotation_euler", frame=frame)

            if prev is not None:
                step = math.dist((x,y,z), (prev[0],prev[1],prev[2]))
                dist += step
                dt = max(t - prev[3], 1e-9)
                inst = step / dt
            else:
                inst = 0.0
            e["dist_m"] = dist; e.keyframe_insert('["dist_m"]', frame=frame)
            e["speed_mps"] = float(spd if spd is not None else inst); e.keyframe_insert('["speed_mps"]', frame=frame)
            prev = (x,y,z,t)

        if e.animation_data and e.animation_data.action:
            set_linear(e.animation_data.action)
        made += 1

    if fmin is not None:
        sc = bpy.context.scene
        sc.frame_start = fmin
        sc.frame_end   = fmax
        sc.use_preview_range = False

    log(f"[carriers] {made} agents (frames {fmin}..{fmax})")
    return (made, fmin, fmax)

# ---------- Template walker ----------
def make_template_walker():
    coll = get_or_make_coll(WALKERS_COLLECTION)
    mesh = bpy.data.meshes.new("walker_template_mesh")
    obj = bpy.data.objects.new("walker_template", mesh)
    coll.objects.link(obj)
    msc = obj.modifiers.new(name="Alembic", type='MESH_SEQUENCE_CACHE')
    return obj, msc

def attach_to_carrier(obj: bpy.types.Object, carrier: bpy.types.Object) -> None:
    for c in list(obj.constraints):
        if c.name.startswith("CL_") or c.name.startswith("CR_"):
            obj.constraints.remove(c)
    if ATTACH_MODE.upper() == "PARENT":
        obj.parent = carrier
        obj.matrix_parent_inverse = carrier.matrix_world.inverted()
    else:
        obj.parent = None
        cl = obj.constraints.new('COPY_LOCATION')
        cl.name = f"CL_{carrier.name}"
        cl.target = carrier
        cr = obj.constraints.new('COPY_ROTATION')
        cr.name = f"CR_{carrier.name}"
        cr.target = carrier

def build_walkers_random(owner, owner_msc, abc_files):
    carriers = [o for o in bpy.data.objects if o.type=='EMPTY' and o.name.startswith(CARRIER_PREFIX)]
    if not carriers:
        log("[walkers] No carriers found; skipping walker builds.")
        return
    coll = get_or_make_coll(WALKERS_COLLECTION)
    abc_pool = list(abc_files)
    rng.shuffle(abc_pool)
    idx = 0
    for carrier in sorted(carriers, key=lambda c: c.name):
        aid = carrier.name.replace(CARRIER_PREFIX, "")
        wname = f"walker_{aid}"
        if wname in bpy.data.objects:
            continue
        path = abc_pool[idx % len(abc_pool)]
        idx += 1
        w = owner.copy()
        w.data = owner.data.copy()
        coll.objects.link(w)
        w.name = wname
        attach_to_carrier(w, carrier)
        msc = msc_of(w)
        if not msc:
            msc = w.modifiers.new(name="Alembic", type='MESH_SEQUENCE_CACHE')
        cf = create_cachefile(path, f"cf_{wname}")
        msc.cache_file = cf
        add_driver_on_cachefile(cf, carrier)
    log(f"[walkers] {idx} walkers attached.")

def assign_random_materials():
    if not ASSIGN_DONOR_MATERIALS:
        return
    donor_coll = bpy.data.collections.get(DONOR_COLLECTION_NAME)
    if not donor_coll:
        log(f"[skins] Donor collection '{DONOR_COLLECTION_NAME}' not found; skipping.")
        return
    donors = [o for o in donor_coll.all_objects if o.type == 'MESH' and o.data and o.data.materials]
    if not donors:
        log("[skins] No donor meshes with materials found.")
        return
    walkers = [o for o in bpy.data.objects if o.type == 'MESH' and o.name.startswith("walker_")]
    for w in walkers:
        donor = rng.choice(donors)
        if w.data.users > 1:
            w.data = w.data.copy()
        w.data.materials.clear()
        for mat in donor.data.materials:
            w.data.materials.append(mat)
    log(f"[skins] Assigned random materials to {len(walkers)} walkers from {len(donors)} donors.")

# ---------- Destination loading ----------
def ensure_destination_loaded():
    coll = bpy.data.collections.get(DEST_COLLECTION)
    if coll:
        hide_collection_in_all_scenes(coll.name, True)
        return coll
    blend_file_path = DEST_ASSET_BLEND
    collection_name = DEST_COLLECTION
    with bpy.data.libraries.load(blend_file_path, link=False) as (data_from, data_to):
        if collection_name in data_from.collections:
            data_to.collections = [collection_name]
        else:
            raise RuntimeError(f"Collection '{collection_name}' not found in {blend_file_path}")
    coll = data_to.collections[0]
    if coll.name not in [c.name for c in bpy.context.scene.collection.children]:
        bpy.context.scene.collection.children.link(coll)
    hide_collection_in_all_scenes(coll.name, True)
    return coll

def spawn_destination_instance(name: str, x: float, y: float, z: float, parent_coll=None, appear_time_s=None):
    dest_coll = ensure_destination_loaded()
    rz = rng.uniform(0.0, 2.0*math.pi) if DEST_RANDOM_Z_ROT else 0.0
    inst = add_collection_instance(dest_coll, (x, y, z), (0.0, 0.0, rz), DEST_GLOBAL_SCALE)
    inst.name = name
    if parent_coll:
        for c in list(inst.users_collection):
            c.objects.unlink(inst)
        parent_coll.objects.link(inst)
    if appear_time_s is not None:
        key_appear_at_time(inst, appear_time_s, FPS)
    return inst

# ---------- GridWall helpers ----------
TEMPLATES_COLL = "_TEMPLATES"
GRIDWALL_TEMPLATE_NAME = "GridWall_TemplateCube"

def ensure_template_cube():
    existing = bpy.data.objects.get(GRIDWALL_TEMPLATE_NAME)
    if existing:
        return existing
    templates_coll = get_or_make_coll(TEMPLATES_COLL)
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0.0, 0.0, 0.0))
    cube = bpy.context.active_object
    cube.name = GRIDWALL_TEMPLATE_NAME
    for c in list(cube.users_collection):
        c.objects.unlink(cube)
    templates_coll.objects.link(cube)
    templates_coll.hide_viewport = True
    templates_coll.hide_render = True
    return cube

def spawn_gridwall_from_template(name, x, y, z, dims, row=None, parent_coll=None, appear_time_s=None):
    template = ensure_template_cube()
    cube = template.copy()
    cube.data = template.data.copy()
    cube.name = name
    cube.location = (x, y, z)
    dx, dy, dz = dims
    cube.scale = (dx, dy, dz)
    if parent_coll:
        parent_coll.objects.link(cube)
    else:
        bpy.context.scene.collection.objects.link(cube)
    if appear_time_s is not None:
        key_appear_at_time(cube, appear_time_s, FPS)
    return cube

def parse_gridwall_dims(row):
    dx = float(row.get("size_x", GRIDWALL_DEFAULT_SIZE[0])) if row.get("size_x") else GRIDWALL_DEFAULT_SIZE[0]
    dy = float(row.get("size_y", GRIDWALL_DEFAULT_SIZE[1])) if row.get("size_y") else GRIDWALL_DEFAULT_SIZE[1]
    dz = float(row.get("size_z", GRIDWALL_DEFAULT_SIZE[2])) if row.get("size_z") else GRIDWALL_DEFAULT_SIZE[2]
    return (dx, dy, dz)

def parse_fire_scale(row):
    def _f(s):
        try: return float(s)
        except: return None
    for col in FIRE_UNIFORM_SCALE_COLS:
        v = (row.get(col, "") or "").strip()
        if v:
            s = _f(v)
            if s is not None: 
                return (s, s, s)
    try:
        sx = _f(row.get(FIRE_XYZ_SCALE_COLS[0], ""))
        sy = _f(row.get(FIRE_XYZ_SCALE_COLS[1], ""))
        sz = _f(row.get(FIRE_XYZ_SCALE_COLS[2], ""))
        if sx is not None and sy is not None and sz is not None:
            return (sx, sy, sz)
    except: 
        pass
    return (1.0, 1.0, 1.0)

# ---------- Obstacles from CSV ----------
def place_obstacles_from_csv(csv_path):
    if not os.path.isfile(csv_path):
        log(f"[obstacles] CSV not found: {csv_path} (skip)")
        return 0

    fire_src = None
    try:
        fire_src = ensure_collection_loaded(FIRE_ASSET_BLEND, FIRE_COLLECTION, FIRE_IMPORT_METHOD)
        hide_collection_in_all_scenes(fire_src.name, True)
    except Exception as e:
        log(f"[obstacles] Warning: Could not load fire asset: {e}")
    
    # Pre-load building, decor, streetlight collections
    try:
        ensure_all_building_collections_loaded()
    except Exception as e:
        log(f"[obstacles] Warning: Could not load building assets: {e}")
    
    try:
        ensure_all_decor_collections_loaded()
    except Exception as e:
        log(f"[obstacles] Warning: Could not load decor assets: {e}")
    
    try:
        ensure_all_streetlight_collections_loaded()
    except Exception as e:
        log(f"[obstacles] Warning: Could not load streetlight assets: {e}")
    
    # Pre-load crosswalk collection
    try:
        load_crosswalk_collection()
    except Exception as e:
        log(f"[obstacles] Warning: Could not load crosswalk asset: {e}")
    
    # Pre-load traffic light collections (red, yellow, green)
    try:
        ensure_all_trafficlight_collections_loaded()
    except Exception as e:
        log(f"[obstacles] Warning: Could not load traffic light assets: {e}")
    
    fire_coll = get_or_make_coll(FIRES_COLLECTION)
    wall_coll = get_or_make_coll(GRIDWALLS_COLLECTION)
    dest_coll_parent = get_or_make_coll(DESTINATIONS_COLLECTION)
    building_coll = get_or_make_coll(BUILDINGS_COLLECTION)
    decor_coll = get_or_make_coll(DECORS_COLLECTION)
    streetlight_coll = get_or_make_coll(STREETLIGHTS_COLLECTION)
    crosswalk_coll = get_or_make_coll(CROSSWALKS_COLLECTION)
    trafficlight_coll = get_or_make_coll(TRAFFICLIGHTS_COLLECTION)

    fire_rows, wall_rows, dest_rows, remove_rows = [], [], [], []
    building_rows, decor_rows, streetlight_rows = [], [], []
    crosswalk_rows, trafficlight_rows, trafficlight_state_rows = [], [], []
    
    with open(csv_path, newline='') as f:
        rdr = csv.DictReader(f)
        required = ["time_added", "type", "id", "x", "y", "z"]
        missing = [k for k in required if k not in rdr.fieldnames]
        if missing:
            raise RuntimeError(f"Obstacles CSV missing columns: {missing}")
        
        # Check if optional columns exist
        has_orientation = "orientation" in rdr.fieldnames
        has_rotation_deg = "rotation_deg" in rdr.fieldnames
        has_state = "state" in rdr.fieldnames
        
        for r in rdr:
            typ = (r["type"] or "").strip().lower()
            try:
                t = float(r["time_added"])
                idx = str(r["id"]).strip()
                x = float(r["x"]) * OBST_XY_SCALE
                y_raw = float(r["y"]) * OBST_XY_SCALE
                y = -y_raw if OBST_INVERT_Y else y_raw
                z = float(r["z"]) * OBST_Z_SCALE + OBST_Z_OFFSET
                # Parse orientation (in degrees from CSV)
                orientation = 0.0
                if has_orientation and r.get("orientation"):
                    try:
                        orientation = float(r["orientation"])
                    except:
                        orientation = 0.0
                # Parse rotation_deg for crosswalks
                rotation_deg = 0.0
                if has_rotation_deg and r.get("rotation_deg"):
                    try:
                        rotation_deg = float(r["rotation_deg"])
                    except:
                        rotation_deg = 0.0
                # Parse state for traffic lights
                state = 0
                if has_state and r.get("state"):
                    try:
                        state = int(r["state"])
                    except:
                        state = 0
            except Exception as e:
                print(f"[obstacles] Skipping row: {r} | error: {e}")
                continue

            if typ == "fire":
                sxyz = parse_fire_scale(r) if FIRE_USE_CSV_SCALE else (1.0, 1.0, 1.0)
                fire_rows.append((t, idx, x, y, z, sxyz))
            elif typ == "gridwall":
                dims = parse_gridwall_dims(r)
                wall_rows.append((t, idx, x, y, z, dims, r))
            elif typ in {"destination", "dest", "exit"}:
                dest_rows.append((t, idx, x, y, z))
            elif typ.lower() in {"removeagent", "remove_agent", "remove agent"}:
                remove_rows.append((t, idx))
            elif typ == "building":
                building_rows.append((t, idx, x, y, z, orientation))
            elif typ == "decor":
                decor_rows.append((t, idx, x, y, z, orientation))
            elif typ == "streetlight":
                streetlight_rows.append((t, idx, x, y, z, orientation))
            elif typ == "vpcrosswalk":
                crosswalk_rows.append((t, idx, x, y, z, rotation_deg))
            elif typ == "trafficlight":
                trafficlight_rows.append((t, idx, x, y, z, state))
            elif typ == "trafficlightstatechange":
                trafficlight_state_rows.append((t, idx, x, y, z, state))

    max_frame = bpy.context.scene.frame_end or 1

    # ---- Fires ----
    fire_rows.sort(key=lambda k: k[0])
    created_fire = 0
    
    if fire_src:
        for (t, idx, x, y, z, sxyz) in fire_rows:
            if isinstance(FIRE_GLOBAL_SCALE, (tuple, list)):
                sxyz = (sxyz[0] * FIRE_GLOBAL_SCALE[0], 
                        sxyz[1] * FIRE_GLOBAL_SCALE[1], 
                        sxyz[2] * FIRE_GLOBAL_SCALE[2])
            else:
                sxyz = (sxyz[0] * FIRE_GLOBAL_SCALE, 
                        sxyz[1] * FIRE_GLOBAL_SCALE, 
                        sxyz[2] * FIRE_GLOBAL_SCALE)
            
            rz = rng.uniform(0.0, 2.0 * math.pi) if FIRE_RANDOM_Z_ROT else 0.0
            
            inst = add_collection_instance(
                fire_src, 
                (x, y, z), 
                (0, 0, rz), 
                sxyz, 
                name=f"{FIRE_INSTANCE_NAME_PREFIX}{idx}", 
                parent_coll=fire_coll
            )
            
            f_show = key_appear_at_time(inst, t, FPS)
            max_frame = max(max_frame, f_show + 60)
            created_fire += 1

    # ---- GridWalls ----
    wall_rows.sort(key=lambda k: k[0])
    created_walls = 0
    for (t, idx, x, y, z, dims, raw_row) in wall_rows:
        name = f"GridWall_{idx}"
        cube = spawn_gridwall_from_template(name, x, y, z, dims, row=raw_row, parent_coll=wall_coll, appear_time_s=t)
        max_frame = max(max_frame, int(round(t * FPS)) + 60)
        created_walls += 1

    # ---- Destinations ----
    dest_rows.sort(key=lambda k: k[0])
    created_dests = 0
    for (t, idx, x, y, z) in dest_rows:
        name = f"{DEST_INSTANCE_PREFIX}{idx}"
        spawn_destination_instance(name, x, y, z, parent_coll=dest_coll_parent, appear_time_s=t)
        f_show = max(int(round(t * FPS)), 1)
        max_frame = max(max_frame, f_show + 60)
        created_dests += 1

    # ---- Buildings ----
    building_rows.sort(key=lambda k: k[0])
    created_buildings = 0
    if _building_collections_cache:
        for (t, idx, x, y, z, orientation) in building_rows:
            name = f"{BUILDING_INSTANCE_PREFIX}{idx}"
            yaw_rad = math.radians(orientation)
            inst = spawn_building_instance(name, x, y, z, yaw_rad, idx, parent_coll=building_coll)
            if inst:
                f_show = key_appear_at_time(inst, t, FPS)
                max_frame = max(max_frame, f_show + 60)
                created_buildings += 1

    # ---- Decors ----
    decor_rows.sort(key=lambda k: k[0])
    created_decors = 0
    if _decor_collections_cache:
        for (t, idx, x, y, z, orientation) in decor_rows:
            name = f"{DECOR_INSTANCE_PREFIX}{idx}"
            yaw_rad = math.radians(orientation)
            inst = spawn_decor_instance(name, x, y, z, yaw_rad, idx, parent_coll=decor_coll)
            if inst:
                f_show = key_appear_at_time(inst, t, FPS)
                max_frame = max(max_frame, f_show + 60)
                created_decors += 1

    # ---- Streetlights ----
    streetlight_rows.sort(key=lambda k: k[0])
    created_streetlights = 0
    if _streetlight_collections_cache:
        for (t, idx, x, y, z, orientation) in streetlight_rows:
            name = f"{STREETLIGHT_INSTANCE_PREFIX}{idx}"
            yaw_rad = math.radians(orientation)
            inst = spawn_streetlight_instance(name, x, y, z, yaw_rad, idx, parent_coll=streetlight_coll)
            if inst:
                f_show = key_appear_at_time(inst, t, FPS)
                max_frame = max(max_frame, f_show + 60)
                created_streetlights += 1

    # ---- Crosswalks ----
    crosswalk_rows.sort(key=lambda k: k[0])
    created_crosswalks = 0
    if _crosswalk_collection_cache:
        for (t, idx, x, y, z, rotation_deg) in crosswalk_rows:
            name = f"{CROSSWALK_INSTANCE_PREFIX}{idx}"
            yaw_rad = math.radians(rotation_deg)
            inst = spawn_crosswalk_instance(name, x, y, z, yaw_rad, parent_coll=crosswalk_coll)
            if inst:
                f_show = key_appear_at_time(inst, t, FPS)
                max_frame = max(max_frame, f_show + 60)
                created_crosswalks += 1

    # ---- Traffic Lights ----
    # First create all traffic light instances (with all 3 colors at same position)
    trafficlight_rows.sort(key=lambda k: k[0])
    created_trafficlights = 0
    trafficlight_instances = {}  # Map from id -> {red, yellow, green} instances
    
    if _trafficlight_red_cache or _trafficlight_yellow_cache or _trafficlight_green_cache:
        for (t, idx, x, y, z, initial_state) in trafficlight_rows:
            name_prefix = f"{TRAFFICLIGHT_INSTANCE_PREFIX}{idx}"
            instances = spawn_trafficlight_instances(name_prefix, x, y, z, parent_coll=trafficlight_coll)
            
            if instances:
                trafficlight_instances[idx] = instances
                
                # Set initial visibility based on initial state
                frame = max(int(round(t * FPS)), 1)
                color = get_trafficlight_color_for_state(initial_state)
                
                # At frame 1, set initial state (show correct color, hide others)
                for col_name, inst in instances.items():
                    if inst is None:
                        continue
                    should_show = (col_name == color)
                    inst.hide_viewport = not should_show
                    inst.hide_render = not should_show
                    inst.keyframe_insert("hide_viewport", frame=1)
                    inst.keyframe_insert("hide_render", frame=1)
                
                # Also keyframe appear time if needed
                if frame > 1:
                    for inst in instances.values():
                        if inst:
                            key_appear_at_time(inst, t, FPS)
                
                max_frame = max(max_frame, frame + 60)
                created_trafficlights += 1
    
    # ---- Traffic Light State Changes ----
    # Apply state change keyframes to existing traffic lights
    trafficlight_state_rows.sort(key=lambda k: k[0])
    state_changes_applied = 0
    
    for (t, idx, x, y, z, state) in trafficlight_state_rows:
        if idx in trafficlight_instances:
            frame = max(int(round(t * FPS)), 1)
            keyframe_trafficlight_state(trafficlight_instances[idx], frame, state)
            max_frame = max(max_frame, frame + 60)
            state_changes_applied += 1

    # ---- RemoveAgent events ----
    remove_rows.sort(key=lambda k: k[0])
    removed_agents = 0
    for (t, idx) in remove_rows:
        frame = max(int(round(t * FPS)), 1)
        carrier = bpy.data.objects.get(f"{CARRIER_PREFIX}{idx}")
        walker  = bpy.data.objects.get(f"walker_{idx}")
        if carrier:
            carrier.hide_viewport = False; carrier.keyframe_insert("hide_viewport", frame=frame-1)
            carrier.hide_render   = False; carrier.keyframe_insert("hide_render",   frame=frame-1)
            carrier.hide_viewport = True;  carrier.keyframe_insert("hide_viewport", frame=frame)
            carrier.hide_render   = True;  carrier.keyframe_insert("hide_render",   frame=frame)
            removed_agents += 1
        if walker:
            walker.hide_viewport = False; walker.keyframe_insert("hide_viewport", frame=frame-1)
            walker.hide_render   = False; walker.keyframe_insert("hide_render",   frame=frame-1)
            walker.hide_viewport = True;  walker.keyframe_insert("hide_viewport", frame=frame)
            walker.hide_render   = True;  walker.keyframe_insert("hide_render",   frame=frame)
        max_frame = max(max_frame, frame + 60)

    bpy.context.scene.frame_end = int(max_frame)
    log(f"[obstacles] Fire={created_fire}, GridWall={created_walls}, Destination={created_dests}, Building={created_buildings}, Decor={created_decors}, Streetlight={created_streetlights}, Crosswalk={created_crosswalks}, TrafficLight={created_trafficlights}, StateChanges={state_changes_applied}, RemoveAgent={removed_agents}")
    return created_fire + created_walls + created_dests + created_buildings + created_decors + created_streetlights + created_crosswalks + created_trafficlights + removed_agents

# ---------------- MAIN ----------------
def main():
    set_cycles_for_all_scenes()
    ensure_scene_defaults()
    
    fmin, fmax = None, None
    agents_made = 0
    
    # ---- AGENTS & WALKERS ----
    if ENABLE_AGENTS and AGENTS_CSV:
        try:
            agents_made, fmin, fmax = build_carriers(AGENTS_CSV, CARRIERS_COLLECTION)
            log(f"[agents] Created {agents_made} agent carriers")
        except Exception as e:
            log(f"[agents] Error loading agents: {e}")
            agents_made, fmin, fmax = 0, None, None
        
        # Attach walker meshes if enabled and we have agents
        if ENABLE_WALKERS and agents_made > 0:
            try:
                abc_files = sorted(glob.glob(os.path.join(ABC_DIR, ABC_PATTERN)))
                if abc_files:
                    template_obj, template_msc = make_template_walker()
                    build_walkers_random(template_obj, template_msc, abc_files)

                    # Fix object_path on Alembics if necessary
                    def _msc_of(o):
                        for m in o.modifiers:
                            if m.type == 'MESH_SEQUENCE_CACHE': return m
                        return None
                    def _probe_mesh_paths(filepath):
                        prev = set(bpy.data.objects)
                        try:
                            bpy.ops.wm.alembic_import(filepath=filepath, as_background_job=False)
                        except: return []
                        added=[o for o in bpy.data.objects if o not in prev]
                        results=[]
                        for o in added:
                            if o.type=='MESH':
                                md = next((m for m in o.modifiers if m.type=='MESH_SEQUENCE_CACHE'),None)
                                if md and getattr(md,"object_path",""):
                                    results.append(md.object_path)
                        for o in added:
                            try: bpy.data.objects.remove(o, do_unlink=True)
                            except: pass
                        return list(dict.fromkeys(results))
                    for w in [o for o in bpy.data.objects if o.type=='MESH' and  o.name.startswith('walker')]:
                        m=_msc_of(w); cf=getattr(m, "cache_file", None)
                        if m and cf and not getattr(m,"object_path",""):
                            paths=_probe_mesh_paths(cf.filepath)
                            if paths:
                                try: m.object_path=paths[0]
                                except: pass

                    assign_random_materials()
                    log(f"[walkers] Attached walker meshes from {len(abc_files)} Alembic files")
                else:
                    log(f"[walkers] No Alembic files found in {ABC_DIR} (skipping walkers)")
            except Exception as e:
                log(f"[walkers] Error loading walkers: {e}")
    else:
        log("[agents] Skipped (ENABLE_AGENTS=False or no AGENTS_CSV)")

    # ---- OBSTACLES (fires, walls, destinations, buildings, decors, streetlights) ----
    if ENABLE_OBSTACLES and OBSTACLES_CSV:
        try:
            obstacles_count = place_obstacles_from_csv(OBSTACLES_CSV)
            log(f"[obstacles] Processed {obstacles_count} obstacle entries")
        except Exception as e:
            log(f"[obstacles] Error loading obstacles: {e}")
    else:
        log("[obstacles] Skipped (ENABLE_OBSTACLES=False or no OBSTACLES_CSV)")

    # ---- VEHICLES ----
    vfmin, vfmax = None, None
    if ENABLE_VEHICLES and VEHICLES_CSV:
        try:
            vehicles_made, vfmin, vfmax = build_vehicles_from_csv(VEHICLES_CSV, CARS_COLLECTION)
            log(f"[vehicles] Created {vehicles_made} vehicles")
            
            # Update frame range if vehicles extend it
            if vfmin is not None and vfmax is not None:
                sc = bpy.context.scene
                if fmin is None or vfmin < sc.frame_start:
                    sc.frame_start = vfmin
                if fmax is None or vfmax > sc.frame_end:
                    sc.frame_end = vfmax
        except Exception as e:
            log(f"[vehicles] Error loading vehicles: {e}")
    else:
        log("[vehicles] Skipped (ENABLE_VEHICLES=False or no VEHICLES_CSV)")

    # ---- ROADS (vehicle path geometry) ----
    if ENABLE_ROADS and VEHICLE_PATHS_CSV:
        try:
            roads_made, road_error = build_roads_from_csv(VEHICLE_PATHS_CSV, ROADS_COLLECTION)
            if road_error:
                log(f"[roads] Warning: {road_error}")
            else:
                log(f"[roads] Created {roads_made} road segments")
        except Exception as e:
            log(f"[roads] Error loading roads: {e}")
    else:
        log("[roads] Skipped (ENABLE_ROADS=False or no VEHICLE_PATHS_CSV)")

    log("DONE. Replay import complete.")

if __name__ == '__main__':
    main()
    # Hide default objects if they still exist
    cube = bpy.data.objects.get("Cube")
    if cube:
        cube.hide_viewport = True
        cube.hide_render = True
    # Hide carriers collection
    carriers_coll = bpy.data.collections.get("CSV_Carriers")
    if carriers_coll:
        carriers_coll.hide_viewport = True
        carriers_coll.hide_render = True