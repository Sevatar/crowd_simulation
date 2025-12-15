        // Path manager with caching
// A simple binary min‑heap implementation for the open set used by A*.
class MinHeap {
    constructor(compareFn) {
        this.heap = [];
        this.compare = compareFn;
    }

    push(item) {
        this.heap.push(item);
        this._siftUp(this.heap.length - 1);
    }

    pop() {
        if (this.heap.length === 0) return null;
        const root = this.heap[0];
        const last = this.heap.pop();
        if (this.heap.length > 0) {
            this.heap[0] = last;
            this._siftDown(0);
        }
        return root;
    }

    isEmpty() {
        return this.heap.length === 0;
    }

    _siftUp(index) {
        let i = index;
        while (i > 0) {
            const parent = Math.floor((i - 1) / 2);
            if (this.compare(this.heap[i], this.heap[parent]) < 0) {
                [this.heap[i], this.heap[parent]] = [this.heap[parent], this.heap[i]];
                i = parent;
            } else {
                break;
            }
        }
    }

    _siftDown(index) {
        let i = index;
        const length = this.heap.length;
        while (true) {
            const left = i * 2 + 1;
            const right = i * 2 + 2;
            let smallest = i;
            if (left < length && this.compare(this.heap[left], this.heap[smallest]) < 0) {
                smallest = left;
            }
            if (right < length && this.compare(this.heap[right], this.heap[smallest]) < 0) {
                smallest = right;
            }
            if (smallest !== i) {
                [this.heap[i], this.heap[smallest]] = [this.heap[smallest], this.heap[i]];
                i = smallest;
            } else {
                break;
            }
        }
    }
}

class PathManager {
    constructor() {
        this.cache = new Map();
        this.maxCacheSize = 1000;
    }
            
    getCacheKey(startX, startY, endX, endY, agentType = 1) {
        // Include agentType in the cache key for agents that use repulsion costs
        // so that paths computed with repulsion are not mixed with those without.
        return `${agentType}:${startX},${startY}-${endX},${endY}`;
    }
            
            // Calculate wall repulsion cost for a given world position
            calculateWallRepulsionCost(worldX, worldY) {
                let repulsionCost = 0;
                const maxRepulsionDistance = wallRepulsionRange; // Use dynamic slider value
                
                // Check repulsion from regular walls.  Walls may disable
                // repulsion entirely or locally via repulsionBreaks.  Skip
                // contributions when repulsion is disabled.
                for (const wall of walls) {
                    // Skip if this wall has been marked to ignore repulsion
                    if (wall.repulsionEnabled === false) {
                        continue;
                    }
                    // Compute parametric projection for break testing
                    let t = 0;
                    {
                        const dx = wall.x2 - wall.x1;
                        const dy = wall.y2 - wall.y1;
                        const lenSq = dx * dx + dy * dy;
                        if (lenSq > 0) {
                            t = ((worldX - wall.x1) * dx + (worldY - wall.y1) * dy) / lenSq;
                            t = Math.max(0, Math.min(1, t));
                        }
                    }
                    // Skip if this position falls within a repulsion break
                    if (Array.isArray(wall.repulsionBreaks) && wall.repulsionBreaks.length > 0) {
                        let skip = false;
                        for (const br of wall.repulsionBreaks) {
                            if (t >= br.start && t <= br.end) {
                                skip = true;
                                break;
                            }
                        }
                        if (skip) {
                            continue;
                        }
                    }
                    const distance = this.distanceToLineSegment(worldX, worldY, wall.x1, wall.y1, wall.x2, wall.y2);
                    
                    if (distance < maxRepulsionDistance) {
                        // Higher cost for positions closer to walls
                        const normalizedDistance = distance / maxRepulsionDistance;
                        const repulsionStrength = (1 - normalizedDistance) * 10; // Scale factor
                        repulsionCost += repulsionStrength;
                    }
                }
                
                // Check repulsion from grid cell walls
                if (gridManager && gridManager.gridCellWalls) {
                    for (const key of gridManager.gridCellWalls) {
                        const [gridX, gridY] = key.split(',').map(Number);
                        const gridWorldPos = gridManager.gridToWorld(gridX, gridY);
                        const dx = worldX - gridWorldPos.x;
                        const dy = worldY - gridWorldPos.y;
                        const distance = Math.sqrt(dx * dx + dy * dy);
                        
                        if (distance < maxRepulsionDistance) {
                            // Higher cost for positions closer to grid walls
                            const normalizedDistance = distance / maxRepulsionDistance;
                            const repulsionStrength = (1 - normalizedDistance) * 10; // Same scale as regular walls
                            repulsionCost += repulsionStrength;
                        }
                    }
                }
                
                // Check repulsion from fires
                for (const fire of fires) {
                    const dx = worldX - fire.x;
                    const dy = worldY - fire.y;
                    const distance = Math.sqrt(dx * dx + dy * dy);
                    const fireRadius = fire.radius;
                    const maxFireRepulsionDistance = fireRadius + 50;
                    
                    if (distance < maxFireRepulsionDistance) {
                        const distanceFromEdge = distance - fireRadius;
                        if (distanceFromEdge < 50) {
                            const normalizedDistance = Math.max(0, distanceFromEdge) / 50;
                            const repulsionStrength = (1 - normalizedDistance) * 15; // Higher cost for fire
                            repulsionCost += repulsionStrength;
                        }
                    }
                }
                
                return repulsionCost;
            }
            
