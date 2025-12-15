// Custom Scenario: Metro Station with Gates and Gated Destination
// Demonstrates:
// - Type 9 agents queueing at gates
// - Gated destination that requires passing through gate first
// - Agents choosing between closest or least congested gate

function loadCustomScenario() {
    agents = [];
    walls = [];
    doors = [];
    for (const fire of fires) { fire.removeInvisibleWalls(); }
    fires = [];
    destinations = []; // IMPORTANT: Clear regular destinations
    
    // Clear gates and gated destinations
    if (typeof clearGates === 'function') clearGates();
    if (typeof clearGatedDestinations === 'function') clearGatedDestinations();
    window.gates = [];
    window.gatedDestinations = [];
    
    if (gridManager) {
        if (gridManager.clearGridCellWalls) gridManager.clearGridCellWalls();
        if (gridManager.clearGridCellExits) gridManager.clearGridCellExits();
    }
    if (window.gridExitDestMap) window.gridExitDestMap.clear();
    
    const gridWallsData = [];
    
    // Layout: Entrance hall -> 3 Gates -> Platform with Gated Destination
    
    // Entrance hall walls
    for (let x = 10; x <= 35; x++) { 
        gridWallsData.push([x, 15]); 
        gridWallsData.push([x, 45]); 
    }
    for (let y = 15; y <= 45; y++) { 
        gridWallsData.push([10, y]); 
    }
    
    // Gate barrier wall at x=35 - will remove cells for gates
    for (let y = 15; y <= 45; y++) {
        gridWallsData.push([35, y]);
    }
    
    // Platform area
    for (let x = 35; x <= 75; x++) { 
        gridWallsData.push([x, 15]); 
        gridWallsData.push([x, 45]); 
    }
    for (let y = 15; y <= 45; y++) { 
        gridWallsData.push([75, y]); 
    }
    
    // Apply walls
    gridWallsData.forEach(([gx, gy]) => {
        if (gridManager) gridManager.setGridCellWall(gx, gy, true);
    });
    
    // Create 3 gates by removing wall cells and adding Gate objects
    if (typeof Gate !== 'undefined' && gridManager) {
        // Gate 1 at y=22
        for (let dy = -1; dy <= 1; dy++) {
            gridManager.setGridCellWall(35, 22 + dy, false);
        }
        const pos1 = gridManager.gridToWorld(35, 22);
        window.gates.push(new Gate(pos1.x, pos1.y, 'east', {
            gridCells: [{gx: 35, gy: 21}, {gx: 35, gy: 22}, {gx: 35, gy: 23}],
            minProcessTime: 1,
            maxProcessTime: 5,
            captureDistance: 100,
            captureWidth: 50
        }));
        
        // Gate 2 at y=30
        for (let dy = -1; dy <= 1; dy++) {
            gridManager.setGridCellWall(35, 30 + dy, false);
        }
        const pos2 = gridManager.gridToWorld(35, 30);
        window.gates.push(new Gate(pos2.x, pos2.y, 'east', {
            gridCells: [{gx: 35, gy: 29}, {gx: 35, gy: 30}, {gx: 35, gy: 31}],
            minProcessTime: 1,
            maxProcessTime: 5,
            captureDistance: 100,
            captureWidth: 50
        }));
        
        // Gate 3 at y=38
        for (let dy = -1; dy <= 1; dy++) {
            gridManager.setGridCellWall(35, 38 + dy, false);
        }
        const pos3 = gridManager.gridToWorld(35, 38);
        window.gates.push(new Gate(pos3.x, pos3.y, 'east', {
            gridCells: [{gx: 35, gy: 37}, {gx: 35, gy: 38}, {gx: 35, gy: 39}],
            minProcessTime: 1,
            maxProcessTime: 5,
            captureDistance: 100,
            captureWidth: 50
        }));
        
        console.log("Created " + window.gates.length + " gates");
    }
    
    // Create a GATED DESTINATION in the platform area (NO regular destinations!)
    if (typeof addGatedDestination === 'function' && gridManager) {
        const destPos = gridManager.gridToWorld(65, 30);
        const gd = addGatedDestination(destPos.x, destPos.y);
        console.log("Created gated destination at (" + destPos.x + ", " + destPos.y + ")");
        console.log("Gated destinations count: " + window.gatedDestinations.length);
    }
    
    // Create 20 TYPE 9 agents in entrance hall
    for (let i = 0; i < 20; i++) {
        const x = 13 + (i % 5) * 4;
        const y = 20 + Math.floor(i / 5) * 5;
        if (gridManager) {
            const wp = gridManager.gridToWorld(x, y);
            const agent = new Agent(wp.x, wp.y, 9);
            // Ensure fresh state
            agent.hasPassedGate = false;
            agent.isInGateQueue = false;
            agent.targetGateId = null;
            agents.push(agent);
        }
    }
    
    updatePathfinding();
    render();
    updateUI();
    
    window.showQueueSpots = true;
    
    console.log("=========================================");
    console.log("Metro Station with Gated Destination:");
    console.log("- " + agents.length + " Type 9 agents");
    console.log("- " + window.gates.length + " east-facing gates");
    console.log("- " + window.gatedDestinations.length + " gated destination(s)");
    console.log("- NO regular destinations");
    console.log("- Agents MUST pass through gate to reach destination");
    console.log("=========================================");
}

loadCustomScenario();
