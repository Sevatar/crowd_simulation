// GridManager.js - Grid manager for pathfinding
class GridManager {
    constructor(width, height, cellSize) {
        this.width = width;
        this.height = height;
        this.cellSize = cellSize;
        this.cols = Math.ceil(width / cellSize);
        this.rows = Math.ceil(height / cellSize);
        this.grid = [];
        this.gridCellWalls = new Set(); // Track manually placed grid cell walls
        // When map mode is active, associate each grid cell wall with the
        // minimap index it belongs to.  This Map stores the map index
        // for each grid cell key ("x,y").  See setGridCellWall() and
        // drawGridCellWalls() for usage.
        this.gridCellWallIndices = new Map();
        // Track manually placed grid cell exits.  These cells mark destination
        // points on the grid and are drawn in green.  They do not block
        // movement but agents will treat them as exit destinations.
        this.gridCellExits = new Set();
        // Parallel map storing the minimap index for each exit cell.  This
        // allows us to render only exits belonging to the currently active
        // minimap.  Keys are of the form "x,y".
        this.gridCellExitIndices = new Map();
        // Flowfield data will be stored here when computed.  It maps each
        // grid cell to a direction vector {dx, dy} in world coordinates.
        // A value of null indicates no direction (blocked or unreachable).
        this.flowField = null;

        // -------------------------------------------------------------------
        // Obstacle recording state.  When a grid cell wall is created, we
        // assign it a unique ID and record the time it was added.  These
        // maps store the ID and time for each grid wall keyed by "x,y".
        // nextGridWallId is a counter used to generate unique IDs.  These
        // values are reset on simulation reset (see ui.js) so that IDs
        // restart from 1 for each run.
        this.nextGridWallId = 1;
        this.gridWallIds = new Map();
        this.gridWallAddedTimes = new Map();
        this.initializeGrid();
    }
    
    initializeGrid() {
        this.grid = [];
        for (let y = 0; y < this.rows; y++) {
            this.grid[y] = [];
            for (let x = 0; x < this.cols; x++) {
                this.grid[y][x] = { blocked: false, cost: 1, congestion: 0 };
            }
        }
    }
    