            // Helper function to calculate distance from point to line segment
            distanceToLineSegment(px, py, x1, y1, x2, y2) {
                const A = px - x1;
                const B = py - y1;
                const C = x2 - x1;
                const D = y2 - y1;
                
                const dot = A * C + B * D;
                const lenSq = C * C + D * D;
                
                if (lenSq === 0) {
                    return Math.sqrt(A * A + B * B);
                }
                
                let param = dot / lenSq;
                
                if (param < 0) {
                    param = 0;
                } else if (param > 1) {
                    param = 1;
                }
                
                const xx = x1 + param * C;
                const yy = y1 + param * D;
                const dx = px - xx;
                const dy = py - yy;
                
                return Math.sqrt(dx * dx + dy * dy);
            }
            
    getPath(startX, startY, endX, endY, agentType = 1) {
        // Include agentType in the cache key so that different types can store distinct paths
        const key = this.getCacheKey(startX, startY, endX, endY, agentType);
        // Return cached result if available
        if (this.cache.has(key)) {
            return this.cache.get(key);
        }
        // Otherwise compute a new path
        const path = this.findPath(startX, startY, endX, endY, agentType);
        // Manage cache size
        if (this.cache.size >= this.maxCacheSize) {
            const firstKey = this.cache.keys().next().value;
            this.cache.delete(firstKey);
        }
        this.cache.set(key, path);
        return path;
    }
            
