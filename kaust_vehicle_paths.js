// KAUST Campus Vehicle Paths
// King Abdullah University of Science and Technology, Thuwal, Saudi Arabia
// Simplified road network representing main campus roads
//
// Layout (approximate):
// - Main Gate at bottom center  
// - Central roundabout
// - Campus spine road going north
// - Discovery Square (central retail/dining)
// - Academic buildings (Ibn Sina, Al Khawarizmi, etc.)
// - Residential areas (Gardens)
// - Harbor/Marina to the east
//
// Canvas coordinates: 1200x800, origin at top-left
// Grid cell size assumed to be 10 pixels
//
// Junction strategy: Roads connect when endpoints share the same grid cell.
// We create continuous chains by ensuring end of one path = start of next.

function loadCustomScenario() {
    // Clear existing objects - use window globals
    if (typeof window.agents !== 'undefined') window.agents.length = 0;
    if (typeof agents !== 'undefined') agents.length = 0;
    
    if (typeof window.walls !== 'undefined') window.walls.length = 0;
    if (typeof walls !== 'undefined') walls.length = 0;
    
    if (typeof window.doors !== 'undefined') window.doors.length = 0;
    if (typeof doors !== 'undefined') doors.length = 0;
    
    // Clear fires
    if (typeof window.fires !== 'undefined') {
        for (const fire of window.fires) { 
            if (fire && fire.removeInvisibleWalls) fire.removeInvisibleWalls(); 
        }
        window.fires.length = 0;
    }
    if (typeof fires !== 'undefined') {
        for (const fire of fires) { 
            if (fire && fire.removeInvisibleWalls) fire.removeInvisibleWalls(); 
        }
        fires.length = 0;
    }
    
    if (typeof window.destinations !== 'undefined') window.destinations.length = 0;
    if (typeof destinations !== 'undefined') destinations.length = 0;
    
    // Clear roads and vehicle paths
    if (typeof window.roads !== 'undefined') {
        window.roads.length = 0;
    }
    if (typeof roads !== 'undefined') {
        roads.length = 0;
    }
    if (typeof window.crosswalks !== 'undefined') {
        window.crosswalks.length = 0;
    }
    if (typeof crosswalks !== 'undefined') {
        crosswalks.length = 0;
    }
    
    // Clear gates and gated destinations
    if (typeof clearGates === 'function') clearGates();
    if (typeof clearGatedDestinations === 'function') clearGatedDestinations();
    window.gates = [];
    window.gatedDestinations = [];
    window.gridDestinations = [];
    
    // Clear grid
    var gm = window.gridManager || (typeof gridManager !== 'undefined' ? gridManager : null);
    if (gm) {
        if (gm.clearGridCellWalls) gm.clearGridCellWalls();
        if (gm.clearGridCellExits) gm.clearGridCellExits();
    }
    if (window.gridExitDestMap) window.gridExitDestMap.clear();

    // Helper to create vehicle path
    function vp(x1, y1, x2, y2) {
        if (typeof window.createVehiclePath === 'function') {
            return window.createVehiclePath(x1, y1, x2, y2);
        } else if (typeof createVehiclePath === 'function') {
            return createVehiclePath(x1, y1, x2, y2);
        } else {
            console.error('createVehiclePath not found');
            return null;
        }
    }

    // =========================================================================
    // KAUST ROAD NETWORK - Connected Chains
    // =========================================================================
    // Each chain starts from a spawn point and branches out.
    // Coordinates designed to fit in 1200x800 canvas.
    
    // KEY JUNCTIONS (shared endpoints for connections):
    const GATE = { x: 600, y: 750 };           // Main gate entrance
    const ROUNDABOUT = { x: 600, y: 620 };     // Main roundabout center
    const SPINE_J1 = { x: 600, y: 520 };       // Spine junction 1
    const SPINE_J2 = { x: 600, y: 400 };       // Discovery Square junction
    const SPINE_J3 = { x: 600, y: 280 };       // Academic junction
    const SPINE_J4 = { x: 600, y: 160 };       // Library junction
    const NORTH_END = { x: 600, y: 60 };       // North terminus
    
    const WEST_R1 = { x: 400, y: 620 };        // West roundabout exit
    const EAST_R1 = { x: 800, y: 620 };        // East roundabout exit
    
    const DISCOVERY_W = { x: 400, y: 400 };    // Discovery Square west
    const DISCOVERY_E = { x: 800, y: 400 };    // Discovery Square east
    
    const GARDENS_N = { x: 200, y: 400 };      // Gardens north
    const GARDENS_S = { x: 200, y: 620 };      // Gardens south
    const GARDENS_SW = { x: 100, y: 700 };     // Gardens southwest
    
    const HARBOR_N = { x: 1000, y: 400 };      // Harbor north
    const HARBOR_S = { x: 1000, y: 620 };      // Harbor south
    const MARINA = { x: 1100, y: 550 };        // Marina
    
    const ACADEMIC_W = { x: 300, y: 280 };     // Academic west
    const ACADEMIC_E = { x: 900, y: 280 };     // Academic east
    
    const LIBRARY_W = { x: 400, y: 160 };      // Library west
    const LIBRARY_E = { x: 800, y: 160 };      // Library east

    // -------------------------------------------------------------------------
    // CHAIN 1: Main Gate → Roundabout → North (Campus Spine)
    // -------------------------------------------------------------------------
    
    // Entry from south (this is a spawn road)
    vp(GATE.x, GATE.y + 30, GATE.x, GATE.y);
    
    // Gate to roundabout
    vp(GATE.x, GATE.y, ROUNDABOUT.x, ROUNDABOUT.y);
    
    // Roundabout north to spine junction 1
    vp(ROUNDABOUT.x, ROUNDABOUT.y, SPINE_J1.x, SPINE_J1.y);
    
    // Spine J1 to Discovery Square (J2)
    vp(SPINE_J1.x, SPINE_J1.y, SPINE_J2.x, SPINE_J2.y);
    
    // Discovery Square to Academic junction (J3)
    vp(SPINE_J2.x, SPINE_J2.y, SPINE_J3.x, SPINE_J3.y);
    
    // Academic to Library junction (J4)
    vp(SPINE_J3.x, SPINE_J3.y, SPINE_J4.x, SPINE_J4.y);
    
    // Library to north terminus
    vp(SPINE_J4.x, SPINE_J4.y, NORTH_END.x, NORTH_END.y);

    // -------------------------------------------------------------------------
    // CHAIN 2: Roundabout West → Gardens
    // -------------------------------------------------------------------------
    
    // Roundabout west exit
    vp(ROUNDABOUT.x, ROUNDABOUT.y, WEST_R1.x, WEST_R1.y);
    
    // West to Gardens south
    vp(WEST_R1.x, WEST_R1.y, GARDENS_S.x, GARDENS_S.y);
    
    // Gardens south to Gardens north
    vp(GARDENS_S.x, GARDENS_S.y, GARDENS_N.x, GARDENS_N.y);
    
    // Gardens north to Discovery west (connects to spine)
    vp(GARDENS_N.x, GARDENS_N.y, DISCOVERY_W.x, DISCOVERY_W.y);
    
    // Gardens southwest loop
    vp(GARDENS_S.x, GARDENS_S.y, GARDENS_SW.x, GARDENS_SW.y);
    vp(GARDENS_SW.x, GARDENS_SW.y, GARDENS_SW.x, GARDENS_SW.y - 100);
    vp(GARDENS_SW.x, GARDENS_SW.y - 100, GARDENS_S.x, GARDENS_S.y - 100);

    // -------------------------------------------------------------------------
    // CHAIN 3: Roundabout East → Harbor/Marina
    // -------------------------------------------------------------------------
    
    // Roundabout east exit
    vp(ROUNDABOUT.x, ROUNDABOUT.y, EAST_R1.x, EAST_R1.y);
    
    // East to Harbor south
    vp(EAST_R1.x, EAST_R1.y, HARBOR_S.x, HARBOR_S.y);
    
    // Harbor south to Harbor north
    vp(HARBOR_S.x, HARBOR_S.y, HARBOR_N.x, HARBOR_N.y);
    
    // Harbor north to Discovery east (connects to spine)
    vp(HARBOR_N.x, HARBOR_N.y, DISCOVERY_E.x, DISCOVERY_E.y);
    
    // Marina branch from Harbor south
    vp(HARBOR_S.x, HARBOR_S.y, MARINA.x, MARINA.y);
    vp(MARINA.x, MARINA.y, MARINA.x, MARINA.y - 100);
    vp(MARINA.x, MARINA.y - 100, HARBOR_N.x, HARBOR_N.y - 50);

    // -------------------------------------------------------------------------
    // CHAIN 4: Discovery Square Loop (West side)
    // -------------------------------------------------------------------------
    
    // From spine J2 west
    vp(SPINE_J2.x, SPINE_J2.y, DISCOVERY_W.x, DISCOVERY_W.y);
    
    // Discovery west loop north
    vp(DISCOVERY_W.x, DISCOVERY_W.y, DISCOVERY_W.x, DISCOVERY_W.y - 60);
    vp(DISCOVERY_W.x, DISCOVERY_W.y - 60, SPINE_J2.x, SPINE_J2.y - 60);
    
    // Discovery west loop south  
    vp(DISCOVERY_W.x, DISCOVERY_W.y, DISCOVERY_W.x, DISCOVERY_W.y + 60);
    vp(DISCOVERY_W.x, DISCOVERY_W.y + 60, SPINE_J1.x, SPINE_J1.y);

    // -------------------------------------------------------------------------
    // CHAIN 5: Discovery Square Loop (East side)
    // -------------------------------------------------------------------------
    
    // From spine J2 east
    vp(SPINE_J2.x, SPINE_J2.y, DISCOVERY_E.x, DISCOVERY_E.y);
    
    // Discovery east loop north
    vp(DISCOVERY_E.x, DISCOVERY_E.y, DISCOVERY_E.x, DISCOVERY_E.y - 60);
    vp(DISCOVERY_E.x, DISCOVERY_E.y - 60, SPINE_J2.x, SPINE_J2.y - 60);
    
    // Discovery east loop south
    vp(DISCOVERY_E.x, DISCOVERY_E.y, DISCOVERY_E.x, DISCOVERY_E.y + 60);
    vp(DISCOVERY_E.x, DISCOVERY_E.y + 60, SPINE_J1.x + 100, SPINE_J1.y);

    // -------------------------------------------------------------------------
    // CHAIN 6: Academic Area (West - Ibn Sina, Al Khawarizmi)
    // -------------------------------------------------------------------------
    
    // From spine J3 west
    vp(SPINE_J3.x, SPINE_J3.y, ACADEMIC_W.x, ACADEMIC_W.y);
    
    // Academic west to far west (Al Khawarizmi)
    vp(ACADEMIC_W.x, ACADEMIC_W.y, ACADEMIC_W.x - 100, ACADEMIC_W.y);
    
    // Ibn Sina loop
    vp(ACADEMIC_W.x, ACADEMIC_W.y, ACADEMIC_W.x, ACADEMIC_W.y - 60);
    vp(ACADEMIC_W.x, ACADEMIC_W.y - 60, ACADEMIC_W.x + 100, ACADEMIC_W.y - 60);
    vp(ACADEMIC_W.x + 100, ACADEMIC_W.y - 60, SPINE_J3.x, SPINE_J3.y - 40);
    
    // Connect to Gardens north
    vp(ACADEMIC_W.x - 100, ACADEMIC_W.y, GARDENS_N.x, GARDENS_N.y);

    // -------------------------------------------------------------------------
    // CHAIN 7: Academic Area (East - Research buildings)
    // -------------------------------------------------------------------------
    
    // From spine J3 east
    vp(SPINE_J3.x, SPINE_J3.y, ACADEMIC_E.x, ACADEMIC_E.y);
    
    // Academic east loop
    vp(ACADEMIC_E.x, ACADEMIC_E.y, ACADEMIC_E.x, ACADEMIC_E.y - 60);
    vp(ACADEMIC_E.x, ACADEMIC_E.y - 60, ACADEMIC_E.x - 100, ACADEMIC_E.y - 60);
    vp(ACADEMIC_E.x - 100, ACADEMIC_E.y - 60, SPINE_J3.x + 100, SPINE_J3.y - 40);
    
    // Connect to Harbor
    vp(ACADEMIC_E.x, ACADEMIC_E.y, HARBOR_N.x, HARBOR_N.y);

    // -------------------------------------------------------------------------
    // CHAIN 8: Library Area
    // -------------------------------------------------------------------------
    
    // From spine J4 west
    vp(SPINE_J4.x, SPINE_J4.y, LIBRARY_W.x, LIBRARY_W.y);
    
    // Library west loop
    vp(LIBRARY_W.x, LIBRARY_W.y, LIBRARY_W.x, LIBRARY_W.y - 60);
    vp(LIBRARY_W.x, LIBRARY_W.y - 60, NORTH_END.x, NORTH_END.y);
    
    // From spine J4 east
    vp(SPINE_J4.x, SPINE_J4.y, LIBRARY_E.x, LIBRARY_E.y);
    
    // Library east loop
    vp(LIBRARY_E.x, LIBRARY_E.y, LIBRARY_E.x, LIBRARY_E.y - 60);
    vp(LIBRARY_E.x, LIBRARY_E.y - 60, NORTH_END.x, NORTH_END.y);

    // -------------------------------------------------------------------------
    // CHAIN 9: Beach Road (South perimeter)
    // -------------------------------------------------------------------------
    
    // From Gate west along beach
    vp(GATE.x, GATE.y, GATE.x - 200, GATE.y);
    vp(GATE.x - 200, GATE.y, GARDENS_SW.x, GARDENS_SW.y);
    
    // From Gate east along beach
    vp(GATE.x, GATE.y, GATE.x + 200, GATE.y);
    vp(GATE.x + 200, GATE.y, HARBOR_S.x, HARBOR_S.y + 80);
    vp(HARBOR_S.x, HARBOR_S.y + 80, MARINA.x, MARINA.y + 100);

    // -------------------------------------------------------------------------
    // ADDITIONAL CONNECTING ROADS
    // -------------------------------------------------------------------------
    
    // Cross connector between Gardens and Discovery
    vp(GARDENS_N.x + 100, GARDENS_N.y, DISCOVERY_W.x - 50, DISCOVERY_W.y);
    
    // Cross connector between Harbor and Discovery
    vp(HARBOR_N.x - 100, HARBOR_N.y, DISCOVERY_E.x + 50, DISCOVERY_E.y);
    
    // Parking loop near Discovery
    vp(SPINE_J1.x - 80, SPINE_J1.y, SPINE_J1.x - 80, SPINE_J1.y - 60);
    vp(SPINE_J1.x + 80, SPINE_J1.y, SPINE_J1.x + 80, SPINE_J1.y - 60);

    // =========================================================================
    // SPAWN POINTS (for vehicle spawning)
    // =========================================================================
    
    // Initialize spawnPoints if needed
    if (typeof window.spawnPoints === 'undefined') {
        window.spawnPoints = [];
    }
    
    // Clear existing spawn points
    window.spawnPoints.length = 0;
    
    // Main gate spawn
    window.spawnPoints.push({ x: GATE.x, y: GATE.y + 30, type: 'vehicle', mapIndex: 0 });
    
    // Gardens spawn
    window.spawnPoints.push({ x: GARDENS_SW.x, y: GARDENS_SW.y + 20, type: 'vehicle', mapIndex: 0 });
    
    // Marina spawn
    window.spawnPoints.push({ x: MARINA.x + 20, y: MARINA.y + 100, type: 'vehicle', mapIndex: 0 });

    // =========================================================================
    // Update pathfinding after creating all roads
    // =========================================================================
    
    if (typeof window.updatePathfinding === 'function') {
        window.updatePathfinding();
    } else if (typeof updatePathfinding === 'function') {
        updatePathfinding();
    }
    
    // Render changes
    if (typeof window.render === 'function') {
        window.render();
    } else if (typeof render === 'function') {
        render();
    }
    if (typeof window.renderMinimaps === 'function') {
        window.renderMinimaps();
    } else if (typeof renderMinimaps === 'function') {
        renderMinimaps();
    }
    
    console.log('KAUST Campus Vehicle Paths loaded successfully');
    console.log('Roads/Paths created:', (window.roads || roads) ? (window.roads || roads).length : 0);
    console.log('Spawn points:', (window.spawnPoints || spawnPoints) ? (window.spawnPoints || spawnPoints).length : 0);
}

// Execute the scenario
loadCustomScenario();