    // NEW: Set a grid cell as a wall
    setGridCellWall(gridX, gridY, isWall, skipRecord = false) {
        // Toggle a manually placed wall at the given grid coordinates.  In
        // addition to marking the cell as blocked, we record the
        // minimap index on which this wall was created.  This allows
        // the renderer to draw only walls belonging to the currently
        // selected minimap.  When clearing a wall, remove its index
        // tracking as well.
        // skipRecord: if true, do not add to obstacleRecords (used for buildings/decor)
        if (gridX >= 0 && gridX < this.cols && gridY >= 0 && gridY < this.rows) {
            const key = `${gridX},${gridY}`;
            if (isWall) {
                // Only record and assign an ID if this wall is newly created
                const alreadyExists = this.gridCellWalls.has(key);
                this.gridCellWalls.add(key);
                this.grid[gridY][gridX].blocked = true;
                // Record the map index for this wall.  If activeMiniMapIndex is
                // undefined, default to 0.  We rely on the global
                // window.activeMiniMapIndex which is set when selecting a
                // minimap.  Without map mode, this value is 0.
                const idx = (typeof window !== 'undefined' && typeof window.activeMiniMapIndex === 'number') ? window.activeMiniMapIndex : 0;
                this.gridCellWallIndices.set(key, idx);

                // Assign a unique ID and record the time added if this is a new wall
                if (!alreadyExists) {
                    const id = this.nextGridWallId++;
                    this.gridWallIds.set(key, id);
                    const addedTime = (typeof window !== 'undefined' && typeof window.simulationTime === 'number') ? window.simulationTime : 0;
                    this.gridWallAddedTimes.set(key, addedTime);
                    // If a recording session is active and skipRecord is false,
                    // record this new wall in the global obstacleRecords array.
                    // Compute world coordinates from the grid cell for x,y.  Use z=0.
                    if (!skipRecord && typeof window !== 'undefined' && window.recordActive && Array.isArray(window.obstacleRecords)) {
                        const worldPos = this.gridToWorld(gridX, gridY);
                        window.obstacleRecords.push({
                            time_added: addedTime,
                            type: 'GridWall',
                            id: id,
                            x: worldPos.x,
                            y: worldPos.y,
                            z: 0
                        });
                    }
                    // If real‑time streaming is active, notify Blender
                    // immediately about the new grid wall.  Send its
                    // coordinates and size.  The realtime module will
                    // convert coordinates to the bottom‑left origin.
                    if (typeof window !== 'undefined' && window.realtimeActive && typeof window.notifyNewObstacle === 'function') {
                        try {
                            const worldPos = this.gridToWorld(gridX, gridY);
                            window.notifyNewObstacle({
                                type: 'GridWall',
                                id: id,
                                x: worldPos.x,
                                y: worldPos.y,
                                z: 0,
                                size: this.cellSize
                            });
                        } catch (e) {
                            console.error('Failed to notify realtime grid wall:', e);
                        }
                    }
                }
            } else {
                // If a wall is being removed, clear its ID and time records
                if (this.gridCellWalls.has(key)) {
                    // Retrieve the wall's ID before deleting it
                    const rmId = this.gridWallIds.get(key);
                    this.gridCellWalls.delete(key);
                    this.grid[gridY][gridX].blocked = false;
                    this.gridCellWallIndices.delete(key);
                    this.gridWallIds.delete(key);
                    this.gridWallAddedTimes.delete(key);
                    // If real‑time streaming is active, notify Blender
                    // about the removed wall.  The realtime module
                    // converts coordinates to bottom‑left origin, but
                    // removal needs only the ID and type.
                    if (typeof window !== 'undefined' && window.realtimeActive && typeof window.notifyRemoveObstacle === 'function' && rmId != null) {
                        try {
                            // Send lowercase type so that Blender recognises 'gridwall'
                            window.notifyRemoveObstacle({
                                type: 'gridwall',
                                id: rmId
                            });
                        } catch (e) {
                            console.error('Failed to notify realtime grid wall removal:', e);
                        }
                    }
                }
            }
        }
    }
    
    // NEW: Check if a grid cell is a manually placed wall
    isGridCellWall(gridX, gridY) {
        return this.gridCellWalls.has(`${gridX},${gridY}`);
    }
    
    // NEW: Clear all grid cell walls
    clearGridCellWalls() {
        this.gridCellWalls.clear();
        // Reset blocked status for all cells (will be reapplied by updatePathfinding)
        for (let y = 0; y < this.rows; y++) {
            for (let x = 0; x < this.cols; x++) {
                this.grid[y][x].blocked = false;
            }
        }
    }
    
    // NEW: Apply all grid cell walls to the grid
    applyGridCellWalls() {
        for (const key of this.gridCellWalls) {
            const [x, y] = key.split(',').map(Number);
            if (x >= 0 && x < this.cols && y >= 0 && y < this.rows) {
                this.grid[y][x].blocked = true;
            }
        }
    }
    