    findPath(startX, startY, endX, endY, agentType = 1) {
        if (!gridManager) return null;

        const startTime = performance.now();

        const start = gridManager.worldToGrid(startX, startY);
        const end = gridManager.worldToGrid(endX, endY);

        // Select the isBlocked function.  When map mode is enabled,
        // gridManager.isBlocked has been patched to treat hidden minimap cells
        // as blocked.  All agent types, including Type 7, should honour this
        // blocking when computing paths in the spotlight.  Bind to gridManager
        // for proper `this` context.
        const isBlockedFunc = gridManager.isBlocked.bind(gridManager);

        // Check if start or end is blocked
        if (isBlockedFunc(start.x, start.y) || isBlockedFunc(end.x, end.y)) {
            lastPathfindingTime = performance.now() - startTime;
            return null;
        }

        // For spotlighted navigation, respect the patched gridManager.isBlocked.
        let restoreIsBlocked = null;

        // Initialize open set as a min‑heap keyed by f
        const heap = new MinHeap((a, b) => a.f - b.f);
        const startNode = { x: start.x, y: start.y, f: 0, g: 0, h: 0, parent: null };
        heap.push(startNode);
        // openSetMap holds the best-known node for each position
        const openSetMap = new Map();
        openSetMap.set(`${start.x},${start.y}`, startNode);
        const closedSet = new Set();

        while (!heap.isEmpty()) {
            const current = heap.pop();
            const currentKey = `${current.x},${current.y}`;

            // Skip if this node has been processed or superseded
            if (closedSet.has(currentKey)) continue;
            const recorded = openSetMap.get(currentKey);
            if (!recorded || recorded !== current) continue;

            closedSet.add(currentKey);

            // Check if we reached the goal
            if (current.x === end.x && current.y === end.y) {
                const path = [];
                let node = current;
                while (node) {
                    const worldPos = gridManager.gridToWorld(node.x, node.y);
                    path.unshift(worldPos);
                    node = node.parent;
                }
                lastPathfindingTime = performance.now() - startTime;
                // Restore patched isBlocked if it was overridden (not used here)
                if (restoreIsBlocked) {
                    gridManager.isBlocked = restoreIsBlocked;
                }
                return path;
            }

            // Explore neighbours
            const neighbors = gridManager.getNeighbors(current.x, current.y);
            for (const neighbor of neighbors) {
                const neighborKey = `${neighbor.x},${neighbor.y}`;
                if (closedSet.has(neighborKey)) continue;

                let g = current.g + neighbor.cost;
                // Add precomputed repulsion cost for Type 0 and 2 agents
                if (agentType === 0 || agentType === 2) {
                    // Use precomputed repulsion cost on the grid if available
                    if (gridManager.grid[neighbor.y] && gridManager.grid[neighbor.y][neighbor.x] &&
                        typeof gridManager.grid[neighbor.y][neighbor.x].repulsionCost === 'number') {
                        g += gridManager.grid[neighbor.y][neighbor.x].repulsionCost;
                    } else {
                        // Fallback to direct computation if not precomputed
                        const worldPos = gridManager.gridToWorld(neighbor.x, neighbor.y);
                        g += this.calculateWallRepulsionCost(worldPos.x, worldPos.y);
                    }
                }
                // Do not add congestion cost here. Congestion is used only for visualization,
                // and adding it here would alter the agents' path selection behaviour.

                const h = Math.sqrt(Math.pow(neighbor.x - end.x, 2) + Math.pow(neighbor.y - end.y, 2));
                const f = g + h;

                const existing = openSetMap.get(neighborKey);
                if (!existing || g < existing.g) {
                    const newNode = { x: neighbor.x, y: neighbor.y, f, g, h, parent: current };
                    openSetMap.set(neighborKey, newNode);
                    heap.push(newNode);
                }
            }
        }
        lastPathfindingTime = performance.now() - startTime;
        // Restore patched isBlocked if it was overridden
        if (restoreIsBlocked) {
            gridManager.isBlocked = restoreIsBlocked;
        }
        return null;
    }
            
            invalidateCache() {
                this.cache.clear();
            }
            
