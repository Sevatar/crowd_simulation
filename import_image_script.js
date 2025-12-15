/**
 * Import an image into the crowd simulator grid.
 *
 * This function loads an image, draws it scaled to fit the simulation
 * canvas while maintaining aspect ratio, and inspects the pixel data.
 * Any pixel that is mostly red or mostly blue marks the corresponding
 * grid cell as a wall.  Any pixel that is purple marks that grid cell
 * as an exit (green square), using the existing toggleGridCellExit
 * function.  After updating the grid, pathfinding is recalculated and
 * the simulation is re‑rendered.
 *
 * @param {string} imageSrc Path or data URL for the image to import.
 */
function importImageToGrid(imageSrc) {
    const img = new Image();
    img.onload = () => {
        // Reference the simulation canvas (id="simulationCanvas")
        const mainCanvas = document.getElementById('simulationCanvas');
        const canvasWidth  = mainCanvas.width;
        const canvasHeight = mainCanvas.height;

        // If the image has been stored with EXIF orientation (e.g. taken on a phone),
        // browsers may not rotate it.  Many of the user‑supplied maps are meant to be
        // horizontal, but come in as vertical (width < height).  To keep the imported
        // map in a landscape orientation, rotate the image 90° counter‑clockwise when
        // its natural height exceeds its natural width.  This uses a temporary
        // canvas for the rotation.
        let sourceCanvas = document.createElement('canvas');
        let sourceCtx = sourceCanvas.getContext('2d');
        let rotated = false;
        if (img.naturalHeight > img.naturalWidth) {
            // rotate 90° CCW: new width = old height, new height = old width
            sourceCanvas.width  = img.naturalHeight;
            sourceCanvas.height = img.naturalWidth;
            sourceCtx.translate(sourceCanvas.width / 2, sourceCanvas.height / 2);
            sourceCtx.rotate(-Math.PI / 2);
            sourceCtx.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2);
            rotated = true;
        } else {
            // no rotation needed
            sourceCanvas.width  = img.naturalWidth;
            sourceCanvas.height = img.naturalHeight;
            sourceCtx.drawImage(img, 0, 0);
        }

        // Compute scale to fit the (possibly rotated) image into the simulation canvas
        const srcW = sourceCanvas.width;
        const srcH = sourceCanvas.height;
        const scale = Math.min(canvasWidth / srcW, canvasHeight / srcH);
        const drawWidth  = srcW * scale;
        const drawHeight = srcH * scale;
        const offsetX = (canvasWidth  - drawWidth)  / 2;
        const offsetY = (canvasHeight - drawHeight) / 2;

        // Draw the scaled image onto an off‑screen canvas the size of the simulation canvas
        const offCanvas = document.createElement('canvas');
        offCanvas.width  = canvasWidth;
        offCanvas.height = canvasHeight;
        const offCtx = offCanvas.getContext('2d');
        offCtx.drawImage(sourceCanvas, 0, 0, srcW, srcH, offsetX, offsetY, drawWidth, drawHeight);

        // Extract pixel data
        const imageData = offCtx.getImageData(0, 0, offCanvas.width, offCanvas.height).data;

        // Build aggregated colour sums for each grid cell.  Using per-pixel
        // classification on anti‑aliased artwork can misclassify boundary pixels
        // between red and blue shapes as purple.  To avoid this, accumulate
        // the sum of each colour component per cell and classify based on
        // the cell’s average colour.
        const cellSums = new Map(); // key -> [sumR, sumG, sumB, count]
        for (let y = 0; y < offCanvas.height; y++) {
            for (let x = 0; x < offCanvas.width; x++) {
                const idx = (y * offCanvas.width + x) * 4;
                const r = imageData[idx];
                const g = imageData[idx + 1];
                const b = imageData[idx + 2];
                const a = imageData[idx + 3];
                // Skip transparent or near‑white pixels
                if (a < 128 || (r > 240 && g > 240 && b > 240)) {
                    continue;
                }
                const cell = gridManager.worldToGrid(x, y);
                const key = `${cell.x},${cell.y}`;
                let entry = cellSums.get(key);
                if (!entry) {
                    entry = [0, 0, 0, 0];
                    cellSums.set(key, entry);
                }
                entry[0] += r;
                entry[1] += g;
                entry[2] += b;
                entry[3] += 1;
            }
        }
        // Classify each cell based on its average colour
        const wallCells = new Set();
        const exitCells = new Set();
        for (const [key, sums] of cellSums.entries()) {
            const [sumR, sumG, sumB, count] = sums;
            if (count === 0) continue;
            const rAvg = sumR / count;
            const gAvg = sumG / count;
            const bAvg = sumB / count;
            // Determine cell type based on the average colour.  For a cell to be
            // considered red, the red channel must be very high and the other
            // channels low.  Similarly for blue.  To be classified as purple,
            // both red and blue averages must be strong while green remains
            // subdued, and the difference between red and blue should not be
            // extreme.  These thresholds were tuned to avoid classifying
            // anti‑aliased red/blue boundaries as purple.
            const isRed    = (rAvg > 180 && gAvg < 80 && bAvg < 80);
            const isBlue   = (bAvg > 180 && rAvg < 80 && gAvg < 80);
            const isPurple = (rAvg > 150 && bAvg > 150 && gAvg < 120 && Math.abs(rAvg - bAvg) < 80);
            if (isPurple) {
                exitCells.add(key);
            } else if (isRed || isBlue) {
                wallCells.add(key);
            }
        }
        // Remove exit cells from walls so a cell cannot be both
        for (const key of exitCells) {
            wallCells.delete(key);
        }

        // Clear existing grid walls/exits and destination mapping
        if (typeof gridManager.clearGridCellWalls === 'function') gridManager.clearGridCellWalls();
        if (typeof gridManager.clearGridCellExits === 'function') gridManager.clearGridCellExits();
        if (window.gridExitDestMap) window.gridExitDestMap.clear();

        // Apply wall cells
        wallCells.forEach(key => {
            const [gx, gy] = key.split(',').map(Number);
            gridManager.setGridCellWall(gx, gy, true);
        });

        // Apply exit cells (create exits and associated destinations)
        exitCells.forEach(key => {
            const [gx, gy] = key.split(',').map(Number);
            if (typeof toggleGridCellExit === 'function') {
                toggleGridCellExit(gx, gy);
            } else {
                // Fallback: manually mark exit and create a hidden Destination
                gridManager.setGridCellExit(gx, gy, true);
                const pos = gridManager.gridToWorld(gx, gy);
                const dest = new Destination(pos.x, pos.y);
                dest.radius = gridManager.cellSize * 0.5;
                dest.isGridExit = true;
                dest.gridKey = key;
                destinations.push(dest);
                if (window.gridExitDestMap) gridExitDestMap.set(key, dest);
            }
        });

        // Update pathfinding and redraw everything
        updatePathfinding();
        render();
        updateUI();
    };

    img.onerror = () => {
        console.error('Could not load image:', imageSrc);
    };

    img.src = imageSrc;
}
