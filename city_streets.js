// City Streets Scenario - 3x3 Minimap with Buildings, Decor, and Streetlights
// A realistic city layout with streets, sidewalks, and urban elements

function loadCityScenario() {
    // Enable 3x3 minimap mode
    if (typeof window.mapModeEnabled !== 'undefined') {
        window.mapModeEnabled = true;
    }
    if (typeof window.miniMaps === 'undefined') {
        window.miniMaps = [];
    }
    if (typeof window.activeMiniMapIndex === 'undefined') {
        window.activeMiniMapIndex = 0;
    }
    
    // Grid settings
    const cellSize = 40;
    const mapWidth = 3000;  // Each minimap region
    const mapHeight = 2000;
    
    // Setup 3x3 minimap grid (9 regions total)
    window.miniMaps = [];
    for (let row = 0; row < 3; row++) {
        for (let col = 0; col < 3; col++) {
            window.miniMaps.push({
                x: col * mapWidth,
                y: row * mapHeight,
                width: mapWidth,
                height: mapHeight,
                index: row * 3 + col
            });
        }
    }
    
    // Clear existing elements
    if (typeof walls !== 'undefined') walls.length = 0;
    if (typeof fires !== 'undefined') fires.length = 0;
    if (typeof agents !== 'undefined') agents.length = 0;
    if (typeof destinations !== 'undefined') destinations.length = 0;
    if (typeof roads !== 'undefined') roads.length = 0;
    if (typeof window.buildings !== 'undefined') window.buildings = [];
    if (typeof window.decor !== 'undefined') window.decor = [];
    if (typeof window.streetlights !== 'undefined') window.streetlights = [];
    if (typeof window.nextBuildingId !== 'undefined') window.nextBuildingId = 1;
    if (typeof window.nextDecorId !== 'undefined') window.nextDecorId = 1;
    if (typeof window.nextStreetlightId !== 'undefined') window.nextStreetlightId = 1;
    if (typeof gridManager !== 'undefined' && gridManager) {
        gridManager.clearGridCellWalls();
        gridManager.clearGridCellExits();
    }
    
    // Helper function to add a building
    function addBuilding(gridX, gridY, cellsX, cellsY, orientation, mapIndex) {
        const id = window.nextBuildingId++;
        const startGridX = gridX;
        const startGridY = gridY;
        const centerX = (startGridX + cellsX / 2) * cellSize;
        const centerY = (startGridY + cellsY / 2) * cellSize;
        
        window.buildings.push({
            id: id,
            x: centerX,
            y: centerY,
            cellsX: cellsX,
            cellsY: cellsY,
            orientation: orientation,
            startGridX: startGridX,
            startGridY: startGridY,
            addedTime: 0,
            mapIndex: mapIndex
        });
        
        // Set grid cells as walls
        if (gridManager) {
            for (let dy = 0; dy < cellsY; dy++) {
                for (let dx = 0; dx < cellsX; dx++) {
                    gridManager.setGridCellWall(startGridX + dx, startGridY + dy, true, true);
                }
            }
        }
    }
    
    // Helper function to add a decor (3x3)
    function addDecor(gridX, gridY, orientation, mapIndex) {
        const id = window.nextDecorId++;
        const cellsX = 3;
        const cellsY = 3;
        const startGridX = gridX;
        const startGridY = gridY;
        const centerX = (startGridX + cellsX / 2) * cellSize;
        const centerY = (startGridY + cellsY / 2) * cellSize;
        
        window.decor.push({
            id: id,
            x: centerX,
            y: centerY,
            cellsX: cellsX,
            cellsY: cellsY,
            orientation: orientation,
            startGridX: startGridX,
            startGridY: startGridY,
            addedTime: 0,
            mapIndex: mapIndex
        });
        
        // Set grid cells as walls
        if (gridManager) {
            for (let dy = 0; dy < cellsY; dy++) {
                for (let dx = 0; dx < cellsX; dx++) {
                    gridManager.setGridCellWall(startGridX + dx, startGridY + dy, true, true);
                }
            }
        }
    }
    
    // Helper function to add a streetlight (1x1)
    function addStreetlight(gridX, gridY, orientation, mapIndex) {
        const id = window.nextStreetlightId++;
        const centerX = (gridX + 0.5) * cellSize;
        const centerY = (gridY + 0.5) * cellSize;
        
        window.streetlights.push({
            id: id,
            x: centerX,
            y: centerY,
            gridX: gridX,
            gridY: gridY,
            orientation: orientation,
            addedTime: 0,
            mapIndex: mapIndex
        });
        
        // Set grid cell as wall
        if (gridManager) {
            gridManager.setGridCellWall(gridX, gridY, true, true);
        }
    }
    
    // Helper to add a road
    function addRoad(x1, y1, x2, y2, width) {
        if (typeof roads !== 'undefined') {
            roads.push({
                x1: x1,
                y1: y1,
                x2: x2,
                y2: y2,
                width: width || 120
            });
        }
    }
    
    // =========================================================================
    // REGION 0 (Top-Left): Downtown District
    // =========================================================================
    const r0_offsetX = 0;
    const r0_offsetY = 0;
    
    // Main horizontal road
    addRoad(r0_offsetX, r0_offsetY + 500, r0_offsetX + 3000, r0_offsetY + 500, 160);
    // Main vertical road
    addRoad(r0_offsetX + 1500, r0_offsetY, r0_offsetX + 1500, r0_offsetY + 2000, 160);
    
    // Large office buildings (5x7)
    addBuilding(5, 3, 5, 7, 0, 0);
    addBuilding(12, 3, 5, 7, 90, 0);
    addBuilding(20, 3, 5, 7, 180, 0);
    addBuilding(5, 18, 5, 7, 270, 0);
    addBuilding(12, 18, 5, 7, 0, 0);
    addBuilding(20, 18, 5, 7, 90, 0);
    
    // Buildings on right side
    addBuilding(45, 3, 5, 7, 0, 0);
    addBuilding(52, 3, 5, 7, 90, 0);
    addBuilding(60, 3, 5, 7, 180, 0);
    addBuilding(45, 18, 5, 7, 270, 0);
    addBuilding(52, 18, 5, 7, 0, 0);
    addBuilding(60, 18, 5, 7, 90, 0);
    
    // Decor items (benches, kiosks, etc.)
    addDecor(28, 5, 0, 0);
    addDecor(28, 20, 90, 0);
    addDecor(35, 5, 180, 0);
    addDecor(35, 20, 270, 0);
    
    // Streetlights along the roads
    for (let i = 0; i < 70; i += 8) {
        addStreetlight(i + 3, 10, 0, 0);   // Top of horizontal road
        addStreetlight(i + 3, 15, 180, 0); // Bottom of horizontal road
    }
    for (let j = 0; j < 45; j += 8) {
        addStreetlight(35, j + 3, 90, 0);  // Left of vertical road
        addStreetlight(40, j + 3, 270, 0); // Right of vertical road
    }
    
    // =========================================================================
    // REGION 1 (Top-Center): Commercial District
    // =========================================================================
    const r1_offsetX = 3000;
    const r1_offsetY = 0;
    const r1_gridOffsetX = 75; // 3000 / 40
    
    // Horizontal road continuing from region 0
    addRoad(r1_offsetX, r1_offsetY + 500, r1_offsetX + 3000, r1_offsetY + 500, 160);
    // Vertical road
    addRoad(r1_offsetX + 1500, r1_offsetY, r1_offsetX + 1500, r1_offsetY + 2000, 160);
    
    // Shopping mall buildings
    addBuilding(r1_gridOffsetX + 5, 3, 5, 7, 0, 1);
    addBuilding(r1_gridOffsetX + 12, 3, 5, 7, 90, 1);
    addBuilding(r1_gridOffsetX + 5, 18, 5, 7, 180, 1);
    addBuilding(r1_gridOffsetX + 12, 18, 5, 7, 270, 1);
    
    // Right side buildings
    addBuilding(r1_gridOffsetX + 45, 3, 5, 7, 0, 1);
    addBuilding(r1_gridOffsetX + 52, 3, 5, 7, 90, 1);
    addBuilding(r1_gridOffsetX + 45, 18, 5, 7, 180, 1);
    addBuilding(r1_gridOffsetX + 52, 18, 5, 7, 270, 1);
    
    // Decor (shop displays, planters)
    addDecor(r1_gridOffsetX + 20, 5, 0, 1);
    addDecor(r1_gridOffsetX + 25, 5, 90, 1);
    addDecor(r1_gridOffsetX + 20, 20, 180, 1);
    addDecor(r1_gridOffsetX + 25, 20, 270, 1);
    
    // Streetlights
    for (let i = 0; i < 70; i += 8) {
        addStreetlight(r1_gridOffsetX + i + 3, 10, 0, 1);
        addStreetlight(r1_gridOffsetX + i + 3, 15, 180, 1);
    }
    for (let j = 0; j < 45; j += 8) {
        addStreetlight(r1_gridOffsetX + 35, j + 3, 90, 1);
        addStreetlight(r1_gridOffsetX + 40, j + 3, 270, 1);
    }
    
    // =========================================================================
    // REGION 2 (Top-Right): Residential Area
    // =========================================================================
    const r2_offsetX = 6000;
    const r2_offsetY = 0;
    const r2_gridOffsetX = 150; // 6000 / 40
    
    // Roads
    addRoad(r2_offsetX, r2_offsetY + 500, r2_offsetX + 3000, r2_offsetY + 500, 160);
    addRoad(r2_offsetX + 1500, r2_offsetY, r2_offsetX + 1500, r2_offsetY + 2000, 160);
    
    // Residential buildings (smaller, more spread out)
    addBuilding(r2_gridOffsetX + 5, 3, 5, 7, 0, 2);
    addBuilding(r2_gridOffsetX + 15, 3, 5, 7, 90, 2);
    addBuilding(r2_gridOffsetX + 25, 3, 5, 7, 180, 2);
    addBuilding(r2_gridOffsetX + 5, 20, 5, 7, 270, 2);
    addBuilding(r2_gridOffsetX + 15, 20, 5, 7, 0, 2);
    addBuilding(r2_gridOffsetX + 25, 20, 5, 7, 90, 2);
    
    // More buildings on right
    addBuilding(r2_gridOffsetX + 45, 3, 5, 7, 180, 2);
    addBuilding(r2_gridOffsetX + 55, 3, 5, 7, 270, 2);
    addBuilding(r2_gridOffsetX + 45, 20, 5, 7, 0, 2);
    addBuilding(r2_gridOffsetX + 55, 20, 5, 7, 90, 2);
    
    // Decor (garden elements)
    addDecor(r2_gridOffsetX + 35, 8, 0, 2);
    addDecor(r2_gridOffsetX + 35, 25, 180, 2);
    
    // Streetlights
    for (let i = 0; i < 70; i += 10) {
        addStreetlight(r2_gridOffsetX + i + 3, 10, 0, 2);
        addStreetlight(r2_gridOffsetX + i + 3, 15, 180, 2);
    }
    
    // =========================================================================
    // REGION 3 (Middle-Left): Industrial Zone
    // =========================================================================
    const r3_offsetX = 0;
    const r3_offsetY = 2000;
    const r3_gridOffsetY = 50; // 2000 / 40
    
    // Roads
    addRoad(r3_offsetX, r3_offsetY + 500, r3_offsetX + 3000, r3_offsetY + 500, 160);
    addRoad(r3_offsetX + 1500, r3_offsetY, r3_offsetX + 1500, r3_offsetY + 2000, 160);
    
    // Large industrial buildings
    addBuilding(5, r3_gridOffsetY + 3, 5, 7, 0, 3);
    addBuilding(15, r3_gridOffsetY + 3, 5, 7, 90, 3);
    addBuilding(5, r3_gridOffsetY + 20, 5, 7, 180, 3);
    addBuilding(15, r3_gridOffsetY + 20, 5, 7, 270, 3);
    
    addBuilding(45, r3_gridOffsetY + 3, 5, 7, 0, 3);
    addBuilding(55, r3_gridOffsetY + 3, 5, 7, 90, 3);
    addBuilding(45, r3_gridOffsetY + 20, 5, 7, 180, 3);
    addBuilding(55, r3_gridOffsetY + 20, 5, 7, 270, 3);
    
    // Decor (industrial equipment)
    addDecor(25, r3_gridOffsetY + 5, 0, 3);
    addDecor(30, r3_gridOffsetY + 5, 90, 3);
    addDecor(25, r3_gridOffsetY + 22, 180, 3);
    addDecor(30, r3_gridOffsetY + 22, 270, 3);
    
    // Streetlights
    for (let i = 0; i < 70; i += 8) {
        addStreetlight(i + 3, r3_gridOffsetY + 10, 0, 3);
        addStreetlight(i + 3, r3_gridOffsetY + 15, 180, 3);
    }
    
    // =========================================================================
    // REGION 4 (Middle-Center): City Center / Plaza
    // =========================================================================
    const r4_offsetX = 3000;
    const r4_offsetY = 2000;
    const r4_gridOffsetX = 75;
    const r4_gridOffsetY = 50;
    
    // Main roads (crossroads)
    addRoad(r4_offsetX, r4_offsetY + 500, r4_offsetX + 3000, r4_offsetY + 500, 200);
    addRoad(r4_offsetX + 1500, r4_offsetY, r4_offsetX + 1500, r4_offsetY + 2000, 200);
    
    // Buildings around the plaza
    addBuilding(r4_gridOffsetX + 5, r4_gridOffsetY + 3, 5, 7, 0, 4);
    addBuilding(r4_gridOffsetX + 12, r4_gridOffsetY + 3, 5, 7, 90, 4);
    addBuilding(r4_gridOffsetX + 5, r4_gridOffsetY + 20, 5, 7, 180, 4);
    addBuilding(r4_gridOffsetX + 12, r4_gridOffsetY + 20, 5, 7, 270, 4);
    
    addBuilding(r4_gridOffsetX + 48, r4_gridOffsetY + 3, 5, 7, 0, 4);
    addBuilding(r4_gridOffsetX + 55, r4_gridOffsetY + 3, 5, 7, 90, 4);
    addBuilding(r4_gridOffsetX + 48, r4_gridOffsetY + 20, 5, 7, 180, 4);
    addBuilding(r4_gridOffsetX + 55, r4_gridOffsetY + 20, 5, 7, 270, 4);
    
    // Central plaza decor (fountain, benches)
    addDecor(r4_gridOffsetX + 25, r4_gridOffsetY + 5, 0, 4);
    addDecor(r4_gridOffsetX + 30, r4_gridOffsetY + 5, 90, 4);
    addDecor(r4_gridOffsetX + 35, r4_gridOffsetY + 5, 180, 4);
    addDecor(r4_gridOffsetX + 25, r4_gridOffsetY + 22, 270, 4);
    addDecor(r4_gridOffsetX + 30, r4_gridOffsetY + 22, 0, 4);
    addDecor(r4_gridOffsetX + 35, r4_gridOffsetY + 22, 90, 4);
    
    // Dense streetlights around plaza
    for (let i = 0; i < 70; i += 6) {
        addStreetlight(r4_gridOffsetX + i + 3, r4_gridOffsetY + 10, 0, 4);
        addStreetlight(r4_gridOffsetX + i + 3, r4_gridOffsetY + 15, 180, 4);
    }
    for (let j = 0; j < 45; j += 6) {
        addStreetlight(r4_gridOffsetX + 35, r4_gridOffsetY + j + 3, 90, 4);
        addStreetlight(r4_gridOffsetX + 40, r4_gridOffsetY + j + 3, 270, 4);
    }
    
    // =========================================================================
    // REGION 5 (Middle-Right): Park / Recreation
    // =========================================================================
    const r5_offsetX = 6000;
    const r5_offsetY = 2000;
    const r5_gridOffsetX = 150;
    const r5_gridOffsetY = 50;
    
    // Roads
    addRoad(r5_offsetX, r5_offsetY + 500, r5_offsetX + 3000, r5_offsetY + 500, 160);
    addRoad(r5_offsetX + 1500, r5_offsetY, r5_offsetX + 1500, r5_offsetY + 2000, 160);
    
    // Fewer buildings (park area)
    addBuilding(r5_gridOffsetX + 5, r5_gridOffsetY + 3, 5, 7, 0, 5);
    addBuilding(r5_gridOffsetX + 5, r5_gridOffsetY + 22, 5, 7, 180, 5);
    addBuilding(r5_gridOffsetX + 55, r5_gridOffsetY + 3, 5, 7, 90, 5);
    addBuilding(r5_gridOffsetX + 55, r5_gridOffsetY + 22, 5, 7, 270, 5);
    
    // Park decor (trees, benches scattered)
    addDecor(r5_gridOffsetX + 20, r5_gridOffsetY + 5, 0, 5);
    addDecor(r5_gridOffsetX + 30, r5_gridOffsetY + 8, 90, 5);
    addDecor(r5_gridOffsetX + 25, r5_gridOffsetY + 20, 180, 5);
    addDecor(r5_gridOffsetX + 35, r5_gridOffsetY + 18, 270, 5);
    addDecor(r5_gridOffsetX + 45, r5_gridOffsetY + 10, 0, 5);
    
    // Fewer streetlights in park
    for (let i = 0; i < 70; i += 12) {
        addStreetlight(r5_gridOffsetX + i + 5, r5_gridOffsetY + 10, 0, 5);
        addStreetlight(r5_gridOffsetX + i + 5, r5_gridOffsetY + 15, 180, 5);
    }
    
    // =========================================================================
    // REGION 6 (Bottom-Left): Waterfront
    // =========================================================================
    const r6_offsetX = 0;
    const r6_offsetY = 4000;
    const r6_gridOffsetY = 100;
    
    // Roads
    addRoad(r6_offsetX, r6_offsetY + 500, r6_offsetX + 3000, r6_offsetY + 500, 160);
    addRoad(r6_offsetX + 1500, r6_offsetY, r6_offsetX + 1500, r6_offsetY + 2000, 160);
    
    // Waterfront buildings
    addBuilding(5, r6_gridOffsetY + 3, 5, 7, 0, 6);
    addBuilding(12, r6_gridOffsetY + 3, 5, 7, 90, 6);
    addBuilding(5, r6_gridOffsetY + 20, 5, 7, 180, 6);
    addBuilding(12, r6_gridOffsetY + 20, 5, 7, 270, 6);
    
    addBuilding(50, r6_gridOffsetY + 3, 5, 7, 0, 6);
    addBuilding(57, r6_gridOffsetY + 3, 5, 7, 90, 6);
    addBuilding(50, r6_gridOffsetY + 20, 5, 7, 180, 6);
    addBuilding(57, r6_gridOffsetY + 20, 5, 7, 270, 6);
    
    // Pier decor
    addDecor(25, r6_gridOffsetY + 5, 0, 6);
    addDecor(30, r6_gridOffsetY + 5, 90, 6);
    addDecor(35, r6_gridOffsetY + 5, 180, 6);
    addDecor(40, r6_gridOffsetY + 5, 270, 6);
    
    // Streetlights along waterfront
    for (let i = 0; i < 70; i += 7) {
        addStreetlight(i + 3, r6_gridOffsetY + 10, 0, 6);
        addStreetlight(i + 3, r6_gridOffsetY + 15, 180, 6);
    }
    
    // =========================================================================
    // REGION 7 (Bottom-Center): Entertainment District
    // =========================================================================
    const r7_offsetX = 3000;
    const r7_offsetY = 4000;
    const r7_gridOffsetX = 75;
    const r7_gridOffsetY = 100;
    
    // Roads
    addRoad(r7_offsetX, r7_offsetY + 500, r7_offsetX + 3000, r7_offsetY + 500, 160);
    addRoad(r7_offsetX + 1500, r7_offsetY, r7_offsetX + 1500, r7_offsetY + 2000, 160);
    
    // Entertainment venues
    addBuilding(r7_gridOffsetX + 5, r7_gridOffsetY + 3, 5, 7, 0, 7);
    addBuilding(r7_gridOffsetX + 15, r7_gridOffsetY + 3, 5, 7, 90, 7);
    addBuilding(r7_gridOffsetX + 5, r7_gridOffsetY + 20, 5, 7, 180, 7);
    addBuilding(r7_gridOffsetX + 15, r7_gridOffsetY + 20, 5, 7, 270, 7);
    
    addBuilding(r7_gridOffsetX + 48, r7_gridOffsetY + 3, 5, 7, 0, 7);
    addBuilding(r7_gridOffsetX + 58, r7_gridOffsetY + 3, 5, 7, 90, 7);
    addBuilding(r7_gridOffsetX + 48, r7_gridOffsetY + 20, 5, 7, 180, 7);
    addBuilding(r7_gridOffsetX + 58, r7_gridOffsetY + 20, 5, 7, 270, 7);
    
    // Theater area decor
    addDecor(r7_gridOffsetX + 28, r7_gridOffsetY + 5, 0, 7);
    addDecor(r7_gridOffsetX + 33, r7_gridOffsetY + 5, 90, 7);
    addDecor(r7_gridOffsetX + 28, r7_gridOffsetY + 22, 180, 7);
    addDecor(r7_gridOffsetX + 33, r7_gridOffsetY + 22, 270, 7);
    
    // Bright streetlights for entertainment district
    for (let i = 0; i < 70; i += 5) {
        addStreetlight(r7_gridOffsetX + i + 2, r7_gridOffsetY + 10, 0, 7);
        addStreetlight(r7_gridOffsetX + i + 2, r7_gridOffsetY + 15, 180, 7);
    }
    
    // =========================================================================
    // REGION 8 (Bottom-Right): Suburban Area
    // =========================================================================
    const r8_offsetX = 6000;
    const r8_offsetY = 4000;
    const r8_gridOffsetX = 150;
    const r8_gridOffsetY = 100;
    
    // Roads
    addRoad(r8_offsetX, r8_offsetY + 500, r8_offsetX + 3000, r8_offsetY + 500, 160);
    addRoad(r8_offsetX + 1500, r8_offsetY, r8_offsetX + 1500, r8_offsetY + 2000, 160);
    
    // Suburban houses (spread out)
    addBuilding(r8_gridOffsetX + 5, r8_gridOffsetY + 3, 5, 7, 0, 8);
    addBuilding(r8_gridOffsetX + 18, r8_gridOffsetY + 3, 5, 7, 90, 8);
    addBuilding(r8_gridOffsetX + 5, r8_gridOffsetY + 22, 5, 7, 180, 8);
    addBuilding(r8_gridOffsetX + 18, r8_gridOffsetY + 22, 5, 7, 270, 8);
    
    addBuilding(r8_gridOffsetX + 45, r8_gridOffsetY + 3, 5, 7, 0, 8);
    addBuilding(r8_gridOffsetX + 58, r8_gridOffsetY + 3, 5, 7, 90, 8);
    addBuilding(r8_gridOffsetX + 45, r8_gridOffsetY + 22, 5, 7, 180, 8);
    addBuilding(r8_gridOffsetX + 58, r8_gridOffsetY + 22, 5, 7, 270, 8);
    
    // Garden decor
    addDecor(r8_gridOffsetX + 30, r8_gridOffsetY + 8, 0, 8);
    addDecor(r8_gridOffsetX + 35, r8_gridOffsetY + 8, 90, 8);
    addDecor(r8_gridOffsetX + 30, r8_gridOffsetY + 20, 180, 8);
    addDecor(r8_gridOffsetX + 35, r8_gridOffsetY + 20, 270, 8);
    
    // Streetlights
    for (let i = 0; i < 70; i += 10) {
        addStreetlight(r8_gridOffsetX + i + 5, r8_gridOffsetY + 10, 0, 8);
        addStreetlight(r8_gridOffsetX + i + 5, r8_gridOffsetY + 15, 180, 8);
    }
    
    // =========================================================================
    // Add destinations in each region for agents to navigate to
    // =========================================================================
    if (typeof destinations !== 'undefined') {
        // Region 0 - Downtown
        destinations.push({ x: 1200, y: 800, radius: 50, id: 1, mapIndex: 0 });
        // Region 1 - Commercial
        destinations.push({ x: 4500, y: 800, radius: 50, id: 2, mapIndex: 1 });
        // Region 2 - Residential
        destinations.push({ x: 7500, y: 800, radius: 50, id: 3, mapIndex: 2 });
        // Region 3 - Industrial
        destinations.push({ x: 1200, y: 2800, radius: 50, id: 4, mapIndex: 3 });
        // Region 4 - City Center
        destinations.push({ x: 4500, y: 2800, radius: 50, id: 5, mapIndex: 4 });
        // Region 5 - Park
        destinations.push({ x: 7500, y: 2800, radius: 50, id: 6, mapIndex: 5 });
        // Region 6 - Waterfront
        destinations.push({ x: 1200, y: 4800, radius: 50, id: 7, mapIndex: 6 });
        // Region 7 - Entertainment
        destinations.push({ x: 4500, y: 4800, radius: 50, id: 8, mapIndex: 7 });
        // Region 8 - Suburban
        destinations.push({ x: 7500, y: 4800, radius: 50, id: 9, mapIndex: 8 });
    }
    
    // Update pathfinding
    if (typeof updatePathfinding === 'function') {
        updatePathfinding();
    }
    
    // Render
    if (typeof render === 'function') {
        render();
    }
    
    // Update UI
    if (typeof updateUI === 'function') {
        updateUI();
    }
    
    console.log('City Streets scenario loaded with 3x3 minimap mode');
    console.log(`Buildings: ${window.buildings.length}`);
    console.log(`Decor: ${window.decor.length}`);
    console.log(`Streetlights: ${window.streetlights.length}`);
}

// Auto-load the scenario
loadCityScenario();
