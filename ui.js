        // Smart pathfinding variables (for Type 2 agents).  We keep this
        // functionality for backward compatibility, but the UI button to
        // toggle it has been repurposed for flowfield navigation.
        let smartPathfindingEnabled = false;
        // Flowfield navigation toggle for Type 6 agents
        let flowfieldEnabled = false;
        // Track whether flowfield needs to be recomputed on simulation start
        let flowfieldNeedsUpdate = false;
        let environmentChanged = false;
        let lastWallCount = 0;
        let lastFireCount = 0;
        let lastDestinationCount = 0;

// Grid mode flags
// We rely on `gridWallMode` and `gridExitMode` being defined in the
// inline HTML.  These variables live on the global `window` object.
// There is no need to define separate `gridWallActive` or
// `gridExitActive` variables here; instead we always reference and
// mutate `gridWallMode` and `gridExitMode` directly.

        // Make variables globally accessible
        window.smartPathfindingEnabled = smartPathfindingEnabled;
        window.flowfieldEnabled = flowfieldEnabled;
        window.flowfieldNeedsUpdate = flowfieldNeedsUpdate;

        // --------------------------------------------------------------------
        // Recording System
        //
        // A lightweight recorder for capturing agent state at fixed intervals.
        // The UI exposes a Record button that toggles recording on and off.
        // When recording is enabled and the simulation starts, a new
        // recording session begins.  Each frame, state is sampled at
        // 24 Hz and stored in `window.recordData`.  When the simulation
        // stops, the accumulated data is serialized to CSV and
        // downloaded.  These variables live on the global `window`
        // object so that animation.js can access them during the
        // simulation loop.
        window.recordEnabled = false;
        window.recordActive = false;
        window.recordData = [];
        window.nextRecordTime = 0;

        /**
         * Begin a new recording session.  Clears any previous data and
         * resets the time accumulator.  Called when the simulation
         * starts and recording is enabled.
         */
