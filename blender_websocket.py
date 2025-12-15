# blender_websocket.py - Real-time streaming server for the crowd simulator.
# Updated to support VEHICLES in addition to agents.

"""
Real-time listener for the browser-based crowd simulator via WebSockets.
Run this inside Blender after your CSV importer (so collections, materials
and helpers exist). The server listens on localhost:8765 for JSON.

Message types expected:

* initialState  : full scene state at connect time (agents + obstacles + vehicles).
* agentUpdate   : repeated frames (e.g., 24 Hz) with current agent poses.
* vehicleUpdate : repeated frames with current vehicle poses (NEW).
* newObstacle   : adds new fires/gridwalls/destinations live.
* removeAgent   : removes agents by id list.
* removeVehicle : removes vehicles by id list (NEW).
* removeObstacle: removes obstacles by type/id list.
* endOfStream   : stops keyframe recording if active.
"""

import asyncio
import websockets
from websockets.sync.server import serve

import importlib
import random
import bpy
import json
import math
import threading
import collections
import os
import glob

# ---- Random skin assignment for newly-spawned walkers -----------------------

DONOR_COLLECTION_CANDIDATES = [
    "people textured",
    "people textured mesh",
    "people procedural",
]

_SKIN_RNG_SEED = 1337
_DONOR_MESHES_CACHE = None
_AGENT_SKIN_MAP = {}

def _find_donor_collection():
    for name in DONOR_COLLECTION_CANDIDATES:
        c = bpy.data.collections.get(name)
        if c and any(o.type == 'MESH' for o in c.all_objects):
            return c
    return None

def _collect_donor_meshes():
    global _DONOR_MESHES_CACHE
    if _DONOR_MESHES_CACHE is not None:
        return _DONOR_MESHES_CACHE
    coll = _find_donor_collection()
    if not coll:
        print("[skins] No donor collection found.")
        _DONOR_MESHES_CACHE = []
        return _DONOR_MESHES_CACHE

    by_arm = {}
    for o in coll.all_objects:
        if o.type != 'MESH':
            continue
        arm_name = None
        for md in o.modifiers:
            if md.type == 'ARMATURE' and md.object:
                arm_name = md.object.name
                break
        key = arm_name or o.name
        if key not in by_arm:
            by_arm[key] = o

    donors = list(by_arm.values()) if by_arm else [o for o in coll.all_objects if o.type == 'MESH']
    donors.sort(key=lambda x: x.name.lower())
    _DONOR_MESHES_CACHE = donors
    print(f"[skins] Found {len(donors)} donor meshes in '{coll.name}'.")
    return _DONOR_MESHES_CACHE

def _pick_donor_for_agent(agent_id):
    donors = _collect_donor_meshes()
    if not donors:
        return None
    rnd = random.Random(f"{_SKIN_RNG_SEED}:{agent_id}")
    return donors[rnd.randrange(len(donors))]

def assign_random_skin_to_walker(walker_obj, agent_id):
    donor = _pick_donor_for_agent(str(agent_id))
    if not donor:
        return
    if walker_obj.data and walker_obj.data.users > 1:
        walker_obj.data = walker_obj.data.copy()
        try:
            walker_obj.data.name = f"{walker_obj.name}_Mesh"
        except Exception:
            pass
    walker_obj.data.materials.clear()
    for mat in donor.data.materials:
        walker_obj.data.materials.append(mat)
    _AGENT_SKIN_MAP[str(agent_id)] = donor.name

# -----------------------------------------------------------------------------

