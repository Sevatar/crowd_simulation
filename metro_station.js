// Custom Scenario: Metro Station Platform
// Simulates bidirectional pedestrian flow on a metro platform with stairs/escalators
// Relevant for: Transit hub design, platform capacity analysis, Riyadh Metro applications

function loadCustomScenario() {
    agents = [];
    walls = [];
    doors = [];
    for (const fire of fires) { fire.removeInvisibleWalls(); }
    fires = [];
    destinations = [];
    if (gridManager) {
        if (gridManager.clearGridCellWalls) gridManager.clearGridCellWalls();
        if (gridManager.clearGridCellExits) gridManager.clearGridCellExits();
    }
    if (window.gridExitDestMap) window.gridExitDestMap.clear();
    
    // Metro platform layout:
    // - Long platform (100x20 grid)
    // - 3 stair/escalator access points
    // - Train arrival zones
    // - Bidirectional flow: passengers boarding AND alighting
    
    const gridWallsData = [];
    
    // Platform boundary
    for (let x = 5; x <= 95; x++) { 
        gridWallsData.push([x, 20]); // Top wall (track side - danger zone)
        gridWallsData.push([x, 40]); // Bottom wall
    }
    for (let y = 20; y <= 40; y++) { 
        gridWallsData.push([5, y]); 
        gridWallsData.push([95, y]); 
    }
    
    // Stair/escalator enclosures (3 access points)
    // Access 1: x=15-22
    for (let y = 35; y <= 40; y++) { 
        gridWallsData.push([15, y]); 
        gridWallsData.push([22, y]); 
    }
    
    // Access 2: x=45-52 (center)
    for (let y = 35; y <= 40; y++) { 
        gridWallsData.push([45, y]); 
        gridWallsData.push([52, y]); 
    }
    
    // Access 3: x=75-82
    for (let y = 35; y <= 40; y++) { 
        gridWallsData.push([75, y]); 
        gridWallsData.push([82, y]); 
    }
    
    // Platform columns (obstacles)
    const columns = [[25, 28], [25, 32], [40, 28], [40, 32], [55, 28], [55, 32], [70, 28], [70, 32]];
    columns.forEach(([x, y]) => {
        gridWallsData.push([x, y]);
        gridWallsData.push([x+1, y]);
        gridWallsData.push([x, y+1]);
        gridWallsData.push([x+1, y+1]);
    });
    
    // Exits (stair/escalator tops - people exit UP)
    const gridExitsData = [];
    for (let x = 16; x <= 21; x++) { gridExitsData.push([x, 40]); }
    for (let x = 46; x <= 51; x++) { gridExitsData.push([x, 40]); }
    for (let x = 76; x <= 81; x++) { gridExitsData.push([x, 40]); }
    
    // Agents: Mix of alighting (need to exit) and boarding (coming from exits)
    const agentsData = [];
    
    // Alighting passengers (just got off train) - near track edge, need to reach exits
    // Type 9 = CFSM Realistic Walker
    for (let i = 0; i < 30; i++) {
        const x = 10 + Math.floor(Math.random() * 80);
        const y = 22 + Math.floor(Math.random() * 4); // Near track
        agentsData.push({xGrid: x, yGrid: y, type: 9});
    }
    
    // Waiting passengers (distributed on platform, not moving much yet)
    for (let i = 0; i < 20; i++) {
        const x = 10 + Math.floor(Math.random() * 80);
        const y = 28 + Math.floor(Math.random() * 6); // Mid-platform
        agentsData.push({xGrid: x, yGrid: y, type: 9});
    }
    
    // Remove wall cells where exits are
    const finalWalls = gridWallsData.filter(([x, y]) => {
        if (y === 40 && x >= 16 && x <= 21) return false;
        if (y === 40 && x >= 46 && x <= 51) return false;
        if (y === 40 && x >= 76 && x <= 81) return false;
        return true;
    });
    
    // Apply grid walls
    finalWalls.forEach(([gx, gy]) => {
        if (gridManager) gridManager.setGridCellWall(gx, gy, true);
    });
    
    // Apply grid exits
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
    
    // Create agents
    agentsData.forEach(({xGrid, yGrid, type}) => {
        if (gridManager) {
            const wp = gridManager.gridToWorld(xGrid, yGrid);
            agents.push(new Agent(wp.x, wp.y, type));
        }
    });
    
    updatePathfinding();
    render();
    updateUI();
    
    console.log("Metro Station Platform loaded:");
    console.log("- " + agents.length + " passengers");
    console.log("- 3 stair/escalator access points");
    console.log("- Tests: platform clearance time, exit choice, column navigation");
}

loadCustomScenario();
