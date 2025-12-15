// Universal Pathfinding System with NxN Block Optimization
// Pre-calculates optimal paths from each grid cell to the nearest exit
class UniversalPathfinding {
    constructor() {
        this.pathMap = new Map(); // Maps grid coordinates to pre-calculated paths
        this.isCalculated = false;
        this.calculationProgress = 0;
        this.totalCells = 0;
        this.processedCells = 0;
        this.blockSize = 1; // Current block size (1x1, 3x3, 6x6, 9x9)
    }
    
    // Pre-calculate paths for all grid cells to nearest exits with NxN block optimization
    async calculateUniversalPaths(blockSize = 1) {
        if (!gridManager || !destinations || destinations.length === 0) {
            console.warn('Cannot calculate universal paths: missing grid manager or destinations');
            return false;
        }
        
        this.blockSize = blockSize;
        console.log(`Starting universal pathfinding calculation with ${blockSize}x${blockSize} blocks...`);
        this.isCalculated = false;
        this.pathMap.clear();
        this.calculationProgress = 0;
        this.processedCells = 0;
        
        // Calculate total blocks to process instead of individual cells
        const blocksX = Math.ceil(gridManager.cols / blockSize);
        const blocksY = Math.ceil(gridManager.rows / blockSize);
        this.totalCells = blocksX * blocksY;
        
        // Update UI to show calculation in progress
        this.updateCalculationUI(`Calculating ${blockSize}x${blockSize} block paths...`, 0);
        
        const startTime = performance.now();
        let batchSize = Math.max(1, Math.floor(20 / (blockSize * blockSize))); // Adjust batch size based on block size
        let currentBlock = 0;
        
        // Process blocks in batches with async breaks
        while (currentBlock < this.totalCells) {
            const batchEnd = Math.min(currentBlock + batchSize, this.totalCells);
            
            for (let i = currentBlock; i < batchEnd; i++) {
                const blockX = i % blocksX;
                const blockY = Math.floor(i / blocksX);
                
                // Calculate the center cell of this block
                const centerGridX = Math.min(blockX * blockSize + Math.floor(blockSize / 2), gridManager.cols - 1);
                const centerGridY = Math.min(blockY * blockSize + Math.floor(blockSize / 2), gridManager.rows - 1);
                
                // Skip if center cell is blocked
                if (gridManager.isBlocked(centerGridX, centerGridY)) {
                    this.processedCells++;
                    continue;
                }
                
                // Calculate path from center cell to nearest exit
                const centerWorldPos = gridManager.gridToWorld(centerGridX, centerGridY);
                const nearestExit = this.findNearestExit(centerWorldPos.x, centerWorldPos.y);
                
                if (nearestExit) {
                    // Calculate the "template" path from center to exit
                    const templatePath = this.calculateOptimalPath(centerWorldPos.x, centerWorldPos.y, nearestExit.x, nearestExit.y);
                    
                    if (templatePath && templatePath.length > 0) {
                        // Now assign customized paths to all cells in the block
                        for (let dy = 0; dy < blockSize; dy++) {
                            for (let dx = 0; dx < blockSize; dx++) {
                                const cellX = blockX * blockSize + dx;
                                const cellY = blockY * blockSize + dy;
                                
                                // Check bounds
                                if (cellX < gridManager.cols && cellY < gridManager.rows) {
                                    // Skip blocked cells
                                    if (gridManager.isBlocked(cellX, cellY)) {
                                        continue;
                                    }
                                    
                                    // Create a customized path for this specific cell
                                    const cellWorldPos = gridManager.gridToWorld(cellX, cellY);
                                    let customPath;
                                    
                                    if (blockSize === 1) {
                                        // For 1x1, calculate individual path for maximum accuracy
                                        customPath = this.calculateOptimalPath(cellWorldPos.x, cellWorldPos.y, nearestExit.x, nearestExit.y);
                                    } else {
                                        // For larger blocks, create a path that starts from this cell and connects to the template path
                                        customPath = this.createCustomPathFromTemplate(cellWorldPos, templatePath, nearestExit);
                                    }
                                    
                                    if (customPath && customPath.length > 0) {
                                        const key = `${cellX},${cellY}`;
                                        this.pathMap.set(key, {
                                            path: customPath,
                                            targetExit: nearestExit,
                                            distance: this.calculatePathDistance(customPath),
                                            blockSize: blockSize,
                                            centerCell: {x: centerGridX, y: centerGridY}
                                        });
                                    }
                                }
                            }
                        }
                    }
                }
                
                this.processedCells++;
            }
            
            currentBlock = batchEnd;
            this.calculationProgress = (this.processedCells / this.totalCells) * 100;
            
            // Update UI progress
            this.updateCalculationUI(`Calculating ${blockSize}x${blockSize} paths... ${Math.round(this.calculationProgress)}%`, this.calculationProgress);
            
            // Yield control to prevent UI blocking
            await new Promise(resolve => setTimeout(resolve, 1));
        }
        
        const endTime = performance.now();
        const calculationTime = (endTime - startTime) / 1000;
        
        this.isCalculated = true;
        const actualCells = gridManager.cols * gridManager.rows;
        console.log(`Universal pathfinding completed in ${calculationTime.toFixed(2)}s`);
        console.log(`Calculated paths for ${this.pathMap.size} cells out of ${actualCells} total cells using ${blockSize}x${blockSize} blocks`);
        
        // Update UI to show completion
        const coverage = (this.pathMap.size / actualCells) * 100;
        this.updateCalculationUI(`${blockSize}x${blockSize} paths ready! ${this.pathMap.size} cells mapped (${coverage.toFixed(1)}% coverage) in ${calculationTime.toFixed(1)}s`, 100);
        
        // Clear progress after 3 seconds
        setTimeout(() => {
            this.updateCalculationUI('', 0);
        }, 3000);
        
        return true;
    }
    