    // MODIFIED: Get repulsion force from grid cell walls for an agent - now includes 8 surrounding cells
    getGridCellWallRepulsion(agentX, agentY, repulsionRange) {
        let totalForceX = 0;
        let totalForceY = 0;
        
        // Define the 8 surrounding cell offsets plus the center cell
        const cellOffsets = [
            [0, 0],   // Center cell (the actual wall)
            [-1, -1], [0, -1], [1, -1],  // Top row
            [-1, 0],           [1, 0],   // Middle row (left and right)
            [-1, 1],  [0, 1],  [1, 1]    // Bottom row
        ];
        
        // Collect all blocked cell keys: grid walls + vehicle path blocked cells
        const allBlockedCells = new Set(this.gridCellWalls);
        if (typeof window !== 'undefined' && window.vehiclePathBlockedCells) {
            for (const key of window.vehiclePathBlockedCells) {
                allBlockedCells.add(key);
            }
        }
        
        for (const key of allBlockedCells) {
            const [gridX, gridY] = key.split(',').map(Number);
            
            // Apply repulsion from the wall cell and all 8 surrounding cells
            for (const [offsetX, offsetY] of cellOffsets) {
                const repulsionGridX = gridX + offsetX;
                const repulsionGridY = gridY + offsetY;
                
                // Check bounds
                if (repulsionGridX >= 0 && repulsionGridX < this.cols && 
                    repulsionGridY >= 0 && repulsionGridY < this.rows) {
                    
                    const worldPos = this.gridToWorld(repulsionGridX, repulsionGridY);
                    
                    // Calculate distance from agent to this repulsion cell center
                    const dx = agentX - worldPos.x;
                    const dy = agentY - worldPos.y;
                    const distance = Math.sqrt(dx * dx + dy * dy);
                    
                    // Apply repulsion if within range
                    if (distance < repulsionRange && distance > 0) {
                        // Reduce strength for surrounding cells (not the center wall cell)
                        const isCenter = (offsetX === 0 && offsetY === 0);
                        const strengthMultiplier = isCenter ? 1.0 : 0.6; // Surrounding cells have 60% strength
                        
                        const strength = ((repulsionRange - distance) / repulsionRange) * strengthMultiplier;
                        const forceX = (dx / distance) * strength;
                        const forceY = (dy / distance) * strength;
                        
                        totalForceX += forceX;
                        totalForceY += forceY;
                    }
                }
            }
        }
        
        return { x: totalForceX, y: totalForceY };
    }
    
    // NEW: Draw grid overlay for visualization
    drawGrid(ctx) {
        ctx.save();
        ctx.strokeStyle = 'rgba(100, 100, 100, 0.3)';
        ctx.lineWidth = 1;
        
        // Draw vertical lines
        for (let x = 0; x <= this.width; x += this.cellSize) {
            ctx.beginPath();
            ctx.moveTo(x, 0);
            ctx.lineTo(x, this.height);
            ctx.stroke();
        }
        
        // Draw horizontal lines
        for (let y = 0; y <= this.height; y += this.cellSize) {
            ctx.beginPath();
            ctx.moveTo(0, y);
            ctx.lineTo(this.width, y);
            ctx.stroke();
        }
        
        ctx.restore();
    }
    
    // NEW: Draw grid cell walls with same color as regular walls
    drawGridCellWalls(ctx) {
        // Render all grid cell walls.  No filtering by minimap index is
        // applied here; walls outside the current viewport will be
        // clipped by the translation applied in the renderer.
        if (!this.gridCellWalls || this.gridCellWalls.size === 0) return;
        ctx.save();
        ctx.fillStyle = '#ffffff';
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2;
        for (const key of this.gridCellWalls) {
            const [x, y] = key.split(',').map(Number);
            const worldPos = this.gridToWorld(x, y);
            const halfCell = this.cellSize / 2;
            ctx.fillRect(
                worldPos.x - halfCell,
                worldPos.y - halfCell,
                this.cellSize,
                this.cellSize
            );
            ctx.strokeRect(
                worldPos.x - halfCell,
                worldPos.y - halfCell,
                this.cellSize,
                this.cellSize
            );
        }
        ctx.restore();
    }