def _init_from_main():
    """Import constants/helpers from the user's main script (__main__)."""
    try:
        main = importlib.import_module('__main__')
    except Exception:
        return
    names = [
        'AGENT_XY_SCALE', 'AGENT_INVERT_Y', 'AGENT_Z_SCALE',
        'OBST_XY_SCALE', 'OBST_INVERT_Y', 'OBST_Z_SCALE', 'OBST_Z_OFFSET',
        'FIRE_ASSET_BLEND', 'FIRE_COLLECTION', 'FIRE_IMPORT_METHOD',
        'FIRE_GLOBAL_SCALE', 'GRIDWALL_DEFAULT_SIZE', 'GRIDWALLS_COLLECTION',
        'FIRES_COLLECTION', 'CARRIERS_COLLECTION', 'CARRIER_PREFIX',
        'FIRE_INSTANCE_NAME_PREFIX', 'FPS', 'Z_FACING_FIX_DEG',
        'get_or_make_coll', 'add_collection_instance',
        'spawn_gridwall_from_template', 'ensure_collection_loaded',
        'key_appear_at_time', 'key_disappear_at_time',
        'create_cachefile', 'add_driver_on_cachefile', 'make_template_walker',
        'attach_to_carrier', 'ensure_poly_mesh_path',
        'ABC_DIR', 'ABC_PATTERN', 'UNIQUE_BEFORE_REPEAT', 'RANDOM_SEED',
        'STRIDE_M', 'CYCLE_SEC', 'LOOP_FRAMES',
        'MAX_AGENT_STEP_THRESHOLD',
        'DESTINATIONS_COLLECTION', 'DEST_INSTANCE_PREFIX', 'DEST_GLOBAL_SCALE', 'DEST_RANDOM_Z_ROT',
        'spawn_destination_instance',
        'DEST_COLLECTION', 'DEST_ASSET_BLEND', 'ensure_destination_loaded',
        # Vehicle/Car support
        'VEHICLE_XY_SCALE', 'VEHICLE_INVERT_Y', 'VEHICLE_Z_SCALE', 'VEHICLE_Z_OFFSET',
        'CAR_ASSET_BLENDS', 'CAR_COLLECTION', 'CAR_IMPORT_METHOD',
        'CAR_GLOBAL_SCALE', 'CARS_COLLECTION', 'CAR_INSTANCE_PREFIX', 'CAR_Z_FACING_FIX_DEG',
        'load_car_collection', 'ensure_all_car_collections_loaded', 
        'pick_random_car_collection', 'spawn_car_instance',
        '_car_collections_cache',
        # Building support
        'BUILDING_ASSET_BLENDS', 'BUILDING_COLLECTION', 'BUILDING_IMPORT_METHOD',
        'BUILDING_GLOBAL_SCALE', 'BUILDINGS_COLLECTION', 'BUILDING_INSTANCE_PREFIX',
        'load_building_collection', 'ensure_all_building_collections_loaded',
        'pick_random_building_collection', 'spawn_building_instance',
        '_building_collections_cache',
        # Decor support
        'DECOR_ASSET_BLENDS', 'DECOR_COLLECTION', 'DECOR_IMPORT_METHOD',
        'DECOR_GLOBAL_SCALE', 'DECORS_COLLECTION', 'DECOR_INSTANCE_PREFIX',
        'load_decor_collection', 'ensure_all_decor_collections_loaded',
        'pick_random_decor_collection', 'spawn_decor_instance',
        '_decor_collections_cache',
        # Streetlight support
        'STREETLIGHT_ASSET_BLENDS', 'STREETLIGHT_COLLECTION', 'STREETLIGHT_IMPORT_METHOD',
        'STREETLIGHT_GLOBAL_SCALE', 'STREETLIGHTS_COLLECTION', 'STREETLIGHT_INSTANCE_PREFIX',
        'load_streetlight_collection', 'ensure_all_streetlight_collections_loaded',
        'pick_random_streetlight_collection', 'spawn_streetlight_instance',
        '_streetlight_collections_cache',
    ]
    for name in names:
        if hasattr(main, name):
            globals()[name] = getattr(main, name)

# -----------------------------------------------------------------------------
# Queues and maps

_realtime_queue = collections.deque()
_agents_map = {}
_vehicles_map = {}  # NEW: vehicle_id -> car instance
_obstacles_map = {}

_did_initial_state = False
_suppress_one_update_for_existing = False

_delta_y = 0.0

_record_frame = 0
_is_recording = False

MAX_AGENT_STEP_THRESHOLD = 5.0

# Default vehicle scale values
VEHICLE_XY_SCALE = 0.1
VEHICLE_INVERT_Y = False
VEHICLE_Z_SCALE = 1.0
VEHICLE_Z_OFFSET = 0.0
CAR_GLOBAL_SCALE = 0.1
CAR_Z_FACING_FIX_DEG = 0.0
CAR_INSTANCE_PREFIX = "Car_"
CARS_COLLECTION = "Cars_From_CSV"

def start_recording():
    global _record_frame, _is_recording
    _record_frame = 0
    _is_recording = True
    print("[realtime] Recording started")

def stop_recording():
    global _is_recording
    if _is_recording:
        _is_recording = False
        print("[realtime] Recording stopped")

def _apply_delta_shift(diff):
    global _delta_y
    if not diff:
        return
    _delta_y += diff
    for obj in _agents_map.values():
        try:
            loc = obj.location
            obj.location = (loc.x, loc.y + diff, loc.z)
        except Exception:
            pass
    for obj in _vehicles_map.values():
        try:
            loc = obj.location
            obj.location = (loc.x, loc.y + diff, loc.z)
        except Exception:
            pass
    for inst in _obstacles_map.values():
        try:
            loc = inst.location
            inst.location = (loc.x, loc.y + diff, loc.z)
        except Exception:
            pass
    for prev_dict in _agent_prev.values():
        try:
            pos = prev_dict.get('pos')
            if pos:
                prev_dict['pos'] = (pos[0], pos[1] + diff, pos[2])
        except Exception:
            pass
    for prev_dict in _vehicle_prev.values():
        try:
            pos = prev_dict.get('pos')
            if pos:
                prev_dict['pos'] = (pos[0], pos[1] + diff, pos[2])
        except Exception:
            pass

