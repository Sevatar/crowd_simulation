// Custom Scenario: Airport Terminal Evacuation
// Simulates emergency evacuation from an airport terminal with gates and fire
// Relevant for: Transportation hub design, ASET/RSET analysis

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
    
    // Outer boundary
    for (let x = 5; x <= 85; x++) { gridWallsData.push([x, 5]); gridWallsData.push([x, 50]); }
    for (let y = 5; y <= 50; y++) { 
        if (y < 25 || y > 30) gridWallsData.push([5, y]); 
        if (y < 25 || y > 30) gridWallsData.push([85, y]); 
    }
    
    // Central corridor walls (y=20 and y=35) with gate openings
    for (let x = 10; x <= 80; x++) {
        // Upper corridor wall with gaps at x=20,40,60
        if ((x < 18 || x > 22) && (x < 38 || x > 42) && (x < 58 || x > 62)) {
            gridWallsData.push([x, 18]);
        }
        // Lower corridor wall with gaps
        if ((x < 18 || x > 22) && (x < 38 || x > 42) && (x < 58 || x > 62)) {
            gridWallsData.push([x, 37]);
        }
    }
    
    // Exits on left and right sides
    const gridExitsData = [];
    for (let y = 25; y <= 30; y++) { 
        gridExitsData.push([5, y]); 
        gridExitsData.push([85, y]); 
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
    
    // Agents in gate areas (upper and lower sections)
    // Upper gates
    for (let gate = 0; gate < 3; gate++) {
        const baseX = 15 + gate * 20;
        for (let i = 0; i < 8; i++) {
            const x = baseX + (i % 4) * 2;
            const y = 8 + Math.floor(i / 4) * 3;
            if (gridManager) {
                const wp = gridManager.gridToWorld(x, y);
                agents.push(new Agent(wp.x, wp.y, 2));
            }
        }
    }
    // Lower gates
    for (let gate = 0; gate < 3; gate++) {
        const baseX = 15 + gate * 20;
        for (let i = 0; i < 8; i++) {
            const x = baseX + (i % 4) * 2;
            const y = 40 + Math.floor(i / 4) * 3;
            if (gridManager) {
                const wp = gridManager.gridToWorld(x, y);
                agents.push(new Agent(wp.x, wp.y, 2));
            }
        }
    }
    // Corridor agents
    for (let i = 0; i < 15; i++) {
        const x = 15 + i * 4;
        const y = 27 + (i % 2);
        if (gridManager) {
            const wp = gridManager.gridToWorld(x, y);
            agents.push(new Agent(wp.x, wp.y, 2));
        }
    }
    
    // Add a fire to block middle area
    if (gridManager) {
        const firePos = gridManager.gridToWorld(45, 27);
        fires.push(new Fire(firePos.x, firePos.y));
    }
    
    updatePathfinding();
    render();
    updateUI();
    
    console.log("Airport Terminal Evacuation loaded:");
    console.log("- " + agents.length + " passengers");
    console.log("- Fire blocking central area");
    console.log("- 2 emergency exits (left and right)");
}

loadCustomScenario();