function startRecording() {
    // Enable the recording session and reset internal state.  Each call
    // clears any previous data so that a fresh session begins when the
    // simulation is started.  The nextRecordTime accumulator is
    // reset to zero to sample from t=0.
    window.recordActive = true;
    window.recordData = [];
    window.nextRecordTime = 0;
    // Initialise obstacle recording.  Clear any previous obstacle
    // records and capture the current state of fires and grid walls.
    window.obstacleRecords = [];
    // Record existing fires.  Use the stored ID and addedTime on each
    // Fire instance if available, otherwise default to 0.  The z
    // coordinate for fires is 0.
    if (typeof fires !== 'undefined' && Array.isArray(fires)) {
        for (const fire of fires) {
            const fid = (typeof fire.id === 'number') ? fire.id : 0;
            const addedTime = (typeof fire.addedTime === 'number') ? fire.addedTime : 0;
            window.obstacleRecords.push({
                time_added: addedTime,
                type: 'Fire',
                id: fid,
                x: fire.x,
                y: fire.y,
                z: 0
            });
        }
    }
    // Record existing destinations.  Destinations created before the
    // recording starts should still be written to the obstacle CSV.
    // Use the stored addedTime if available; otherwise default to 0.
    if (typeof destinations !== 'undefined' && Array.isArray(destinations)) {
        for (const dest of destinations) {
            const did = (typeof dest.id === 'number') ? dest.id : 0;
            const addedTime = (typeof dest.addedTime === 'number') ? dest.addedTime : 0;
            window.obstacleRecords.push({
                time_added: addedTime,
                type: 'Destination',
                id: did,
                x: dest.x,
                y: dest.y,
                z: 0
            });
        }
    }
    // Record existing grid cell walls.  Each wall is keyed by "x,y" and
    // has a stored ID and addedTime in gridManager.  Convert grid
    // coordinates to world coordinates via gridToWorld.
    // EXCLUDE cells that belong to buildings or decor - they are recorded separately.
    if (typeof gridManager !== 'undefined' && gridManager && Array.isArray(window.obstacleRecords)) {
        if (gridManager.gridCellWalls && gridManager.gridCellWalls.size > 0) {
            // Build a set of grid cells that belong to buildings/decor/streetlights
            const buildingDecorCells = new Set();
            if (typeof window.buildings !== 'undefined' && Array.isArray(window.buildings)) {
                for (const b of window.buildings) {
                    for (let dy = 0; dy < b.cellsY; dy++) {
                        for (let dx = 0; dx < b.cellsX; dx++) {
                            buildingDecorCells.add(`${b.startGridX + dx},${b.startGridY + dy}`);
                        }
                    }
                }
            }
            if (typeof window.decor !== 'undefined' && Array.isArray(window.decor)) {
                for (const d of window.decor) {
                    for (let dy = 0; dy < d.cellsY; dy++) {
                        for (let dx = 0; dx < d.cellsX; dx++) {
                            buildingDecorCells.add(`${d.startGridX + dx},${d.startGridY + dy}`);
                        }
                    }
                }
            }
            if (typeof window.streetlights !== 'undefined' && Array.isArray(window.streetlights)) {
                for (const s of window.streetlights) {
                    buildingDecorCells.add(`${s.gridX},${s.gridY}`);
                }
            }
            
            for (const key of gridManager.gridCellWalls) {
                // Skip cells that belong to buildings, decor, or streetlights
                if (buildingDecorCells.has(key)) continue;
                
                const id = gridManager.gridWallIds ? gridManager.gridWallIds.get(key) : undefined;
                const timeAdded = gridManager.gridWallAddedTimes ? gridManager.gridWallAddedTimes.get(key) : undefined;
                const parts = key.split(',');
                const gx = parseInt(parts[0], 10);
                const gy = parseInt(parts[1], 10);
                const worldPos = (typeof gridManager.gridToWorld === 'function') ? gridManager.gridToWorld(gx, gy) : { x: 0, y: 0 };
                window.obstacleRecords.push({
                    time_added: (typeof timeAdded === 'number') ? timeAdded : 0,
                    type: 'GridWall',
                    id: (typeof id === 'number') ? id : 0,
                    x: worldPos.x,
                    y: worldPos.y,
                    z: 0
                });
            }
        }
    }
    
    // Record existing buildings as single entities
    if (typeof window.buildings !== 'undefined' && Array.isArray(window.buildings)) {
        for (const b of window.buildings) {
            window.obstacleRecords.push({
                time_added: (typeof b.addedTime === 'number') ? b.addedTime : 0,
                type: 'Building',
                id: b.id,
                x: b.x,
                y: b.y,
                z: 0,
                orientation: b.orientation || 0
            });
        }
    }
    
    // Record existing decor as single entities
    if (typeof window.decor !== 'undefined' && Array.isArray(window.decor)) {
        for (const d of window.decor) {
            window.obstacleRecords.push({
                time_added: (typeof d.addedTime === 'number') ? d.addedTime : 0,
                type: 'Decor',
                id: d.id,
                x: d.x,
                y: d.y,
                z: 0,
                orientation: d.orientation || 0
            });
        }
    }
    
    // Record existing streetlights as single entities
    if (typeof window.streetlights !== 'undefined' && Array.isArray(window.streetlights)) {
        for (const s of window.streetlights) {
            window.obstacleRecords.push({
                time_added: (typeof s.addedTime === 'number') ? s.addedTime : 0,
                type: 'Streetlight',
                id: s.id,
                x: s.x,
                y: s.y,
                z: 0,
                orientation: s.orientation || 0
            });
        }
    }
    
    // Record existing vehicle path crosswalks
    if (typeof window.vehiclePathCrosswalks !== 'undefined' && Array.isArray(window.vehiclePathCrosswalks)) {
        for (const cw of window.vehiclePathCrosswalks) {
            const rotRad = cw.rotation || 0;
            const rotDeg = rotRad * 180 / Math.PI;
            window.obstacleRecords.push({
                time_added: (typeof cw.addedTime === 'number') ? cw.addedTime : 0,
                type: 'VPCrosswalk',
                id: cw.id || 0,
                x: cw.x,
                y: cw.y,
                z: 0,
                rotation: rotRad,
                rotation_deg: rotDeg,
                cellsLong: cw.cellsLong || 5,
                cellsWide: cw.cellsWide || 4,
                controllingTrafficLightId: cw.controllingTrafficLightId || ''
            });
        }
    }
    
    // Record existing traffic lights with their 4 states
    // States: 0 = Car mode, 1 = Slowdown, 2 = Pedestrian mode, 3 = Halt mode
    if (typeof window.vpTrafficLights !== 'undefined' && Array.isArray(window.vpTrafficLights)) {
        for (const tl of window.vpTrafficLights) {
            // Count linked crosswalks
            const linkedCount = (tl.linkedCrosswalks && Array.isArray(tl.linkedCrosswalks)) ? tl.linkedCrosswalks.length : 0;
            window.obstacleRecords.push({
                time_added: (typeof tl.addedTime === 'number') ? tl.addedTime : 0,
                type: 'TrafficLight',
                id: tl.id || 0,
                x: tl.x,
                y: tl.y,
                z: 0,
                state: tl.state || 0,
                lastChange: tl.lastChange || 0,
                linkedCrosswalkCount: linkedCount
            });
        }
    }

    // Initialize vehicle recording data
    // This stores position samples for each vehicle over time
    window.vehicleRecordData = [];
    window.despawnedVehicles = [];
    
    // Record existing vehicle paths for Blender visualization
    // Vehicle paths are stored in the roads array with isVehiclePath: true
    window.vehiclePathRecords = [];
    if (typeof roads !== 'undefined' && Array.isArray(roads)) {
        let pathIndex = 0;
        for (const road of roads) {
            if (!road || !road.isVehiclePath) continue;
            
            // Get path start and end
            const startX = road.start.x;
            const startY = road.start.y;
            const endX = road.end.x;
            const endY = road.end.y;
            
            // Calculate direction and angle
            const dx = endX - startX;
            const dy = endY - startY;
            const length = Math.hypot(dx, dy);
            const angle = Math.atan2(dy, dx);
            
            // Sample the path at regular intervals for road block placement
            const sampleDistance = 10;
            const numSamples = Math.max(2, Math.ceil(length / sampleDistance));
            
            for (let i = 0; i <= numSamples; i++) {
                const t = i / numSamples;
                const x = startX + dx * t;
                const y = startY + dy * t;
                
                window.vehiclePathRecords.push({
                    path_id: pathIndex,
                    road_index: roads.indexOf(road),
                    sample_index: i,
                    t: t,
                    x: x,
                    y: y,
                    z: 0,
                    angle_rad: angle,
                    angle_deg: -(angle * 180 / Math.PI), // Inverted for Blender
                    lane_width: road.halfWidth * 2 || 40,
                    length: length
                });
            }
            
            // Store start and end points as control points
            window.vehiclePathRecords.push({
                path_id: pathIndex,
                road_index: roads.indexOf(road),
                sample_index: -1, // -1 indicates control point
                t: 0,
                x: startX,
                y: startY,
                z: 0,
                angle_rad: angle,
                angle_deg: -(angle * 180 / Math.PI),
                lane_width: road.halfWidth * 2 || 40,
                length: length,
                control_point_index: 0
            });
            window.vehiclePathRecords.push({
                path_id: pathIndex,
                road_index: roads.indexOf(road),
                sample_index: -1,
                t: 1,
                x: endX,
                y: endY,
                z: 0,
                angle_rad: angle,
                angle_deg: -(angle * 180 / Math.PI),
                lane_width: road.halfWidth * 2 || 40,
                length: length,
                control_point_index: 1
            });
            
            pathIndex++;
        }
    }
    
    // Also record curvedPaths if present (curved path system)
    if (typeof window.curvedPaths !== 'undefined' && Array.isArray(window.curvedPaths)) {
        for (const path of window.curvedPaths) {
            const sampleDistance = 10;
            const numSamples = Math.max(2, Math.ceil(path.totalLength / sampleDistance));
            
            for (let i = 0; i <= numSamples; i++) {
                const t = i / numSamples;
                const pos = path.getPosition(t);
                const tangent = path.getTangent(t);
                const angle = Math.atan2(tangent.y, tangent.x);
                
                window.vehiclePathRecords.push({
                    path_id: -path.id, // Negative to distinguish from regular paths
                    road_index: -1,
                    sample_index: i,
                    t: t,
                    x: pos.x,
                    y: pos.y,
                    z: 0,
                    angle_rad: angle,
                    angle_deg: -(angle * 180 / Math.PI),
                    lane_width: path.laneWidth || 20,
                    length: path.totalLength || 0
                });
            }
        }
    }
    
    // Record existing vehicles with their initial state
    if (typeof vehicles !== 'undefined' && Array.isArray(vehicles)) {
        for (const vehicle of vehicles) {
            if (vehicle.spawnTime === undefined || vehicle.spawnTime === null) {
                vehicle.spawnTime = 0;
            }
        }
    }
    if (typeof window.curvedVehicles !== 'undefined' && Array.isArray(window.curvedVehicles)) {
        for (const vehicle of window.curvedVehicles) {
            if (vehicle.spawnTime === undefined || vehicle.spawnTime === null) {
                vehicle.spawnTime = 0;
            }
        }
    }

    // Start real‑time streaming if available.  When a recording
    // session begins, establish a WebSocket connection to Blender and
    // emit the initial state.  The realtime connection is closed in
    // stopRecording() and when the record button toggles off.
    if (typeof window.setupRealtime === 'function') {
        try {
            window.setupRealtime();
        } catch (e) {
            console.error('Failed to setup realtime streaming:', e);
        }
    }
}


        /**
         * End the current recording session.  Serializes recorded
         * samples into a CSV file and triggers a download.  If no
         * samples have been collected the function exits early.
         */
        function stopRecording() {
            if (!window.recordActive) {
                // Even if not recording, ensure any realtime session is closed
                if (typeof window.closeRealtime === 'function') {
                    window.closeRealtime();
                }
                return;
            }
            window.recordActive = false;
            if (!window.recordData || window.recordData.length === 0) {
                // Even if no agent data, continue if there's vehicle data
                if ((!window.vehicleRecordData || window.vehicleRecordData.length === 0) &&
                    (!window.vehiclePathRecords || window.vehiclePathRecords.length === 0)) {
                    return;
                }
            }
    // Compute coordinate transform to place the origin at the bottom-left.
    let minX = Infinity;
    let maxY = -Infinity;
    
    // Update extents based on agent samples
    if (window.recordData && window.recordData.length > 0) {
        for (const row of window.recordData) {
            if (row.x < minX) minX = row.x;
            if (row.y > maxY) maxY = row.y;
        }
    }
    // Update extents based on obstacles
    if (window.obstacleRecords && window.obstacleRecords.length > 0) {
        for (const rec of window.obstacleRecords) {
            if (rec.x < minX) minX = rec.x;
            if (rec.y > maxY) maxY = rec.y;
        }
    }
    // Update extents based on vehicle samples
    if (window.vehicleRecordData && window.vehicleRecordData.length > 0) {
        for (const rec of window.vehicleRecordData) {
            if (rec.x < minX) minX = rec.x;
            if (rec.y > maxY) maxY = rec.y;
        }
    }
    // Update extents based on vehicle paths
    if (window.vehiclePathRecords && window.vehiclePathRecords.length > 0) {
        for (const rec of window.vehiclePathRecords) {
            if (rec.x < minX) minX = rec.x;
            if (rec.y > maxY) maxY = rec.y;
        }
    }
    
    // Fallback if no data provided extents
    if (minX === Infinity) minX = 0;
    if (maxY === -Infinity) maxY = 0;
    
    // Use ISO timestamp for all CSV filenames
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    
    // Build CSV content for agent data only if there are agents
    if (window.recordData && window.recordData.length > 0) {
        window.recordData.sort((a, b) => {
            if (a.agent_id !== b.agent_id) return a.agent_id - b.agent_id;
            return a.time_s - b.time_s;
        });
        let csv = 'time_s,agent_id,x,y,z,yaw_deg,speed_mps\n';
        const firstForAgent = {};
        for (const row of window.recordData) {
            const agent = row.agent_id;
            const isFirst = !firstForAgent[agent];
            if (isFirst) firstForAgent[agent] = true;
            const adjX = row.x - minX;
            const adjY = maxY - row.y;
            const finalX = isFirst ? 9999 : adjX;
            const finalY = isFirst ? 9999 : adjY;
            csv += `${row.time_s},${row.agent_id},${finalX},${finalY},${row.z},${row.yaw_deg},${row.speed_mps}
`;
        }
        const blob = new Blob([csv], { type: 'text/csv' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `crowd_record_${timestamp}.csv`;
        a.style.display = 'none';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
    }

    // If obstacle records exist, build a second CSV and download it.  We
    // sort by the time added and then by ID to provide a consistent
    // ordering.  The header uses lowercase names separated by
    // underscores to mirror the style of agent CSV.
    if (window.obstacleRecords && window.obstacleRecords.length > 0) {
        // Sort records by time_added then by type and ID to group similar
        window.obstacleRecords.sort((a, b) => {
            if (a.time_added !== b.time_added) {
                return a.time_added - b.time_added;
            }
            if (a.type !== b.type) {
                return a.type.localeCompare(b.type);
            }
            return (a.id || 0) - (b.id || 0);
        });
        let csv2 = 'time_added,type,id,x,y,z,orientation,rotation,rotation_deg,cells_long,cells_wide,state,last_change,controlling_traffic_light_id,linked_crosswalk_count\n';
        for (const rec of window.obstacleRecords) {
            const adjX = rec.x - minX;
            const adjY = maxY - rec.y;
            const orientation = (rec.orientation !== undefined) ? rec.orientation : '';
            const rotation = (rec.rotation !== undefined) ? rec.rotation : '';
            const rotationDeg = (rec.rotation_deg !== undefined) ? rec.rotation_deg : '';
            const cellsLong = (rec.cellsLong !== undefined) ? rec.cellsLong : '';
            const cellsWide = (rec.cellsWide !== undefined) ? rec.cellsWide : '';
            const state = (rec.state !== undefined) ? rec.state : '';
            const lastChange = (rec.lastChange !== undefined) ? rec.lastChange : '';
            const controllingTL = (rec.controllingTrafficLightId !== undefined) ? rec.controllingTrafficLightId : '';
            const linkedCount = (rec.linkedCrosswalkCount !== undefined) ? rec.linkedCrosswalkCount : '';
            csv2 += `${rec.time_added},${rec.type},${rec.id},${adjX},${adjY},${rec.z},${orientation},${rotation},${rotationDeg},${cellsLong},${cellsWide},${state},${lastChange},${controllingTL},${linkedCount}
`;
        }
        const blob2 = new Blob([csv2], { type: 'text/csv' });
        const url2 = URL.createObjectURL(blob2);
        const a2 = document.createElement('a');
        a2.href = url2;
        a2.download = `obstacle_record_${timestamp}.csv`;
        a2.style.display = 'none';
        document.body.appendChild(a2);
        a2.click();
        document.body.removeChild(a2);
        URL.revokeObjectURL(url2);
    }

    // If vehicle records exist, build a vehicle CSV and download it.
    // Format is similar to agents: time_s, vehicle_id, x, y, z, yaw_deg, speed_mps
    // Plus spawn_time and despawn_time columns for lifecycle tracking
    if (window.vehicleRecordData && window.vehicleRecordData.length > 0) {
        // Sort by vehicle ID then by time
        window.vehicleRecordData.sort((a, b) => {
            if (a.vehicle_id !== b.vehicle_id) {
                return a.vehicle_id - b.vehicle_id;
            }
            return a.time_s - b.time_s;
        });
        
        // Build despawn time lookup from despawnedVehicles array
        const despawnTimes = {};
        if (window.despawnedVehicles && window.despawnedVehicles.length > 0) {
            for (const dv of window.despawnedVehicles) {
                despawnTimes[dv.vehicle_id] = dv.despawn_time;
            }
        }
        
        // Track first occurrence for each vehicle (like agents, set to 9999)
        const firstForVehicle = {};
        let csvVehicle = 'time_s,vehicle_id,x,y,z,yaw_deg,speed_mps,spawn_time,despawn_time\n';
        
        for (const rec of window.vehicleRecordData) {
            const vid = rec.vehicle_id;
            const isFirst = !firstForVehicle[vid];
            if (isFirst) firstForVehicle[vid] = true;
            
            const adjX = rec.x - minX;
            const adjY = maxY - rec.y;
            const finalX = isFirst ? 9999 : adjX;
            const finalY = isFirst ? 9999 : adjY;
            
            // Get despawn time if vehicle has been removed
            const despawnTime = despawnTimes[vid] !== undefined ? despawnTimes[vid] : '';
            
            csvVehicle += `${rec.time_s},${vid},${finalX},${finalY},${rec.z},${rec.yaw_deg},${rec.speed_mps},${rec.spawn_time},${despawnTime}
`;
        }
        
        const blobVehicle = new Blob([csvVehicle], { type: 'text/csv' });
        const urlVehicle = URL.createObjectURL(blobVehicle);
        const aVehicle = document.createElement('a');
        aVehicle.href = urlVehicle;
        aVehicle.download = `vehicle_record_${timestamp}.csv`;
        aVehicle.style.display = 'none';
        document.body.appendChild(aVehicle);
        aVehicle.click();
        document.body.removeChild(aVehicle);
        URL.revokeObjectURL(urlVehicle);
    }
    
    // If vehicle path records exist, build a path CSV and download it.
    // This contains sampled path points for Blender road block visualization.
    // Format: path_id, sample_index, t, x, y, z, angle_deg, lane_width, is_oneway
    // sample_index = -1 indicates a control point (for exact path reconstruction)
    if (window.vehiclePathRecords && window.vehiclePathRecords.length > 0) {
        // Sort by path ID then by sample index
        window.vehiclePathRecords.sort((a, b) => {
            if (a.path_id !== b.path_id) {
                return a.path_id - b.path_id;
            }
            // Control points (sample_index = -1) should come first for each path
            if (a.sample_index === -1 && b.sample_index !== -1) return -1;
            if (a.sample_index !== -1 && b.sample_index === -1) return 1;
            if (a.sample_index === -1 && b.sample_index === -1) {
                return (a.control_point_index || 0) - (b.control_point_index || 0);
            }
            return a.sample_index - b.sample_index;
        });
        
        let csvPath = 'path_id,road_index,sample_index,t,x,y,z,angle_deg,lane_width,length,control_point_index\n';
        
        for (const rec of window.vehiclePathRecords) {
            const adjX = rec.x - minX;
            const adjY = maxY - rec.y;
            const cpIndex = rec.control_point_index !== undefined ? rec.control_point_index : '';
            const roadIdx = rec.road_index !== undefined ? rec.road_index : '';
            
            csvPath += `${rec.path_id},${roadIdx},${rec.sample_index},${rec.t},${adjX},${adjY},${rec.z},${rec.angle_deg},${rec.lane_width},${rec.length || ''},${cpIndex}
`;
        }
        
        const blobPath = new Blob([csvPath], { type: 'text/csv' });
        const urlPath = URL.createObjectURL(blobPath);
        const aPath = document.createElement('a');
        aPath.href = urlPath;
        aPath.download = `vehicle_path_record_${timestamp}.csv`;
        aPath.style.display = 'none';
        document.body.appendChild(aPath);
        aPath.click();
        document.body.removeChild(aPath);
        URL.revokeObjectURL(urlPath);
    }

    // After writing the CSV files, close any active realtime streaming session.
    if (typeof window.closeRealtime === 'function') {
        try {
            window.closeRealtime();
        } catch (e) {
            console.error('Failed to close realtime streaming:', e);
        }
    }
        }

        // Expose recording functions globally so other modules (like
        // animation.js) can call them if needed.  This also allows
        // reset handlers to stop recording prior to clearing state.
        window.startRecording = startRecording;
        window.stopRecording = stopRecording;

        // --------------------------------------------------------------------
        // Agent Spawn Point Configuration
        //
        // Users can create persistent spawn points for each agent type.  These
        // spawn points periodically emit new agents according to the global
        // spawn rate.  The selectedSpawnAgentType indicates which type of
        // agent will be spawned when the user places a spawn point on the
        // canvas.  The spawnRate controls how many agents per second are
        // generated at each spawn point.  Both values are stored on the
        // global window so that canvas.js and animation.js can read them.
        let selectedSpawnAgentType = 2;
        window.selectedSpawnAgentType = selectedSpawnAgentType;
        // Default spawn rate (agents per second).  The value is updated via
        // the spawnRateSlider in the UI and used by animation.js to
        // determine how often to emit new agents at each spawn point.
        window.spawnRate = 0;

        // Function to check for environment changes
        function checkEnvironmentChanges() {
            if (!window.smartPathfindingEnabled) return false;
            
            const currentWallCount = walls.length;
            const currentFireCount = fires.length;
            const currentDestinationCount = destinations.length;
            
            if (currentWallCount !== lastWallCount || 
                currentFireCount !== lastFireCount || 
                currentDestinationCount !== lastDestinationCount) {
                
                environmentChanged = true;
                lastWallCount = currentWallCount;
                lastFireCount = currentFireCount;
                lastDestinationCount = currentDestinationCount;
                return true;
            }
            
            return false;
        }

        // Make function globally accessible
        window.checkEnvironmentChanges = checkEnvironmentChanges;

        // Update UI
        function updateUI() {
            const type0Count = agents.filter(a => a.type === 0 && !a.isDead && !a.hasEscaped).length;
            const type1Count = agents.filter(a => a.type === 1 && !a.isDead && !a.hasEscaped).length;
            // Count Type 2 (Informed Navigator) agents including Type 8
            // (Crosswalk Aware) agents, which behave similarly to Type 2 but obey traffic lights.
            const type2Count = agents.filter(a => (a.type === 2 || a.type === 8) && !a.isDead && !a.hasEscaped).length;
            const type3Count = agents.filter(a => a.type === 3 && !a.isDead && !a.hasEscaped).length;
            const type4Count = agents.filter(a => a.type === 4 && !a.isDead && !a.hasEscaped).length;
            const type5Count = agents.filter(a => a.type === 5 && !a.isDead && !a.hasEscaped).length;
            const type6Count = agents.filter(a => a.type === 6 && !a.isDead && !a.hasEscaped).length;
            const type7Count = agents.filter(a => a.type === 7 && !a.isDead && !a.hasEscaped).length;
            // Count Type 9: Realistic Walkers
            const type9Count = agents.filter(a => a.type === 9 && !a.isDead && !a.hasEscaped).length;
            // Count Type 10: Social Force Model
            const type10Count = agents.filter(a => a.type === 10 && !a.isDead && !a.hasEscaped).length;
            // Count Type 11: RL Agents – these agents currently move randomly and
            // will later incorporate reinforcement‑learning based behaviour.
            const type11Count = agents.filter(a => a.type === 11 && !a.isDead && !a.hasEscaped).length;
            const deadCount = agents.filter(a => a.isDead).length;
            const escapedCount = agents.filter(a => a.hasEscaped).length;
            const aliveCount = agents.length - deadCount - escapedCount;
            const type2Exploring = agents.filter(a => (a.type === 2 || a.type === 8) && a.isExploring && !a.isDead && !a.hasEscaped).length;
            const type2CanSeeDestination = agents.filter(a => (a.type === 2 || a.type === 8) && a.canSeeDestination && !a.isDead).length;
            
            // Calculate average speed only for living agents
            const livingAgents = agents.filter(a => !a.isDead);
            const totalSpeed = livingAgents.reduce((sum, agent) => sum + Math.sqrt(agent.vx * agent.vx + agent.vy * agent.vy), 0);
            const avgSpeed = livingAgents.length > 0 ? totalSpeed / livingAgents.length : 0;
            
            // Calculate average escape time (excluding Type 1: Random Explorers)
            const escapedAgentsWithTime = agents.filter(a => a.hasEscaped && a.escapeTimeDuration !== undefined && a.type !== 1);
            const totalEscapeTime = escapedAgentsWithTime.reduce((sum, agent) => sum + agent.escapeTimeDuration, 0);
            const avgEscapeTime = escapedAgentsWithTime.length > 0 ? totalEscapeTime / escapedAgentsWithTime.length : 0;
            
            // Count only visible walls (exclude invisible fire walls)
            const visibleWallCount = walls.filter(wall => !wall.isInvisible).length;
            const totalObstacleCount = visibleWallCount + fires.length;
            
            document.getElementById('agentInfo').textContent = 
                `Agents: ${aliveCount} alive, ${deadCount} dead, ${escapedCount} escaped | Obstacles: ${totalObstacleCount} | ${destinations.length > 0 ? `${destinations.length} destination(s) set` : 'No destinations set'}`;
            document.getElementById('performanceInfo').textContent = 
                `FPS: ${fps} | Time: ${simulationTime.toFixed(1)}s | Pathfinding: ${lastPathfindingTime.toFixed(1)}ms`;
            
            document.getElementById('totalAgents').textContent = `${aliveCount}/${agents.length}`;
            document.getElementById('type0Agents').textContent = type0Count;
            document.getElementById('type1Agents').textContent = type1Count;
            document.getElementById('type2Agents').textContent = type2Count;
            document.getElementById('type3Agents').textContent = type3Count;
            document.getElementById('type4Agents').textContent = type4Count;
            // Update counts for type 5 and type 6 agents
            const type5Label = document.getElementById('type5Agents');
            if (type5Label) type5Label.textContent = type5Count;
            const type6Label = document.getElementById('type6Agents');
            if (type6Label) type6Label.textContent = type6Count;
            // Update count for Type 7 agents if the corresponding label exists.
            const type7Label = document.getElementById('type7Agents');
            if (type7Label) type7Label.textContent = type7Count;
            // Update count for Type 9 agents if the corresponding label exists.
            const type9Label = document.getElementById('type9Agents');
            if (type9Label) type9Label.textContent = type9Count;
            // Update count for Type 10 agents if the corresponding label exists.
            const type10Label = document.getElementById('type10Agents');
            if (type10Label) type10Label.textContent = type10Count;
            // Update count for Type 11 agents if the corresponding label exists.
            const type11Label = document.getElementById('type11Agents');
            if (type11Label) type11Label.textContent = type11Count;
            document.getElementById('avgSpeed').textContent = avgSpeed.toFixed(2) + ' m/s';
            
            document.getElementById('wallCount').textContent = visibleWallCount;
            document.getElementById('fireCount').textContent = fires.length;
            document.getElementById('destinationStatus').textContent = destinations.length > 0 ? `${destinations.length} exits` : 'None';
            document.getElementById('deadCount').textContent = deadCount;
            document.getElementById('escapedCount').textContent = escapedCount;
            document.getElementById('avgEscTime').textContent = avgEscapeTime.toFixed(1) + 's';
            document.getElementById('agentsCount').textContent = agents.length;
            
            document.getElementById('simulationStatus').textContent = isRunning ? 'Running' : 'Stopped';
            
            // Update debug info
            const cacheSize = pathManager ? pathManager.getCacheSize() : 0;
            const gridInfo = gridManager ? `${gridManager.cols}x${gridManager.rows}` : 'Not initialized';
            document.getElementById('debugInfo').textContent = 
                `Grid: ${gridInfo} | Pathfinding Cache: ${cacheSize} paths | Collision Checks: ${collisionChecksPerFrame}/frame | Type 2 Exploring: ${type2Exploring} | Type 2 Can See Destination: ${type2CanSeeDestination} | Wall Corrections: ${wallCorrectionsPerFrame}/frame | Dead: ${deadCount}`;
        }

        // Event handlers
        document.getElementById('startBtn').addEventListener('click', () => {
            if (!isRunning) {
                if (!gridManager) {
                    initializePathfinding();
                }
                // If pathfinding needs update (obstacles changed while stopped), update now
                if (typeof pathfindingNeedsUpdate !== 'undefined' && pathfindingNeedsUpdate) {
                    if (typeof updatePathfinding === 'function') {
                        updatePathfinding();
                    }
                    pathfindingNeedsUpdate = false;
                    window.pathfindingNeedsUpdate = false;
                }
                // If flowfield is enabled and needs recomputation, compute it before starting
                if (typeof flowfieldEnabled !== 'undefined' && flowfieldEnabled && typeof flowfieldNeedsUpdate !== 'undefined' && flowfieldNeedsUpdate) {
                    if (typeof computeFlowField === 'function') {
                        computeFlowField();
                        flowfieldNeedsUpdate = false;
                        window.flowfieldNeedsUpdate = false;
                    }
                }
                isRunning = true;
                // If recording is enabled, begin a new recording session.  This
                // clears any previous data and resets the time accumulator.
                if (window.recordEnabled) {
                    window.startRecording();
                }
                lastTime = performance.now();
                animationId = requestAnimationFrame(animate);
                document.getElementById('startBtn').textContent = 'Stop Simulation';
                document.getElementById('startBtn').className = 'secondary-btn';
                updateUI();
            } else {
                // Stop the simulation
                isRunning = false;
                if (animationId) {
                    cancelAnimationFrame(animationId);
                }
                // If we are recording, finalise the recording and download
                if (window.recordActive) {
                    window.stopRecording();
                }
                document.getElementById('startBtn').textContent = 'Start Simulation';
                document.getElementById('startBtn').className = 'primary-btn';
                updateUI();
            }
        });
        
        document.getElementById('resetBtn').addEventListener('click', () => {
            isRunning = false;
            if (animationId) {
                cancelAnimationFrame(animationId);
            }
            // If a recording session is active, stop it and download the
            // collected data before clearing the simulation.  This
            // ensures users receive the CSV even if they reset the
            // simulation instead of stopping it via the start/stop button.
            if (window.recordActive) {
                window.stopRecording();
            }
            // Reset the agent ID counter so that IDs begin at 1 when
            // starting a new simulation.  Without this reset, agent IDs
            // would continue increasing across runs.
            if (typeof Agent !== 'undefined') {
                Agent.nextId = 1;
            }

            // Reset the fire ID counter so fires created in the next run
            // start at 1.  Also clear any obstacle records collected so
            // far.
            if (typeof Fire !== 'undefined') {
                Fire.nextId = 1;
            }
            if (typeof window !== 'undefined' && Array.isArray(window.obstacleRecords)) {
                window.obstacleRecords = [];
            }
            // Reset grid wall ID state when a grid manager exists.  This
            // clears the maps storing IDs and added times and resets the
            // counter to 1 so walls created in the next run will have
            // small IDs.
            if (gridManager) {
                if (typeof gridManager.nextGridWallId === 'number') {
                    gridManager.nextGridWallId = 1;
                }
                if (gridManager.gridWallIds && typeof gridManager.gridWallIds.clear === 'function') {
                    gridManager.gridWallIds.clear();
                }
                if (gridManager.gridWallAddedTimes && typeof gridManager.gridWallAddedTimes.clear === 'function') {
                    gridManager.gridWallAddedTimes.clear();
                }
            }
            
            // Reset button text and style
            document.getElementById('startBtn').textContent = 'Start Simulation';
            document.getElementById('startBtn').className = 'primary-btn';
            agents = [];
            walls = [];
            doors = [];
            // Remove invisible walls for all fires before clearing
            for (const fire of fires) {
                fire.removeInvisibleWalls();
            }
            fires = [];
            destinations = [];
            // Clear potential destinations
            if (typeof window !== 'undefined') {
                window.potentialDestinations = [];
            }
            if (typeof PotentialDestination !== 'undefined') {
                PotentialDestination.nextId = 1;
            }
            simulationTime = 0;
            frameCount = 0;
            fps = 0;

            // Clear all road and vehicle path related data and visualisations
            if (typeof roads !== 'undefined') {
                roads = [];
                if (typeof window !== 'undefined') window.roads = roads;
            }
            if (typeof crosswalks !== 'undefined') {
                crosswalks = [];
                if (typeof window !== 'undefined') window.crosswalks = crosswalks;
            }
            // Clear vehicle path crosswalks and blocked cells
            if (typeof vehiclePathCrosswalks !== 'undefined') {
                vehiclePathCrosswalks = [];
                if (typeof window !== 'undefined') window.vehiclePathCrosswalks = vehiclePathCrosswalks;
            }
            if (typeof vehiclePathBlockedCells !== 'undefined') {
                vehiclePathBlockedCells = new Set();
                if (typeof window !== 'undefined') window.vehiclePathBlockedCells = vehiclePathBlockedCells;
            }
            // Clear VP traffic lights
            if (typeof vpTrafficLights !== 'undefined') {
                vpTrafficLights = [];
                if (typeof window !== 'undefined') window.vpTrafficLights = vpTrafficLights;
            }
            // Reset ID counters for crosswalks and traffic lights
            if (typeof nextVPCrosswalkId !== 'undefined') {
                nextVPCrosswalkId = 1;
                if (typeof window !== 'undefined') window.nextVPCrosswalkId = 1;
            }
            if (typeof nextVPTrafficLightId !== 'undefined') {
                nextVPTrafficLightId = 1;
                if (typeof window !== 'undefined') window.nextVPTrafficLightId = 1;
            }
            if (typeof decorativeLines !== 'undefined') {
                decorativeLines = [];
                if (typeof window !== 'undefined') window.decorativeLines = decorativeLines;
            }
            if (typeof vehicles !== 'undefined') {
                vehicles = [];
                if (typeof window !== 'undefined') window.vehicles = vehicles;
            }
            if (typeof vehicleSpawnSchedules !== 'undefined') {
                vehicleSpawnSchedules = [];
                if (typeof window !== 'undefined') window.vehicleSpawnSchedules = vehicleSpawnSchedules;
            }

            // Clear all agent spawn points
            if (typeof spawnPoints !== 'undefined') {
                spawnPoints = [];
                if (typeof window !== 'undefined') window.spawnPoints = spawnPoints;
            }
            
            // Clear grid cell walls and exits
            if (gridManager) {
                if (typeof gridManager.clearGridCellWalls === 'function') {
                    gridManager.clearGridCellWalls();
                }
                if (typeof gridManager.clearGridCellExits === 'function') {
                    gridManager.clearGridCellExits();
                }
            }
            // Clear the mapping of grid exits to destinations
            if (typeof window.gridExitDestMap !== 'undefined' && window.gridExitDestMap) {
                window.gridExitDestMap.clear();
            }
            // Clear buildings and decor
            if (typeof window.buildings !== 'undefined') {
                window.buildings = [];
            }
            if (typeof window.decor !== 'undefined') {
                window.decor = [];
            }
            if (typeof window.streetlights !== 'undefined') {
                window.streetlights = [];
            }
            // Reset building, decor, and streetlight ID counters
            if (typeof window.nextBuildingId !== 'undefined') {
                window.nextBuildingId = 1;
            }
            if (typeof window.nextDecorId !== 'undefined') {
                window.nextDecorId = 1;
            }
            if (typeof window.nextStreetlightId !== 'undefined') {
                window.nextStreetlightId = 1;
            }
            
            if (pathManager) {
                pathManager.invalidateCache();
            }
            updatePathfinding();
            render();
            updateUI();
        });

        // --------------------------------------------------------------------
        // Recording button handler
        //
        // Toggle recording mode when the user clicks the Record button.  The
        // button text and styling update to reflect the current state.
        const recordBtnEl = document.getElementById('recordBtn');
        if (recordBtnEl) {
            recordBtnEl.addEventListener('click', () => {
                // Toggle the recordEnabled flag
                window.recordEnabled = !window.recordEnabled;
                recordBtnEl.textContent = window.recordEnabled ? 'Record: ON' : 'Record: OFF';
                // Use a warning colour when recording is enabled to draw attention
                recordBtnEl.className = window.recordEnabled ? 'warning-btn' : 'primary-btn';
                // When recording is re-enabled (i.e. the user toggles from OFF to ON),
                // reset the recording timer so that the next recording session starts
                // from zero.  Also clear any stale data from a previous recording
                // attempt so it does not persist into the next simulation run.
                if (window.recordEnabled) {
                    // Reset the next record time so sampling starts at t=0 on startRecording
                    window.nextRecordTime = 0;
                    // Clear any previously captured data.  startRecording() will
                    // initialise these arrays again when the simulation starts.
                    window.recordData = [];
                    window.obstacleRecords = [];
                } else {
                    // If the user disables recording while the simulation is running,
                    // close any active realtime streaming session.
                    if (typeof window.closeRealtime === 'function') {
                        try {
                            window.closeRealtime();
                        } catch (e) {
                            console.error('Failed to close realtime streaming on record toggle:', e);
                        }
                    }
                }
            });
        }

        // --------------------------------------------------------------------
        // Spawn rate slider handling
        //
        // The spawn rate slider allows users to control how many agents per
        // second are emitted from each spawn point.  When the slider
        // changes, update the global spawnRate and its display label.  If
        // the slider element does not exist (e.g. older pages), this
        // safely does nothing.
        const spawnRateSlider = document.getElementById('spawnRateSlider');
        const spawnRateValueLabel = document.getElementById('spawnRateValue');
        if (spawnRateSlider && spawnRateValueLabel) {
            // Initialize the global spawnRate with the slider's current value
            window.spawnRate = parseFloat(spawnRateSlider.value);
            spawnRateValueLabel.textContent = window.spawnRate.toFixed(1);
            spawnRateSlider.addEventListener('input', () => {
                window.spawnRate = parseFloat(spawnRateSlider.value);
                spawnRateValueLabel.textContent = window.spawnRate.toFixed(1);
            });
        }

        // Map Mode toggle
        const mapModeBtn = document.getElementById('mapModeBtn');
        if (mapModeBtn) {
            mapModeBtn.addEventListener('click', () => {
                // Exit any active grid modes when toggling map mode
                exitGridMode();
                if (typeof toggleMapMode === 'function') {
                    toggleMapMode();
                }
            });
        }
        
        // Agent type selection - toggles addAgent mode
        document.querySelectorAll('.agent-type-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                const wasActive = btn.classList.contains('active');
                
                // Deactivate all tools and agent type buttons first
                deactivateAllToolButtons();
                exitGridMode();
                
                if (wasActive) {
                    // Was active, now deactivate
                    currentMode = 'none';
                    document.getElementById('modeIndicator').textContent = 'Select a tool from the left panel';
                } else {
                    // Activate this agent type
                    btn.classList.add('active');
                    selectedAgentType = parseInt(btn.dataset.type);
                    currentMode = 'addAgent';
                    document.getElementById('modeIndicator').textContent = 'Click on the canvas to add agents';
                }
            });
        });

        // Spawn point buttons
        // Each button corresponds to an agent type and enables spawn point
        // placement.  When clicked, the mode switches to addSpawnPoint and
        // selectedSpawnAgentType is set accordingly.  Use stopPropagation
        // so that clicking a spawn button does not also trigger the
        // underlying agent-type button event.
        document.querySelectorAll('.spawn-btn').forEach(btn => {
            btn.addEventListener('click', (ev) => {
                ev.stopPropagation();
                
                const wasActive = btn.classList.contains('tool-active');
                const stype = parseInt(btn.dataset.spawnType);
                
                // Deactivate all tools first
                deactivateAllToolButtons();
                exitGridMode();
                // Also deactivate other spawn buttons
                document.querySelectorAll('.spawn-btn').forEach(b => b.classList.remove('tool-active'));
                
                if (wasActive) {
                    // Was active, now deactivate
                    currentMode = 'none';
                    document.getElementById('modeIndicator').textContent = 'Select a tool from the left panel';
                } else {
                    // Activate this spawn button
                    btn.classList.add('tool-active');
                    currentMode = 'addSpawnPoint';
                    selectedSpawnAgentType = stype;
                    window.selectedSpawnAgentType = stype;
                    document.getElementById('modeIndicator').textContent = `Click on the canvas to add spawn points for Type ${stype}`;
                }
            });
        });
        
        // Function to exit grid mode
        function exitGridMode() {
            // Exit grid wall mode if active
            if (gridWallMode) {
                gridWallMode = false;
                // Reset button state
                const gridBtn = document.getElementById('gridWallBtn');
                if (gridBtn) {
                    gridBtn.textContent = 'Grid Walls';
                    gridBtn.className = 'secondary-btn';
                }
            }
            // Exit grid exit mode if active
            if (gridExitMode) {
                gridExitMode = false;
                // Reset button state
                const exitBtn = document.getElementById('gridExitBtn');
                if (exitBtn) {
                    exitBtn.textContent = 'Grid Exits';
                    exitBtn.className = 'secondary-btn';
                }
            }
            // Hide overlay if neither mode is active
            showGridOverlay = gridWallMode || gridExitMode;
        }
        
        // ====================================================================
        // TOOL TOGGLE SYSTEM
        // ====================================================================
        // List of all tool button IDs that should toggle on/off
        const toggleableToolButtons = [
            'addAgentBtn',
            'setDestinationBtn', 
            'potentialDestBtn',
            'drawWallBtn',
            'penToolBtn',
            'drawBlockBtn',
            'placeFireBtn',
            'eraserBtn',
            'doorBtn',
            'deleteBtn',
            'drawRoadBtn',
            'addCrosswalkBtn',
            'addTrafficLightBtn',
            'addBuildingBtn',
            'addDecorBtn',
            'addStreetlightBtn',
            'vehiclePathBtn',
            'dropoffLaneBtn',
            'eraseRepulsionBtn',
            'selectAgentsBtn',
            'gridWallBtn',
            'gridExitBtn',
            'addGatedDestBtn'
            // Note: addGateBtn is intentionally excluded as it has special behavior
        ];
        
        // Deactivate all tool buttons (remove active state)
        function deactivateAllToolButtons() {
            toggleableToolButtons.forEach(btnId => {
                const btn = document.getElementById(btnId);
                if (btn) {
                    btn.classList.remove('tool-active');
                }
            });
            // Also deactivate agent type buttons
            document.querySelectorAll('.agent-type-btn').forEach(btn => {
                btn.classList.remove('active');
            });
            // Also deactivate spawn buttons
            document.querySelectorAll('.spawn-btn').forEach(btn => {
                btn.classList.remove('tool-active');
            });
        }
        
        // Disable all tools and reset mode
        function disableAllTools() {
            deactivateAllToolButtons();
            exitGridMode();
            currentMode = 'none';
            document.getElementById('modeIndicator').textContent = 'Select a tool from the left panel';
            // Disable gate placement mode if active
            if (typeof window.disableGatePlacementMode === 'function') {
                window.disableGatePlacementMode();
            }
            // Disable VP crosswalk preview
            if (typeof window.vpCrosswalkPreview !== 'undefined') {
                window.vpCrosswalkPreview.active = false;
            }
            // Disable traffic light preview
            if (typeof window.trafficLightPreview !== 'undefined') {
                window.trafficLightPreview.active = false;
            }
        }
        
        // Export disableAllTools for use by other modules (like miniCanvas.js)
        window.disableAllTools = disableAllTools;
        
        // Toggle a tool mode on/off
        // Returns true if the tool was activated, false if deactivated
        function toggleToolMode(buttonId, modeName, indicatorText) {
            const btn = document.getElementById(buttonId);
            if (!btn) return false;
            
            const wasActive = btn.classList.contains('tool-active');
            
            // Deactivate all tools first
            deactivateAllToolButtons();
            exitGridMode();
            
            if (wasActive) {
                // Tool was active, now deactivate it
                currentMode = 'none';
                document.getElementById('modeIndicator').textContent = 'Select a tool from the left panel';
                return false;
            } else {
                // Activate this tool
                btn.classList.add('tool-active');
                currentMode = modeName;
                document.getElementById('modeIndicator').textContent = indicatorText;
                return true;
            }
        }
        
        // Mode buttons with toggle behavior
        document.getElementById('addAgentBtn').addEventListener('click', () => {
            toggleToolMode('addAgentBtn', 'addAgent', 'Click on the canvas to add agents');
        });
        
        document.getElementById('setDestinationBtn').addEventListener('click', () => {
            toggleToolMode('setDestinationBtn', 'setDestination', 'Click to add destinations (multiple destinations supported)');
        });
        
        document.getElementById('potentialDestBtn').addEventListener('click', () => {
            toggleToolMode('potentialDestBtn', 'setPotentialDestination', 'Click to add potential destinations (randomly assigns agents)');
        });
        
        document.getElementById('drawWallBtn').addEventListener('click', () => {
            toggleToolMode('drawWallBtn', 'drawWall', 'Click and drag to draw walls');
        });
        
        document.getElementById('penToolBtn').addEventListener('click', () => {
            toggleToolMode('penToolBtn', 'penTool', 'Click and drag to draw freeform walls');
        });
        
        document.getElementById('drawBlockBtn').addEventListener('click', () => {
            toggleToolMode('drawBlockBtn', 'drawBlock', 'Click and drag to draw rectangular blocks');
        });
        
        document.getElementById('placeFireBtn').addEventListener('click', () => {
            toggleToolMode('placeFireBtn', 'placeFire', 'Click to place fire elements');
        });
        
        document.getElementById('eraserBtn').addEventListener('click', () => {
            toggleToolMode('eraserBtn', 'eraser', 'Click and drag to erase parts of walls');
        });
        
        document.getElementById('doorBtn').addEventListener('click', () => {
            toggleToolMode('doorBtn', 'door', 'Click and drag to create teal doors in walls');
        });

        // Custom road drawing mode
        const roadBtnEl = document.getElementById('drawRoadBtn');
        if (roadBtnEl) {
            roadBtnEl.addEventListener('click', () => {
                toggleToolMode('drawRoadBtn', 'drawRoad', 'Click and drag to draw roads');
            });
        }

        // Custom crosswalk placement mode - now supports vehicle path crosswalks
        const crosswalkBtnEl = document.getElementById('addCrosswalkBtn');
        if (crosswalkBtnEl) {
            crosswalkBtnEl.addEventListener('click', () => {
                const activated = toggleToolMode('addCrosswalkBtn', 'addCrosswalk', 'Click to place crosswalk (scroll wheel to rotate). Right-click to exit.');
                
                // Enable or disable the VP crosswalk preview
                if (typeof window.vpCrosswalkPreview !== 'undefined') {
                    window.vpCrosswalkPreview.active = activated;
                    if (activated) {
                        window.vpCrosswalkPreview.rotation = 0;
                    }
                }
            });
        }

        // Traffic light placement mode
        const trafficLightBtnEl = document.getElementById('addTrafficLightBtn');
        if (trafficLightBtnEl) {
            trafficLightBtnEl.addEventListener('click', () => {
                const activated = toggleToolMode('addTrafficLightBtn', 'addTrafficLight', 'Click to place traffic light (must be within 2 cells of crosswalk). Right-click to exit.');
                
                // Enable or disable the traffic light preview
                if (typeof window.trafficLightPreview !== 'undefined') {
                    window.trafficLightPreview.active = activated;
                }
            });
        }

        // Building placement mode (5x7 or 7x5 block)
        const buildingBtnEl = document.getElementById('addBuildingBtn');
        if (buildingBtnEl) {
            buildingBtnEl.addEventListener('click', () => {
                const activated = toggleToolMode('addBuildingBtn', 'addBuilding', 'Click to place building (5x7 cells). Scroll wheel to rotate (0°/90°/180°/270°). Right-click to exit.');
                
                // Enable or disable the building preview
                if (typeof window.buildingPreview !== 'undefined') {
                    window.buildingPreview.active = activated;
                    if (activated) {
                        window.buildingPreview.rotation = 0;
                        window.buildingPreview.cellsX = 5;
                        window.buildingPreview.cellsY = 7;
                    }
                }
            });
        }

        // Decor placement mode (3x3 block)
        const decorBtnEl = document.getElementById('addDecorBtn');
        if (decorBtnEl) {
            decorBtnEl.addEventListener('click', () => {
                const activated = toggleToolMode('addDecorBtn', 'addDecor', 'Click to place decor (3x3 cells). Scroll wheel to rotate (0°/90°/180°/270°). Right-click to exit.');
                
                // Enable or disable the decor preview
                if (typeof window.decorPreview !== 'undefined') {
                    window.decorPreview.active = activated;
                    if (activated) {
                        window.decorPreview.rotation = 0;
                    }
                }
            });
        }

        // Streetlight placement mode (1x1 block)
        const streetlightBtnEl = document.getElementById('addStreetlightBtn');
        if (streetlightBtnEl) {
            streetlightBtnEl.addEventListener('click', () => {
                const activated = toggleToolMode('addStreetlightBtn', 'addStreetlight', 'Click to place streetlight (1x1 cell). Scroll wheel to rotate (0°/90°/180°/270°). Right-click to exit.');
                
                // Enable or disable the streetlight preview
                if (typeof window.streetlightPreview !== 'undefined') {
                    window.streetlightPreview.active = activated;
                    if (activated) {
                        window.streetlightPreview.rotation = 0;
                    }
                }
            });
        }

        // Stand‑alone vehicle path drawing mode
        const vehiclePathBtnEl = document.getElementById('vehiclePathBtn');
        if (vehiclePathBtnEl) {
            vehiclePathBtnEl.addEventListener('click', () => {
                const activated = toggleToolMode('vehiclePathBtn', 'drawVehiclePath', 'Click and drag to draw vehicle paths');
                if (activated) {
                    // When entering vehicle path mode we want the grid to be visible
                    const gridCheckbox = document.getElementById('showGrid');
                    if (gridCheckbox) {
                        if (!gridCheckbox.checked) {
                            gridCheckbox.checked = true;
                        }
                    }
                    if (typeof showGrid !== 'undefined') {
                        showGrid = true;
                    } else {
                        window.showGrid = true;
                    }
                    if (typeof render === 'function') {
                        render();
                    }
                }
            });
        }

        // Dropoff lane toggle mode
        const dropoffLaneBtnEl = document.getElementById('dropoffLaneBtn');
        if (dropoffLaneBtnEl) {
            dropoffLaneBtnEl.addEventListener('click', () => {
                toggleToolMode('dropoffLaneBtn', 'dropoffLane', 'Click on a lane to toggle dropoff mode');
            });
        }

        // ----------------------------------------------------------------------
        // Programmatic vehicle path creation
        //
        // In addition to drawing vehicle paths interactively by clicking and
        // dragging on the canvas, users may specify start and end grid
        // coordinates via the four text boxes in the panel located at the
        // bottom‑right of the UI.  When the "Add Vehicle Path" button is
        // clicked, this handler reads the grid indices, converts them to
        // world coordinates using the gridManager (if available), and
        // invokes createVehiclePath().  After creation it triggers a
        // redraw and UI update so that the new path appears immediately.
        const addVehiclePathBtnEl = document.getElementById('addVehiclePathBtn');
        if (addVehiclePathBtnEl) {
            addVehiclePathBtnEl.addEventListener('click', () => {
                // Retrieve and parse the input values.  A blank string will
                // produce NaN when parsed; this allows us to detect missing
                // values.
                const sx = parseInt(document.getElementById('vehicleStartX')?.value);
                const sy = parseInt(document.getElementById('vehicleStartY')?.value);
                const ex = parseInt(document.getElementById('vehicleEndX')?.value);
                const ey = parseInt(document.getElementById('vehicleEndY')?.value);
                // Determine grid bounds if a grid is initialised
                let maxX = null;
                let maxY = null;
                if (typeof gridManager !== 'undefined' && gridManager) {
                    maxX = gridManager.cols - 1;
                    maxY = gridManager.rows - 1;
                }
                // Helper to flag invalid values: missing (NaN) or outside grid
                function isInvalid(val, max) {
                    if (Number.isNaN(val)) return true;
                    if (max === null) return false;
                    return (val < 0 || val > max);
                }
                const invalid =
                    isInvalid(sx, maxX) ||
                    isInvalid(sy, maxY) ||
                    isInvalid(ex, maxX) ||
                    isInvalid(ey, maxY);
                if (invalid) {
                    // Show an invalid coordinates message in the instructions box
                    const indicatorEl = document.getElementById('modeIndicator');
                    if (indicatorEl) {
                        indicatorEl.textContent = 'INVALID COORDINATES';
                    }
                    return;
                }
                // Compute world coordinates from grid indices.  Prefer
                // gridManager.gridToWorld if available; otherwise compute using
                // cellSize (defaulting to 40 if gridManager or cellSize is undefined).
                let startWorld, endWorld;
                if (typeof gridManager !== 'undefined' && gridManager && typeof gridManager.gridToWorld === 'function') {
                    startWorld = gridManager.gridToWorld(sx, sy);
                    endWorld = gridManager.gridToWorld(ex, ey);
                } else {
                    let cellSize = 40;
                    if (typeof gridManager !== 'undefined' && gridManager && typeof gridManager.cellSize === 'number') {
                        cellSize = gridManager.cellSize;
                    }
                    startWorld = { x: (sx + 0.5) * cellSize, y: (sy + 0.5) * cellSize };
                    endWorld   = { x: (ex + 0.5) * cellSize, y: (ey + 0.5) * cellSize };
                }
                // Only create a path if the start and end positions differ by more than a
                // small threshold to avoid zero‑length paths.
                const dx = endWorld.x - startWorld.x;
                const dy = endWorld.y - startWorld.y;
                if (Math.hypot(dx, dy) <= 5) {
                    return;
                }
                // Invoke the global createVehiclePath() function.  This will
                // automatically handle linking to existing paths and branching at
                // junctions.
                if (typeof createVehiclePath === 'function') {
                    createVehiclePath(startWorld.x, startWorld.y, endWorld.x, endWorld.y);
                    // Clear any programmatic highlight and preview arrow once the path has been created
                    if (typeof window !== 'undefined') {
                        window.programmaticVehicleHighlightStart = null;
                        window.programmaticVehicleHighlightEnd = null;
                        window.programmaticVehiclePreviewArrow = null;
                    }
                    // Redraw and update the UI so the new path is visible and counts
                    // reflect any new vehicles that may spawn.
                    if (typeof render === 'function') {
                        render();
                    }
                    if (typeof updateUI === 'function') {
                        updateUI();
                    }
                }
            });
        }

        // ----------------------------------------------------------------------
        // Input listeners for programmatic vehicle path definition
        //
        // As the user enters grid coordinates into the four textboxes, we
        // dynamically update highlight overlays on the canvas to indicate the
        // selected row/column or cell.  When both start and end cells are
        // fully specified, an arrow is drawn from the start to the end.  If
        // any coordinate falls outside the current grid extents, the
        // offending input is coloured red and the instructions box is
        // temporarily replaced with an out‑of‑bounds warning.
        const startXInput = document.getElementById('vehicleStartX');
        const startYInput = document.getElementById('vehicleStartY');
        const endXInput   = document.getElementById('vehicleEndX');
        const endYInput   = document.getElementById('vehicleEndY');

        // Preserve the original instructions text so we can restore it after an
        // out‑of‑bounds warning.  This capture occurs once on first use.
        if (typeof window !== 'undefined' && !window.originalModeIndicatorTextForProgrammatic) {
            const indicatorEl = document.getElementById('modeIndicator');
            window.originalModeIndicatorTextForProgrammatic = indicatorEl ? indicatorEl.textContent : '';
        }

        function updateProgrammaticHighlights() {
            // Helper to parse an input value into either a valid integer or null
            function parseValue(val) {
                if (val === '' || val === undefined || val === null) return null;
                const n = parseInt(val);
                return Number.isNaN(n) ? null : n;
            }
            // Read values from the four inputs
            const sxVal = parseValue(startXInput?.value);
            const syVal = parseValue(startYInput?.value);
            const exVal = parseValue(endXInput?.value);
            const eyVal = parseValue(endYInput?.value);
            // Determine grid bounds if gridManager is initialised
            let maxX = null;
            let maxY = null;
            if (typeof gridManager !== 'undefined' && gridManager) {
                maxX = gridManager.cols - 1;
                maxY = gridManager.rows - 1;
            }
            // Flags to indicate if any input is out of bounds
            let outOfBounds = false;
            // Utility to set colour on an input field
            function setColour(inputEl, isInvalid) {
                if (!inputEl) return;
                if (isInvalid) {
                    inputEl.style.color = '#ff5555';
                } else {
                    inputEl.style.color = '';
                }
            }
            // Validate each coordinate within bounds when both bounds and value exist
            if (maxX !== null) {
                // Start X
                const invalidSX = sxVal !== null && (sxVal < 0 || sxVal > maxX);
                setColour(startXInput, invalidSX);
                if (invalidSX) outOfBounds = true;
                // End X
                const invalidEX = exVal !== null && (exVal < 0 || exVal > maxX);
                setColour(endXInput, invalidEX);
                if (invalidEX) outOfBounds = true;
            }
            if (maxY !== null) {
                // Start Y
                const invalidSY = syVal !== null && (syVal < 0 || syVal > maxY);
                setColour(startYInput, invalidSY);
                if (invalidSY) outOfBounds = true;
                // End Y
                const invalidEY = eyVal !== null && (eyVal < 0 || eyVal > maxY);
                setColour(endYInput, invalidEY);
                if (invalidEY) outOfBounds = true;
            }
            // Update the instructions panel if out of bounds
            const indicatorEl = document.getElementById('modeIndicator');
            if (indicatorEl) {
                if (outOfBounds) {
                    indicatorEl.textContent = 'This is out of bounds.';
                } else if (window.originalModeIndicatorTextForProgrammatic) {
                    indicatorEl.textContent = window.originalModeIndicatorTextForProgrammatic;
                }
            }
            // Compute highlight instructions for start and end separately
            let startHighlight = null;
            let endHighlight = null;
            // Determine start highlight type
            if (sxVal !== null || syVal !== null) {
                if (sxVal !== null && syVal !== null) {
                    startHighlight = { type: 'cell', x: sxVal, y: syVal };
                } else if (sxVal !== null) {
                    startHighlight = { type: 'col', index: sxVal };
                } else if (syVal !== null) {
                    startHighlight = { type: 'row', index: syVal };
                }
            }
            // Determine end highlight type
            if (exVal !== null || eyVal !== null) {
                if (exVal !== null && eyVal !== null) {
                    endHighlight = { type: 'cell', x: exVal, y: eyVal };
                } else if (exVal !== null) {
                    endHighlight = { type: 'col', index: exVal };
                } else if (eyVal !== null) {
                    endHighlight = { type: 'row', index: eyVal };
                }
            }
            // Assign the highlights to global window so animation.js can render them
            if (typeof window !== 'undefined') {
                window.programmaticVehicleHighlightStart = startHighlight;
                window.programmaticVehicleHighlightEnd = endHighlight;
            }
            // Automatically enable the grid overlay when any coordinate is entered.
            // Without the grid visible, the row/column highlights would not
            // correspond to visible cell boundaries.  If no values are present,
            // leave the user's grid preference unchanged.
            const anyInput = (sxVal !== null || syVal !== null || exVal !== null || eyVal !== null);
            if (anyInput) {
                if (typeof window !== 'undefined') {
                    if (typeof showGrid !== 'undefined') {
                        showGrid = true;
                    } else {
                        window.showGrid = true;
                    }
                }
                // Check the grid checkbox in the UI to reflect the state
                const gridCheckbox = document.getElementById('showGrid');
                if (gridCheckbox && !gridCheckbox.checked) {
                    gridCheckbox.checked = true;
                }
            }
            // Compute arrow preview when both start and end cells are fully specified and valid
            let arrowInfo = null;
            if (!outOfBounds && sxVal !== null && syVal !== null && exVal !== null && eyVal !== null) {
                // Derive world positions for start and end cell centres
                let cs = 40;
                if (typeof gridManager !== 'undefined' && gridManager) {
                    cs = gridManager.cellSize || cs;
                }
                // If gridManager provides gridToWorld, prefer using it for accuracy
                let startWorld, endWorld;
                if (typeof gridManager !== 'undefined' && gridManager && typeof gridManager.gridToWorld === 'function') {
                    startWorld = gridManager.gridToWorld(sxVal, syVal);
                    endWorld   = gridManager.gridToWorld(exVal, eyVal);
                } else {
                    startWorld = { x: (sxVal + 0.5) * cs, y: (syVal + 0.5) * cs };
                    endWorld   = { x: (exVal + 0.5) * cs, y: (eyVal + 0.5) * cs };
                }
                arrowInfo = { sx: startWorld.x, sy: startWorld.y, ex: endWorld.x, ey: endWorld.y };
            }
            if (typeof window !== 'undefined') {
                window.programmaticVehiclePreviewArrow = arrowInfo;
            }
            // Redraw the canvas to reflect new highlights and arrow
            if (typeof render === 'function') {
                render();
            }
        }

        // Attach the update handler to all four inputs on the 'input' event.  The
        // input event fires whenever the value changes, including via typing,
        // paste, or mouse wheel on numeric fields.
        [startXInput, startYInput, endXInput, endYInput].forEach(el => {
            if (el) {
                el.addEventListener('input', updateProgrammaticHighlights);
            }
        });

        // Erase repulsion mode
        const eraseRepulsionBtnEl = document.getElementById('eraseRepulsionBtn');
        if (eraseRepulsionBtnEl) {
            eraseRepulsionBtnEl.addEventListener('click', () => {
                toggleToolMode('eraseRepulsionBtn', 'eraseRepulsion', 'Click and drag to erase wall repulsion');
            });
        }
        
        document.getElementById('deleteBtn').addEventListener('click', () => {
            toggleToolMode('deleteBtn', 'delete', 'Click on walls or fires to delete them');
        });
        
        document.getElementById('gridWallBtn').addEventListener('click', () => {
            const btn = document.getElementById('gridWallBtn');
            const wasActive = btn.classList.contains('tool-active');
            
            // Deactivate all tools first
            deactivateAllToolButtons();
            
            // Turn off gate placement mode
            if (typeof window.disableGatePlacementMode === 'function') {
                window.disableGatePlacementMode();
            }
            
            if (wasActive) {
                // Was active, now deactivate
                gridWallMode = false;
                gridExitMode = false;
                showGridOverlay = false;
                currentMode = 'none';
                btn.textContent = 'Grid Walls';
                document.getElementById('modeIndicator').textContent = 'Select a tool from the left panel';
            } else {
                // Activate
                gridWallMode = true;
                gridExitMode = false;
                showGridOverlay = true;
                currentMode = 'gridWall';
                btn.classList.add('tool-active');
                btn.textContent = 'Exit Grid Mode';
                document.getElementById('modeIndicator').textContent = 'Click on grid cells to toggle walls. Grid overlay is shown.';
            }
        });

        // Add Gates button - cycles through directions when clicked (SPECIAL - not toggleable)
        const addGateBtn = document.getElementById('addGateBtn');
        if (addGateBtn) {
            addGateBtn.addEventListener('click', () => {
                // Toggle/cycle gate placement mode
                if (typeof window.toggleGatePlacementMode === 'function') {
                    const direction = window.toggleGatePlacementMode();
                    
                    // Enable grid overlay for placement
                    showGridOverlay = true;
                    currentMode = 'addGate';
                    
                    // Reset gated destination button if it was active
                    const gatedBtn = document.getElementById('addGatedDestBtn');
                    if (gatedBtn) {
                        gatedBtn.textContent = 'Gated Destination';
                        gatedBtn.classList.remove('tool-active');
                    }
                    
                    document.getElementById('modeIndicator').textContent = 
                        `Click on a Grid Wall to place a ${direction.toUpperCase()} facing gate (3 wall cells required)`;
                }
            });
        }

        // Add Gated Destination button
        const addGatedDestBtn = document.getElementById('addGatedDestBtn');
        if (addGatedDestBtn) {
            addGatedDestBtn.addEventListener('click', () => {
                const wasActive = addGatedDestBtn.classList.contains('tool-active');
                
                // Deactivate all tools first
                deactivateAllToolButtons();
                
                if (wasActive) {
                    // Was active, now deactivate
                    showGridOverlay = gridWallMode || gridExitMode;
                    currentMode = 'none';
                    document.getElementById('modeIndicator').textContent = 'Select a tool from the left panel';
                    return;
                }
                
                // Disable other modes
                if (typeof window.disableGatePlacementMode === 'function') {
                    window.disableGatePlacementMode();
                }
                gridWallMode = false;
                gridExitMode = false;
                
                // Enable gated destination placement
                currentMode = 'addGatedDestination';
                showGridOverlay = true;
                addGatedDestBtn.classList.add('tool-active');
                addGatedDestBtn.textContent = 'Exit Gated Mode';
                document.getElementById('modeIndicator').textContent = 
                    'Click on the canvas to place a Gated Destination (Type 9 agents must pass through a gate first)';
            });
        }

        // Grid Exit button toggle
        const gridExitButton = document.getElementById('gridExitBtn');
        if (gridExitButton) {
            gridExitButton.addEventListener('click', () => {
                const wasActive = gridExitButton.classList.contains('tool-active');
                
                // Deactivate all tools first
                deactivateAllToolButtons();
                
                // Turn off gate placement mode
                if (typeof window.disableGatePlacementMode === 'function') {
                    window.disableGatePlacementMode();
                }
                
                if (wasActive) {
                    // Was active, now deactivate
                    gridWallMode = false;
                    gridExitMode = false;
                    showGridOverlay = false;
                    currentMode = 'none';
                    gridExitButton.textContent = 'Grid Exits';
                    document.getElementById('modeIndicator').textContent = 'Select a tool from the left panel';
                } else {
                    // Activate
                    gridWallMode = false;
                    gridExitMode = true;
                    showGridOverlay = true;
                    currentMode = 'gridExit';
                    gridExitButton.classList.add('tool-active');
                    gridExitButton.textContent = 'Exit Grid Exit Mode';
                    document.getElementById('modeIndicator').textContent = 'Click on grid cells to toggle exits. Grid overlay is shown.';
                }
            });
        }
        
        // Selection and queue functionality
        document.getElementById('selectAgentsBtn').addEventListener('click', () => {
            toggleToolMode('selectAgentsBtn', 'selectAgents', 'Drag to select multiple agents');
        });
        
        
        // Enhanced formation button functionality
        document.getElementById('queueBtn').addEventListener('click', () => {
            if (selectedAgents.length > 0) {
                // Calculate formation center
                const centerX = selectedAgents.reduce((sum, agent) => sum + agent.x, 0) / selectedAgents.length;
                const centerY = selectedAgents.reduce((sum, agent) => sum + agent.y, 0) / selectedAgents.length;
                
                // Create evacuation queue formation
                const positions = createEvacuationFormation(selectedAgents, 'evacuation_queue');
                
                // Assign positions to agents
                const leader = assignEvacuationPositions(selectedAgents, positions);
                
                // Clear any existing formation monitoring
                if (window.formationCheckInterval) {
                    clearInterval(window.formationCheckInterval);
                }
                
                // Set up formation state
                window.formationDestination = null; // Will use Exit destination automatically
                
                document.getElementById('modeIndicator').textContent = 
                    `Emergency evacuation queue formed with ${selectedAgents.length} agents. Leader: ${leader ? leader.type : 'None'}`;
            } else {
                document.getElementById('modeIndicator').textContent = 'No agents selected. Use "Select Agents" first.';
            }
        });
        
        // Break Formation functionality (updated)
        document.getElementById('breakFormationBtn').addEventListener('click', () => {
            let brokenCount = 0;
            
            // Reset all agents to their default behaviors
            agents.forEach(agent => {
                if (agent.isInFormation || agent.isQueuing || agent.isQueueHead) {
                    // Clear formation states
                    agent.isInFormation = false;
                    agent.formationPosition = null;
                    agent.formationLeader = null;
                    agent.isFormationLeader = false;
                    
                    // Clear old queue states
                    agent.isQueuing = false;
                    agent.queueTarget = null;
                    agent.queuePosition = null;
                    agent.queueLeader = null;
                    agent.isQueueHead = false;
                    agent.formationComplete = false;
                    
                    // Clear movement states
                    agent.currentPath = null;
                    agent.lastPathRequest = 0;
                    agent.tempDestination = null;
                    
                    // Reset to default behavior based on agent type
                    if (agent.type === 2) {
                        agent.isExploring = true;
                        agent.canSeeDestination = false;
                    } else if (agent.type === 3 || agent.type === 4) {
                        agent.targetAgent = null;
                    }
                    
                    brokenCount++;
                }
            });
            
            // Clear global formation state
            window.formationDestination = null;
            
            if (brokenCount > 0) {
                document.getElementById('modeIndicator').textContent = `Formation broken! ${brokenCount} agents returned to default behavior`;
            } else {
                document.getElementById('modeIndicator').textContent = 'No formation to break';
            }
        });
        
        // Flowfield toggle functionality.  When enabled, Type 6 agents follow
        // precomputed flowfields toward exits.  When disabled, they wander randomly.
        const flowfieldBtn = document.getElementById('flowfieldBtn');
        if (flowfieldBtn) {
            flowfieldBtn.addEventListener('click', () => {
                flowfieldEnabled = !flowfieldEnabled;
                window.flowfieldEnabled = flowfieldEnabled;
                const button = document.getElementById('flowfieldBtn');
                if (flowfieldEnabled) {
                    button.textContent = 'Flowfield: ON';
                    button.className = 'success-btn';
                    // If simulation is running, compute flowfield immediately
                    if (typeof isRunning !== 'undefined' && isRunning) {
                        if (typeof computeFlowField === 'function') {
                            computeFlowField();
                        }
                    } else {
                        // Mark that flowfield needs to be computed when simulation starts
                        flowfieldNeedsUpdate = true;
                        window.flowfieldNeedsUpdate = true;
                    }
                    document.getElementById('modeIndicator').textContent = 'Flowfield enabled - Type 6 agents will follow flowfield navigation';
                } else {
                    button.textContent = 'Flowfield: OFF';
                    button.className = 'info-btn';
                    // Disable flowfield: clear vectors
                    if (gridManager) {
                        gridManager.flowField = null;
                    }
                    document.getElementById('modeIndicator').textContent = 'Flowfield disabled - Type 6 agents will wander randomly';
                }
            });
        }
        
        // Agents popup functionality
        document.getElementById('agentsBlock').addEventListener('click', () => {
            showAgentsPopup();
        });

        // Management buttons
        document.getElementById('addRandomBtn').addEventListener('click', () => {
            for (let i = 0; i < 10; i++) {
                // Generate random coordinates within the visible canvas, then
                // translate them into global coordinates using the current
                // view offsets.  Without this translation, all random agents
                // would spawn in the top-left quadrant regardless of the
                // active minimap selection.
                const localX = Math.random() * (canvas.width - 40) + 20;
                const localY = Math.random() * (canvas.height - 40) + 20;
                const globalX = localX + (typeof viewOffsetX !== 'undefined' ? viewOffsetX : 0);
                const globalY = localY + (typeof viewOffsetY !== 'undefined' ? viewOffsetY : 0);
                const rand = Math.random();
                let type;
                if (rand < 0.25) {
                    type = 0; // 25% Type 0 (Smart Agents)
                } else if (rand < 0.55) {
                    type = 1; // 30% Type 1
                } else if (rand < 0.8) {
                    type = 2; // 25% Type 2
                } else {
                    type = 3; // 20% Type 3
                }
                agents.push(new Agent(globalX, globalY, type));
            }
            render();
            updateUI();
        });
        
        document.getElementById('clearAgentsBtn').addEventListener('click', () => {
            agents = [];
            render();
            updateUI();
        });
        
        document.getElementById('clearWallsBtn').addEventListener('click', () => {
            walls = [];
            doors = [];
            updatePathfinding();
            render();
            updateUI();
        });
        
        document.getElementById('clearFiresBtn').addEventListener('click', () => {
            // Remove invisible walls for all fires
            for (const fire of fires) {
                fire.removeInvisibleWalls();
            }
            fires = [];
            updatePathfinding(); // Update pathfinding to remove fire obstacles
            render();
            updateUI();
        });
        
        document.getElementById('clearDestinationBtn').addEventListener('click', () => {
            destinations = [];
            render();
            updateUI();
        });
        
        function loadScenarioFromFile(file) {
            const reader = new FileReader();
            reader.onload = function(e) {
                try {
                    // Execute the loaded JavaScript code
                    eval(e.target.result);
                } catch (error) {
                    alert('Error loading scenario: ' + error.message);
                }
            };
            reader.readAsText(file);
        }
        
        // Save and Load Scenario Event Handlers
        document.getElementById('saveScenarioBtn').addEventListener('click', () => {
            saveCurrentScenario();
        });
        
        document.getElementById('loadScenarioBtn').addEventListener('click', () => {
            document.getElementById('loadScenarioFile').click();
        });
        
        document.getElementById('loadScenarioFile').addEventListener('change', (e) => {
            const file = e.target.files[0];
            if (file) {
                loadScenarioFromFile(file);
                // Reset the file input so the same file can be loaded again
                e.target.value = '';
            }
        });

        // Create Scenario from Image
        const createScenarioBtn = document.getElementById('createScenarioBtn');
        const imageFileInput = document.getElementById('imageFileInput');
        if (createScenarioBtn && imageFileInput) {
            createScenarioBtn.addEventListener('click', () => {
                // Trigger hidden file input for image selection
                imageFileInput.click();
            });
            imageFileInput.addEventListener('change', (e) => {
                const file = e.target.files[0];
                if (file) {
                    const reader = new FileReader();
                    reader.onload = function(evt) {
                        // Clear existing scene: remove agents, walls, fires, destinations
                        agents = [];
                        walls = [];
                        doors = [];
                        for (const fire of fires) { fire.removeInvisibleWalls(); }
                        fires = [];
                        destinations = [];
                        // Clear grid data
                        if (typeof gridManager !== 'undefined' && gridManager) {
                            if (gridManager.clearGridCellWalls) gridManager.clearGridCellWalls();
                            if (gridManager.clearGridCellExits) gridManager.clearGridCellExits();
                        }
                        if (window.gridExitDestMap) window.gridExitDestMap.clear();
                        // Import image into grid
                        importImageToGrid(evt.target.result);
                    };
                    reader.readAsDataURL(file);
                    // Reset file input to allow same file again
                    e.target.value = '';
                }
            });
        }

        
        // Scenario buttons
        document.getElementById('corridorBtn').addEventListener('click', () => {
            agents = [];
            walls = [];
            doors = [];
            destinations = [];
            
            // Compute global offsets so the corridor scenario appears in the
            // currently active minimap quadrant.  Use 0 if viewOffsetX/Y
            // are not defined (fallback for original single-canvas mode).
            const offsetX = (typeof viewOffsetX !== 'undefined' ? viewOffsetX : 0);
            const offsetY = (typeof viewOffsetY !== 'undefined' ? viewOffsetY : 0);

            // Create corridor walls translated by the offsets
            walls.push(new Wall(100 + offsetX, 150 + offsetY, 600 + offsetX, 150 + offsetY));
            walls.push(new Wall(100 + offsetX, 250 + offsetY, 600 + offsetX, 250 + offsetY));
            walls.push(new Wall(100 + offsetX, 150 + offsetY, 100 + offsetX, 250 + offsetY));

            // Add agents (mix of types) in the global coordinate space
            for (let i = 0; i < 20; i++) {
                const localX = 120 + Math.random() * 200;
                const localY = 170 + Math.random() * 60;
                const globalX = localX + offsetX;
                const globalY = localY + offsetY;
                const type = Math.random() < 0.6 ? 1 : 2;
                agents.push(new Agent(globalX, globalY, type));
            }

            // Set destination translated to global coordinates
            destinations.push(new Destination(650 + offsetX, 200 + offsetY));
            
            updatePathfinding();
            render();
            updateUI();
        });
        
        document.getElementById('roomBtn').addEventListener('click', () => {
            agents = [];
            walls = [];
            doors = [];
            destinations = [];
            
            // Compute global offsets for the active minimap quadrant
            const offsetX = (typeof viewOffsetX !== 'undefined' ? viewOffsetX : 0);
            const offsetY = (typeof viewOffsetY !== 'undefined' ? viewOffsetY : 0);

            // Create room walls with offsets
            walls.push(new Wall(200 + offsetX, 200 + offsetY, 600 + offsetX, 200 + offsetY));
            walls.push(new Wall(600 + offsetX, 200 + offsetY, 600 + offsetX, 400 + offsetY));
            walls.push(new Wall(600 + offsetX, 400 + offsetY, 200 + offsetX, 400 + offsetY));
            walls.push(new Wall(200 + offsetX, 400 + offsetY, 200 + offsetX, 300 + offsetY));
            walls.push(new Wall(200 + offsetX, 250 + offsetY, 200 + offsetX, 200 + offsetY));

            // Add agents (mix of types) in global coordinates
            for (let i = 0; i < 30; i++) {
                const localX = 220 + Math.random() * 360;
                const localY = 220 + Math.random() * 160;
                const globalX = localX + offsetX;
                const globalY = localY + offsetY;
                const type = Math.random() < 0.5 ? 1 : 2;
                agents.push(new Agent(globalX, globalY, type));
            }

            // Set destination in global coordinates
            destinations.push(new Destination(200 + offsetX, 275 + offsetY));
            
            updatePathfinding();
            render();
            updateUI();
        });
        
        document.getElementById('bottleneckBtn').addEventListener('click', () => {
            agents = [];
            walls = [];
            doors = [];
            destinations = [];
            
            // Compute global offsets for the active minimap quadrant
            const offsetX = (typeof viewOffsetX !== 'undefined' ? viewOffsetX : 0);
            const offsetY = (typeof viewOffsetY !== 'undefined' ? viewOffsetY : 0);

            // Create bottleneck walls with offsets
            walls.push(new Wall(300 + offsetX, 100 + offsetY, 300 + offsetX, 180 + offsetY));
            walls.push(new Wall(300 + offsetX, 220 + offsetY, 300 + offsetX, 300 + offsetY));

            // Add agents (mix of types) in global coordinates
            for (let i = 0; i < 25; i++) {
                const localX = 100 + Math.random() * 150;
                const localY = 120 + Math.random() * 160;
                const globalX = localX + offsetX;
                const globalY = localY + offsetY;
                const type = Math.random() < 0.6 ? 1 : 2;
                agents.push(new Agent(globalX, globalY, type));
            }

            // Set destination in global coordinates
            destinations.push(new Destination(500 + offsetX, 200 + offsetY));
            
            updatePathfinding();
            render();
            updateUI();
        });
        
        document.getElementById('mazeBtn').addEventListener('click', () => {
            agents = [];
            walls = [];
            doors = [];
            destinations = [];
            
            // Compute global offsets for the active minimap quadrant
            const offsetX = (typeof viewOffsetX !== 'undefined' ? viewOffsetX : 0);
            const offsetY = (typeof viewOffsetY !== 'undefined' ? viewOffsetY : 0);

            // Create complex maze walls translated by offsets
            walls.push(new Wall(100 + offsetX, 100 + offsetY, 300 + offsetX, 100 + offsetY));
            walls.push(new Wall(400 + offsetX, 100 + offsetY, 700 + offsetX, 100 + offsetY));
            walls.push(new Wall(100 + offsetX, 100 + offsetY, 100 + offsetX, 200 + offsetY));
            walls.push(new Wall(300 + offsetX, 100 + offsetY, 300 + offsetX, 200 + offsetY));
            walls.push(new Wall(400 + offsetX, 100 + offsetY, 400 + offsetX, 200 + offsetY));
            walls.push(new Wall(700 + offsetX, 100 + offsetY, 700 + offsetX, 300 + offsetY));
            walls.push(new Wall(200 + offsetX, 200 + offsetY, 400 + offsetX, 200 + offsetY));
            walls.push(new Wall(500 + offsetX, 200 + offsetY, 700 + offsetX, 200 + offsetY));
            walls.push(new Wall(100 + offsetX, 300 + offsetY, 300 + offsetX, 300 + offsetY));
            walls.push(new Wall(400 + offsetX, 300 + offsetY, 600 + offsetX, 300 + offsetY));
            walls.push(new Wall(200 + offsetX, 200 + offsetY, 200 + offsetX, 300 + offsetY));
            walls.push(new Wall(500 + offsetX, 200 + offsetY, 500 + offsetX, 300 + offsetY));

            // Add agents (mix of types) in global coordinates
            for (let i = 0; i < 15; i++) {
                const localX = 120 + Math.random() * 60;
                const localY = 120 + Math.random() * 60;
                const globalX = localX + offsetX;
                const globalY = localY + offsetY;
                const type = Math.random() < 0.4 ? 1 : 2;
                agents.push(new Agent(globalX, globalY, type));
            }

            // Set destination in global coordinates
            destinations.push(new Destination(650 + offsetX, 250 + offsetY));
            
            updatePathfinding();
            render();
            updateUI();
        });
        
        document.getElementById('classroomBtn').addEventListener('click', () => {
            agents = [];
            walls = [];
            doors = [];
            // Remove invisible walls for all fires before clearing
            for (const fire of fires) {
                fire.removeInvisibleWalls();
            }
            fires = [];
            destinations = [];
            
            // Compute global offsets for the active minimap quadrant
            const offsetX = (typeof viewOffsetX !== 'undefined' ? viewOffsetX : 0);
            const offsetY = (typeof viewOffsetY !== 'undefined' ? viewOffsetY : 0);

            // Create classroom walls (rectangular room with exit at top-left)
            const roomLeft = 150 + offsetX;
            const roomRight = 650 + offsetX;
            const roomTop = 100 + offsetY;
            const roomBottom = 350 + offsetY;
            const exitWidth = 50; // Width of exit

            // Top wall with exit at left corner (right of exit)
            walls.push(new Wall(roomLeft + exitWidth, roomTop, roomRight, roomTop));
            
            // Bottom wall (complete)
            walls.push(new Wall(roomLeft, roomBottom, roomRight, roomBottom));
            
            // Left wall with gap for exit (below exit)
            walls.push(new Wall(roomLeft, roomTop + exitWidth, roomLeft, roomBottom));
            
            // Right wall (complete)
            walls.push(new Wall(roomRight, roomTop, roomRight, roomBottom));
            
            // Create 3x8 matrix of Type 3 agents (students) - properly positioned within classroom
            const startX = roomLeft + 50; // Start well inside the left wall
            const startY = roomTop + 80;  // Start well inside the top wall
            const spacingX = 60;
            const spacingY = 30;
            const maxX = roomRight - 50;  // Don't go too close to right wall
            
            for (let row = 0; row < 3; row++) {
                for (let col = 0; col < 8; col++) {
                    const x = startX + col * spacingX;
                    const y = startY + row * spacingY;
                    // Only place agent if it's within the classroom bounds
                    if (x < maxX && y < roomBottom - 50) {
                        agents.push(new Agent(x, y, 3)); // Type 3 (Followers)
                    }
                }
            }
            
            // Add one Type 2 agent (teacher) above the students, centered
            const teacherX = startX + 3.5 * spacingX; // Center of the student formation
            const teacherY = startY - 40; // Above the students
            if (teacherX < maxX) {
                agents.push(new Agent(teacherX, teacherY, 2));
            }

            // Set destination at the top-left exit (global coordinates)
            destinations.push(new Destination(roomLeft + exitWidth/2, roomTop - 20));
            
            updatePathfinding();
            render();
            updateUI();
        });
        
        // LLM Provider Selection
        document.getElementById('llmProvider').addEventListener('change', (e) => {
            const provider = e.target.value;
            const geminiConfig = document.getElementById('geminiConfig');
            const ollamaConfig = document.getElementById('ollamaConfig');
            
            if (provider === 'gemini') {
                geminiConfig.style.display = 'block';
                ollamaConfig.style.display = 'none';
            } else if (provider === 'ollama') {
                geminiConfig.style.display = 'none';
                ollamaConfig.style.display = 'block';
            }
        });
        
        // AI Scenario Generator
        document.getElementById('generateScenarioBtn').addEventListener('click', async () => {
            const provider = document.getElementById('llmProvider').value;
            const prompt = document.getElementById('scenarioPrompt').value.trim();
            const progressDiv = document.getElementById('generationProgress');
            
            if (!prompt) {
                progressDiv.textContent = 'Error: Please enter a scenario description';
                progressDiv.style.color = '#ff4444';
                return;
            }
            
            // Validate provider-specific requirements
            if (provider === 'gemini') {
                const apiKey = document.getElementById('geminiApiKey').value.trim();
                if (!apiKey) {
                    progressDiv.textContent = 'Error: Please enter your Gemini API key';
                    progressDiv.style.color = '#ff4444';
                    return;
                }
            } else if (provider === 'ollama') {
                const ollamaUrl = document.getElementById('ollamaUrl').value.trim();
                const ollamaModel = document.getElementById('ollamaModel').value.trim();
                if (!ollamaUrl || !ollamaModel) {
                    progressDiv.textContent = 'Error: Please enter Ollama URL and model name';
                    progressDiv.style.color = '#ff4444';
                    return;
                }
            }
            
            try {
                progressDiv.textContent = `Generating scenario with ${provider === 'gemini' ? 'Gemini' : 'Ollama'}...`;
                progressDiv.style.color = '#00ffff';
                
                let response;
                if (provider === 'gemini') {
                    const apiKey = document.getElementById('geminiApiKey').value.trim();
                    response = await generateScenarioWithGemini(apiKey, prompt);
                } else if (provider === 'ollama') {
                    const ollamaUrl = document.getElementById('ollamaUrl').value.trim();
                    const ollamaModel = document.getElementById('ollamaModel').value.trim();
                    response = await generateScenarioWithOllama(ollamaUrl, ollamaModel, prompt);
                }
                
                progressDiv.textContent = 'Parsing and creating scenario...';

                // Parse and apply the generated scenario
                await applyGeneratedScenario(response);

                progressDiv.textContent = 'Scenario generated successfully!';
                progressDiv.style.color = '#4CAF50';

                // Clear the progress message after 3 seconds
                setTimeout(() => {
                    progressDiv.textContent = '';
                }, 3000);
                
            } catch (error) {
                console.error('Error generating scenario:', error);
                
                // Provide specific error messages based on error type
                let errorMessage = error.message;
                if (error.message.includes('503')) {
                    errorMessage = 'Gemini API temporarily unavailable (503). Please try again in a few moments.';
                } else if (error.message.includes('429')) {
                    errorMessage = 'Rate limit exceeded. Please wait a moment and try again.';
                } else if (error.message.includes('400')) {
                    errorMessage = 'Invalid request. Please check your prompt and try again.';
                } else if (error.message.includes('401') || error.message.includes('403')) {
                    errorMessage = 'API key invalid or unauthorized. Please check your API key.';
                }
                
                progressDiv.innerHTML = `${errorMessage}<br><small style="color: #888;">You can also try the pre-built scenarios below while the API recovers.</small>`;
                progressDiv.style.color = '#ff4444';
            }
        });
        // Management buttons
        document.getElementById('addRandomBtn').addEventListener('click', () => {
            for (let i = 0; i < 10; i++) {
                const localX = Math.random() * (canvas.width - 40) + 20;
                const localY = Math.random() * (canvas.height - 40) + 20;
                const globalX = localX + (typeof viewOffsetX !== 'undefined' ? viewOffsetX : 0);
                const globalY = localY + (typeof viewOffsetY !== 'undefined' ? viewOffsetY : 0);
                const rand = Math.random();
                let type;
                if (rand < 0.25) {
                    type = 0; // 25% Type 0 (Smart Agents)
                } else if (rand < 0.55) {
                    type = 1; // 30% Type 1
                } else if (rand < 0.8) {
                    type = 2; // 25% Type 2
                } else {
                    type = 3; // 20% Type 3
                }
                agents.push(new Agent(globalX, globalY, type));
            }
            render();
            updateUI();
        });
        
        document.getElementById('clearAgentsBtn').addEventListener('click', () => {
            agents = [];
            render();
            updateUI();
        });
        
        document.getElementById('clearWallsBtn').addEventListener('click', () => {
            walls = [];
            doors = [];
            updatePathfinding();
            render();
            updateUI();
        });
        
        document.getElementById('clearFiresBtn').addEventListener('click', () => {
            // Remove invisible walls for all fires
            for (const fire of fires) {
                fire.removeInvisibleWalls();
            }
            fires = [];
            updatePathfinding(); // Update pathfinding to remove fire obstacles
            render();
            updateUI();
        });
        
        document.getElementById('clearDestinationBtn').addEventListener('click', () => {
            destinations = [];
            render();
            updateUI();
        });
        
        // Save and Load Scenario Functions
        function saveCurrentScenario() {
            // Prompt user for scenario name
            const scenarioName = prompt("Enter a name for your scenario:", "my_custom_scenario");
            if (!scenarioName) {
                return; // User cancelled
            }
            const cleanName = scenarioName.replace(/[^a-zA-Z0-9_-]/g, '_');
            // Compute the indices of walls that belong to road boundaries so they can be excluded
            const roadWallIndices2 = new Set();
            if (typeof roads !== 'undefined' && roads && Array.isArray(roads)) {
                roads.forEach(r => {
                    if (r && Array.isArray(r.wallIndices)) {
                        r.wallIndices.forEach(idx => {
                            if (typeof idx === 'number' && idx >= 0) {
                                roadWallIndices2.add(idx);
                            }
                        });
                    }
                });
            }
            // Filter out road boundary walls and invisible walls (fire barriers); save only user‑drawn walls
            const filteredWalls2 = walls.filter((w, idx) => !roadWallIndices2.has(idx) && !w.isInvisible);
            // Separate drawn roads from vehicle paths and prepare a mapping for crosswalk indices.
            const roadsList2 = [];
            const vehiclePathsList2 = [];
            const roadIndexMap2 = new Map();
            if (typeof roads !== 'undefined' && Array.isArray(roads)) {
                roads.forEach((r, idx) => {
                    if (!r) return;
                    const base = {
                        start: { x: r.start && typeof r.start.x === 'number' ? r.start.x : 0, y: r.start && typeof r.start.y === 'number' ? r.start.y : 0 },
                        end: { x: r.end && typeof r.end.x === 'number' ? r.end.x : 0, y: r.end && typeof r.end.y === 'number' ? r.end.y : 0 },
                        dropoffLanes: Array.isArray(r.dropoffLanes) ? r.dropoffLanes.slice() : undefined,
                        skipSpawn: !!r.skipSpawn,
                        mapIndex: (typeof r.mapIndex === 'number') ? r.mapIndex : 0
                    };
                    if (r.isVehiclePath) {
                        vehiclePathsList2.push(base);
                    } else {
                        roadIndexMap2.set(idx, roadsList2.length);
                        roadsList2.push(base);
                    }
                });
            }
            // Build crosswalk list referencing only roadsList2.  Skip crosswalks attached to vehicle paths.
            const crosswalkList2 = [];
            if (typeof crosswalks !== 'undefined' && Array.isArray(crosswalks)) {
                crosswalks.forEach(cw => {
                    if (!cw) return;
                    const newIdx = roadIndexMap2.get(cw.roadIndex);
                    if (newIdx !== undefined) {
                        crosswalkList2.push({
                            roadIndex: newIdx,
                            t: cw.t,
                            state: cw.state,
                            lastChange: cw.lastChange
                        });
                    }
                });
            }
            // Collect scenario data into simple arrays/objects, including separate roads and vehicle paths, spawn points and rate
            const scenarioData = {
                agents: agents.map(a => ({ x: a.x, y: a.y, type: a.type })),
                walls: filteredWalls2.map(w => ({ x1: w.x1, y1: w.y1, x2: w.x2, y2: w.y2, mapIndex: w.mapIndex || 0 })),
                fires: fires.map(f => ({ x: f.x, y: f.y, radius: f.radius, mapIndex: f.mapIndex || 0 })),
                destinations: destinations.map(d => ({ x: d.x, y: d.y, radius: d.radius, isGridExit: !!d.isGridExit, mapIndex: d.mapIndex || 0 })),
                gridWalls: (typeof gridManager !== 'undefined' && gridManager && gridManager.gridCellWalls)
                    ? Array.from(gridManager.gridCellWalls).map(key => {
                        const [gx, gy] = key.split(',').map(Number);
                        return { gridX: gx, gridY: gy };
                    }) : [],
                gridExits: (typeof gridManager !== 'undefined' && gridManager && gridManager.gridCellExits)
                    ? Array.from(gridManager.gridCellExits).map(key => {
                        const [gx, gy] = key.split(',').map(Number);
                        return { gridX: gx, gridY: gy };
                    }) : [],
                // Gates data
                gates: (typeof window.gates !== 'undefined' && Array.isArray(window.gates))
                    ? window.gates.map(g => ({
                        x: g.x,
                        y: g.y,
                        direction: g.direction,
                        width: g.width || 30,
                        gridCells: g.gridCells || []
                    })) : [],
                // Gated destinations data
                gatedDestinations: (typeof window.gatedDestinations !== 'undefined' && Array.isArray(window.gatedDestinations))
                    ? window.gatedDestinations.map(gd => ({
                        x: gd.x,
                        y: gd.y,
                        radius: gd.radius || 15
                    })) : [],
                // Grid destinations data
                gridDestinations: (typeof window.gridDestinations !== 'undefined' && Array.isArray(window.gridDestinations))
                    ? window.gridDestinations.map(gd => ({
                        x: gd.x,
                        y: gd.y,
                        radius: gd.radius || 10,
                        gridX: gd.gridX,
                        gridY: gd.gridY
                    })) : [],
                // Potential destinations (randomly assign agents)
                potentialDestinations: (typeof window.potentialDestinations !== 'undefined' && Array.isArray(window.potentialDestinations))
                    ? window.potentialDestinations.map(pd => ({
                        id: pd.id,
                        x: pd.x,
                        y: pd.y,
                        radius: pd.radius || 35,
                        mapIndex: pd.mapIndex || 0,
                        selectionInterval: pd.selectionInterval || 2.0,
                        selectionProbability: pd.selectionProbability || 0.1,
                        maxAssignedAgents: pd.maxAssignedAgents || Infinity
                    })) : [],
                // Buildings data (5x7 or 7x5 blocks)
                buildings: (typeof window.buildings !== 'undefined' && Array.isArray(window.buildings))
                    ? window.buildings.map(b => ({
                        id: b.id,
                        x: b.x,
                        y: b.y,
                        cellsX: b.cellsX,
                        cellsY: b.cellsY,
                        orientation: b.orientation || 0,
                        startGridX: b.startGridX,
                        startGridY: b.startGridY,
                        mapIndex: b.mapIndex || 0
                    })) : [],
                // Decor data (3x3 blocks)
                decor: (typeof window.decor !== 'undefined' && Array.isArray(window.decor))
                    ? window.decor.map(d => ({
                        id: d.id,
                        x: d.x,
                        y: d.y,
                        cellsX: d.cellsX,
                        cellsY: d.cellsY,
                        orientation: d.orientation || 0,
                        startGridX: d.startGridX,
                        startGridY: d.startGridY,
                        mapIndex: d.mapIndex || 0
                    })) : [],
                // Streetlight data (1x1 blocks)
                streetlights: (typeof window.streetlights !== 'undefined' && Array.isArray(window.streetlights))
                    ? window.streetlights.map(s => ({
                        id: s.id,
                        x: s.x,
                        y: s.y,
                        gridX: s.gridX,
                        gridY: s.gridY,
                        orientation: s.orientation || 0,
                        mapIndex: s.mapIndex || 0
                    })) : [],
                // Vehicle path crosswalks (standalone crosswalks on vehicle paths)
                vehiclePathCrosswalks: (typeof window.vehiclePathCrosswalks !== 'undefined' && Array.isArray(window.vehiclePathCrosswalks))
                    ? window.vehiclePathCrosswalks.map(cw => ({
                        id: cw.id,
                        x: cw.x,
                        y: cw.y,
                        rotation: cw.rotation,
                        cellsLong: cw.cellsLong,
                        cellsWide: cw.cellsWide,
                        state: cw.state,
                        lastChange: cw.lastChange || 0,
                        linkedVehiclePathIndex: cw.linkedVehiclePathIndex,
                        linkedVehiclePathIndices: cw.linkedVehiclePathIndices || [],
                        mapIndex: cw.mapIndex || 0
                    })) : [],
                // Traffic lights for vehicle path crosswalks
                vpTrafficLights: (typeof window.vpTrafficLights !== 'undefined' && Array.isArray(window.vpTrafficLights))
                    ? window.vpTrafficLights.map(tl => ({
                        id: tl.id,
                        x: tl.x,
                        y: tl.y,
                        state: tl.state,
                        lastChange: tl.lastChange || 0,
                        linkedCrosswalks: tl.linkedCrosswalks || [],
                        linkedVehiclePathIndex: tl.linkedVehiclePathIndex,
                        linkedVehiclePathIndices: tl.linkedVehiclePathIndices || [],
                        mapIndex: tl.mapIndex || 0
                    })) : [],
                roads: roadsList2,
                vehiclePaths: vehiclePathsList2,
                crosswalks: crosswalkList2,
                spawnPoints: (typeof spawnPoints !== 'undefined' && Array.isArray(spawnPoints))
                    ? spawnPoints.map(sp => ({ x: sp.x, y: sp.y, type: sp.type, mapIndex: sp.mapIndex || 0 }))
                    : [],
                spawnRate: (typeof window !== 'undefined' && typeof window.spawnRate === 'number') ? window.spawnRate : 1.0,
                // Slider values
                sliders: {
                    maxSpeed: (typeof maxSpeed !== 'undefined') ? maxSpeed : 1.5,
                    gridSize: (typeof gridSize !== 'undefined') ? gridSize : 10,
                    pathfindingFreq: (typeof pathfindingFreq !== 'undefined') ? pathfindingFreq : 1.0,
                    collisionRadius: (typeof collisionRadius !== 'undefined') ? collisionRadius : 30,
                    collisionStrength: (typeof collisionStrength !== 'undefined') ? collisionStrength : 0.8,
                    wallRepulsionStrength: (typeof wallRepulsionStrength !== 'undefined') ? wallRepulsionStrength : 1.0,
                    wallRepulsionRange: (typeof wallRepulsionRange !== 'undefined') ? wallRepulsionRange : 20,
                    visionConeDisplay: (typeof visionConeDisplay !== 'undefined') ? visionConeDisplay : 80,
                    visionAngle: (typeof visionAngle !== 'undefined') ? visionAngle : 90,
                    socialForceRadius: (typeof window !== 'undefined' && typeof window.socialForceRadius === 'number') ? window.socialForceRadius : 1.25
                },
                // Minimap configuration
                minimap: {
                    enabled: (typeof window !== 'undefined' && window.mapModeEnabled) ? true : false,
                    cols: (typeof window !== 'undefined' && typeof window.minimapCols === 'number') ? window.minimapCols : 1,
                    rows: (typeof window !== 'undefined' && typeof window.minimapRows === 'number') ? window.minimapRows : 1,
                    activeIndex: (typeof window !== 'undefined' && typeof window.activeMiniMapIndex === 'number') ? window.activeMiniMapIndex : 0
                }
            };
            const jsCode = `// Custom Scenario: ${scenarioName}
// Generated by Crowd Simulation
// Load this scenario by clicking "Load Scenario" and selecting this file

function loadCustomScenario() {
    agents = [];
    walls = [];
    doors = [];
    for (const fire of fires) { fire.removeInvisibleWalls(); }
    fires = [];
    destinations = [];
    if (typeof gridManager !== 'undefined' && gridManager) {
        if (gridManager.clearGridCellWalls) gridManager.clearGridCellWalls();
        if (gridManager.clearGridCellExits) gridManager.clearGridCellExits();
    }
    if (typeof window.gridExitDestMap !== 'undefined' && window.gridExitDestMap) window.gridExitDestMap.clear();
    // Clear gates and gated destinations
    if (typeof window.gates !== 'undefined') window.gates = [];
    if (typeof window.gatedDestinations !== 'undefined') window.gatedDestinations = [];
    if (typeof window.gridDestinations !== 'undefined') window.gridDestinations = [];
    // Clear buildings, decor, and streetlights
    if (typeof window.buildings !== 'undefined') window.buildings = [];
    if (typeof window.decor !== 'undefined') window.decor = [];
    if (typeof window.streetlights !== 'undefined') window.streetlights = [];
    if (typeof window.potentialDestinations !== 'undefined') window.potentialDestinations = [];
    const wallsData = ${JSON.stringify(scenarioData.walls)};
    const firesData = ${JSON.stringify(scenarioData.fires)};
    const agentsData = ${JSON.stringify(scenarioData.agents)};
    const destData = ${JSON.stringify(scenarioData.destinations)};
    const gridWallsData = ${JSON.stringify(scenarioData.gridWalls)};
    const gridExitsData = ${JSON.stringify(scenarioData.gridExits)};
    const gatesData = ${JSON.stringify(scenarioData.gates)};
    const gatedDestinationsData = ${JSON.stringify(scenarioData.gatedDestinations)};
    const gridDestinationsData = ${JSON.stringify(scenarioData.gridDestinations)};
    const potentialDestinationsData = ${JSON.stringify(scenarioData.potentialDestinations || [])};
    const buildingsData = ${JSON.stringify(scenarioData.buildings || [])};
    const decorData = ${JSON.stringify(scenarioData.decor || [])};
    const streetlightsData = ${JSON.stringify(scenarioData.streetlights || [])};
    const vehiclePathCrosswalksData = ${JSON.stringify(scenarioData.vehiclePathCrosswalks || [])};
    const vpTrafficLightsData = ${JSON.stringify(scenarioData.vpTrafficLights || [])};
    const roadsData = ${JSON.stringify(scenarioData.roads)};
    const vehiclePathsData = ${JSON.stringify(scenarioData.vehiclePaths)};
    const crosswalksData = ${JSON.stringify(scenarioData.crosswalks)};
    const spawnPointsData = ${JSON.stringify(scenarioData.spawnPoints)};
    const savedSpawnRate = ${JSON.stringify(scenarioData.spawnRate)};
    const savedSliders = ${JSON.stringify(scenarioData.sliders)};
    const savedMinimap = ${JSON.stringify(scenarioData.minimap)};
    // Clear existing roads, crosswalks, decorative lines, vehicles and spawn schedules
    if (typeof roads !== 'undefined') roads = [];
    if (typeof crosswalks !== 'undefined') crosswalks = [];
    if (typeof vehiclePathCrosswalks !== 'undefined') vehiclePathCrosswalks = [];
    if (typeof vehiclePathBlockedCells !== 'undefined') vehiclePathBlockedCells = new Set();
    if (typeof vpTrafficLights !== 'undefined') vpTrafficLights = [];
    // Reset ID counters for crosswalks and traffic lights
    if (typeof nextVPCrosswalkId !== 'undefined') {
        nextVPCrosswalkId = 1;
        if (typeof window !== 'undefined') window.nextVPCrosswalkId = 1;
    }
    if (typeof nextVPTrafficLightId !== 'undefined') {
        nextVPTrafficLightId = 1;
        if (typeof window !== 'undefined') window.nextVPTrafficLightId = 1;
    }
    if (typeof decorativeLines !== 'undefined') decorativeLines = [];
    if (typeof vehicles !== 'undefined') {
        vehicles = [];
        if (typeof window !== 'undefined') window.vehicles = vehicles;
    }
    if (typeof vehicleSpawnSchedules !== 'undefined') {
        vehicleSpawnSchedules = [];
        if (typeof window !== 'undefined') window.vehicleSpawnSchedules = vehicleSpawnSchedules;
    }
    // Clear existing spawn points
    if (typeof spawnPoints !== 'undefined') {
        spawnPoints = [];
        if (typeof window !== 'undefined') window.spawnPoints = spawnPoints;
    }
    // Recreate roads and vehicle paths from saved data
    roadsData.forEach((rd) => {
        let __rdObj2 = createRoad(rd.start.x, rd.start.y, rd.end.x, rd.end.y);
        if (__rdObj2 && rd.dropoffLanes && Array.isArray(rd.dropoffLanes)) {
            __rdObj2.dropoffLanes = rd.dropoffLanes.slice();
        }
        if (__rdObj2 && rd.skipSpawn) {
            __rdObj2.skipSpawn = true;
        }
        if (__rdObj2 && typeof rd.mapIndex === 'number') {
            __rdObj2.mapIndex = rd.mapIndex;
        }
    });
    vehiclePathsData.forEach((vp) => {
        let __vpObj2 = createVehiclePath(vp.start.x, vp.start.y, vp.end.x, vp.end.y);
        if (__vpObj2 && vp.dropoffLanes && Array.isArray(vp.dropoffLanes)) {
            __vpObj2.dropoffLanes = vp.dropoffLanes.slice();
        }
        if (__vpObj2 && vp.skipSpawn) {
            __vpObj2.skipSpawn = true;
        }
        if (__vpObj2 && typeof vp.mapIndex === 'number') {
            __vpObj2.mapIndex = vp.mapIndex;
        }
    });
    // Recreate crosswalks
    crosswalksData.forEach(({ roadIndex, t, state, lastChange }) => {
        if (roads && roads[roadIndex]) {
            const __r2 = roads[roadIndex];
            const __gx2 = __r2.start.x + (__r2.end.x - __r2.start.x) * t;
            const __gy2 = __r2.start.y + (__r2.end.y - __r2.start.y) * t;
            if (typeof addCrosswalkAt === 'function') {
                addCrosswalkAt(__gx2, __gy2);
                const __cwObj2 = crosswalks[crosswalks.length - 1];
                if (__cwObj2) {
                    __cwObj2.state = state;
                    __cwObj2.lastChange = lastChange;
                }
            }
        }
    });
    // Restore vehicle path crosswalks
    if (Array.isArray(vehiclePathCrosswalksData) && vehiclePathCrosswalksData.length > 0) {
        if (typeof window.vehiclePathCrosswalks === 'undefined') {
            window.vehiclePathCrosswalks = [];
        }
        let maxCrosswalkId = 0;
        vehiclePathCrosswalksData.forEach(cw => {
            const id = cw.id || (maxCrosswalkId + 1);
            if (id > maxCrosswalkId) maxCrosswalkId = id;
            window.vehiclePathCrosswalks.push({
                id: id,
                x: cw.x,
                y: cw.y,
                rotation: cw.rotation,
                cellsLong: cw.cellsLong,
                cellsWide: cw.cellsWide,
                state: cw.state || 2,
                lastChange: cw.lastChange || 0,
                linkedVehiclePathIndex: cw.linkedVehiclePathIndex,
                linkedVehiclePathIndices: cw.linkedVehiclePathIndices || (cw.linkedVehiclePathIndex >= 0 ? [cw.linkedVehiclePathIndex] : []),
                mapIndex: cw.mapIndex || 0
            });
        });
        // Update ID counter to avoid collisions
        if (typeof nextVPCrosswalkId !== 'undefined') {
            nextVPCrosswalkId = maxCrosswalkId + 1;
            if (typeof window !== 'undefined') window.nextVPCrosswalkId = nextVPCrosswalkId;
        }
        // Update blocked cells after restoring crosswalks
        if (typeof updateVehiclePathBlockedCells === 'function') {
            updateVehiclePathBlockedCells();
        }
    }
    // Restore traffic lights
    if (Array.isArray(vpTrafficLightsData) && vpTrafficLightsData.length > 0) {
        if (typeof window.vpTrafficLights === 'undefined') {
            window.vpTrafficLights = [];
        }
        let maxTrafficLightId = 0;
        vpTrafficLightsData.forEach(tl => {
            const id = tl.id || (maxTrafficLightId + 1);
            if (id > maxTrafficLightId) maxTrafficLightId = id;
            
            // Support both old format (single link) and new format (linkedCrosswalks array)
            let linkedCrosswalks = tl.linkedCrosswalks || [];
            if (linkedCrosswalks.length === 0 && tl.linkedCrosswalkType && tl.linkedCrosswalkIndex >= 0) {
                // Convert old format to new format
                linkedCrosswalks = [{
                    type: tl.linkedCrosswalkType,
                    index: tl.linkedCrosswalkIndex,
                    distance: 0
                }];
            }
            
            window.vpTrafficLights.push({
                id: id,
                x: tl.x,
                y: tl.y,
                state: tl.state || 0,
                lastChange: tl.lastChange || 0,
                linkedCrosswalks: linkedCrosswalks,
                linkedVehiclePathIndex: tl.linkedVehiclePathIndex,
                linkedVehiclePathIndices: tl.linkedVehiclePathIndices || (tl.linkedVehiclePathIndex >= 0 ? [tl.linkedVehiclePathIndex] : []),
                mapIndex: tl.mapIndex || 0
            });
            
            // Mark linked crosswalks as controlled by this traffic light
            for (const link of linkedCrosswalks) {
                if (link.type === 'vp' && window.vehiclePathCrosswalks && window.vehiclePathCrosswalks[link.index]) {
                    window.vehiclePathCrosswalks[link.index].controllingTrafficLightId = id;
                    window.vehiclePathCrosswalks[link.index].state = tl.state || 0;
                } else if (link.type === 'road' && typeof crosswalks !== 'undefined' && crosswalks[link.index]) {
                    crosswalks[link.index].controllingTrafficLightId = id;
                    crosswalks[link.index].state = tl.state || 0;
                }
            }
        });
        // Update ID counter to avoid collisions
        if (typeof nextVPTrafficLightId !== 'undefined') {
            nextVPTrafficLightId = maxTrafficLightId + 1;
            if (typeof window !== 'undefined') window.nextVPTrafficLightId = nextVPTrafficLightId;
        }
    }
    wallsData.forEach(({x1,y1,x2,y2,mapIndex}) => { 
        const w = new Wall(x1,y1,x2,y2);
        if (typeof mapIndex === 'number') w.mapIndex = mapIndex;
        walls.push(w);
    });
    firesData.forEach(({x,y,radius,mapIndex}) => {
        const f = new Fire(x,y,radius);
        if (typeof mapIndex === 'number') f.mapIndex = mapIndex;
        fires.push(f);
    });
    // Recreate spawn points and restore spawn rate
    if (Array.isArray(spawnPointsData)) {
        spawnPointsData.forEach(sp => {
            if (!sp) return;
            if (typeof spawnPoints === 'undefined') {
                spawnPoints = [];
                if (typeof window !== 'undefined') window.spawnPoints = spawnPoints;
            }
            // Ensure the stored type is numeric.  See comments above in
            // the first saveCurrentScenario() for rationale.
            const t = (typeof sp.type === 'number') ? sp.type : Number(sp.type);
            const mi = (typeof sp.mapIndex === 'number') ? sp.mapIndex : 0;
            spawnPoints.push({ x: sp.x, y: sp.y, type: t, accumulator: 0, mapIndex: mi });
        });
    }
    if (typeof window !== 'undefined') {
        window.spawnRate = savedSpawnRate;
        const __slider = document.getElementById('spawnRateSlider');
        if (__slider) {
            __slider.value = savedSpawnRate;
        }
        const __label = document.getElementById('spawnRateValue');
        if (__label) {
            __label.textContent = (typeof savedSpawnRate === 'number' ? savedSpawnRate.toFixed(1) : savedSpawnRate);
        }
    }
    // Restore all slider values
    if (savedSliders && typeof window !== 'undefined') {
        // maxSpeed
        if (typeof savedSliders.maxSpeed === 'number') {
            maxSpeed = savedSliders.maxSpeed;
            const el = document.getElementById('maxSpeed');
            if (el) el.value = savedSliders.maxSpeed;
            const lbl = document.getElementById('maxSpeedValue');
            if (lbl) lbl.textContent = savedSliders.maxSpeed.toFixed(1) + ' m/s';
        }
        // gridSize
        if (typeof savedSliders.gridSize === 'number') {
            gridSize = savedSliders.gridSize;
            const el = document.getElementById('gridSize');
            if (el) el.value = savedSliders.gridSize;
            const lbl = document.getElementById('gridSizeValue');
            if (lbl) lbl.textContent = savedSliders.gridSize + ' px';
        }
        // pathfindingFreq
        if (typeof savedSliders.pathfindingFreq === 'number') {
            pathfindingFreq = savedSliders.pathfindingFreq;
            const el = document.getElementById('pathfindingFreq');
            if (el) el.value = savedSliders.pathfindingFreq;
            const lbl = document.getElementById('pathfindingFreqValue');
            if (lbl) lbl.textContent = savedSliders.pathfindingFreq.toFixed(1) + ' s';
        }
        // collisionRadius
        if (typeof savedSliders.collisionRadius === 'number') {
            collisionRadius = savedSliders.collisionRadius;
            const el = document.getElementById('collisionRadius');
            if (el) el.value = savedSliders.collisionRadius;
            const lbl = document.getElementById('collisionRadiusValue');
            if (lbl) lbl.textContent = savedSliders.collisionRadius + ' px';
        }
        // collisionStrength
        if (typeof savedSliders.collisionStrength === 'number') {
            collisionStrength = savedSliders.collisionStrength;
            const el = document.getElementById('collisionStrength');
            if (el) el.value = savedSliders.collisionStrength;
            const lbl = document.getElementById('collisionStrengthValue');
            if (lbl) lbl.textContent = savedSliders.collisionStrength.toFixed(1);
        }
        // wallRepulsionStrength
        if (typeof savedSliders.wallRepulsionStrength === 'number') {
            wallRepulsionStrength = savedSliders.wallRepulsionStrength;
            const el = document.getElementById('wallRepulsionStrength');
            if (el) el.value = savedSliders.wallRepulsionStrength;
            const lbl = document.getElementById('wallRepulsionStrengthValue');
            if (lbl) lbl.textContent = savedSliders.wallRepulsionStrength.toFixed(1);
        }
        // wallRepulsionRange
        if (typeof savedSliders.wallRepulsionRange === 'number') {
            wallRepulsionRange = savedSliders.wallRepulsionRange;
            const el = document.getElementById('wallRepulsionRange');
            if (el) el.value = savedSliders.wallRepulsionRange;
            const lbl = document.getElementById('wallRepulsionRangeValue');
            if (lbl) lbl.textContent = savedSliders.wallRepulsionRange + ' px';
        }
        // visionConeDisplay
        if (typeof savedSliders.visionConeDisplay === 'number') {
            visionConeDisplay = savedSliders.visionConeDisplay;
            const el = document.getElementById('visionConeDisplay');
            if (el) el.value = savedSliders.visionConeDisplay;
            const lbl = document.getElementById('visionConeDisplayValue');
            if (lbl) lbl.textContent = savedSliders.visionConeDisplay + ' px';
        }
        // visionAngle
        if (typeof savedSliders.visionAngle === 'number') {
            visionAngle = savedSliders.visionAngle;
            const el = document.getElementById('visionAngle');
            if (el) el.value = savedSliders.visionAngle;
            const lbl = document.getElementById('visionAngleValue');
            if (lbl) lbl.textContent = savedSliders.visionAngle + '°';
        }
        // socialForceRadius
        if (typeof savedSliders.socialForceRadius === 'number') {
            socialForceRadius = savedSliders.socialForceRadius;
            window.socialForceRadius = savedSliders.socialForceRadius;
            const el = document.getElementById('socialForceRadius');
            if (el) el.value = savedSliders.socialForceRadius;
            const lbl = document.getElementById('socialForceRadiusValue');
            if (lbl) lbl.textContent = savedSliders.socialForceRadius.toFixed(2) + '×';
        }
        // agentCollisionRadius (same as collisionRadius)
        if (typeof savedSliders.collisionRadius === 'number') {
            const el = document.getElementById('agentCollisionRadius');
            if (el) el.value = savedSliders.collisionRadius;
            const lbl = document.getElementById('agentCollisionRadiusValue');
            if (lbl) lbl.textContent = savedSliders.collisionRadius + ' px';
        }
    }
    agentsData.forEach(({x,y,type}) => { agents.push(new Agent(x,y,type)); });
    destData.forEach(({x,y,isGridExit,mapIndex}) => { 
        if (!isGridExit) {
            const d = new Destination(x,y);
            if (typeof mapIndex === 'number') d.mapIndex = mapIndex;
            destinations.push(d);
        }
    });
    // Restore minimap configuration FIRST - this calls initializePathfinding which creates proper size gridManager
    if (savedMinimap && typeof window !== 'undefined') {
        // Set minimap dimensions first
        if (typeof savedMinimap.cols === 'number' && savedMinimap.cols > 0) {
            window.minimapCols = savedMinimap.cols;
            if (typeof minimapCols !== 'undefined') minimapCols = savedMinimap.cols;
        }
        if (typeof savedMinimap.rows === 'number' && savedMinimap.rows > 0) {
            window.minimapRows = savedMinimap.rows;
            if (typeof minimapRows !== 'undefined') minimapRows = savedMinimap.rows;
        }
        // Enable or disable map mode
        if (savedMinimap.enabled) {
            window.mapModeEnabled = true;
            if (typeof mapModeEnabled !== 'undefined') mapModeEnabled = true;
            // Initialize visible cells array
            const rows = window.minimapRows || 1;
            const cols = window.minimapCols || 1;
            window.visibleCells = Array.from({ length: rows }, () => Array(cols).fill(true));
            if (typeof visibleCells !== 'undefined') {
                visibleCells = window.visibleCells;
            }
            // Reinitialize pathfinding for expanded world - this creates new gridManager
            if (typeof initializePathfinding === 'function') {
                initializePathfinding();
            }
            // Reinitialize minimap canvases
            if (typeof initializeMiniMaps === 'function') {
                try { initializeMiniMaps(); } catch (e) { console.error('Minimap init error:', e); }
            }
        } else {
            window.mapModeEnabled = false;
            if (typeof mapModeEnabled !== 'undefined') mapModeEnabled = false;
        }
        // Set active minimap index and view offset
        if (typeof savedMinimap.activeIndex === 'number') {
            window.activeMiniMapIndex = savedMinimap.activeIndex;
            if (typeof activeMiniMapIndex !== 'undefined') activeMiniMapIndex = savedMinimap.activeIndex;
            // Update view offset to match active minimap
            if (typeof canvas !== 'undefined') {
                const col = savedMinimap.activeIndex % (window.minimapCols || 1);
                const row = Math.floor(savedMinimap.activeIndex / (window.minimapCols || 1));
                if (typeof viewOffsetX !== 'undefined') viewOffsetX = col * canvas.width;
                if (typeof viewOffsetY !== 'undefined') viewOffsetY = row * canvas.height;
                if (typeof window.viewOffsetX !== 'undefined') window.viewOffsetX = col * canvas.width;
                if (typeof window.viewOffsetY !== 'undefined') window.viewOffsetY = row * canvas.height;
            }
        }
        // Update map toggle button text
        const mapToggleBtn = document.getElementById('mapToggleBtn');
        if (mapToggleBtn) {
            mapToggleBtn.textContent = window.mapModeEnabled ? 'Disable Map' : 'Enable Map';
        }
    }
    // NOW restore grid walls and exits AFTER gridManager is properly sized
    gridWallsData.forEach(({gridX,gridY}) => { if (typeof gridManager !== 'undefined' && gridManager) { gridManager.setGridCellWall(gridX, gridY, true); } });
    gridExitsData.forEach(({gridX,gridY}) => {
        if (typeof gridManager !== 'undefined' && gridManager) {
            gridManager.setGridCellExit(gridX, gridY, true);
            const wp = gridManager.gridToWorld(gridX, gridY);
            const d = new Destination(wp.x, wp.y);
            d.radius = gridManager.cellSize * 0.5;
            d.gridKey = gridX + "," + gridY;
            d.isGridExit = true;
            destinations.push(d);
            if (typeof window.gridExitDestMap !== 'undefined') {
                if (!window.gridExitDestMap) window.gridExitDestMap = new Map();
                window.gridExitDestMap.set(gridX + "," + gridY, d);
            }
        }
    });
    // Restore gates
    if (Array.isArray(gatesData) && gatesData.length > 0) {
        if (typeof window.gates === 'undefined') window.gates = [];
        gatesData.forEach(g => {
            if (typeof Gate !== 'undefined') {
                const gate = new Gate(g.x, g.y, g.direction, { width: g.width || 30 });
                if (g.gridCells) gate.gridCells = g.gridCells;
                window.gates.push(gate);
            }
        });
    }
    // Restore gated destinations
    if (Array.isArray(gatedDestinationsData) && gatedDestinationsData.length > 0) {
        if (typeof window.gatedDestinations === 'undefined') window.gatedDestinations = [];
        gatedDestinationsData.forEach(gd => {
            if (typeof GatedDestination !== 'undefined') {
                const dest = new GatedDestination(gd.x, gd.y);
                if (gd.radius) dest.radius = gd.radius;
                window.gatedDestinations.push(dest);
            } else {
                // Fallback if class not available
                window.gatedDestinations.push({ x: gd.x, y: gd.y, radius: gd.radius || 15, isGatedDestination: true });
            }
        });
    }
    // Restore grid destinations
    if (Array.isArray(gridDestinationsData) && gridDestinationsData.length > 0) {
        if (typeof window.gridDestinations === 'undefined') window.gridDestinations = [];
        gridDestinationsData.forEach(gd => {
            window.gridDestinations.push({ 
                x: gd.x, 
                y: gd.y, 
                radius: gd.radius || 10,
                gridX: gd.gridX,
                gridY: gd.gridY
            });
        });
    }
    // Restore potential destinations
    if (Array.isArray(potentialDestinationsData) && potentialDestinationsData.length > 0) {
        if (typeof window.potentialDestinations === 'undefined') window.potentialDestinations = [];
        let maxPotDestId = 0;
        potentialDestinationsData.forEach(pd => {
            const potDest = new PotentialDestination(pd.x, pd.y);
            potDest.radius = pd.radius || 35;
            potDest.mapIndex = pd.mapIndex || 0;
            potDest.selectionInterval = pd.selectionInterval || 2.0;
            potDest.selectionProbability = pd.selectionProbability || 0.1;
            potDest.maxAssignedAgents = pd.maxAssignedAgents || Infinity;
            // Restore ID if provided
            if (typeof pd.id === 'number') {
                potDest.id = pd.id;
                if (pd.id > maxPotDestId) maxPotDestId = pd.id;
            }
            window.potentialDestinations.push(potDest);
        });
        // Update ID counter to avoid collisions
        if (typeof PotentialDestination !== 'undefined') {
            PotentialDestination.nextId = maxPotDestId + 1;
        }
    }
    // Restore buildings
    if (Array.isArray(buildingsData) && buildingsData.length > 0) {
        if (typeof window.buildings === 'undefined') window.buildings = [];
        buildingsData.forEach(b => {
            window.buildings.push({
                id: b.id,
                x: b.x,
                y: b.y,
                cellsX: b.cellsX,
                cellsY: b.cellsY,
                orientation: b.orientation || 0,
                startGridX: b.startGridX,
                startGridY: b.startGridY,
                mapIndex: b.mapIndex || 0
            });
            // Set grid cells as walls for this building (skipRecord=true)
            if (typeof gridManager !== 'undefined' && gridManager) {
                for (let dy = 0; dy < b.cellsY; dy++) {
                    for (let dx = 0; dx < b.cellsX; dx++) {
                        const gx = b.startGridX + dx;
                        const gy = b.startGridY + dy;
                        if (gx >= 0 && gx < gridManager.cols && gy >= 0 && gy < gridManager.rows) {
                            gridManager.setGridCellWall(gx, gy, true, true);
                        }
                    }
                }
            }
        });
    }
    // Restore decor
    if (Array.isArray(decorData) && decorData.length > 0) {
        if (typeof window.decor === 'undefined') window.decor = [];
        decorData.forEach(d => {
            window.decor.push({
                id: d.id,
                x: d.x,
                y: d.y,
                cellsX: d.cellsX,
                cellsY: d.cellsY,
                orientation: d.orientation || 0,
                startGridX: d.startGridX,
                startGridY: d.startGridY,
                mapIndex: d.mapIndex || 0
            });
            // Set grid cells as walls for this decor (skipRecord=true)
            if (typeof gridManager !== 'undefined' && gridManager) {
                for (let dy = 0; dy < d.cellsY; dy++) {
                    for (let dx = 0; dx < d.cellsX; dx++) {
                        const gx = d.startGridX + dx;
                        const gy = d.startGridY + dy;
                        if (gx >= 0 && gx < gridManager.cols && gy >= 0 && gy < gridManager.rows) {
                            gridManager.setGridCellWall(gx, gy, true, true);
                        }
                    }
                }
            }
        });
    }
    // Restore streetlights
    if (Array.isArray(streetlightsData) && streetlightsData.length > 0) {
        if (typeof window.streetlights === 'undefined') window.streetlights = [];
        streetlightsData.forEach(s => {
            window.streetlights.push({
                id: s.id,
                x: s.x,
                y: s.y,
                gridX: s.gridX,
                gridY: s.gridY,
                orientation: s.orientation || 0,
                mapIndex: s.mapIndex || 0
            });
            // Set grid cell as wall for this streetlight (skipRecord=true)
            if (typeof gridManager !== 'undefined' && gridManager) {
                const gx = s.gridX;
                const gy = s.gridY;
                if (gx >= 0 && gx < gridManager.cols && gy >= 0 && gy < gridManager.rows) {
                    gridManager.setGridCellWall(gx, gy, true, true);
                }
            }
        });
    }
    updatePathfinding();
    render();
    updateUI();
}
loadCustomScenario();`;
            const blob = new Blob([jsCode], { type: 'application/javascript' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `${cleanName}.js`;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            URL.revokeObjectURL(url);
        }


// Bind swap followers button after DOM content is loaded
window.addEventListener('DOMContentLoaded', () => {
        const swapAgentTypesBtn = document.getElementById('swapAgentTypesBtn');
    if (swapAgentTypesBtn) {
        swapAgentTypesBtn.addEventListener('click', () => {
            const fromSelect = document.getElementById('swapFromType');
            const toSelect = document.getElementById('swapToType');
            if (!fromSelect || !toSelect) return;
            
            const fromType = parseInt(fromSelect.value, 10);
            const toType = parseInt(toSelect.value, 10);
            
            if (fromType === toType) {
                return; // No conversion needed
            }
            
            // Use window.agents rather than a possibly undefined local
            const list = (typeof window.agents !== 'undefined' && Array.isArray(window.agents)) ? window.agents : [];
            let convertedCount = 0;
            
            for (const agent of list) {
                if (agent.type === fromType) {
                    agent.type = toType;
                    // Reset path and navigation state when switching types
                    agent.currentPath = null;
                    agent.currentWaypoint = 0;
                    agent.lastPathRequest = 0;
                    agent.targetAgent = null;
                    agent.leaderGone = false;
                    agent.stuckTimer = 0;
                    convertedCount++;
                }
            }
            
            if (typeof updateUI === 'function') {
                updateUI();
            }
            if (typeof render === 'function') {
                render();
            }
        });
    }
});

// =============================================================================
// HEADLESS SIMULATION MODE
// =============================================================================
// Runs the simulation without rendering for maximum performance.
// Automatically records agent data and generates CSV files.

window.addEventListener('DOMContentLoaded', () => {
    const headlessRunBtn = document.getElementById('headlessRunBtn');
    const headlessModal = document.getElementById('headlessModal');
    const headlessScenarioBox = document.getElementById('headlessScenarioBox');
    const headlessScenarioFile = document.getElementById('headlessScenarioFile');
    const headlessMaxDuration = document.getElementById('headlessMaxDuration');
    const headlessStartBtn = document.getElementById('headlessStartBtn');
    const headlessCancelBtn = document.getElementById('headlessCancelBtn');
    const headlessProgress = document.getElementById('headlessProgress');
    const headlessProgressText = document.getElementById('headlessProgressText');
    const headlessProgressBar = document.getElementById('headlessProgressBar');
    const headlessResults = document.getElementById('headlessResults');
    
    let headlessRunning = false;
    let headlessAborted = false;
    let selectedScenarioCode = null;
    let selectedScenarioName = null;
    
    if (!headlessRunBtn || !headlessModal) return;
    
    // Open modal
    headlessRunBtn.addEventListener('click', () => {
        // Stop any running simulation first
        if (typeof isRunning !== 'undefined' && isRunning) {
            isRunning = false;
            if (typeof animationId !== 'undefined' && animationId) {
                cancelAnimationFrame(animationId);
            }
        }
        headlessModal.style.display = 'flex';
        headlessProgress.style.display = 'none';
        headlessResults.style.display = 'none';
        headlessStartBtn.disabled = false;
        headlessAborted = false;
    });
    
    // Close modal
    headlessCancelBtn.addEventListener('click', () => {
        if (headlessRunning) {
            headlessAborted = true;
        }
        headlessModal.style.display = 'none';
    });
    
    // Handle scenario box click - open file picker
    headlessScenarioBox.addEventListener('click', () => {
        headlessScenarioFile.click();
    });
    
    // Handle file selection
    headlessScenarioFile.addEventListener('change', (e) => {
        const file = e.target.files[0];
        if (file) {
            const reader = new FileReader();
            reader.onload = (evt) => {
                selectedScenarioCode = evt.target.result;
                selectedScenarioName = file.name;
                // Update the box to show filename
                headlessScenarioBox.textContent = file.name;
                headlessScenarioBox.style.color = '#fff';
            };
            reader.readAsText(file);
        }
        e.target.value = '';
    });
    
    // Start headless simulation
    headlessStartBtn.addEventListener('click', async () => {
        const maxDuration = parseFloat(headlessMaxDuration.value) || 120;
        
        if (!selectedScenarioCode) {
            headlessScenarioBox.style.borderColor = '#ff4444';
            headlessScenarioBox.style.boxShadow = '0 0 10px rgba(255, 68, 68, 0.5)';
            setTimeout(() => {
                headlessScenarioBox.style.borderColor = '#9C27B0';
                headlessScenarioBox.style.boxShadow = 'none';
            }, 2000);
            return;
        }
        
        headlessStartBtn.disabled = true;
        headlessProgress.style.display = 'block';
        headlessResults.style.display = 'none';
        headlessProgressText.textContent = 'Loading scenario...';
        headlessProgressBar.style.width = '0%';
        headlessRunning = true;
        headlessAborted = false;
        
        try {
            // Use the selected scenario code
            let scenarioCode = selectedScenarioCode;
            
            headlessProgressText.textContent = 'Initializing simulation...';
            
            // Reset simulation state
            agents = [];
            walls = [];
            if (typeof doors !== 'undefined') doors = [];
            if (typeof fires !== 'undefined') {
                for (const fire of fires) {
                    if (fire.removeInvisibleWalls) fire.removeInvisibleWalls();
                }
            }
            fires = [];
            destinations = [];
            if (typeof gridManager !== 'undefined' && gridManager) {
                if (gridManager.clearGridCellWalls) gridManager.clearGridCellWalls();
                if (gridManager.clearGridCellExits) gridManager.clearGridCellExits();
            }
            if (window.gridExitDestMap) window.gridExitDestMap.clear();
            if (typeof window.gates !== 'undefined') window.gates = [];
            if (typeof window.gatedDestinations !== 'undefined') window.gatedDestinations = [];
            if (typeof window.gridDestinations !== 'undefined') window.gridDestinations = [];
            
            // Execute the scenario code
            eval(scenarioCode);
            
            // Wait a tick for scenario to initialize
            await new Promise(resolve => setTimeout(resolve, 50));
            
            // Update pathfinding
            if (typeof updatePathfinding === 'function') {
                updatePathfinding();
            }
            
            // Calculate flow fields if there are Type 6 (Flowfield) or Type 7 (Global) agents
            const hasFlowfieldAgents = agents.some(a => a.type === 6 || a.type === 7);
            if (hasFlowfieldAgents && typeof window.computeFlowField === 'function') {
                headlessProgressText.textContent = 'Computing flow fields for Type 6/7 agents...';
                window.computeFlowField();
            }
            
            // Get initial agent count
            const initialAgentCount = agents.length;
            if (initialAgentCount === 0) {
                throw new Error('Scenario loaded but no agents were created.');
            }
            
            headlessProgressText.textContent = `Starting headless simulation with ${initialAgentCount} agents...`;
            
            // Start recording
            window.recordActive = true;
            window.recordData = [];
            window.nextRecordTime = 0;
            window.obstacleRecords = [];
            window.vehicleRecordData = [];
            window.despawnedVehicles = [];
            window.vehiclePathRecords = [];
            // Clear yaw tracking for angle unwrapping
            window._vehiclePrevYaw = {};
            window._curvedVehiclePrevYaw = {};
            
            // Record initial obstacles (fires, destinations, walls)
            if (typeof fires !== 'undefined' && Array.isArray(fires)) {
                for (const fire of fires) {
                    const fid = (typeof fire.id === 'number') ? fire.id : 0;
                    const addedTime = (typeof fire.addedTime === 'number') ? fire.addedTime : 0;
                    window.obstacleRecords.push({
                        time_added: addedTime,
                        type: 'Fire',
                        id: fid,
                        x: fire.x,
                        y: fire.y,
                        z: 0
                    });
                }
            }
            if (typeof destinations !== 'undefined' && Array.isArray(destinations)) {
                for (const dest of destinations) {
                    const did = (typeof dest.id === 'number') ? dest.id : 0;
                    const addedTime = (typeof dest.addedTime === 'number') ? dest.addedTime : 0;
                    window.obstacleRecords.push({
                        time_added: addedTime,
                        type: 'Destination',
                        id: did,
                        x: dest.x,
                        y: dest.y,
                        z: 0
                    });
                }
            }
            // Helper function to check if a grid cell belongs to a building, decor, or streetlight
            const isStructureCell = (gx, gy) => {
                // Check buildings
                if (typeof window.buildings !== 'undefined' && Array.isArray(window.buildings)) {
                    for (const b of window.buildings) {
                        if (gx >= b.startGridX && gx < b.startGridX + b.cellsX &&
                            gy >= b.startGridY && gy < b.startGridY + b.cellsY) {
                            return true;
                        }
                    }
                }
                // Check decor
                if (typeof window.decor !== 'undefined' && Array.isArray(window.decor)) {
                    for (const d of window.decor) {
                        if (gx >= d.startGridX && gx < d.startGridX + d.cellsX &&
                            gy >= d.startGridY && gy < d.startGridY + d.cellsY) {
                            return true;
                        }
                    }
                }
                // Check streetlights
                if (typeof window.streetlights !== 'undefined' && Array.isArray(window.streetlights)) {
                    for (const s of window.streetlights) {
                        if (gx === s.gridX && gy === s.gridY) {
                            return true;
                        }
                    }
                }
                return false;
            };
            
            // Record grid walls (excluding cells that belong to buildings/decor/streetlights)
            if (typeof gridManager !== 'undefined' && gridManager && gridManager.gridCellWalls) {
                for (const key of gridManager.gridCellWalls) {
                    const parts = key.split(',');
                    const gx = parseInt(parts[0], 10);
                    const gy = parseInt(parts[1], 10);
                    // Skip cells that belong to structures
                    if (isStructureCell(gx, gy)) continue;
                    
                    const id = gridManager.gridWallIds ? gridManager.gridWallIds.get(key) : 0;
                    const timeAdded = gridManager.gridWallAddedTimes ? gridManager.gridWallAddedTimes.get(key) : 0;
                    const worldPos = (typeof gridManager.gridToWorld === 'function') ? gridManager.gridToWorld(gx, gy) : { x: 0, y: 0 };
                    window.obstacleRecords.push({
                        time_added: timeAdded,
                        type: 'GridWall',
                        id: id,
                        x: worldPos.x,
                        y: worldPos.y,
                        z: 0
                    });
                }
            }
            
            // Record buildings
            if (typeof window.buildings !== 'undefined' && Array.isArray(window.buildings)) {
                for (const b of window.buildings) {
                    window.obstacleRecords.push({
                        time_added: b.addedTime || 0,
                        type: 'Building',
                        id: b.id,
                        x: b.x,
                        y: b.y,
                        z: 0,
                        orientation: b.orientation || 0
                    });
                }
            }
            
            // Record decor
            if (typeof window.decor !== 'undefined' && Array.isArray(window.decor)) {
                for (const d of window.decor) {
                    window.obstacleRecords.push({
                        time_added: d.addedTime || 0,
                        type: 'Decor',
                        id: d.id,
                        x: d.x,
                        y: d.y,
                        z: 0,
                        orientation: d.orientation || 0
                    });
                }
            }
            
            // Record streetlights
            if (typeof window.streetlights !== 'undefined' && Array.isArray(window.streetlights)) {
                for (const s of window.streetlights) {
                    window.obstacleRecords.push({
                        time_added: s.addedTime || 0,
                        type: 'Streetlight',
                        id: s.id,
                        x: s.x,
                        y: s.y,
                        z: 0,
                        orientation: s.orientation || 0
                    });
                }
            }
            
            // Record vehicle path crosswalks
            if (typeof window.vehiclePathCrosswalks !== 'undefined' && Array.isArray(window.vehiclePathCrosswalks)) {
                for (const cw of window.vehiclePathCrosswalks) {
                    const rotRad = cw.rotation || 0;
                    const rotDeg = rotRad * 180 / Math.PI;
                    window.obstacleRecords.push({
                        time_added: cw.addedTime || 0,
                        type: 'VPCrosswalk',
                        id: cw.id || 0,
                        x: cw.x,
                        y: cw.y,
                        z: 0,
                        rotation: rotRad,
                        rotation_deg: rotDeg,
                        cellsLong: cw.cellsLong || 5,
                        cellsWide: cw.cellsWide || 4,
                        controllingTrafficLightId: cw.controllingTrafficLightId || ''
                    });
                }
            }
            
            // Record traffic lights with their states
            // States: 0 = Car mode, 1 = Slowdown, 2 = Pedestrian mode, 3 = Halt mode
            if (typeof window.vpTrafficLights !== 'undefined' && Array.isArray(window.vpTrafficLights)) {
                for (const tl of window.vpTrafficLights) {
                    const linkedCount = (tl.linkedCrosswalks && Array.isArray(tl.linkedCrosswalks)) ? tl.linkedCrosswalks.length : 0;
                    window.obstacleRecords.push({
                        time_added: tl.addedTime || 0,
                        type: 'TrafficLight',
                        id: tl.id || 0,
                        x: tl.x,
                        y: tl.y,
                        z: 0,
                        state: tl.state || 0,
                        lastChange: tl.lastChange || 0,
                        linkedCrosswalkCount: linkedCount
                    });
                }
            }
            
            // Record existing vehicle paths for Blender visualization
            // Vehicle paths are stored in the roads array with isVehiclePath: true
            if (typeof roads !== 'undefined' && Array.isArray(roads)) {
                let pathIndex = 0;
                for (const road of roads) {
                    if (!road || !road.isVehiclePath) continue;
                    
                    const startX = road.start.x;
                    const startY = road.start.y;
                    const endX = road.end.x;
                    const endY = road.end.y;
                    const dx = endX - startX;
                    const dy = endY - startY;
                    const length = Math.hypot(dx, dy);
                    const angle = Math.atan2(dy, dx);
                    
                    const sampleDistance = 10;
                    const numSamples = Math.max(2, Math.ceil(length / sampleDistance));
                    
                    for (let i = 0; i <= numSamples; i++) {
                        const t = i / numSamples;
                        const x = startX + dx * t;
                        const y = startY + dy * t;
                        
                        window.vehiclePathRecords.push({
                            path_id: pathIndex,
                            road_index: roads.indexOf(road),
                            sample_index: i,
                            t: t,
                            x: x,
                            y: y,
                            z: 0,
                            angle_rad: angle,
                            angle_deg: -(angle * 180 / Math.PI),
                            lane_width: road.halfWidth * 2 || 40,
                            length: length
                        });
                    }
                    
                    // Control points
                    window.vehiclePathRecords.push({
                        path_id: pathIndex,
                        road_index: roads.indexOf(road),
                        sample_index: -1,
                        t: 0,
                        x: startX,
                        y: startY,
                        z: 0,
                        angle_rad: angle,
                        angle_deg: -(angle * 180 / Math.PI),
                        lane_width: road.halfWidth * 2 || 40,
                        length: length,
                        control_point_index: 0
                    });
                    window.vehiclePathRecords.push({
                        path_id: pathIndex,
                        road_index: roads.indexOf(road),
                        sample_index: -1,
                        t: 1,
                        x: endX,
                        y: endY,
                        z: 0,
                        angle_rad: angle,
                        angle_deg: -(angle * 180 / Math.PI),
                        lane_width: road.halfWidth * 2 || 40,
                        length: length,
                        control_point_index: 1
                    });
                    
                    pathIndex++;
                }
            }
            
            // Also record curvedPaths if present
            if (typeof window.curvedPaths !== 'undefined' && Array.isArray(window.curvedPaths)) {
                for (const path of window.curvedPaths) {
                    const sampleDistance = 10;
                    const numSamples = Math.max(2, Math.ceil(path.totalLength / sampleDistance));
                    
                    for (let i = 0; i <= numSamples; i++) {
                        const t = i / numSamples;
                        const pos = path.getPosition(t);
                        const tangent = path.getTangent(t);
                        const angle = Math.atan2(tangent.y, tangent.x);
                        
                        window.vehiclePathRecords.push({
                            path_id: -path.id,
                            road_index: -1,
                            sample_index: i,
                            t: t,
                            x: pos.x,
                            y: pos.y,
                            z: 0,
                            angle_rad: angle,
                            angle_deg: -(angle * 180 / Math.PI),
                            lane_width: path.laneWidth || 20,
                            length: path.totalLength || 0
                        });
                    }
                }
            }
            
            // Initialize spawn times for existing vehicles
            if (typeof vehicles !== 'undefined' && Array.isArray(vehicles)) {
                for (const vehicle of vehicles) {
                    if (vehicle.spawnTime === undefined || vehicle.spawnTime === null) {
                        vehicle.spawnTime = 0;
                    }
                }
            }
            if (typeof window.curvedVehicles !== 'undefined' && Array.isArray(window.curvedVehicles)) {
                for (const vehicle of window.curvedVehicles) {
                    if (vehicle.spawnTime === undefined || vehicle.spawnTime === null) {
                        vehicle.spawnTime = 0;
                    }
                }
            }
            
            // Run headless simulation FULLY SYNCHRONOUSLY for maximum speed
            const startTime = performance.now();
            let simTime = 0;
            const physicsFPS = parseInt(document.getElementById('headlessPhysicsFPS').value) || 30;
            const recordHz = parseInt(document.getElementById('headlessRecordHz').value) || 10;
            const fixedDeltaTime = 1 / physicsFPS;
            const recordInterval = 1 / recordHz;
            let nextRecordTime = 0;
            
            // Pre-check what features we actually need
            const hasCrosswalks = (typeof crosswalks !== 'undefined' && Array.isArray(crosswalks) && crosswalks.length > 0) ||
                (typeof window.vehiclePathCrosswalks !== 'undefined' && Array.isArray(window.vehiclePathCrosswalks) && window.vehiclePathCrosswalks.length > 0);
            const hasTrafficLights = typeof window.vpTrafficLights !== 'undefined' && Array.isArray(window.vpTrafficLights) && window.vpTrafficLights.length > 0;
            const hasRealisticWalkers = agents.some(a => a.type === 9);
            const hasGates = typeof window.gates !== 'undefined' && window.gates.length > 0;
            
            headlessProgressText.textContent = 'Running simulation (browser frozen until complete)...';
            headlessProgressBar.style.width = '50%';
            
            // Use a single setTimeout to let the UI update, then run fully synchronously
            setTimeout(() => {
                // FULLY SYNCHRONOUS LOOP - no yields, maximum speed
                while (agents.length > 0 && simTime < maxDuration && !headlessAborted) {
                    // Advance simulation time
                    simTime += fixedDeltaTime;
                    window.simulationTime = simTime;
                    
                    // Update traffic lights (they control crosswalks)
                    if ((hasCrosswalks || hasTrafficLights) && typeof updateTrafficLights === 'function') {
                        updateTrafficLights();
                    }
                    
                    // Update spatial hash only for realistic walkers
                    if (hasRealisticWalkers && window.RealisticWalker && window.RealisticWalker.updateSpatialHash) {
                        window.RealisticWalker.updateSpatialHash(agents);
                    }
                    
                    // Update all agents
                    for (let i = 0; i < agents.length; i++) {
                        agents[i].update(fixedDeltaTime);
                    }
                    
                    // Update gates only if they exist
                    if (hasGates && typeof updateGates === 'function') {
                        updateGates(fixedDeltaTime);
                    }
                    
                    // Update potential destinations - they randomly pick agents and assign goals
                    if (typeof window.potentialDestinations !== 'undefined' && Array.isArray(window.potentialDestinations)) {
                        for (const potDest of window.potentialDestinations) {
                            if (potDest && typeof potDest.update === 'function') {
                                potDest.update(agents, simTime);
                                // Also check for arrivals
                                for (const agent of agents) {
                                    if (agent.potentialDestination === potDest) {
                                        potDest.checkArrival(agent);
                                    }
                                }
                            }
                        }
                    }
                    
                    // Update regular vehicles (from Vehicle Path button)
                    if (typeof vehicles !== 'undefined' && vehicles && vehicles.length > 0) {
                        for (const vehicle of vehicles) {
                            vehicle.update(fixedDeltaTime);
                        }
                        
                        // Track despawn times for finished vehicles
                        for (const vehicle of vehicles) {
                            if (vehicle.finished && vehicle.despawnTime === null) {
                                vehicle.despawnTime = simTime;
                                window.despawnedVehicles.push({
                                    vehicle_id: vehicle.id,
                                    spawn_time: vehicle.spawnTime,
                                    despawn_time: vehicle.despawnTime
                                });
                            }
                        }
                        
                        // Remove finished vehicles
                        vehicles = vehicles.filter(v => !v.finished);
                        window.vehicles = vehicles;
                    }
                    
                    // Spawn new vehicles
                    if (typeof updateVehicleSpawns === 'function') {
                        updateVehicleSpawns();
                    }
                    
                    // Update curved path vehicles
                    if (typeof updateCurvedVehicles === 'function' && window.curvedVehicles && window.curvedVehicles.length > 0) {
                        updateCurvedVehicles(fixedDeltaTime);
                        
                        // Track despawn times for stopped vehicles before removing them
                        for (const vehicle of window.curvedVehicles) {
                            if (vehicle.state === 'stopped' && vehicle.despawnTime === null) {
                                vehicle.despawnTime = simTime;
                                window.despawnedVehicles.push({
                                    vehicle_id: -vehicle.id, // Negative to distinguish from regular vehicles
                                    spawn_time: vehicle.spawnTime,
                                    despawn_time: vehicle.despawnTime
                                });
                            }
                        }
                        
                        // Remove stopped vehicles
                        window.curvedVehicles = window.curvedVehicles.filter(v => v.state !== 'stopped');
                        
                        // Respawn vehicles if count is low
                        if (window.curvedPaths && window.curvedPaths.length > 0 && window.curvedVehicles.length < 10) {
                            if (Math.random() < 0.02) {
                                if (typeof spawnCurvedVehicle === 'function') {
                                    spawnCurvedVehicle();
                                }
                            }
                        }
                    }
                    
                    // Record data at specified frequency
                    if (simTime >= nextRecordTime) {
                        const timeStamp = parseFloat(nextRecordTime.toFixed(6));
                        for (let i = 0; i < agents.length; i++) {
                            const agent = agents[i];
                            const id = (typeof agent.id !== 'undefined') ? agent.id : i + 1;
                            let yawDeg;
                            if (typeof agent.angle !== 'undefined' && !isNaN(agent.angle)) {
                                yawDeg = -(agent.angle * 180 / Math.PI);
                            } else {
                                yawDeg = Math.atan2(-agent.vy, agent.vx) * 180 / Math.PI;
                            }
                            if (!isFinite(yawDeg)) yawDeg = 0;
                            const speed = Math.sqrt(agent.vx * agent.vx + agent.vy * agent.vy);
                            window.recordData.push({
                                time_s: timeStamp,
                                agent_id: id,
                                x: agent.x,
                                y: agent.y,
                                z: 0,
                                yaw_deg: yawDeg,
                                speed_mps: speed
                            });
                        }
                        
                        // Record regular vehicle positions
                        // Track previous yaw per vehicle for unwrapping (prevents 270° spins)
                        if (!window._vehiclePrevYaw) window._vehiclePrevYaw = {};
                        
                        if (typeof vehicles !== 'undefined' && vehicles && vehicles.length > 0) {
                            for (const vehicle of vehicles) {
                                const x = vehicle.x;
                                const y = vehicle.y;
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
                                
                                window.vehicleRecordData.push({
                                    time_s: timeStamp,
                                    vehicle_id: vehicle.id,
                                    x: x,
                                    y: y,
                                    z: 0,
                                    yaw_deg: yawDeg,
                                    speed_mps: speed,
                                    spawn_time: vehicle.spawnTime,
                                    road_index: vehicle.roadIndex !== undefined ? vehicle.roadIndex : -1
                                });
                            }
                        }
                        
                        // Record curved vehicle positions
                        // Track previous yaw for curved vehicles too
                        if (!window._curvedVehiclePrevYaw) window._curvedVehiclePrevYaw = {};
                        
                        if (window.curvedVehicles && window.curvedVehicles.length > 0) {
                            for (const vehicle of window.curvedVehicles) {
                                const x = vehicle.position.x;
                                const y = vehicle.position.y;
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
                                
                                window.vehicleRecordData.push({
                                    time_s: timeStamp,
                                    vehicle_id: -vehicle.id, // Negative to distinguish
                                    x: x,
                                    y: y,
                                    z: 0,
                                    yaw_deg: yawDeg,
                                    speed_mps: speed,
                                    spawn_time: vehicle.spawnTime,
                                    path_id: vehicle.pathId
                                });
                            }
                        }
                        
                        nextRecordTime += recordInterval;
                    }
                }
                
                // Simulation complete
                const endTime = performance.now();
                const runtime = ((endTime - startTime) / 1000).toFixed(2);
                const simTimeStr = simTime.toFixed(2);
                
                headlessRunning = false;
                window.recordActive = false;
                
                headlessProgressText.textContent = 'Generating CSV files...';
                headlessProgressBar.style.width = '100%';
                
                generateHeadlessCSVs();
                
                const reason = agents.length === 0 ? 'All agents evacuated' : 
                              headlessAborted ? 'Aborted' : 'Max duration reached';
                
                // Update results section in modal
                headlessProgress.style.display = 'none';
                headlessResults.style.display = 'block';
                document.getElementById('resultReason').textContent = reason;
                document.getElementById('resultSimTime').textContent = simTimeStr + 's';
                document.getElementById('resultRuntime').textContent = runtime + 's';
                document.getElementById('resultSpeed').textContent = (parseFloat(simTimeStr) / parseFloat(runtime)).toFixed(1) + 'x realtime';
                document.getElementById('resultAgents').textContent = initialAgentCount;
                document.getElementById('resultDataPoints').textContent = window.recordData.length;
                document.getElementById('resultSettings').textContent = `${physicsFPS} FPS, ${recordHz} Hz`;
                
                headlessStartBtn.disabled = false;
            }, 50);
            
        } catch (error) {
            headlessRunning = false;
            headlessProgressText.textContent = `Error: ${error.message}`;
            headlessStartBtn.disabled = false;
            console.error('Headless simulation error:', error);
        }
    });
    
    // Generate CSV files from recorded data
    function generateHeadlessCSVs() {
        if (!window.recordData || window.recordData.length === 0) {
            console.warn('No data to export');
            return;
        }
        
        // Sort data
        window.recordData.sort((a, b) => {
            if (a.agent_id !== b.agent_id) return a.agent_id - b.agent_id;
            return a.time_s - b.time_s;
        });
        
        // Compute coordinate transform
        let minX = Infinity;
        let maxY = -Infinity;
        for (const row of window.recordData) {
            if (row.x < minX) minX = row.x;
            if (row.y > maxY) maxY = row.y;
        }
        if (window.obstacleRecords && window.obstacleRecords.length > 0) {
            for (const rec of window.obstacleRecords) {
                if (rec.x < minX) minX = rec.x;
                if (rec.y > maxY) maxY = rec.y;
            }
        }
        // Include vehicle data in coordinate transform
        if (window.vehicleRecordData && window.vehicleRecordData.length > 0) {
            for (const rec of window.vehicleRecordData) {
                if (rec.x < minX) minX = rec.x;
                if (rec.y > maxY) maxY = rec.y;
            }
        }
        // Include vehicle path data in coordinate transform
        if (window.vehiclePathRecords && window.vehiclePathRecords.length > 0) {
            for (const rec of window.vehiclePathRecords) {
                if (rec.x < minX) minX = rec.x;
                if (rec.y > maxY) maxY = rec.y;
            }
        }
        
        // Build agent CSV
        let csv = 'time_s,agent_id,x,y,z,yaw_deg,speed_mps\n';
        const firstForAgent = {};
        for (const row of window.recordData) {
            const agent = row.agent_id;
            const isFirst = !firstForAgent[agent];
            if (isFirst) firstForAgent[agent] = true;
            const adjX = row.x - minX;
            const adjY = maxY - row.y;
            const finalX = isFirst ? 9999 : adjX;
            const finalY = isFirst ? 9999 : adjY;
            csv += `${row.time_s},${row.agent_id},${finalX},${finalY},${row.z},${row.yaw_deg},${row.speed_mps}
`;
        }
        
        const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
        const blob = new Blob([csv], { type: 'text/csv' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `crowd_record_headless_${timestamp}.csv`;
        a.style.display = 'none';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        
        // Build obstacle CSV
        if (window.obstacleRecords && window.obstacleRecords.length > 0) {
            window.obstacleRecords.sort((a, b) => {
                if (a.time_added !== b.time_added) return a.time_added - b.time_added;
                if (a.type !== b.type) return a.type.localeCompare(b.type);
                return (a.id || 0) - (b.id || 0);
            });
            let csv2 = 'time_added,type,id,x,y,z,orientation,rotation,rotation_deg,cells_long,cells_wide,state,last_change,controlling_traffic_light_id,linked_crosswalk_count\n';
            for (const rec of window.obstacleRecords) {
                const adjX = rec.x - minX;
                const adjY = maxY - rec.y;
                const orientation = (rec.orientation !== undefined) ? rec.orientation : '';
                const rotation = (rec.rotation !== undefined) ? rec.rotation : '';
                const rotationDeg = (rec.rotation_deg !== undefined) ? rec.rotation_deg : '';
                const cellsLong = (rec.cellsLong !== undefined) ? rec.cellsLong : '';
                const cellsWide = (rec.cellsWide !== undefined) ? rec.cellsWide : '';
                const state = (rec.state !== undefined) ? rec.state : '';
                const lastChange = (rec.lastChange !== undefined) ? rec.lastChange : '';
                const controllingTL = (rec.controllingTrafficLightId !== undefined) ? rec.controllingTrafficLightId : '';
                const linkedCount = (rec.linkedCrosswalkCount !== undefined) ? rec.linkedCrosswalkCount : '';
                csv2 += `${rec.time_added},${rec.type},${rec.id},${adjX},${adjY},${rec.z},${orientation},${rotation},${rotationDeg},${cellsLong},${cellsWide},${state},${lastChange},${controllingTL},${linkedCount}
`;
            }
            const blob2 = new Blob([csv2], { type: 'text/csv' });
            const url2 = URL.createObjectURL(blob2);
            const a2 = document.createElement('a');
            a2.href = url2;
            a2.download = `obstacle_record_headless_${timestamp}.csv`;
            a2.style.display = 'none';
            document.body.appendChild(a2);
            a2.click();
            document.body.removeChild(a2);
            URL.revokeObjectURL(url2);
        }
        
        // Build vehicle CSV
        if (window.vehicleRecordData && window.vehicleRecordData.length > 0) {
            window.vehicleRecordData.sort((a, b) => {
                if (a.vehicle_id !== b.vehicle_id) return a.vehicle_id - b.vehicle_id;
                return a.time_s - b.time_s;
            });
            
            // Build despawn time lookup
            const despawnTimes = {};
            if (window.despawnedVehicles && window.despawnedVehicles.length > 0) {
                for (const dv of window.despawnedVehicles) {
                    despawnTimes[dv.vehicle_id] = dv.despawn_time;
                }
            }
            
            const firstForVehicle = {};
            let csvVehicle = 'time_s,vehicle_id,x,y,z,yaw_deg,speed_mps,spawn_time,despawn_time\n';
            
            for (const rec of window.vehicleRecordData) {
                const vid = rec.vehicle_id;
                const isFirst = !firstForVehicle[vid];
                if (isFirst) firstForVehicle[vid] = true;
                
                const adjX = rec.x - minX;
                const adjY = maxY - rec.y;
                const finalX = isFirst ? 9999 : adjX;
                const finalY = isFirst ? 9999 : adjY;
                
                const despawnTime = despawnTimes[vid] !== undefined ? despawnTimes[vid] : '';
                
                csvVehicle += `${rec.time_s},${vid},${finalX},${finalY},${rec.z},${rec.yaw_deg},${rec.speed_mps},${rec.spawn_time},${despawnTime}
`;
            }
            
            const blobVehicle = new Blob([csvVehicle], { type: 'text/csv' });
            const urlVehicle = URL.createObjectURL(blobVehicle);
            const aVehicle = document.createElement('a');
            aVehicle.href = urlVehicle;
            aVehicle.download = `vehicle_record_headless_${timestamp}.csv`;
            aVehicle.style.display = 'none';
            document.body.appendChild(aVehicle);
            aVehicle.click();
            document.body.removeChild(aVehicle);
            URL.revokeObjectURL(urlVehicle);
        }
        
        // Build vehicle path CSV
        if (window.vehiclePathRecords && window.vehiclePathRecords.length > 0) {
            window.vehiclePathRecords.sort((a, b) => {
                if (a.path_id !== b.path_id) return a.path_id - b.path_id;
                if (a.sample_index === -1 && b.sample_index !== -1) return -1;
                if (a.sample_index !== -1 && b.sample_index === -1) return 1;
                if (a.sample_index === -1 && b.sample_index === -1) {
                    return (a.control_point_index || 0) - (b.control_point_index || 0);
                }
                return a.sample_index - b.sample_index;
            });
            
            let csvPath = 'path_id,road_index,sample_index,t,x,y,z,angle_deg,lane_width,length,control_point_index\n';
            
            for (const rec of window.vehiclePathRecords) {
                const adjX = rec.x - minX;
                const adjY = maxY - rec.y;
                const cpIndex = rec.control_point_index !== undefined ? rec.control_point_index : '';
                const roadIdx = rec.road_index !== undefined ? rec.road_index : '';
                
                csvPath += `${rec.path_id},${roadIdx},${rec.sample_index},${rec.t},${adjX},${adjY},${rec.z},${rec.angle_deg},${rec.lane_width},${rec.length || ''},${cpIndex}
`;
            }
            
            const blobPath = new Blob([csvPath], { type: 'text/csv' });
            const urlPath = URL.createObjectURL(blobPath);
            const aPath = document.createElement('a');
            aPath.href = urlPath;
            aPath.download = `vehicle_path_record_headless_${timestamp}.csv`;
            aPath.style.display = 'none';
            document.body.appendChild(aPath);
            aPath.click();
            document.body.removeChild(aPath);
            URL.revokeObjectURL(urlPath);
        }
    }
});