_template_obj = None
_template_msc = None
_abc_files = None
_abc_index = 0
_walkers_map = {}
_agent_prev = {}
_vehicle_prev = {}  # NEW

def _assign_walker(aid):
    _ensure_template_and_abc_files()
    global _walkers_map, _abc_index
    if aid in _walkers_map:
        return
    obj = _agents_map.get(aid)
    if not obj:
        return
    walker_name = f"walker_{aid}"
    if walker_name in bpy.data.objects:
        _walkers_map[aid] = bpy.data.objects[walker_name]
        return
    if _template_obj is None:
        return

    path = None
    if _abc_files:
        if globals().get('UNIQUE_BEFORE_REPEAT', False):
            idx = _abc_index % len(_abc_files)
            path = _abc_files[idx]
            _abc_index += 1
        else:
            path = random.choice(_abc_files)

    try:
        w = _template_obj.copy()
        w.data = _template_obj.data.copy()
        coll_name = globals().get('WALKERS_COLLECTION', 'CSV_Walkers')
        coll = get_or_make_coll(coll_name)
        coll.objects.link(w)
        attach_to_carrier(w, obj)
        w.name = walker_name

        msc = None
        for m in w.modifiers:
            if m.type == 'MESH_SEQUENCE_CACHE':
                msc = m
                break
        if msc is None:
            msc = w.modifiers.new(name="Alembic", type='MESH_SEQUENCE_CACHE')

        if path:
            cf_name = f"cf_{walker_name}"
            cf = create_cachefile(path, cf_name)
            msc.cache_file = cf
            try:
                add_driver_on_cachefile(cf, obj)
                assign_random_skin_to_walker(w, str(aid))
            except Exception as e:
                print("[realtime] Failed to add driver for walker:", e)

        try:
            if 'ensure_poly_mesh_path' in globals():
                ensure_poly_mesh_path(msc)
        except Exception:
            pass

        _walkers_map[aid] = w
    except Exception as e:
        print("[realtime] Error assigning walker:", e)

def _remove_agent(aid):
    walker = _walkers_map.pop(aid, None)
    if walker:
        try:
            if _is_recording:
                frame = _record_frame
                walker.hide_viewport = True
                walker.keyframe_insert("hide_viewport", frame=frame)
                walker.hide_render = True
                walker.keyframe_insert("hide_render", frame=frame)
            for coll in list(walker.users_collection):
                coll.objects.unlink(walker)
            bpy.data.objects.remove(walker, do_unlink=True)
        except Exception as e:
            print("[realtime] Error removing walker:", e)

    obj = _agents_map.pop(aid, None)
    if obj:
        try:
            if _is_recording:
                frame = _record_frame
                obj.hide_viewport = True
                obj.keyframe_insert("hide_viewport", frame=frame)
                obj.hide_render = True
                obj.keyframe_insert("hide_render", frame=frame)
            for coll in list(obj.users_collection):
                coll.objects.unlink(obj)
            bpy.data.objects.remove(obj, do_unlink=True)
        except Exception as e:
            print("[realtime] Error removing agent carrier:", e)

    _agent_prev.pop(aid, None)

def _remove_vehicle(vid):
    """Remove a vehicle by ID (NEW)."""
    obj = _vehicles_map.pop(vid, None)
    if obj:
        try:
            if _is_recording:
                frame = _record_frame
                obj.hide_viewport = True
                obj.keyframe_insert("hide_viewport", frame=frame)
                obj.hide_render = True
                obj.keyframe_insert("hide_render", frame=frame)
            for coll in list(obj.users_collection):
                coll.objects.unlink(obj)
            bpy.data.objects.remove(obj, do_unlink=True)
        except Exception as e:
            print("[realtime] Error removing vehicle:", e)
    _vehicle_prev.pop(vid, None)

def _remove_obstacle(oid, typ):
    t = str(typ).lower() if isinstance(typ, str) else typ
    if t in ('destination', 'dest', 'exit'):
        tkey = 'destination'
    else:
        tkey = t
    key = (oid, tkey)
    inst = _obstacles_map.pop(key, None)
    if inst:
        try:
            if _is_recording:
                frame = _record_frame
                inst.hide_viewport = True
                inst.keyframe_insert("hide_viewport", frame=frame)
                inst.hide_render = True
                inst.keyframe_insert("hide_render", frame=frame)
            for coll in list(inst.users_collection):
                coll.objects.unlink(inst)
            bpy.data.objects.remove(inst, do_unlink=True)
        except Exception as e:
            print("[realtime] Error removing obstacle:", e)