    // === Grid Cell Exits ===
    // Set or clear a grid cell as an exit.  Exits are stored in
    // gridCellExits and are not considered blocked.  Pathfinding
    // logic will treat these cells as exit destinations via
    // additional logic in canvas.js which maintains the destinations array.
    setGridCellExit(gridX, gridY, isExit) {
        // Mark or unmark a grid cell as an exit.  Similar to grid cell walls,
        // we track which minimap this exit belongs to via gridCellExitIndices.
        if (gridX >= 0 && gridX < this.cols && gridY >= 0 && gridY < this.rows) {
            const key = `${gridX},${gridY}`;
            if (isExit) {
                this.gridCellExits.add(key);
                const idx = (typeof window !== 'undefined' && typeof window.activeMiniMapIndex === 'number') ? window.activeMiniMapIndex : 0;
                this.gridCellExitIndices.set(key, idx);
            } else {
                this.gridCellExits.delete(key);
                this.gridCellExitIndices.delete(key);
            }
        }
    }

    // Check if a grid cell has been marked as an exit
    isGridCellExit(gridX, gridY) {
        return this.gridCellExits.has(`${gridX},${gridY}`);
    }

    // Remove all grid cell exits
    clearGridCellExits() {
        this.gridCellExits.clear();
    }

    /**
     * Get the flowfield vector for a given grid coordinate.  If the
     * flowfield has been computed and this cell has a direction,
     * return a vector scaled to the cell size.  Otherwise return null.
     * @param {number} gridX Grid column index
     * @param {number} gridY Grid row index
     * @returns {{dx:number, dy:number}|null}
     */
    getFlowVector(gridX, gridY) {
        // Return the precomputed flow vector for the given grid cell.  Flow vectors
        // are stored in world units (already scaled by cellSize) so they can be
        // used directly by agents.  If no flow field or no vector exists for
        // this cell, return null.
        if (!this.flowField || !this.flowField[gridY] || !this.flowField[gridY][gridX]) {
            return null;
        }
        const vec = this.flowField[gridY][gridX];
        return vec ? { dx: vec.dx, dy: vec.dy } : null;
    }

    // Draw grid cell exits in green.  Exits use the same colour as the
    // edge of the normal exit (Destination) objects.  They are drawn
    // underneath agents and walls for visual clarity.
    drawGridCellExits(ctx) {
        // Render all grid cell exits.  No filtering by minimap index is
        // applied here; exits outside the current viewport will be
        // clipped by the translation applied in the renderer.
        if (!this.gridCellExits || this.gridCellExits.size === 0) return;
        ctx.save();
        ctx.fillStyle = '#00ff66';
        ctx.strokeStyle = '#00ff66';
        ctx.lineWidth = 2;
        for (const key of this.gridCellExits) {
            const [x, y] = key.split(',').map(Number);
            const worldPos = this.gridToWorld(x, y);
            const halfCell = this.cellSize / 2;
            ctx.fillRect(
                worldPos.x - halfCell,
                worldPos.y - halfCell,
                this.cellSize,
                this.cellSize
            );
            ctx.strokeRect(
                worldPos.x - halfCell,
                worldPos.y - halfCell,
                this.cellSize,
                this.cellSize
            );
        }
        ctx.restore();
    }
    
    markLineBlocked(x1, y1, x2, y2) {
        // Convert to grid coordinates
        const gx1 = Math.floor(x1 / this.cellSize);
        const gy1 = Math.floor(y1 / this.cellSize);
        const gx2 = Math.floor(x2 / this.cellSize);
        const gy2 = Math.floor(y2 / this.cellSize);
        
        // Use Bresenham's line algorithm to mark cells
        const dx = Math.abs(gx2 - gx1);
        const dy = Math.abs(gy2 - gy1);
        const sx = gx1 < gx2 ? 1 : -1;
        const sy = gy1 < gy2 ? 1 : -1;
        let err = dx - dy;
        
        let x = gx1;
        let y = gy1;
        
        while (true) {
            // Mark the current cell and add thickness
            this.markCellWithDirectionalThickness(x, y, x1, y1, x2, y2);
            
            if (x === gx2 && y === gy2) break;
            
            const e2 = 2 * err;
            if (e2 > -dy) {
                err -= dy;
                x += sx;
            }
            if (e2 < dx) {
                err += dx;
                y += sy;
            }
        }
    }
    