    // Create a custom path from a cell to the exit using a template path as guidance
    createCustomPathFromTemplate(startWorldPos, templatePath, targetExit) {
        if (!templatePath || templatePath.length === 0) {
            return null;
        }
        
        // Find the best connection point in the template path
        let bestConnectionIndex = 0;
        let minDistance = Infinity;
        
        // Look for the closest point in the template path to connect to
        for (let i = 0; i < templatePath.length; i++) {
            const dx = templatePath[i].x - startWorldPos.x;
            const dy = templatePath[i].y - startWorldPos.y;
            const distance = Math.sqrt(dx * dx + dy * dy);
            
            if (distance < minDistance) {
                minDistance = distance;
                bestConnectionIndex = i;
            }
        }
        
        // Create the custom path
        const customPath = [];
        
        // Add the starting position
        customPath.push({x: startWorldPos.x, y: startWorldPos.y});
        
        // If we're not already very close to the connection point, add it
        if (minDistance > 15) {
            customPath.push(templatePath[bestConnectionIndex]);
        }
        
        // Add the rest of the template path from the connection point onwards
        for (let i = bestConnectionIndex + 1; i < templatePath.length; i++) {
            customPath.push(templatePath[i]);
        }
        
        // Ensure we end at the target exit
        const lastPoint = customPath[customPath.length - 1];
        const exitDistance = Math.sqrt(
            Math.pow(lastPoint.x - targetExit.x, 2) + 
            Math.pow(lastPoint.y - targetExit.y, 2)
        );
        
        if (exitDistance > 10) {
            customPath.push({x: targetExit.x, y: targetExit.y});
        }
        
        return customPath;
    }
    
    // Find the nearest exit to a given position
    findNearestExit(x, y) {
        if (!destinations || destinations.length === 0) return null;
        
        let nearestExit = null;
        let minDistance = Infinity;
        
        for (const destination of destinations) {
            const dx = destination.x - x;
            const dy = destination.y - y;
            const distance = Math.sqrt(dx * dx + dy * dy);
            
            if (distance < minDistance) {
                minDistance = distance;
                nearestExit = destination;
            }
        }
        
        return nearestExit;
    }
    