def _ensure_template_and_abc_files():
    global _template_obj, _template_msc, _abc_files, _abc_index
    _init_from_main()
    if _template_obj is None:
        try:
            _template_obj, _template_msc = make_template_walker()
        except Exception as e:
            print("[realtime] Failed to create template walker:", e)
    if _abc_files is None:
        _abc_files = []
        try:
            seed = globals().get('RANDOM_SEED', None)
            _rng = random.Random(seed) if seed is not None else random.Random()
            abc_dir = globals().get('ABC_DIR', None)
            abc_pattern = globals().get('ABC_PATTERN', None)
            if abc_dir and abc_pattern:
                pattern_path = os.path.join(abc_dir, abc_pattern)
                _abc_files = sorted(glob.glob(pattern_path))
                if globals().get('UNIQUE_BEFORE_REPEAT', False):
                    _rng.shuffle(_abc_files)
            _abc_index = 0
        except Exception as e:
            print("[realtime] Failed to discover Alembic files:", e)

# -----------------------------------------------------------------------------
# Car/Vehicle helpers (NEW)

_car_collections_loaded = False

def _ensure_car_collections():
    global _car_collections_loaded
    if _car_collections_loaded:
        return
    _init_from_main()
    if 'ensure_all_car_collections_loaded' in globals():
        try:
            ensure_all_car_collections_loaded()
            _car_collections_loaded = True
        except Exception as e:
            print(f"[realtime] Failed to load car collections: {e}")

def _spawn_vehicle(vid, x, y, z, yaw_rad, time_s=0):
    """Spawn a vehicle instance at the given position (NEW)."""
    _ensure_car_collections()
    
    car_name = f"{CAR_INSTANCE_PREFIX}{vid}"
    
    if 'spawn_car_instance' in globals():
        try:
            coll = get_or_make_coll(CARS_COLLECTION)
            inst = spawn_car_instance(car_name, x, y, z, yaw_rad, vid, parent_coll=coll)
            if 'key_appear_at_time' in globals() and time_s > 0:
                key_appear_at_time(inst, time_s, globals().get('FPS', 24))
            return inst
        except Exception as e:
            print(f"[realtime] Failed to spawn vehicle: {e}")
    
    # Fallback: create simple empty
    try:
        obj = bpy.data.objects.new(car_name, None)
        obj.empty_display_type = 'CUBE'
        obj.empty_display_size = CAR_GLOBAL_SCALE * 10
        coll = get_or_make_coll(CARS_COLLECTION)
        coll.objects.link(obj)
        obj.location = (x, y, z)
        obj.rotation_mode = 'XYZ'
        obj.rotation_euler = (0.0, 0.0, yaw_rad - math.radians(CAR_Z_FACING_FIX_DEG))
        return obj
    except Exception as e:
        print(f"[realtime] Failed to spawn vehicle fallback: {e}")
        return None

# -----------------------------------------------------------------------------
# WebSocket server

def _ws_handler_sync(websocket):
    for message in websocket:
        try:
            data = json.loads(message)
            _realtime_queue.append(data)
        except Exception as e:
            print("[realtime] Failed to parse message:", e)

def _run_ws_server():
    with serve(_ws_handler_sync, 'localhost', 8765) as server:
        server.serve_forever()

def start_realtime_server():
    _init_from_main()
    t = threading.Thread(target=_run_ws_server, daemon=True)
    t.start()
    bpy.app.timers.register(process_realtime_messages)

# -----------------------------------------------------------------------------
# Timer and message processing

def process_realtime_messages():
    while _realtime_queue:
        msg = _realtime_queue.popleft()
        try:
            _handle_message(msg)
        except Exception as e:
            print("[realtime] Error handling message:", e)
    return 0.1

def _handle_message(msg):
    mtyp = msg.get('type')
    if mtyp == 'initialState':
        _handle_initial(msg)
    elif mtyp == 'agentUpdate':
        _handle_agent_update(msg)
    elif mtyp == 'vehicleUpdate':  # NEW
        _handle_vehicle_update(msg)
    elif mtyp == 'newObstacle':
        _handle_new_obstacle(msg)
    elif mtyp == 'removeAgent':
        aids = msg.get('agents', [])
        if isinstance(aids, (list, tuple)):
            for aid in aids:
                _remove_agent(str(aid))
    elif mtyp == 'removeVehicle':  # NEW
        vids = msg.get('vehicles', [])
        if isinstance(vids, (list, tuple)):
            for vid in vids:
                _remove_vehicle(str(vid))
    elif mtyp == 'removeObstacle':
        obs_list = msg.get('obstacles', [])
        if isinstance(obs_list, (list, tuple)):
            for ob in obs_list:
                typ_o = ob.get('type') if isinstance(ob, dict) else None
                oid = ob.get('id') if isinstance(ob, dict) else ob
                if typ_o and oid:
                    _remove_obstacle(str(oid), str(typ_o))
    elif mtyp == 'endOfStream':
        stop_recording()

