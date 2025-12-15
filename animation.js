        // Declare global references for core simulation variables.  Using
        // `var` ensures these identifiers exist and will not throw
        // ReferenceError before they are initialized in the inline
        // HTML script.
        var agents;
        var walls;
        var fires;
        var destinations;
        var gridManager;
        var showGrid;
        var gridSize;
        var showCongestion;
        var showFlowfield;

// Expose roads and crosswalks to the renderer.  These are
// populated by the canvas event handlers in canvas.js.  They may be
// undefined when no roads have been drawn.
var roads;
var crosswalks;

// Expose vehicles to the renderer and animation loop.  Vehicles are
// autonomous objects that travel along roads.  They are defined in
// canvas.js and spawned whenever a road is drawn.
var vehicles;
// Bind the vehicles array defined in canvas.js to this module's
// vehicles variable.  If the global vehicles array exists on
// window, assign it here so that the animation loop and renderer
// can access and update the same collection.  Without this, the
// local `vehicles` variable would remain undefined.
if (typeof window !== 'undefined' && window.vehicles) {
    vehicles = window.vehicles;
}

// Bind roads and crosswalks from the global window so that the
// animation loop can access them.  When canvas.js updates these
// arrays, the references remain shared here.  Without this
// assignment, roads and crosswalks would remain undefined in this
// module, preventing traffic light and crosswalk rendering logic.
if (typeof window !== 'undefined') {
    if (window.roads) roads = window.roads;
    if (window.crosswalks) crosswalks = window.crosswalks;
}

// ===== Lane adjacency detection =====
// Determine whether a given lane on a road has a parallel neighbouring lane
// within two grid cells (approximate adjacency).  Lanes are considered
// adjacent if they travel in the same direction and their centre lines are
// laterally separated by less than twice the grid cell size.  This function
// returns true for a lane when at least one such neighbouring lane exists.
function isLaneAdjacent(roadIndex, laneIndex) {
    if (!roads || !Array.isArray(roads)) return false;
    const thisRoad = roads[roadIndex];
    if (!thisRoad || !thisRoad.nodes) return false;
    // Helper to compute normalised direction of a line segment
    const laneDirection = (s, e) => {
        const dx = e.x - s.x;
        const dy = e.y - s.y;
        const len = Math.hypot(dx, dy);
        if (len < 1e-9) return null;
        return { x: dx / len, y: dy / len };
    };
    // Helper to compute perpendicular distance from a point to a segment
    const pointToSegDist = (px, py, x1, y1, x2, y2) => {
        const dx = x2 - x1;
        const dy = y2 - y1;
        const len2 = dx * dx + dy * dy;
        if (len2 < 1e-9) return Math.hypot(px - x1, py - y1);
        let t = ((px - x1) * dx + (py - y1) * dy) / len2;
        if (t < 0) t = 0;
        else if (t > 1) t = 1;
        const projX = x1 + t * dx;
        const projY = y1 + t * dy;
        return Math.hypot(px - projX, py - projY);
    };
    // Determine this lane's start/end points
    let ls, le;
    if (thisRoad.isVehiclePath) {
        // Single lane uses node index 1
        if (!thisRoad.nodes[1]) return false;
        ls = thisRoad.nodes[1].start;
        le = thisRoad.nodes[1].end;
    } else {
        // Two lanes: laneIndex 0 -> node 1, laneIndex 1 -> node 3
        const idx = laneIndex === 0 ? 1 : 3;
        if (!thisRoad.nodes[idx]) return false;
        ls = thisRoad.nodes[idx].start;
        le = thisRoad.nodes[idx].end;
    }
    const dir = laneDirection(ls, le);
    if (!dir) return false;
    // Determine adjacency threshold based on grid cell size
    let thresh = 80;
    if (typeof gridManager !== 'undefined' && gridManager && typeof gridManager.cellSize === 'number') {
        thresh = gridManager.cellSize * 2;
    }
    // Use midpoint of this lane for lateral distance check
    const midX = (ls.x + le.x) * 0.5;
    const midY = (ls.y + le.y) * 0.5;
    // Iterate through all roads and their lanes
    for (let ri = 0; ri < roads.length; ri++) {
        const r = roads[ri];
        if (!r || !r.nodes) continue;
        const laneCount = r.isVehiclePath ? 1 : 2;
        for (let li = 0; li < laneCount; li++) {
            // Skip the lane itself
            if (ri === roadIndex && li === laneIndex) continue;
            let cs, ce;
            if (r.isVehiclePath) {
                if (!r.nodes[1]) continue;
                cs = r.nodes[1].start;
                ce = r.nodes[1].end;
            } else {
                const nodeIdx = li === 0 ? 1 : 3;
                if (!r.nodes[nodeIdx]) continue;
                cs = r.nodes[nodeIdx].start;
                ce = r.nodes[nodeIdx].end;
            }
            const cdir = laneDirection(cs, ce);
            if (!cdir) continue;
            // Check orientation: same direction
            const dot = cdir.x * dir.x + cdir.y * dir.y;
            if (dot < 0.95) continue;
            // Lateral distance from this lane's midpoint to candidate lane
            const dist = pointToSegDist(midX, midY, cs.x, cs.y, ce.x, ce.y);
            if (dist <= thresh) {
                return true;
            }
        }
    }
    return false;
}

// ===== Traffic Light Support =====
// Define the interval (in seconds) for crosswalk traffic lights to
// cycle through their four modes.  Each crosswalk has a state:
// 0 = car mode (vehicles proceed, pedestrians wait),
// 1 = slowdown mode (vehicles decelerate and stop),
// 2 = pedestrian mode (vehicles stop, pedestrians may cross),
// 3 = pedestrian halt mode (vehicles stop; pedestrians already on
//     the crosswalk may finish crossing, but new pedestrians must
//     wait).  Modes cycle in order 0 → 1 → 2 → 3 → 0, each lasting
// Traffic light timing - See updateTrafficLights() for state-specific durations:
// State 0 (cars): 5s, State 1 (slowdown): 2s, State 2 (pedestrians): 5s, State 3 (halt): 3s

/**
 * Update all crosswalk traffic lights based on the global simulation
 * time.  When the elapsed time since a crosswalk's lastChange
 * exceeds the duration for that state, its state increments (mod 4) and
 * lastChange is updated.  Called from the animation loop.
 * 
 * State durations:
 * - State 0 (cars go): 5 seconds
 * - State 1 (slowdown): 2 seconds
 * - State 2 (pedestrians go): 5 seconds
 * - State 3 (halt/clear): 3 seconds
 */
const trafficLightDurations = {
    0: 5,  // Car phase: 5 seconds
    1: 2,  // Slowdown: 2 seconds
    2: 5,  // Pedestrian phase: 5 seconds
    3: 3   // Halt/clear phase: 3 seconds
};

function updateTrafficLights() {
    if (typeof window !== 'undefined' && typeof window.simulationTime === 'number') {
        const now = window.simulationTime;
        
        // Update traffic lights - they control all linked crosswalks
        if (typeof window.vpTrafficLights !== 'undefined' && Array.isArray(window.vpTrafficLights)) {
            for (const tl of window.vpTrafficLights) {
                if (!tl) continue;
                if (typeof tl.state !== 'number') tl.state = 0;
                if (typeof tl.lastChange !== 'number') tl.lastChange = now;
                
                // Get duration for current state
                const currentDuration = trafficLightDurations[tl.state] || 5;
                const elapsed = now - tl.lastChange;
                
                // Calculate and store time remaining in current state
                tl.timeRemaining = Math.max(0, currentDuration - elapsed);
                
                if (elapsed >= currentDuration) {
                    tl.state = (tl.state + 1) % 4;
                    tl.lastChange = now;
                    tl.timeRemaining = trafficLightDurations[tl.state] || 5;
                    
                    // Record state change if recording is active
                    if (typeof window.recordActive !== 'undefined' && window.recordActive && 
                        typeof window.obstacleRecords !== 'undefined' && Array.isArray(window.obstacleRecords)) {
                        window.obstacleRecords.push({
                            time_added: now,
                            type: 'TrafficLightStateChange',
                            id: tl.id || 0,
                            x: tl.x,
                            y: tl.y,
                            z: 0,
                            state: tl.state,
                            lastChange: tl.lastChange
                        });
                    }
                    
                    // Sync state to ALL linked crosswalks (within 20 cells)
                    if (tl.linkedCrosswalks && Array.isArray(tl.linkedCrosswalks)) {
                        for (const link of tl.linkedCrosswalks) {
                            if (link.type === 'vp' && 
                                typeof window.vehiclePathCrosswalks !== 'undefined' && 
                                window.vehiclePathCrosswalks[link.index]) {
                                window.vehiclePathCrosswalks[link.index].state = tl.state;
                                window.vehiclePathCrosswalks[link.index].lastChange = tl.lastChange;
                                window.vehiclePathCrosswalks[link.index].timeRemaining = tl.timeRemaining;
                            } else if (link.type === 'road' && 
                                crosswalks && crosswalks[link.index]) {
                                crosswalks[link.index].state = tl.state;
                                crosswalks[link.index].lastChange = tl.lastChange;
                                crosswalks[link.index].timeRemaining = tl.timeRemaining;
                            }
                        }
                    }
                } else {
                    // Still in current state - update time remaining on linked crosswalks
                    if (tl.linkedCrosswalks && Array.isArray(tl.linkedCrosswalks)) {
                        for (const link of tl.linkedCrosswalks) {
                            if (link.type === 'vp' && 
                                typeof window.vehiclePathCrosswalks !== 'undefined' && 
                                window.vehiclePathCrosswalks[link.index]) {
                                window.vehiclePathCrosswalks[link.index].timeRemaining = tl.timeRemaining;
                            } else if (link.type === 'road' && 
                                crosswalks && crosswalks[link.index]) {
                                crosswalks[link.index].timeRemaining = tl.timeRemaining;
                            }
                        }
                    }
                }
            }
        }
        
        // Crosswalks without a traffic light default to pedestrian mode (state=2)
        // Initialize uncontrolled VP crosswalks
        if (typeof window.vehiclePathCrosswalks !== 'undefined' && Array.isArray(window.vehiclePathCrosswalks)) {
            for (const cw of window.vehiclePathCrosswalks) {
                if (!cw) continue;
                // If no controlling traffic light, ensure state is 2 (pedestrian mode)
                if (typeof cw.controllingTrafficLightId === 'undefined' || cw.controllingTrafficLightId === null) {
                    if (typeof cw.state !== 'number') cw.state = 2;
                }
            }
        }
        
        // Initialize uncontrolled road crosswalks
        if (crosswalks && Array.isArray(crosswalks)) {
            for (const cw of crosswalks) {
                if (!cw) continue;
                if (typeof cw.controllingTrafficLightId === 'undefined' || cw.controllingTrafficLightId === null) {
                    if (typeof cw.state !== 'number') cw.state = 2;
                }
            }
        }
    }
}

/**
 * Get the traffic light state for a given crosswalk.
 * Returns the state of the controlling traffic light, or 2 (pedestrian mode) if no traffic light.
 * States: 0=cars go, 1=slowdown, 2=pedestrians go, 3=halt
 * @param {string} crosswalkType - 'vp' or 'road'
 * @param {number} crosswalkIndex - Index into the appropriate crosswalks array
 * @returns {number} Traffic light state (0-3), or 2 if uncontrolled
 */
function getTrafficLightStateForCrosswalk(crosswalkType, crosswalkIndex) {
    // Find the traffic light controlling this crosswalk
    if (typeof window.vpTrafficLights !== 'undefined' && Array.isArray(window.vpTrafficLights)) {
        for (const tl of window.vpTrafficLights) {
            if (!tl || !tl.linkedCrosswalks) continue;
            for (const link of tl.linkedCrosswalks) {
                if (link.type === crosswalkType && link.index === crosswalkIndex) {
                    return tl.state;
                }
            }
        }
    }
    // No traffic light controls this crosswalk - default to pedestrian mode (always crossable)
    return 2;
}

/**
 * Get the traffic light state for a crosswalk at a given position.
 * Finds the nearest crosswalk and returns its controlling traffic light state.
 * @param {number} worldX - World X coordinate
 * @param {number} worldY - World Y coordinate
 * @returns {object} {state: number, crosswalkType: string, crosswalkIndex: number} or null if no crosswalk nearby
 */
function getTrafficLightStateAtPosition(worldX, worldY) {
    let nearest = null;
    let minDist = Infinity;
    const maxDist = 200; // Only check crosswalks within 200 units
    
    // Check VP crosswalks
    if (typeof window.vehiclePathCrosswalks !== 'undefined' && Array.isArray(window.vehiclePathCrosswalks)) {
        for (let i = 0; i < window.vehiclePathCrosswalks.length; i++) {
            const cw = window.vehiclePathCrosswalks[i];
            if (!cw) continue;
            const dist = Math.hypot(worldX - cw.x, worldY - cw.y);
            if (dist < minDist && dist < maxDist) {
                minDist = dist;
                nearest = { type: 'vp', index: i, crosswalk: cw };
            }
        }
    }
    
    // Check road crosswalks
    if (typeof crosswalks !== 'undefined' && Array.isArray(crosswalks) && typeof roads !== 'undefined') {
        for (let i = 0; i < crosswalks.length; i++) {
            const cw = crosswalks[i];
            if (!cw) continue;
            const road = roads[cw.roadIndex];
            if (!road) continue;
            const cx = road.start.x + (road.end.x - road.start.x) * cw.t;
            const cy = road.start.y + (road.end.y - road.start.y) * cw.t;
            const dist = Math.hypot(worldX - cx, worldY - cy);
            if (dist < minDist && dist < maxDist) {
                minDist = dist;
                nearest = { type: 'road', index: i, crosswalk: cw, worldX: cx, worldY: cy };
            }
        }
    }
    
    if (!nearest) return null;
    
    const state = getTrafficLightStateForCrosswalk(nearest.type, nearest.index);
    return { state, crosswalkType: nearest.type, crosswalkIndex: nearest.index, distance: minDist };
}

// Export helper functions
if (typeof window !== 'undefined') {
    window.getTrafficLightStateForCrosswalk = getTrafficLightStateForCrosswalk;
    window.getTrafficLightStateAtPosition = getTrafficLightStateAtPosition;
}

// Access the vehicle spawn schedules created in canvas.js.  Each
// schedule entry specifies when the next vehicle should be spawned
// for each lane of each road.  Spawning is triggered inside the
// animation loop via updateVehicleSpawns().
var vehicleSpawnSchedules;
if (typeof window !== 'undefined' && window.vehicleSpawnSchedules) {
    vehicleSpawnSchedules = window.vehicleSpawnSchedules;
}

// Bind decorative line segments created in canvas.js.  These segments
// are drawn for visual continuity when crosswalks remove sections of
// the boundary walls.  They are stored on the global window object
// by canvas.js and do not affect repulsion or pathfinding.
var decorativeLines;
if (typeof window !== 'undefined' && window.decorativeLines) {
    decorativeLines = window.decorativeLines;
}