    // Calculate optimal path using the same algorithm as Type 2 agents
    calculateOptimalPath(startX, startY, endX, endY) {
        if (!gridManager) return null;
        
        const start = gridManager.worldToGrid(startX, startY);
        const end = gridManager.worldToGrid(endX, endY);
        
        // Check if start or end is blocked
        if (gridManager.isBlocked(start.x, start.y) || gridManager.isBlocked(end.x, end.y)) {
            return null;
        }
        
        // A* algorithm with wall repulsion (same as Type 2 agents)
        const openSet = [{ ...start, f: 0, g: 0, h: 0, parent: null }];
        const closedSet = new Set();
        const openSetMap = new Map();
        openSetMap.set(`${start.x},${start.y}`, openSet[0]);
        
        while (openSet.length > 0) {
            // Find node with lowest f score
            let current = openSet[0];
            let currentIndex = 0;
            
            for (let i = 1; i < openSet.length; i++) {
                if (openSet[i].f < current.f) {
                    current = openSet[i];
                    currentIndex = i;
                }
            }
            
            // Remove current from open set
            openSet.splice(currentIndex, 1);
            openSetMap.delete(`${current.x},${current.y}`);
            closedSet.add(`${current.x},${current.y}`);
            
            // Check if we reached the goal
            if (current.x === end.x && current.y === end.y) {
                const path = [];
                let node = current;
                while (node) {
                    const worldPos = gridManager.gridToWorld(node.x, node.y);
                    path.unshift(worldPos);
                    node = node.parent;
                }
                return path;
            }
            
            // Check neighbors
            const neighbors = gridManager.getNeighbors(current.x, current.y);
            
            for (const neighbor of neighbors) {
                const neighborKey = `${neighbor.x},${neighbor.y}`;
                
                if (closedSet.has(neighborKey)) continue;
                
                // Calculate base cost
                let g = current.g + neighbor.cost;
                
                // Add wall repulsion cost (same as Type 2 agents)
                const worldPos = gridManager.gridToWorld(neighbor.x, neighbor.y);
                const repulsionCost = this.calculateWallRepulsionCost(worldPos.x, worldPos.y);
                g += repulsionCost;
                
                const h = Math.sqrt(Math.pow(neighbor.x - end.x, 2) + Math.pow(neighbor.y - end.y, 2));
                const f = g + h;
                
                const existingNode = openSetMap.get(neighborKey);
                
                if (!existingNode || g < existingNode.g) {
                    const node = {
                        x: neighbor.x,
                        y: neighbor.y,
                        f, g, h,
                        parent: current
                    };
                    
                    if (!existingNode) {
                        openSet.push(node);
                        openSetMap.set(neighborKey, node);
                    } else {
                        // Update existing node
                        existingNode.f = f;
                        existingNode.g = g;
                        existingNode.h = h;
                        existingNode.parent = current;
                    }
                }
            }
        }
        
        return null; // No path found
    }
    
    // Calculate wall repulsion cost (optimized for grid walls)
    calculateWallRepulsionCost(worldX, worldY) {
        let repulsionCost = 0;
        const maxRepulsionDistance = wallRepulsionRange || 50;
        
        // Check repulsion from regular walls.  Walls may disable
        // repulsion entirely or locally via repulsionBreaks.  Skip
        // contributions when repulsion is disabled.
        for (const wall of walls) {
            // Skip if this wall has been marked to ignore repulsion
            if (wall.repulsionEnabled === false) {
                continue;
            }
            // Compute the parametric projection of the query point onto the
            // wall segment.  This is used to test whether the point lies
            // within any repulsion break ranges.  If the segment is
            // degenerate (zero length) then t remains 0.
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
                const normalizedDistance = distance / maxRepulsionDistance;
                const repulsionStrength = (1 - normalizedDistance) * 10;
                repulsionCost += repulsionStrength;
            }
        }
        