# -----------------------------------------------------------------------------
# Message handlers

def _handle_initial(msg):
    global _delta_y, _did_initial_state, _suppress_one_update_for_existing

    agents = msg.get('agents', [])
    vehicles = msg.get('vehicles', [])  # NEW
    obs = msg.get('obstacles', {})

    agent_xy_scale = globals().get('AGENT_XY_SCALE', 0.1)
    agent_invert_y = globals().get('AGENT_INVERT_Y', False)
    
    if not _did_initial_state:
        min_y = None
        for item in agents:
            try:
                y_raw = float(item.get('y', 0)) * agent_xy_scale
                y_val = -y_raw if agent_invert_y else y_raw
                if min_y is None or y_val < min_y:
                    min_y = y_val
            except Exception:
                pass
        for item in vehicles:
            try:
                y_raw = float(item.get('y', 0)) * VEHICLE_XY_SCALE
                y_val = -y_raw if VEHICLE_INVERT_Y else y_raw
                if min_y is None or y_val < min_y:
                    min_y = y_val
            except Exception:
                pass

        _delta_y = -min_y if (min_y is not None and min_y < 0) else 0.0

        # Create agent carriers
        for item in agents:
            aid = str(item.get('id'))
            x = float(item.get('x', 0)) * agent_xy_scale
            y_raw = float(item.get('y', 0)) * agent_xy_scale
            y = (-y_raw if agent_invert_y else y_raw) + _delta_y
            z = float(item.get('z', 0)) * globals().get('AGENT_Z_SCALE', 1.0)
            yaw_deg = float(item.get('yaw_deg', 0))
            yaw_rad = math.radians(yaw_deg)
            obj = _agents_map.get(aid)
            if not obj:
                obj = bpy.data.objects.new(f"{globals().get('CARRIER_PREFIX', 'agent_')}{aid}", None)
                obj.empty_display_type = 'PLAIN_AXES'
                get_or_make_coll(globals().get('CARRIERS_COLLECTION', 'CSV_Carriers')).objects.link(obj)
                _agents_map[aid] = obj
            obj.location = (x, y, z)
            obj.rotation_mode = 'XYZ'
            obj.rotation_euler = (0.0, 0.0, yaw_rad - math.radians(globals().get('Z_FACING_FIX_DEG', -90)))
            _assign_walker(aid)

        # Create vehicles (NEW)
        for item in vehicles:
            vid = str(item.get('id'))
            if vid in _vehicles_map:
                continue
            x = float(item.get('x', 0)) * VEHICLE_XY_SCALE
            y_raw = float(item.get('y', 0)) * VEHICLE_XY_SCALE
            y = (-y_raw if VEHICLE_INVERT_Y else y_raw) + _delta_y
            z = float(item.get('z', 0)) * VEHICLE_Z_SCALE + VEHICLE_Z_OFFSET
            yaw_deg = float(item.get('yaw_deg', 0))
            yaw_rad = math.radians(yaw_deg)
            
            inst = _spawn_vehicle(vid, x, y, z, yaw_rad, 0)
            if inst:
                _vehicles_map[vid] = inst
                _vehicle_prev[vid] = {'pos': (x, y, z)}

        _did_initial_state = True
        _suppress_one_update_for_existing = True
        print(f"[realtime] Initial state: {len(agents)} agents, {len(vehicles)} vehicles")
        return

    # Subsequent initialState: incremental mode
    new_agents = 0
    for item in agents:
        aid = str(item.get('id'))
        if aid in _agents_map:
            continue
        x = float(item.get('x', 0)) * agent_xy_scale
        y_raw = float(item.get('y', 0)) * agent_xy_scale
        y = (-y_raw if agent_invert_y else y_raw) + _delta_y
        z = float(item.get('z', 0)) * globals().get('AGENT_Z_SCALE', 1.0)
        yaw_deg = float(item.get('yaw_deg', 0))
        yaw_rad = math.radians(yaw_deg)
        obj = bpy.data.objects.new(f"{globals().get('CARRIER_PREFIX', 'agent_')}{aid}", None)
        obj.empty_display_type = 'PLAIN_AXES'
        get_or_make_coll(globals().get('CARRIERS_COLLECTION', 'CSV_Carriers')).objects.link(obj)
        _agents_map[aid] = obj
        obj.location = (x, y, z)
        obj.rotation_mode = 'XYZ'
        obj.rotation_euler = (0.0, 0.0, yaw_rad - math.radians(globals().get('Z_FACING_FIX_DEG', -90)))
        _assign_walker(aid)
        new_agents += 1

    new_vehicles = 0
    for item in vehicles:
        vid = str(item.get('id'))
        if vid in _vehicles_map:
            continue
        x = float(item.get('x', 0)) * VEHICLE_XY_SCALE
        y_raw = float(item.get('y', 0)) * VEHICLE_XY_SCALE
        y = (-y_raw if VEHICLE_INVERT_Y else y_raw) + _delta_y
        z = float(item.get('z', 0)) * VEHICLE_Z_SCALE + VEHICLE_Z_OFFSET
        yaw_deg = float(item.get('yaw_deg', 0))
        yaw_rad = math.radians(yaw_deg)
        
        inst = _spawn_vehicle(vid, x, y, z, yaw_rad, 0)
        if inst:
            _vehicles_map[vid] = inst
            _vehicle_prev[vid] = {'pos': (x, y, z)}
            new_vehicles += 1

    if new_agents or new_vehicles:
        _suppress_one_update_for_existing = True