            getCacheSize() {
                return this.cache.size;
            }
        }
        
        // Initialize pathfinding
        function initializePathfinding() {
    // Create the grid according to the current map mode.  When map
    // mode is enabled, the grid spans four quadrants (twice the width
    // and height of the canvas).  When disabled, the grid matches
    // the canvas size.  This allows the simulation to operate in
    // either a unified multi‑canvas world or a single canvas world.
    let gridWidth, gridHeight;
    if (typeof window !== 'undefined' && window.mapModeEnabled) {
        // When map mode is enabled, the grid spans minimapCols × minimapRows
        // times the canvas dimensions.  Use the global values from
        // canvas.js; fall back to 2×2 if they are unavailable.
        const cols = (typeof window.minimapCols !== 'undefined') ? window.minimapCols : 2;
        const rows = (typeof window.minimapRows !== 'undefined') ? window.minimapRows : 2;
        // Use window.canvas here because pathing.js may not have a local
        // reference to the canvas element.  canvas.js exposes the
        // simulation canvas on the window object, so reference it
        // explicitly.  If it is still undefined, fallback to the global
        // canvas variable.
        const simCanvas = (typeof window !== 'undefined' && window.canvas) ? window.canvas : canvas;
        gridWidth = simCanvas.width * cols;
        gridHeight = simCanvas.height * rows;
    } else {
        const simCanvas2 = (typeof window !== 'undefined' && window.canvas) ? window.canvas : canvas;
        gridWidth = simCanvas2.width;
        gridHeight = simCanvas2.height;
    }
    gridManager = new GridManager(gridWidth, gridHeight, gridSize);
            pathManager = new PathManager();
            // Patch gridManager.isBlocked to treat hidden minimap regions as impassable.
            // The default isBlocked only checks whether a grid cell is marked blocked,
            // but when mapModeEnabled is true we also want to prevent agents from
            // pathfinding through "void" minimap cells (cells not currently visible).
            // To do this we wrap the original function and add a check for the
            // minimap region.  If the cell's world coordinates fall within a
            // hidden or out‑of‑range minimap cell, the function returns true.
            if (typeof window !== 'undefined' && !gridManager._voidPatchApplied) {
                // Capture the original isBlocked method so we can differentiate between
                // genuine obstacles and hidden minimap regions.  We expose it on
                // gridManager so that other modules (e.g. flowfield) can use
                // the unpatched version when necessary.
                const originalIsBlocked = gridManager.isBlocked.bind(gridManager);
                // Store a copy of the original function on the grid manager for flowfield use
                gridManager._originalIsBlocked = originalIsBlocked;
                gridManager.isBlocked = function(x, y) {
                    // Check original bounds and blocked state first
                    if (x < 0 || x >= this.cols || y < 0 || y >= this.rows) {
                        return true;
                    }
                    // Check if blocked by vehicle path (unless at crosswalk)
                    if (typeof window !== 'undefined' && window.vehiclePathBlockedCells) {
                        const key = `${x},${y}`;
                        if (window.vehiclePathBlockedCells.has(key)) {
                            return true;
                        }
                    }
                    // If map mode is enabled, test whether this grid cell lies in a hidden region
                    if (window.mapModeEnabled) {
                        // Determine which minimap cell this grid cell belongs to based on its
                        // world position.  Compute world coordinates of the cell center.
                        const worldX = (x + 0.5) * this.cellSize;
                        const worldY = (y + 0.5) * this.cellSize;
                        // Use the simulation canvas to get region width/height
                        const simCanvas = (typeof window.canvas !== 'undefined' && window.canvas) ? window.canvas : canvas;
                        const regionW = simCanvas.width;
                        const regionH = simCanvas.height;
                        // Determine minimap row/col indices
                        const col = Math.floor(worldX / regionW);
                        const row = Math.floor(worldY / regionH);
                        const cols = window.minimapCols;
                        const rows = window.minimapRows;
                        // If out of bounds or not visible, block the cell
                        if (row < 0 || row >= rows || col < 0 || col >= cols ||
                            !window.visibleCells[row] || !window.visibleCells[row][col]) {
                            return true;
                        }
                    }
                    // Fall back to original blocked logic
                    return originalIsBlocked(x, y);
                };
                // Mark that the patch has been applied to avoid double patching
                gridManager._voidPatchApplied = true;
            }
            updatePathfinding();
        }
        
        // Update pathfinding grid when walls change
        function updatePathfinding() {
            if (!gridManager) return;

            // Reset the grid (this preserves gridCellWalls automatically)
            gridManager.initializeGrid();

            // Apply traditional walls from the walls array.  When a wall
            // contains repulsion breaks, do not block the segments
            // corresponding to those breaks.  This allows agents to
            // cross walls at crosswalks or where repulsion has been
            // erased.  Walls with repulsion disabled entirely still
            // block the grid since the visual wall persists, but
            // segments marked as breaks will leave an opening.
            for (const wall of walls) {
                // If the wall has no break ranges, block the whole segment
                if (!Array.isArray(wall.repulsionBreaks) || wall.repulsionBreaks.length === 0) {
                    gridManager.markLineBlocked(wall.x1, wall.y1, wall.x2, wall.y2);
                    continue;
                }
                // Sort break ranges by start coordinate to build segments
                const breaks = wall.repulsionBreaks.slice().sort((a, b) => a.start - b.start);
                let currentStart = 0;
                // Calculate coordinates along the segment for a given param t
                const toPoint = (t) => {
                    const x = wall.x1 + (wall.x2 - wall.x1) * t;
                    const y = wall.y1 + (wall.y2 - wall.y1) * t;
                    return { x, y };
                };
                for (const br of breaks) {
                    const segStartT = currentStart;
                    const segEndT = Math.max(0, Math.min(1, br.start));
                    if (segEndT > segStartT) {
                        const p1 = toPoint(segStartT);
                        const p2 = toPoint(segEndT);
                        gridManager.markLineBlocked(p1.x, p1.y, p2.x, p2.y);
                    }
                    currentStart = Math.max(currentStart, Math.min(1, br.end));
                }
                // Block the segment after the last break
                if (currentStart < 1) {
                    const p1 = toPoint(currentStart);
                    const p2 = toPoint(1);
                    gridManager.markLineBlocked(p1.x, p1.y, p2.x, p2.y);
                }
            }

            // Apply fire areas as blocked circles with safety margin
            for (const fire of fires) {
                gridManager.markCircleBlocked(fire.x, fire.y, fire.radius + 20);
            }

            // Apply grid cell walls after traditional obstacles
            gridManager.applyGridCellWalls();

            // Check if there are any destinations (including grid exits)
            // If no destinations exist, skip expensive pathfinding calculations
            // and let agents wander freely
            let hasDestinations = false;
            if (typeof destinations !== 'undefined' && Array.isArray(destinations) && destinations.length > 0) {
                hasDestinations = true;
            } else if (typeof gridManager.gridCellExits !== 'undefined' && gridManager.gridCellExits.size > 0) {
                hasDestinations = true;
            } else if (typeof window !== 'undefined' && window.gridExitDestMap && window.gridExitDestMap.size > 0) {
                hasDestinations = true;
            }
            
            // Skip expensive pathfinding if no destinations - agents will wander
            if (!hasDestinations) {
                // Still bump path version so agents know grid changed
                if (typeof window !== 'undefined') {
                    if (typeof window.pathVersion === 'undefined') {
                        window.pathVersion = 1;
                    } else {
                        window.pathVersion++;
                    }
                }
                return;
            }

        // Block regions corresponding to hidden minimap cells when map mode is enabled.  When
        // map mode is active, the simulation world is divided into minimapRows × minimapCols
        // regions.  Any region that is not visible (visibleCells entry is false) should be
        // treated as unpassable by blocking all its grid cells and drawing boundary lines
        // around it.  Without this, agents would treat empty spaces as traversable.
        if (typeof window !== 'undefined' && window.mapModeEnabled) {
            const vCells = window.visibleCells;
            const cols = window.minimapCols;
            const rows = window.minimapRows;
            // Use the simulation canvas dimensions from the global window.  Fall back
            // to the local canvas variable if needed.
            const simCanvas = (typeof window.canvas !== 'undefined') ? window.canvas : canvas;
            const regionW = simCanvas.width;
            const regionH = simCanvas.height;
            if (Array.isArray(vCells)) {
                for (let r = 0; r < rows; r++) {
                    for (let c = 0; c < cols; c++) {
                        if (!vCells[r] || !vCells[r][c]) {
                            // Compute world boundaries of this hidden region
                            const xStart = c * regionW;
                            const yStart = r * regionH;
                            const xEnd = xStart + regionW;
                            const yEnd = yStart + regionH;
                            // Convert to grid coordinates.  Use floor for start and ceil for end
                            const gStartX = Math.max(0, Math.floor(xStart / gridManager.cellSize));
                            const gStartY = Math.max(0, Math.floor(yStart / gridManager.cellSize));
                            const gEndX = Math.min(gridManager.cols, Math.ceil(xEnd / gridManager.cellSize));
                            const gEndY = Math.min(gridManager.rows, Math.ceil(yEnd / gridManager.cellSize));
                            // Mark all grid cells in this region as blocked
                            for (let gy = gStartY; gy < gEndY; gy++) {
                                for (let gx = gStartX; gx < gEndX; gx++) {
                                    gridManager.markCellBlocked(gx, gy);
                                }
                            }
                            // Additionally mark the boundaries of the region as walls using
                            // markLineBlocked.  This adds a solid barrier around the hidden
                            // region so that agents cannot move diagonally through the space.
                            gridManager.markLineBlocked(xStart, yStart, xEnd, yStart); // top
                            gridManager.markLineBlocked(xEnd, yStart, xEnd, yEnd);     // right
                            gridManager.markLineBlocked(xEnd, yEnd, xStart, yEnd);     // bottom
                            gridManager.markLineBlocked(xStart, yEnd, xStart, yStart); // left
                        }
                    }
                }
            }
        }

            // Precompute repulsion cost for each grid cell
            if (gridManager.grid) {
                for (let y = 0; y < gridManager.rows; y++) {
                    for (let x = 0; x < gridManager.cols; x++) {
                        const worldPos = gridManager.gridToWorld(x, y);
                        let repulsion = 0;
                        if (typeof pathManager !== 'undefined' && pathManager !== null) {
                            repulsion = pathManager.calculateWallRepulsionCost(worldPos.x, worldPos.y);
                        }
                        gridManager.grid[y][x].repulsionCost = repulsion;
                    }
                }
            }

            // Invalidate cached paths
            if (pathManager) {
                pathManager.invalidateCache();
            }

            // Invalidate current paths of all Type 5 (Hive Mind) agents
            {
                let list;
                if (typeof agents !== 'undefined') {
                    list = agents;
                } else if (typeof window !== 'undefined' && window.agents) {
                    list = window.agents;
                }
                if (list && Array.isArray(list)) {
                    for (const ag of list) {
                        if (ag && ag.type === 5) {
                            ag.currentPath = null;
                            ag.currentWaypoint = 0;
                        }
                    }
                }
            }

            // Compute flowfield for Type 6 agents
            if (typeof flowfieldEnabled !== 'undefined' && flowfieldEnabled) {
                // Only compute if simulation is running
                if (typeof isRunning !== 'undefined' && isRunning) {
                    if (typeof computeFlowField === 'function') {
                        computeFlowField();
                        if (typeof flowfieldNeedsUpdate !== 'undefined') {
                            flowfieldNeedsUpdate = false;
                            window.flowfieldNeedsUpdate = false;
                        }
                    }
                } else {
                    // Mark that flowfield needs update on start
                    if (typeof flowfieldNeedsUpdate !== 'undefined') {
                        flowfieldNeedsUpdate = true;
                        window.flowfieldNeedsUpdate = true;
                    }
                }
            }

            // Bump the global path version whenever the grid is recalculated.  Agents use
            // this counter to determine whether they need to request a new path.  If
            // window.pathVersion is undefined, initialize it to 1; otherwise
            // increment it.  This allows new canvases, walls, fires and exits to
            // invalidate existing paths without forcing agents to continually
            // recompute routes on a fixed timer.
            if (typeof window !== 'undefined') {
                if (typeof window.pathVersion === 'undefined') {
                    window.pathVersion = 1;
                } else {
                    window.pathVersion++;
                }
            }
        }

