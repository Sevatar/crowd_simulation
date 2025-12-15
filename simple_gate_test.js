// Custom Scenario: Simple Gate Test
// Single gate for testing queueing behavior

function loadCustomScenario() {
    agents = [];
    walls = [];
    doors = [];
    for (const fire of fires) { fire.removeInvisibleWalls(); }
    fires = [];
    destinations = [];
    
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
    
    // Simple corridor with gate
    for (let x = 10; x <= 70; x++) {
        gridWallsData.push([x, 20]);
        gridWallsData.push([x, 40]);
    }
    for (let y = 20; y <= 40; y++) {
        gridWallsData.push([10, y]);
        gridWallsData.push([70, y]);
        gridWallsData.push([40, y]); // Gate barrier
    }
    
    gridWallsData.forEach(([gx, gy]) => {
        if (gridManager) gridManager.setGridCellWall(gx, gy, true);
    });
    
    // Create gate at x=40, y=30 (remove 3 wall cells)
    if (typeof Gate !== 'undefined' && gridManager) {
        for (let dy = -1; dy <= 1; dy++) {
            gridManager.setGridCellWall(40, 30 + dy, false);
        }
        const pos = gridManager.gridToWorld(40, 30);
        window.gates.push(new Gate(pos.x, pos.y, 'east', {
            gridCells: [{gx: 40, gy: 29}, {gx: 40, gy: 30}, {gx: 40, gy: 31}],
            minProcessTime: 2,
            maxProcessTime: 4,
            captureDistance: 120,
            captureWidth: 60
        }));
    }
    
    // Normal destination on the right (not gated)
    for (let y = 28; y <= 32; y++) {
        if (gridManager) {
            gridManager.setGridCellWall(70, y, false);
            gridManager.setGridCellExit(70, y, true);
            const wp = gridManager.gridToWorld(70, y);
            const d = new Destination(wp.x, wp.y);
            d.radius = gridManager.cellSize * 0.5;
            d.gridKey = `70,${y}`;
            d.isGridExit = true;
            destinations.push(d);
            if (!window.gridExitDestMap) window.gridExitDestMap = new Map();
            window.gridExitDestMap.set(`70,${y}`, d);
        }
    }
    
    // Create Type 9 agents on left side
    for (let i = 0; i < 10; i++) {
        const x = 15 + (i % 5) * 4;
        const y = 26 + Math.floor(i / 5) * 5;
        if (gridManager) {
            const wp = gridManager.gridToWorld(x, y);
            agents.push(new Agent(wp.x, wp.y, 9));
        }
    }
    
    // Also create 3 Type 2 agents to show they DON'T queue
    for (let i = 0; i < 3; i++) {
        if (gridManager) {
            const wp = gridManager.gridToWorld(18, 30 + i * 2);
            agents.push(new Agent(wp.x, wp.y, 2)); // Type 2 - should pass through
        }
    }
    
    updatePathfinding();
    render();
    updateUI();
    
    window.showQueueSpots = true;
    
    console.log("=========================================");
    console.log("Simple Gate Test:");
    console.log("- 10 Type 9 agents (WILL queue)");
    console.log("- 3 Type 2 agents (will NOT queue)");
    console.log("- 1 gate facing east");
    console.log("- Normal destination (not gated)");
    console.log("=========================================");
}

loadCustomScenario();