def _handle_agent_update(msg):
    global _suppress_one_update_for_existing
    
    agents = msg.get('agents', [])
    if not agents:
        return
    
    agent_xy_scale = globals().get('AGENT_XY_SCALE', 0.1)
    agent_invert_y = globals().get('AGENT_INVERT_Y', False)
    
    new_ids = [str(item.get('id')) for item in agents if str(item.get('id')) not in _agents_map]
    if new_ids:
        _suppress_one_update_for_existing = True
    
    for item in agents:
        aid = str(item.get('id'))
        first_time = aid not in _agents_map
        
        if not first_time and _suppress_one_update_for_existing:
            continue
        
        x = float(item.get('x', 0)) * agent_xy_scale
        y_raw = float(item.get('y', 0)) * agent_xy_scale
        y_val = -y_raw if agent_invert_y else y_raw
        y = y_val + _delta_y
        if y < 0:
            diff = -y
            _apply_delta_shift(diff)
            y = y_val + _delta_y
        z = float(item.get('z', 0)) * globals().get('AGENT_Z_SCALE', 1.0)
        yaw_deg = float(item.get('yaw_deg', 0))
        yaw_rad = math.radians(yaw_deg)

        obj = _agents_map.get(aid)
        if not obj:
            obj = bpy.data.objects.new(f"{globals().get('CARRIER_PREFIX', 'agent_')}{aid}", None)
            obj.empty_display_type = 'PLAIN_AXES'
            get_or_make_coll(globals().get('CARRIERS_COLLECTION', 'CSV_Carriers')).objects.link(obj)
            _agents_map[aid] = obj

        prev = _agent_prev.get(aid)
        step = 0.0
        if prev:
            prev_pos = prev['pos']
            step = math.dist((x, y, z), prev_pos)
        else:
            prev = {'pos': (x, y, z), 'dist': 0.0}

        max_step = globals().get('MAX_AGENT_STEP_THRESHOLD', MAX_AGENT_STEP_THRESHOLD)
        if max_step and step > max_step:
            continue

        if prev:
            prev['dist'] += step
        prev['pos'] = (x, y, z)
        _agent_prev[aid] = prev

        obj.location = (x, y, z)
        obj.rotation_mode = 'XYZ'
        obj.rotation_euler = (0.0, 0.0, yaw_rad - math.radians(globals().get('Z_FACING_FIX_DEG', -90)))

        try:
            obj["dist_m"] = prev['dist']
            dt = 1.0 / float(globals().get('FPS', 24))
            obj["speed_mps"] = step / dt
        except Exception:
            pass

        _assign_walker(aid)

        global _record_frame
        if _is_recording:
            try:
                frame = _record_frame
                obj.keyframe_insert(data_path="location", frame=frame)
                obj.keyframe_insert(data_path="rotation_euler", frame=frame)
                obj.keyframe_insert(data_path='["dist_m"]', frame=frame)
                obj.keyframe_insert(data_path='["speed_mps"]', frame=frame)
                _record_frame += 1
                sc = bpy.context.scene
                if sc.frame_end < _record_frame:
                    sc.frame_end = _record_frame
            except Exception as e:
                print("[realtime] Error inserting keyframe:", e)
    
    _suppress_one_update_for_existing = False

