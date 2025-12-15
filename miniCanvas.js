/**
 * Mini Canvas for Predefined Objects
 * 
 * This module provides a 33x33 grid canvas popup where users can draw objects
 * including walls and agents (all types) and save them as predefined objects.
 * Features include:
 * - Wall and agent placement via dropdown
 * - Popup-only interface (no inline canvas)
 * - localStorage persistence
 * - JS file download for permanent storage
 * - Agent visuals match main canvas (neon circles with glow)
 */

(function() {
    'use strict';
    
    // Constants
    const GRID_SIZE = 33;
    const CELL_SIZE = 20; // pixels per cell (660/33 = 20)
    const CANVAS_SIZE = GRID_SIZE * CELL_SIZE; // 660px
    const STORAGE_KEY = 'predefinedObjects';
    
    // Cell types
    const CELL_EMPTY = 0;
    const CELL_WALL = 1;
    const CELL_GATE = 2;  // Gate cell
    const CELL_FIRE = 3;  // Fire cell
    // Agent types: 10 + agentType (so type 0 = 10, type 1 = 11, etc.)
    const AGENT_OFFSET = 10;
    
    // Agent colors matching main canvas (from getAgentColor function)
    const AGENT_COLORS = {
        0: '#00BCD4',  // Type 0: Visual Explorer - Cyan
        1: '#B968C7',  // Type 1: Random Explorer - Purple
        2: '#FF9800',  // Type 2: Informed Navigator - Orange
        3: '#FF5722',  // Type 3: Follower - Red-orange
        4: '#9C27B0',  // Type 4: Smart Follower - Purple
        5: '#00FF00',  // Type 5: Hive Mind - Bright green
        6: '#FFFF00',  // Type 6: Flowfield - Yellow
        7: '#00cc99',  // Type 7: Global - Teal
        8: '#ffcc00',  // Type 8: Crosswalk Aware - Gold
        9: '#FFC107',  // Type 9: Realistic Walker - Amber
        10: '#00BFA6', // Type 10: Social Force - Teal
        11: '#E91E63'  // Type 11: RL Agent - Pink
    };
    
    // State
    let zoomCanvas = null;
    let zoomCtx = null;
    let grid = []; // 33x33 grid of cell states
    let isDrawing = false;
    let currentTool = 'wall'; // 'wall', 'erase', 'agent', 'gate', or 'fire'
    let selectedAgentType = null; // Agent type when tool is 'agent'
    let savedObjects = [];
    let placementMode = false;
    let placementObject = null;
    let placementPreviewCanvas = null;
    let placementPreviewCtx = null;
    let placementReady = false;
    
    /**
     * Initialize the mini canvas system
     */
    function init() {
        zoomCanvas = document.getElementById('zoomCanvas');
        if (!zoomCanvas) {
            console.warn('Zoom canvas not found');
            return;
        }
        
        zoomCtx = zoomCanvas.getContext('2d');
        placementPreviewCanvas = document.getElementById('placementPreview');
        if (placementPreviewCanvas) {
            placementPreviewCtx = placementPreviewCanvas.getContext('2d');
        }
        
        // Initialize grid
        resetGrid();
        
        // Load saved objects from localStorage first
        loadObjectsFromStorage();
        
        // Load predefined objects from folder (via manifest)
        loadPredefinedObjects();
        
        // Set up event listeners
        setupEventListeners();
        
        console.log('Mini canvas initialized (33x33 grid, popup only)');
    }
    
    /**
     * Reset the grid to empty
     */
    function resetGrid() {
        grid = [];
        for (let y = 0; y < GRID_SIZE; y++) {
            grid[y] = [];
            for (let x = 0; x < GRID_SIZE; x++) {
                grid[y][x] = CELL_EMPTY;
            }
        }
    }
    
    /**
     * Set up all event listeners
     */
    function setupEventListeners() {
        // Zoom canvas drawing events
        if (zoomCanvas) {
            zoomCanvas.addEventListener('mousedown', onCanvasMouseDown);
            zoomCanvas.addEventListener('mousemove', onCanvasMouseMove);
            zoomCanvas.addEventListener('mouseup', onCanvasMouseUp);
            zoomCanvas.addEventListener('mouseleave', onCanvasMouseUp);
            zoomCanvas.addEventListener('contextmenu', (e) => e.preventDefault());
        }
        
        // Tool buttons
        setupToolButton('zoomToolWall', 'wall');
        setupToolButton('zoomToolGate', 'gate');
        setupToolButton('zoomToolFire', 'fire');
        setupToolButton('zoomToolErase', 'erase');
        
        // Agent dropdown
        const zoomAgentSelect = document.getElementById('zoomAgentSelect');
        if (zoomAgentSelect) {
            zoomAgentSelect.addEventListener('change', (e) => {
                const value = e.target.value;
                if (value !== '') {
                    currentTool = 'agent';
                    selectedAgentType = parseInt(value);
                    updateToolButtons();
                }
            });
        }
        
        // Main buttons (outside popup)
        const zoomBtn = document.getElementById('miniCanvasZoom');
        const objectsBtn = document.getElementById('miniCanvasObjects');
        
        if (zoomBtn) zoomBtn.addEventListener('click', showPopup);
        if (objectsBtn) objectsBtn.addEventListener('click', () => {
            if (typeof window.disableAllTools === 'function') {
                window.disableAllTools();
            }
            showObjectsPopup();
        });
        
        // Popup buttons
        const zoomClose = document.getElementById('zoomCanvasClose');
        const zoomClear = document.getElementById('zoomCanvasClear');
        const zoomCreate = document.getElementById('zoomCanvasCreate');
        const zoomOverlay = document.getElementById('zoomCanvasOverlay');
        
        if (zoomClose) zoomClose.addEventListener('click', hidePopup);
        if (zoomClear) zoomClear.addEventListener('click', () => {
            resetGrid();
            renderCanvas();
        });
        if (zoomCreate) zoomCreate.addEventListener('click', () => {
            if (typeof window.disableAllTools === 'function') {
                window.disableAllTools();
            }
            saveCurrentObject();
        });
        if (zoomOverlay) zoomOverlay.addEventListener('click', (e) => {
            if (e.target === zoomOverlay) hidePopup();
        });
        
        // Objects popup events
        const popupClose = document.getElementById('objectsPopupClose');
        const overlay = document.getElementById('objectsOverlay');
        
        if (popupClose) popupClose.addEventListener('click', hideObjectsPopup);
        if (overlay) overlay.addEventListener('click', hideObjectsPopup);
        
        // Placement events (on document)
        document.addEventListener('mousemove', onPlacementMouseMove);
        document.addEventListener('mousedown', onPlacementMouseDown);
        document.addEventListener('contextmenu', onPlacementRightClick);
        document.addEventListener('keydown', onPlacementKeyDown);
    }
    
    /**
     * Set up a tool button
     */
    function setupToolButton(btnId, toolName) {
        const btn = document.getElementById(btnId);
        if (!btn) return;
        
        btn.addEventListener('click', () => {
            currentTool = toolName;
            selectedAgentType = null;
            updateToolButtons();
            // Clear agent dropdown
            const zoomSelect = document.getElementById('zoomAgentSelect');
            if (zoomSelect) zoomSelect.value = '';
        });
    }
    
    /**
     * Update tool button active states
     */
    function updateToolButtons() {
        const wallBtn = document.getElementById('zoomToolWall');
        const eraseBtn = document.getElementById('zoomToolErase');
        const gateBtn = document.getElementById('zoomToolGate');
        const fireBtn = document.getElementById('zoomToolFire');
        
        if (wallBtn) {
            if (currentTool === 'wall') {
                wallBtn.classList.add('active');
            } else {
                wallBtn.classList.remove('active');
            }
        }
        
        if (eraseBtn) {
            if (currentTool === 'erase') {
                eraseBtn.classList.add('active');
            } else {
                eraseBtn.classList.remove('active');
            }
        }
        
        if (gateBtn) {
            if (currentTool === 'gate') {
                gateBtn.classList.add('active');
            } else {
                gateBtn.classList.remove('active');
            }
        }
        
        if (fireBtn) {
            if (currentTool === 'fire') {
                fireBtn.classList.add('active');
            } else {
                fireBtn.classList.remove('active');
            }
        }
    }
    
    /**
     * Get cell value based on current tool
     */
    function getCellValueForTool() {
        switch (currentTool) {
            case 'wall': return CELL_WALL;
            case 'gate': return CELL_GATE;
            case 'fire': return CELL_FIRE;
            case 'agent': return AGENT_OFFSET + (selectedAgentType || 0);
            case 'erase': return CELL_EMPTY;
            default: return CELL_WALL;
        }
    }
    
    /**
     * Get cell coordinates from mouse position
     */
    function getCellFromMouse(e) {
        const rect = zoomCanvas.getBoundingClientRect();
        const x = Math.floor((e.clientX - rect.left) / CELL_SIZE);
        const y = Math.floor((e.clientY - rect.top) / CELL_SIZE);
        return { 
            x: Math.max(0, Math.min(GRID_SIZE - 1, x)), 
            y: Math.max(0, Math.min(GRID_SIZE - 1, y)) 
        };
    }
    
    /**
     * Handle mouse down on canvas
     */
    function onCanvasMouseDown(e) {
        e.preventDefault();
        isDrawing = true;
        
        const cell = getCellFromMouse(e);
        if (e.button === 2) {
            grid[cell.y][cell.x] = CELL_EMPTY;
        } else {
            grid[cell.y][cell.x] = getCellValueForTool();
        }
        renderCanvas();
    }
    
    /**
     * Handle mouse move on canvas
     */
    function onCanvasMouseMove(e) {
        if (!isDrawing) return;
        
        const cell = getCellFromMouse(e);
        if (e.buttons === 2) {
            grid[cell.y][cell.x] = CELL_EMPTY;
        } else {
            grid[cell.y][cell.x] = getCellValueForTool();
        }
        renderCanvas();
    }
    
    /**
     * Handle mouse up on canvas
     */
    function onCanvasMouseUp(e) {
        isDrawing = false;
    }
    
    /**
     * Render the canvas
     */
    function renderCanvas() {
        if (!zoomCtx) return;
        renderGridToCanvas(zoomCtx, CANVAS_SIZE, CANVAS_SIZE, CELL_SIZE);
    }
    
    /**
     * Render grid to any canvas with main canvas style agents
     */
    function renderGridToCanvas(ctx, width, height, cellSize) {
        // Clear
        ctx.fillStyle = '#0a0a0a';
        ctx.fillRect(0, 0, width, height);
        
        const centerIndex = Math.floor(GRID_SIZE / 2); // 16 for 33x33 grid
        
        // Draw grid lines
        ctx.strokeStyle = 'rgba(0, 255, 255, 0.15)';
        ctx.lineWidth = 0.5;
        
        for (let i = 0; i <= GRID_SIZE; i++) {
            ctx.beginPath();
            ctx.moveTo(i * cellSize, 0);
            ctx.lineTo(i * cellSize, height);
            ctx.stroke();
            
            ctx.beginPath();
            ctx.moveTo(0, i * cellSize);
            ctx.lineTo(width, i * cellSize);
            ctx.stroke();
        }
        
        // Draw center axes (more pronounced)
        const centerPos = (centerIndex + 0.5) * cellSize;
        
        // Vertical center axis
        ctx.strokeStyle = 'rgba(255, 255, 0, 0.5)';
        ctx.lineWidth = 2;
        ctx.setLineDash([8, 4]);
        ctx.beginPath();
        ctx.moveTo(centerPos, 0);
        ctx.lineTo(centerPos, height);
        ctx.stroke();
        
        // Horizontal center axis
        ctx.beginPath();
        ctx.moveTo(0, centerPos);
        ctx.lineTo(width, centerPos);
        ctx.stroke();
        
        ctx.setLineDash([]);
        
        // Draw origin marker (crosshair at center)
        ctx.strokeStyle = 'rgba(255, 255, 0, 0.8)';
        ctx.lineWidth = 2;
        const markerSize = cellSize * 0.4;
        
        // Horizontal line of crosshair
        ctx.beginPath();
        ctx.moveTo(centerPos - markerSize, centerPos);
        ctx.lineTo(centerPos + markerSize, centerPos);
        ctx.stroke();
        
        // Vertical line of crosshair
        ctx.beginPath();
        ctx.moveTo(centerPos, centerPos - markerSize);
        ctx.lineTo(centerPos, centerPos + markerSize);
        ctx.stroke();
        
        // Small circle at origin
        ctx.beginPath();
        ctx.arc(centerPos, centerPos, 3, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(255, 255, 0, 0.8)';
        ctx.fill();
        
        // Draw cells
        for (let y = 0; y < GRID_SIZE; y++) {
            for (let x = 0; x < GRID_SIZE; x++) {
                const cell = grid[y][x];
                if (cell === CELL_EMPTY) continue;
                
                const px = x * cellSize;
                const py = y * cellSize;
                const margin = Math.max(1, cellSize * 0.1);
                
                if (cell === CELL_WALL) {
                    // Draw wall as white square
                    ctx.fillStyle = '#ffffff';
                    ctx.fillRect(px + margin, py + margin, cellSize - margin * 2, cellSize - margin * 2);
                } else if (cell === CELL_GATE) {
                    // Draw gate as green square with border
                    ctx.fillStyle = '#00FF00';
                    ctx.fillRect(px + margin, py + margin, cellSize - margin * 2, cellSize - margin * 2);
                    ctx.strokeStyle = '#00AA00';
                    ctx.lineWidth = 2;
                    ctx.strokeRect(px + margin, py + margin, cellSize - margin * 2, cellSize - margin * 2);
                } else if (cell === CELL_FIRE) {
                    // Draw fire as orange/red circle with glow
                    const centerX = px + cellSize / 2;
                    const centerY = py + cellSize / 2;
                    const radius = (cellSize / 2) - margin;
                    
                    ctx.save();
                    ctx.fillStyle = '#FF4500';
                    ctx.shadowColor = '#FF6600';
                    ctx.shadowBlur = cellSize * 0.4;
                    ctx.beginPath();
                    ctx.arc(centerX, centerY, radius, 0, Math.PI * 2);
                    ctx.fill();
                    
                    // Inner yellow core
                    ctx.fillStyle = '#FFD700';
                    ctx.shadowBlur = 0;
                    ctx.beginPath();
                    ctx.arc(centerX, centerY, radius * 0.5, 0, Math.PI * 2);
                    ctx.fill();
                    ctx.restore();
                } else if (cell >= AGENT_OFFSET) {
                    // Draw agent with neon style matching main canvas
                    const agentType = cell - AGENT_OFFSET;
                    const color = AGENT_COLORS[agentType] || '#ffffff';
                    const centerX = px + cellSize / 2;
                    const centerY = py + cellSize / 2;
                    const radius = (cellSize / 2) - margin - 1;
                    
                    ctx.save();
                    
                    // Outer glow
                    ctx.strokeStyle = color;
                    ctx.lineWidth = Math.max(1, cellSize * 0.1);
                    ctx.shadowColor = color;
                    ctx.shadowBlur = cellSize * 0.3;
                    ctx.beginPath();
                    ctx.arc(centerX, centerY, radius, 0, Math.PI * 2);
                    ctx.stroke();
                    
                    // Inner stroke
                    ctx.shadowBlur = cellSize * 0.15;
                    ctx.lineWidth = Math.max(0.5, cellSize * 0.05);
                    ctx.stroke();
                    
                    // Draw type number
                    if (cellSize >= 15) {
                        ctx.shadowBlur = 0;
                        ctx.fillStyle = color;
                        ctx.font = `bold ${Math.floor(cellSize * 0.4)}px Arial`;
                        ctx.textAlign = 'center';
                        ctx.textBaseline = 'middle';
                        ctx.fillText(agentType.toString(), centerX, centerY);
                    }
                    
                    ctx.restore();
                }
            }
        }
    }
    
    /**
     * Show the popup
     */
    function showPopup() {
        const overlay = document.getElementById('zoomCanvasOverlay');
        if (overlay) {
            overlay.style.display = 'flex';
            updateToolButtons();
            renderCanvas();
        }
    }
    
    /**
     * Hide the popup
     */
    function hidePopup() {
        const overlay = document.getElementById('zoomCanvasOverlay');
        if (overlay) {
            overlay.style.display = 'none';
        }
    }
    
    /**
     * Save the current canvas content as a predefined object
     */
    function saveCurrentObject() {
        // Check if there's anything drawn
        let hasContent = false;
        for (let y = 0; y < GRID_SIZE; y++) {
            for (let x = 0; x < GRID_SIZE; x++) {
                if (grid[y][x] !== CELL_EMPTY) {
                    hasContent = true;
                    break;
                }
            }
            if (hasContent) break;
        }
        
        if (!hasContent) {
            return; // Nothing to save
        }
        
        // Prompt for object name
        const name = prompt('Enter a name for this object:', `Object_${savedObjects.length + 1}`);
        if (!name) return;
        
        // Sanitize name for filename
        const safeName = name.replace(/[^a-zA-Z0-9_-]/g, '_');
        
        // Create object data
        const obj = {
            id: Date.now(),
            name: name,
            fileName: safeName,
            grid: JSON.parse(JSON.stringify(grid)), // Deep copy
            gridSize: GRID_SIZE,
            createdAt: new Date().toISOString(),
            isUserCreated: true
        };
        
        // Add to saved objects
        savedObjects.push(obj);
        
        // Save to localStorage
        saveObjectsToStorage();
        
        // Generate and download JS file
        downloadObjectAsJS(obj);
        
        // Clear canvas
        resetGrid();
        renderCanvas();
        
        // Hide popup
        hidePopup();
    }
    
    /**
     * Generate JS file content for an object
     */
    function generateObjectJS(obj) {
        const gridData = JSON.stringify(obj.grid);
        return `/**
 * Predefined Object: ${obj.name}
 * Created: ${obj.createdAt}
 * Grid Size: ${obj.gridSize}x${obj.gridSize}
 * 
 * This file defines a ${obj.gridSize}x${obj.gridSize} grid object that can be placed on the main canvas.
 * Grid values: 0 = empty, 1 = wall, 10+ = agent types (10 = type 0, 11 = type 1, etc.)
 */

(function() {
    if (typeof window.predefinedObjectsList === 'undefined') {
        window.predefinedObjectsList = [];
    }
    
    window.predefinedObjectsList.push({
        id: ${obj.id},
        name: "${obj.name}",
        fileName: "${obj.fileName}",
        gridSize: ${obj.gridSize},
        grid: ${gridData},
        createdAt: "${obj.createdAt}"
    });
})();
`;
    }
    
    /**
     * Download an object as a JS file
     */
    function downloadObjectAsJS(obj) {
        const content = generateObjectJS(obj);
        const blob = new Blob([content], { type: 'application/javascript' });
        const url = URL.createObjectURL(blob);
        
        const a = document.createElement('a');
        a.href = url;
        a.download = `${obj.fileName}.js`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
    }
    
    /**
     * Save user-created objects to localStorage
     */
    function saveObjectsToStorage() {
        try {
            const userObjects = savedObjects.filter(obj => obj.isUserCreated);
            localStorage.setItem(STORAGE_KEY, JSON.stringify(userObjects));
        } catch (e) {
            console.error('Failed to save objects to localStorage:', e);
        }
    }
    
    /**
     * Load user-created objects from localStorage
     */
    function loadObjectsFromStorage() {
        try {
            const data = localStorage.getItem(STORAGE_KEY);
            if (data) {
                const userObjects = JSON.parse(data);
                userObjects.forEach(obj => {
                    obj.isUserCreated = true;
                    // Handle old 16x16 objects
                    if (!obj.gridSize) obj.gridSize = 16;
                    savedObjects.push(obj);
                });
            }
        } catch (e) {
            console.error('Failed to load objects from localStorage:', e);
        }
    }
    
    /**
     * Load predefined objects from the predefined_objects folder
     */
    function loadPredefinedObjects() {
        if (typeof window.predefinedObjectsList !== 'undefined' && 
            Array.isArray(window.predefinedObjectsList)) {
            window.predefinedObjectsList.forEach(obj => {
                const exists = savedObjects.some(o => o.id === obj.id);
                if (!exists) {
                    obj.isUserCreated = false;
                    // Handle old 16x16 objects
                    if (!obj.gridSize) obj.gridSize = 16;
                    savedObjects.push(obj);
                }
            });
            console.log(`Loaded ${window.predefinedObjectsList.length} predefined objects`);
        }
    }
    
    /**
     * Show the objects popup
     */
    function showObjectsPopup() {
        const popup = document.getElementById('objectsPopup');
        const overlay = document.getElementById('objectsOverlay');
        const gridEl = document.getElementById('objectsGrid');
        
        if (!popup || !overlay || !gridEl) return;
        
        gridEl.innerHTML = '';
        
        if (savedObjects.length === 0) {
            gridEl.innerHTML = '<div class="no-objects-msg">No saved objects yet.<br>Click "MiniCanvas" to create one!</div>';
        } else {
            savedObjects.forEach((obj, index) => {
                const preview = createObjectPreview(obj, index);
                gridEl.appendChild(preview);
            });
        }
        
        overlay.style.display = 'block';
        popup.style.display = 'block';
    }
    
    /**
     * Create a preview element for an object
     */
    function createObjectPreview(obj, index) {
        const container = document.createElement('div');
        container.className = 'object-preview';
        container.title = obj.name + (obj.isUserCreated ? ' (user)' : ' (predefined)') + ` [${obj.gridSize}x${obj.gridSize}]`;
        
        const canvas = document.createElement('canvas');
        canvas.width = 80;
        canvas.height = 80;
        const ctx = canvas.getContext('2d');
        
        renderObjectToPreviewCanvas(ctx, obj.grid, obj.gridSize || 16, 80, 80);
        
        container.appendChild(canvas);
        
        // Add filename label
        const nameLabel = document.createElement('div');
        nameLabel.className = 'object-name-label';
        let displayName = obj.name || obj.fileName || 'Unnamed';
        // Trim long names with ".."
        if (displayName.length > 12) {
            displayName = displayName.substring(0, 10) + '..';
        }
        nameLabel.textContent = displayName;
        nameLabel.title = obj.name || obj.fileName || 'Unnamed'; // Full name on hover
        container.appendChild(nameLabel);
        
        if (obj.isUserCreated) {
            const deleteBtn = document.createElement('button');
            deleteBtn.className = 'delete-btn';
            deleteBtn.innerHTML = '×';
            deleteBtn.onclick = (e) => {
                e.stopPropagation();
                deleteObject(index);
            };
            container.appendChild(deleteBtn);
        }
        
        container.onclick = (e) => {
            e.stopPropagation();
            selectObject(obj);
        };
        
        return container;
    }
    
    /**
     * Render an object grid to a preview canvas
     */
    function renderObjectToPreviewCanvas(ctx, objGrid, objGridSize, width, height) {
        const cellW = width / objGridSize;
        const cellH = height / objGridSize;
        
        ctx.fillStyle = '#0a0a0a';
        ctx.fillRect(0, 0, width, height);
        
        ctx.strokeStyle = 'rgba(0, 255, 255, 0.1)';
        ctx.lineWidth = 0.5;
        
        // Only draw a few grid lines for larger grids
        const step = objGridSize > 20 ? 4 : 1;
        for (let i = 0; i <= objGridSize; i += step) {
            ctx.beginPath();
            ctx.moveTo(i * cellW, 0);
            ctx.lineTo(i * cellW, height);
            ctx.stroke();
            
            ctx.beginPath();
            ctx.moveTo(0, i * cellH);
            ctx.lineTo(width, i * cellH);
            ctx.stroke();
        }
        
        for (let y = 0; y < objGridSize; y++) {
            for (let x = 0; x < objGridSize; x++) {
                const cell = objGrid[y] ? objGrid[y][x] : CELL_EMPTY;
                if (cell === CELL_EMPTY) continue;
                
                const px = x * cellW;
                const py = y * cellH;
                const margin = 0.3;
                
                if (cell === CELL_WALL) {
                    ctx.fillStyle = '#ffffff';
                    ctx.fillRect(px + margin, py + margin, cellW - margin * 2, cellH - margin * 2);
                } else if (cell === CELL_GATE) {
                    ctx.fillStyle = '#00FF00';
                    ctx.fillRect(px + margin, py + margin, cellW - margin * 2, cellH - margin * 2);
                } else if (cell === CELL_FIRE) {
                    const centerX = px + cellW / 2;
                    const centerY = py + cellH / 2;
                    const radius = Math.max(1, (cellW / 2) - margin);
                    ctx.save();
                    ctx.fillStyle = '#FF4500';
                    ctx.beginPath();
                    ctx.arc(centerX, centerY, radius, 0, Math.PI * 2);
                    ctx.fill();
                    ctx.restore();
                } else if (cell >= AGENT_OFFSET) {
                    const agentType = cell - AGENT_OFFSET;
                    const color = AGENT_COLORS[agentType] || '#ffffff';
                    const centerX = px + cellW / 2;
                    const centerY = py + cellH / 2;
                    const radius = Math.max(1, (cellW / 2) - margin);
                    
                    ctx.save();
                    ctx.strokeStyle = color;
                    ctx.lineWidth = 0.8;
                    ctx.shadowColor = color;
                    ctx.shadowBlur = 2;
                    ctx.beginPath();
                    ctx.arc(centerX, centerY, radius, 0, Math.PI * 2);
                    ctx.stroke();
                    ctx.restore();
                }
            }
        }
    }
    
    /**
     * Delete an object
     */
    function deleteObject(index) {
        savedObjects.splice(index, 1);
        saveObjectsToStorage();
        showObjectsPopup();
    }
    
    /**
     * Select an object for placement
     */
    function selectObject(obj) {
        hideObjectsPopup();
        
        placementMode = true;
        placementObject = obj;
        placementReady = false;
        
        if (placementPreviewCanvas && placementPreviewCtx) {
            const mainCellSize = (typeof gridManager !== 'undefined' && gridManager && gridManager.cellSize) 
                ? gridManager.cellSize : 40;
            const objGridSize = obj.gridSize || 16;
            const previewSize = objGridSize * mainCellSize;
            
            placementPreviewCanvas.width = previewSize;
            placementPreviewCanvas.height = previewSize;
            placementPreviewCanvas.style.width = previewSize + 'px';
            placementPreviewCanvas.style.height = previewSize + 'px';
            
            renderObjectToPreviewCanvas(placementPreviewCtx, obj.grid, objGridSize, previewSize, previewSize);
            placementPreviewCanvas.style.display = 'block';
        }
        
        document.body.style.cursor = 'crosshair';
        
        setTimeout(() => {
            placementReady = true;
        }, 200);
    }
    
    /**
     * Hide the objects popup
     */
    function hideObjectsPopup() {
        const popup = document.getElementById('objectsPopup');
        const overlay = document.getElementById('objectsOverlay');
        
        if (popup) popup.style.display = 'none';
        if (overlay) overlay.style.display = 'none';
    }
    
    /**
     * Handle mouse move during placement
     */
    function onPlacementMouseMove(e) {
        if (!placementMode || !placementPreviewCanvas) return;
        
        const previewWidth = placementPreviewCanvas.width;
        const previewHeight = placementPreviewCanvas.height;
        placementPreviewCanvas.style.left = (e.clientX - previewWidth/2) + 'px';
        placementPreviewCanvas.style.top = (e.clientY - previewHeight/2) + 'px';
    }
    
    /**
     * Handle mousedown during placement
     */
    function onPlacementMouseDown(e) {
        if (!placementMode || !placementObject || !placementReady) return;
        
        if (e.button !== 0) return;
        
        const mainCanvas = document.getElementById('simulationCanvas');
        if (!mainCanvas) return;
        
        const rect = mainCanvas.getBoundingClientRect();
        if (e.clientX < rect.left || e.clientX > rect.right ||
            e.clientY < rect.top || e.clientY > rect.bottom) {
            return;
        }
        
        e.preventDefault();
        e.stopPropagation();
        
        const mainCellSize = (typeof gridManager !== 'undefined' && gridManager && gridManager.cellSize) 
            ? gridManager.cellSize : 40;
        const objGridSize = placementObject.gridSize || 16;
        
        let clickX = e.clientX - rect.left;
        let clickY = e.clientY - rect.top;
        
        if (typeof viewOffsetX !== 'undefined') clickX -= viewOffsetX;
        if (typeof viewOffsetY !== 'undefined') clickY -= viewOffsetY;
        
        const gridX = Math.floor(clickX / mainCellSize) - Math.floor(objGridSize / 2);
        const gridY = Math.floor(clickY / mainCellSize) - Math.floor(objGridSize / 2);
        
        placeObjectOnMainCanvas(placementObject, gridX, gridY);
        cancelPlacement();
    }
    
    /**
     * Handle right click during placement (cancel)
     */
    function onPlacementRightClick(e) {
        if (!placementMode) return;
        e.preventDefault();
        cancelPlacement();
    }
    
    /**
     * Handle key press during placement
     */
    function onPlacementKeyDown(e) {
        if (!placementMode) return;
        if (e.key === 'Escape') {
            cancelPlacement();
        }
    }
    
    /**
     * Cancel placement mode
     */
    function cancelPlacement() {
        placementMode = false;
        placementObject = null;
        placementReady = false;
        
        if (placementPreviewCanvas) {
            placementPreviewCanvas.style.display = 'none';
        }
        
        document.body.style.cursor = 'default';
    }
    
    /**
     * Place an object on the main canvas
     */
    function placeObjectOnMainCanvas(obj, startGridX, startGridY) {
        if (!obj || !obj.grid) return;
        
        if (typeof gridManager === 'undefined' || !gridManager) {
            console.warn('Grid manager not available');
            return;
        }
        
        const objGridSize = obj.gridSize || 16;
        let wallsAdded = 0;
        let agentsAdded = 0;
        let gatesAdded = 0;
        let firesAdded = 0;
        
        for (let y = 0; y < objGridSize; y++) {
            for (let x = 0; x < objGridSize; x++) {
                const cell = obj.grid[y] ? obj.grid[y][x] : CELL_EMPTY;
                if (cell === CELL_EMPTY) continue;
                
                const targetX = startGridX + x;
                const targetY = startGridY + y;
                
                if (targetX >= 0 && targetX < gridManager.cols &&
                    targetY >= 0 && targetY < gridManager.rows) {
                    
                    if (cell === CELL_WALL) {
                        if (typeof gridManager.setGridCellWall === 'function') {
                            gridManager.setGridCellWall(targetX, targetY, true);
                            wallsAdded++;
                        }
                    } else if (cell === CELL_GATE) {
                        // Add gate at this position using Gate class
                        const worldPos = gridManager.gridToWorld ? 
                            gridManager.gridToWorld(targetX, targetY) :
                            { x: (targetX + 0.5) * gridManager.cellSize, y: (targetY + 0.5) * gridManager.cellSize };
                        if (typeof window.Gate !== 'undefined' && Array.isArray(window.gates)) {
                            // Create a gate with default 'south' direction
                            const gate = new window.Gate(worldPos.x, worldPos.y, 'south', {
                                width: gridManager.cellSize * 2,
                                captureWidth: gridManager.cellSize * 3,
                                captureDistance: gridManager.cellSize * 8
                            });
                            window.gates.push(gate);
                            gatesAdded++;
                            console.log('Added gate at', worldPos.x, worldPos.y);
                        } else {
                            console.warn('Gate class or gates array not available', typeof window.Gate, typeof window.gates);
                        }
                    } else if (cell === CELL_FIRE) {
                        // Add fire at this position using Fire class
                        const worldPos = gridManager.gridToWorld ? 
                            gridManager.gridToWorld(targetX, targetY) :
                            { x: (targetX + 0.5) * gridManager.cellSize, y: (targetY + 0.5) * gridManager.cellSize };
                        const firesArray = window.fires || fires;
                        if (typeof window.Fire !== 'undefined' && Array.isArray(firesArray)) {
                            firesArray.push(new window.Fire(worldPos.x, worldPos.y));
                            firesAdded++;
                            console.log('Added fire at', worldPos.x, worldPos.y);
                        } else {
                            console.warn('Fire class or fires array not available', typeof window.Fire, typeof firesArray);
                        }
                    } else if (cell >= AGENT_OFFSET) {
                        // Add agent at this position
                        const agentType = cell - AGENT_OFFSET;
                        const worldPos = gridManager.gridToWorld ? 
                            gridManager.gridToWorld(targetX, targetY) :
                            { x: (targetX + 0.5) * gridManager.cellSize, y: (targetY + 0.5) * gridManager.cellSize };
                        
                        if (typeof Agent !== 'undefined' && typeof agents !== 'undefined') {
                            agents.push(new Agent(worldPos.x, worldPos.y, agentType));
                            agentsAdded++;
                        }
                    }
                }
            }
        }
        
        // Update pathfinding if walls or fires were added
        if ((wallsAdded > 0 || firesAdded > 0) && typeof updatePathfinding === 'function') {
            updatePathfinding();
        }
        
        if (typeof draw === 'function') {
            draw();
        }
        if (typeof updateUI === 'function') {
            updateUI();
        }
        
        console.log(`Placed object "${obj.name}" - walls: ${wallsAdded}, gates: ${gatesAdded}, fires: ${firesAdded}, agents: ${agentsAdded}`);
    }
    
    // Export functions
    window.miniCanvasSystem = {
        init: init,
        showPopup: showPopup,
        hidePopup: hidePopup,
        showObjectsPopup: showObjectsPopup,
        hideObjectsPopup: hideObjectsPopup,
        getSavedObjects: () => savedObjects,
        isInPlacementMode: () => placementMode,
        addPredefinedObject: (obj) => {
            const exists = savedObjects.some(o => o.id === obj.id);
            if (!exists) {
                obj.isUserCreated = false;
                if (!obj.gridSize) obj.gridSize = 16;
                savedObjects.push(obj);
            }
        }
    };
    
    // Initialize when DOM is ready
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        setTimeout(init, 100);
    }
    
})();
