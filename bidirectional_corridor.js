// Custom Scenario: Bidirectional Corridor
// Simulates high-density counter-flow in a corridor
// Relevant for: Lane formation, Hajj pilgrimage flows, crowd crush prevention

function loadCustomScenario() {
    agents = [];
    walls = [];
    doors = [];
    for (const fire of fires) { fire.removeInvisibleWalls(); }
    fires = [];
    destinations = [];
    if (typeof window.gates !== 'undefined') window.gates = [];
    if (gridManager) {
        if (gridManager.clearGridCellWalls) gridManager.clearGridCellWalls();
        if (gridManager.clearGridCellExits) gridManager.clearGridCellExits();
    }
    if (window.gridExitDestMap) window.gridExitDestMap.clear();
    
    const gridWallsData = [];
    
    // Corridor walls
    for (let x = 10; x <= 90; x++) { 
        gridWallsData.push([x, 25]); 
        gridWallsData.push([x, 35]); 
    }
    
    // End walls with exit gaps
    for (let y = 25; y <= 35; y++) {
        if (y < 28 || y > 32) {
            gridWallsData.push([10, y]);
            gridWallsData.push([90, y]);
        }
    }
    
    // Both ends are exits
    const gridExitsData = [];
    for (let y = 28; y <= 32; y++) { 
        gridExitsData.push([10, y]); 
        gridExitsData.push([90, y]); 
    }
    
    gridWallsData.forEach(([gx, gy]) => {
        if (gridManager) gridManager.setGridCellWall(gx, gy, true);
    });
    
    gridExitsData.forEach(([gx, gy]) => {
        if (gridManager) {
            gridManager.setGridCellExit(gx, gy, true);
            const wp = gridManager.gridToWorld(gx, gy);
            const d = new Destination(wp.x, wp.y);
            d.radius = gridManager.cellSize * 0.5;
            d.gridKey = `${gx},${gy}`;
            d.isGridExit = true;
            destinations.push(d);
            if (!window.gridExitDestMap) window.gridExitDestMap = new Map();
            window.gridExitDestMap.set(`${gx},${gy}`, d);
        }
    });
    
    // Group A: Left side, moving RIGHT (25 agents)
    for (let i = 0; i < 25; i++) {
        const x = 15 + (i % 8) * 2;
        const y = 27 + Math.floor(i / 8) * 2;
        if (gridManager) {
            const wp = gridManager.gridToWorld(x, y);
            const agent = new Agent(wp.x, wp.y, 2);
            agent.tempDestination = gridManager.gridToWorld(90, 30);
            agents.push(agent);
        }
    }
    
    // Group B: Right side, moving LEFT (25 agents)
    for (let i = 0; i < 25; i++) {
        const x = 70 + (i % 8) * 2;
        const y = 27 + Math.floor(i / 8) * 2;
        if (gridManager) {
            const wp = gridManager.gridToWorld(x, y);
            const agent = new Agent(wp.x, wp.y, 2);
            agent.tempDestination = gridManager.gridToWorld(10, 30);
            agents.push(agent);
        }
    }
    
    updatePathfinding();
    render();
    updateUI();
    
    console.log("Bidirectional Corridor loaded:");
    console.log("- " + agents.length + " agents (25 each direction)");
    console.log("- Watch for: lane formation, throughput");
}

loadCustomScenario();