def _handle_vehicle_update(msg):
    """Handle vehicle position updates (NEW)."""
    vehicles = msg.get('vehicles', [])
    if not vehicles:
        return
    
    for item in vehicles:
        vid = str(item.get('id'))
        first_time = vid not in _vehicles_map
        
        x = float(item.get('x', 0)) * VEHICLE_XY_SCALE
        y_raw = float(item.get('y', 0)) * VEHICLE_XY_SCALE
        y_val = -y_raw if VEHICLE_INVERT_Y else y_raw
        y = y_val + _delta_y
        if y < 0:
            diff = -y
            _apply_delta_shift(diff)
            y = y_val + _delta_y
        z = float(item.get('z', 0)) * VEHICLE_Z_SCALE + VEHICLE_Z_OFFSET
        yaw_deg = float(item.get('yaw_deg', 0))
        yaw_rad = math.radians(yaw_deg)

        obj = _vehicles_map.get(vid)
        if not obj:
            obj = _spawn_vehicle(vid, x, y, z, yaw_rad, 0)
            if obj:
                _vehicles_map[vid] = obj
                _vehicle_prev[vid] = {'pos': (x, y, z)}
            continue

        prev = _vehicle_prev.get(vid)
        if not prev:
            prev = {'pos': (x, y, z)}
            _vehicle_prev[vid] = prev
        
        prev['pos'] = (x, y, z)
        
        obj.location = (x, y, z)
        obj.rotation_mode = 'XYZ'
        obj.rotation_euler = (0.0, 0.0, yaw_rad - math.radians(CAR_Z_FACING_FIX_DEG))

        global _record_frame
        if _is_recording:
            try:
                frame = _record_frame
                obj.keyframe_insert(data_path="location", frame=frame)
                obj.keyframe_insert(data_path="rotation_euler", frame=frame)
            except Exception as e:
                print("[realtime] Error inserting vehicle keyframe:", e)

