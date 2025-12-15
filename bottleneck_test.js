// Custom Scenario: Bottleneck Flow Test
// Dense room with narrow exit - Type 9 agents (no gates)

function loadCustomScenario() {
    agents = [];
    walls = [];
    doors = [];
    for (const fire of fires) { fire.removeInvisibleWalls(); }
    fires = [];
    destinations = [];
    window.gates = [];
    
    if (gridManager) {
        if (gridManager.clearGridCellWalls) gridManager.clearGridCellWalls();
        if (gridManager.clearGridCellExits) gridManager.clearGridCellExits();
    }
    if (window.gridExitDestMap) window.gridExitDestMap.clear();
    
    const gridWallsData = [];
    
    // Room boundary
    for (let x = 10; x <= 60; x++) { 
        gridWallsData.push([x, 10]); 
        gridWallsData.push([x, 50]); 
    }
    for (let y = 10; y <= 50; y++) { 
        gridWallsData.push([10, y]);
        if (y < 28 || y > 32) gridWallsData.push([60, y]); 
    }
    
    gridWallsData.forEach(([gx, gy]) => {
        if (gridManager) gridManager.setGridCellWall(gx, gy, true);
    });
    
    // Exit
    for (let x = 61; x <= 70; x++) {
        for (let y = 27; y <= 33; y++) {
            if (gridManager) {
                gridManager.setGridCellExit(x, y, true);
                const wp = gridManager.gridToWorld(x, y);
                const d = new Destination(wp.x, wp.y);
                d.radius = gridManager.cellSize * 0.5;
                d.gridKey = `${x},${y}`;
                d.isGridExit = true;
                destinations.push(d);
                if (!window.gridExitDestMap) window.gridExitDestMap = new Map();
                window.gridExitDestMap.set(`${x},${y}`, d);
            }
        }
    }
    
    // Dense Type 9 agents
    for (let x = 15; x <= 55; x += 3) {
        for (let y = 15; y <= 45; y += 3) {
            if (gridManager) {
                const wp = gridManager.gridToWorld(x, y);
                agents.push(new Agent(wp.x, wp.y, 9));
            }
        }
    }
    
    updatePathfinding();
    render();
    updateUI();
    
    console.log("Bottleneck Test: " + agents.length + " Type 9 agents");
}

loadCustomScenario();
