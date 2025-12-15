// flowfield.js - Compute flowfield vectors for flowfield agents (Type 6)

(function() {
    /**
     * Compute a flowfield for the current grid.  A flowfield assigns to
     * each walkable cell a direction pointing toward the nearest exit.
     * The result is stored on gridManager.flowField.  Flowfields are
     * only meaningful when at least one destination exists.
     */
    function computeFlowField() {
        if (typeof gridManager === 'undefined' || !gridManager) return;
        if (!gridManager.grid) return;
        const rows = gridManager.rows;
        const cols = gridManager.cols;
        // Select the appropriate isBlocked function.  When map mode is enabled,
        // gridManager.isBlocked has been patched to treat hidden minimap cells
        // as blocked.  However, flowfield vectors should be computed over the
        // entire world so that Type 7 agents can navigate outside the active
        // region.  Use the unpatched version if available.  Define isBlocked
        // early so it can be referenced during destination seeding without
        // causing a Temporal Dead Zone error (as let/const variables are not
        // initialized until their declaration is evaluated).
        const isBlocked = (gridManager && typeof gridManager._originalIsBlocked === 'function')
            ? gridManager._originalIsBlocked
            : gridManager ? gridManager.isBlocked.bind(gridManager) : null;

        // Reset flowfield
        const flowField = new Array(rows);
        const cost = new Array(rows);
        for (let y = 0; y < rows; y++) {
            flowField[y] = new Array(cols).fill(null);
            cost[y] = new Array(cols).fill(Infinity);
        }
        // Collect starting cells from destinations
        const queue = [];
        if (Array.isArray(destinations)) {
            for (const dest of destinations) {
                const cell = gridManager.worldToGrid(dest.x, dest.y);
                if (cell && cell.x >= 0 && cell.x < cols && cell.y >= 0 && cell.y < rows) {
                    // Skip blocked cells.  Use the selected isBlocked function
                    // so that hidden minimap cells do not prevent flowfield propagation.
                    if (!isBlocked || !isBlocked(cell.x, cell.y)) {
                        if (cost[cell.y][cell.x] > 0) {
                            cost[cell.y][cell.x] = 0;
                            queue.push({ x: cell.x, y: cell.y });
                        }
                    }
                }
            }
        }
        // If no exits, nothing to do
        if (queue.length === 0) {
            gridManager.flowField = flowField;
            return;
        }
        // Directions for 4-neighborhood BFS
        const dirs = [
            { dx: 1, dy: 0 },
            { dx: -1, dy: 0 },
            { dx: 0, dy: 1 },
            { dx: 0, dy: -1 }
        ];
        // Perform BFS to build cost map
        let qIndex = 0;
        while (qIndex < queue.length) {
            const { x, y } = queue[qIndex++];
            const currentCost = cost[y][x];
            for (const d of dirs) {
                const nx = x + d.dx;
                const ny = y + d.dy;
                if (nx >= 0 && nx < cols && ny >= 0 && ny < rows) {
                    if (isBlocked && isBlocked(nx, ny)) continue;
                    const newCost = currentCost + 1;
                    if (newCost < cost[ny][nx]) {
                        cost[ny][nx] = newCost;
                        queue.push({ x: nx, y: ny });
                    }
                }
            }
        }
        // Build flowfield: use gradient of cost to create smooth direction vectors.
        // For each cell compute a vector based on the difference in cost between
        // neighbouring cells.  This results in smoother, diagonal flow
        // directions rather than only axial moves.  The vector is stored in
        // world coordinates (scaled by cell size) so agents can use it directly.
        for (let y = 0; y < rows; y++) {
            for (let x = 0; x < cols; x++) {
                // Skip blocked or unreachable cells
                if ((isBlocked && isBlocked(x, y)) || cost[y][x] === Infinity) {
                    flowField[y][x] = null;
                    continue;
                }
                // Compute finite differences for cost gradients.  Use central
                // difference when possible, falling back to forward/backward
                // differences at boundaries.  If a neighbour is unreachable,
                // substitute the current cost to avoid NaNs.
                const cx = cost[y][x];
                // Horizontal gradient (d/dx)
                let leftCost  = (x > 0 && cost[y][x - 1] !== Infinity) ? cost[y][x - 1] : cx;
                let rightCost = (x < cols - 1 && cost[y][x + 1] !== Infinity) ? cost[y][x + 1] : cx;
                let gradX = rightCost - leftCost;
                // Vertical gradient (d/dy)
                let upCost    = (y > 0 && cost[y - 1][x] !== Infinity) ? cost[y - 1][x] : cx;
                let downCost  = (y < rows - 1 && cost[y + 1][x] !== Infinity) ? cost[y + 1][x] : cx;
                let gradY = downCost - upCost;
                // Negative gradient points towards decreasing cost (towards exits)
                let vx = -gradX;
                let vy = -gradY;
                const vecLen = Math.hypot(vx, vy);
                if (vecLen > 1e-6) {
                    // Normalize and scale to cell size to convert to world units
                    vx = (vx / vecLen) * gridManager.cellSize;
                    vy = (vy / vecLen) * gridManager.cellSize;
                    flowField[y][x] = { dx: vx, dy: vy };
                } else {
                    // If zero gradient, set zero vector (at exit)
                    flowField[y][x] = { dx: 0, dy: 0 };
                }
            }
        }
        // Save both the cost map and the flow field so other modules can
        // optionally use the cost values for interpolation or debugging.
        gridManager.flowCost = cost;
        gridManager.flowField = flowField;
    }
    // Expose to global scope
    window.computeFlowField = computeFlowField;
})();