def _handle_new_obstacle(msg):
    time_s = msg.get('time_s', 0)
    obs_list = msg.get('obstacles', [])
    
    obst_xy_scale = globals().get('OBST_XY_SCALE', 0.1)
    obst_invert_y = globals().get('OBST_INVERT_Y', False)
    obst_z_scale = globals().get('OBST_Z_SCALE', 1.0)
    obst_z_offset = globals().get('OBST_Z_OFFSET', 0.0)
    
    for ob in obs_list:
        typ = ob.get('type')
        oid = ob.get('id')
        typ_lower = str(typ).lower() if isinstance(typ, str) else typ
        
        if typ_lower == 'fire':
            fx = float(ob.get('x', 0)) * obst_xy_scale
            fy_raw = float(ob.get('y', 0)) * obst_xy_scale
            fy_val = -fy_raw if obst_invert_y else fy_raw
            fy = fy_val + _delta_y
            if fy < 0:
                _apply_delta_shift(-fy)
                fy = fy_val + _delta_y
            fz = float(ob.get('z', 0)) * obst_z_scale + obst_z_offset
            scale = float(ob.get('radius', 1)) * globals().get('FIRE_GLOBAL_SCALE', 0.1)
            inst = add_collection_instance(
                ensure_collection_loaded(
                    globals().get('FIRE_ASSET_BLEND', ''), 
                    globals().get('FIRE_COLLECTION', 'Fire'), 
                    globals().get('FIRE_IMPORT_METHOD', 'APPEND')
                ),
                (fx, fy, fz), (0, 0, 0), scale,
                name=f"{globals().get('FIRE_INSTANCE_NAME_PREFIX', 'FireCSV_')}{oid}",
                parent_coll=get_or_make_coll(globals().get('FIRES_COLLECTION', 'Fires_From_CSV'))
            )
            key_appear_at_time(inst, time_s, globals().get('FPS', 24))
            _obstacles_map[(str(oid), 'fire')] = inst
            
        elif typ_lower == 'gridwall':
            gx = float(ob.get('x', 0)) * obst_xy_scale
            gy_raw = float(ob.get('y', 0)) * obst_xy_scale
            gy_val = -gy_raw if obst_invert_y else gy_raw
            gy = gy_val + _delta_y
            if gy < 0:
                _apply_delta_shift(-gy)
                gy = gy_val + _delta_y
            gz = float(ob.get('z', 0)) * obst_z_scale + obst_z_offset
            dims = globals().get('GRIDWALL_DEFAULT_SIZE', (1.0, 1.0, 4.0))
            cube = spawn_gridwall_from_template(
                f"GridWall_{oid}", gx, gy, gz, dims,
                parent_coll=get_or_make_coll(globals().get('GRIDWALLS_COLLECTION', 'GridWalls_From_CSV'))
            )
            key_appear_at_time(cube, time_s, globals().get('FPS', 24))
            _obstacles_map[(str(oid), 'gridwall')] = cube

        elif typ_lower in ('destination', 'dest', 'exit'):
            try:
                dx = float(ob.get('x', 0)) * obst_xy_scale
                dy_raw = float(ob.get('y', 0)) * obst_xy_scale
                dy_val = -dy_raw if obst_invert_y else dy_raw
                dy = dy_val + _delta_y
                if dy < 0:
                    _apply_delta_shift(-dy)
                    dy = dy_val + _delta_y
                dz = float(ob.get('z', 0)) * obst_z_scale + obst_z_offset
            except Exception:
                continue
            
            prefix = globals().get('DEST_INSTANCE_PREFIX', 'Destination_')
            name = f"{prefix}{oid}"
            try:
                parent = get_or_make_coll(globals().get('DESTINATIONS_COLLECTION', 'Destinations_From_CSV'))
            except Exception:
                parent = None
            try:
                inst = None
                if 'spawn_destination_instance' in globals():
                    inst = spawn_destination_instance(name, dx, dy, dz, parent_coll=parent, appear_time_s=time_s)
                if inst:
                    _obstacles_map[(str(oid), 'destination')] = inst
            except Exception as e:
                print("[realtime] Failed to create destination:", e)

        elif typ_lower == 'building':
            try:
                bx = float(ob.get('x', 0)) * obst_xy_scale
                by_raw = float(ob.get('y', 0)) * obst_xy_scale
                by_val = -by_raw if obst_invert_y else by_raw
                by = by_val + _delta_y
                if by < 0:
                    _apply_delta_shift(-by)
                    by = by_val + _delta_y
                bz = float(ob.get('z', 0)) * obst_z_scale + obst_z_offset
                orientation = float(ob.get('orientation', 0))
                yaw_rad = math.radians(orientation)
            except Exception:
                continue
            
            prefix = globals().get('BUILDING_INSTANCE_PREFIX', 'Building_')
            name = f"{prefix}{oid}"
            try:
                parent = get_or_make_coll(globals().get('BUILDINGS_COLLECTION', 'Buildings_From_CSV'))
                spawn_func = globals().get('spawn_building_instance')
                if spawn_func:
                    inst = spawn_func(name, bx, by, bz, yaw_rad, str(oid), parent_coll=parent)
                    if inst:
                        key_appear_at_time(inst, time_s, globals().get('FPS', 24))
                        _obstacles_map[(str(oid), 'building')] = inst
            except Exception as e:
                print(f"[realtime] Failed to create building: {e}")

        elif typ_lower == 'decor':
            try:
                dcx = float(ob.get('x', 0)) * obst_xy_scale
                dcy_raw = float(ob.get('y', 0)) * obst_xy_scale
                dcy_val = -dcy_raw if obst_invert_y else dcy_raw
                dcy = dcy_val + _delta_y
                if dcy < 0:
                    _apply_delta_shift(-dcy)
                    dcy = dcy_val + _delta_y
                dcz = float(ob.get('z', 0)) * obst_z_scale + obst_z_offset
                orientation = float(ob.get('orientation', 0))
                yaw_rad = math.radians(orientation)
            except Exception:
                continue
            
            prefix = globals().get('DECOR_INSTANCE_PREFIX', 'Decor_')
            name = f"{prefix}{oid}"
            try:
                parent = get_or_make_coll(globals().get('DECORS_COLLECTION', 'Decors_From_CSV'))
                spawn_func = globals().get('spawn_decor_instance')
                if spawn_func:
                    inst = spawn_func(name, dcx, dcy, dcz, yaw_rad, str(oid), parent_coll=parent)
                    if inst:
                        key_appear_at_time(inst, time_s, globals().get('FPS', 24))
                        _obstacles_map[(str(oid), 'decor')] = inst
            except Exception as e:
                print(f"[realtime] Failed to create decor: {e}")

        elif typ_lower == 'streetlight':
            try:
                slx = float(ob.get('x', 0)) * obst_xy_scale
                sly_raw = float(ob.get('y', 0)) * obst_xy_scale
                sly_val = -sly_raw if obst_invert_y else sly_raw
                sly = sly_val + _delta_y
                if sly < 0:
                    _apply_delta_shift(-sly)
                    sly = sly_val + _delta_y
                slz = float(ob.get('z', 0)) * obst_z_scale + obst_z_offset
                orientation = float(ob.get('orientation', 0))
                yaw_rad = math.radians(orientation)
            except Exception:
                continue
            
            prefix = globals().get('STREETLIGHT_INSTANCE_PREFIX', 'Streetlight_')
            name = f"{prefix}{oid}"
            try:
                parent = get_or_make_coll(globals().get('STREETLIGHTS_COLLECTION', 'Streetlights_From_CSV'))
                spawn_func = globals().get('spawn_streetlight_instance')
                if spawn_func:
                    inst = spawn_func(name, slx, sly, slz, yaw_rad, str(oid), parent_coll=parent)
                    if inst:
                        key_appear_at_time(inst, time_s, globals().get('FPS', 24))
                        _obstacles_map[(str(oid), 'streetlight')] = inst
            except Exception as e:
                print(f"[realtime] Failed to create streetlight: {e}")

# -----------------------------------------------------------------------------
# Call start_realtime_server() from your Blender script after scene setup.
