/**
 * mapImport.js - Floor Plan and OpenStreetMap Import Functionality
 * 
 * Provides two import features:
 * 1. Floor Plan Import - Detects lines/edges in uploaded images and converts to walls
 * 2. OSM Import - Fetches roads and buildings from OpenStreetMap via Overpass API
 */

(function() {
    'use strict';
    
    // =========================================================================
    // FLOOR PLAN IMPORT
    // =========================================================================
    
    let floorPlanImage = null;
    let floorPlanImageData = null;
    
    /**
     * Initialize floor plan import popup and handlers
     */
    function initFloorPlanImport() {
        const btn = document.getElementById('importFloorPlanBtn');
        const popup = document.getElementById('floorPlanPopup');
        const overlay = document.getElementById('floorPlanPopupOverlay');
        const closeBtn = document.getElementById('closeFloorPlanPopup');
        const cancelBtn = document.getElementById('fpCancelBtn');
        const applyBtn = document.getElementById('fpApplyBtn');
        const fileInput = document.getElementById('floorPlanFileInput');
        
        if (!btn || !popup) return;
        
        // Open popup
        btn.addEventListener('click', () => {
            popup.style.display = 'block';
            overlay.style.display = 'block';
        });
        
        // Close popup
        const closePopup = () => {
            popup.style.display = 'none';
            overlay.style.display = 'none';
            floorPlanImage = null;
            floorPlanImageData = null;
            fileInput.value = '';
        };
        
        closeBtn.addEventListener('click', closePopup);
        cancelBtn.addEventListener('click', closePopup);
        overlay.addEventListener('click', closePopup);
        
        // File input handler
        fileInput.addEventListener('change', (e) => {
            const file = e.target.files[0];
            if (file) {
                loadFloorPlanImage(file);
            }
        });
        
        // Slider handlers
        const sliders = ['fpBinaryThreshold', 'fpEdgeSensitivity', 'fpMinLineLength', 'fpWallDensity'];
        sliders.forEach(id => {
            const slider = document.getElementById(id);
            const valueEl = document.getElementById(id + 'Value');
            if (slider && valueEl) {
                slider.addEventListener('input', () => {
                    let val = slider.value;
                    if (id === 'fpWallDensity') val += '%';
                    valueEl.textContent = val;
                    if (floorPlanImage) {
                        updateFloorPlanPreview();
                    }
                });
            }
        });
        
        // Apply button
        applyBtn.addEventListener('click', applyFloorPlan);
    }
    
    /**
     * Load and analyze a floor plan image
     */
    function loadFloorPlanImage(file) {
        const reader = new FileReader();
        reader.onload = (e) => {
            const img = new Image();
            img.onload = () => {
                floorPlanImage = img;
                analyzeAndRecommend(img);
                updateFloorPlanPreview();
            };
            img.src = e.target.result;
        };
        reader.readAsDataURL(file);
    }
    
    /**
     * Analyze image dimensions and recommend minimap size
     */
    function analyzeAndRecommend(img) {
        const canvas = document.getElementById('simulationCanvas');
        const canvasW = canvas ? canvas.width : 960;
        const canvasH = canvas ? canvas.height : 540;
        
        // Calculate how many canvases needed to fit the image at reasonable resolution
        const pixelsPerCell = 10; // Target grid cell size
        const targetGridCols = Math.ceil(img.naturalWidth / pixelsPerCell);
        const targetGridRows = Math.ceil(img.naturalHeight / pixelsPerCell);
        
        const cellsPerCanvasX = Math.floor(canvasW / pixelsPerCell);
        const cellsPerCanvasY = Math.floor(canvasH / pixelsPerCell);
        
        const recommendedCols = Math.max(1, Math.ceil(targetGridCols / cellsPerCanvasX));
        const recommendedRows = Math.max(1, Math.ceil(targetGridRows / cellsPerCanvasY));
        
        // Show recommendation
        const recBox = document.getElementById('fpRecommendation');
        const recText = document.getElementById('fpRecText');
        if (recBox && recText) {
            recBox.style.display = 'block';
            recText.innerHTML = `Image: ${img.naturalWidth}×${img.naturalHeight}px<br>
                Recommended: ${recommendedCols}×${recommendedRows} canvases (${recommendedCols * cellsPerCanvasX}×${recommendedRows * cellsPerCanvasY} grid cells)`;
            
            // Update input fields
            document.getElementById('fpMinimapCols').value = recommendedCols;
            document.getElementById('fpMinimapRows').value = recommendedRows;
        }
    }
    
    /**
     * Update the floor plan preview with current settings
     */
    function updateFloorPlanPreview() {
        if (!floorPlanImage) return;
        
        const originalCanvas = document.getElementById('fpPreviewOriginal');
        const processedCanvas = document.getElementById('fpPreviewProcessed');
        const origCtx = originalCanvas.getContext('2d');
        const procCtx = processedCanvas.getContext('2d');
        
        // Get settings
        const binaryThreshold = parseInt(document.getElementById('fpBinaryThreshold').value);
        const edgeSensitivity = parseInt(document.getElementById('fpEdgeSensitivity').value);
        const wallDensity = parseInt(document.getElementById('fpWallDensity').value) / 100;
        
        // Draw original (scaled to fit preview)
        const scale = Math.min(
            originalCanvas.width / floorPlanImage.naturalWidth,
            originalCanvas.height / floorPlanImage.naturalHeight
        );
        const drawW = floorPlanImage.naturalWidth * scale;
        const drawH = floorPlanImage.naturalHeight * scale;
        const offsetX = (originalCanvas.width - drawW) / 2;
        const offsetY = (originalCanvas.height - drawH) / 2;
        
        origCtx.fillStyle = '#000';
        origCtx.fillRect(0, 0, originalCanvas.width, originalCanvas.height);
        origCtx.drawImage(floorPlanImage, offsetX, offsetY, drawW, drawH);
        
        // Process image for edge detection
        procCtx.fillStyle = '#000';
        procCtx.fillRect(0, 0, processedCanvas.width, processedCanvas.height);
        procCtx.drawImage(floorPlanImage, offsetX, offsetY, drawW, drawH);
        
        const imageData = procCtx.getImageData(0, 0, processedCanvas.width, processedCanvas.height);
        const data = imageData.data;
        
        // Convert to grayscale and apply threshold
        for (let i = 0; i < data.length; i += 4) {
            const gray = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
            // Invert: dark pixels become white (walls)
            const val = gray < binaryThreshold ? 255 : 0;
            data[i] = val;
            data[i + 1] = val;
            data[i + 2] = val;
        }
        
        // Apply simple edge detection (Sobel-like)
        const edgeData = new Uint8ClampedArray(data.length);
        const w = processedCanvas.width;
        const h = processedCanvas.height;
        const threshold = 255 - edgeSensitivity;
        
        for (let y = 1; y < h - 1; y++) {
            for (let x = 1; x < w - 1; x++) {
                const idx = (y * w + x) * 4;
                
                // Sobel operator
                const tl = data[((y-1) * w + (x-1)) * 4];
                const t  = data[((y-1) * w + x) * 4];
                const tr = data[((y-1) * w + (x+1)) * 4];
                const l  = data[(y * w + (x-1)) * 4];
                const r  = data[(y * w + (x+1)) * 4];
                const bl = data[((y+1) * w + (x-1)) * 4];
                const b  = data[((y+1) * w + x) * 4];
                const br = data[((y+1) * w + (x+1)) * 4];
                
                const gx = -tl - 2*l - bl + tr + 2*r + br;
                const gy = -tl - 2*t - tr + bl + 2*b + br;
                const magnitude = Math.sqrt(gx*gx + gy*gy);
                
                // If original pixel was already detected as wall, keep it
                const originalVal = data[idx];
                const edgeVal = magnitude > threshold ? 255 : 0;
                const finalVal = originalVal > 128 ? 255 : edgeVal;
                
                edgeData[idx] = finalVal;
                edgeData[idx + 1] = finalVal;
                edgeData[idx + 2] = finalVal;
                edgeData[idx + 3] = 255;
            }
        }
        
        // Copy edge data back
        for (let i = 0; i < data.length; i++) {
            data[i] = edgeData[i] || data[i];
        }
        
        // Color detected walls cyan for visibility
        for (let i = 0; i < data.length; i += 4) {
            if (data[i] > 128) {
                data[i] = 0;
                data[i + 1] = 255;
                data[i + 2] = 255;
            }
        }
        
        procCtx.putImageData(imageData, 0, 0);
        
        // Store processed data for apply
        floorPlanImageData = imageData;
    }
    
    /**
     * Apply the floor plan to the simulation
     */
    function applyFloorPlan() {
        if (!floorPlanImage) {
            alert('Please upload an image first.');
            return;
        }
        
        const outputType = document.querySelector('input[name="fpOutputType"]:checked').value;
        const minimapCols = parseInt(document.getElementById('fpMinimapCols').value) || 1;
        const minimapRows = parseInt(document.getElementById('fpMinimapRows').value) || 1;
        const binaryThreshold = parseInt(document.getElementById('fpBinaryThreshold').value);
        const wallDensity = parseInt(document.getElementById('fpWallDensity').value) / 100;
        
        // Enable minimap mode if needed
        if (minimapCols > 1 || minimapRows > 1) {
            if (typeof window.mapModeEnabled === 'undefined' || !window.mapModeEnabled) {
                if (typeof toggleMapMode === 'function') {
                    toggleMapMode();
                }
            }
            // Set minimap dimensions
            window.minimapCols = minimapCols;
            window.minimapRows = minimapRows;
            if (typeof initializePathfinding === 'function') {
                initializePathfinding();
            }
            if (typeof initializeMiniMaps === 'function') {
                initializeMiniMaps();
            }
        }
        
        // Clear existing scene
        if (typeof agents !== 'undefined') agents = [];
        if (typeof walls !== 'undefined') walls = [];
        if (typeof doors !== 'undefined') doors = [];
        if (typeof fires !== 'undefined') {
            for (const fire of fires) {
                if (fire.removeInvisibleWalls) fire.removeInvisibleWalls();
            }
            fires = [];
        }
        if (typeof destinations !== 'undefined') destinations = [];
        if (typeof gridManager !== 'undefined' && gridManager) {
            if (gridManager.clearGridCellWalls) gridManager.clearGridCellWalls();
            if (gridManager.clearGridCellExits) gridManager.clearGridCellExits();
        }
        
        // Get canvas and grid info
        const canvas = document.getElementById('simulationCanvas');
        const canvasW = canvas.width;
        const canvasH = canvas.height;
        const totalW = canvasW * minimapCols;
        const totalH = canvasH * minimapRows;
        
        // Scale image to fit total world size
        const offCanvas = document.createElement('canvas');
        offCanvas.width = totalW;
        offCanvas.height = totalH;
        const offCtx = offCanvas.getContext('2d');
        
        const scale = Math.min(totalW / floorPlanImage.naturalWidth, totalH / floorPlanImage.naturalHeight);
        const drawW = floorPlanImage.naturalWidth * scale;
        const drawH = floorPlanImage.naturalHeight * scale;
        const offsetX = (totalW - drawW) / 2;
        const offsetY = (totalH - drawH) / 2;
        
        offCtx.fillStyle = '#fff';
        offCtx.fillRect(0, 0, totalW, totalH);
        offCtx.drawImage(floorPlanImage, offsetX, offsetY, drawW, drawH);
        
        const imageData = offCtx.getImageData(0, 0, totalW, totalH);
        const data = imageData.data;
        
        // Process image
        for (let i = 0; i < data.length; i += 4) {
            const gray = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
            data[i] = gray < binaryThreshold ? 0 : 255;
        }
        
        if (outputType === 'gridWalls') {
            // Convert to grid walls
            const cellSize = gridManager ? gridManager.cellSize : 10;
            const gridCols = Math.floor(totalW / cellSize);
            const gridRows = Math.floor(totalH / cellSize);
            
            // Store original activeMiniMapIndex
            const originalMapIndex = (typeof window !== 'undefined' && typeof window.activeMiniMapIndex === 'number') 
                ? window.activeMiniMapIndex : 0;
            
            for (let gy = 0; gy < gridRows; gy++) {
                for (let gx = 0; gx < gridCols; gx++) {
                    // Sample pixels in this cell
                    const startX = Math.floor(gx * cellSize);
                    const startY = Math.floor(gy * cellSize);
                    const endX = Math.min(startX + cellSize, totalW);
                    const endY = Math.min(startY + cellSize, totalH);
                    
                    let darkCount = 0;
                    let totalPixels = 0;
                    
                    for (let py = startY; py < endY; py++) {
                        for (let px = startX; px < endX; px++) {
                            const idx = (py * totalW + px) * 4;
                            if (data[idx] < 128) darkCount++;
                            totalPixels++;
                        }
                    }
                    
                    if (totalPixels > 0 && (darkCount / totalPixels) > wallDensity) {
                        if (gridManager && gridManager.setGridCellWall) {
                            // Calculate mapIndex based on cell's world position
                            const worldX = (gx + 0.5) * cellSize;
                            const worldY = (gy + 0.5) * cellSize;
                            const col = Math.floor(worldX / canvasW);
                            const row = Math.floor(worldY / canvasH);
                            const targetMapIndex = col + row * minimapCols;
                            
                            // Temporarily set activeMiniMapIndex
                            if (typeof window !== 'undefined') {
                                window.activeMiniMapIndex = targetMapIndex;
                            }
                            
                            gridManager.setGridCellWall(gx, gy, true);
                        }
                    }
                }
            }
            
            // Restore original activeMiniMapIndex
            if (typeof window !== 'undefined') {
                window.activeMiniMapIndex = originalMapIndex;
            }
        } else {
            // Convert to freeform walls using line detection
            const lines = detectLines(data, totalW, totalH, binaryThreshold);
            
            // Store original activeMiniMapIndex
            const originalMapIndex = (typeof window !== 'undefined' && typeof window.activeMiniMapIndex === 'number') 
                ? window.activeMiniMapIndex : 0;
            
            lines.forEach(line => {
                if (typeof Wall !== 'undefined') {
                    // Calculate mapIndex based on wall midpoint
                    const midX = (line.x1 + line.x2) / 2;
                    const midY = (line.y1 + line.y2) / 2;
                    const col = Math.floor(midX / canvasW);
                    const row = Math.floor(midY / canvasH);
                    const targetMapIndex = col + row * minimapCols;
                    
                    // Temporarily set activeMiniMapIndex
                    if (typeof window !== 'undefined') {
                        window.activeMiniMapIndex = targetMapIndex;
                    }
                    
                    walls.push(new Wall(line.x1, line.y1, line.x2, line.y2));
                }
            });
            
            // Restore original activeMiniMapIndex
            if (typeof window !== 'undefined') {
                window.activeMiniMapIndex = originalMapIndex;
            }
        }
        
        // Update simulation
        if (typeof updatePathfinding === 'function') updatePathfinding();
        if (typeof render === 'function') render();
        if (typeof updateUI === 'function') updateUI();
        
        // Close popup
        document.getElementById('floorPlanPopup').style.display = 'none';
        document.getElementById('floorPlanPopupOverlay').style.display = 'none';
    }
    
    /**
     * Simple line detection using run-length encoding
     */
    function detectLines(data, width, height, threshold) {
        const lines = [];
        const minLength = parseInt(document.getElementById('fpMinLineLength')?.value || 30);
        
        // Horizontal line detection
        for (let y = 0; y < height; y += 2) {
            let startX = -1;
            for (let x = 0; x < width; x++) {
                const idx = (y * width + x) * 4;
                const isDark = data[idx] < 128;
                
                if (isDark && startX === -1) {
                    startX = x;
                } else if (!isDark && startX !== -1) {
                    if (x - startX >= minLength) {
                        lines.push({ x1: startX, y1: y, x2: x, y2: y });
                    }
                    startX = -1;
                }
            }
            if (startX !== -1 && width - startX >= minLength) {
                lines.push({ x1: startX, y1: y, x2: width, y2: y });
            }
        }
        
        // Vertical line detection
        for (let x = 0; x < width; x += 2) {
            let startY = -1;
            for (let y = 0; y < height; y++) {
                const idx = (y * width + x) * 4;
                const isDark = data[idx] < 128;
                
                if (isDark && startY === -1) {
                    startY = y;
                } else if (!isDark && startY !== -1) {
                    if (y - startY >= minLength) {
                        lines.push({ x1: x, y1: startY, x2: x, y2: y });
                    }
                    startY = -1;
                }
            }
            if (startY !== -1 && height - startY >= minLength) {
                lines.push({ x1: x, y1: startY, x2: x, y2: height });
            }
        }
        
        return lines;
    }
    
    // =========================================================================
    // OSM IMPORT
    // =========================================================================
    
    let osmMap = null;
    let osmDrawnItems = null;
    let osmBounds = null;
    
    /**
     * Initialize OSM import popup and handlers
     */
    function initOSMImport() {
        const btn = document.getElementById('importOSMBtn');
        const popup = document.getElementById('osmPopup');
        const overlay = document.getElementById('osmPopupOverlay');
        const closeBtn = document.getElementById('closeOSMPopup');
        const cancelBtn = document.getElementById('osmCancelBtn');
        const applyBtn = document.getElementById('osmApplyBtn');
        
        if (!btn || !popup) return;
        
        // Open popup
        btn.addEventListener('click', () => {
            popup.style.display = 'block';
            overlay.style.display = 'block';
            
            // Initialize map after popup is visible
            setTimeout(() => {
                if (!osmMap) {
                    initOSMMap();
                } else {
                    osmMap.invalidateSize();
                }
            }, 100);
        });
        
        // Close popup
        const closePopup = () => {
            popup.style.display = 'none';
            overlay.style.display = 'none';
            osmBounds = null;
            if (osmDrawnItems) {
                osmDrawnItems.clearLayers();
            }
            document.getElementById('osmCoordsDisplay').textContent = 'No area selected. Draw a rectangle on the map.';
            document.getElementById('osmApplyBtn').disabled = true;
        };
        
        closeBtn.addEventListener('click', closePopup);
        cancelBtn.addEventListener('click', closePopup);
        overlay.addEventListener('click', closePopup);
        
        // Lane spacing slider
        const laneSlider = document.getElementById('osmLaneSpacing');
        const laneValue = document.getElementById('osmLaneSpacingValue');
        if (laneSlider && laneValue) {
            laneSlider.addEventListener('input', () => {
                laneValue.textContent = laneSlider.value + ' cells';
            });
        }
        
        // Simplification slider
        const simpSlider = document.getElementById('osmSimplification');
        const simpValue = document.getElementById('osmSimplificationValue');
        if (simpSlider && simpValue) {
            simpSlider.addEventListener('input', () => {
                simpValue.textContent = simpSlider.value + ' px';
            });
        }
        
        // Apply button
        applyBtn.addEventListener('click', applyOSMData);
    }
    
    /**
     * Initialize the Leaflet map with drawing controls
     */
    function initOSMMap() {
        const container = document.getElementById('osmMapContainer');
        if (!container) return;
        
        // Create map centered on a default location
        osmMap = L.map('osmMapContainer').setView([21.4225, 39.8262], 15); // Default to Mecca area
        
        L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
            maxZoom: 19,
            attribution: '© OpenStreetMap contributors'
        }).addTo(osmMap);
        
        // Add drawing layer
        osmDrawnItems = new L.FeatureGroup().addTo(osmMap);
        
        // Add drawing controls (rectangle only)
        const drawControl = new L.Control.Draw({
            draw: {
                polyline: false,
                polygon: false,
                circle: false,
                marker: false,
                circlemarker: false,
                rectangle: {
                    shapeOptions: {
                        color: '#00ffff',
                        weight: 2,
                        fillOpacity: 0.2
                    }
                }
            },
            edit: {
                featureGroup: osmDrawnItems
            }
        });
        osmMap.addControl(drawControl);
        
        // Handle rectangle creation
        osmMap.on(L.Draw.Event.CREATED, (event) => {
            osmDrawnItems.clearLayers();
            osmDrawnItems.addLayer(event.layer);
            
            osmBounds = event.layer.getBounds();
            updateOSMBoundsDisplay();
        });
        
        // Handle rectangle edit
        osmMap.on(L.Draw.Event.EDITED, () => {
            const layers = osmDrawnItems.getLayers();
            if (layers.length > 0) {
                osmBounds = layers[0].getBounds();
                updateOSMBoundsDisplay();
            }
        });
        
        // Handle rectangle delete
        osmMap.on(L.Draw.Event.DELETED, () => {
            osmBounds = null;
            document.getElementById('osmCoordsDisplay').textContent = 'No area selected. Draw a rectangle on the map.';
            document.getElementById('osmApplyBtn').disabled = true;
        });
    }
    
    /**
     * Update the bounds display and recommendations
     */
    function updateOSMBoundsDisplay() {
        if (!osmBounds) return;
        
        const display = document.getElementById('osmCoordsDisplay');
        display.innerHTML = `
            North: ${osmBounds.getNorth().toFixed(6)}, South: ${osmBounds.getSouth().toFixed(6)}<br>
            East: ${osmBounds.getEast().toFixed(6)}, West: ${osmBounds.getWest().toFixed(6)}
        `;
        
        // Calculate approximate size in meters
        const latDiff = osmBounds.getNorth() - osmBounds.getSouth();
        const lonDiff = osmBounds.getEast() - osmBounds.getWest();
        const metersPerDegLat = 111320;
        const metersPerDegLon = 111320 * Math.cos((osmBounds.getNorth() + osmBounds.getSouth()) / 2 * Math.PI / 180);
        const heightM = latDiff * metersPerDegLat;
        const widthM = lonDiff * metersPerDegLon;
        
        // Recommend canvas size (assume 1 pixel = ~0.5 meters for good detail)
        const canvas = document.getElementById('simulationCanvas');
        const canvasW = canvas ? canvas.width : 960;
        const canvasH = canvas ? canvas.height : 540;
        const pixelsPerMeter = 2;
        
        const neededW = widthM * pixelsPerMeter;
        const neededH = heightM * pixelsPerMeter;
        
        const recommendedCols = Math.max(1, Math.ceil(neededW / canvasW));
        const recommendedRows = Math.max(1, Math.ceil(neededH / canvasH));
        
        const recBox = document.getElementById('osmRecommendation');
        const recText = document.getElementById('osmRecText');
        if (recBox && recText) {
            recBox.style.display = 'block';
            recText.innerHTML = `Area: ~${widthM.toFixed(0)}m × ${heightM.toFixed(0)}m<br>
                Recommended: ${recommendedCols}×${recommendedRows} canvases`;
            
            document.getElementById('osmMinimapCols').value = recommendedCols;
            document.getElementById('osmMinimapRows').value = recommendedRows;
        }
        
        document.getElementById('osmApplyBtn').disabled = false;
    }
    
    /**
     * Fetch and apply OSM data
     */
    async function applyOSMData() {
        if (!osmBounds) {
            alert('Please select an area on the map first.');
            return;
        }
        
        const applyBtn = document.getElementById('osmApplyBtn');
        applyBtn.disabled = true;
        applyBtn.textContent = 'Fetching data...';
        
        try {
            const importRoads = document.getElementById('osmImportRoads').checked;
            const importBuildings = document.getElementById('osmImportBuildings').checked;
            const laneSpacing = parseInt(document.getElementById('osmLaneSpacing').value) || 3;
            const minimapCols = parseInt(document.getElementById('osmMinimapCols').value) || 2;
            const minimapRows = parseInt(document.getElementById('osmMinimapRows').value) || 2;
            
            // Build Overpass query
            let query = `[out:json][timeout:30][bbox:${osmBounds.getSouth()},${osmBounds.getWest()},${osmBounds.getNorth()},${osmBounds.getEast()}];(`;
            
            if (importRoads) {
                query += 'way[highway~"^(primary|secondary|tertiary|residential|unclassified|service)$"];';
            }
            if (importBuildings) {
                query += 'way[building];relation[building][type=multipolygon];';
            }
            
            query += ');out body geom;';
            
            // Fetch data from Overpass API
            const response = await fetch('https://overpass-api.de/api/interpreter', {
                method: 'POST',
                body: 'data=' + encodeURIComponent(query)
            });
            
            if (!response.ok) {
                throw new Error(`Overpass API error: ${response.status}`);
            }
            
            const osmData = await response.json();
            
            applyBtn.textContent = 'Processing...';
            
            // Enable minimap mode if needed
            if (minimapCols > 1 || minimapRows > 1) {
                if (typeof window.mapModeEnabled === 'undefined' || !window.mapModeEnabled) {
                    if (typeof toggleMapMode === 'function') {
                        toggleMapMode();
                    }
                }
                window.minimapCols = minimapCols;
                window.minimapRows = minimapRows;
                if (typeof initializePathfinding === 'function') {
                    initializePathfinding();
                }
                if (typeof initializeMiniMaps === 'function') {
                    initializeMiniMaps();
                }
            }
            
            // Clear existing scene
            if (typeof agents !== 'undefined') agents = [];
            if (typeof walls !== 'undefined') walls = [];
            if (typeof doors !== 'undefined') doors = [];
            if (typeof fires !== 'undefined') {
                for (const fire of fires) {
                    if (fire.removeInvisibleWalls) fire.removeInvisibleWalls();
                }
                fires = [];
            }
            if (typeof destinations !== 'undefined') destinations = [];
            if (typeof roads !== 'undefined') roads = [];
            if (typeof vehicles !== 'undefined') vehicles = [];
            if (typeof gridManager !== 'undefined' && gridManager) {
                if (gridManager.clearGridCellWalls) gridManager.clearGridCellWalls();
                if (gridManager.clearGridCellExits) gridManager.clearGridCellExits();
            }
            
            // Calculate coordinate conversion
            const canvas = document.getElementById('simulationCanvas');
            const canvasW = canvas.width;
            const canvasH = canvas.height;
            const totalW = canvasW * minimapCols;
            const totalH = canvasH * minimapRows;
            
            const lonMin = osmBounds.getWest();
            const lonMax = osmBounds.getEast();
            const latMin = osmBounds.getSouth();
            const latMax = osmBounds.getNorth();
            
            const geoToCanvas = (lon, lat) => {
                const x = ((lon - lonMin) / (lonMax - lonMin)) * totalW;
                const y = ((latMax - lat) / (latMax - latMin)) * totalH; // Invert Y
                return { x, y };
            };
            
            // Get simplification tolerance
            const simplificationTolerance = parseInt(document.getElementById('osmSimplification')?.value) || 15;
            
            // Process roads as curved vehicle paths
            if (importRoads) {
                const roadElements = osmData.elements.filter(el => 
                    el.type === 'way' && el.tags && el.tags.highway && el.geometry
                );
                
                const cellSize = gridManager ? gridManager.cellSize : 10;
                const laneOffset = laneSpacing * cellSize;
                
                // Use the new curved path system
                if (typeof importOSMRoadsAsCurvedPaths === 'function') {
                    importOSMRoadsAsCurvedPaths(roadElements, geoToCanvas, {
                        simplificationTolerance: simplificationTolerance,
                        laneSpacing: laneOffset,
                        connectionThreshold: laneOffset * 2 + 30, // Must be > 2x lane offset for junctions
                        nodeSnapDistance: 25  // Snap nodes within 25px
                    });
                    
                    // Spawn some initial vehicles
                    const numVehicles = Math.min(20, Math.floor(window.curvedPaths.length / 2));
                    for (let i = 0; i < numVehicles; i++) {
                        spawnCurvedVehicle();
                    }
                }
            }
            
            // Process buildings as grid walls
            if (importBuildings) {
                const buildingElements = osmData.elements.filter(el => 
                    el.type === 'way' && el.tags && el.tags.building && el.geometry
                );
                
                buildingElements.forEach(building => {
                    const points = building.geometry.map(pt => geoToCanvas(pt.lon, pt.lat));
                    
                    // Rasterize polygon to grid cells with correct mapIndex
                    if (gridManager) {
                        rasterizePolygonToGrid(points, gridManager, canvasW, canvasH, minimapCols);
                    }
                });
            }
            
            // Update simulation
            if (typeof updatePathfinding === 'function') updatePathfinding();
            if (typeof render === 'function') render();
            if (typeof updateUI === 'function') updateUI();
            
            // Close popup
            document.getElementById('osmPopup').style.display = 'none';
            document.getElementById('osmPopupOverlay').style.display = 'none';
            
        } catch (error) {
            console.error('OSM import error:', error);
            alert('Error fetching OSM data: ' + error.message);
        } finally {
            applyBtn.disabled = false;
            applyBtn.textContent = 'Apply to Simulation';
        }
    }
    
    /**
     * Safely create a vehicle path with correct mapIndex based on world coordinates
     */
    function createVehiclePathSafe(x1, y1, x2, y2, canvasW, canvasH, minimapCols) {
        // Calculate mapIndex based on the midpoint of the path
        const midX = (x1 + x2) / 2;
        const midY = (y1 + y2) / 2;
        const col = Math.floor(midX / canvasW);
        const row = Math.floor(midY / canvasH);
        const targetMapIndex = col + row * minimapCols;
        
        // Store the original activeMiniMapIndex
        const originalMapIndex = (typeof window !== 'undefined' && typeof window.activeMiniMapIndex === 'number') 
            ? window.activeMiniMapIndex : 0;
        
        // Temporarily set activeMiniMapIndex to the target
        if (typeof window !== 'undefined') {
            window.activeMiniMapIndex = targetMapIndex;
        }
        
        if (typeof createVehiclePath === 'function') {
            const path = createVehiclePath(x1, y1, x2, y2);
            // Also explicitly set mapIndex on the last added road in case createVehiclePath doesn't return it
            if (typeof roads !== 'undefined' && Array.isArray(roads) && roads.length > 0) {
                const lastRoad = roads[roads.length - 1];
                if (lastRoad && lastRoad.isVehiclePath) {
                    lastRoad.mapIndex = targetMapIndex;
                }
            }
        } else if (typeof roads !== 'undefined' && Array.isArray(roads)) {
            // Fallback: create road object directly
            roads.push({
                start: { x: x1, y: y1 },
                end: { x: x2, y: y2 },
                isVehiclePath: true,
                mapIndex: targetMapIndex
            });
        }
        
        // Restore the original activeMiniMapIndex
        if (typeof window !== 'undefined') {
            window.activeMiniMapIndex = originalMapIndex;
        }
    }
    
    /**
     * Rasterize a polygon to grid cells with correct mapIndex
     */
    function rasterizePolygonToGrid(points, gridManager, canvasW, canvasH, minimapCols) {
        if (!points || points.length < 3) return;
        
        // Find bounding box
        let minX = Infinity, maxX = -Infinity;
        let minY = Infinity, maxY = -Infinity;
        points.forEach(p => {
            minX = Math.min(minX, p.x);
            maxX = Math.max(maxX, p.x);
            minY = Math.min(minY, p.y);
            maxY = Math.max(maxY, p.y);
        });
        
        const cellSize = gridManager.cellSize || 10;
        const startGX = Math.floor(minX / cellSize);
        const endGX = Math.ceil(maxX / cellSize);
        const startGY = Math.floor(minY / cellSize);
        const endGY = Math.ceil(maxY / cellSize);
        
        // Store original activeMiniMapIndex
        const originalMapIndex = (typeof window !== 'undefined' && typeof window.activeMiniMapIndex === 'number') 
            ? window.activeMiniMapIndex : 0;
        
        // Check each cell in bounding box
        for (let gy = startGY; gy <= endGY; gy++) {
            for (let gx = startGX; gx <= endGX; gx++) {
                const cx = (gx + 0.5) * cellSize;
                const cy = (gy + 0.5) * cellSize;
                
                if (pointInPolygon(cx, cy, points)) {
                    // Calculate mapIndex for this cell based on world position
                    const col = Math.floor(cx / canvasW);
                    const row = Math.floor(cy / canvasH);
                    const targetMapIndex = col + row * minimapCols;
                    
                    // Temporarily set activeMiniMapIndex
                    if (typeof window !== 'undefined') {
                        window.activeMiniMapIndex = targetMapIndex;
                    }
                    
                    if (gridManager.setGridCellWall) {
                        gridManager.setGridCellWall(gx, gy, true);
                    }
                }
            }
        }
        
        // Restore original activeMiniMapIndex
        if (typeof window !== 'undefined') {
            window.activeMiniMapIndex = originalMapIndex;
        }
    }
    
    /**
     * Point-in-polygon test using ray casting
     */
    function pointInPolygon(x, y, polygon) {
        let inside = false;
        for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
            const xi = polygon[i].x, yi = polygon[i].y;
            const xj = polygon[j].x, yj = polygon[j].y;
            
            if (((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / (yj - yi) + xi)) {
                inside = !inside;
            }
        }
        return inside;
    }
    
    /**
     * Douglas-Peucker line simplification algorithm
     * Reduces the number of points in a polyline while preserving shape
     * @param {Array} points - Array of {x, y} points
     * @param {number} tolerance - Maximum distance for point removal
     * @returns {Array} Simplified array of points
     */
    function douglasPeucker(points, tolerance) {
        if (points.length <= 2) return points;
        
        // Find the point with maximum distance from the line between first and last
        let maxDist = 0;
        let maxIndex = 0;
        const first = points[0];
        const last = points[points.length - 1];
        
        for (let i = 1; i < points.length - 1; i++) {
            const dist = perpendicularDistance(points[i], first, last);
            if (dist > maxDist) {
                maxDist = dist;
                maxIndex = i;
            }
        }
        
        // If max distance is greater than tolerance, recursively simplify
        if (maxDist > tolerance) {
            // Recursive call on two halves
            const left = douglasPeucker(points.slice(0, maxIndex + 1), tolerance);
            const right = douglasPeucker(points.slice(maxIndex), tolerance);
            
            // Combine results (avoid duplicating the middle point)
            return left.slice(0, -1).concat(right);
        } else {
            // All points between first and last can be removed
            return [first, last];
        }
    }
    
    /**
     * Calculate perpendicular distance from a point to a line
     */
    function perpendicularDistance(point, lineStart, lineEnd) {
        const dx = lineEnd.x - lineStart.x;
        const dy = lineEnd.y - lineStart.y;
        const lineLengthSq = dx * dx + dy * dy;
        
        if (lineLengthSq === 0) {
            // Line is a point
            return Math.hypot(point.x - lineStart.x, point.y - lineStart.y);
        }
        
        // Calculate perpendicular distance using cross product
        const t = ((point.x - lineStart.x) * dx + (point.y - lineStart.y) * dy) / lineLengthSq;
        
        if (t < 0) {
            return Math.hypot(point.x - lineStart.x, point.y - lineStart.y);
        } else if (t > 1) {
            return Math.hypot(point.x - lineEnd.x, point.y - lineEnd.y);
        }
        
        const nearestX = lineStart.x + t * dx;
        const nearestY = lineStart.y + t * dy;
        return Math.hypot(point.x - nearestX, point.y - nearestY);
    }
    
    /**
     * Auto-link vehicle paths at junction points
     * Finds paths whose endpoints are close together and links them
     */
    function autoLinkVehiclePaths() {
        if (typeof roads === 'undefined' || !Array.isArray(roads)) return;
        
        const linkThreshold = 30; // Pixels - distance within which to link paths
        
        // Only process vehicle paths
        const vehiclePaths = roads.filter(r => r && r.isVehiclePath);
        
        for (let i = 0; i < vehiclePaths.length; i++) {
            const pathA = vehiclePaths[i];
            if (!pathA || !pathA.end) continue;
            
            // Skip if already linked
            if (pathA.nextRoad !== null && pathA.nextRoad !== undefined) continue;
            
            // Find the closest path whose start is near this path's end
            let closestPath = null;
            let closestDist = linkThreshold;
            let closestIndex = -1;
            
            for (let j = 0; j < roads.length; j++) {
                const pathB = roads[j];
                if (!pathB || !pathB.isVehiclePath || !pathB.start) continue;
                if (pathA === pathB) continue;
                
                const dist = Math.hypot(pathA.end.x - pathB.start.x, pathA.end.y - pathB.start.y);
                if (dist < closestDist) {
                    closestDist = dist;
                    closestPath = pathB;
                    closestIndex = j;
                }
            }
            
            // Link if found
            if (closestPath && closestIndex >= 0) {
                pathA.nextRoad = closestIndex;
                // Optionally snap endpoints together
                if (closestDist > 0 && closestDist < linkThreshold) {
                    // Average the positions for smooth connection
                    const midX = (pathA.end.x + closestPath.start.x) / 2;
                    const midY = (pathA.end.y + closestPath.start.y) / 2;
                    pathA.end.x = midX;
                    pathA.end.y = midY;
                    closestPath.start.x = midX;
                    closestPath.start.y = midY;
                    
                    // Update node positions if they exist
                    if (pathA.nodes) {
                        pathA.nodes.forEach(node => {
                            if (node.end) {
                                const dx = midX - pathA.end.x;
                                const dy = midY - pathA.end.y;
                                // Nodes are already relative, so just update end points
                            }
                        });
                    }
                }
            }
        }
    }
    
    // =========================================================================
    // INITIALIZATION
    // =========================================================================
    
    // Initialize when DOM is ready
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', () => {
            initFloorPlanImport();
            initOSMImport();
        });
    } else {
        initFloorPlanImport();
        initOSMImport();
    }
    
})();