// ----------------------------------------------------------------------
// Agent spawn point support
//
// Spawn points continuously emit new agents at a configurable rate.  The
// spawnPoints array is exposed on the global window by canvas.js and
// initialised in ui.js.  Each entry has {x, y, type, accumulator}.  The
// accumulator stores fractional spawn progress so that fractional rates
// accumulate over time.  This section defines a colour palette for
// spawn markers, binds the spawnPoints array from the global scope and
// provides an update function to spawn agents.

// Colour mapping for spawn markers.  Colours are chosen to match the
// overall agent palette (see agents.js and index.html).  Types not
// explicitly listed fall back to white.
const spawnPointColors = {
    0: '#00BCD4', // Type 0: cyan / visual explorer
    1: '#B968C7', // Type 1: purple / random explorer
    2: '#FF9800', // Type 2: orange / informed navigator
    3: '#FF5722', // Type 3: red‑orange / follower
    4: '#9C27B0', // Type 4: purple / smart follower
    5: '#00FF00', // Type 5: bright green / hive mind
    6: '#4CAF50', // Type 6: green / flowfield agent
    7: '#009688', // Type 7: teal / global agent
    8: '#FF9800'  // Type 8: same base as Type 2 (crosswalk aware)
    ,
    9: '#FFC107'  // Type 9: Realistic Walker (gold)
    ,
    10: '#00BFA6'  // Type 10: Literature Model 1 (teal)
    ,
    11: '#E91E63'  // Type 11: RL Agent (pink)
};

// Bind spawn points from the global window so they can be accessed by
// the animation loop and renderer.  Without this assignment, the local
// spawnPoints variable would remain undefined and new agents would not
// be spawned or drawn.
var spawnPoints;
if (typeof window !== 'undefined' && window.spawnPoints) {
    spawnPoints = window.spawnPoints;
}

/**
 * Update spawns from all spawn points.  Each spawn point accumulates
 * fractional agent counts based on the global spawn rate.  When the
 * accumulator reaches or exceeds 1, a new agent of the specified type
 * is created at the spawn location.  The accumulator is then reduced
 * by 1 to account for the spawn.  This function should be called
 * every frame with the elapsed time since the last frame.
 *
 * @param {number} deltaTime Seconds elapsed since the last frame
 */
function updateAgentSpawns(deltaTime) {
    if (!spawnPoints || !Array.isArray(spawnPoints)) return;
    // Determine the spawn rate (agents per second) from the global
    // spawnRate.  Fall back to 1 if undefined.  The UI module updates
    // window.spawnRate whenever the slider changes.
    const rate = (typeof window !== 'undefined' && typeof window.spawnRate === 'number') ? window.spawnRate : 0;
    for (const sp of spawnPoints) {
        if (!sp) continue;
        if (typeof sp.accumulator !== 'number') sp.accumulator = 0;
        sp.accumulator += rate * deltaTime;
        while (sp.accumulator >= 1.0) {
            // Create a new agent at the spawn location.  Use the agent
            // constructor defined in agents.js.  Ensure that the type is
            // numeric.  When scenarios are saved and reloaded, spawn point
            // types may be stored as strings (e.g. "8").  Parsing to a
            // number prevents issues where strict equality checks (===) on
            // the agent type fail, such as for Type 8 crosswalk‑aware
            // agents.  If sp.type is already a number, Number() has no
            // effect.
            const typeNum = typeof sp.type === 'number' ? sp.type : Number(sp.type);
            const newAgent = new Agent(sp.x, sp.y, typeNum);
            // Assign mapIndex based on global activeMiniMapIndex if available
            if (typeof window !== 'undefined' && typeof window.activeMiniMapIndex === 'number') {
                newAgent.mapIndex = window.activeMiniMapIndex;
            }
            agents.push(newAgent);
            // Subtract one whole agent count for the spawn.  Introduce a random delay
            // for the next spawn by subtracting an additional fraction based on the
            // current spawn rate.  This adds jitter (0‒0.3 seconds) between spawns
            // to avoid overly robotic spawning.  We compute the additional
            // accumulator reduction as rate * randomDelay where randomDelay is
            // uniformly sampled between 0 and 0.3 seconds.  If the spawn rate is
            // zero (no spawning), the extra subtraction is skipped.
            sp.accumulator -= 1.0;
            if (rate > 0) {
                const randomDelay = Math.random() * 0.3;
                sp.accumulator -= rate * randomDelay;
            }
        }
    }
}

/*
 * Update vehicle spawns for all roads.  At each frame, this function
 * checks the spawn schedule for each lane.  If the current
 * simulationTime has reached or exceeded the nextSpawn time for a
 * lane, a new vehicle is added to that lane's start position.  A
 * random interval between 1–3 seconds is then scheduled for the
 * subsequent spawn.  New vehicles are not spawned if another
 * vehicle is already too close to the start of the lane (to
 * prevent immediate collisions).  Agents are ignored when
 * determining spawn safety because vehicles will respond to them via
 * their obstacle avoidance logic.
 */