        // OPTIMIZED: Check repulsion from grid cell walls using spatial partitioning
        if (gridManager && gridManager.gridCellWalls && gridManager.gridCellWalls.size > 0) {
            // Convert world position to grid coordinates
            const currentGridPos = gridManager.worldToGrid(worldX, worldY);
            
            // Calculate search radius in grid cells
            const searchRadius = Math.ceil(maxRepulsionDistance / gridManager.cellSize);
            
            // Only check grid walls within the search radius
            for (let dy = -searchRadius; dy <= searchRadius; dy++) {
                for (let dx = -searchRadius; dx <= searchRadius; dx++) {
                    const checkGridX = currentGridPos.x + dx;
                    const checkGridY = currentGridPos.y + dy;
                    const key = `${checkGridX},${checkGridY}`;
                    
                    if (gridManager.gridCellWalls.has(key)) {
                        const gridWorldPos = gridManager.gridToWorld(checkGridX, checkGridY);
                        const dx_world = worldX - gridWorldPos.x;
                        const dy_world = worldY - gridWorldPos.y;
                        const distance = Math.sqrt(dx_world * dx_world + dy_world * dy_world);
                        
                        if (distance < maxRepulsionDistance) {
                            const normalizedDistance = distance / maxRepulsionDistance;
                            const repulsionStrength = (1 - normalizedDistance) * 10;
                            repulsionCost += repulsionStrength;
                        }
                    }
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
                    const repulsionStrength = (1 - normalizedDistance) * 15;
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
    
    // Calculate total distance of a path
    calculatePathDistance(path) {
        if (!path || path.length < 2) return 0;
        
        let totalDistance = 0;
        for (let i = 1; i < path.length; i++) {
            const dx = path[i].x - path[i-1].x;
            const dy = path[i].y - path[i-1].y;
            totalDistance += Math.sqrt(dx * dx + dy * dy);
        }
        
        return totalDistance;
    }
    
    // Get pre-calculated path for a given world position
    getPathForPosition(worldX, worldY) {
        if (!this.isCalculated) return null;
        
        const gridPos = gridManager.worldToGrid(worldX, worldY);
        const key = `${gridPos.x},${gridPos.y}`;
        const pathData = this.pathMap.get(key);
        
        return pathData ? pathData.path : null;
    }
    
    // Get pre-calculated path data (including target exit and distance)
    getPathDataForPosition(worldX, worldY) {
        if (!this.isCalculated) return null;
        
        const gridPos = gridManager.worldToGrid(worldX, worldY);
        const key = `${gridPos.x},${gridPos.y}`;
        
        return this.pathMap.get(key) || null;
    }
    
    // Check if universal paths are calculated
    isReady() {
        return this.isCalculated && this.pathMap.size > 0;
    }
    
    // Get statistics about the calculated paths
    getStatistics() {
        if (!this.isCalculated) return null;
        
        let totalDistance = 0;
        let maxDistance = 0;
        let minDistance = Infinity;
        
        for (const pathData of this.pathMap.values()) {
            const distance = pathData.distance;
            totalDistance += distance;
            maxDistance = Math.max(maxDistance, distance);
            minDistance = Math.min(minDistance, distance);
        }
        
        const actualCells = gridManager ? gridManager.cols * gridManager.rows : 0;
        
        return {
            totalCells: actualCells,
            calculatedPaths: this.pathMap.size,
            coverage: actualCells > 0 ? (this.pathMap.size / actualCells) * 100 : 0,
            averageDistance: this.pathMap.size > 0 ? totalDistance / this.pathMap.size : 0,
            maxDistance: maxDistance,
            minDistance: minDistance === Infinity ? 0 : minDistance,
            blockSize: this.blockSize
        };
    }
    
    // Update the calculation progress UI
    updateCalculationUI(message, progress) {
        const progressElement = document.getElementById('universalPathProgress');
        if (progressElement) {
            progressElement.textContent = message;
        }
        
        // Update progress bar if it exists
        const progressBar = document.getElementById('universalPathProgressBar');
        if (progressBar) {
            progressBar.style.width = `${progress}%`;
        }
    }
    
    // Clear all calculated paths
    clear() {
        this.pathMap.clear();
        this.isCalculated = false;
        this.calculationProgress = 0;
        this.processedCells = 0;
        this.totalCells = 0;
        this.blockSize = 1;
        console.log('Universal pathfinding cleared');
    }
    
    // Visualize the calculated paths (for debugging)
    drawPaths(ctx, showAll = false, maxPaths = 100) {
        if (!this.isCalculated || !showPaths) return;
        
        ctx.save();
        ctx.strokeStyle = 'rgba(255, 255, 0, 0.3)'; // Yellow with transparency
        ctx.lineWidth = 1;
        ctx.setLineDash([2, 2]);
        
        let drawnPaths = 0;
        const uniquePaths = new Set();
        
        for (const [key, pathData] of this.pathMap.entries()) {
            if (!showAll && drawnPaths >= maxPaths) break;
            
            const path = pathData.path;
            if (path && path.length > 1) {
                // Create a unique identifier for this path to avoid drawing duplicates
                const pathId = path.map(p => `${Math.round(p.x)},${Math.round(p.y)}`).join('-');
                
                if (!uniquePaths.has(pathId)) {
                    uniquePaths.add(pathId);
                    
                    ctx.beginPath();
                    ctx.moveTo(path[0].x, path[0].y);
                    
                    for (let i = 1; i < path.length; i++) {
                        ctx.lineTo(path[i].x, path[i].y);
                    }
                    
                    ctx.stroke();
                    drawnPaths++;
                }
            }
        }
        
        ctx.restore();
    }
}

// Global instance
let universalPathfinding = null;

// Initialize universal pathfinding system
function initializeUniversalPathfinding() {
    universalPathfinding = new UniversalPathfinding();
    console.log('Universal pathfinding system initialized');
}

// Calculate universal paths with specified block size (called by buttons)
async function calculateUniversalPaths(blockSize = 1) {
    if (!universalPathfinding) {
        initializeUniversalPathfinding();
    }
    
    if (!destinations || destinations.length === 0) {
        alert('Please add at least one exit before calculating paths!');
        return;
    }
    
    if (!gridManager) {
        alert('Grid system not initialized!');
        return;
    }
    
    // Disable all calculation buttons during calculation
    const buttons = ['calculate1x1Btn', 'calculate3x3Btn', 'calculate6x6Btn', 'calculate9x9Btn'];
    buttons.forEach(btnId => {
        const button = document.getElementById(btnId);
        if (button) {
            button.disabled = true;
            button.textContent = 'Calculating...';
        }
    });
    
    try {
        const success = await universalPathfinding.calculateUniversalPaths(blockSize);
        
        if (success) {
            const stats = universalPathfinding.getStatistics();
            console.log('Universal pathfinding statistics:', stats);
            
            // Show success message
            if (stats) {
                const message = `${blockSize}x${blockSize} paths calculated successfully!\n` +
                              `Coverage: ${stats.calculatedPaths}/${stats.totalCells} cells (${stats.coverage.toFixed(1)}%)\n` +
                              `Average path length: ${stats.averageDistance.toFixed(1)} pixels`;
                
                // Update UI with success message
                setTimeout(() => {
                    universalPathfinding.updateCalculationUI(
                        `${blockSize}x${blockSize} ready! ${stats.calculatedPaths} paths (${stats.coverage.toFixed(1)}% coverage)`, 
                        100
                    );
                }, 100);
            }
        }
    } catch (error) {
        console.error('Error calculating universal paths:', error);
        universalPathfinding.updateCalculationUI('Error calculating paths!', 0);
    } finally {
        // Re-enable all buttons
        buttons.forEach(btnId => {
            const button = document.getElementById(btnId);
            if (button) {
                button.disabled = false;
                const blockSizeFromId = btnId.match(/(\d+)x\d+/);
                const size = blockSizeFromId ? blockSizeFromId[1] : '1';
                button.textContent = `${size}x${size} Paths`;
            }
        });
    }
}

// Clear universal paths
function clearUniversalPaths() {
    if (universalPathfinding) {
        universalPathfinding.clear();
        universalPathfinding.updateCalculationUI('Paths cleared', 0);
        
        setTimeout(() => {
            universalPathfinding.updateCalculationUI('', 0);
        }, 2000);
    }
}