    markCellWithDirectionalThickness(gx, gy, x1, y1, x2, y2) {
        // Calculate wall direction
        const wallDx = x2 - x1;
        const wallDy = y2 - y1;
        const wallLength = Math.sqrt(wallDx * wallDx + wallDy * wallDy);
        
        if (wallLength === 0) {
            this.markCellBlocked(gx, gy);
            return;
        }
        
        // Normalize wall direction
        const wallUnitX = wallDx / wallLength;
        const wallUnitY = wallDy / wallLength;
        
        // Determine if wall is more horizontal or vertical
        const isMoreHorizontal = Math.abs(wallUnitX) > Math.abs(wallUnitY);
        
        // Mark the center cell
        this.markCellBlocked(gx, gy);
        
        if (isMoreHorizontal) {
            // For horizontal walls, add thickness vertically
            this.markCellBlocked(gx, gy - 1); // Above
            this.markCellBlocked(gx, gy + 1); // Below
        } else {
            // For vertical walls, add thickness horizontally
            this.markCellBlocked(gx - 1, gy); // Left
            this.markCellBlocked(gx + 1, gy); // Right
        }
    }
    
    markCellBlocked(x, y) {
        if (x >= 0 && x < this.cols && y >= 0 && y < this.rows) {
            this.grid[y][x].blocked = true;
        }
    }
    
    isBlocked(x, y) {
        if (x < 0 || x >= this.cols || y < 0 || y >= this.rows) {
            return true;
        }
        return this.grid[y][x].blocked;
    }
    
    worldToGrid(worldX, worldY) {
        return {
            x: Math.floor(worldX / this.cellSize),
            y: Math.floor(worldY / this.cellSize)
        };
    }
    
    gridToWorld(gridX, gridY) {
        return {
            x: (gridX + 0.5) * this.cellSize,
            y: (gridY + 0.5) * this.cellSize
        };
    }
    
    getNeighbors(x, y) {
        const neighbors = [];
        const directions = [
            [-1, -1], [0, -1], [1, -1],
            [-1,  0],          [1,  0],
            [-1,  1], [0,  1], [1,  1]
        ];
        
        for (const [dx, dy] of directions) {
            const nx = x + dx;
            const ny = y + dy;
            
            if (!this.isBlocked(nx, ny)) {
                // For diagonal moves, check if the path is blocked by adjacent walls
                const isDiagonal = (dx !== 0 && dy !== 0);
                
                if (isDiagonal) {
                    // Check the two adjacent cells that form the "corner"
                    const adjacentX = x + dx;
                    const adjacentY = y;
                    const adjacentX2 = x;
                    const adjacentY2 = y + dy;
                    
                    // If either adjacent cell is blocked, don't allow diagonal movement
                    if (!this.isBlocked(adjacentX, adjacentY) && !this.isBlocked(adjacentX2, adjacentY2)) {
                        const cost = Math.sqrt(2); // Diagonal cost
                        neighbors.push({ x: nx, y: ny, cost });
                    }
                } else {
                    // Straight movement
                    const cost = 1;
                    neighbors.push({ x: nx, y: ny, cost });
                }
            }
        }
        
        return neighbors;
    }
    
    markCircleBlocked(centerX, centerY, radius) {
        // Convert center to grid coordinates
        const gridCenter = this.worldToGrid(centerX, centerY);
        const gridRadius = Math.ceil(radius / this.cellSize);
        
        // Mark all cells within the circle as blocked
        for (let y = gridCenter.y - gridRadius; y <= gridCenter.y + gridRadius; y++) {
            for (let x = gridCenter.x - gridRadius; x <= gridCenter.x + gridRadius; x++) {
                // Calculate distance from center
                const dx = x - gridCenter.x;
                const dy = y - gridCenter.y;
                const distance = Math.sqrt(dx * dx + dy * dy) * this.cellSize;
                
                // If within radius, mark as blocked
                if (distance <= radius) {
                    this.markCellBlocked(x, y);
                }
            }
        }
    }
}