function updateVehicleSpawns() {
    if (!vehicleSpawnSchedules || !vehicles) return;
    // Use global simulationTime from the HTML context if available
    const currentTime = (typeof window !== 'undefined' && typeof window.simulationTime === 'number') ? window.simulationTime : 0;
    for (const sched of vehicleSpawnSchedules) {
        // Skip spawning on roads marked to skip spawn.  Connected roads
        // continue vehicles from previous roads instead of spawning new ones.
        if (sched.road && sched.road.skipSpawn) continue;
        for (let li = 0; li < sched.lanes.length; li++) {
            const laneInfo = sched.lanes[li];
            if (currentTime >= laneInfo.nextSpawn) {
                // Determine if there is space to spawn a new vehicle.  We
                // check existing vehicles on this lane and ensure none are
                // within a safe distance from the start.  For larger vehicles,
                // we need more clearance - check within 20% of lane length
                // or 100 units, whichever is larger.
                let canSpawn = true;
                const minSpawnClearance = Math.max(0.20 * (vehicles[0]?.laneLength || 500), 100);
                for (const v of vehicles) {
                    // A vehicle belongs to this lane if its start and end
                    // points match those in the schedule.  Compare
                    // coordinates directly.  Some floating point error
                    // tolerance is applied.
                    if (Math.abs(v.start.x - laneInfo.start.x) < 1e-3 && Math.abs(v.start.y - laneInfo.start.y) < 1e-3 &&
                        Math.abs(v.end.x - laneInfo.end.x) < 1e-3 && Math.abs(v.end.y - laneInfo.end.y) < 1e-3) {
                        // Compute distance along lane for this vehicle
                        const alongDist = v.t * v.laneLength;
                        if (alongDist < minSpawnClearance) {
                            canSpawn = false;
                            break;
                        }
                    }
                }
                // If safe, spawn a new vehicle for this lane
                if (canSpawn) {
                    const newVeh = new Vehicle(laneInfo.start, laneInfo.end, sched.laneHalfWidth);
                    // Record the index of the road this vehicle belongs to.
                    // This allows the vehicle to react to crosswalk traffic
                    // lights associated with its road.  Determine the road
                    // index by looking up the road reference in the global
                    // roads array.  If roads is undefined or the road is
                    // not found, assign -1.
                    if (typeof roads !== 'undefined' && Array.isArray(roads) && sched.road) {
                        const idx = roads.indexOf(sched.road);
                        newVeh.roadIndex = idx;
                    } else {
                        newVeh.roadIndex = -1;
                    }
                    // Store lane index on the vehicle so it can continue
                    // onto subsequent roads when connected.
                    newVeh.laneIndex = li;
                    vehicles.push(newVeh);
                    // Reset the spawn timer to a random 1–3 second interval
                    laneInfo.nextSpawn = currentTime + (1 + Math.random() * 2);
                } else {
                    // If cannot spawn, retry soon (0.5–1 seconds)
                    laneInfo.nextSpawn = currentTime + (0.5 + Math.random() * 0.5);
                }
            }
        }
    }
}

        // Animation loop
        function animate(currentTime) {
            if (!isRunning) return;
            
            const deltaTime = Math.min((currentTime - lastTime) / 1000, 0.016); // Cap at 60 FPS
            lastTime = currentTime;
            simulationTime += deltaTime;
            // Update crosswalk traffic lights before updating agents and
            // vehicles.  This ensures that navigation and vehicle
            // behaviour uses the most recent traffic light state.
            updateTrafficLights();
            
            // Reset performance counters
            collisionChecksPerFrame = 0;
            wallCorrectionsPerFrame = 0;
            
            // Spawn new agents from spawn points before updating existing agents.
            if (typeof updateAgentSpawns === 'function') {
                updateAgentSpawns(deltaTime);
            }

            // Update spatial hash for Realistic Walker (Type 9) agents
            if (typeof window.RealisticWalker !== 'undefined' && window.RealisticWalker.updateSpatialHash) {
                window.RealisticWalker.updateSpatialHash(agents);
            }

            // Update agents
            for (const agent of agents) {
                agent.update(deltaTime);
            }
            
            // Update potential destinations - they randomly pick agents and assign goals
            if (typeof window.potentialDestinations !== 'undefined' && Array.isArray(window.potentialDestinations)) {
                for (const potDest of window.potentialDestinations) {
                    if (potDest && typeof potDest.update === 'function') {
                        potDest.update(agents, simulationTime);
                        // Also check for arrivals
                        for (const agent of agents) {
                            if (agent.potentialDestination === potDest) {
                                potDest.checkArrival(agent);
                            }
                        }
                    }
                }
            }
            
            // Update gates - handles queueing and processing
            if (typeof updateGates === 'function') {
                updateGates(deltaTime);
            }
            
            // Update vehicles after agents.  Vehicles do not influence
            // agents directly via repulsion but they respond to agents
            // as solid obstacles.  Each vehicle updates its own
            // position along its lane and applies acceleration or
            // deceleration based on obstacles ahead.  After updating
            // all vehicles, remove any that have finished their route.
            if (typeof vehicles !== 'undefined' && vehicles) {
                for (const vehicle of vehicles) {
                    vehicle.update(deltaTime);
                }
                // Track despawn times for finished vehicles before removing them
                // This is used for CSV recording to know when each vehicle left
                if (typeof window !== 'undefined' && window.recordActive) {
                    for (const vehicle of vehicles) {
                        if (vehicle.finished && vehicle.despawnTime === null) {
                            vehicle.despawnTime = simulationTime;
                            // Store in despawned vehicles list for CSV export
                            if (!window.despawnedVehicles) window.despawnedVehicles = [];
                            window.despawnedVehicles.push({
                                vehicle_id: vehicle.id,
                                spawn_time: vehicle.spawnTime,
                                despawn_time: vehicle.despawnTime
                            });
                        }
                    }
                }
                // Filter out finished vehicles.  A vehicle sets its
                // `finished` flag when it reaches the end of a road
                // chain with no continuation.  Removing finished
                // vehicles prevents them from looping back to the start
                // of a road that should not spawn additional cars.
                if (vehicles.length > 0) {
                    vehicles = vehicles.filter(v => !v.finished);
                    // Keep the global reference in sync
                    if (typeof window !== 'undefined') {
                        window.vehicles = vehicles;
                    }
                }
            }
            
            // Update curved path vehicles (new curved road system)
            if (typeof updateCurvedVehicles === 'function' && window.curvedVehicles && window.curvedVehicles.length > 0) {
                updateCurvedVehicles(deltaTime);
                
                // Track despawn times for stopped vehicles before removing them
                // This is used for CSV recording to know when each vehicle left
                if (typeof window !== 'undefined' && window.recordActive) {
                    for (const vehicle of window.curvedVehicles) {
                        if (vehicle.state === 'stopped' && vehicle.despawnTime === null) {
                            vehicle.despawnTime = simulationTime;
                            // Store in despawned vehicles list for CSV export
                            if (!window.despawnedVehicles) window.despawnedVehicles = [];
                            window.despawnedVehicles.push({
                                vehicle_id: vehicle.id,
                                spawn_time: vehicle.spawnTime,
                                despawn_time: vehicle.despawnTime
                            });
                        }
                    }
                }
                
                // Remove stopped vehicles and respawn occasionally
                window.curvedVehicles = window.curvedVehicles.filter(v => v.state !== 'stopped');
                
                // Respawn vehicles if count is low
                if (window.curvedPaths && window.curvedPaths.length > 0 && window.curvedVehicles.length < 10) {
                    if (Math.random() < 0.02) { // ~2% chance per frame
                        spawnCurvedVehicle();
                    }
                }
            }
            
            // Spawn new vehicles according to the schedule.  New
            // vehicles are created only if there is enough space at
            // the beginning of the lane.  Spawns occur at random
            // intervals between 1 and 3 seconds.
            if (typeof updateVehicleSpawns === 'function') {
                updateVehicleSpawns();
            }

            // ------------------------------------------------------------------
            // Recording logic
            //
            // Once agents and vehicles have been updated to the current
            // simulation time, sample their state at a fixed 24 Hz interval
            // whenever recording is active.  This loop may run multiple
            // times per frame if the simulation advances more than one
            // recording interval.  Each sample includes the current
            // timestamp, the agent's unique ID, position, a zero for the
            // z coordinate (unused in this 2D simulation), the agent's
            // heading in degrees and its speed.  Recorded samples are
            // appended to window.recordData and later written to CSV when
            // recording ends.
            if (typeof window !== 'undefined' && window.recordActive) {
                const recordInterval = 1 / 24;
                // Use a while loop to catch up if the simulation time has
                // progressed beyond the next scheduled recording time.  This
                // ensures a consistent sampling frequency even if frames
                // render more slowly than the target rate.
                while (simulationTime >= window.nextRecordTime) {
                    const timeStamp = parseFloat(window.nextRecordTime.toFixed(6));
                    for (const agent of agents) {
                        // Determine a stable identifier for the agent.  If
                        // the Agent class defines an id, use it; otherwise
                        // fallback to the agent's index (1-based) in the
                        // agents array.
                        let id;
                        if (typeof agent.id !== 'undefined') {
                            id = agent.id;
                        } else {
                            // +1 so that IDs begin at 1 instead of 0
                            id = agents.indexOf(agent) + 1;
                        }
                        const x = agent.x;
                        const y = agent.y;
                        // z coordinate is unused in this simulation but
                        // included for completeness
                        const z = 0;
                        // Determine the agent's orientation.  Some agents
                        // maintain an `angle` property.  If undefined or
                        // NaN, compute the angle from the velocity vector.
                        // Determine the agent's orientation.  For recording purposes we
                        // compute yaw in degrees using an inverted Y axis to match
                        // Blender's coordinate system.  If the agent has a stored
                        // angle, use it and invert its sign.  Otherwise compute
                        // from the velocity vector (also inverting the Y component).
                        let yawDeg;
                        if (typeof agent.angle !== 'undefined' && !isNaN(agent.angle)) {
                            yawDeg = -(agent.angle * 180 / Math.PI);
                        } else {
                            yawDeg = Math.atan2(-agent.vy, agent.vx) * 180 / Math.PI;
                        }
                        if (!isFinite(yawDeg)) yawDeg = 0;
                        // Compute the agent's speed magnitude
                        const speed = Math.sqrt(agent.vx * agent.vx + agent.vy * agent.vy);
                        window.recordData.push({
                            time_s: timeStamp,
                            agent_id: id,
                            x: x,
                            y: y,
                            z: z,
                            yaw_deg: yawDeg,
                            speed_mps: speed
                        });
                    }
                    
                    // Record vehicle positions (similar format to agents)
                    // Record from regular vehicles array (Vehicle Path button)
                    // Track previous yaw per vehicle for unwrapping (prevents 270° spins)
                    if (!window._vehiclePrevYaw) window._vehiclePrevYaw = {};
                    
                    if (typeof vehicles !== 'undefined' && vehicles && vehicles.length > 0) {
                        for (const vehicle of vehicles) {
                            const x = vehicle.x;
                            const y = vehicle.y;
                            const z = 0;
                            // Compute yaw from vehicle direction
                            let yawDeg = -(Math.atan2(vehicle.dirY, vehicle.dirX) * 180 / Math.PI);
                            const speed = vehicle.speed;
                            
                            // Unwrap yaw to prevent large jumps (e.g., -180 to 90 becomes -180 to -270)
                            const vid = vehicle.id;
                            if (window._vehiclePrevYaw[vid] !== undefined) {
                                let diff = yawDeg - window._vehiclePrevYaw[vid];
                                // Normalize difference to -180..180
                                while (diff > 180) diff -= 360;
                                while (diff < -180) diff += 360;
                                // Compute unwrapped yaw
                                yawDeg = window._vehiclePrevYaw[vid] + diff;
                            }
                            window._vehiclePrevYaw[vid] = yawDeg;
                            
                            // Initialize vehicle record array if not exists
                            if (!window.vehicleRecordData) window.vehicleRecordData = [];
                            
                            window.vehicleRecordData.push({
                                time_s: timeStamp,
                                vehicle_id: vehicle.id,
                                x: x,
                                y: y,
                                z: z,
                                yaw_deg: yawDeg,
                                speed_mps: speed,
                                spawn_time: vehicle.spawnTime,
                                road_index: vehicle.roadIndex !== undefined ? vehicle.roadIndex : -1
                            });
                        }
                    }
                    
                    // Also record curvedVehicles if present (curved path system)
                    // Track previous yaw for curved vehicles too
                    if (!window._curvedVehiclePrevYaw) window._curvedVehiclePrevYaw = {};
                    
                    if (window.curvedVehicles && window.curvedVehicles.length > 0) {
                        for (const vehicle of window.curvedVehicles) {
                            // Use the cached position from the vehicle
                            const x = vehicle.position.x;
                            const y = vehicle.position.y;
                            const z = 0;
                            // Convert angle to degrees with inverted Y for Blender
                            let yawDeg = -(vehicle.angle * 180 / Math.PI);
                            const speed = vehicle.speed;
                            
                            // Unwrap yaw for curved vehicles
                            const vid = -vehicle.id;
                            if (window._curvedVehiclePrevYaw[vid] !== undefined) {
                                let diff = yawDeg - window._curvedVehiclePrevYaw[vid];
                                while (diff > 180) diff -= 360;
                                while (diff < -180) diff += 360;
                                yawDeg = window._curvedVehiclePrevYaw[vid] + diff;
                            }
                            window._curvedVehiclePrevYaw[vid] = yawDeg;
                            
                            // Initialize vehicle record array if not exists
                            if (!window.vehicleRecordData) window.vehicleRecordData = [];
                            
                            // Use negative IDs for curved vehicles to distinguish from regular vehicles
                            window.vehicleRecordData.push({
                                time_s: timeStamp,
                                vehicle_id: -vehicle.id,
                                x: x,
                                y: y,
                                z: z,
                                yaw_deg: yawDeg,
                                speed_mps: speed,
                                spawn_time: vehicle.spawnTime,
                                road_index: vehicle.pathId !== undefined ? vehicle.pathId : -1
                            });
                        }
                    }
                    
                    window.nextRecordTime += recordInterval;
                }
            }
            
            // Real‑time streaming logic
            //
            // If real‑time WebSocket streaming is enabled, send agent
            // updates at a fixed 24 Hz interval.  Maintain a separate
            // accumulator (window.nextRealtimeUpdateTime) to schedule
            // updates independently of the recording timer.
            if (typeof window !== 'undefined' && window.realtimeActive) {
                const realtimeInterval = 1 / 24;
                if (typeof window.nextRealtimeUpdateTime !== 'number') {
                    window.nextRealtimeUpdateTime = 0;
                }
                while (simulationTime >= window.nextRealtimeUpdateTime) {
                    if (typeof window.sendAgentsUpdate === 'function') {
                        window.sendAgentsUpdate();
                    }
                    window.nextRealtimeUpdateTime += realtimeInterval;
                }
            }

            // Check for environment changes for smart pathfinding
            if (window.checkEnvironmentChanges) {
                window.checkEnvironmentChanges();
            }
            
            // Calculate congestion only when congestion visualization is enabled.
            // If disabled, clear previous congestion values to avoid stale data.
            if (showCongestion) {
                calculateCongestion();
            } else {
                if (typeof clearCongestion === 'function') {
                    clearCongestion();
                }
            }
            
            // Update FPS
            frameCount++;
            if (currentTime - lastFpsUpdate > 1000) {
                fps = Math.round(frameCount * 1000 / (currentTime - lastFpsUpdate));
                frameCount = 0;
                lastFpsUpdate = currentTime;
            }
            
            // Render
            render();
            updateUI();
            
            animationId = requestAnimationFrame(animate);
        }
        
        // Render function
        function render() {
            // Congestion is calculated in the animation loop when enabled. Do not compute here.
            
            // Clear canvas with dark background
            ctx.fillStyle = '#0a0a0a';
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            
            // Draw grid and blocked cells if enabled, translating world coordinates
            if (showGrid && gridManager) {
                // Compute view offsets based on the selected minimap cell.  Each
                // minimap cell represents a fixed viewport equal to the size
                // of the simulation canvas.  Regardless of the underlying
                // world dimensions, we pan between cells by multiples of
                // canvas width and height.  When map mode is disabled the
                // offsets remain zero.
                let offsetX = 0;
                let offsetY = 0;
                if (typeof window !== 'undefined' && window.mapModeEnabled) {
                    const idx = (typeof window.activeMiniMapIndex === 'number') ? window.activeMiniMapIndex : 0;
                    const cols = (typeof window.minimapCols === 'number' && window.minimapCols > 0) ? window.minimapCols : 1;
                    const colIdx = idx % cols;
                    const rowIdx = Math.floor(idx / cols);
                    const simCanvas = (typeof window !== 'undefined' && window.canvas) ? window.canvas : canvas;
                    const regionW = simCanvas ? simCanvas.width : (ctx.canvas ? ctx.canvas.width : 0);
                    const regionH = simCanvas ? simCanvas.height : (ctx.canvas ? ctx.canvas.height : 0);
                    offsetX = colIdx * regionW;
                    offsetY = rowIdx * regionH;
                }
                ctx.save();
                // Translate so world coordinates appear at correct screen position
                ctx.translate(-offsetX, -offsetY);

                ctx.strokeStyle = '#333333';
                ctx.lineWidth = 1;
                // Draw vertical grid lines only within the visible quadrant.  We
                // iterate through the global grid at cellSize intervals and
                // render lines that intersect the visible region.  The visible
                // region spans [offsetX, offsetX + canvas.width] in world
                // coordinates.
                for (let xVal = 0; xVal <= gridManager.width; xVal += gridSize) {
                    if (xVal >= offsetX && xVal <= offsetX + canvas.width) {
                        ctx.beginPath();
                        ctx.moveTo(xVal, offsetY);
                        ctx.lineTo(xVal, offsetY + canvas.height);
                        ctx.stroke();
                    }
                }
                // Draw horizontal grid lines within the visible region
                for (let yVal = 0; yVal <= gridManager.height; yVal += gridSize) {
                    if (yVal >= offsetY && yVal <= offsetY + canvas.height) {
                        ctx.beginPath();
                        ctx.moveTo(offsetX, yVal);
                        ctx.lineTo(offsetX + canvas.width, yVal);
                        ctx.stroke();
                    }
                }

                // Draw blocked cells (red tint) within the visible region
                ctx.fillStyle = 'rgba(255, 0, 0, 0.2)';
                for (let gy = 0; gy < gridManager.rows; gy++) {
                    const cellWorldY = gy * gridSize + gridSize / 2;
                    // Skip rows outside visible vertical range
                    if (cellWorldY + gridSize / 2 < offsetY || cellWorldY - gridSize / 2 > offsetY + canvas.height) continue;
                    for (let gx = 0; gx < gridManager.cols; gx++) {
                        const cellWorldX = gx * gridSize + gridSize / 2;
                        // Skip cols outside visible horizontal range
                        if (cellWorldX + gridSize / 2 < offsetX || cellWorldX - gridSize / 2 > offsetX + canvas.width) continue;
                        if (gridManager.grid[gy][gx].blocked) {
                            ctx.fillRect(gx * gridSize, gy * gridSize, gridSize, gridSize);
                        }
                    }
                }

                // Highlight the row and column of the hovered grid cell when
                // drawing vehicle paths.  Use a subtle semi‑transparent overlay
                // to indicate the cell under the mouse.  The highlight spans
                // the entire visible region along the respective row and column.
                if (typeof window !== 'undefined' && window.hoverVehiclePathCell && typeof currentMode !== 'undefined' && currentMode === 'drawVehiclePath') {
                    const hv = window.hoverVehiclePathCell;
                    // Determine cell size from gridManager
                    const cs = gridManager.cellSize || gridSize;
                    // Compute world coordinates of the hovered cell's top‑left corner
                    const worldX = hv.x * cs;
                    const worldY = hv.y * cs;
                    // Set a dim highlight colour
                    ctx.fillStyle = 'rgba(100, 100, 255, 0.1)';
                    // Draw vertical stripe for the hovered column
                    // Position relative to world (grid) coordinate system
                    ctx.fillRect(worldX, offsetY, cs, canvas.height);
                    // Draw horizontal stripe for the hovered row
                    ctx.fillRect(offsetX, worldY, canvas.width, cs);
                    // Draw the hovered cell itself with slightly stronger highlight
                    ctx.fillStyle = 'rgba(150, 150, 255, 0.15)';
                    ctx.fillRect(worldX, worldY, cs, cs);
                }

                // ----------------------------------------------------------------------
                // Programmatic vehicle path previews
                //
                // When the user enters coordinates via the text boxes, the UI module
                // populates global variables on window describing the desired
                // highlights and arrow.  We draw these here so they appear in
                // parallel with the normal hover highlights.  The start node
                // highlights are drawn in a translucent blue; the end node
                // highlights are drawn in translucent green.  An arrow is
                // rendered between fully specified start and end points.
                if (typeof window !== 'undefined') {
                    const cs = (gridManager && gridManager.cellSize) || gridSize;
                    // Draw start highlight
                    const sh = window.programmaticVehicleHighlightStart;
                    if (sh) {
                        if (sh.type === 'cell') {
                            const worldX = sh.x * cs;
                            const worldY = sh.y * cs;
                            ctx.fillStyle = 'rgba(80, 80, 255, 0.3)';
                            ctx.fillRect(worldX, worldY, cs, cs);
                        } else if (sh.type === 'col') {
                            const worldX = sh.index * cs;
                            ctx.fillStyle = 'rgba(80, 80, 255, 0.15)';
                            ctx.fillRect(worldX, offsetY, cs, canvas.height);
                        } else if (sh.type === 'row') {
                            const worldY = sh.index * cs;
                            ctx.fillStyle = 'rgba(80, 80, 255, 0.15)';
                            ctx.fillRect(offsetX, worldY, canvas.width, cs);
                        }
                    }
                    // Draw end highlight
                    const eh = window.programmaticVehicleHighlightEnd;
                    if (eh) {
                        if (eh.type === 'cell') {
                            const worldX = eh.x * cs;
                            const worldY = eh.y * cs;
                            ctx.fillStyle = 'rgba(80, 255, 80, 0.3)';
                            ctx.fillRect(worldX, worldY, cs, cs);
                        } else if (eh.type === 'col') {
                            const worldX = eh.index * cs;
                            ctx.fillStyle = 'rgba(80, 255, 80, 0.15)';
                            ctx.fillRect(worldX, offsetY, cs, canvas.height);
                        } else if (eh.type === 'row') {
                            const worldY = eh.index * cs;
                            ctx.fillStyle = 'rgba(80, 255, 80, 0.15)';
                            ctx.fillRect(offsetX, worldY, canvas.width, cs);
                        }
                    }
                    // Draw the preview arrow was moved to the end of the render
                    // function to ensure it appears above all other elements.
                }

                // Draw flowfield vectors if visualization is enabled.  Only
                // render vectors for cells within the visible region to avoid
                // unnecessary processing.
                if (showFlowfield && gridManager && gridManager.flowField) {
                    ctx.save();
                    ctx.strokeStyle = 'rgba(0, 255, 255, 0.5)';
                    ctx.fillStyle = 'rgba(0, 255, 255, 0.5)';
                    ctx.lineWidth = 1;
                    const arrowScale = 0.4; // fraction of gridSize for arrow length
                    const arrowHeadSize = 0.2; // fraction of gridSize for arrow head
                    for (let gy = 0; gy < gridManager.rows; gy++) {
                        const cellWorldY = gy * gridSize + gridSize / 2;
                        if (cellWorldY + gridSize / 2 < offsetY || cellWorldY - gridSize / 2 > offsetY + canvas.height) continue;
                        for (let gx = 0; gx < gridManager.cols; gx++) {
                            const cellWorldX = gx * gridSize + gridSize / 2;
                            if (cellWorldX + gridSize / 2 < offsetX || cellWorldX - gridSize / 2 > offsetX + canvas.width) continue;
                            const vec = gridManager.flowField[gy][gx];
                            if (!vec) continue;
                            const dx = vec.dx;
                            const dy = vec.dy;
                            const len = Math.sqrt(dx * dx + dy * dy);
                            if (len < 1e-3) continue;
                            const normX = dx / len;
                            const normY = dy / len;
                            const startX = gx * gridSize + gridSize / 2;
                            const startY = gy * gridSize + gridSize / 2;
                            const endX = startX + normX * (gridSize * arrowScale);
                            const endY = startY + normY * (gridSize * arrowScale);
                            // Draw line
                            ctx.beginPath();
                            ctx.moveTo(startX, startY);
                            ctx.lineTo(endX, endY);
                            ctx.stroke();
                            // Draw arrow head (triangle)
                            const headSize = gridSize * arrowHeadSize;
                            const angle = Math.atan2(normY, normX);
                            const leftX = endX - headSize * Math.cos(angle - Math.PI / 6);
                            const leftY = endY - headSize * Math.sin(angle - Math.PI / 6);
                            const rightX = endX - headSize * Math.cos(angle + Math.PI / 6);
                            const rightY = endY - headSize * Math.sin(angle + Math.PI / 6);
                            ctx.beginPath();
                            ctx.moveTo(endX, endY);
                            ctx.lineTo(leftX, leftY);
                            ctx.lineTo(rightX, rightY);
                            ctx.closePath();
                            ctx.fill();
                        }
                    }
                    ctx.restore();
                }

                ctx.restore();
            }
            
            // Draw congestion visualization if enabled
            if (showCongestion && gridManager) {
                ctx.save();
                for (let y = 0; y < gridManager.rows; y++) {
                    for (let x = 0; x < gridManager.cols; x++) {
                        const congestion = gridManager.grid[y][x].congestion;
                        if (congestion > 0.01) { // Only draw if there's meaningful congestion
                            // Color from green (low) → yellow (medium) → red (high congestion)
                            const intensity = Math.min(congestion * 3, 1); // Amplify congestion for better visibility
                            
                            let red, green, blue;
                            if (intensity <= 0.5) {
                                // Green to Yellow (0.0 to 0.5)
                                red = Math.floor(255 * intensity * 2); // 0 to 255
                                green = 255; // Stay at 255
                                blue = 0;
                            } else {
                                // Yellow to Red (0.5 to 1.0)
                                red = 255; // Stay at 255
                                green = Math.floor(255 * (1 - (intensity - 0.5) * 2)); // 255 to 0
                                blue = 0;
                            }
                            const alpha = 0.4 + (intensity * 0.4); // Vary transparency with congestion level
                            
                            ctx.fillStyle = `rgba(${red}, ${green}, ${blue}, ${alpha})`;
                            ctx.fillRect(x * gridSize, y * gridSize, gridSize, gridSize);
                        }
                    }
                }
                ctx.restore();
            }
            
            // Draw world objects (walls, grid cells, doors, fires, destinations, agents)
            {
                // Use the same view offset translation as the grid so that
                // world objects are positioned relative to the visible quadrant.
                // In practice, relying solely on window.viewOffsetX/Y can
                // introduce inconsistencies when switching minimap cells,
                // because these globals may not update in every scenario.
                // Instead, derive the expected offset directly from the
                // currently active minimap index and the dimensions of a
                // single region (canvas width/height).  This guarantees that
                // the translation always matches the selected cell even if
                // viewOffsetX/Y are stale.  When minimap information is
                // unavailable (e.g. in single‑canvas mode), fall back to
                // zero.
                // Compute view offsets using the same logic as the grid.  Each
                // minimap cell corresponds to a viewport the size of the
                // simulation canvas.  We translate the context by the
                // negative of these offsets so that objects in the selected
                // region appear at (0,0) on the main canvas.  When map
                // mode is disabled, offsets remain zero.
                // Determine how far to pan the world when drawing objects.  The
                // original implementation relied solely on the global
                // window.viewOffsetX/Y values computed in canvas.js.  In
                // practice these globals can become stale when the user
                // switches between minimap cells or dynamically expands the
                // minimap grid.  Rather than trusting the cached offsets,
                // compute the expected offsets directly from the active
                // minimap index each time we render.  Each minimap cell
                // represents a viewport the size of the main simulation
                // canvas.  When mapModeEnabled is true we derive the
                // column/row from the activeMiniMapIndex and multiply by
                // canvas dimensions.  When map mode is disabled, fall back
                // to any existing viewOffsetX/Y values on the window.
                let offsetX = 0;
                let offsetY = 0;
                if (typeof window !== 'undefined' && window.mapModeEnabled) {
                    // Active minimap index and dimensions may not be defined on
                    // the window (e.g. before map mode is initialised).  Use
                    // sensible defaults in that case.
                    const idx  = (typeof window.activeMiniMapIndex === 'number') ? window.activeMiniMapIndex : 0;
                    const cols = (typeof window.minimapCols === 'number' && window.minimapCols > 0) ? window.minimapCols : 1;
                    const colIdx = idx % cols;
                    const rowIdx = Math.floor(idx / cols);
                    // Determine the size of a single quadrant.  The
                    // simulation canvas always occupies this region, so use
                    // canvas.width/height directly.
                    const regionW = canvas.width;
                    const regionH = canvas.height;
                    offsetX = colIdx * regionW;
                    offsetY = rowIdx * regionH;
                } else if (typeof window !== 'undefined') {
                    // In single‑canvas mode we still expose viewOffsetX/Y on
                    // the window so that other modules can reference the
                    // current panning offset.  Default to zero when
                    // undefined.  Do not treat 0 as falsy because offset 0 is
                    // valid.
                    offsetX = (typeof window.viewOffsetX === 'number') ? window.viewOffsetX : 0;
                    offsetY = (typeof window.viewOffsetY === 'number') ? window.viewOffsetY : 0;
                }

                ctx.save();
                ctx.translate(-offsetX, -offsetY);

                // Draw walls (global coordinates).  Skip centre lines of roads.
            
                for (const wall of walls) {
                    if (wall.isCenterLine) continue;
                    wall.draw(ctx);
                }
            
                // Draw grid cell walls and exits
                if (gridManager) {
                    gridManager.drawGridCellWalls(ctx);
                    if (typeof gridManager.drawGridCellExits === 'function') {
                        gridManager.drawGridCellExits(ctx);
                    }
                }
                
                // Draw buildings (dark neon blue blocks with direction arrows)
                if (typeof window !== 'undefined' && window.buildings && window.buildings.length > 0 && gridManager) {
                    const cellSize = gridManager.cellSize;
                    ctx.save();
                    for (const building of window.buildings) {
                        // Skip if not in current minimap region
                        if (typeof window.mapModeEnabled !== 'undefined' && window.mapModeEnabled) {
                            if (typeof window.activeMiniMapIndex !== 'undefined' && building.mapIndex !== window.activeMiniMapIndex) {
                                continue;
                            }
                        }
                        const startX = building.startGridX * cellSize;
                        const startY = building.startGridY * cellSize;
                        const width = building.cellsX * cellSize;
                        const height = building.cellsY * cellSize;
                        const centerX = startX + width / 2;
                        const centerY = startY + height / 2;
                        const rotation = building.orientation || 0;
                        
                        // Fill with dark neon blue
                        ctx.fillStyle = '#1a3a5c';
                        ctx.fillRect(startX, startY, width, height);
                        
                        // Draw grid lines
                        ctx.strokeStyle = '#2a5a8c';
                        ctx.lineWidth = 1;
                        for (let gx = 0; gx <= building.cellsX; gx++) {
                            ctx.beginPath();
                            ctx.moveTo(startX + gx * cellSize, startY);
                            ctx.lineTo(startX + gx * cellSize, startY + height);
                            ctx.stroke();
                        }
                        for (let gy = 0; gy <= building.cellsY; gy++) {
                            ctx.beginPath();
                            ctx.moveTo(startX, startY + gy * cellSize);
                            ctx.lineTo(startX + width, startY + gy * cellSize);
                            ctx.stroke();
                        }
                        
                        // Draw border
                        ctx.strokeStyle = '#00aaff';
                        ctx.lineWidth = 2;
                        ctx.strokeRect(startX, startY, width, height);
                        
                        // Draw direction arrow
                        ctx.save();
                        ctx.translate(centerX, centerY);
                        ctx.rotate(rotation * Math.PI / 180);
                        const arrowSize = Math.min(width, height) * 0.25;
                        ctx.fillStyle = '#00ddff';
                        ctx.beginPath();
                        ctx.moveTo(0, -arrowSize);  // Arrow tip
                        ctx.lineTo(-arrowSize * 0.5, arrowSize * 0.3);
                        ctx.lineTo(0, 0);
                        ctx.lineTo(arrowSize * 0.5, arrowSize * 0.3);
                        ctx.closePath();
                        ctx.fill();
                        ctx.restore();
                        
                        // Draw ID and rotation label
                        ctx.fillStyle = '#00ddff';
                        ctx.font = 'bold 10px sans-serif';
                        ctx.textAlign = 'center';
                        ctx.textBaseline = 'bottom';
                        ctx.fillText(`B${building.id} ${rotation}°`, centerX, startY + height - 3);
                    }
                    ctx.restore();
                }
                
                // Draw decor (dark neon green blocks with direction arrows)
                if (typeof window !== 'undefined' && window.decor && window.decor.length > 0 && gridManager) {
                    const cellSize = gridManager.cellSize;
                    ctx.save();
                    for (const decorItem of window.decor) {
                        // Skip if not in current minimap region
                        if (typeof window.mapModeEnabled !== 'undefined' && window.mapModeEnabled) {
                            if (typeof window.activeMiniMapIndex !== 'undefined' && decorItem.mapIndex !== window.activeMiniMapIndex) {
                                continue;
                            }
                        }
                        const startX = decorItem.startGridX * cellSize;
                        const startY = decorItem.startGridY * cellSize;
                        const width = decorItem.cellsX * cellSize;
                        const height = decorItem.cellsY * cellSize;
                        const centerX = startX + width / 2;
                        const centerY = startY + height / 2;
                        const rotation = decorItem.orientation || 0;
                        
                        // Fill with dark neon green
                        ctx.fillStyle = '#1a4d2e';
                        ctx.fillRect(startX, startY, width, height);
                        
                        // Draw grid lines
                        ctx.strokeStyle = '#2a6d4e';
                        ctx.lineWidth = 1;
                        for (let gx = 0; gx <= decorItem.cellsX; gx++) {
                            ctx.beginPath();
                            ctx.moveTo(startX + gx * cellSize, startY);
                            ctx.lineTo(startX + gx * cellSize, startY + height);
                            ctx.stroke();
                        }
                        for (let gy = 0; gy <= decorItem.cellsY; gy++) {
                            ctx.beginPath();
                            ctx.moveTo(startX, startY + gy * cellSize);
                            ctx.lineTo(startX + width, startY + gy * cellSize);
                            ctx.stroke();
                        }
                        
                        // Draw border
                        ctx.strokeStyle = '#00ff88';
                        ctx.lineWidth = 2;
                        ctx.strokeRect(startX, startY, width, height);
                        
                        // Draw direction arrow
                        ctx.save();
                        ctx.translate(centerX, centerY);
                        ctx.rotate(rotation * Math.PI / 180);
                        const arrowSize = Math.min(width, height) * 0.25;
                        ctx.fillStyle = '#00ffaa';
                        ctx.beginPath();
                        ctx.moveTo(0, -arrowSize);  // Arrow tip
                        ctx.lineTo(-arrowSize * 0.5, arrowSize * 0.3);
                        ctx.lineTo(0, 0);
                        ctx.lineTo(arrowSize * 0.5, arrowSize * 0.3);
                        ctx.closePath();
                        ctx.fill();
                        ctx.restore();
                        
                        // Draw ID and rotation label
                        ctx.fillStyle = '#00ffaa';
                        ctx.font = 'bold 9px sans-serif';
                        ctx.textAlign = 'center';
                        ctx.textBaseline = 'bottom';
                        ctx.fillText(`D${decorItem.id} ${rotation}°`, centerX, startY + height - 2);
                    }
                    ctx.restore();
                }
                
                // Draw streetlights (dark yellow 1x1 blocks with direction arrows)
                if (typeof window !== 'undefined' && window.streetlights && window.streetlights.length > 0 && gridManager) {
                    const cellSize = gridManager.cellSize;
                    ctx.save();
                    for (const sl of window.streetlights) {
                        // Skip if not in current minimap region
                        if (typeof window.mapModeEnabled !== 'undefined' && window.mapModeEnabled) {
                            if (typeof window.activeMiniMapIndex !== 'undefined' && sl.mapIndex !== window.activeMiniMapIndex) {
                                continue;
                            }
                        }
                        const startX = sl.gridX * cellSize;
                        const startY = sl.gridY * cellSize;
                        const centerX = startX + cellSize / 2;
                        const centerY = startY + cellSize / 2;
                        const rotation = sl.orientation || 0;
                        
                        // Fill with dark yellow
                        ctx.fillStyle = '#4d4d1a';
                        ctx.fillRect(startX, startY, cellSize, cellSize);
                        
                        // Draw border (bright yellow)
                        ctx.strokeStyle = '#ffdd00';
                        ctx.lineWidth = 2;
                        ctx.strokeRect(startX, startY, cellSize, cellSize);
                        
                        // Draw direction arrow
                        ctx.save();
                        ctx.translate(centerX, centerY);
                        ctx.rotate(rotation * Math.PI / 180);
                        const arrowSize = cellSize * 0.25;
                        ctx.fillStyle = '#ffee44';
                        ctx.beginPath();
                        ctx.moveTo(0, -arrowSize);  // Arrow tip
                        ctx.lineTo(-arrowSize * 0.5, arrowSize * 0.3);
                        ctx.lineTo(0, 0);
                        ctx.lineTo(arrowSize * 0.5, arrowSize * 0.3);
                        ctx.closePath();
                        ctx.fill();
                        ctx.restore();
                        
                        // Draw ID and rotation label
                        ctx.fillStyle = '#ffee44';
                        ctx.font = 'bold 8px sans-serif';
                        ctx.textAlign = 'center';
                        ctx.textBaseline = 'bottom';
                        ctx.fillText(`S${sl.id} ${rotation}°`, centerX, startY + cellSize - 2);
                    }
                    ctx.restore();
                }
                
                // Draw vehicle path blocked cells (semi-transparent overlay)
                if (typeof window !== 'undefined' && window.vehiclePathBlockedCells && window.vehiclePathBlockedCells.size > 0 && gridManager) {
                    const cellSize = gridManager.cellSize;
                    ctx.save();
                    ctx.fillStyle = 'rgba(255, 100, 0, 0.15)';  // Subtle orange tint
                    for (const key of window.vehiclePathBlockedCells) {
                        const [gx, gy] = key.split(',').map(Number);
                        const worldPos = gridManager.gridToWorld(gx, gy);
                        ctx.fillRect(
                            worldPos.x - cellSize / 2,
                            worldPos.y - cellSize / 2,
                            cellSize,
                            cellSize
                        );
                    }
                    ctx.restore();
                }
                // Draw doors
                {
                    for (const door of doors) {
                        door.draw(ctx);
                    }
                }
                // Draw fires
                {
                    for (const fire of fires) {
                        fire.draw(ctx);
                    }
                }
                // Draw destinations
                {
                    for (const destination of destinations) {
                        destination.draw(ctx);
                    }
                }
                
                // Draw potential destinations
                if (typeof window.potentialDestinations !== 'undefined' && Array.isArray(window.potentialDestinations)) {
                    for (const potDest of window.potentialDestinations) {
                        if (potDest && typeof potDest.draw === 'function') {
                            potDest.draw(ctx);
                        }
                    }
                }

                // Draw spawn points.  Each spawn point is rendered as a
                // semi‑transparent circle using the colour associated
                // with its agent type.  Spawn points are visual aids and
                // do not interact with agents physically.
                {
                    if (spawnPoints && spawnPoints.length > 0) {
                        for (const sp of spawnPoints) {
                            if (!sp) continue;
                            const baseColour = spawnPointColors[sp.type] || '#ffffff';
                            // Convert hex to RGB
                            const val = parseInt(baseColour.replace('#', ''), 16);
                            const r = (val >> 16) & 0xff;
                            const g = (val >> 8) & 0xff;
                            const b = val & 0xff;
                            ctx.save();
                            ctx.fillStyle = `rgba(${r},${g},${b},0.35)`;
                            ctx.beginPath();
                            ctx.arc(sp.x, sp.y, 10, 0, Math.PI * 2);
                            ctx.fill();
                            ctx.restore();
                        }
                    }
                }
                // Draw agents
                {
                    for (const agent of agents) {
                        agent.draw(ctx);
                    }
                }
                
                // Draw gates and gated destinations
                if (typeof drawGates === 'function') {
                    drawGates(ctx);
                }
                
                // Draw vehicles.  Vehicles are independent of the agent
                // system and are rendered as rectangles aligned to the
                // direction of their lane.  They are drawn after agents
                // so that they appear above underlying elements.
                if (typeof vehicles !== 'undefined' && vehicles) {
                    for (const vehicle of vehicles) {
                        vehicle.draw(ctx);
                    }
                }
                
                // Draw curved paths and curved vehicles (new curved road system)
                // Get view offset for coordinate translation
                const curvedOffsetX = (typeof viewOffsetX !== 'undefined') ? viewOffsetX : 0;
                const curvedOffsetY = (typeof viewOffsetY !== 'undefined') ? viewOffsetY : 0;
                
                if (typeof renderCurvedPaths === 'function' && window.curvedPaths && window.curvedPaths.length > 0) {
                    renderCurvedPaths(ctx, curvedOffsetX, curvedOffsetY);
                }
                
                if (typeof renderCurvedVehicles === 'function' && window.curvedVehicles && window.curvedVehicles.length > 0) {
                    renderCurvedVehicles(ctx, curvedOffsetX, curvedOffsetY);
                }

                // Draw decorative lines.  These are visual-only segments added
                // when crosswalks carve gaps in the boundary walls.  They
                // look like white wall segments but do not block agents or
                // contribute to repulsion.  Iterate over the global
                // decorativeLines array and draw each as a white line.
                if (typeof decorativeLines !== 'undefined' && decorativeLines && decorativeLines.length > 0) {
                    ctx.save();
                    ctx.strokeStyle = '#ffffff';
                    ctx.lineWidth = 3;
                    ctx.setLineDash([]);
                    for (const seg of decorativeLines) {
                        ctx.beginPath();
                        ctx.moveTo(seg.x1, seg.y1);
                        ctx.lineTo(seg.x2, seg.y2);
                        ctx.stroke();
                    }
                    ctx.restore();
                }

                /*
                 * Draw roads and crosswalks.  Roads are composed of two
                 * walls (which have already been rendered above) plus
                 * additional visual elements: a dashed centerline, two
                 * green lane guidance lines and colored nodes at each
                 * endpoint.  Crosswalks appear as a series of white
                 * stripes across the road.  These features are drawn
                 * here within the world coordinate system so they
                 * translate correctly when panning between minimaps.
                 */
                if (typeof roads !== 'undefined' && roads.length > 0) {
                    // Get current viewport bounds for spatial filtering
                    const vOffX = (typeof viewOffsetX !== 'undefined') ? viewOffsetX : 0;
                    const vOffY = (typeof viewOffsetY !== 'undefined') ? viewOffsetY : 0;
                    const viewMinX = vOffX;
                    const viewMaxX = vOffX + canvas.width;
                    const viewMinY = vOffY;
                    const viewMaxY = vOffY + canvas.height;
                    
                    for (let ri = 0; ri < roads.length; ri++) {
                        const road = roads[ri];
                        // Use spatial intersection to determine if road should be
                        // rendered.  Roads may span multiple minimap cells and should
                        // be visible when any part intersects the current viewport.
                        const sx = road.start.x;
                        const sy = road.start.y;
                        const ex = road.end.x;
                        const ey = road.end.y;
                        const minRoadX = Math.min(sx, ex);
                        const maxRoadX = Math.max(sx, ex);
                        const minRoadY = Math.min(sy, ey);
                        const maxRoadY = Math.max(sy, ey);
                        // Skip if entirely outside current viewport
                        if (maxRoadX < viewMinX || minRoadX > viewMaxX || maxRoadY < viewMinY || minRoadY > viewMaxY) {
                            continue;
                        }
                        const dx = ex - sx;
                        const dy = ey - sy;
                        const length = Math.hypot(dx, dy);
                        if (length < 1e-6) continue;
                        const dUnitX = dx / length;
                        const dUnitY = dy / length;
                        // Perpendicular unit vector
                        const nUnitX = -dUnitY;
                        const nUnitY = dUnitX;
                        const halfWidth = road.halfWidth;
                        const laneOffset = road.laneOffset;
                        // Draw dashed centreline only for physical roads
                        if (!road.isVehiclePath) {
                            ctx.save();
                            ctx.strokeStyle = '#888888';
                            ctx.lineWidth = 2;
                            ctx.setLineDash([10, 10]);
                            ctx.beginPath();
                            ctx.moveTo(sx, sy);
                            ctx.lineTo(ex, ey);
                            ctx.stroke();
                            ctx.restore();
                        }
                        // Draw lane guidance lines.  For dropoff lanes, colour them blue; otherwise green.
                        ctx.save();
                        ctx.lineWidth = 2;
                        ctx.setLineDash([]);
                        if (road.isVehiclePath) {
                            // Single lane for vehicle paths: node index 1
                            // Base colour for this lane: green for normal, blue for dropoff
                            let laneColor = '#00ff00';
                            const isDrop = road.dropoffLanes && road.dropoffLanes[0];
                            if (isDrop) {
                                laneColor = '#0000ff';
                            }
                            // Override with light blue when this lane has an adjacent parallel lane
                            if (typeof isLaneAdjacent === 'function') {
                                const adjacent = isLaneAdjacent(ri, 0);
                                if (adjacent) {
                                    laneColor = isDrop ? '#87CEFA' : '#ADD8E6';
                                }
                            }
                            ctx.strokeStyle = laneColor;
                            if (road.nodes && road.nodes.length > 1) {
                                const ln = road.nodes[1];
                                ctx.beginPath();
                                ctx.moveTo(ln.start.x, ln.start.y);
                                ctx.lineTo(ln.end.x, ln.end.y);
                                ctx.stroke();
                            } else {
                                // Fallback: draw central lane along the road direction
                                ctx.beginPath();
                                ctx.moveTo(sx, sy);
                                ctx.lineTo(ex, ey);
                                ctx.stroke();
                            }
                        } else {
                            // Two lanes for physical roads: node index 1 (lane 0) and 3 (lane 1)
                            if (road.nodes && road.nodes.length >= 4) {
                                // Left lane
                                // Left lane base colour
                                let laneColor0 = '#00ff00';
                                const isDrop0 = road.dropoffLanes && road.dropoffLanes[0];
                                if (isDrop0) {
                                    laneColor0 = '#0000ff';
                                }
                                // Apply adjacency highlight
                                if (typeof isLaneAdjacent === 'function') {
                                    const adj0 = isLaneAdjacent(ri, 0);
                                    if (adj0) {
                                        laneColor0 = isDrop0 ? '#87CEFA' : '#ADD8E6';
                                    }
                                }
                                ctx.strokeStyle = laneColor0;
                                const ln1 = road.nodes[1];
                                ctx.beginPath();
                                ctx.moveTo(ln1.start.x, ln1.start.y);
                                ctx.lineTo(ln1.end.x, ln1.end.y);
                                ctx.stroke();
                                // Right lane
                                let laneColor1 = '#00ff00';
                                const isDrop1 = road.dropoffLanes && road.dropoffLanes[1];
                                if (isDrop1) {
                                    laneColor1 = '#0000ff';
                                }
                                if (typeof isLaneAdjacent === 'function') {
                                    const adj1 = isLaneAdjacent(ri, 1);
                                    if (adj1) {
                                        laneColor1 = isDrop1 ? '#87CEFA' : '#ADD8E6';
                                    }
                                }
                                ctx.strokeStyle = laneColor1;
                                const ln2 = road.nodes[3];
                                ctx.beginPath();
                                ctx.moveTo(ln2.start.x, ln2.start.y);
                                ctx.lineTo(ln2.end.x, ln2.end.y);
                                ctx.stroke();
                            } else {
                                // Fallback: compute lane lines from offsets
                                const topStartX = sx + nUnitX * laneOffset;
                                const topStartY = sy + nUnitY * laneOffset;
                                const topEndX = ex + nUnitX * laneOffset;
                                const topEndY = ey + nUnitY * laneOffset;
                                const botStartX = sx - nUnitX * laneOffset;
                                const botStartY = sy - nUnitY * laneOffset;
                                const botEndX = ex - nUnitX * laneOffset;
                                const botEndY = ey - nUnitY * laneOffset;
                                // Colours for fallback lanes
                                // Determine base colours and apply adjacency highlighting
                                let laneColor0 = '#00ff00';
                                const isDrop0 = road.dropoffLanes && road.dropoffLanes[0];
                                if (isDrop0) laneColor0 = '#0000ff';
                                let laneColor1 = '#00ff00';
                                const isDrop1 = road.dropoffLanes && road.dropoffLanes[1];
                                if (isDrop1) laneColor1 = '#0000ff';
                                if (typeof isLaneAdjacent === 'function') {
                                    const adj0 = isLaneAdjacent(ri, 0);
                                    if (adj0) {
                                        laneColor0 = isDrop0 ? '#87CEFA' : '#ADD8E6';
                                    }
                                    const adj1 = isLaneAdjacent(ri, 1);
                                    if (adj1) {
                                        laneColor1 = isDrop1 ? '#87CEFA' : '#ADD8E6';
                                    }
                                }
                                // Draw top lane
                                ctx.strokeStyle = laneColor0;
                                ctx.beginPath();
                                ctx.moveTo(topStartX, topStartY);
                                ctx.lineTo(topEndX, topEndY);
                                ctx.stroke();
                                // Draw bottom lane
                                ctx.strokeStyle = laneColor1;
                                ctx.beginPath();
                                ctx.moveTo(botStartX, botStartY);
                                ctx.lineTo(botEndX, botEndY);
                                ctx.stroke();
                            }
                        }
                        ctx.restore();

                        
                        // Draw nodes for the five‑band road structure.  Each
                        // node contains separate start and end positions.
                        // Nodes may also be marked for highlighting when a
                        // road connection has been established.  When
                        // highlighted the marker is larger and rendered
                        // fully opaque; otherwise it is drawn smaller with
                        // partial transparency.
                        if (road.nodes) {
                            for (const node of road.nodes) {
                                // Determine colours for start and end markers.
                                const baseColour = node.color || '#ffffff';
                                // Helper to convert a hex colour to an rgba string with alpha.
                                const hexToRgba = (hex, alpha) => {
                                    const val = parseInt(hex.replace('#', ''), 16);
                                    const r = (val >> 16) & 0xff;
                                    const g = (val >> 8) & 0xff;
                                    const b = val & 0xff;
                                    return `rgba(${r},${g},${b},${alpha})`;
                                };
                            // Draw start marker if not hidden
                            if (!node.hideStart) {
                                const startColour = node.highlightStart ? baseColour : hexToRgba(baseColour, 0.35);
                                const startRadius = node.highlightStart ? 6 : 4;
                                ctx.save();
                                ctx.fillStyle = startColour;
                                ctx.beginPath();
                                ctx.arc(node.start.x, node.start.y, startRadius, 0, Math.PI * 2);
                                ctx.fill();
                                ctx.restore();
                            }
                            // Draw end marker if not hidden
                            if (!node.hideEnd) {
                                const endColour = node.highlightEnd ? baseColour : hexToRgba(baseColour, 0.35);
                                const endRadius = node.highlightEnd ? 6 : 4;
                                ctx.save();
                                ctx.fillStyle = endColour;
                                ctx.beginPath();
                                ctx.arc(node.end.x, node.end.y, endRadius, 0, Math.PI * 2);
                                ctx.fill();
                                ctx.restore();
                            }
                            }
                        }
                        // Draw bridging nodes if this road connects to a previous one.
                        if (road.bridgingNodes && Array.isArray(road.bridgingNodes)) {
                            if (!road.hideBridgingNodes) {
                                for (const bn of road.bridgingNodes) {
                                    ctx.save();
                                    ctx.fillStyle = bn.color || '#ffffff';
                                    ctx.beginPath();
                                    ctx.arc(bn.x, bn.y, 5, 0, Math.PI * 2);
                                    ctx.fill();
                                    ctx.restore();
                                }
                            }
                        }
                        // Draw crosswalks on this road for physical roads (not vehicle paths)
                        if (!road.isVehiclePath && typeof crosswalks !== 'undefined' && crosswalks.length > 0) {
                            for (const cw of crosswalks) {
                                if (cw.roadIndex !== ri) continue;
                                // Compute center of crosswalk
                                const t = cw.t;
                                const cx = sx + dx * t;
                                const cy = sy + dy * t;
                                // Parameters for crosswalk stripes
                                const stripeCount = 6;
                                const stripeLength = 30;
                                // Spacing across the entire road width (2*halfWidth) so stripes
                                // cover the full width between the boundaries.  Offset begins
                                // at -halfWidth and ends at +halfWidth.
                                const spacing = (road.halfWidth * 2) / (stripeCount + 1);
                                const thickness = spacing * 0.6;
                                for (let i = 1; i <= stripeCount; i++) {
                                    // Position along the normal (walkway direction)
                                    const offset = -road.halfWidth + i * spacing;
                                    const centerX = cx + nUnitX * offset;
                                    const centerY = cy + nUnitY * offset;
                                    const startX = centerX - dUnitX * (stripeLength / 2);
                                    const startY = centerY - dUnitY * (stripeLength / 2);
                                    const endX = centerX + dUnitX * (stripeLength / 2);
                                    const endY = centerY + dUnitY * (stripeLength / 2);
                                    ctx.save();
                                    ctx.strokeStyle = '#ffffff';
                                    ctx.lineWidth = thickness;
                                    ctx.setLineDash([]);
                                    ctx.beginPath();
                                    ctx.moveTo(startX, startY);
                                    ctx.lineTo(endX, endY);
                                    ctx.stroke();
                                    ctx.restore();
                                }

                                // Draw traffic light icon near this crosswalk.  The
                                // icon sits outside the road boundaries along the
                                // normal vector.  Colour and symbol depend on the
                                // current crosswalk state.  Skip if state is
                                // undefined to preserve legacy behaviour.
                                if (cw.state !== undefined) {
                                    const iconOffset = road.halfWidth + 15;
                                    const iconX = cx + nUnitX * iconOffset;
                                    const iconY = cy + nUnitY * iconOffset;
                                    const iconSize = 12;
                                    let iconColor = '#0000ff';
                                    let symbol = 'C';
                                    if (cw.state === 1) {
                                        iconColor = '#ffaa00';
                                        symbol = '!';
                                    } else if (cw.state === 2) {
                                        iconColor = '#00aa00';
                                        symbol = 'P';
                                    } else if (cw.state === 3) {
                                        // Pedestrian halt mode: vehicles stop; pedestrians on crosswalk finish crossing
                                        iconColor = '#ff00aa';
                                        symbol = 'H';
                                    }
                                    ctx.save();
                                    ctx.fillStyle = iconColor;
                                    ctx.strokeStyle = '#ffffff';
                                    ctx.lineWidth = 1;
                                    // Draw rounded rectangle background
                                    const r = 2;
                                    const x0 = iconX - iconSize / 2;
                                    const y0 = iconY - iconSize / 2;
                                    const w = iconSize;
                                    const h = iconSize;
                                    ctx.beginPath();
                                    ctx.moveTo(x0 + r, y0);
                                    ctx.lineTo(x0 + w - r, y0);
                                    ctx.quadraticCurveTo(x0 + w, y0, x0 + w, y0 + r);
                                    ctx.lineTo(x0 + w, y0 + h - r);
                                    ctx.quadraticCurveTo(x0 + w, y0 + h, x0 + w - r, y0 + h);
                                    ctx.lineTo(x0 + r, y0 + h);
                                    ctx.quadraticCurveTo(x0, y0 + h, x0, y0 + h - r);
                                    ctx.lineTo(x0, y0 + r);
                                    ctx.quadraticCurveTo(x0, y0, x0 + r, y0);
                                    ctx.closePath();
                                    ctx.fill();
                                    ctx.stroke();
                                    // Symbol
                                    ctx.fillStyle = '#ffffff';
                                    ctx.font = `${iconSize * 0.7}px sans-serif`;
                                    ctx.textAlign = 'center';
                                    ctx.textBaseline = 'middle';
                                    ctx.fillText(symbol, iconX, iconY + 1);
                                    ctx.restore();
                                }
                            }
                        }
                }

                ctx.restore();
            }
            
            // =================================================================
            // Draw vehicle path crosswalks
            // =================================================================
            if (typeof window !== 'undefined' && window.vehiclePathCrosswalks && window.vehiclePathCrosswalks.length > 0) {
                const vpOffsetX = (typeof window.viewOffsetX !== 'undefined') ? window.viewOffsetX : 0;
                const vpOffsetY = (typeof window.viewOffsetY !== 'undefined') ? window.viewOffsetY : 0;
                let vpCellSize = 40;
                if (typeof gridManager !== 'undefined' && gridManager) {
                    vpCellSize = gridManager.cellSize || vpCellSize;
                }
                
                for (const cw of window.vehiclePathCrosswalks) {
                    // Skip if not in current minimap region
                    if (typeof window.mapModeEnabled !== 'undefined' && window.mapModeEnabled) {
                        if (typeof window.activeMiniMapIndex !== 'undefined' && cw.mapIndex !== window.activeMiniMapIndex) {
                            continue;
                        }
                    }
                    
                    const cx = cw.x - vpOffsetX;
                    const cy = cw.y - vpOffsetY;
                    const rotation = cw.rotation || 0;
                    const cellsLong = cw.cellsLong || 5;
                    const cellsWide = cw.cellsWide || 4;
                    
                    // Dimensions in world units
                    const halfLength = (cellsLong * vpCellSize) / 2;
                    const halfWidth = (cellsWide * vpCellSize) / 2;
                    
                    ctx.save();
                    ctx.translate(cx, cy);
                    ctx.rotate(rotation);
                    
                    // Draw crosswalk stripes
                    const stripeCount = cellsLong;
                    const stripeSpacing = (cellsLong * vpCellSize) / (stripeCount + 1);
                    const stripeWidth = stripeSpacing * 0.6;
                    
                    ctx.strokeStyle = '#ffffff';
                    ctx.lineWidth = stripeWidth;
                    ctx.setLineDash([]);
                    
                    for (let i = 1; i <= stripeCount; i++) {
                        const xPos = -halfLength + i * stripeSpacing;
                        ctx.beginPath();
                        ctx.moveTo(xPos, -halfWidth);
                        ctx.lineTo(xPos, halfWidth);
                        ctx.stroke();
                    }
                    
                    // Draw border (subtle)
                    ctx.strokeStyle = 'rgba(255, 255, 100, 0.3)';
                    ctx.lineWidth = 2;
                    ctx.setLineDash([5, 5]);
                    ctx.strokeRect(-halfLength, -halfWidth, halfLength * 2, halfWidth * 2);
                    
                    ctx.restore();
                }
            }
            
            // =================================================================
            // Draw vehicle path crosswalk preview
            // =================================================================
            if (typeof window !== 'undefined' && window.vpCrosswalkPreview && window.vpCrosswalkPreview.active) {
                const preview = window.vpCrosswalkPreview;
                const pvOffsetX = (typeof window.viewOffsetX !== 'undefined') ? window.viewOffsetX : 0;
                const pvOffsetY = (typeof window.viewOffsetY !== 'undefined') ? window.viewOffsetY : 0;
                let pvCellSize = 40;
                if (typeof gridManager !== 'undefined' && gridManager) {
                    pvCellSize = gridManager.cellSize || pvCellSize;
                }
                
                const cx = preview.x - pvOffsetX;
                const cy = preview.y - pvOffsetY;
                const rotation = preview.rotation || 0;
                const cellsLong = preview.cellsLong || 5;
                const cellsWide = preview.cellsWide || 4;
                
                // Dimensions in world units
                const halfLength = (cellsLong * pvCellSize) / 2;
                const halfWidth = (cellsWide * pvCellSize) / 2;
                
                // Track how many paths are affected (declared outside save/restore)
                let affectedPathCount = 0;
                
                ctx.save();
                
                // Draw highlight for ALL vehicle paths that will be affected by this crosswalk
                if (typeof window.findAllVehiclePathsInCrosswalk === 'function' && typeof window.roads !== 'undefined') {
                    const affectedIndices = window.findAllVehiclePathsInCrosswalk(
                        preview.x, preview.y, rotation, cellsLong, cellsWide
                    );
                    affectedPathCount = affectedIndices.length;
                    
                    for (const pathIndex of affectedIndices) {
                        const road = window.roads[pathIndex];
                        if (!road || !road.start || !road.end) continue;
                        
                        const sx = road.start.x - pvOffsetX;
                        const sy = road.start.y - pvOffsetY;
                        const ex = road.end.x - pvOffsetX;
                        const ey = road.end.y - pvOffsetY;
                        
                        // Draw highlighted vehicle path
                        ctx.strokeStyle = '#ff00ff';
                        ctx.lineWidth = 8;
                        ctx.setLineDash([]);
                        ctx.globalAlpha = 0.4;
                        ctx.beginPath();
                        ctx.moveTo(sx, sy);
                        ctx.lineTo(ex, ey);
                        ctx.stroke();
                        
                        // Draw outline
                        ctx.strokeStyle = '#ff00ff';
                        ctx.lineWidth = 2;
                        ctx.globalAlpha = 1;
                        ctx.setLineDash([8, 4]);
                        ctx.beginPath();
                        ctx.moveTo(sx, sy);
                        ctx.lineTo(ex, ey);
                        ctx.stroke();
                    }
                } else if (typeof window.findNearestVehiclePath === 'function') {
                    // Fallback to old behavior
                    const nearestVP = window.findNearestVehiclePath(preview.x, preview.y);
                    if (nearestVP && nearestVP.road && nearestVP.road.start && nearestVP.road.end) {
                        affectedPathCount = 1;
                        const road = nearestVP.road;
                        const sx = road.start.x - pvOffsetX;
                        const sy = road.start.y - pvOffsetY;
                        const ex = road.end.x - pvOffsetX;
                        const ey = road.end.y - pvOffsetY;
                        
                        // Draw highlighted vehicle path
                        ctx.strokeStyle = '#ff00ff';
                        ctx.lineWidth = 8;
                        ctx.setLineDash([]);
                        ctx.globalAlpha = 0.4;
                        ctx.beginPath();
                        ctx.moveTo(sx, sy);
                        ctx.lineTo(ex, ey);
                        ctx.stroke();
                        
                        // Draw outline
                        ctx.strokeStyle = '#ff00ff';
                        ctx.lineWidth = 2;
                        ctx.globalAlpha = 1;
                        ctx.setLineDash([8, 4]);
                        ctx.beginPath();
                        ctx.moveTo(sx, sy);
                        ctx.lineTo(ex, ey);
                        ctx.stroke();
                    }
                }
                
                ctx.setLineDash([]);
                ctx.translate(cx, cy);
                ctx.rotate(rotation);
                ctx.globalAlpha = 0.5;
                
                // Draw preview background
                ctx.fillStyle = 'rgba(255, 255, 0, 0.2)';
                ctx.fillRect(-halfLength, -halfWidth, halfLength * 2, halfWidth * 2);
                
                // Draw preview stripes
                const stripeCount = cellsLong;
                const stripeSpacing = (cellsLong * pvCellSize) / (stripeCount + 1);
                const stripeWidth = stripeSpacing * 0.6;
                
                ctx.strokeStyle = '#ffffff';
                ctx.lineWidth = stripeWidth;
                ctx.setLineDash([]);
                
                for (let i = 1; i <= stripeCount; i++) {
                    const xPos = -halfLength + i * stripeSpacing;
                    ctx.beginPath();
                    ctx.moveTo(xPos, -halfWidth);
                    ctx.lineTo(xPos, halfWidth);
                    ctx.stroke();
                }
                
                // Draw preview border
                ctx.strokeStyle = '#ffff00';
                ctx.lineWidth = 2;
                ctx.setLineDash([5, 5]);
                ctx.strokeRect(-halfLength, -halfWidth, halfLength * 2, halfWidth * 2);
                
                ctx.restore();
                
                // Draw dimension label (not rotated, always readable)
                ctx.save();
                ctx.fillStyle = '#ffff00';
                ctx.font = 'bold 12px sans-serif';
                ctx.textAlign = 'center';
                ctx.globalAlpha = 0.9;
                const pathText = affectedPathCount > 0 ? ` (${affectedPathCount} path${affectedPathCount > 1 ? 's' : ''})` : ' (no paths)';
                ctx.fillText(`${cellsLong} × ${cellsWide} cells${pathText}`, cx, cy + halfWidth + 18);
                ctx.font = '10px sans-serif';
                ctx.fillStyle = '#aaaaaa';
                ctx.fillText('← → length  ↑ ↓ width  scroll: rotate', cx, cy + halfWidth + 32);
                ctx.restore();
            }
            
            // =================================================================
            // Draw building preview (5x7 dark neon blue block with direction arrow)
            // =================================================================
            if (typeof window !== 'undefined' && window.buildingPreview && window.buildingPreview.active && window.mouseInCanvas !== false) {
                const preview = window.buildingPreview;
                const bpOffsetX = (typeof window.viewOffsetX !== 'undefined') ? window.viewOffsetX : 0;
                const bpOffsetY = (typeof window.viewOffsetY !== 'undefined') ? window.viewOffsetY : 0;
                let bpCellSize = 40;
                if (typeof gridManager !== 'undefined' && gridManager) {
                    bpCellSize = gridManager.cellSize || bpCellSize;
                }
                
                const cx = preview.x - bpOffsetX;
                const cy = preview.y - bpOffsetY;
                const cellsX = preview.cellsX || 5;
                const cellsY = preview.cellsY || 7;
                const rotation = preview.rotation || 0;
                
                // Dimensions in world units
                const halfWidth = (cellsX * bpCellSize) / 2;
                const halfHeight = (cellsY * bpCellSize) / 2;
                
                ctx.save();
                ctx.translate(cx, cy);
                ctx.globalAlpha = 0.6;
                
                // Draw building preview background (dark neon blue)
                ctx.fillStyle = '#1a3a5c';
                ctx.fillRect(-halfWidth, -halfHeight, halfWidth * 2, halfHeight * 2);
                
                // Draw grid pattern
                ctx.strokeStyle = '#2a5a8c';
                ctx.lineWidth = 1;
                for (let gx = 0; gx <= cellsX; gx++) {
                    const xPos = -halfWidth + gx * bpCellSize;
                    ctx.beginPath();
                    ctx.moveTo(xPos, -halfHeight);
                    ctx.lineTo(xPos, halfHeight);
                    ctx.stroke();
                }
                for (let gy = 0; gy <= cellsY; gy++) {
                    const yPos = -halfHeight + gy * bpCellSize;
                    ctx.beginPath();
                    ctx.moveTo(-halfWidth, yPos);
                    ctx.lineTo(halfWidth, yPos);
                    ctx.stroke();
                }
                
                // Draw preview border (bright neon blue)
                ctx.strokeStyle = '#00aaff';
                ctx.lineWidth = 3;
                ctx.setLineDash([8, 4]);
                ctx.strokeRect(-halfWidth, -halfHeight, halfWidth * 2, halfHeight * 2);
                
                // Draw direction arrow
                ctx.setLineDash([]);
                ctx.save();
                ctx.rotate(rotation * Math.PI / 180);
                const arrowSize = Math.min(halfWidth, halfHeight) * 0.6;
                ctx.fillStyle = '#00ddff';
                ctx.strokeStyle = '#00ddff';
                ctx.lineWidth = 3;
                ctx.beginPath();
                ctx.moveTo(0, -arrowSize);  // Arrow tip (pointing up at 0°)
                ctx.lineTo(-arrowSize * 0.5, arrowSize * 0.3);
                ctx.lineTo(0, 0);
                ctx.lineTo(arrowSize * 0.5, arrowSize * 0.3);
                ctx.closePath();
                ctx.fill();
                ctx.restore();
                
                // Draw label with rotation
                ctx.fillStyle = '#00ddff';
                ctx.font = 'bold 12px sans-serif';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'bottom';
                ctx.fillText(`${rotation}°`, 0, halfHeight - 5);
                
                ctx.restore();
            }
            
            // =================================================================
            // Draw decor preview (3x3 dark neon green block with direction arrow)
            // =================================================================
            if (typeof window !== 'undefined' && window.decorPreview && window.decorPreview.active && window.mouseInCanvas !== false) {
                const preview = window.decorPreview;
                const dpOffsetX = (typeof window.viewOffsetX !== 'undefined') ? window.viewOffsetX : 0;
                const dpOffsetY = (typeof window.viewOffsetY !== 'undefined') ? window.viewOffsetY : 0;
                let dpCellSize = 40;
                if (typeof gridManager !== 'undefined' && gridManager) {
                    dpCellSize = gridManager.cellSize || dpCellSize;
                }
                
                const cx = preview.x - dpOffsetX;
                const cy = preview.y - dpOffsetY;
                const cellsX = preview.cellsX || 3;
                const cellsY = preview.cellsY || 3;
                const rotation = preview.rotation || 0;
                
                // Dimensions in world units
                const halfWidth = (cellsX * dpCellSize) / 2;
                const halfHeight = (cellsY * dpCellSize) / 2;
                
                ctx.save();
                ctx.translate(cx, cy);
                ctx.globalAlpha = 0.6;
                
                // Draw decor preview background (dark neon green)
                ctx.fillStyle = '#1a4d2e';
                ctx.fillRect(-halfWidth, -halfHeight, halfWidth * 2, halfHeight * 2);
                
                // Draw grid pattern
                ctx.strokeStyle = '#2a6d4e';
                ctx.lineWidth = 1;
                for (let gx = 0; gx <= cellsX; gx++) {
                    const xPos = -halfWidth + gx * dpCellSize;
                    ctx.beginPath();
                    ctx.moveTo(xPos, -halfHeight);
                    ctx.lineTo(xPos, halfHeight);
                    ctx.stroke();
                }
                for (let gy = 0; gy <= cellsY; gy++) {
                    const yPos = -halfHeight + gy * dpCellSize;
                    ctx.beginPath();
                    ctx.moveTo(-halfWidth, yPos);
                    ctx.lineTo(halfWidth, yPos);
                    ctx.stroke();
                }
                
                // Draw preview border (bright neon green)
                ctx.strokeStyle = '#00ff88';
                ctx.lineWidth = 3;
                ctx.setLineDash([8, 4]);
                ctx.strokeRect(-halfWidth, -halfHeight, halfWidth * 2, halfHeight * 2);
                
                // Draw direction arrow
                ctx.setLineDash([]);
                ctx.save();
                ctx.rotate(rotation * Math.PI / 180);
                const arrowSize = Math.min(halfWidth, halfHeight) * 0.5;
                ctx.fillStyle = '#00ffaa';
                ctx.strokeStyle = '#00ffaa';
                ctx.lineWidth = 2;
                ctx.beginPath();
                ctx.moveTo(0, -arrowSize);  // Arrow tip (pointing up at 0°)
                ctx.lineTo(-arrowSize * 0.5, arrowSize * 0.3);
                ctx.lineTo(0, 0);
                ctx.lineTo(arrowSize * 0.5, arrowSize * 0.3);
                ctx.closePath();
                ctx.fill();
                ctx.restore();
                
                // Draw label with rotation
                ctx.fillStyle = '#00ffaa';
                ctx.font = 'bold 10px sans-serif';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'bottom';
                ctx.fillText(`${rotation}°`, 0, halfHeight - 3);
                
                ctx.restore();
            }
            
            // =================================================================
            // Draw streetlight preview (1x1 dark yellow block with direction arrow)
            // =================================================================
            if (typeof window !== 'undefined' && window.streetlightPreview && window.streetlightPreview.active && window.mouseInCanvas !== false) {
                const preview = window.streetlightPreview;
                const slOffsetX = (typeof window.viewOffsetX !== 'undefined') ? window.viewOffsetX : 0;
                const slOffsetY = (typeof window.viewOffsetY !== 'undefined') ? window.viewOffsetY : 0;
                let slCellSize = 40;
                if (typeof gridManager !== 'undefined' && gridManager) {
                    slCellSize = gridManager.cellSize || slCellSize;
                }
                
                const cx = preview.x - slOffsetX;
                const cy = preview.y - slOffsetY;
                const rotation = preview.rotation || 0;
                
                // Dimensions in world units (1x1 cell)
                const halfSize = slCellSize / 2;
                
                ctx.save();
                ctx.translate(cx, cy);
                ctx.globalAlpha = 0.6;
                
                // Draw streetlight preview background (dark yellow)
                ctx.fillStyle = '#4d4d1a';
                ctx.fillRect(-halfSize, -halfSize, slCellSize, slCellSize);
                
                // Draw preview border (bright yellow)
                ctx.strokeStyle = '#ffdd00';
                ctx.lineWidth = 3;
                ctx.setLineDash([8, 4]);
                ctx.strokeRect(-halfSize, -halfSize, slCellSize, slCellSize);
                
                // Draw direction arrow
                ctx.setLineDash([]);
                ctx.save();
                ctx.rotate(rotation * Math.PI / 180);
                const arrowSize = halfSize * 0.6;
                ctx.fillStyle = '#ffee44';
                ctx.strokeStyle = '#ffee44';
                ctx.lineWidth = 2;
                ctx.beginPath();
                ctx.moveTo(0, -arrowSize);  // Arrow tip (pointing up at 0°)
                ctx.lineTo(-arrowSize * 0.5, arrowSize * 0.3);
                ctx.lineTo(0, 0);
                ctx.lineTo(arrowSize * 0.5, arrowSize * 0.3);
                ctx.closePath();
                ctx.fill();
                ctx.restore();
                
                // Draw label with rotation
                ctx.fillStyle = '#ffee44';
                ctx.font = 'bold 10px sans-serif';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'bottom';
                ctx.fillText(`${rotation}°`, 0, halfSize - 3);
                
                ctx.restore();
            }
            
            // =================================================================
            // Draw traffic lights for vehicle path crosswalks
            // =================================================================
            if (typeof window !== 'undefined' && window.vpTrafficLights && window.vpTrafficLights.length > 0) {
                const tlOffsetX = (typeof window.viewOffsetX !== 'undefined') ? window.viewOffsetX : 0;
                const tlOffsetY = (typeof window.viewOffsetY !== 'undefined') ? window.viewOffsetY : 0;
                
                for (const tl of window.vpTrafficLights) {
                    // Skip if not in current minimap region
                    if (typeof window.mapModeEnabled !== 'undefined' && window.mapModeEnabled) {
                        if (typeof window.activeMiniMapIndex !== 'undefined' && tl.mapIndex !== window.activeMiniMapIndex) {
                            continue;
                        }
                    }
                    
                    const tlX = tl.x - tlOffsetX;
                    const tlY = tl.y - tlOffsetY;
                    const iconSize = 20;
                    
                    // Determine color and symbol based on state
                    let iconColor = '#0000ff';  // Blue - car mode
                    let symbol = 'C';
                    if (tl.state === 1) {
                        iconColor = '#ffaa00';  // Yellow - slowdown
                        symbol = '!';
                    } else if (tl.state === 2) {
                        iconColor = '#00aa00';  // Green - pedestrian mode
                        symbol = 'P';
                    } else if (tl.state === 3) {
                        iconColor = '#ff00aa';  // Pink - halt mode
                        symbol = 'H';
                    }
                    
                    ctx.save();
                    ctx.fillStyle = iconColor;
                    ctx.strokeStyle = '#ffffff';
                    ctx.lineWidth = 2;
                    
                    // Draw rounded rectangle background
                    const r = 4;
                    const x0 = tlX - iconSize / 2;
                    const y0 = tlY - iconSize / 2;
                    const w = iconSize;
                    const h = iconSize;
                    ctx.beginPath();
                    ctx.moveTo(x0 + r, y0);
                    ctx.lineTo(x0 + w - r, y0);
                    ctx.quadraticCurveTo(x0 + w, y0, x0 + w, y0 + r);
                    ctx.lineTo(x0 + w, y0 + h - r);
                    ctx.quadraticCurveTo(x0 + w, y0 + h, x0 + w - r, y0 + h);
                    ctx.lineTo(x0 + r, y0 + h);
                    ctx.quadraticCurveTo(x0, y0 + h, x0, y0 + h - r);
                    ctx.lineTo(x0, y0 + r);
                    ctx.quadraticCurveTo(x0, y0, x0 + r, y0);
                    ctx.closePath();
                    ctx.fill();
                    ctx.stroke();
                    
                    // Draw symbol
                    ctx.fillStyle = '#ffffff';
                    ctx.font = `bold ${iconSize * 0.6}px sans-serif`;
                    ctx.textAlign = 'center';
                    ctx.textBaseline = 'middle';
                    ctx.fillText(symbol, tlX, tlY + 1);
                    
                    ctx.restore();
                }
            }
            
            // =================================================================
            // Draw traffic light preview with highlights
            // =================================================================
            if (typeof window !== 'undefined' && window.trafficLightPreview && window.trafficLightPreview.active) {
                const preview = window.trafficLightPreview;
                const tlpOffsetX = (typeof window.viewOffsetX !== 'undefined') ? window.viewOffsetX : 0;
                const tlpOffsetY = (typeof window.viewOffsetY !== 'undefined') ? window.viewOffsetY : 0;
                
                const tlX = preview.x - tlpOffsetX;
                const tlY = preview.y - tlpOffsetY;
                const iconSize = 20;
                
                // Get highlight info for nearest crosswalk and vehicle path
                let highlightInfo = null;
                if (typeof window.getTrafficLightHighlightInfo === 'function') {
                    highlightInfo = window.getTrafficLightHighlightInfo(preview.x, preview.y);
                }
                
                ctx.save();
                
                // Draw highlight for nearest crosswalk
                if (highlightInfo && highlightInfo.nearestCrosswalk) {
                    const cw = highlightInfo.nearestCrosswalk;
                    const cwX = cw.worldX - tlpOffsetX;
                    const cwY = cw.worldY - tlpOffsetY;
                    
                    // Draw pulsing highlight circle around crosswalk
                    ctx.strokeStyle = '#00ffff';
                    ctx.lineWidth = 3;
                    ctx.setLineDash([8, 4]);
                    ctx.beginPath();
                    ctx.arc(cwX, cwY, 40, 0, Math.PI * 2);
                    ctx.stroke();
                    
                    // Draw connecting line from traffic light to crosswalk
                    ctx.strokeStyle = 'rgba(0, 255, 255, 0.5)';
                    ctx.lineWidth = 2;
                    ctx.beginPath();
                    ctx.moveTo(tlX, tlY);
                    ctx.lineTo(cwX, cwY);
                    ctx.stroke();
                    
                    // Label
                    ctx.fillStyle = '#00ffff';
                    ctx.font = 'bold 10px sans-serif';
                    ctx.textAlign = 'center';
                    ctx.fillText('CROSSWALK', cwX, cwY - 50);
                }
                
                // Draw highlight for nearest vehicle path
                if (highlightInfo && highlightInfo.nearestVehiclePath) {
                    const vp = highlightInfo.nearestVehiclePath;
                    const road = vp.road;
                    if (road && road.start && road.end) {
                        const sx = road.start.x - tlpOffsetX;
                        const sy = road.start.y - tlpOffsetY;
                        const ex = road.end.x - tlpOffsetX;
                        const ey = road.end.y - tlpOffsetY;
                        
                        // Draw highlighted vehicle path
                        ctx.strokeStyle = '#ff00ff';
                        ctx.lineWidth = 8;
                        ctx.setLineDash([]);
                        ctx.globalAlpha = 0.4;
                        ctx.beginPath();
                        ctx.moveTo(sx, sy);
                        ctx.lineTo(ex, ey);
                        ctx.stroke();
                        
                        // Draw outline
                        ctx.strokeStyle = '#ff00ff';
                        ctx.lineWidth = 2;
                        ctx.globalAlpha = 1;
                        ctx.setLineDash([8, 4]);
                        ctx.beginPath();
                        ctx.moveTo(sx, sy);
                        ctx.lineTo(ex, ey);
                        ctx.stroke();
                        
                        // Label at midpoint
                        const midX = (sx + ex) / 2;
                        const midY = (sy + ey) / 2;
                        ctx.fillStyle = '#ff00ff';
                        ctx.font = 'bold 10px sans-serif';
                        ctx.textAlign = 'center';
                        ctx.fillText('VEHICLE PATH', midX, midY - 15);
                    }
                }
                
                ctx.setLineDash([]);
                ctx.globalAlpha = 0.6;
                
                // Draw traffic light preview icon (always green since always valid)
                ctx.fillStyle = '#00aa00';
                ctx.strokeStyle = '#ffffff';
                ctx.lineWidth = 2;
                
                // Draw rounded rectangle background
                const r = 4;
                const x0 = tlX - iconSize / 2;
                const y0 = tlY - iconSize / 2;
                const w = iconSize;
                const h = iconSize;
                ctx.beginPath();
                ctx.moveTo(x0 + r, y0);
                ctx.lineTo(x0 + w - r, y0);
                ctx.quadraticCurveTo(x0 + w, y0, x0 + w, y0 + r);
                ctx.lineTo(x0 + w, y0 + h - r);
                ctx.quadraticCurveTo(x0 + w, y0 + h, x0 + w - r, y0 + h);
                ctx.lineTo(x0 + r, y0 + h);
                ctx.quadraticCurveTo(x0, y0 + h, x0, y0 + h - r);
                ctx.lineTo(x0, y0 + r);
                ctx.quadraticCurveTo(x0, y0, x0 + r, y0);
                ctx.closePath();
                ctx.fill();
                ctx.stroke();
                
                // Draw symbol
                ctx.fillStyle = '#ffffff';
                ctx.font = `bold ${iconSize * 0.6}px sans-serif`;
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText('TL', tlX, tlY + 1);
                
                ctx.restore();
            }
            
            // Draw programmatic vehicle preview arrow after all world objects and other previews.
            // At this stage the context is not translated, so convert world
            // coordinates to screen space by subtracting the current view
            // offsets.  The preview arrow is drawn above all other
            // renderings so that it remains visible even when roads or
            // agents overlap.  Only draw when a complete start and end
            // coordinate have been specified and the values are within
            // bounds.
            if (typeof window !== 'undefined' && window.programmaticVehiclePreviewArrow) {
                const arrow = window.programmaticVehiclePreviewArrow;
                // Determine current view offsets
                const offsetXArrow = (typeof window !== 'undefined' && window.viewOffsetX) ? window.viewOffsetX : 0;
                const offsetYArrow = (typeof window !== 'undefined' && window.viewOffsetY) ? window.viewOffsetY : 0;
                // Convert world positions to canvas coordinates
                const sxCanvas = arrow.sx - offsetXArrow;
                const syCanvas = arrow.sy - offsetYArrow;
                const exCanvas = arrow.ex - offsetXArrow;
                const eyCanvas = arrow.ey - offsetYArrow;
                // Compute arrow head parameters.  Base sizes on grid cell size if available
                let cs = 40;
                if (typeof gridManager !== 'undefined' && gridManager) {
                    cs = gridManager.cellSize || cs;
                }
                const dxA = exCanvas - sxCanvas;
                const dyA = eyCanvas - syCanvas;
                const lenA = Math.hypot(dxA, dyA);
                ctx.save();
                ctx.strokeStyle = 'rgba(255, 255, 255, 0.8)';
                ctx.fillStyle   = 'rgba(255, 255, 255, 0.8)';
                ctx.lineWidth = 3;
                // Draw shaft
                ctx.beginPath();
                ctx.moveTo(sxCanvas, syCanvas);
                ctx.lineTo(exCanvas, eyCanvas);
                ctx.stroke();
                if (lenA > 0.0001) {
                    // Normalised direction
                    const ux = dxA / lenA;
                    const uy = dyA / lenA;
                    const headLength = cs * 0.5;
                    const headWidth  = cs * 0.25;
                    // Base of arrow head
                    const baseX = exCanvas - ux * headLength;
                    const baseY = eyCanvas - uy * headLength;
                    // Perpendicular vector
                    const px = -uy;
                    const py = ux;
                    const leftX  = baseX + px * headWidth;
                    const leftY  = baseY + py * headWidth;
                    const rightX = baseX - px * headWidth;
                    const rightY = baseY - py * headWidth;
                    ctx.beginPath();
                    ctx.moveTo(exCanvas, eyCanvas);
                    ctx.lineTo(leftX, leftY);
                    ctx.lineTo(rightX, rightY);
                    ctx.closePath();
                    ctx.fill();
                }
                ctx.restore();
            }

            // Draw preview wall if drawing
            if (previewWall) {
                ctx.save();
                ctx.strokeStyle = 'rgba(255, 255, 255, 0.5)';
                ctx.lineWidth = 3;
                ctx.setLineDash([5, 5]);
                ctx.beginPath();
                ctx.moveTo(previewWall.x1, previewWall.y1);
                ctx.lineTo(previewWall.x2, previewWall.y2);
                ctx.stroke();
                ctx.restore();
            }
            
            // Restore translation to remove the world-offset transform before
            // drawing UI preview elements. When map mode is enabled we call
            // ctx.save() and ctx.translate(-offsetX, -offsetY) above to pan
            // the world into the visible region. However the original code
            // never called ctx.restore() after drawing world objects, so the
            // translation would accumulate on every frame. This caused the
            // clear-fill at the start of render() and all subsequent drawing
            // operations to be applied to the wrong coordinates, eventually
            // shifting the entire scene off-screen and leaving the canvas
            // blank when switching minimap cells. By restoring the context
            // here, we ensure that preview rectangles, selection boxes and
            // other screen-space annotations are drawn in the correct
            // coordinate system, and that the translation does not persist
            // into the next frame.
            ctx.restore();

            // Draw preview rectangle if drawing
            if (previewRectangle) {
                ctx.save();
                ctx.strokeStyle = 'rgba(255, 255, 255, 0.5)';
                ctx.fillStyle = 'rgba(255, 255, 255, 0.1)';
                ctx.lineWidth = 3;
                ctx.setLineDash([5, 5]);
                
                const x = Math.min(previewRectangle.x1, previewRectangle.x2);
                const y = Math.min(previewRectangle.y1, previewRectangle.y2);
                const width = Math.abs(previewRectangle.x2 - previewRectangle.x1);
                const height = Math.abs(previewRectangle.y2 - previewRectangle.y1);
                
                ctx.fillRect(x, y, width, height);
                ctx.strokeRect(x, y, width, height);
                ctx.restore();
            }

            // Draw preview road if drawing
            if (typeof previewRoad !== 'undefined' && previewRoad) {
                // Local coordinates: compute direction and normal
                const dx = previewRoad.x2 - previewRoad.x1;
                const dy = previewRoad.y2 - previewRoad.y1;
                const len = Math.hypot(dx, dy);
                if (len > 1e-3) {
                    const dUnitX = dx / len;
                    const dUnitY = dy / len;
                    const nUnitX = -dUnitY;
                    const nUnitY = dUnitX;
                    const halfWidth = 40 / 2;
                    const laneOffset = halfWidth / 2;
                    // Compute boundary endpoints in local coordinates
                    const sx = previewRoad.x1;
                    const sy = previewRoad.y1;
                    const ex = previewRoad.x2;
                    const ey = previewRoad.y2;
                    const b1sX = sx + nUnitX * halfWidth;
                    const b1sY = sy + nUnitY * halfWidth;
                    const b1eX = ex + nUnitX * halfWidth;
                    const b1eY = ey + nUnitY * halfWidth;
                    const b2sX = sx - nUnitX * halfWidth;
                    const b2sY = sy - nUnitY * halfWidth;
                    const b2eX = ex - nUnitX * halfWidth;
                    const b2eY = ey - nUnitY * halfWidth;
                    // Draw boundaries
                    ctx.save();
                    ctx.strokeStyle = 'rgba(255, 255, 255, 0.5)';
                    ctx.lineWidth = 3;
                    ctx.setLineDash([]);
                    ctx.beginPath();
                    ctx.moveTo(b1sX, b1sY);
                    ctx.lineTo(b1eX, b1eY);
                    ctx.stroke();
                    ctx.beginPath();
                    ctx.moveTo(b2sX, b2sY);
                    ctx.lineTo(b2eX, b2eY);
                    ctx.stroke();
                    // Draw dashed center line
                    ctx.strokeStyle = 'rgba(136, 136, 136, 0.7)';
                    ctx.lineWidth = 2;
                    ctx.setLineDash([10, 10]);
                    ctx.beginPath();
                    ctx.moveTo(sx, sy);
                    ctx.lineTo(ex, ey);
                    ctx.stroke();
                    // Draw green lane guides
                    ctx.setLineDash([]);
                    ctx.strokeStyle = 'rgba(0, 255, 0, 0.7)';
                    ctx.lineWidth = 2;
                    const topStartX = sx + nUnitX * laneOffset;
                    const topStartY = sy + nUnitY * laneOffset;
                    const topEndX   = ex + nUnitX * laneOffset;
                    const topEndY   = ey + nUnitY * laneOffset;
                    ctx.beginPath();
                    ctx.moveTo(topStartX, topStartY);
                    ctx.lineTo(topEndX, topEndY);
                    ctx.stroke();
                    const botStartX = sx - nUnitX * laneOffset;
                    const botStartY = sy - nUnitY * laneOffset;
                    const botEndX   = ex - nUnitX * laneOffset;
                    const botEndY   = ey - nUnitY * laneOffset;
                    ctx.beginPath();
                    ctx.moveTo(botStartX, botStartY);
                    ctx.lineTo(botEndX, botEndY);
                    ctx.stroke();
                    ctx.restore();
                }
            }

            // Draw preview vehicle path if drawing.  Unlike roads,
            // vehicle paths omit boundaries and the dashed centre
            // line.  Only the two green lane guidance lines are
            // rendered using the same lane spacing as roads.  The
            // preview uses screen coordinates directly because the
            // global conversion is applied when the path is
            // finalised on mouseup.
            if (typeof previewVehiclePath !== 'undefined' && previewVehiclePath) {
                const dx = previewVehiclePath.x2 - previewVehiclePath.x1;
                const dy = previewVehiclePath.y2 - previewVehiclePath.y1;
                const len = Math.hypot(dx, dy);
                if (len > 1e-3) {
                    const dUnitX = dx / len;
                    const dUnitY = dy / len;
                    const nUnitX = -dUnitY;
                    const nUnitY = dUnitX;
                    // For vehicle paths we draw a single centre line.
                    const sx = previewVehiclePath.x1;
                    const sy = previewVehiclePath.y1;
                    const ex = previewVehiclePath.x2;
                    const ey = previewVehiclePath.y2;
                    ctx.save();
                    ctx.strokeStyle = 'rgba(0, 255, 0, 0.7)';
                    ctx.lineWidth = 2;
                    ctx.setLineDash([]);
                    ctx.beginPath();
                    ctx.moveTo(sx, sy);
                    ctx.lineTo(ex, ey);
                    ctx.stroke();
                    ctx.restore();
                }
            }
            
            // Draw pen path preview if drawing
            if (isPenDrawing && penPath.length > 1) {
                ctx.save();
                ctx.strokeStyle = 'rgba(255, 255, 255, 0.7)';
                ctx.lineWidth = 3;
                ctx.setLineDash([3, 3]);
                ctx.beginPath();
                ctx.moveTo(penPath[0].x, penPath[0].y);
                for (let i = 1; i < penPath.length; i++) {
                    ctx.lineTo(penPath[i].x, penPath[i].y);
                }
                ctx.stroke();
                ctx.restore();
            }
            
            // Draw eraser preview if in eraser mode and mouse is in canvas
            if ((currentMode === 'eraser' || currentMode === 'eraseRepulsion') && mouseInCanvas) {
                ctx.save();
                // Use different colours for the repulsion eraser to
                // distinguish it from the geometry eraser.  The
                // geometry eraser uses yellow; the repulsion eraser uses
                // cyan.  When currentMode is 'eraser' we fall back to
                // yellow.
                if (currentMode === 'eraseRepulsion') {
                    ctx.strokeStyle = 'rgba(0, 255, 255, 0.8)';
                    ctx.fillStyle = 'rgba(0, 255, 255, 0.2)';
                } else {
                    ctx.strokeStyle = 'rgba(255, 255, 0, 0.8)';
                    ctx.fillStyle = 'rgba(255, 255, 0, 0.2)';
                }
                ctx.lineWidth = 2;
                ctx.setLineDash([3, 3]);
                ctx.beginPath();
                ctx.arc(mouseX, mouseY, eraserRadius, 0, Math.PI * 2);
                ctx.fill();
                ctx.stroke();
                ctx.restore();
            }
            
            // Draw door preview if in door mode and mouse is in canvas
            if (currentMode === 'door' && mouseInCanvas) {
                ctx.save();
                ctx.strokeStyle = 'rgba(0, 255, 255, 0.8)'; // Teal color
                ctx.fillStyle = 'rgba(0, 255, 255, 0.2)';
                ctx.lineWidth = 2;
                ctx.setLineDash([3, 3]);
                ctx.beginPath();
                ctx.arc(mouseX, mouseY, eraserRadius, 0, Math.PI * 2);
                ctx.fill();
                ctx.stroke();
                ctx.restore();
            }
            
            // Draw selection rectangle if selecting
            if (previewSelection) {
                ctx.save();
                ctx.strokeStyle = '#ffff00'; // Yellow
                ctx.fillStyle = 'rgba(255, 255, 0, 0.2)'; // Semi-transparent yellow
                ctx.lineWidth = 2;
                ctx.setLineDash([5, 5]); // Dashed line
                ctx.strokeRect(previewSelection.x, previewSelection.y, previewSelection.width, previewSelection.height);
                ctx.fillRect(previewSelection.x, previewSelection.y, previewSelection.width, previewSelection.height);
                ctx.setLineDash([]); // Reset dash
                ctx.restore();
            }

            // Draw coordinate axis ticks when minimap mode is enabled
            // Ticks are drawn on EXTERNAL canvases outside the main simulation canvas
            if (typeof window !== 'undefined' && window.mapModeEnabled) {
                const idx = (typeof window.activeMiniMapIndex === 'number') ? window.activeMiniMapIndex : 0;
                const cols = (typeof window.minimapCols === 'number' && window.minimapCols > 0) ? window.minimapCols : 1;
                const colIdx = idx % cols;
                const rowIdx = Math.floor(idx / cols);
                const regionW = canvas.width;
                const regionH = canvas.height;
                const worldOffsetX = colIdx * regionW;
                const worldOffsetY = rowIdx * regionH;
                
                // Show tick canvases and label
                const xTickCanvas = document.getElementById('xTickCanvas');
                const yTickCanvas = document.getElementById('yTickCanvas');
                const canvasLabel = document.getElementById('canvasLabel');
                
                if (xTickCanvas) {
                    xTickCanvas.style.display = 'block';
                    xTickCanvas.width = canvas.width;
                    const xCtx = xTickCanvas.getContext('2d');
                    xCtx.clearRect(0, 0, xTickCanvas.width, xTickCanvas.height);
                    xCtx.fillStyle = '#ffffff';
                    xCtx.strokeStyle = '#ffffff';
                    xCtx.font = '11px monospace';
                    xCtx.textBaseline = 'top';
                    
                    const tickSpacing = 100;
                    const tickHeight = 8;
                    for (let screenX = 0; screenX <= canvas.width; screenX += tickSpacing) {
                        const worldX = worldOffsetX + screenX;
                        // Draw tick mark pointing down
                        xCtx.beginPath();
                        xCtx.moveTo(screenX, xTickCanvas.height);
                        xCtx.lineTo(screenX, xTickCanvas.height - tickHeight);
                        xCtx.stroke();
                        // Draw coordinate label - adjust alignment for edge cases
                        if (screenX === 0) {
                            xCtx.textAlign = 'left';
                        } else if (screenX >= canvas.width - 10) {
                            xCtx.textAlign = 'right';
                        } else {
                            xCtx.textAlign = 'center';
                        }
                        xCtx.fillText(worldX.toString(), screenX, 2);
                    }
                }
                
                if (yTickCanvas) {
                    yTickCanvas.style.display = 'block';
                    yTickCanvas.height = canvas.height;
                    const yCtx = yTickCanvas.getContext('2d');
                    yCtx.clearRect(0, 0, yTickCanvas.width, yTickCanvas.height);
                    yCtx.fillStyle = '#ffffff';
                    yCtx.strokeStyle = '#ffffff';
                    yCtx.font = '11px monospace';
                    yCtx.textAlign = 'right';
                    
                    const tickSpacing = 100;
                    const tickHeight = 8;
                    for (let screenY = 0; screenY <= canvas.height; screenY += tickSpacing) {
                        const worldY = worldOffsetY + screenY;
                        // Draw tick mark pointing right
                        yCtx.beginPath();
                        yCtx.moveTo(yTickCanvas.width, screenY);
                        yCtx.lineTo(yTickCanvas.width - tickHeight, screenY);
                        yCtx.stroke();
                        // Draw coordinate label - adjust baseline for edge cases
                        if (screenY === 0) {
                            yCtx.textBaseline = 'top';
                        } else if (screenY >= canvas.height - 10) {
                            yCtx.textBaseline = 'bottom';
                        } else {
                            yCtx.textBaseline = 'middle';
                        }
                        yCtx.fillText(worldY.toString(), yTickCanvas.width - tickHeight - 3, screenY);
                    }
                }
                
                if (canvasLabel) {
                    canvasLabel.style.display = 'block';
                    canvasLabel.textContent = `Canvas ${idx} (${worldOffsetX}, ${worldOffsetY})`;
                }
            } else {
                // Hide tick canvases when minimap mode is disabled
                const xTickCanvas = document.getElementById('xTickCanvas');
                const yTickCanvas = document.getElementById('yTickCanvas');
                const canvasLabel = document.getElementById('canvasLabel');
                if (xTickCanvas) xTickCanvas.style.display = 'none';
                if (yTickCanvas) yTickCanvas.style.display = 'none';
                if (canvasLabel) canvasLabel.style.display = 'none';
            }

            // After finishing rendering the main canvas, update the minimap thumbnails.
            // The renderMinimaps function (defined in canvas.js) will draw scaled
            // previews of each sub-region. Only call it if it exists to avoid
            // errors during early loading.
            if (typeof renderMinimaps === 'function') {
                try {
                    renderMinimaps();
                } catch (err) {
                    console.error('Error rendering minimaps:', err);
                }
            }
        }

    }

