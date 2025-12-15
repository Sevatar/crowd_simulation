window.canvas = document.getElementById('simulationCanvas');
window.ctx = canvas.getContext('2d');

// Declare global references for core simulation variables.  Using `var` here
// ensures these identifiers exist in the current scope so that references
// within this script do not throw ReferenceError if the inline HTML
// script defining them has not executed yet.  The inline script will
// redeclare these with `var`, which is permitted and will assign the
// actual values.
var agents;
var walls;
var doors;
var fires;
var destinations;
var selectedAgents;
var currentMode;
var selectedAgentType;
var isDrawingWall;
var isDrawingRectangle;
var isErasing;
var isCreatingDoor;
var isPenDrawing;
var gridManager;

// === Road and Crosswalk Support ===
// We leverage the existing Wall class to draw road boundaries.  A road
// consists of two parallel walls, a dashed center line, two lane
// guidance paths (green lines) and nodes at the start and end of
// each lane.  Crosswalks are a series of stripes painted across a
// road.  These features are stored outside of the core simulation
// variables to avoid interfering with agent logic.  We do not
// introduce new class types; instead, roads and crosswalks are
// represented as plain objects.
var roads;
var crosswalks;
var isDrawingRoad;

// === Vehicle Path Crosswalk System ===
// Vehicle path crosswalks allow agents to cross vehicle paths at designated
// locations. Unlike road crosswalks which attach to physical roads, these
// are placed independently on vehicle paths.
var vehiclePathCrosswalks;

// Set of grid cell keys ("x,y") that are blocked because they contain
// vehicle paths. Agents cannot walk through these cells except at crosswalks.
var vehiclePathBlockedCells;

// Preview state for placing vehicle path crosswalks
var vpCrosswalkPreview = {
    active: false,
    x: 0,
    y: 0,
    rotation: 0,  // radians, 0 = horizontal (length along X, width along Y)
    cellsLong: 5,  // length of crosswalk in cells
    cellsWide: 4   // width of crosswalk in cells
};

// === Buildings and Decor System ===
// Buildings are 5x7 cell blocks that act like walls
// Decor are 3x3 cell blocks that act like walls
// Both support 4 orientations (0, 90, 180, 270 degrees) for Blender export
// Both are saved separately in obstacle CSV with their own types
var buildings = [];
var decor = [];

// Preview state for placing buildings (5x7)
var buildingPreview = {
    active: false,
    x: 0,
    y: 0,
    rotation: 0,  // 0, 90, 180, or 270 degrees
    cellsX: 5,
    cellsY: 7
};

// Preview state for placing decor (3x3)
var decorPreview = {
    active: false,
    x: 0,
    y: 0,
    rotation: 0,  // 0, 90, 180, or 270 degrees
    cellsX: 3,
    cellsY: 3
};

// Preview state for placing streetlights (1x1)
var streetlightPreview = {
    active: false,
    x: 0,
    y: 0,
    rotation: 0  // 0, 90, 180, or 270 degrees
};

// Streetlights array
var streetlights = [];

// === Traffic Light System for Vehicle Path Crosswalks ===
// Traffic lights can be placed near vehicle path crosswalks to control
// vehicle and pedestrian flow. They cycle through 4 states:
// 0 = Car mode (blue 'C') - vehicles can pass, pedestrians wait
// 1 = Slowdown (yellow '!') - transition warning
// 2 = Pedestrian mode (green 'P') - pedestrians cross, vehicles stop
// 3 = Halt mode (pink 'H') - vehicles stop, pedestrians finish crossing
var vpTrafficLights;

// Preview state for placing traffic lights
var trafficLightPreview = {
    active: false,
    x: 0,
    y: 0
};

// === Stand‑alone Vehicle Path Support ===
// In addition to roads, users can draw vehicle paths that cars will
// follow.  These paths have no physical walls and therefore do not
// obstruct agents.  Each path has two lane guidance lines similar to
// those inherent to roads, but without boundary walls or dashed
// centre lines.  Paths can be chained by drawing a new path starting
// at the end of an existing one.  Vehicles spawn only on the first
// path in a chain and disappear upon reaching the end of the final
// path.
var isDrawingVehiclePath;
var pathStartX;
var pathStartY;
var pathStartGlobalX;
var pathStartGlobalY;
// Preview data for the path currently being drawn.  Stored in
// local coordinates for visual feedback; converted to global
// coordinates when finalising the path on mouseup.
var previewVehiclePath;

//
// Road node colours and highlighting
//
// Each road consists of five cross‑sectional bands across its width: the
// left boundary wall, the left vehicle lane, the dashed centre line,
// the right vehicle lane and the right boundary wall.  When a new road
// is drawn from the endpoint of an existing road, corresponding
// cross‑sectional bands are matched and highlighted in the same colour.
// The colours defined here are used both for the default node markers
// and for highlighting connected road segments.  They follow a rough
// spectrum from red (outermost left boundary) through orange and
// yellow (lanes and centre) to green and blue (right boundary).
const roadNodeColors = ['#e74c3c', '#f39c12', '#f1c40f', '#2ecc71', '#3498db'];
// Threshold distance (in world units) used to determine when a new
// road starts close enough to an existing road's end point to
// automatically link the two.  A larger threshold makes it easier
// for roads to snap together when drawn near one another.  Increase
// this value if users find it difficult to connect roads; decrease
// it for more precise snapping.
const roadConnectionThreshold = 50;
var roadStartX;
var roadStartY;
var roadStartGlobalX;
var roadStartGlobalY;
var previewRoad;

// Decorative lines drawn across crosswalk openings.  These segments
// visually replace the removed portions of road boundaries at
// crosswalks, but they are not part of the walls array and thus do
// not block agents.  Each entry is an object with x1,y1,x2,y2
// coordinates.  The array is exposed on the global window so
// animation.js can render them.
var decorativeLines;
if (typeof decorativeLines === 'undefined') window.decorativeLines = [];
decorativeLines = window.decorativeLines;

// === Vehicle Support ===
// Vehicles are autonomous objects that travel along the green lane
// guidance lines defined by roads.  They are not part of the
// standard agent system and therefore reside in their own global
// collection.  Each vehicle follows a single lane from the user
// defined start point (mouse down) toward the end point (mouse up).
// Vehicles respond only to "solid object" interactions: they slow
// down or stop when another vehicle or agent occupies the space
// ahead of them on the lane.  They ignore the wall repulsion forces
// used by other agents.  See the Vehicle class definition near the
// bottom of this file for implementation details.
var vehicles;
if (typeof vehicles === 'undefined') window.vehicles = [];
// Assign the local reference to the global vehicles array.  Without this
// assignment, the local `vehicles` variable would remain undefined and
// subsequent code would not be able to push new vehicles.  Using a
// direct assignment keeps the global and local variables in sync.
vehicles = window.vehicles;

// Vehicle spawn schedules.  Each road gets an entry in this array
// containing spawn timing information for its two lanes.  The
// animation loop in animation.js will consult this structure to
// spawn new vehicles at random intervals between 1–3 seconds.  Each
// schedule entry holds references to the lane start/end nodes so
// vehicles can be created without repeatedly looking up the road
// structure.  See updateVehicleSpawns() in animation.js for usage.
var vehicleSpawnSchedules;
if (typeof vehicleSpawnSchedules === 'undefined') window.vehicleSpawnSchedules = [];
vehicleSpawnSchedules = window.vehicleSpawnSchedules;

// Ensure core state variables exist on the global window object.  When
// canvas.js loads before the inline script in the HTML, these variables
// may be undefined; defining them here prevents ReferenceError when event
// handlers run before the inline script has executed.  Once the inline
// script runs and reassigns these variables (declared with var), they
// will overwrite the initial values.
if (typeof agents === 'undefined') window.agents = [];
if (typeof walls === 'undefined') window.walls = [];
if (typeof doors === 'undefined') window.doors = [];
if (typeof fires === 'undefined') window.fires = [];
if (typeof destinations === 'undefined') window.destinations = [];
if (typeof selectedAgents === 'undefined') window.selectedAgents = [];
if (typeof currentMode === 'undefined') window.currentMode = 'none';
if (typeof selectedAgentType === 'undefined') window.selectedAgentType = 2;
if (typeof isErasing === 'undefined') window.isErasing = false;
if (typeof isDrawingWall === 'undefined') window.isDrawingWall = false;
if (typeof isDrawingRectangle === 'undefined') window.isDrawingRectangle = false;
if (typeof isCreatingDoor === 'undefined') window.isCreatingDoor = false;
if (typeof isPenDrawing === 'undefined') window.isPenDrawing = false;
if (typeof gridManager === 'undefined') window.gridManager = null;

// Initialize road/crosswalk state variables on the window.  These arrays
// persist the roads and crosswalks drawn by the user.  If they are
// already defined (e.g., by a previous run or another script), do
// nothing.  The drawing flags control whether we are currently
// interactively drawing a road and store the start coordinates for
// preview.
if (typeof roads === 'undefined') window.roads = [];
if (typeof crosswalks === 'undefined') window.crosswalks = [];
if (typeof vehiclePathCrosswalks === 'undefined') window.vehiclePathCrosswalks = [];
if (typeof vehiclePathBlockedCells === 'undefined') window.vehiclePathBlockedCells = new Set();
if (typeof vpCrosswalkPreview === 'undefined') {
    window.vpCrosswalkPreview = {
        active: false,
        x: 0,
        y: 0,
        rotation: 0,
        cellsLong: 5,
        cellsWide: 4
    };
}
if (typeof vpTrafficLights === 'undefined') window.vpTrafficLights = [];
if (typeof trafficLightPreview === 'undefined') {
    window.trafficLightPreview = {
        active: false,
        x: 0,
        y: 0
    };
}
if (typeof isDrawingRoad === 'undefined') window.isDrawingRoad = false;
if (typeof roadStartX === 'undefined') window.roadStartX = 0;
if (typeof roadStartY === 'undefined') window.roadStartY = 0;
if (typeof roadStartGlobalX === 'undefined') window.roadStartGlobalX = 0;
if (typeof roadStartGlobalY === 'undefined') window.roadStartGlobalY = 0;
if (typeof previewRoad === 'undefined') window.previewRoad = null;

// Initialise vehicle path drawing state on the global window.  If
// these values have already been defined by another script or a
// previous run, leave them unchanged.  Assigning to window ensures
// that render() in animation.js can access previewVehiclePath.
if (typeof isDrawingVehiclePath === 'undefined') window.isDrawingVehiclePath = false;
if (typeof pathStartX === 'undefined') window.pathStartX = 0;
if (typeof pathStartY === 'undefined') window.pathStartY = 0;
if (typeof pathStartGlobalX === 'undefined') window.pathStartGlobalX = 0;
if (typeof pathStartGlobalY === 'undefined') window.pathStartGlobalY = 0;
if (typeof previewVehiclePath === 'undefined') window.previewVehiclePath = null;

// ----------------------------------------------------------------------
// Agent spawn points
//
// Spawn points allow continuous spawning of agents at user-defined
// locations.  Each entry in the spawnPoints array stores global
// coordinates (x, y), the agent type to spawn, and an accumulator for
// fractional spawn progress.  These values are used by animation.js
// to determine when to emit new agents.  Expose spawnPoints on the
// global window so that both canvas.js and animation.js share the
// same collection.
var spawnPoints;
if (typeof spawnPoints === 'undefined') window.spawnPoints = [];
spawnPoints = window.spawnPoints;

// Expose the selected spawn agent type and spawn rate on the global
// window.  These values are initialised in ui.js but may not yet
// exist when canvas.js runs.  Provide sensible defaults here to
// avoid ReferenceError.  ui.js will override these on load.
if (typeof window.selectedSpawnAgentType === 'undefined') {
    window.selectedSpawnAgentType = 2;
}
if (typeof window.spawnRate === 'undefined') {
    window.spawnRate = 1.0;
}

// Track the grid cell currently hovered by the mouse when drawing vehicle paths.
// This allows the renderer to highlight the row and column of the hover cell
// to provide visual feedback.  When null, no highlight is drawn.  Use
// grid indices {x, y}.
if (typeof hoverVehiclePathCell === 'undefined') window.hoverVehiclePathCell = null;

// Grid wall drag variables
let isDrawingGridWall = false;
let lastGridWallX = -1;
let lastGridWallY = -1;

// Wall repulsion eraser variables.  When the erase repulsion tool is
// active, these track whether the user is dragging and the last
// position where a repulsion break was applied.  Repulsion breaks are
// inserted along the walls intersecting the drag path.
let isErasingRepulsion = false;
let lastEraseRepulsionX = 0;
let lastEraseRepulsionY = 0;

// Grid exit drag variables
let isDrawingGridExit = false;
let lastGridExitX = -1;
let lastGridExitY = -1;

// Store global coordinates for the start of drawing operations (walls,
// rectangles, doors).  These variables mirror the existing local
// variables (wallStartX, rectangleStartX, etc.) but include the
// current view offset so that freeform walls, rectangles and doors
// persist at the correct location in the global map when switching
// minimap regions.
let wallStartGlobalX = 0;
let wallStartGlobalY = 0;
let rectangleStartGlobalX = 0;
let rectangleStartGlobalY = 0;
let lastDoorGlobalX = 0;
let lastDoorGlobalY = 0;

// === Grid Exit Mapping ===
// Mapping of grid cell keys to their corresponding Destination objects.
// When a grid cell is marked as an exit via the grid exit tool, a
// Destination is created and stored in this map.  When toggled off,
// the Destination is removed from both the map and the global
// destinations array.  This allows agents to be drawn toward these
// exits just like regular circular exits.
let gridExitDestMap = new Map();

// Expose the grid exit mapping to the global scope so other modules
// (like ui.js) can clear it when resetting the simulation.
if (typeof window !== 'undefined') {
    window.gridExitDestMap = gridExitDestMap;
}

// === Minimap Support ===
// We support splitting the simulation into multiple sub-regions (minimaps).
// Unlike the previous implementation where each minimap maintained its own
// independent simulation state, the updated system treats the entire
// simulation world as a single large map (twice the canvas width and height).
// The minimap thumbnails simply display different quadrants of this
// unified world.  When the user clicks on a minimap, the view is
// translated to that quadrant and agents within the highlighted region
// will use force-based navigation while agents outside use flowfields.

// Index of the currently active minimap/quadrant. 0 = top-left,
// 1 = top-right, 2 = bottom-left, 3 = bottom-right.
let activeMiniMapIndex = 0;

// View offsets in world coordinates.  These specify the top-left corner
// of the currently visible quadrant in the global map.  They are
// exported to the window so that other modules (e.g. agents.js) can
// determine whether an agent lies within the active region.
let viewOffsetX = 0;
let viewOffsetY = 0;
if (typeof window !== 'undefined') {
    window.viewOffsetX = viewOffsetX;
    window.viewOffsetY = viewOffsetY;
}

// Dimensions of the minimap grid.  When map mode is enabled, the world
// is divided into minimapRows x minimapCols sub-regions.  Initially this
// is 2x2, matching the original quadrants.  When map mode is disabled,
// these values are set to 1 to create a single unified canvas.  Expose
// to window for access from other modules (e.g. pathing.js).
let minimapCols = 2;
let minimapRows = 2;
if (typeof window !== 'undefined') {
    window.minimapCols = minimapCols;
    window.minimapRows = minimapRows;
}

// Track the current expansion mode of the minimap plus icon.  This
// variable stores an object describing the target of the expansion
// when the user hovers near an outer edge of a visible mini canvas.
// The object contains:
//  - type: 'row' or 'col'
//  - insertAt: index at which the new row/column should be inserted
//  - targetRow: the row index of the canvas whose edge was hovered
//  - targetCol: the column index of the canvas whose edge was hovered
// When null, no plus icon is shown.
let plusMode = null;

// Keep track of which mini canvas is currently highlighted when the user
// hovers near an exposed edge.  Highlighting the individual canvas
// rather than the entire container provides a clearer visual cue as to
// which region will be expanded.  When null, no canvas is highlighted.
let highlightedMiniCanvas = null;

// Keep track of which minimap cells are currently visible.  Each
// entry visibleCells[row][col] is a boolean indicating whether the
// cell at (row, col) should be displayed.  Initially, all cells
// corresponding to the base minimap are visible.  When expanding,
// additional cells are created but only the target cell is made
// visible, leaving the rest hidden until future expansions.
let visibleCells = [];
if (typeof window !== 'undefined') {
    window.visibleCells = visibleCells;
}

// === Map Mode Toggle ===
// When map mode is enabled, the simulation world spans four quadrants and
// the minimap becomes interactive.  When disabled, the simulation
// operates on a single canvas with no panning and the minimap is
// faded and non‑interactive.  This flag is exported to the window so
// that other modules (e.g. pathing.js) can adjust their behaviour.
let mapModeEnabled = false;
if (typeof window !== 'undefined') {
    window.mapModeEnabled = mapModeEnabled;
}

/**
 * Toggle the map mode on or off.  When turning on, the simulation
 * world expands to four quadrants and the minimap becomes
 * interactive.  When turning off, the world is reset to a single
 * quadrant and the minimap is faded and disabled.  Toggling the map
 * mode will reset the simulation and grid, clearing all agents,
 * obstacles and destinations.
 */
function toggleMapMode() {
    mapModeEnabled = !mapModeEnabled;
    if (typeof window !== 'undefined') {
        window.mapModeEnabled = mapModeEnabled;
    }
    // Update button text to reflect the new state
    const btn = document.getElementById('mapModeBtn');
    if (btn) {
        btn.textContent = mapModeEnabled ? 'Map Mode: ON' : 'Map Mode: OFF';
    }
    // Fade or restore minimap interactivity
    for (let i = 0; i < 4; i++) {
        const miniCanvas = document.getElementById('miniCanvas' + i);
        if (miniCanvas) {
            miniCanvas.style.opacity = mapModeEnabled ? '1' : '0.3';
            miniCanvas.style.pointerEvents = mapModeEnabled ? 'auto' : 'none';
        }
    }
    // Reset view offsets and active minimap to zero
    activeMiniMapIndex = 0;
    updateViewOffsets();
    // Reset the simulation state by invoking the existing reset button
    const resetBtn = document.getElementById('resetBtn');
    if (resetBtn) {
        resetBtn.click();
    }
    // Initialize the pathfinding grid based on the new map mode
    if (typeof initializePathfinding === 'function') {
        // When toggling map mode, reset the minimap dimensions.  When
        // enabling map mode, default to a 2x2 grid; when disabling,
        // collapse to a single canvas.  Update global variables and
        // expose to window.
        if (mapModeEnabled) {
            minimapCols = 2;
            minimapRows = 2;
        } else {
            minimapCols = 1;
            minimapRows = 1;
        }
        if (typeof window !== 'undefined') {
            window.minimapCols = minimapCols;
            window.minimapRows = minimapRows;
        }
        // Reset visibleCells so that all cells in the current grid are visible
        visibleCells = Array.from({ length: minimapRows }, () => Array(minimapCols).fill(true));
        if (typeof window !== 'undefined') {
            window.visibleCells = visibleCells;
        }
        initializePathfinding();
    }
    // After reinitializing the grid, reinitialize minimaps to attach click
    // handlers and ensure thumbnails are drawn.  Without this call, the
    // deferred initialization in initializeMiniMaps may never trigger until
    // simulation start, leading to unresponsive minimap clicks.
    if (typeof initializeMiniMaps === 'function') {
        // Recreate the minimap grid based on the current minimap
        // dimensions and attach click handlers.  This call will
        // generate the appropriate number of mini canvases.
        initializeMiniMaps();
    }
    // Re-render everything
    render();
    updateUI();
    if (typeof renderMinimaps === 'function') {
        renderMinimaps();
    }
}

// Expose toggleMapMode to the global window so it can be called
// directly from HTML or other modules.
if (typeof window !== 'undefined') {
    window.toggleMapMode = toggleMapMode;
}

/**
 * Dynamically create the minimap grid based on the current
 * minimapCols and minimapRows values.  This function clears any
 * existing minimap canvases and regenerates them with appropriate
 * dimensions.  A plus icon is left within the minimap container and
 * reused for expansion.  Canvases are assigned ids of the form
 * "miniCanvas0", "miniCanvas1", etc.  The number of canvases
 * created equals minimapCols * minimapRows.
 */
function createMinimapGrid() {
    const container = document.getElementById('minimapContainer');
    if (!container) return;
    // Remove all child nodes except the plus icon (if present).  The
    // plus icon will be reinserted after canvases are created.  We
    // temporarily store it so that we can append it later.
    const oldPlusIcon = document.getElementById('minimapPlus');
    // Remove the old single plus icon from the container before clearing
    // the minimap.  Multi‑plus icons will be recreated separately.
    if (oldPlusIcon) {
        oldPlusIcon.remove();
    }
    // Clear the minimap container of all child elements (canvases and plus icons)
    container.innerHTML = '';
    // Update CSS grid templates to match the new dimensions
    container.style.gridTemplateColumns = `repeat(${minimapCols}, 1fr)`;
    container.style.gridTemplateRows = `repeat(${minimapRows}, 1fr)`;
    // Determine the base dimensions for each mini canvas.  The width of
    // the minimap container is derived from the side container's
    // computed width.  Each mini canvas width is the container width
    // divided by the number of columns.  The height maintains the
    // aspect ratio of the main simulation canvas (canvas.width/canvas.height).
    const sideContainer = document.getElementById('sideCanvasContainer');
    const containerWidth = sideContainer ? sideContainer.clientWidth : 320;
    const cellWidth = Math.floor(containerWidth / minimapCols);
    const aspect = canvas.height / canvas.width;
    const cellHeight = Math.floor(cellWidth * aspect);
    // Create canvases for each cell in the minimap grid.  Use
    // row-major indexing to assign ids.  Set the display property
    // based on the corresponding visibleCells entry.
    for (let row = 0; row < minimapRows; row++) {
        for (let col = 0; col < minimapCols; col++) {
            const index = row * minimapCols + col;
            const mini = document.createElement('canvas');
            mini.id = 'miniCanvas' + index;
            mini.width = cellWidth;
            mini.height = cellHeight;
            mini.style.border = '1px solid #00ffff';
            mini.style.boxSizing = 'border-box';
            // Set visibility based on the visibleCells matrix.  Use
            // visibility:hidden rather than display:none so that the
            // grid layout remains intact.  Pointer events are also
            // disabled for hidden cells.
            if (visibleCells[row] && !visibleCells[row][col]) {
                mini.style.visibility = 'hidden';
                mini.style.pointerEvents = 'none';
                mini.style.opacity = '0';
            } else {
                mini.style.visibility = 'visible';
                mini.style.pointerEvents = 'auto';
                mini.style.opacity = mapModeEnabled ? '1' : '0.3';
            }
            container.appendChild(mini);
        }
    }

    // After creating canvases, ensure a single highlight element exists
    // for edge expansion feedback.  Remove any stray highlight from
    // previous builds, then create a new one.  The highlight bar is
    // positioned absolutely within the minimap container and is hidden
    // by default.  It will be sized and positioned dynamically when
    // hovering near an exposed edge (see handleMinimapMouseMove).
    const oldHighlight = container.querySelector('#minimapPlus');
    if (oldHighlight) {
        oldHighlight.remove();
    }
    const highlightBar = document.createElement('div');
    highlightBar.id = 'minimapPlus';
    highlightBar.className = 'minimap-plus';
    highlightBar.style.display = 'none';
    highlightBar.style.position = 'absolute';
    highlightBar.style.pointerEvents = 'none';
    // Ensure the highlight bar sits above the canvases by default
    highlightBar.style.zIndex = '40';
    container.appendChild(highlightBar);

    // We no longer generate multi‑plus icons via updatePlusIcons; the
    // highlight bar replaces them.  However, call updatePlusIcons
    // to remove any leftover plus icons if necessary.
    if (typeof updatePlusIcons === 'function') {
        updatePlusIcons();
    }
}

// Expose createMinimapGrid so other modules can rebuild the minimap
if (typeof window !== 'undefined') {
    window.createMinimapGrid = createMinimapGrid;
}

/**
 * Increase the number of rows in the minimap grid by one.  This
 * function updates global variables, rebuilds the minimap, resets
 * pathfinding and view offsets, and redraws everything.  It is
 * typically triggered when the user clicks the plus icon near the
 * bottom edge of the minimap.
 */
function addMinimapRow() {
    // Preserve grid cell walls, exits, and the exit destination map
    const preservedWalls = gridManager ? Array.from(gridManager.gridCellWalls) : [];
    const preservedExits = gridManager ? Array.from(gridManager.gridCellExits) : [];
    const preservedDestMap = new Map();
    for (const [key, destObj] of gridExitDestMap.entries()) {
        preservedDestMap.set(key, destObj);
    }
    
    minimapRows++;
    if (typeof window !== 'undefined') window.minimapRows = minimapRows;
    // Reset active index if necessary (cap to new total)
    const total = minimapCols * minimapRows;
    if (activeMiniMapIndex >= total) {
        activeMiniMapIndex = total - 1;
    }
    // Rebuild minimap grid and reinitialize pathfinding for new size
    createMinimapGrid();
    if (typeof initializePathfinding === 'function') {
        initializePathfinding();
    }
    
    // Restore grid data after gridManager is recreated
    if (gridManager) {
        gridManager.gridCellWalls = new Set(preservedWalls);
        gridManager.gridCellExits = new Set(preservedExits);
    }
    gridExitDestMap = preservedDestMap;
    if (typeof window !== 'undefined') window.gridExitDestMap = gridExitDestMap;
    
    if (typeof initializeMiniMaps === 'function') {
        initializeMiniMaps();
    }
    updateViewOffsets();
    if (typeof updatePathfinding === 'function') {
        updatePathfinding();
    }
    render();
    updateUI();
    if (typeof renderMinimaps === 'function') {
        renderMinimaps();
    }
}

// Expose addMinimapRow
if (typeof window !== 'undefined') {
    window.addMinimapRow = addMinimapRow;
}

/**
 * Increase the number of columns in the minimap grid by one.  This
 * updates global variables, rebuilds the minimap, resets pathfinding
 * and view offsets, and redraws everything.  Triggered when the
 * user clicks the plus icon near the right edge of the minimap.
 */
function addMinimapColumn() {
    // Preserve grid cell walls, exits, and the exit destination map
    const preservedWalls = gridManager ? Array.from(gridManager.gridCellWalls) : [];
    const preservedExits = gridManager ? Array.from(gridManager.gridCellExits) : [];
    const preservedDestMap = new Map();
    for (const [key, destObj] of gridExitDestMap.entries()) {
        preservedDestMap.set(key, destObj);
    }
    
    minimapCols++;
    if (typeof window !== 'undefined') window.minimapCols = minimapCols;
    const total = minimapCols * minimapRows;
    if (activeMiniMapIndex >= total) {
        activeMiniMapIndex = total - 1;
    }
    createMinimapGrid();
    if (typeof initializePathfinding === 'function') {
        initializePathfinding();
    }
    
    // Restore grid data after gridManager is recreated
    if (gridManager) {
        gridManager.gridCellWalls = new Set(preservedWalls);
        gridManager.gridCellExits = new Set(preservedExits);
    }
    gridExitDestMap = preservedDestMap;
    if (typeof window !== 'undefined') window.gridExitDestMap = gridExitDestMap;
    
    if (typeof initializeMiniMaps === 'function') {
        initializeMiniMaps();
    }
    updateViewOffsets();
    if (typeof updatePathfinding === 'function') {
        updatePathfinding();
    }
    render();
    updateUI();
    if (typeof renderMinimaps === 'function') {
        renderMinimaps();
    }
}

// Expose addMinimapColumn
if (typeof window !== 'undefined') {
    window.addMinimapColumn = addMinimapColumn;
}

/**
 * Insert a new column into the minimap at the specified index.  Only the
 * cell in targetRow will be made visible; all other new cells remain
 * hidden until expanded by the user.  If inserting at index 0, the
 * existing columns shift to the right.  After updating the data
 * structures, the minimap and simulation are rebuilt.
 *
 * @param {number} insertAt - Column index where the new column should
 *   be inserted (0 = leftmost, minimapCols = rightmost).
 * @param {number} targetRow - The row whose edge was clicked.  The
 *   new cell in this row will be made visible.
 */
function insertMinimapColumn(insertAt, targetRow) {
    // Preserve grid cell walls, exits, and the exit destination map
    const preservedWalls = gridManager ? Array.from(gridManager.gridCellWalls) : [];
    const preservedExits = gridManager ? Array.from(gridManager.gridCellExits) : [];
    const preservedDestMap = new Map();
    for (const [key, destObj] of gridExitDestMap.entries()) {
        preservedDestMap.set(key, destObj);
    }
    
    const oldCols = minimapCols;
    minimapCols++;
    if (typeof window !== 'undefined') window.minimapCols = minimapCols;
    // Update visibleCells by inserting false entries for each row at the
    // specified position, except for the targetRow where we set true.
    for (let r = 0; r < visibleCells.length; r++) {
        if (insertAt === 0) {
            visibleCells[r].unshift(r === targetRow);
        } else {
            visibleCells[r].splice(insertAt, 0, r === targetRow);
        }
    }
    if (typeof window !== 'undefined') {
        window.visibleCells = visibleCells;
    }
    // Adjust activeMiniMapIndex if inserting at the left
    if (insertAt === 0) {
        const oldRow = Math.floor(activeMiniMapIndex / oldCols);
        const oldCol = activeMiniMapIndex % oldCols;
        const newCol = oldCol + 1;
        activeMiniMapIndex = oldRow * minimapCols + newCol;
    }
    // Rebuild the minimap and simulation
    createMinimapGrid();
    if (typeof initializePathfinding === 'function') {
        initializePathfinding();
    }
    
    // Restore grid data after gridManager is recreated
    if (gridManager) {
        gridManager.gridCellWalls = new Set(preservedWalls);
        gridManager.gridCellExits = new Set(preservedExits);
    }
    gridExitDestMap = preservedDestMap;
    if (typeof window !== 'undefined') window.gridExitDestMap = gridExitDestMap;
    
    if (typeof initializeMiniMaps === 'function') {
        initializeMiniMaps();
    }
    updateViewOffsets();
    if (typeof updatePathfinding === 'function') {
        updatePathfinding();
    }
    render();
    updateUI();
    if (typeof renderMinimaps === 'function') {
        renderMinimaps();
    }
}

// Expose insertMinimapColumn
if (typeof window !== 'undefined') {
    window.insertMinimapColumn = insertMinimapColumn;
}

/**
 * Insert a new row into the minimap at the specified index.  Only the
 * cell in targetCol will be made visible; all other new cells remain
 * hidden.  If inserting at index 0, existing rows shift down.  After
 * updating the data structures, rebuild the minimap and simulation.
 *
 * @param {number} insertAt - Row index where the new row should be
 *   inserted (0 = topmost, minimapRows = bottommost).
 * @param {number} targetCol - The column whose edge was clicked.  The
 *   new cell in this column will be made visible.
 */
function insertMinimapRow(insertAt, targetCol) {
    // Preserve grid cell walls, exits, and the exit destination map
    const preservedWalls = gridManager ? Array.from(gridManager.gridCellWalls) : [];
    const preservedExits = gridManager ? Array.from(gridManager.gridCellExits) : [];
    const preservedDestMap = new Map();
    for (const [key, destObj] of gridExitDestMap.entries()) {
        preservedDestMap.set(key, destObj);
    }
    
    const oldRows = minimapRows;
    minimapRows++;
    if (typeof window !== 'undefined') window.minimapRows = minimapRows;
    // Create a new row of visibility flags (all false except for the
    // target column)
    const newRow = [];
    for (let c = 0; c < minimapCols; c++) {
        newRow.push(c === targetCol);
    }
    if (insertAt === 0) {
        visibleCells.unshift(newRow);
    } else {
        visibleCells.splice(insertAt, 0, newRow);
    }
    if (typeof window !== 'undefined') {
        window.visibleCells = visibleCells;
    }
    // Adjust activeMiniMapIndex if inserting at the top
    if (insertAt === 0) {
        const oldCol = activeMiniMapIndex % minimapCols;
        const oldRow = Math.floor(activeMiniMapIndex / minimapCols);
        const newRowIdx = oldRow + 1;
        activeMiniMapIndex = newRowIdx * minimapCols + oldCol;
    }
    // Rebuild minimap and simulation
    createMinimapGrid();
    if (typeof initializePathfinding === 'function') {
        initializePathfinding();
    }
    
    // Restore grid data after gridManager is recreated
    if (gridManager) {
        gridManager.gridCellWalls = new Set(preservedWalls);
        gridManager.gridCellExits = new Set(preservedExits);
    }
    gridExitDestMap = preservedDestMap;
    if (typeof window !== 'undefined') window.gridExitDestMap = gridExitDestMap;
    
    if (typeof initializeMiniMaps === 'function') {
        initializeMiniMaps();
    }
    updateViewOffsets();
    if (typeof updatePathfinding === 'function') {
        updatePathfinding();
    }
    render();
    updateUI();
    if (typeof renderMinimaps === 'function') {
        renderMinimaps();
    }
}

// Expose insertMinimapRow
if (typeof window !== 'undefined') {
    window.insertMinimapRow = insertMinimapRow;
}

/**
 * Shift all world entities (agents, walls, fires, destinations,
 * grid cell walls/exits and their corresponding destination objects)
 * by the specified amounts.  This is used when inserting a new
 * column at the left or a new row at the top so that existing
 * entities maintain their relative positions within the expanded
 * world.  After shifting, pathfinding should be reinitialized.
 *
 * @param {number} dx - The amount to shift along the x-axis in world
 *   coordinates.
 * @param {number} dy - The amount to shift along the y-axis in world
 *   coordinates.
 */
function shiftWorld(dx, dy) {
    // Shift agents
    if (Array.isArray(agents)) {
        for (const agent of agents) {
            agent.x += dx;
            agent.y += dy;
            // Also update agent's path or temp destinations if present
            if (agent.formationDestination) {
                agent.formationDestination.x += dx;
                agent.formationDestination.y += dy;
            }
            if (agent.tempDestination) {
                agent.tempDestination.x += dx;
                agent.tempDestination.y += dy;
            }
            if (agent.destination) {
                agent.destination.x += dx;
                agent.destination.y += dy;
            }
        }
    }
    // Shift traditional walls (line segments)
    if (Array.isArray(walls)) {
        for (const wall of walls) {
            wall.x1 += dx;
            wall.y1 += dy;
            wall.x2 += dx;
            wall.y2 += dy;
        }
    }
    // Shift doors (doors are represented as objects with x, y, w, h or line?)
    if (Array.isArray(doors)) {
        for (const door of doors) {
            if ('x1' in door && 'y1' in door && 'x2' in door && 'y2' in door) {
                door.x1 += dx;
                door.y1 += dy;
                door.x2 += dx;
                door.y2 += dy;
            }
            if ('x' in door && 'y' in door) {
                door.x += dx;
                door.y += dy;
            }
        }
    }
    // Shift fires
    if (Array.isArray(fires)) {
        for (const fire of fires) {
            fire.x += dx;
            fire.y += dy;
        }
    }
    // Shift destinations (circular exits)
    if (Array.isArray(destinations)) {
        for (const dest of destinations) {
            dest.x += dx;
            dest.y += dy;
        }
    }

    // ------------------------------------------------------------------
    // Shift roads, vehicle paths and associated preview objects when the
    // world origin changes.  Without shifting these structures, any
    // previously drawn roads, vehicle paths, spawn points or decorative
    // crosswalk lines will appear to "jump" into a different minimap
    // region when the grid is expanded.  Each road/path stores its
    // start and end coordinates, an array of nodes (each with start
    // and end coordinates) and, optionally, an array of bridgingNodes
    // used to link roads.  Shifting these fields preserves their
    // positions relative to the world.  Crosswalk definitions use a
    // parametric position along a road and therefore move implicitly
    // when the road is shifted.
    if (Array.isArray(roads)) {
        for (const road of roads) {
            if (!road) continue;
            // Shift the start/end endpoints of the road
            if (road.start && typeof road.start.x === 'number' && typeof road.start.y === 'number') {
                road.start.x += dx;
                road.start.y += dy;
            }
            if (road.end && typeof road.end.x === 'number' && typeof road.end.y === 'number') {
                road.end.x += dx;
                road.end.y += dy;
            }
            // Shift all lane node start/end points
            if (Array.isArray(road.nodes)) {
                for (const node of road.nodes) {
                    if (node.start && typeof node.start.x === 'number' && typeof node.start.y === 'number') {
                        node.start.x += dx;
                        node.start.y += dy;
                    }
                    if (node.end && typeof node.end.x === 'number' && typeof node.end.y === 'number') {
                        node.end.x += dx;
                        node.end.y += dy;
                    }
                }
            }
            // Shift bridging nodes if present
            if (Array.isArray(road.bridgingNodes)) {
                for (const bn of road.bridgingNodes) {
                    if (bn && typeof bn.x === 'number' && typeof bn.y === 'number') {
                        bn.x += dx;
                        bn.y += dy;
                    }
                }
            }
        }
    }

    // Shift spawn points used for continuous agent spawning
    if (Array.isArray(spawnPoints)) {
        for (const sp of spawnPoints) {
            if (sp && typeof sp.x === 'number' && typeof sp.y === 'number') {
                sp.x += dx;
                sp.y += dy;
            }
        }
    }

    // Shift decorative lines associated with crosswalks.  These are
    // simple segments drawn across road boundaries to maintain the
    // appearance of crosswalk openings.  Each segment has x1,y1,x2,y2
    // coordinates in world space and must be shifted along with the
    // roads.
    if (Array.isArray(decorativeLines)) {
        for (const seg of decorativeLines) {
            if (!seg) continue;
            if (typeof seg.x1 === 'number') seg.x1 += dx;
            if (typeof seg.y1 === 'number') seg.y1 += dy;
            if (typeof seg.x2 === 'number') seg.x2 += dx;
            if (typeof seg.y2 === 'number') seg.y2 += dy;
        }
    }

    // Shift preview road currently being drawn so that its visual
    // position remains consistent after the world origin changes.  The
    // preview object mirrors the structure of a road with start, end
    // and node coordinates.
    if (typeof previewRoad !== 'undefined' && previewRoad) {
        if (previewRoad.start && typeof previewRoad.start.x === 'number') {
            previewRoad.start.x += dx;
            previewRoad.start.y += dy;
        }
        if (previewRoad.end && typeof previewRoad.end.x === 'number') {
            previewRoad.end.x += dx;
            previewRoad.end.y += dy;
        }
        if (Array.isArray(previewRoad.nodes)) {
            for (const node of previewRoad.nodes) {
                if (node.start && typeof node.start.x === 'number') {
                    node.start.x += dx;
                    node.start.y += dy;
                }
                if (node.end && typeof node.end.x === 'number') {
                    node.end.x += dx;
                    node.end.y += dy;
                }
            }
        }
        if (Array.isArray(previewRoad.bridgingNodes)) {
            for (const bn of previewRoad.bridgingNodes) {
                if (bn && typeof bn.x === 'number') {
                    bn.x += dx;
                    bn.y += dy;
                }
            }
        }
    }

    // Shift preview vehicle path similarly to preview road.  Vehicle
    // paths share the same structure (start, end, nodes) and need to
    // remain anchored to the correct world position when the origin
    // shifts.
    if (typeof previewVehiclePath !== 'undefined' && previewVehiclePath) {
        if (previewVehiclePath.start && typeof previewVehiclePath.start.x === 'number') {
            previewVehiclePath.start.x += dx;
            previewVehiclePath.start.y += dy;
        }
        if (previewVehiclePath.end && typeof previewVehiclePath.end.x === 'number') {
            previewVehiclePath.end.x += dx;
            previewVehiclePath.end.y += dy;
        }
        if (Array.isArray(previewVehiclePath.nodes)) {
            for (const node of previewVehiclePath.nodes) {
                if (node.start && typeof node.start.x === 'number') {
                    node.start.x += dx;
                    node.start.y += dy;
                }
                if (node.end && typeof node.end.x === 'number') {
                    node.end.x += dx;
                    node.end.y += dy;
                }
            }
        }
        if (Array.isArray(previewVehiclePath.bridgingNodes)) {
            for (const bn of previewVehiclePath.bridgingNodes) {
                if (bn && typeof bn.x === 'number') {
                    bn.x += dx;
                    bn.y += dy;
                }
            }
        }
    }

    // Shift the global start coordinates used for drawing roads and
    // vehicle paths.  These variables store the world coordinates at
    // which a road or path drawing began, so they must be updated to
    // reflect the shifted origin.  Without adjusting these values,
    // continuing to draw after a minimap expansion would use stale
    // coordinates and result in misaligned roads/paths.
    if (typeof roadStartGlobalX === 'number') {
        roadStartGlobalX += dx;
    }
    if (typeof roadStartGlobalY === 'number') {
        roadStartGlobalY += dy;
    }
    if (typeof pathStartGlobalX === 'number') {
        pathStartGlobalX += dx;
    }
    if (typeof pathStartGlobalY === 'number') {
        pathStartGlobalY += dy;
    }
    
    // Shift gates
    if (typeof window !== 'undefined' && Array.isArray(window.gates)) {
        for (const gate of window.gates) {
            if (gate && typeof gate.x === 'number' && typeof gate.y === 'number') {
                gate.x += dx;
                gate.y += dy;
                // Recalculate queue spots
                if (typeof gate.calculateQueueSpots === 'function') {
                    gate.calculateQueueSpots();
                }
            }
        }
    }
    
    // Shift gated destinations
    if (typeof window !== 'undefined' && Array.isArray(window.gatedDestinations)) {
        for (const gd of window.gatedDestinations) {
            if (gd && typeof gd.x === 'number' && typeof gd.y === 'number') {
                gd.x += dx;
                gd.y += dy;
            }
        }
    }
    
    // Shift grid destinations
    if (typeof window !== 'undefined' && Array.isArray(window.gridDestinations)) {
        for (const gd of window.gridDestinations) {
            if (gd && typeof gd.x === 'number' && typeof gd.y === 'number') {
                gd.x += dx;
                gd.y += dy;
            }
        }
    }
    
    // Shift grid cell walls and exits by adjusting their keys based on the
    // number of grid cells to move.  Only shift if a gridManager exists
    // and dx or dy is non-zero.  After shifting the keys, reapply the
    // walls/exits to the grid so that blocked cells are updated.  This
    // preserves manually placed grid obstacles and exits when the world
    // origin changes (e.g. after adding a new minimap row or column).
    if (gridManager && (dx !== 0 || dy !== 0)) {
        const cellSize = gridManager.cellSize || gridSize;
        const shiftXCells = Math.round(dx / cellSize);
        const shiftYCells = Math.round(dy / cellSize);
        if (shiftXCells !== 0 || shiftYCells !== 0) {
            // Shift wall keys
            const newWallsSet = new Set();
            for (const key of gridManager.gridCellWalls) {
                const [gx, gy] = key.split(',').map(Number);
                newWallsSet.add(`${gx + shiftXCells},${gy + shiftYCells}`);
            }
            // Shift exit keys and update destination map
            // NOTE: Do NOT shift destination coordinates here - they are already
            // shifted above when we shift all destinations. The objects in
            // gridExitDestMap are the SAME objects as in the destinations array.
            // We only need to update the KEYS in the map.
            const newExitsSet = new Set();
            const newDestMap = new Map();
            for (const key of gridManager.gridCellExits) {
                const [gx, gy] = key.split(',').map(Number);
                const newKey = `${gx + shiftXCells},${gy + shiftYCells}`;
                newExitsSet.add(newKey);
                // Just move the destination to the new key - don't shift coordinates
                if (gridExitDestMap.has(key)) {
                    const destObj = gridExitDestMap.get(key);
                    // Update the gridKey on the destination object
                    if (destObj.gridKey) {
                        destObj.gridKey = newKey;
                    }
                    newDestMap.set(newKey, destObj);
                }
            }
            // Assign shifted sets back to the grid manager
            gridManager.gridCellWalls = newWallsSet;
            gridManager.gridCellExits = newExitsSet;
            gridExitDestMap = newDestMap;
            if (typeof window !== 'undefined') {
                window.gridExitDestMap = gridExitDestMap;
            }
            // Rebuild the underlying grid to reflect the shifted walls/exits.
            // Use updatePathfinding() to reapply walls, fires and grid
            // cell walls while respecting repulsion breaks.  This also
            // updates repulsion costs and path caches.  initializeGrid()
            // will be called within updatePathfinding().
            if (typeof updatePathfinding === 'function') {
                updatePathfinding();
            } else {
                // Fallback: manually reapply walls and fires (without
                // repulsion break handling).  This branch is unlikely to
                // run because updatePathfinding is defined in pathing.js.
                gridManager.initializeGrid();
                if (Array.isArray(walls)) {
                    for (const wall of walls) {
                        gridManager.markLineBlocked(wall.x1, wall.y1, wall.x2, wall.y2);
                    }
                }
                if (Array.isArray(fires)) {
                    for (const fire of fires) {
                        gridManager.markCircleBlocked(fire.x, fire.y, fire.radius + 20);
                    }
                }
                gridManager.applyGridCellWalls();
            }
        }
    }
}

/**
 * Shift only world objects (agents, walls, doors, fires and
 * destinations) by the given delta without modifying grid cell
 * walls/exits.  This helper is used when expanding the minimap on
 * the left or top, where we manually adjust the grid cell sets
 * before shifting world objects.  By avoiding changes to the grid
 * manager inside this function, we prevent double shifting of grid
 * cell walls and exits.  This function mirrors the first part of
 * shiftWorld() but omits the block that updates gridManager
 * collections.
 * @param {number} dx - Amount to shift world objects on the X axis.
 * @param {number} dy - Amount to shift world objects on the Y axis.
 */
function shiftWorldObjects(dx, dy) {
    // Shift agents
    if (Array.isArray(agents)) {
        for (const agent of agents) {
            agent.x += dx;
            agent.y += dy;
            if (agent.formationDestination) {
                agent.formationDestination.x += dx;
                agent.formationDestination.y += dy;
            }
            if (agent.tempDestination) {
                agent.tempDestination.x += dx;
                agent.tempDestination.y += dy;
            }
            if (agent.destination) {
                agent.destination.x += dx;
                agent.destination.y += dy;
            }
        }
    }
    // Shift traditional walls
    if (Array.isArray(walls)) {
        for (const wall of walls) {
            wall.x1 += dx;
            wall.y1 += dy;
            wall.x2 += dx;
            wall.y2 += dy;
        }
    }
    // Shift doors
    if (Array.isArray(doors)) {
        for (const door of doors) {
            if ('x1' in door && 'y1' in door && 'x2' in door && 'y2' in door) {
                door.x1 += dx;
                door.y1 += dy;
                door.x2 += dx;
                door.y2 += dy;
            }
            if ('x' in door && 'y' in door) {
                door.x += dx;
                door.y += dy;
            }
        }
    }
    // Shift fires
    if (Array.isArray(fires)) {
        for (const fire of fires) {
            fire.x += dx;
            fire.y += dy;
        }
    }
    // Shift circular exits
    if (Array.isArray(destinations)) {
        for (const dest of destinations) {
            dest.x += dx;
            dest.y += dy;
        }
    }

    // ------------------------------------------------------------------
    // Shift roads, vehicle paths and associated preview objects when the
    // world origin changes.  See shiftWorld() for a detailed
    // explanation.  Without shifting these structures, roads, paths,
    // spawn points and decorative crosswalk lines will appear in
    // unexpected minimap cells after the world is shifted.  The
    // following code mirrors the logic applied in shiftWorld().
    if (Array.isArray(roads)) {
        for (const road of roads) {
            if (!road) continue;
            if (road.start && typeof road.start.x === 'number' && typeof road.start.y === 'number') {
                road.start.x += dx;
                road.start.y += dy;
            }
            if (road.end && typeof road.end.x === 'number' && typeof road.end.y === 'number') {
                road.end.x += dx;
                road.end.y += dy;
            }
            if (Array.isArray(road.nodes)) {
                for (const node of road.nodes) {
                    if (node.start && typeof node.start.x === 'number' && typeof node.start.y === 'number') {
                        node.start.x += dx;
                        node.start.y += dy;
                    }
                    if (node.end && typeof node.end.x === 'number' && typeof node.end.y === 'number') {
                        node.end.x += dx;
                        node.end.y += dy;
                    }
                }
            }
            if (Array.isArray(road.bridgingNodes)) {
                for (const bn of road.bridgingNodes) {
                    if (bn && typeof bn.x === 'number' && typeof bn.y === 'number') {
                        bn.x += dx;
                        bn.y += dy;
                    }
                }
            }
        }
    }
    if (Array.isArray(spawnPoints)) {
        for (const sp of spawnPoints) {
            if (sp && typeof sp.x === 'number' && typeof sp.y === 'number') {
                sp.x += dx;
                sp.y += dy;
            }
        }
    }
    if (Array.isArray(decorativeLines)) {
        for (const seg of decorativeLines) {
            if (!seg) continue;
            if (typeof seg.x1 === 'number') seg.x1 += dx;
            if (typeof seg.y1 === 'number') seg.y1 += dy;
            if (typeof seg.x2 === 'number') seg.x2 += dx;
            if (typeof seg.y2 === 'number') seg.y2 += dy;
        }
    }
    if (typeof previewRoad !== 'undefined' && previewRoad) {
        if (previewRoad.start && typeof previewRoad.start.x === 'number') {
            previewRoad.start.x += dx;
            previewRoad.start.y += dy;
        }
        if (previewRoad.end && typeof previewRoad.end.x === 'number') {
            previewRoad.end.x += dx;
            previewRoad.end.y += dy;
        }
        if (Array.isArray(previewRoad.nodes)) {
            for (const node of previewRoad.nodes) {
                if (node.start && typeof node.start.x === 'number') {
                    node.start.x += dx;
                    node.start.y += dy;
                }
                if (node.end && typeof node.end.x === 'number') {
                    node.end.x += dx;
                    node.end.y += dy;
                }
            }
        }
        if (Array.isArray(previewRoad.bridgingNodes)) {
            for (const bn of previewRoad.bridgingNodes) {
                if (bn && typeof bn.x === 'number') {
                    bn.x += dx;
                    bn.y += dy;
                }
            }
        }
    }
    if (typeof previewVehiclePath !== 'undefined' && previewVehiclePath) {
        if (previewVehiclePath.start && typeof previewVehiclePath.start.x === 'number') {
            previewVehiclePath.start.x += dx;
            previewVehiclePath.start.y += dy;
        }
        if (previewVehiclePath.end && typeof previewVehiclePath.end.x === 'number') {
            previewVehiclePath.end.x += dx;
            previewVehiclePath.end.y += dy;
        }
        if (Array.isArray(previewVehiclePath.nodes)) {
            for (const node of previewVehiclePath.nodes) {
                if (node.start && typeof node.start.x === 'number') {
                    node.start.x += dx;
                    node.start.y += dy;
                }
                if (node.end && typeof node.end.x === 'number') {
                    node.end.x += dx;
                    node.end.y += dy;
                }
            }
        }
        if (Array.isArray(previewVehiclePath.bridgingNodes)) {
            for (const bn of previewVehiclePath.bridgingNodes) {
                if (bn && typeof bn.x === 'number') {
                    bn.x += dx;
                    bn.y += dy;
                }
            }
        }
    }
    if (typeof roadStartGlobalX === 'number') {
        roadStartGlobalX += dx;
    }
    if (typeof roadStartGlobalY === 'number') {
        roadStartGlobalY += dy;
    }
    if (typeof pathStartGlobalX === 'number') {
        pathStartGlobalX += dx;
    }
    if (typeof pathStartGlobalY === 'number') {
        pathStartGlobalY += dy;
    }
    
    // Shift gates
    if (typeof window !== 'undefined' && Array.isArray(window.gates)) {
        for (const gate of window.gates) {
            if (gate && typeof gate.x === 'number' && typeof gate.y === 'number') {
                gate.x += dx;
                gate.y += dy;
                // Recalculate queue spots
                if (typeof gate.calculateQueueSpots === 'function') {
                    gate.calculateQueueSpots();
                }
            }
        }
    }
    
    // Shift gated destinations
    if (typeof window !== 'undefined' && Array.isArray(window.gatedDestinations)) {
        for (const gd of window.gatedDestinations) {
            if (gd && typeof gd.x === 'number' && typeof gd.y === 'number') {
                gd.x += dx;
                gd.y += dy;
            }
        }
    }
    
    // Shift grid destinations
    if (typeof window !== 'undefined' && Array.isArray(window.gridDestinations)) {
        for (const gd of window.gridDestinations) {
            if (gd && typeof gd.x === 'number' && typeof gd.y === 'number') {
                gd.x += dx;
                gd.y += dy;
            }
        }
    }
}

/**
 * Update the mapIndex of world objects when a new column is inserted at the
 * left of the minimap grid.  Objects store their mapIndex based on
 * the minimap cell in which they were created.  When inserting a
 * column on the left, every existing column shifts one position to
 * the right.  Given the previous number of columns (oldCols), the new
 * index for an object originally at (row, col) is
 *    newIndex = row * minimapCols + (col + 1)
 * where minimapCols is the updated column count after insertion.
 * This function updates the mapIndex property for all objects that
 * support it (walls, doors, destinations, fires, roads, spawn points
 * and crosswalks).  Objects without a mapIndex property are
 * unaffected.
 *
 * @param {number} oldCols - the column count prior to insertion
 */
function updateMapIndicesAfterInsertColumnLeft(oldCols) {
    const newCols = minimapCols;
    // Helper to compute new index
    const computeNewIndex = (mi) => {
        if (mi == null || isNaN(mi)) return mi;
        const row = Math.floor(mi / oldCols);
        const col = mi % oldCols;
        return row * newCols + (col + 1);
    };
    // Update walls
    if (Array.isArray(walls)) {
        for (const w of walls) {
            if (w && typeof w.mapIndex === 'number') {
                w.mapIndex = computeNewIndex(w.mapIndex);
            }
        }
    }
    // Update doors
    if (Array.isArray(doors)) {
        for (const d of doors) {
            if (d && typeof d.mapIndex === 'number') {
                d.mapIndex = computeNewIndex(d.mapIndex);
            }
        }
    }
    // Update fires
    if (Array.isArray(fires)) {
        for (const f of fires) {
            if (f && typeof f.mapIndex === 'number') {
                f.mapIndex = computeNewIndex(f.mapIndex);
            }
            // Also update invisible walls created by fires
            if (f && Array.isArray(f.invisibleWalls)) {
                for (const iw of f.invisibleWalls) {
                    if (iw && typeof iw.mapIndex === 'number') {
                        iw.mapIndex = computeNewIndex(iw.mapIndex);
                    }
                }
            }
        }
    }
    // Update destinations
    if (Array.isArray(destinations)) {
        for (const dest of destinations) {
            if (dest && typeof dest.mapIndex === 'number') {
                dest.mapIndex = computeNewIndex(dest.mapIndex);
            }
        }
    }
    // Update roads
    if (Array.isArray(roads)) {
        for (const r of roads) {
            if (r && typeof r.mapIndex === 'number') {
                r.mapIndex = computeNewIndex(r.mapIndex);
            }
        }
    }
    // Update spawn points
    if (Array.isArray(spawnPoints)) {
        for (const sp of spawnPoints) {
            if (sp && typeof sp.mapIndex === 'number') {
                sp.mapIndex = computeNewIndex(sp.mapIndex);
            }
        }
    }
    // Update crosswalks
    if (Array.isArray(crosswalks)) {
        for (const cw of crosswalks) {
            if (cw && typeof cw.mapIndex === 'number') {
                cw.mapIndex = computeNewIndex(cw.mapIndex);
            }
        }
    }
    // Update decorative lines if they have mapIndex
    if (Array.isArray(decorativeLines)) {
        for (const seg of decorativeLines) {
            if (seg && typeof seg.mapIndex === 'number') {
                seg.mapIndex = computeNewIndex(seg.mapIndex);
            }
        }
    }
}

/**
 * Update the mapIndex of world objects when a new row is inserted at
 * the top of the minimap grid.  The previous number of rows is
 * supplied in oldRows.  After insertion, every existing row shifts
 * down by one.  The new index for an object originally at (row, col)
 * is
 *    newIndex = (row + 1) * minimapCols + col
 * This function updates the mapIndex property for all objects with
 * a numeric mapIndex.
 *
 * @param {number} oldRows - the row count prior to insertion
 */
function updateMapIndicesAfterInsertRowTop(oldRows) {
    const cols = minimapCols;
    const computeNewIndex = (mi) => {
        if (mi == null || isNaN(mi)) return mi;
        const row = Math.floor(mi / cols);
        const col = mi % cols;
        return (row + 1) * cols + col;
    };
    // Update walls
    if (Array.isArray(walls)) {
        for (const w of walls) {
            if (w && typeof w.mapIndex === 'number') {
                w.mapIndex = computeNewIndex(w.mapIndex);
            }
        }
    }
    // Update doors
    if (Array.isArray(doors)) {
        for (const d of doors) {
            if (d && typeof d.mapIndex === 'number') {
                d.mapIndex = computeNewIndex(d.mapIndex);
            }
        }
    }
    // Update fires (and invisible walls)
    if (Array.isArray(fires)) {
        for (const f of fires) {
            if (f && typeof f.mapIndex === 'number') {
                f.mapIndex = computeNewIndex(f.mapIndex);
            }
            if (f && Array.isArray(f.invisibleWalls)) {
                for (const iw of f.invisibleWalls) {
                    if (iw && typeof iw.mapIndex === 'number') {
                        iw.mapIndex = computeNewIndex(iw.mapIndex);
                    }
                }
            }
        }
    }
    // Update destinations
    if (Array.isArray(destinations)) {
        for (const dest of destinations) {
            if (dest && typeof dest.mapIndex === 'number') {
                dest.mapIndex = computeNewIndex(dest.mapIndex);
            }
        }
    }
    // Update roads
    if (Array.isArray(roads)) {
        for (const r of roads) {
            if (r && typeof r.mapIndex === 'number') {
                r.mapIndex = computeNewIndex(r.mapIndex);
            }
        }
    }
    // Update spawn points
    if (Array.isArray(spawnPoints)) {
        for (const sp of spawnPoints) {
            if (sp && typeof sp.mapIndex === 'number') {
                sp.mapIndex = computeNewIndex(sp.mapIndex);
            }
        }
    }
    // Update crosswalks
    if (Array.isArray(crosswalks)) {
        for (const cw of crosswalks) {
            if (cw && typeof cw.mapIndex === 'number') {
                cw.mapIndex = computeNewIndex(cw.mapIndex);
            }
        }
    }
    // Update decorative lines if they have mapIndex
    if (Array.isArray(decorativeLines)) {
        for (const seg of decorativeLines) {
            if (seg && typeof seg.mapIndex === 'number') {
                seg.mapIndex = computeNewIndex(seg.mapIndex);
            }
        }
    }
}

// Expose the helper to the global scope so it can be used in other
// modules if needed.
if (typeof window !== 'undefined') {
    window.shiftWorldObjects = shiftWorldObjects;
}

// Expose shiftWorld to the global scope so it can be used by other
// modules if needed
if (typeof window !== 'undefined') {
    window.shiftWorld = shiftWorld;
}

/**
 * Update the multi‑plus icons around the minimap.  For every empty
 * neighbouring position adjacent to at least one visible minimap cell,
 * create a plus icon that, when clicked, will either reveal an
 * existing hidden cell or insert a new row/column at the correct
 * position.  Icons are positioned at the center of the potential new
 * cell.  Existing icons are removed before new ones are added.
 */
function updatePlusIcons() {
    const container = document.getElementById('minimapContainer');
    if (!container) return;
    // Remove any existing dynamic plus icons and exit.  We no longer
    // create or display plus icons; expansion is triggered by clicking
    // near the edges of the minimap container itself.  See
    // handleMinimapMouseMove() for edge detection and highlighting.
    const existing = container.querySelectorAll('.minimap-plus-icon');
    existing.forEach(el => el.remove());
    return;
}

/**
 * Handle clicks on the multi‑plus icons.  Depending on the target row
 * and column, reveal an existing hidden cell or insert a new row/column
 * into the minimap.  After performing the expansion, reinitialize
 * pathfinding and refresh the minimap.
 */
function handlePlusIconClick(event) {
    event.stopPropagation();
    const icon = event.currentTarget;
    const r = parseInt(icon.dataset.targetRow, 10);
    const c = parseInt(icon.dataset.targetCol, 10);
    // Determine action based on target position
    const rows = minimapRows;
    const cols = minimapCols;
    // If within bounds, simply reveal the hidden cell
    if (r >= 0 && r < rows && c >= 0 && c < cols) {
        if (visibleCells[r] && !visibleCells[r][c]) {
            // Preserve grid data before reinitializing
            const preservedWalls = gridManager ? Array.from(gridManager.gridCellWalls) : [];
            const preservedExits = gridManager ? Array.from(gridManager.gridCellExits) : [];
            const preservedDestMap = new Map();
            for (const [key, destObj] of gridExitDestMap.entries()) {
                preservedDestMap.set(key, destObj);
            }
            
            visibleCells[r][c] = true;
            if (typeof window !== 'undefined') window.visibleCells = visibleCells;
            // Rebuild minimap and refresh UI
            createMinimapGrid();
            if (typeof initializeMiniMaps === 'function') initializeMiniMaps();
            updateViewOffsets();
            render();
            updateUI();
            if (typeof renderMinimaps === 'function') renderMinimaps();
            if (typeof initializePathfinding === 'function') initializePathfinding();
            
            // Restore grid data after gridManager is recreated
            if (gridManager) {
                gridManager.gridCellWalls = new Set(preservedWalls);
                gridManager.gridCellExits = new Set(preservedExits);
            }
            gridExitDestMap = preservedDestMap;
            if (typeof window !== 'undefined') window.gridExitDestMap = gridExitDestMap;
            
            if (typeof updatePathfinding === 'function') {
                updatePathfinding();
            }
        }
        return;
    }
    // If column index is -1, add a column on the left
    if (c < 0) {
        const targetRow = Math.max(0, Math.min(r, rows - 1));
        insertMinimapColumn(0, targetRow);
        // Shift world right by one region width
        shiftWorld(canvas.width, 0);
        return;
    }
    // If column index equals current cols, add column on the right
    if (c >= cols) {
        const targetRow = Math.max(0, Math.min(r, rows - 1));
        insertMinimapColumn(cols, targetRow);
        return;
    }
    // If row index is -1, add a row at the top
    if (r < 0) {
        const targetCol = Math.max(0, Math.min(c, cols - 1));
        insertMinimapRow(0, targetCol);
        shiftWorld(0, canvas.height);
        return;
    }
    // If row index equals current rows, add row at bottom
    if (r >= rows) {
        const targetCol = Math.max(0, Math.min(c, cols - 1));
        insertMinimapRow(rows, targetCol);
        return;
    }
}

// Expose updatePlusIcons so it can be called from other modules if needed
if (typeof window !== 'undefined') {
    window.updatePlusIcons = updatePlusIcons;
}

/**
 * Handle mouse movement over the minimap container.  If the cursor
 * is near the right edge or bottom edge of the minimap and map
 * mode is enabled, show the plus icon in the appropriate position.
 */
function handleMinimapMouseMove(e) {
    const container = document.getElementById('minimapContainer');
    if (!container) return;
    // When map mode is disabled, clear any highlights and reset plusMode
    if (!mapModeEnabled) {
        // remove edge highlights
        container.style.boxShadow = '';
        plusMode = null;
        return;
    }
    const rect = container.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    // Determine dimensions of each minimap cell within the container
    const cellWidth = rect.width / minimapCols;
    const cellHeight = rect.height / minimapRows;
    const col = Math.floor(x / cellWidth);
    const row = Math.floor(y / cellHeight);
    // Validate cell indices and visibility
    if (row < 0 || row >= minimapRows || col < 0 || col >= minimapCols || !visibleCells[row] || !visibleCells[row][col]) {
        // Clear highlights and reset mode
        container.style.boxShadow = '';
        plusMode = null;
        return;
    }
    // Position within the cell
    const xInCell = x - col * cellWidth;
    const yInCell = y - row * cellHeight;
    // Determine whether each border of this cell is exposed (no visible neighbour)
    const leftExposed = (col === 0) || (col > 0 && visibleCells[row] && !visibleCells[row][col - 1]);
    const rightExposed = (col === minimapCols - 1) || (col < minimapCols - 1 && visibleCells[row] && !visibleCells[row][col + 1]);
    const topExposed = (row === 0) || (row > 0 && visibleCells[row - 1] && !visibleCells[row - 1][col]);
    const bottomExposed = (row === minimapRows - 1) || (row < minimapRows - 1 && visibleCells[row + 1] && !visibleCells[row + 1][col]);
    // Use a dynamic threshold relative to each mini canvas to detect proximity
    // to its edges.  When the pointer is within this threshold of an edge,
    // the corresponding side is considered "hovered".  This mirrors the
    // behaviour of the original plus icons, which appeared when the cursor
    // was near the edge of a specific canvas.  The threshold is 30% of
    // the smaller dimension of the cell to provide a generous hotspot.
    const threshold = Math.min(cellWidth, cellHeight) * 0.3;
    const nearLeftEdge = xInCell < threshold;
    const nearRightEdge = xInCell > cellWidth - threshold;
    const nearTopEdge = yInCell < threshold;
    const nearBottomEdge = yInCell > cellHeight - threshold;
    // Determine which edge of this cell is being hovered and set plusMode
    // accordingly.  For left/right, the action is to insert or reveal a
    // column; for top/bottom, the action is to insert or reveal a row.  The
    // insertAt index indicates where the new row/column should be added.
    let mode = null;
    let side = null;
    let reveal = false;
    let insertAt = null;
    if (nearLeftEdge && leftExposed) {
        mode = 'col';
        side = 'left';
        // If a hidden cell exists immediately to the left, reveal it instead
        reveal = (col > 0 && visibleCells[row] && !visibleCells[row][col - 1]);
        insertAt = 0;
    } else if (nearRightEdge && rightExposed) {
        mode = 'col';
        side = 'right';
        // If a hidden cell exists immediately to the right, reveal it
        reveal = (col < minimapCols - 1 && visibleCells[row] && !visibleCells[row][col + 1]);
        insertAt = minimapCols;
    } else if (nearTopEdge && topExposed) {
        mode = 'row';
        side = 'top';
        // Reveal a hidden cell above if present
        reveal = (row > 0 && visibleCells[row - 1] && !visibleCells[row - 1][col]);
        insertAt = 0;
    } else if (nearBottomEdge && bottomExposed) {
        mode = 'row';
        side = 'bottom';
        // Reveal a hidden cell below if present
        reveal = (row < minimapRows - 1 && visibleCells[row + 1] && !visibleCells[row + 1][col]);
        insertAt = minimapRows;
    }
    if (mode) {
        // When hovering near an exposed edge, record expansion details
        plusMode = { type: mode, side: side, insertAt: insertAt, reveal: reveal, targetRow: row, targetCol: col };
        // Show a green highlight bar along the edge where expansion will occur.
        // Reuse the minimapPlus element to render this bar.  The bar is
        // positioned absolutely within the minimap container and sized
        // according to the cell dimensions.  Its thickness is a fixed
        // number of pixels.
        const plusEl = document.getElementById('minimapPlus');
        if (plusEl) {
            // Thickness of the glow bar in pixels.  A moderate value
            // provides a visible highlight without overwhelming the UI.
            const highlightThickness = 6;
            // Compute bar dimensions and position based on the hovered cell
            let barWidth, barHeight, barLeft, barTop;
            if (mode === 'col') {
                // Vertical bar for column insertion
                barWidth = highlightThickness;
                barHeight = cellHeight;
                if (side === 'left') {
                    barLeft = col * cellWidth - highlightThickness;
                } else {
                    // side === 'right'
                    barLeft = (col + 1) * cellWidth;
                }
                barTop = row * cellHeight;
            } else {
                // Horizontal bar for row insertion
                barWidth = cellWidth;
                barHeight = highlightThickness;
                if (side === 'top') {
                    barTop = row * cellHeight - highlightThickness;
                } else {
                    // side === 'bottom'
                    barTop = (row + 1) * cellHeight;
                }
                barLeft = col * cellWidth;
            }
            // Remove any previous '+' symbol to avoid drawing it inside the bar
            plusEl.textContent = '';
            // Apply computed styles
            plusEl.style.width = barWidth + 'px';
            plusEl.style.height = barHeight + 'px';
            plusEl.style.left = barLeft + 'px';
            plusEl.style.top = barTop + 'px';
            plusEl.style.background = 'rgba(0, 255, 0, 0.6)';
            plusEl.style.border = 'none';
            plusEl.style.borderRadius = '0';
            plusEl.style.display = 'block';
            plusEl.style.pointerEvents = 'none';
            // Optionally add a soft glow using a box shadow
            plusEl.style.boxShadow = '0 0 12px rgba(0, 255, 0, 0.8)';
            // Ensure the highlight bar sits above the mini canvases
            plusEl.style.zIndex = '40';
        }
        // Clear any previous mini canvas highlight
        if (highlightedMiniCanvas) {
            highlightedMiniCanvas.style.boxShadow = '';
            highlightedMiniCanvas = null;
        }
    } else {
        // Not near any exposed edge; hide the highlight bar and reset state
        const plusEl = document.getElementById('minimapPlus');
        if (plusEl) {
            plusEl.style.display = 'none';
            plusEl.style.pointerEvents = 'none';
        }
        // Remove highlight from previously highlighted mini canvas
        if (highlightedMiniCanvas) {
            highlightedMiniCanvas.style.boxShadow = '';
            highlightedMiniCanvas = null;
        }
        plusMode = null;
    }
}

/** Hide the plus icon when the mouse leaves the minimap container. */
function handleMinimapMouseLeave() {
    // When the mouse leaves the minimap container, clear any edge
    // highlights and reset plusMode.  Also hide the standalone plus
    // element if present (though it is not used for expansion in the
    // new edge‑highlight scheme).
    const container = document.getElementById('minimapContainer');
    if (container) {
        // Remove any container‑level glow.  We no longer highlight the
        // minimap container itself.
        container.style.boxShadow = '';
    }
    const plus = document.getElementById('minimapPlus');
    if (plus) {
        plus.style.display = 'none';
        plus.style.pointerEvents = 'none';
    }
    // Remove highlight from the previously highlighted mini canvas
    if (highlightedMiniCanvas) {
        highlightedMiniCanvas.style.boxShadow = '';
        highlightedMiniCanvas = null;
    }
    plusMode = null;
}

/**
 * Handle clicks on the minimap container.  When plusMode is set (i.e.
 * the user is hovering near an exposed edge), treat the click as an
 * expansion or reveal action by delegating to handlePlusClick().  If
 * plusMode is null, do nothing so that the click may be handled by
 * mini canvas elements to switch the active region.
 * @param {MouseEvent} e - The click event.
 */
function handleMinimapClick(e) {
    if (!plusMode) {
        return;
    }
    // Prevent this click from also triggering minimap canvas switches
    e.stopPropagation();
    handlePlusClick(e);
}

/** Handle clicks on the minimap plus icon.  Depending on the current
 * plusMode, add a row or column.
 */
function handlePlusClick(e) {
    e.stopPropagation();
    if (!plusMode) return;
    // Based on plusMode, reveal an existing hidden cell or insert a new row/column.
    const row = plusMode.targetRow;
    const col = plusMode.targetCol;
    if (plusMode.type === 'col') {
        if (plusMode.reveal) {
            // Reveal neighbouring hidden cell without expanding the grid.  We
            // still need to preserve the current grid wall/exit sets
            // because createMinimapGrid() and initializePathfinding()
            // will reset the grid manager.  Save copies of the
            // gridCellWalls, gridCellExits and destination map.
            if (plusMode.side === 'left' && col > 0) {
                visibleCells[row][col - 1] = true;
            } else if (plusMode.side === 'right' && col < minimapCols - 1) {
                visibleCells[row][col + 1] = true;
            }
            if (typeof window !== 'undefined') window.visibleCells = visibleCells;
            const preservedWalls = gridManager ? Array.from(gridManager.gridCellWalls) : [];
            const preservedExits = gridManager ? Array.from(gridManager.gridCellExits) : [];
            const preservedDestMap = new Map();
            for (const [key, destObj] of gridExitDestMap.entries()) {
                preservedDestMap.set(key, destObj);
            }
            // Rebuild minimap and UI
            createMinimapGrid();
            if (typeof initializeMiniMaps === 'function') initializeMiniMaps();
            updateViewOffsets();
            render();
            updateUI();
            if (typeof renderMinimaps === 'function') renderMinimaps();
            // Recompute pathfinding to apply updated blocked regions.  This
            // resets gridCellWalls/Exits so we must restore them afterwards.
            if (typeof initializePathfinding === 'function') initializePathfinding();
            // Restore preserved grid cell sets and destination map
            if (gridManager) {
                gridManager.gridCellWalls = new Set(preservedWalls);
                gridManager.gridCellExits = new Set(preservedExits);
            }
            gridExitDestMap = preservedDestMap;
            if (typeof window !== 'undefined') window.gridExitDestMap = gridExitDestMap;
            // Rebuild grid state: reinitialize and reapply obstacles, then
            // apply restored grid walls
            if (gridManager) {
                gridManager.initializeGrid();
                if (Array.isArray(walls)) {
                    for (const wall of walls) {
                        gridManager.markLineBlocked(wall.x1, wall.y1, wall.x2, wall.y2);
                    }
                }
                if (Array.isArray(fires)) {
                    for (const fire of fires) {
                        gridManager.markCircleBlocked(fire.x, fire.y, fire.radius + 20);
                    }
                }
                gridManager.applyGridCellWalls();
            }
            
        } else {
            // Insert a new column at the appropriate side
            if (plusMode.side === 'left') {
                // When inserting a column on the left, we need to shift all
                // world‑space objects (agents, walls, grid walls/exits, etc.)
                // to the right by one canvas width.  Because
                // insertMinimapColumn() will reset the gridManager via
                // initializePathfinding(), we preserve the existing
                // gridCellWalls and gridCellExits before inserting the new
                // column, then reapply them after initialization.  This
                // prevents grid walls and exits from disappearing when
                // expanding the minimap.

                // Capture the current number of columns before insertion
                const prevCols = minimapCols;

                // Preserve grid cell walls, exits and exit destinations before
                // initialization.  Use shallow copies because objects will
                // be mutated when shifting.
                const preservedWalls = gridManager ? Array.from(gridManager.gridCellWalls) : [];
                const preservedExits = gridManager ? Array.from(gridManager.gridCellExits) : [];
                const preservedDestMap = new Map();
                for (const [key, destObj] of gridExitDestMap.entries()) {
                    preservedDestMap.set(key, destObj);
                }
                // Insert the new column at the left.  This calls
                // initializePathfinding() internally and rebuilds the
                // minimap/grid.  After this call, gridManager is reset
                // and gridCellWalls/Exits are empty.
                insertMinimapColumn(0, row);
                // Determine how many grid cells correspond to one canvas
                // width.  Use the new gridManager's cellSize.
                const cellSize = gridManager && gridManager.cellSize ? gridManager.cellSize : gridSize;
                const shiftXCells = Math.round(canvas.width / cellSize);
                // Reconstruct wall and exit sets shifted to the right.
                const newWallsSet = new Set();
                for (const key of preservedWalls) {
                    const [gx, gy] = key.split(',').map(Number);
                    newWallsSet.add(`${gx + shiftXCells},${gy}`);
                }
                const newExitsSet = new Set();
                const newDestMap = new Map();
                for (const key of preservedExits) {
                    const [gx, gy] = key.split(',').map(Number);
                    const newKey = `${gx + shiftXCells},${gy}`;
                    newExitsSet.add(newKey);
                    if (preservedDestMap.has(key)) {
                        const destObj = preservedDestMap.get(key);
                        // Don't shift coordinates here - shiftWorldObjects will do it
                        // Just update the gridKey and move to new map key
                        if (destObj.gridKey) {
                            destObj.gridKey = newKey;
                        }
                        newDestMap.set(newKey, destObj);
                    }
                }
                // Apply the shifted sets to the new grid manager
                if (gridManager) {
                    gridManager.gridCellWalls = newWallsSet;
                    gridManager.gridCellExits = newExitsSet;
                }
                gridExitDestMap = newDestMap;
                if (typeof window !== 'undefined') {
                    window.gridExitDestMap = gridExitDestMap;
                }
                // Shift regular world objects (agents, walls, doors, fires,
                // destinations) by one canvas width to the right.  Use
                // shiftWorldObjects() to avoid modifying grid cell
                // collections, which we have manually adjusted above.
                shiftWorldObjects(canvas.width, 0);
                // After shifting world objects, update the mapIndex of all
                // objects to reflect the new minimap column inserted at
                // the left.  Without this, objects anchored to a
                // specific minimap cell would incorrectly appear in the
                // newly inserted column.  Pass the previous column
                // count so that indices can be recalculated.
                updateMapIndicesAfterInsertColumnLeft(prevCols);
                // Rebuild the grid: reset cell state and reapply
                // traditional walls and fires, then apply the shifted
                // grid cell walls.  This keeps the grid in sync with
                // the updated sets.
                if (gridManager) {
                // Use updatePathfinding() to reset and reapply walls and
                // other obstacles, respecting repulsion breaks.  If
                // updatePathfinding is unavailable, fall back to
                // manual reapplication (without break handling).
                
                    gridManager.initializeGrid();
                    if (Array.isArray(walls)) {
                        for (const wall of walls) {
                            gridManager.markLineBlocked(wall.x1, wall.y1, wall.x2, wall.y2);
                        }
                    }
                    if (Array.isArray(fires)) {
                        for (const fire of fires) {
                            gridManager.markCircleBlocked(fire.x, fire.y, fire.radius + 20);
                        }
                    }
                    gridManager.applyGridCellWalls();
                }
            
                // Update the view offsets and redraw the UI.  The
                // insertMinimapColumn() call already updated
                // activeMiniMapIndex, so updateViewOffsets() will shift the
                // viewport accordingly.
                updateViewOffsets();
                render();
                updateUI();
                if (typeof renderMinimaps === 'function') renderMinimaps();
            } else if (plusMode.side === 'right') {
                // Insert a new column at the far right.  When adding a
                // column on the right, insertMinimapColumn() will call
                // initializePathfinding(), which resets the grid manager
                // and clears any existing gridCellWalls and gridCellExits.
                // To preserve grid walls and exits, we save them
                // beforehand and restore them afterwards.  Because the
                // world does not shift for right expansions, the keys do
                // not need to be adjusted.
                const preservedWalls = gridManager ? Array.from(gridManager.gridCellWalls) : [];
                const preservedExits = gridManager ? Array.from(gridManager.gridCellExits) : [];
                const preservedDestMap = new Map();
                for (const [key, destObj] of gridExitDestMap.entries()) {
                    preservedDestMap.set(key, destObj);
                }
                insertMinimapColumn(minimapCols, row);
                // Restore preserved grid walls and exits
                if (gridManager) {
                    const newWallsSet = new Set(preservedWalls);
                    const newExitsSet = new Set(preservedExits);
                    gridManager.gridCellWalls = newWallsSet;
                    gridManager.gridCellExits = newExitsSet;
                }
                gridExitDestMap = preservedDestMap;
                if (typeof window !== 'undefined') {
                    window.gridExitDestMap = gridExitDestMap;
                }
                // Rebuild grid state and reapply obstacles and shifted walls
                if (gridManager) {
                    // Use updatePathfinding() to reapply walls and other
                    // obstacles respecting repulsion breaks.  Fall back
                    // to manual application if updatePathfinding is not defined.
                    gridManager.initializeGrid();
                    if (Array.isArray(walls)) {
                        for (const wall of walls) {
                            gridManager.markLineBlocked(wall.x1, wall.y1, wall.x2, wall.y2);
                        }
                    }
                    if (Array.isArray(fires)) {
                        for (const fire of fires) {
                            gridManager.markCircleBlocked(fire.x, fire.y, fire.radius + 20);
                        }
                    }
                    gridManager.applyGridCellWalls();
                }
                // Compute the new column index (original col + 1) and update
                // the active minimap index.  Note: minimapCols has been
                // incremented by insertMinimapColumn() so this calculation
                // uses the updated column count.
                const newCol = plusMode.targetCol + 1;
                activeMiniMapIndex = plusMode.targetRow * minimapCols + newCol;
                // Update view offsets and redraw the UI to reflect the
                // newly selected region.  When renderMinimaps is
                // available, call it to refresh the minimap thumbnails.
                updateViewOffsets();
                render();
                updateUI();
                if (typeof renderMinimaps === 'function') renderMinimaps();
            }
        }
    } else if (plusMode.type === 'row') {
        if (plusMode.reveal) {
            // Reveal a hidden neighbouring row.  Preserve grid wall/exit
            // sets before rebuilding the minimap and grid.  Without
            // preservation, initializePathfinding() would clear them.
            if (plusMode.side === 'top' && row > 0) {
                visibleCells[row - 1][col] = true;
            } else if (plusMode.side === 'bottom' && row < minimapRows - 1) {
                visibleCells[row + 1][col] = true;
            }
            if (typeof window !== 'undefined') window.visibleCells = visibleCells;
            const preservedWalls = gridManager ? Array.from(gridManager.gridCellWalls) : [];
            const preservedExits = gridManager ? Array.from(gridManager.gridCellExits) : [];
            const preservedDestMap = new Map();
            for (const [key, destObj] of gridExitDestMap.entries()) {
                preservedDestMap.set(key, destObj);
            }
            createMinimapGrid();
            if (typeof initializeMiniMaps === 'function') initializeMiniMaps();
            updateViewOffsets();
            render();
            updateUI();
            if (typeof renderMinimaps === 'function') renderMinimaps();
            if (typeof initializePathfinding === 'function') initializePathfinding();
            // Restore preserved sets and dest map
            if (gridManager) {
                gridManager.gridCellWalls = new Set(preservedWalls);
                gridManager.gridCellExits = new Set(preservedExits);
            }
            gridExitDestMap = preservedDestMap;
            if (typeof window !== 'undefined') window.gridExitDestMap = gridExitDestMap;
            if (gridManager) {
                // Use updatePathfinding() to reapply obstacles respecting
                // repulsion breaks; fall back if unavailable.  We do not
                // call initializeGrid() here because updatePathfinding()
                // will reset the grid itself.
            
                gridManager.initializeGrid();
                if (Array.isArray(walls)) {
                    for (const wall of walls) {
                        gridManager.markLineBlocked(wall.x1, wall.y1, wall.x2, wall.y2);
                    }
                }
                if (Array.isArray(fires)) {
                    for (const fire of fires) {
                        gridManager.markCircleBlocked(fire.x, fire.y, fire.radius + 20);
                    }
                }
                gridManager.applyGridCellWalls();
            }
        
        } else {
            if (plusMode.side === 'top') {
                // Insert a new row at the top.  Preserve grid cell walls
                // and exits before initialization and reapply them after
                // shifting to ensure they do not disappear.  Then shift
                // world objects downward by one canvas height.
                // Capture the current number of rows before insertion.  This
                // will be used later to adjust mapIndex values when
                // inserting a row at the top shifts all existing rows
                // downward by one.
                const prevRows = minimapRows;
                const preservedWalls = gridManager ? Array.from(gridManager.gridCellWalls) : [];
                const preservedExits = gridManager ? Array.from(gridManager.gridCellExits) : [];
                const preservedDestMap = new Map();
                for (const [key, destObj] of gridExitDestMap.entries()) {
                    preservedDestMap.set(key, destObj);
                }
                insertMinimapRow(0, col);
                const cellSize2 = gridManager && gridManager.cellSize ? gridManager.cellSize : gridSize;
                const shiftYCells = Math.round(canvas.height / cellSize2);
                // Shift grid cell sets downward
                const newWallsSet2 = new Set();
                for (const key of preservedWalls) {
                    const [gx, gy] = key.split(',').map(Number);
                    newWallsSet2.add(`${gx},${gy + shiftYCells}`);
                }
                const newExitsSet2 = new Set();
                const newDestMap2 = new Map();
                for (const key of preservedExits) {
                    const [gx, gy] = key.split(',').map(Number);
                    const newKey = `${gx},${gy + shiftYCells}`;
                    newExitsSet2.add(newKey);
                    if (preservedDestMap.has(key)) {
                        const destObj = preservedDestMap.get(key);
                        // Don't shift coordinates here - shiftWorldObjects will do it
                        // Just update the gridKey and move to new map key
                        if (destObj.gridKey) {
                            destObj.gridKey = newKey;
                        }
                        newDestMap2.set(newKey, destObj);
                    }
                }
                if (gridManager) {
                    gridManager.gridCellWalls = newWallsSet2;
                    gridManager.gridCellExits = newExitsSet2;
                }
                gridExitDestMap = newDestMap2;
                if (typeof window !== 'undefined') {
                    window.gridExitDestMap = gridExitDestMap;
                }
                // Shift world objects down by one canvas height.  Use
                // shiftWorldObjects() to avoid double‑shifting grid cell
                // collections.
                shiftWorldObjects(0, canvas.height);
                // After shifting world objects for a new top row, update
                // the mapIndex of all objects so that they remain bound
                // to their original minimap region.  Use the number of
                // rows prior to insertion to compute the new indices.
                updateMapIndicesAfterInsertRowTop(prevRows);
                // Rebuild grid state: reset cell state and reapply
                // traditional obstacles, then apply shifted grid cell walls.
                if (gridManager) {
                    // Use updatePathfinding() for grid rebuild to respect repulsion breaks

                    gridManager.initializeGrid();
                    if (Array.isArray(walls)) {
                        for (const wall of walls) {
                            gridManager.markLineBlocked(wall.x1, wall.y1, wall.x2, wall.y2);
                        }
                    }
                    if (Array.isArray(fires)) {
                        for (const fire of fires) {
                            gridManager.markCircleBlocked(fire.x, fire.y, fire.radius + 20);
                        }
                    }
                    gridManager.applyGridCellWalls();
                }
                
                // Update view offsets and redraw
                updateViewOffsets();
                render();
                updateUI();
                if (typeof renderMinimaps === 'function') renderMinimaps();
            } else if (plusMode.side === 'bottom') {
                // Insert a new row at the bottom.  Adding a row on the
                // bottom calls initializePathfinding() internally, which
                // resets gridCellWalls and gridCellExits.  Preserve these
                // sets and restore them after insertion.  No shift of
                // keys is needed because the world remains in place.
                const preservedWalls = gridManager ? Array.from(gridManager.gridCellWalls) : [];
                const preservedExits = gridManager ? Array.from(gridManager.gridCellExits) : [];
                const preservedDestMap = new Map();
                for (const [key, destObj] of gridExitDestMap.entries()) {
                    preservedDestMap.set(key, destObj);
                }
                insertMinimapRow(minimapRows, col);
                // Restore preserved grid cell sets
                if (gridManager) {
                    gridManager.gridCellWalls = new Set(preservedWalls);
                    gridManager.gridCellExits = new Set(preservedExits);
                }
                gridExitDestMap = preservedDestMap;
                if (typeof window !== 'undefined') {
                    window.gridExitDestMap = gridExitDestMap;
                }
                // Rebuild the grid: reinitialize and reapply obstacles and walls
                if (gridManager) {
                    gridManager.initializeGrid();
                    if (Array.isArray(walls)) {
                        for (const wall of walls) {
                            gridManager.markLineBlocked(wall.x1, wall.y1, wall.x2, wall.y2);
                        }
                    }
                    if (Array.isArray(fires)) {
                        for (const fire of fires) {
                            gridManager.markCircleBlocked(fire.x, fire.y, fire.radius + 20);
                        }
                    }
                    gridManager.applyGridCellWalls();
                }
                // Update the active minimap index to the newly created row
                const newRow = plusMode.targetRow + 1;
                activeMiniMapIndex = newRow * minimapCols + plusMode.targetCol;
                updateViewOffsets();
                render();
                updateUI();
                if (typeof renderMinimaps === 'function') renderMinimaps();
            }
        }
    }
    // Hide plus icon and reset mode
    const plusIcon = document.getElementById('minimapPlus');
    if (plusIcon) {
        plusIcon.style.display = 'none';
        plusIcon.style.pointerEvents = 'none';
    }
    plusMode = null;
}

// Attach handlers to the minimap container and plus icon once the
// document is ready.  Because the DOM may not yet contain these
// elements when the script loads, wrap in a timeout or use DOMContentLoaded.
document.addEventListener('DOMContentLoaded', () => {
    const container = document.getElementById('minimapContainer');
    const plus = document.getElementById('minimapPlus');
    if (container) {
        // Listen for mousemove to update edge highlight and plusMode
        container.addEventListener('mousemove', handleMinimapMouseMove);
        container.addEventListener('mouseleave', handleMinimapMouseLeave);
        // Listen for clicks on the container itself to expand or reveal
        // a new minimap cell based on the current plusMode.  When
        // plusMode is null, the click will fall through to mini
        // canvas handlers (switchMiniMap).
        container.addEventListener('click', handleMinimapClick);
    }
    // The standalone plus element is no longer used for expansion.
    // We still hide it and remove its click listener to avoid
    // interference.
    if (plus) {
        plus.style.display = 'none';
        plus.style.pointerEvents = 'none';
        plus.removeEventListener('click', handlePlusClick);
    }
});
// End of for loop (no closing brace needed here)

/**
 * Initialize the minimap system. Creates four minimap objects representing
 * sub-regions and attaches click handlers to the minimap canvas elements
 * defined in the HTML. The first minimap uses the current global state;
 * the others start empty with new GridManagers. Call this function once
 * after the page has loaded and the gridManager has been created.
 */
function initializeMiniMaps() {
    // Ensure gridManager exists before initializing. Without a grid manager
    // we cannot compute scaling for minimap thumbnails. If gridManager is
    // not ready yet, defer initialization.
    if (!gridManager || typeof gridManager.cellSize === 'undefined') {
        setTimeout(initializeMiniMaps, 100);
        return;
    }
    // Always recreate the minimap grid based on the current minimap
    // dimensions.  This will remove any existing canvases and plus icons
    // and generate new ones sized appropriately.
    createMinimapGrid();
    // Attach click handlers to each minimap canvas.  Each handler simply
    // switches the view to the corresponding quadrant.  No separate
    // simulation state is stored per minimap; the entire world is one
    // continuous map.
    const totalMini = minimapCols * minimapRows;
    for (let i = 0; i < totalMini; i++) {
        const row = Math.floor(i / minimapCols);
        const col = i % minimapCols;
        const miniCanvas = document.getElementById('miniCanvas' + i);
        if (!miniCanvas) continue;
        // Hide or show canvases based on visibility matrix.  Use
        // visibility rather than display to preserve grid structure.
        if (visibleCells[row] && !visibleCells[row][col]) {
            miniCanvas.style.visibility = 'hidden';
            miniCanvas.style.pointerEvents = 'none';
            miniCanvas.style.opacity = '0';
            continue;
        }
        // Ensure visible canvases have proper visibility, opacity and pointer events
        miniCanvas.style.visibility = 'visible';
        miniCanvas.style.opacity = mapModeEnabled ? '1' : '0.3';
        miniCanvas.style.pointerEvents = mapModeEnabled ? 'auto' : 'none';
        // Attach click handler
        miniCanvas.addEventListener('click', (e) => {
            // If the user is hovering near an exposed edge (plusMode is set),
            // interpret the click as a request to expand or reveal a new
            // minimap cell.  Delegate to handlePlusClick(), which will
            // update the grid accordingly.  Otherwise, treat the click as
            // a request to switch the active minimap.
            if (plusMode) {
                handlePlusClick(e);
            } else {
                e.stopPropagation();
                switchMiniMap(i);
            }
        });
    }
    // Set initial view offsets - preserve current index if valid, otherwise reset to 0
    const total = minimapCols * minimapRows;
    if (activeMiniMapIndex >= total) {
        activeMiniMapIndex = 0;
    }
    // Ensure window.activeMiniMapIndex is in sync
    if (typeof window !== 'undefined') {
        window.activeMiniMapIndex = activeMiniMapIndex;
    }
    updateViewOffsets();
    // Initial render of minimaps
    if (typeof renderMinimaps === 'function') {
        renderMinimaps();
    }
    // Set initial opacity and pointer events for minimap canvases based on map mode
    for (let i = 0; i < totalMini; i++) {
        const miniCanvas = document.getElementById('miniCanvas' + i);
        if (miniCanvas) {
            miniCanvas.style.opacity = mapModeEnabled ? '1' : '0.3';
            miniCanvas.style.pointerEvents = mapModeEnabled ? 'auto' : 'none';
        }
    }
}

/**
 * Switch the main simulation to the specified minimap index. Saves the
 * current global state into the previously active minimap, then replaces
 * the global variables with the state stored in the selected minimap. The
 * pathfinding grid and UI are updated accordingly. If the selected index
 * is already active, no action is taken.
 * @param {number} index - The index of the minimap to activate (0-3).
 */
function switchMiniMap(index) {
    // If map mode is disabled, ignore minimap interactions entirely
    if (!mapModeEnabled) {
        return;
    }
    // If selecting the currently active minimap, do nothing
    if (index === activeMiniMapIndex) return;
    activeMiniMapIndex = index;
    // Update the view offsets based on the selected quadrant
    updateViewOffsets();

    // When switching the active minimap, force Type 7 (and other informed
    // navigators) to recalculate their paths by bumping the global
    // pathVersion counter.  Agents compare their lastKnownPathVersion to
    // window.pathVersion and request new paths when it changes.  Without
    // this update, Type 7 agents may continue following a path based on
    // the previous spotlight, causing them to backtrack or get stuck at
    // canvas borders.  Incrementing the version ensures they recompute
    // their route using the current spotlight region.
    if (typeof window !== 'undefined') {
        if (typeof window.pathVersion === 'undefined') {
            window.pathVersion = 1;
        } else {
            window.pathVersion++;
        }
    }
    // Re-render the main canvas and UI
    render();
    updateUI();
    // Update minimap highlights
    if (typeof renderMinimaps === 'function') {
        renderMinimaps();
    }
}

// Expose switchMiniMap to the global window so that it can be invoked from
// inline HTML attributes (e.g., onclick handlers on minimap canvases).  Without
// this export, the function would remain scoped to this module and be
// inaccessible from HTML markup.
if (typeof window !== 'undefined') {
    window.switchMiniMap = switchMiniMap;
}

/**
 * Compute the view offsets (top-left world coordinates) for the current
 * active minimap index.  Quadrants are arranged as follows:
 * 0 = top-left, 1 = top-right, 2 = bottom-left, 3 = bottom-right.
 * The offsets are exported to the global window for use by other
 * modules such as agents.js.
 */
function updateViewOffsets() {
    // When map mode is disabled, always show the single canvas view (no offset)
    if (!mapModeEnabled) {
        // When map mode is disabled, always show the single canvas view
        // (no offset).  The world origin is anchored at (0,0).
        viewOffsetX = 0;
        viewOffsetY = 0;
    } else {
        // Compute row and column based on the current minimap grid.  Each
        // minimap cell corresponds to a viewport the size of the
        // simulation canvas.  Panning between cells shifts the view by
        // one canvas width/height regardless of the underlying world
        // dimensions.  This prevents objects from shifting when rows or
        // columns are added.
        const col = activeMiniMapIndex % minimapCols;
        const row = Math.floor(activeMiniMapIndex / minimapCols);
        // const simCanvas = (typeof window !== 'undefined' && window.canvas) ? window.canvas : (typeof canvas !== 'undefined' ? canvas : null);
        // const regionW = simCanvas ? simCanvas.width : 0;
        // const regionH = simCanvas ? simCanvas.height : 0;
        // viewOffsetX = col * regionW;
        // viewOffsetY = row * regionH;
        viewOffsetX = col * canvas.width;
        viewOffsetY = row * canvas.height;
    }
    if (typeof window !== 'undefined') {
        // Export the current view offsets so other modules (e.g. animation.js) can
        // translate world objects relative to the visible quadrant.  Always
        // update these values when the active minimap changes.
        window.viewOffsetX = viewOffsetX;
        window.viewOffsetY = viewOffsetY;
        // Also expose the active minimap index and grid dimensions.  Several
        // modules (agents.js, grid.js, animation.js) inspect these globals to
        // determine which minimap is selected and how many columns/rows
        // comprise the minimap grid.  Without keeping these globals in sync
        // with the local state, objects created or rendered while map mode is
        // active may default to the first minimap (index 0), leading to
        // mismatched world coordinates and an empty main canvas when
        // switching quadrants.  See issue described by user where the canvas
        // appears blank after clicking another minimap cell.  Restoring the
        // assignment of these values resolves the inconsistency.
        window.activeMiniMapIndex = activeMiniMapIndex;
        window.minimapCols = minimapCols;
        window.minimapRows = minimapRows;
    }
}

/**
 * Render scaled-down previews of each minimap onto their respective canvas
 * elements. This function iterates over the miniMaps array, drawing
 * grid cell walls in white and exits in green. The currently active
 * minimap is highlighted with a yellow border. If minimap canvases are
 * missing, the function safely skips them.
 */
function renderMinimaps() {
    // Base dimensions of a single minimap region.  Each minimap cell
    // corresponds to a viewport the size of the main canvas.  Use
    // canvas.width and canvas.height as the region extents regardless
    // of the underlying world size.  This prevents objects from
    // shifting when the minimap grid expands.  For each minimap cell
    // compute an offset and scale objects accordingly.
    const regionWidth = canvas.width;
    const regionHeight = canvas.height;
    const total = minimapCols * minimapRows;
    for (let i = 0; i < total; i++) {
        const miniCanvas = document.getElementById('miniCanvas' + i);
        if (!miniCanvas) continue;
        const row = Math.floor(i / minimapCols);
        const col = i % minimapCols;
        // Skip hidden cells
        if (visibleCells[row] && !visibleCells[row][col]) continue;
        const mctx = miniCanvas.getContext('2d');
        const w = miniCanvas.width;
        const h = miniCanvas.height;
        // Clear background
        mctx.fillStyle = '#0a0a0a';
        mctx.fillRect(0, 0, w, h);
        // Compute offset for this cell
        const offsetX = col * regionWidth;
        const offsetY = row * regionHeight;
        // Compute scaling factors
        const scaleX = w / regionWidth;
        const scaleY = h / regionHeight;
        // NOTE: Grid lines are NOT drawn on minimap - they are only shown on main canvas.
        // Only grid cell walls (blocked cells) and grid exits are shown on minimap.
        // Draw blocked cells (grid cell walls) as semi‑transparent red - ALWAYS show regardless of grid checkbox
        if (gridManager && gridManager.grid && gridManager.gridCellWalls && gridManager.gridCellWalls.size > 0) {
            const cs = gridManager.cellSize;
            mctx.fillStyle = 'rgba(255, 0, 0, 0.5)';
            for (const key of gridManager.gridCellWalls) {
                const [gx, gy] = key.split(',').map(Number);
                const worldCx = (gx + 0.5) * cs;
                const worldCy = (gy + 0.5) * cs;
                // Skip if cell outside this minimap region
                if (worldCx + cs / 2 < offsetX || worldCx - cs / 2 > offsetX + regionWidth || worldCy + cs / 2 < offsetY || worldCy - cs / 2 > offsetY + regionHeight) {
                    continue;
                }
                const localX = (worldCx - cs / 2 - offsetX) * scaleX;
                const localY = (worldCy - cs / 2 - offsetY) * scaleY;
                mctx.fillRect(localX, localY, cs * scaleX, cs * scaleY);
            }
        }
        // Draw grid exits as semi‑transparent green rectangles - ALWAYS show regardless of grid checkbox
        if (gridManager && gridManager.gridCellExits && gridManager.gridCellExits.size > 0) {
            const cs = gridManager.cellSize;
            mctx.fillStyle = 'rgba(0, 255, 0, 0.5)';
            for (const key of gridManager.gridCellExits) {
                const [gx, gy] = key.split(',').map(Number);
                const worldCx = (gx + 0.5) * cs;
                const worldCy = (gy + 0.5) * cs;
                if (worldCx + cs / 2 < offsetX || worldCx - cs / 2 > offsetX + regionWidth || worldCy + cs / 2 < offsetY || worldCy - cs / 2 > offsetY + regionHeight) {
                    continue;
                }
                const localX = (worldCx - cs / 2 - offsetX) * scaleX;
                const localY = (worldCy - cs / 2 - offsetY) * scaleY;
                mctx.fillRect(localX, localY, cs * scaleX, cs * scaleY);
            }
        }
        // Draw wall segments within this region
        if (walls && walls.length > 0) {
            mctx.strokeStyle = '#ffffff';
            mctx.lineWidth = 1;
            for (const wall of walls) {
                // Skip invisible walls (e.g. fire barriers)
                if (wall.isInvisible) continue;
                // Determine bounding box of wall
                const minX = Math.min(wall.x1, wall.x2);
                const maxX = Math.max(wall.x1, wall.x2);
                const minY = Math.min(wall.y1, wall.y2);
                const maxY = Math.max(wall.y1, wall.y2);
                // Skip if completely outside this region
                if (maxX < offsetX || minX > offsetX + regionWidth || maxY < offsetY || minY > offsetY + regionHeight) continue;
                mctx.beginPath();
                mctx.moveTo((wall.x1 - offsetX) * scaleX, (wall.y1 - offsetY) * scaleY);
                mctx.lineTo((wall.x2 - offsetX) * scaleX, (wall.y2 - offsetY) * scaleY);
                mctx.stroke();
            }
        }

        // Draw roads and vehicle paths within this region
        // Roads are represented by line segments stored in the global
        // `roads` array.  Each road has start/end coordinates and may
        // optionally represent a vehicle path (isVehiclePath flag).  To
        // visualise them on the minimap, draw a simple line for each
        // road that intersects the current minimap quadrant.  Use a
        // distinct colour for vehicle paths to differentiate them from
        // physical roads.  Vehicle paths are drawn in green while
        // physical roads use a grey tone.  Intersection testing uses
        // the bounding box of each segment against the region bounds.
        if (typeof roads !== 'undefined' && roads && roads.length > 0) {
            for (const road of roads) {
                if (!road || !road.start || !road.end) continue;
                // Use spatial intersection to determine if road should be
                // rendered in this minimap cell.  Unlike walls which are
                // anchored to a single location, roads may span multiple
                // cells and should be visible on all cells they intersect.
                const sx = road.start.x;
                const sy = road.start.y;
                const ex = road.end.x;
                const ey = road.end.y;
                const minX = Math.min(sx, ex);
                const maxX = Math.max(sx, ex);
                const minY = Math.min(sy, ey);
                const maxY = Math.max(sy, ey);
                // Skip if the entire segment lies outside this minimap region
                if (maxX < offsetX || minX > offsetX + regionWidth || maxY < offsetY || minY > offsetY + regionHeight) {
                    continue;
                }
                // Choose stroke colour based on whether this is a vehicle path
                let roadColour = '#888888';
                if (road.isVehiclePath) {
                    // Green for vehicle paths
                    roadColour = '#00aa00';
                }
                mctx.strokeStyle = roadColour;
                mctx.lineWidth = 1;
                mctx.beginPath();
                mctx.moveTo((sx - offsetX) * scaleX, (sy - offsetY) * scaleY);
                mctx.lineTo((ex - offsetX) * scaleX, (ey - offsetY) * scaleY);
                mctx.stroke();
            }
        }

        // Draw crosswalks on the minimap.  Crosswalks are stored in the
        // `crosswalks` array and reference a parent road by index and a
        // parametric position along that road (t).  To visualise a
        // crosswalk, compute its centre point along the road and draw
        // several short white stripes oriented along the road direction
        // and spaced evenly across the road width.  Skip vehicle paths
        // because crosswalks only appear on physical roads.  Scale
        // coordinates to the minimap size and perform a simple bounding
        // check to avoid drawing crosswalks that do not intersect the
        // current minimap region.  This provides a clear indication of
        // crosswalk locations at a glance without duplicating the full
        // rendering logic from animation.js.
        if (typeof crosswalks !== 'undefined' && crosswalks && crosswalks.length > 0 && typeof roads !== 'undefined' && roads) {
            // Draw crosswalk stripes with a thin white stroke
            mctx.strokeStyle = '#ffffff';
            mctx.lineWidth = 1;
            for (const cw of crosswalks) {
                if (!cw) continue;
                const ri = cw.roadIndex;
                if (ri == null || !roads[ri]) continue;
                const road = roads[ri];
                // Skip drawing crosswalks on vehicle-only paths
                if (road.isVehiclePath) continue;
                // Use spatial intersection to determine visibility.
                // Calculate crosswalk position and check if it falls
                // within this minimap region.
                const sx = road.start.x;
                const sy = road.start.y;
                const ex = road.end.x;
                const ey = road.end.y;
                const dx = ex - sx;
                const dy = ey - sy;
                const len = Math.hypot(dx, dy);
                if (len < 1e-6) continue;
                const dUnitX = dx / len;
                const dUnitY = dy / len;
                const nUnitX = -dUnitY;
                const nUnitY = dUnitX;
                // Centre of the crosswalk in world coordinates
                const cx = sx + dx * cw.t;
                const cy = sy + dy * cw.t;
                // Determine the extents of the crosswalk across the road
                const halfW = road.halfWidth || 0;
                const cwStartX = cx - nUnitX * halfW;
                const cwStartY = cy - nUnitY * halfW;
                const cwEndX   = cx + nUnitX * halfW;
                const cwEndY   = cy + nUnitY * halfW;
                // Bounding box check for the crosswalk region
                const minCx = Math.min(cwStartX, cwEndX);
                const maxCx = Math.max(cwStartX, cwEndX);
                const minCy = Math.min(cwStartY, cwEndY);
                const maxCy = Math.max(cwStartY, cwEndY);
                if (maxCx < offsetX || minCx > offsetX + regionWidth || maxCy < offsetY || minCy > offsetY + regionHeight) {
                    continue;
                }
                // Number of stripes to draw.  A small number ensures
                // visibility at miniature scale
                const stripeCount = 3;
                // Stripe length determines how far along the road direction
                // each stripe extends.  Use a constant length; stripes
                // shorter than the main crosswalk representation to fit
                // within the minimap
                const stripeLength = 15;
                // Compute spacing across the road width.  Stripes are
                // evenly spaced from left to right between the road
                // boundaries.  Add one extra spacing unit at each end
                // (equivalent to dividing the width into (stripeCount + 1)
                // segments)
                const cwWidth = halfW * 2;
                const spacing = cwWidth / (stripeCount + 1);
                for (let j = 1; j <= stripeCount; j++) {
                    const offset = -halfW + j * spacing;
                    // Stripe centre point offset along the normal direction
                    const stripeCx = cx + nUnitX * offset;
                    const stripeCy = cy + nUnitY * offset;
                    // Endpoints along the road direction
                    const halfLen = stripeLength * 0.5;
                    const startX = stripeCx - dUnitX * halfLen;
                    const startY = stripeCy - dUnitY * halfLen;
                    const endX   = stripeCx + dUnitX * halfLen;
                    const endY   = stripeCy + dUnitY * halfLen;
                    mctx.beginPath();
                    mctx.moveTo((startX - offsetX) * scaleX, (startY - offsetY) * scaleY);
                    mctx.lineTo((endX - offsetX) * scaleX, (endY - offsetY) * scaleY);
                    mctx.stroke();
                }
            }
        }
        
        // Draw curved paths within this region
        if (typeof window.curvedPaths !== 'undefined' && window.curvedPaths && window.curvedPaths.length > 0) {
            mctx.strokeStyle = '#00ff00';
            mctx.lineWidth = 1;
            mctx.lineCap = 'round';
            
            for (const path of window.curvedPaths) {
                if (!path || path.points.length < 2) continue;
                
                // Check if path intersects this region (rough check)
                const start = path.getStart();
                const end = path.getEnd();
                const pathMinX = Math.min(start.x, end.x) - 50;
                const pathMaxX = Math.max(start.x, end.x) + 50;
                const pathMinY = Math.min(start.y, end.y) - 50;
                const pathMaxY = Math.max(start.y, end.y) + 50;
                
                if (pathMaxX < offsetX || pathMinX > offsetX + regionWidth ||
                    pathMaxY < offsetY || pathMinY > offsetY + regionHeight) {
                    continue;
                }
                
                // Draw the curved path
                mctx.beginPath();
                const startPos = path.getPosition(0);
                mctx.moveTo((startPos.x - offsetX) * scaleX, (startPos.y - offsetY) * scaleY);
                
                const steps = Math.max(10, path.segmentCount * 5);
                for (let s = 1; s <= steps; s++) {
                    const t = s / steps;
                    const pos = path.getPosition(t);
                    mctx.lineTo((pos.x - offsetX) * scaleX, (pos.y - offsetY) * scaleY);
                }
                mctx.stroke();
            }
        }
        
        // Draw curved vehicles within this region
        if (typeof window.curvedVehicles !== 'undefined' && window.curvedVehicles && window.curvedVehicles.length > 0) {
            for (const vehicle of window.curvedVehicles) {
                const vx = vehicle.position.x;
                const vy = vehicle.position.y;
                
                if (vx < offsetX - 20 || vx > offsetX + regionWidth + 20 ||
                    vy < offsetY - 20 || vy > offsetY + regionHeight + 20) {
                    continue;
                }
                
                // Draw vehicle as small rectangle
                mctx.save();
                mctx.translate((vx - offsetX) * scaleX, (vy - offsetY) * scaleY);
                mctx.rotate(vehicle.angle);
                mctx.fillStyle = vehicle.color;
                const vw = vehicle.length * scaleX;
                const vh = vehicle.width * scaleY;
                mctx.fillRect(-vw/2, -vh/2, vw, vh);
                mctx.restore();
            }
        }
        
        // Draw doors within this region
        if (doors && doors.length > 0) {
            mctx.strokeStyle = '#00ffff';
            mctx.lineWidth = 1;
            for (const door of doors) {
                const minX = Math.min(door.x1, door.x2);
                const maxX = Math.max(door.x1, door.x2);
                const minY = Math.min(door.y1, door.y2);
                const maxY = Math.max(door.y1, door.y2);
                if (maxX < offsetX || minX > offsetX + regionWidth || maxY < offsetY || minY > offsetY + regionHeight) continue;
                mctx.beginPath();
                mctx.moveTo((door.x1 - offsetX) * scaleX, (door.y1 - offsetY) * scaleY);
                mctx.lineTo((door.x2 - offsetX) * scaleX, (door.y2 - offsetY) * scaleY);
                mctx.stroke();
            }
        }
        // Draw fires within this region
        if (fires && fires.length > 0) {
            mctx.fillStyle = '#ff6600';
            for (const fire of fires) {
                const minX = fire.x - fire.radius;
                const maxX = fire.x + fire.radius;
                const minY = fire.y - fire.radius;
                const maxY = fire.y + fire.radius;
                if (maxX < offsetX || minX > offsetX + regionWidth || maxY < offsetY || minY > offsetY + regionHeight) continue;
                const size = fire.radius * 2;
                mctx.beginPath();
                mctx.arc((fire.x - offsetX) * scaleX, (fire.y - offsetY) * scaleY, (size * Math.max(scaleX, scaleY)) / 2, 0, Math.PI * 2);
                mctx.fill();
            }
        }
        // Draw destinations within this region
        if (destinations && destinations.length > 0) {
            mctx.strokeStyle = '#00ff66';
            mctx.lineWidth = 1;
            for (const dest of destinations) {
                const minX = dest.x - dest.radius;
                const maxX = dest.x + dest.radius;
                const minY = dest.y - dest.radius;
                const maxY = dest.y + dest.radius;
                if (maxX < offsetX || minX > offsetX + regionWidth || maxY < offsetY || minY > offsetY + regionHeight) continue;
                const r = dest.radius;
                mctx.beginPath();
                mctx.arc((dest.x - offsetX) * scaleX, (dest.y - offsetY) * scaleY, (r * Math.max(scaleX, scaleY)), 0, Math.PI * 2);
                mctx.stroke();
            }
        }
        // Draw potential destinations within this region (amber color)
        if (typeof window.potentialDestinations !== 'undefined' && window.potentialDestinations && window.potentialDestinations.length > 0) {
            mctx.strokeStyle = '#ffaa00';
            mctx.lineWidth = 1;
            for (const dest of window.potentialDestinations) {
                const minX = dest.x - dest.radius;
                const maxX = dest.x + dest.radius;
                const minY = dest.y - dest.radius;
                const maxY = dest.y + dest.radius;
                if (maxX < offsetX || minX > offsetX + regionWidth || maxY < offsetY || minY > offsetY + regionHeight) continue;
                const r = dest.radius;
                mctx.beginPath();
                mctx.arc((dest.x - offsetX) * scaleX, (dest.y - offsetY) * scaleY, (r * Math.max(scaleX, scaleY)), 0, Math.PI * 2);
                mctx.stroke();
            }
        }
        // Draw agents within this region
        if (agents && agents.length > 0) {
            mctx.fillStyle = '#ff9900';
            for (const agent of agents) {
                const minX = agent.x - (agent.radius || 8);
                const maxX = agent.x + (agent.radius || 8);
                const minY = agent.y - (agent.radius || 8);
                const maxY = agent.y + (agent.radius || 8);
                if (maxX < offsetX || minX > offsetX + regionWidth || maxY < offsetY || minY > offsetY + regionHeight) continue;
                const size = agent.radius || 8;
                mctx.beginPath();
                mctx.arc((agent.x - offsetX) * scaleX, (agent.y - offsetY) * scaleY, (size * Math.max(scaleX, scaleY)), 0, Math.PI * 2);
                mctx.fill();
            }
        }

        // Draw vehicles within this region
        if (typeof vehicles !== 'undefined' && vehicles && vehicles.length > 0) {
            mctx.fillStyle = '#00ccff';
            for (const vehicle of vehicles) {
                if (!vehicle) continue;
                const vx = vehicle.x;
                const vy = vehicle.y;
                const vlen = vehicle.length || 20;
                const vwid = vehicle.width || 10;
                const maxDim = Math.max(vlen, vwid);
                const minX = vx - maxDim;
                const maxX = vx + maxDim;
                const minY = vy - maxDim;
                const maxY = vy + maxDim;
                if (maxX < offsetX || minX > offsetX + regionWidth || maxY < offsetY || minY > offsetY + regionHeight) continue;
                // Draw vehicle as a small rectangle aligned to its direction
                const screenX = (vx - offsetX) * scaleX;
                const screenY = (vy - offsetY) * scaleY;
                const screenLen = vlen * Math.max(scaleX, scaleY);
                const screenWid = vwid * Math.max(scaleX, scaleY);
                mctx.save();
                mctx.translate(screenX, screenY);
                // Rotate to match vehicle direction if available
                if (typeof vehicle.angle === 'number') {
                    mctx.rotate(vehicle.angle);
                } else if (vehicle.start && vehicle.end) {
                    const dx = vehicle.end.x - vehicle.start.x;
                    const dy = vehicle.end.y - vehicle.start.y;
                    mctx.rotate(Math.atan2(dy, dx));
                }
                mctx.fillRect(-screenLen / 2, -screenWid / 2, screenLen, screenWid);
                mctx.restore();
            }
        }

        // Draw agent spawn points within this region.  Spawn points are
        // recorded as objects with x, y, type and mapIndex.  They are
        // visualised here as small grey circles to indicate where new
        // agents will appear.  Only draw spawn points whose mapIndex
        // matches the current minimap cell index.
        if (typeof spawnPoints !== 'undefined' && Array.isArray(spawnPoints) && spawnPoints.length > 0) {
            mctx.fillStyle = '#cccccc';
            for (const sp of spawnPoints) {
                if (!sp) continue;
                const spMap = (typeof sp.mapIndex === 'number') ? sp.mapIndex : 0;
                if (spMap !== i) continue;
                const px = sp.x;
                const py = sp.y;
                // Determine bounding box of spawn marker (use small radius 6)
                const radius = 6;
                const minX = px - radius;
                const maxX = px + radius;
                const minY = py - radius;
                const maxY = py + radius;
                if (maxX < offsetX || minX > offsetX + regionWidth || maxY < offsetY || minY > offsetY + regionHeight) continue;
                mctx.beginPath();
                mctx.arc((px - offsetX) * scaleX, (py - offsetY) * scaleY, (radius * Math.max(scaleX, scaleY)), 0, Math.PI * 2);
                mctx.fill();
            }
        }
        
        // Draw gates within this region
        if (typeof window.gates !== 'undefined' && window.gates && window.gates.length > 0) {
            for (const gate of window.gates) {
                if (!gate) continue;
                const gx = gate.x;
                const gy = gate.y;
                const gateWidth = gate.width || 30;
                // Check if gate is within this region
                const minX = gx - gateWidth;
                const maxX = gx + gateWidth;
                const minY = gy - gateWidth;
                const maxY = gy + gateWidth;
                if (maxX < offsetX || minX > offsetX + regionWidth || maxY < offsetY || minY > offsetY + regionHeight) continue;
                
                // Draw gate as a gold line
                const pass = gate.getPassVector ? gate.getPassVector() : { x: 1, y: 0 };
                const perpX = -pass.y;
                const perpY = pass.x;
                const halfW = gateWidth / 2;
                
                mctx.strokeStyle = '#FFD700';
                mctx.lineWidth = 2;
                mctx.beginPath();
                mctx.moveTo((gx + perpX * halfW - offsetX) * scaleX, (gy + perpY * halfW - offsetY) * scaleY);
                mctx.lineTo((gx - perpX * halfW - offsetX) * scaleX, (gy - perpY * halfW - offsetY) * scaleY);
                mctx.stroke();
            }
        }
        
        // Draw gated destinations within this region (purple circles)
        if (typeof window.gatedDestinations !== 'undefined' && window.gatedDestinations && window.gatedDestinations.length > 0) {
            mctx.strokeStyle = '#A050FF';
            mctx.lineWidth = 1;
            for (const gd of window.gatedDestinations) {
                if (!gd) continue;
                const radius = gd.radius || 15;
                const minX = gd.x - radius;
                const maxX = gd.x + radius;
                const minY = gd.y - radius;
                const maxY = gd.y + radius;
                if (maxX < offsetX || minX > offsetX + regionWidth || maxY < offsetY || minY > offsetY + regionHeight) continue;
                mctx.beginPath();
                mctx.arc((gd.x - offsetX) * scaleX, (gd.y - offsetY) * scaleY, (radius * Math.max(scaleX, scaleY)), 0, Math.PI * 2);
                mctx.stroke();
            }
        }
        
        // Draw grid destinations within this region (cyan circles)
        if (typeof window.gridDestinations !== 'undefined' && window.gridDestinations && window.gridDestinations.length > 0) {
            mctx.strokeStyle = '#00FFFF';
            mctx.lineWidth = 1;
            for (const gd of window.gridDestinations) {
                if (!gd) continue;
                const radius = gd.radius || 10;
                const minX = gd.x - radius;
                const maxX = gd.x + radius;
                const minY = gd.y - radius;
                const maxY = gd.y + radius;
                if (maxX < offsetX || minX > offsetX + regionWidth || maxY < offsetY || minY > offsetY + regionHeight) continue;
                mctx.beginPath();
                mctx.arc((gd.x - offsetX) * scaleX, (gd.y - offsetY) * scaleY, (radius * Math.max(scaleX, scaleY)), 0, Math.PI * 2);
                mctx.stroke();
            }
        }
        
        // Highlight border of mini canvas
        if (mapModeEnabled) {
            if (i === activeMiniMapIndex) {
                mctx.strokeStyle = '#ffff00';
                mctx.lineWidth = 2;
                mctx.strokeRect(1, 1, w - 2, h - 2);
            } else {
                mctx.strokeStyle = '#333333';
                mctx.lineWidth = 1;
                mctx.strokeRect(0.5, 0.5, w - 1, h - 1);
            }
        } else {
            mctx.strokeStyle = '#333333';
            mctx.lineWidth = 1;
            mctx.strokeRect(0.5, 0.5, w - 1, h - 1);
        }
    }
}

// Ensure minimap initialization runs after the page has loaded. Use
// requestAnimationFrame to defer initialization to the next frame once
// global variables and the DOM are ready.
if (typeof window !== 'undefined') {
    window.addEventListener('load', () => {
        requestAnimationFrame(() => {
            try {
                initializeMiniMaps();
            } catch (err) {
                console.error('Minimap initialization error:', err);
            }
        });
    });
}

// === Grid Drag State ===
// To distinguish between single-click toggles and drag operations for
// grid walls and grid exits, we track whether the mouse has moved
// across different grid cells during a drag.  We also record the
// starting cell and whether it initially contained a wall or exit.
let didMoveGridWall = false;
let didMoveGridExit = false;
let startGridWallX = -1;
let startGridWallY = -1;
let startGridWallHadWall = false;
let startGridExitX = -1;
let startGridExitY = -1;
let startGridExitHadExit = false;

// Helper to toggle a grid cell exit and manage its associated Destination.
// Helper to toggle a grid cell exit and manage its associated Destination.
// An optional skipUpdate parameter allows callers to suppress pathfinding
// recalculation and UI updates during drag operations.  When skipUpdate
// is false (default), updatePathfinding(), universal path recalculation
// and render/updateUI are performed after modifying exits.
function toggleGridCellExit(gridX, gridY, skipUpdate = false) {
    if (!gridManager) return;
    const key = `${gridX},${gridY}`;
    const isExit = gridManager.isGridCellExit(gridX, gridY);
    // Flip the exit state in the grid manager
    gridManager.setGridCellExit(gridX, gridY, !isExit);
    if (isExit) {
        // Remove the destination associated with this grid exit
        const dest = gridExitDestMap.get(key);
        if (dest) {
            const idx = destinations.indexOf(dest);
            if (idx > -1) {
                destinations.splice(idx, 1);
            }
            gridExitDestMap.delete(key);
        }
    } else {
        // Create a new destination at the center of this cell
        const worldPos = gridManager.gridToWorld(gridX, gridY);
        const dest = new Destination(worldPos.x, worldPos.y);
        // Use half the cell size as the destination radius so agents
        // will be considered to have reached the exit when they enter the cell.
        dest.radius = gridManager.cellSize * 0.5;
        // Mark this destination with its grid key for future removal
        dest.gridKey = key;
        // Mark this destination as a grid exit so it doesn't draw the EXIT label
        dest.isGridExit = true;
        destinations.push(dest);
        gridExitDestMap.set(key, dest);
    }
    // If skipping update, defer pathfinding and universal path recalculation
    // until the caller explicitly invokes updatePathfinding().  This is
    // useful during drag operations to avoid expensive recalculations for
    // every cell.  Otherwise, mark pathfinding as needing update.
    if (!skipUpdate) {
        markPathfindingDirty();
        // If the universal path system is currently calculated, invalidate and
        // recalculate so hive mind agents use the new exits
        if (typeof universalPathfinding !== 'undefined' && universalPathfinding && universalPathfinding.isCalculated) {
            if (typeof clearUniversalPaths === 'function') {
                clearUniversalPaths();
            }
            const blockSize = universalPathfinding.blockSize || 1;
            if (typeof calculateUniversalPaths === 'function') {
                calculateUniversalPaths(blockSize);
            }
        }
        // Redraw and update UI after full update
        render();
        updateUI();
    }
}

// Function to erase all grid walls within eraser radius
function eraseGridWallsInRadius(centerX, centerY, radius) {
    if (!gridManager) return;
    
    // Calculate grid bounds to check
    const gridRadius = Math.ceil(radius / gridManager.cellSize);
    const centerGridPos = gridManager.worldToGrid(centerX, centerY);
    
    let erasedAny = false;
    
    // First, check if any buildings/decor/streetlights overlap with the eraser area
    // and remove them entirely
    erasedAny = eraseStructuresInRadius(centerX, centerY, radius) || erasedAny;
    
    // Check all grid cells within the radius
    for (let gy = centerGridPos.y - gridRadius; gy <= centerGridPos.y + gridRadius; gy++) {
        for (let gx = centerGridPos.x - gridRadius; gx <= centerGridPos.x + gridRadius; gx++) {
            if (gx >= 0 && gx < gridManager.cols && gy >= 0 && gy < gridManager.rows) {
                // Check if this grid cell is within the circular eraser area
                const worldPos = gridManager.gridToWorld(gx, gy);
                const distance = Math.sqrt((centerX - worldPos.x) ** 2 + (centerY - worldPos.y) ** 2);
                
                if (distance <= radius && gridManager.isGridCellWall(gx, gy)) {
                    // Skip if this cell belongs to a remaining building/decor/streetlight
                    if (!isStructureCell(gx, gy)) {
                        gridManager.setGridCellWall(gx, gy, false);
                        erasedAny = true;
                    }
                }
            }
        }
    }
    
    if (erasedAny) {
        markPathfindingDirty();
        render();
        updateUI();
    }
}

// Check if a grid cell belongs to any building, decor, or streetlight
function isStructureCell(gx, gy) {
    // Check buildings
    if (typeof window.buildings !== 'undefined' && Array.isArray(window.buildings)) {
        for (const b of window.buildings) {
            if (gx >= b.startGridX && gx < b.startGridX + b.cellsX &&
                gy >= b.startGridY && gy < b.startGridY + b.cellsY) {
                return true;
            }
        }
    }
    // Check decor
    if (typeof window.decor !== 'undefined' && Array.isArray(window.decor)) {
        for (const d of window.decor) {
            if (gx >= d.startGridX && gx < d.startGridX + d.cellsX &&
                gy >= d.startGridY && gy < d.startGridY + d.cellsY) {
                return true;
            }
        }
    }
    // Check streetlights
    if (typeof window.streetlights !== 'undefined' && Array.isArray(window.streetlights)) {
        for (const s of window.streetlights) {
            if (gx === s.gridX && gy === s.gridY) {
                return true;
            }
        }
    }
    return false;
}

// Erase buildings, decor, and streetlights that overlap with a circular area
function eraseStructuresInRadius(centerX, centerY, radius) {
    let erasedAny = false;
    const cellSize = gridManager ? gridManager.cellSize : 40;
    
    // Check buildings
    if (typeof window.buildings !== 'undefined' && Array.isArray(window.buildings)) {
        for (let i = window.buildings.length - 1; i >= 0; i--) {
            const b = window.buildings[i];
            // Check if any cell of the building is within the radius
            for (let dy = 0; dy < b.cellsY; dy++) {
                for (let dx = 0; dx < b.cellsX; dx++) {
                    const cellCenterX = (b.startGridX + dx + 0.5) * cellSize;
                    const cellCenterY = (b.startGridY + dy + 0.5) * cellSize;
                    const dist = Math.sqrt((centerX - cellCenterX) ** 2 + (centerY - cellCenterY) ** 2);
                    if (dist <= radius) {
                        // Remove building and clear its grid cells
                        removeBuilding(i);
                        erasedAny = true;
                        break;
                    }
                }
                if (erasedAny && window.buildings.length <= i) break;
            }
        }
    }
    
    // Check decor
    if (typeof window.decor !== 'undefined' && Array.isArray(window.decor)) {
        for (let i = window.decor.length - 1; i >= 0; i--) {
            const d = window.decor[i];
            for (let dy = 0; dy < d.cellsY; dy++) {
                for (let dx = 0; dx < d.cellsX; dx++) {
                    const cellCenterX = (d.startGridX + dx + 0.5) * cellSize;
                    const cellCenterY = (d.startGridY + dy + 0.5) * cellSize;
                    const dist = Math.sqrt((centerX - cellCenterX) ** 2 + (centerY - cellCenterY) ** 2);
                    if (dist <= radius) {
                        removeDecor(i);
                        erasedAny = true;
                        break;
                    }
                }
                if (erasedAny && window.decor.length <= i) break;
            }
        }
    }
    
    // Check streetlights
    if (typeof window.streetlights !== 'undefined' && Array.isArray(window.streetlights)) {
        for (let i = window.streetlights.length - 1; i >= 0; i--) {
            const s = window.streetlights[i];
            const cellCenterX = (s.gridX + 0.5) * cellSize;
            const cellCenterY = (s.gridY + 0.5) * cellSize;
            const dist = Math.sqrt((centerX - cellCenterX) ** 2 + (centerY - cellCenterY) ** 2);
            if (dist <= radius) {
                removeStreetlight(i);
                erasedAny = true;
            }
        }
    }
    
    return erasedAny;
}

// Remove a building by index and clear its grid cells
function removeBuilding(index) {
    if (!window.buildings || index < 0 || index >= window.buildings.length) return;
    const b = window.buildings[index];
    // Clear grid cells
    if (gridManager) {
        for (let dy = 0; dy < b.cellsY; dy++) {
            for (let dx = 0; dx < b.cellsX; dx++) {
                const gx = b.startGridX + dx;
                const gy = b.startGridY + dy;
                if (gx >= 0 && gx < gridManager.cols && gy >= 0 && gy < gridManager.rows) {
                    gridManager.setGridCellWall(gx, gy, false);
                }
            }
        }
    }
    window.buildings.splice(index, 1);
    console.log(`Building removed at index ${index}`);
}

// Remove a decor by index and clear its grid cells
function removeDecor(index) {
    if (!window.decor || index < 0 || index >= window.decor.length) return;
    const d = window.decor[index];
    // Clear grid cells
    if (gridManager) {
        for (let dy = 0; dy < d.cellsY; dy++) {
            for (let dx = 0; dx < d.cellsX; dx++) {
                const gx = d.startGridX + dx;
                const gy = d.startGridY + dy;
                if (gx >= 0 && gx < gridManager.cols && gy >= 0 && gy < gridManager.rows) {
                    gridManager.setGridCellWall(gx, gy, false);
                }
            }
        }
    }
    window.decor.splice(index, 1);
    console.log(`Decor removed at index ${index}`);
}

// Remove a streetlight by index and clear its grid cell
function removeStreetlight(index) {
    if (!window.streetlights || index < 0 || index >= window.streetlights.length) return;
    const s = window.streetlights[index];
    // Clear grid cell
    if (gridManager) {
        const gx = s.gridX;
        const gy = s.gridY;
        if (gx >= 0 && gx < gridManager.cols && gy >= 0 && gy < gridManager.rows) {
            gridManager.setGridCellWall(gx, gy, false);
        }
    }
    window.streetlights.splice(index, 1);
    console.log(`Streetlight removed at index ${index}`);
}

// Find building at a world position, returns index or -1
function findBuildingAt(worldX, worldY) {
    if (!window.buildings || !gridManager) return -1;
    const gridPos = gridManager.worldToGrid(worldX, worldY);
    for (let i = 0; i < window.buildings.length; i++) {
        const b = window.buildings[i];
        if (gridPos.x >= b.startGridX && gridPos.x < b.startGridX + b.cellsX &&
            gridPos.y >= b.startGridY && gridPos.y < b.startGridY + b.cellsY) {
            return i;
        }
    }
    return -1;
}

// Find decor at a world position, returns index or -1
function findDecorAt(worldX, worldY) {
    if (!window.decor || !gridManager) return -1;
    const gridPos = gridManager.worldToGrid(worldX, worldY);
    for (let i = 0; i < window.decor.length; i++) {
        const d = window.decor[i];
        if (gridPos.x >= d.startGridX && gridPos.x < d.startGridX + d.cellsX &&
            gridPos.y >= d.startGridY && gridPos.y < d.startGridY + d.cellsY) {
            return i;
        }
    }
    return -1;
}

// Find streetlight at a world position, returns index or -1
function findStreetlightAt(worldX, worldY) {
    if (!window.streetlights || !gridManager) return -1;
    const gridPos = gridManager.worldToGrid(worldX, worldY);
    for (let i = 0; i < window.streetlights.length; i++) {
        const s = window.streetlights[i];
        if (gridPos.x === s.gridX && gridPos.y === s.gridY) {
            return i;
        }
    }
    return -1;
}

// Function to erase all grid exits within eraser radius. When a grid
// cell marked as an exit falls within the eraser circle, this will
// clear the exit flag and remove its associated Destination object.
// Similar to eraseGridWallsInRadius, updates pathfinding and UI once
// any exits have been removed.
function eraseGridExitsInRadius(centerX, centerY, radius) {
    if (!gridManager) return;
    // Determine how many grid cells around the center to inspect
    const gridRadius = Math.ceil(radius / gridManager.cellSize);
    const centerGridPos = gridManager.worldToGrid(centerX, centerY);
    let erasedAny = false;
    // Loop through all grid cells in the square bounding box
    for (let gy = centerGridPos.y - gridRadius; gy <= centerGridPos.y + gridRadius; gy++) {
        for (let gx = centerGridPos.x - gridRadius; gx <= centerGridPos.x + gridRadius; gx++) {
            if (gx >= 0 && gx < gridManager.cols && gy >= 0 && gy < gridManager.rows) {
                // Compute distance from the eraser center to this cell's center
                const worldPos = gridManager.gridToWorld(gx, gy);
                const distance = Math.sqrt((centerX - worldPos.x) ** 2 + (centerY - worldPos.y) ** 2);
                // If within radius and this cell is currently an exit, remove it
                if (distance <= radius && gridManager.isGridCellExit(gx, gy)) {
                    const key = `${gx},${gy}`;
                    // Clear the exit flag on this cell
                    gridManager.setGridCellExit(gx, gy, false);
                    // Remove the corresponding Destination object if it exists
                    const dest = gridExitDestMap.get(key);
                    if (dest) {
                        const idx = destinations.indexOf(dest);
                        if (idx > -1) {
                            destinations.splice(idx, 1);
                        }
                        gridExitDestMap.delete(key);
                    }
                    erasedAny = true;
                }
            }
        }
    }
    // If any exits were removed, update pathfinding and UI once
    if (erasedAny) {
        markPathfindingDirty();
        // If universal pathfinding is active, clear and recalculate so hive mind agents
        // properly reflect the removed exits.  This mirrors the behaviour in
        // toggleGridCellExit.
        if (typeof universalPathfinding !== 'undefined' && universalPathfinding && universalPathfinding.isCalculated) {
            if (typeof clearUniversalPaths === 'function') {
                clearUniversalPaths();
            }
            const blockSize = universalPathfinding.blockSize || 1;
            if (typeof calculateUniversalPaths === 'function') {
                calculateUniversalPaths(blockSize);
            }
        }
        render();
        updateUI();
    }
}

// Function to create grid walls in radius (for potential future use)
function createGridWallsInRadius(centerX, centerY, radius) {
    if (!gridManager) return;
    
    // For grid walls, we typically want to create just one at the center
    const gridPos = gridManager.worldToGrid(centerX, centerY);
    if (!gridManager.isGridCellWall(gridPos.x, gridPos.y)) {
        gridManager.setGridCellWall(gridPos.x, gridPos.y, true);
        markPathfindingDirty();
        render();
        updateUI();
    }
}

        // Canvas interactions
        canvas.addEventListener('click', (e) => {
            // Skip if mini canvas placement mode is active
            if (typeof window.miniCanvasSystem !== 'undefined' && 
                window.miniCanvasSystem.isInPlacementMode && 
                window.miniCanvasSystem.isInPlacementMode()) {
                return;
            }
            
            const rect = canvas.getBoundingClientRect();
            const x = e.clientX - rect.left;
            const y = e.clientY - rect.top;
            // Convert to global coordinates for proper agent selection in any minimap
            const globalX = x + viewOffsetX;
            const globalY = y + viewOffsetY;
            
            if (currentMode === 'selectAgents') {
                // Handle single agent selection in selectAgents mode. Convert
                // the click coordinates to global coordinates so selection
                // works correctly in any minimap quadrant.
                const globalX = x + viewOffsetX;
                const globalY = y + viewOffsetY;
                let clickedAgent = null;
                for (const agent of agents) {
                    const distance = Math.sqrt((globalX - agent.x) ** 2 + (globalY - agent.y) ** 2);
                    if (distance < agent.radius + 5) { // 5 pixel tolerance
                        clickedAgent = agent;
                        break;
                    }
                }
                if (clickedAgent) {
                    // Select just the clicked agent
                    selectedAgents = [clickedAgent];
                    document.getElementById('modeIndicator').textContent = 
                        `Selected 1 agent (Type ${clickedAgent.type})`;
                    render();
                }
                return;
            }
            
            if (currentMode === 'addAgent') {
                // Spawn a new agent at the global coordinates corresponding
                // to the click position.  Without this conversion agents
                // would always spawn in the top-left quadrant when in
                // other minimap views.
                const globalAx = x + viewOffsetX;
                const globalAy = y + viewOffsetY;
                agents.push(new Agent(globalAx, globalAy, selectedAgentType));
                render();
                updateUI();
            } else if (currentMode === 'setDestination') {
                // Add a new destination in global coordinates.  This allows
                // destinations to be placed in any minimap quadrant.  Keep
                // a reference to the created destination so we can notify
                // the realtime module about it.
                const globalDx = x + viewOffsetX;
                const globalDy = y + viewOffsetY;
                const dest = new Destination(globalDx, globalDy);
                destinations.push(dest);
                // The realtime notification for the newly created destination
                // is now handled centrally in the Destination constructor.  The
                // constructor schedules a notification after allowing its
                // properties (e.g. radius) to be updated.  Therefore no
                // explicit call to notifyNewObstacle is needed here.
                // Clear all agent paths to force replanning
                for (const agent of agents) {
                    agent.currentPath = null;
                    agent.currentWaypoint = 0;
                    agent.hasReachedDestination = false;
                    agent.lastPathRequest = 0;
                    if (agent.type === 2 || agent.type === 9) {
                        agent.isExploring = true;
                        agent.canSeeDestination = false;
                    }
                }
                render();
                updateUI();
            } else if (currentMode === 'setPotentialDestination') {
                // Add a new potential destination that randomly picks agents
                const globalDx = x + viewOffsetX;
                const globalDy = y + viewOffsetY;
                const potDest = new PotentialDestination(globalDx, globalDy);
                if (!window.potentialDestinations) {
                    window.potentialDestinations = [];
                }
                window.potentialDestinations.push(potDest);
                render();
                updateUI();
            } else if (currentMode === 'placeFire') {
                // Place a fire in global coordinates so it appears in the
                // correct quadrant when placing fires outside the top-left.
                const globalFx = x + viewOffsetX;
                const globalFy = y + viewOffsetY;
                fires.push(new Fire(globalFx, globalFy));
                markPathfindingDirty(); // Mark pathfinding as needing update
                render();
                updateUI();
            } else if (currentMode === 'addSpawnPoint') {
                // Add a spawn point at the clicked location.  Convert
                // local coordinates to global coordinates based on the
                // current view offset.  Each spawn point stores its own
                // accumulator for fractional spawn counts.  Use the
                // globally selected spawn agent type defined in ui.js.
                const globalSx = x + viewOffsetX;
                const globalSy = y + viewOffsetY;
                const sType = (typeof window !== 'undefined' && typeof window.selectedSpawnAgentType === 'number')
                    ? window.selectedSpawnAgentType
                    : (typeof selectedSpawnAgentType !== 'undefined' ? selectedSpawnAgentType : 2);
                // Record the minimap index for this spawn point so that
                // it remains bound to the region in which it was
                // created.  Use the activeMiniMapIndex when defined;
                // otherwise default to 0.  The accumulator field
                // tracks fractional agent counts for spawning.
                const spIndex = (typeof window !== 'undefined' && typeof window.activeMiniMapIndex === 'number') ? window.activeMiniMapIndex : 0;
                spawnPoints.push({ x: globalSx, y: globalSy, type: sType, accumulator: 0, mapIndex: spIndex });
                // Immediately render to display the new spawn marker
                render();
                if (typeof updateUI === 'function') {
                    updateUI();
                }
            } else if (currentMode === 'gridWall') {
                // Handle grid wall placement.  If we just completed a drag
                // operation, skip toggling (drag already placed walls).  Only
                // perform toggle on single clicks.
                if (!isDrawingGridWall && gridManager) {
                    // If a drag was detected, reset the flag and do not toggle
                    if (didMoveGridWall) {
                        didMoveGridWall = false;
                        return;
                    }
                    // Convert the click coordinates to global before
                    // computing the grid cell.  Without this, toggling a
                    // grid wall would always affect the top-left quadrant.
                    const globalX = x + viewOffsetX;
                    const globalY = y + viewOffsetY;
                    const gridPos = gridManager.worldToGrid(globalX, globalY);
                    const isCurrentlyWall = gridManager.isGridCellWall(gridPos.x, gridPos.y);
                    // Toggle the wall state
                    gridManager.setGridCellWall(gridPos.x, gridPos.y, !isCurrentlyWall);
                    // Mark pathfinding as needing update
                    markPathfindingDirty();
                    render();
                    updateUI();
                }
            } else if (currentMode === 'gridExit') {
                // Handle grid exit placement.  If we just completed a drag
                // operation, skip toggling (drag already added exits).  Only
                // perform toggle on single clicks.
                if (gridManager) {
                    // If a drag was detected, reset the flag and do not toggle
                    if (didMoveGridExit) {
                        didMoveGridExit = false;
                        return;
                    }
                    // Convert the click coordinates to global before
                    // computing the grid cell for exit toggling.
                    const globalX = x + viewOffsetX;
                    const globalY = y + viewOffsetY;
                    const gridPos = gridManager.worldToGrid(globalX, globalY);
                    // Toggle the exit state and update destinations
                    toggleGridCellExit(gridPos.x, gridPos.y);
                }
            } else if (currentMode === 'addGate') {
                // Handle gate placement on grid walls
                if (gridManager && typeof window.placeGateOnWall === 'function') {
                    const globalX = x + viewOffsetX;
                    const globalY = y + viewOffsetY;
                    const gridPos = gridManager.worldToGrid(globalX, globalY);
                    
                    // Check if clicked cell is a wall
                    if (gridManager.isGridCellWall(gridPos.x, gridPos.y)) {
                        const success = window.placeGateOnWall(gridPos.x, gridPos.y);
                        if (success) {
                            render();
                            updateUI();
                        } else {
                            document.getElementById('modeIndicator').textContent = 
                                'Need 3 consecutive wall cells. Try clicking on a wall with adjacent walls.';
                        }
                    } else {
                        document.getElementById('modeIndicator').textContent = 
                            'Click on a Grid Wall cell to place a gate. Use Grid Walls button first to create walls.';
                    }
                }
            } else if (currentMode === 'addGatedDestination') {
                // Handle gated destination placement
                if (typeof window.addGatedDestination === 'function') {
                    const globalX = x + viewOffsetX;
                    const globalY = y + viewOffsetY;
                    
                    window.addGatedDestination(globalX, globalY);
                    
                    // Keep mode active - don't reset button, let user add more
                    document.getElementById('modeIndicator').textContent = 
                        'Gated Destination placed. Click to add more, or select another tool.';
                    
                    render();
                    updateUI();
                }
            } else if (currentMode === 'dropoffLane') {
                // Toggle dropoff lanes on the road at the clicked position.
                // Convert local coordinates to global coordinates based on view offsets.
                const globalX = x + viewOffsetX;
                const globalY = y + viewOffsetY;
                let toggled = false;
                // Iterate through all roads to find a lane near the click point.
                for (const road of roads) {
                    if (!road || !road.dropoffLanes) continue;
                    if (road.isVehiclePath) {
                        // Vehicle path has a single lane at node index 1
                        let node = null;
                        if (road.nodes && road.nodes.length > 1) {
                            node = road.nodes[1];
                        }
                        if (node) {
                            const dist = distanceToLineSegment(globalX, globalY, node.start.x, node.start.y, node.end.x, node.end.y);
                            if (dist <= 10) {
                                road.dropoffLanes[0] = !road.dropoffLanes[0];
                                toggled = true;
                                break;
                            }
                        } else {
                            // Fallback to road start/end if nodes are missing
                            const dist = distanceToLineSegment(globalX, globalY, road.start.x, road.start.y, road.end.x, road.end.y);
                            if (dist <= 10) {
                                road.dropoffLanes[0] = !road.dropoffLanes[0];
                                toggled = true;
                                break;
                            }
                        }
                    } else {
                        // Physical road: two lanes corresponding to node indices 1 and 3
                        const laneNodes = [];
                        if (road.nodes && road.nodes.length >= 4) {
                            laneNodes.push({ node: road.nodes[1], idx: 0 });
                            laneNodes.push({ node: road.nodes[3], idx: 1 });
                        } else {
                            // Fallback: compute approximate lanes using road geometry
                            const dx = road.end.x - road.start.x;
                            const dy = road.end.y - road.start.y;
                            const len = Math.hypot(dx, dy);
                            if (len > 0) {
                                const dUnitX = dx / len;
                                const dUnitY = dy / len;
                                const nUnitX = -dUnitY;
                                const nUnitY = dUnitX;
                                const off = road.laneOffset || (road.halfWidth / 2);
                                laneNodes.push({
                                    node: {
                                        start: { x: road.start.x + nUnitX * off, y: road.start.y + nUnitY * off },
                                        end: { x: road.end.x + nUnitX * off, y: road.end.y + nUnitY * off }
                                    },
                                    idx: 0
                                });
                                laneNodes.push({
                                    node: {
                                        start: { x: road.start.x - nUnitX * off, y: road.start.y - nUnitY * off },
                                        end: { x: road.end.x - nUnitX * off, y: road.end.y - nUnitY * off }
                                    },
                                    idx: 1
                                });
                            }
                        }
                        for (const ln of laneNodes) {
                            const nd = ln.node;
                            const dist = distanceToLineSegment(globalX, globalY, nd.start.x, nd.start.y, nd.end.x, nd.end.y);
                            if (dist <= 10) {
                                road.dropoffLanes[ln.idx] = !road.dropoffLanes[ln.idx];
                                toggled = true;
                                break;
                            }
                        }
                        if (toggled) break;
                    }
                }
                if (toggled) {
                    // Update the visual appearance and UI after toggling
                    render();
                    if (typeof updateUI === 'function') {
                        updateUI();
                    }
                }
                // Prevent further click handling when in dropoff mode
                return;
            }
        });

        // Double-click to select all agents of the same type
        canvas.addEventListener('dblclick', (e) => {
            // Skip if mini canvas placement mode is active
            if (typeof window.miniCanvasSystem !== 'undefined' && 
                window.miniCanvasSystem.isInPlacementMode && 
                window.miniCanvasSystem.isInPlacementMode()) {
                return;
            }
            
            const rect = canvas.getBoundingClientRect();
            const x = e.clientX - rect.left;
            const y = e.clientY - rect.top;
            // Convert to global coordinates for proper detection in any minimap
            const globalX = x + viewOffsetX;
            const globalY = y + viewOffsetY;
            
            // Find the agent that was double-clicked
            let clickedAgent = null;
            for (const agent of agents) {
                const distance = Math.sqrt((globalX - agent.x) ** 2 + (globalY - agent.y) ** 2);
                if (distance < agent.radius + 5) { // 5 pixel tolerance
                    clickedAgent = agent;
                    break;
                }
            }
            
            if (clickedAgent) {
                // Select all agents of the same type
                selectedAgents = agents.filter(agent => 
                    agent.type === clickedAgent.type && !agent.isDead && !agent.hasEscaped
                );
                
                // Switch to select mode and update indicator
                currentMode = 'selectAgents';
                document.getElementById('modeIndicator').textContent = 
                    `Selected ${selectedAgents.length} Type ${clickedAgent.type} agents`;
                
                render();
            }
        });
        
        // Left-click to select agents or deselect when clicking on empty space (works in any mode).
        // In dropoff lane mode we ignore this click handler so that lane toggling
        // is handled exclusively by the other click listener.
        canvas.addEventListener('click', (e) => {
            // Skip if mini canvas placement mode is active
            if (typeof window.miniCanvasSystem !== 'undefined' && 
                window.miniCanvasSystem.isInPlacementMode && 
                window.miniCanvasSystem.isInPlacementMode()) {
                return;
            }
            
            if (typeof currentMode !== 'undefined' && currentMode === 'dropoffLane') {
                // Do not process agent selection/deselection when toggling dropoff lanes
                return;
            }
            // Don't handle click if we just completed a drag selection
            if (window.justCompletedDragSelection) {
                console.log('Click handler ignored - just completed drag selection');
                return;
            }
            
            const rect = canvas.getBoundingClientRect();
            const x = e.clientX - rect.left;
            const y = e.clientY - rect.top;
            
            // Convert to global coordinates so selection works in all minimap quadrants
            const globalX = x + viewOffsetX;
            const globalY = y + viewOffsetY;

            // Check if clicking on an agent
            let clickedAgent = null;
            for (const agent of agents) {
                const distance = Math.sqrt((globalX - agent.x) ** 2 + (globalY - agent.y) ** 2);
                if (distance < agent.radius + 5) { // 5 pixel tolerance
                    clickedAgent = agent;
                    break;
                }
            }
            
            // If clicking on an agent, select just that agent
            if (clickedAgent) {
                selectedAgents = [clickedAgent]; // Select only the clicked agent
                document.getElementById('modeIndicator').textContent = 
                    `Selected 1 agent (Type ${clickedAgent.type})`;
                render();
                return;
            }
            
            // If clicking on empty space, deselect all agents (only if there are selected agents)
                if (!clickedAgent && selectedAgents.length > 0) {
                // Restore agents to their original type-based behaviors
                selectedAgents.forEach(agent => {
                    // Clear any temporary destinations and queue behaviors
                    agent.tempDestination = null;
                    agent.isQueuing = false;
                    agent.queueTarget = null;
                    agent.queueLeader = null;
                    agent.isQueueHead = false;
                    
                    // Clear current path and force new pathfinding with original behavior
                    agent.currentPath = null;
                    agent.lastPathRequest = 0;
                    
                    // Restore type-specific behaviors
                    if (agent.type === 2 || agent.type === 9) {
                        agent.isExploring = true;
                        agent.canSeeDestination = false;
                    }
                });
                
                // Clear selection
                selectedAgents = [];
                
                // Update mode indicator based on current mode
                if (currentMode === 'selectAgents') {
                    document.getElementById('modeIndicator').textContent = 'Drag to select multiple agents';
                }
                
                render();
            }
        });
        
        // Right-click to move selected agents to location (works in any mode)
        canvas.addEventListener('contextmenu', (e) => {
            e.preventDefault(); // Prevent context menu from appearing
            
            // Right-click exits crosswalk placement mode
            if (currentMode === 'addCrosswalk' && window.vpCrosswalkPreview && window.vpCrosswalkPreview.active) {
                window.vpCrosswalkPreview.active = false;
                currentMode = 'none';
                document.getElementById('modeIndicator').textContent = 'Select a tool from the left panel';
                // Deactivate the button
                const btn = document.getElementById('addCrosswalkBtn');
                if (btn) btn.classList.remove('tool-active');
                render();
                return;
            }
            
            // Right-click exits traffic light placement mode
            if (currentMode === 'addTrafficLight' && window.trafficLightPreview && window.trafficLightPreview.active) {
                window.trafficLightPreview.active = false;
                currentMode = 'none';
                document.getElementById('modeIndicator').textContent = 'Select a tool from the left panel';
                // Deactivate the button
                const btn = document.getElementById('addTrafficLightBtn');
                if (btn) btn.classList.remove('tool-active');
                render();
                return;
            }
            
            // Right-click exits building placement mode
            if (currentMode === 'addBuilding' && window.buildingPreview && window.buildingPreview.active) {
                window.buildingPreview.active = false;
                currentMode = 'none';
                document.getElementById('modeIndicator').textContent = 'Select a tool from the left panel';
                const btn = document.getElementById('addBuildingBtn');
                if (btn) btn.classList.remove('tool-active');
                render();
                return;
            }
            
            // Right-click exits decor placement mode
            if (currentMode === 'addDecor' && window.decorPreview && window.decorPreview.active) {
                window.decorPreview.active = false;
                currentMode = 'none';
                document.getElementById('modeIndicator').textContent = 'Select a tool from the left panel';
                const btn = document.getElementById('addDecorBtn');
                if (btn) btn.classList.remove('tool-active');
                render();
                return;
            }
            
            // Right-click exits streetlight placement mode
            if (currentMode === 'addStreetlight' && window.streetlightPreview && window.streetlightPreview.active) {
                window.streetlightPreview.active = false;
                currentMode = 'none';
                document.getElementById('modeIndicator').textContent = 'Select a tool from the left panel';
                const btn = document.getElementById('addStreetlightBtn');
                if (btn) btn.classList.remove('tool-active');
                render();
                return;
            }
            
            if (selectedAgents.length === 0) {
                return;
            }
            
            const rect = canvas.getBoundingClientRect();
            const targetX = e.clientX - rect.left;
            const targetY = e.clientY - rect.top;
            // Convert target coordinates to global so that right-click
            // destinations respect the current minimap view.
            const targetXGlobal = targetX + viewOffsetX;
            const targetYGlobal = targetY + viewOffsetY;
            
            // Check if any selected agents are in formation
            const agentsInFormation = selectedAgents.filter(agent => agent.isInFormation);
            
            if (agentsInFormation.length > 0) {
                // Set formation destination for dynamic formation movement
                window.formationDestination = { x: targetXGlobal, y: targetYGlobal };
                
                document.getElementById('modeIndicator').textContent = 
                    `Formation moving to (${Math.round(targetX)}, ${Math.round(targetY)})`;
            } else {
                // Regular individual agent movement
                const tempDestination = { x: targetXGlobal, y: targetYGlobal };
                
                selectedAgents.forEach(agent => {
                    // Clear any queue behaviors
                    agent.isQueuing = false;
                    agent.queueTarget = null;
                    agent.queueLeader = null;
                    agent.isQueueHead = false;
                    
                    // Clear current path and force new pathfinding
                    agent.currentPath = null;
                    agent.lastPathRequest = 0;
                    
                    // Set the temporary destination as their target
                    agent.tempDestination = tempDestination;
                    
                    // For Type 2 and 9 agents, ensure they use their smoothed A* pathfinding
                    if (agent.type === 2 || agent.type === 9) {
                        agent.isExploring = false;
                        agent.canSeeDestination = true;
                    }

                    // For Social Force Model agents (Type 10), clear any existing SFM path
                    // and last path time so that a fresh path to the temporary destination
                    // is computed on the next update.  Without this, the agent may continue
                    // following its old path to an exit rather than the right‑clicked
                    // location.  Resetting the waypoint index ensures that the new path
                    // starts from the first waypoint.
                    if (agent.type === 10) {
                        agent.sfmPath = null;
                        agent.sfmWaypointIndex = 0;
                        agent.lastSFMPathTime = 0;
                        // Reset stored goal to force recomputation if tracked on the agent
                        if (agent.hasOwnProperty('sfmLastGoal')) {
                            agent.sfmLastGoal = null;
                        }
                    }
                });
                
                document.getElementById('modeIndicator').textContent = 
                    `${selectedAgents.length} agents moving to (${Math.round(targetX)}, ${Math.round(targetY)})`;
            }
        });
        
        canvas.addEventListener('mousedown', (e) => {
            // Skip if mini canvas placement mode is active
            if (typeof window.miniCanvasSystem !== 'undefined' && 
                window.miniCanvasSystem.isInPlacementMode && 
                window.miniCanvasSystem.isInPlacementMode()) {
                return;
            }
            
            const rect = canvas.getBoundingClientRect();
            const x = e.clientX - rect.left;
            const y = e.clientY - rect.top;
            // Compute global coordinates by adding the current view offset.  All
            // world-facing operations (grid walls, exits, doors, eraser) use
            // global coordinates to persist across minimap regions.
            const globalX = x + viewOffsetX;
            const globalY = y + viewOffsetY;
            
            // Road drawing: start capturing the initial point for a new road.
            if (currentMode === 'drawRoad') {
                // Record local and global start points for the road
                roadStartX = x;
                roadStartY = y;
                roadStartGlobalX = globalX;
                roadStartGlobalY = globalY;
                isDrawingRoad = true;
                previewRoad = null;
            } else if (currentMode === 'drawVehiclePath') {
                // Vehicle path drawing: snap the start point to the nearest
                // grid cell.  Use the gridManager's cell size if
                // available; otherwise default to 40 units.  Snapping
                // aligns the path nodes to the centre of the closest grid
                // cell.  This improves consistency with the agent
                // pathfinding grid and allows precise linking between
                // connected paths.  After snapping, record both local
                // and global coordinates for the path start.
                let cellSize = 40;
                if (typeof gridManager !== 'undefined' && gridManager && typeof gridManager.cellSize === 'number') {
                    cellSize = gridManager.cellSize;
                }
                // Compute nearest grid cell indices by rounding the
                // coordinate minus half a cell size.  Then derive the
                // world position of the cell centre.  This ensures that
                // clicks near the border of two cells snap to the
                // nearest centre rather than always rounding down.
                const gridIdxX = Math.round((globalX - cellSize / 2) / cellSize);
                const gridIdxY = Math.round((globalY - cellSize / 2) / cellSize);
                const snappedGlobalX = (gridIdxX + 0.5) * cellSize;
                const snappedGlobalY = (gridIdxY + 0.5) * cellSize;
                // Assign global and local start positions using the snapped values
                pathStartGlobalX = snappedGlobalX;
                pathStartGlobalY = snappedGlobalY;
                pathStartX = snappedGlobalX - viewOffsetX;
                pathStartY = snappedGlobalY - viewOffsetY;
                isDrawingVehiclePath = true;
                previewVehiclePath = null;
            } else if (currentMode === 'addCrosswalk') {
                // When adding a crosswalk, first try placing on a physical road,
                // then place a vehicle path crosswalk at the clicked position.
                // Check if click is near a physical road first
                let placedOnRoad = false;
                if (typeof addCrosswalkAt === 'function' && roads && roads.length > 0) {
                    // Check if any physical road is near the click point
                    for (const road of roads) {
                        if (road && !road.isVehiclePath) {
                            const sx = road.start.x;
                            const sy = road.start.y;
                            const ex = road.end.x;
                            const ey = road.end.y;
                            const dx = ex - sx;
                            const dy = ey - sy;
                            const lenSq = dx * dx + dy * dy;
                            if (lenSq > 0) {
                                const t = Math.max(0, Math.min(1, ((globalX - sx) * dx + (globalY - sy) * dy) / lenSq));
                                const projX = sx + dx * t;
                                const projY = sy + dy * t;
                                const dist = Math.hypot(globalX - projX, globalY - projY);
                                if (dist <= road.halfWidth) {
                                    addCrosswalkAt(globalX, globalY);
                                    placedOnRoad = true;
                                    break;
                                }
                            }
                        }
                    }
                }
                // If not placed on a physical road, place a vehicle path crosswalk
                if (!placedOnRoad && window.vpCrosswalkPreview && window.vpCrosswalkPreview.active) {
                    if (typeof addVehiclePathCrosswalk === 'function') {
                        addVehiclePathCrosswalk(globalX, globalY, window.vpCrosswalkPreview.rotation);
                    }
                }
                // Exit crosswalk mode after placing
                window.vpCrosswalkPreview.active = false;
                currentMode = 'none';
                document.getElementById('modeIndicator').textContent = 'Select a tool from the left panel';
                const cwBtn = document.getElementById('addCrosswalkBtn');
                if (cwBtn) cwBtn.classList.remove('tool-active');
                render();
            } else if (currentMode === 'addTrafficLight') {
                // Place traffic light anywhere - it will link to nearest crosswalk and vehicle path
                if (typeof addTrafficLight === 'function') {
                    addTrafficLight(globalX, globalY);
                }
                // Exit traffic light mode after placing
                window.trafficLightPreview.active = false;
                currentMode = 'none';
                document.getElementById('modeIndicator').textContent = 'Select a tool from the left panel';
                const tlBtn = document.getElementById('addTrafficLightBtn');
                if (tlBtn) tlBtn.classList.remove('tool-active');
                render();
            } else if (currentMode === 'addBuilding') {
                // Place building as grid walls (stay in mode for continuous placement)
                if (window.buildingPreview && window.buildingPreview.active) {
                    addBuildingAt(globalX, globalY, window.buildingPreview.cellsX, window.buildingPreview.cellsY, window.buildingPreview.rotation);
                }
                render();
            } else if (currentMode === 'addDecor') {
                // Place decor as grid walls (stay in mode for continuous placement)
                if (window.decorPreview && window.decorPreview.active) {
                    addDecorAt(globalX, globalY, window.decorPreview.cellsX, window.decorPreview.cellsY, window.decorPreview.rotation);
                }
                render();
            } else if (currentMode === 'addStreetlight') {
                // Place streetlight as grid wall (stay in mode for continuous placement)
                if (window.streetlightPreview && window.streetlightPreview.active) {
                    addStreetlightAt(globalX, globalY, window.streetlightPreview.rotation);
                }
                render();
            } else if (currentMode === 'drawWall') {
                // Record local and global start points for drawing walls
                wallStartX = x;
                wallStartY = y;
                wallStartGlobalX = globalX;
                wallStartGlobalY = globalY;
                isDrawingWall = true;
            } else if (currentMode === 'penTool') {
                isPenDrawing = true;
                // Initialize the pen path with local coordinates for preview.  The
                // global conversion will be applied when the path is finalized.
                penPath = [{x: x, y: y}];
            } else if (currentMode === 'drawBlock') {
                // Store both local and global starting coordinates for block
                rectangleStartX = x;
                rectangleStartY = y;
                rectangleStartGlobalX = globalX;
                rectangleStartGlobalY = globalY;
                isDrawingRectangle = true;
            } else if (currentMode === 'gridWall') {
                // Start drawing grid walls.  Immediately add a wall at the starting
                // cell if one does not already exist.  Record the starting cell
                // and whether it originally had a wall so that we can toggle
                // correctly on single-click.
                isDrawingGridWall = true;
                if (gridManager) {
                    // Convert local coordinates to global for grid operations
                    const gridPos = gridManager.worldToGrid(globalX, globalY);
                    startGridWallX = gridPos.x;
                    startGridWallY = gridPos.y;
                    startGridWallHadWall = gridManager.isGridCellWall(gridPos.x, gridPos.y);
                    lastGridWallX = gridPos.x;
                    lastGridWallY = gridPos.y;
                    didMoveGridWall = false;
                    // If there was no wall originally, add one now
                    if (!startGridWallHadWall) {
                        // Add a wall at the starting cell but defer
                        // expensive pathfinding updates until mouseup.
                        gridManager.setGridCellWall(gridPos.x, gridPos.y, true);
                        // Render immediately to provide visual feedback
                        render();
                        // Do not call updatePathfinding() here to avoid
                        // recalculation on every cell; a single update will
                        // occur on mouseup.
                    }
                }
            } else if (currentMode === 'gridExit') {
                // Start drawing grid exits.  Immediately add an exit at the starting
                // cell if one does not already exist.  Record whether the cell
                // originally had an exit so that single-click toggling works.
                isDrawingGridExit = true;
                if (gridManager) {
                    // Convert to global coordinates
                    const gridPos = gridManager.worldToGrid(globalX, globalY);
                    startGridExitX = gridPos.x;
                    startGridExitY = gridPos.y;
                    startGridExitHadExit = gridManager.isGridCellExit(gridPos.x, gridPos.y);
                    lastGridExitX = gridPos.x;
                    lastGridExitY = gridPos.y;
                    didMoveGridExit = false;
                    // If there was no exit originally, add one now
                    if (!startGridExitHadExit) {
                        // Add an exit but defer pathfinding update until mouseup
                        toggleGridCellExit(gridPos.x, gridPos.y, true);
                        // Render immediately to show the new exit
                        render();
                    }
                }
            } else if (currentMode === 'eraser') {
                // Start erasing and erase at current position immediately
                isErasing = true;
                lastEraseX = x;
                lastEraseY = y;
                // Erase regular walls using global coordinates
                if (typeof eraseWallParts === 'function') {
                    eraseWallParts(globalX, globalY);
                }
                // Erase all grid walls within eraser radius immediately (global)
                eraseGridWallsInRadius(globalX, globalY, eraserRadius);
                // Also erase any grid cell exits within the eraser radius
                if (typeof eraseGridExitsInRadius === 'function') {
                    eraseGridExitsInRadius(globalX, globalY, eraserRadius);
                }
            } else if (currentMode === 'eraseRepulsion') {
                // Begin erasing wall repulsion.  Perform an initial
                // repulsion break at this point and set a flag so that
                // dragging will continue adding breaks along the drag path.
                isErasingRepulsion = true;
                lastEraseRepulsionX = x;
                lastEraseRepulsionY = y;
                if (typeof eraseRepulsionAt === 'function') {
                    eraseRepulsionAt(globalX, globalY);
                }
            } else if (currentMode === 'door') {
                // Start creating door and create at current position
                isCreatingDoor = true;
                lastDoorX = x;
                lastDoorY = y;
                lastDoorGlobalX = globalX;
                lastDoorGlobalY = globalY;
                if (typeof createDoorParts === 'function') {
                    createDoorParts(globalX, globalY);
                }
            } else if (currentMode === 'selectAgents') {
                // Start drag selection on LEFT mouse button
                if (e.button === 0) {
                    isSelecting = true;
                    selectionStart = {x: x, y: y};
                }
            } else if (currentMode === 'delete') {
                // Check for walls to delete
                for (let i = walls.length - 1; i >= 0; i--) {
                    const wall = walls[i];
                    const distance = distanceToLineSegment(x, y, wall.x1, wall.y1, wall.x2, wall.y2);
                    if (distance < 10) { // 10 pixel tolerance
                        walls.splice(i, 1);
                        markPathfindingDirty();
                        render();
                        updateUI();
                        return;
                    }
                }
                
                // Check for buildings to delete (using global coordinates)
                const buildingIndex = findBuildingAt(globalX, globalY);
                if (buildingIndex !== -1) {
                    removeBuilding(buildingIndex);
                    markPathfindingDirty();
                    render();
                    updateUI();
                    return;
                }
                
                // Check for decor to delete (using global coordinates)
                const decorIndex = findDecorAt(globalX, globalY);
                if (decorIndex !== -1) {
                    removeDecor(decorIndex);
                    markPathfindingDirty();
                    render();
                    updateUI();
                    return;
                }
                
                // Check for streetlights to delete (using global coordinates)
                const streetlightIndex = findStreetlightAt(globalX, globalY);
                if (streetlightIndex !== -1) {
                    removeStreetlight(streetlightIndex);
                    markPathfindingDirty();
                    render();
                    updateUI();
                    return;
                }
                
                // Check for grid walls to delete (only if not part of a structure)
                if (gridManager) {
                    const gridPos = gridManager.worldToGrid(globalX, globalY);
                    if (gridManager.isGridCellWall(gridPos.x, gridPos.y) && !isStructureCell(gridPos.x, gridPos.y)) {
                        gridManager.setGridCellWall(gridPos.x, gridPos.y, false);
                        markPathfindingDirty();
                        render();
                        updateUI();
                        return;
                    }
                }
                
                // Check for fires to delete - find the closest fire center
                let closestFireIndex = -1;
                let closestDistance = Infinity;
                
                for (let i = 0; i < fires.length; i++) {
                    const fire = fires[i];
                    const distance = Math.sqrt((x - fire.x) ** 2 + (y - fire.y) ** 2);
                    if (distance < fire.radius && distance < closestDistance) {
                        closestDistance = distance;
                        closestFireIndex = i;
                    }
                }
                
                if (closestFireIndex !== -1) {
                    fires[closestFireIndex].removeInvisibleWalls();
                    fires.splice(closestFireIndex, 1);
                    markPathfindingDirty();
                    render();
                    updateUI();
                    return;
                }
                
                // Check for spawn points to delete
                if (typeof spawnPoints !== 'undefined' && Array.isArray(spawnPoints)) {
                    for (let i = spawnPoints.length - 1; i >= 0; i--) {
                        const sp = spawnPoints[i];
                        // Convert spawn point global coords to local for comparison
                        const spLocalX = sp.x - viewOffsetX;
                        const spLocalY = sp.y - viewOffsetY;
                        const distance = Math.sqrt((x - spLocalX) ** 2 + (y - spLocalY) ** 2);
                        if (distance < 20) { // 20 pixel tolerance for spawn point click
                            spawnPoints.splice(i, 1);
                            render();
                            updateUI();
                            return;
                        }
                    }
                }
                
                // Check for potential destinations to delete
                if (typeof window.potentialDestinations !== 'undefined' && Array.isArray(window.potentialDestinations)) {
                    for (let i = window.potentialDestinations.length - 1; i >= 0; i--) {
                        const pd = window.potentialDestinations[i];
                        // Convert to local coordinates
                        const pdLocalX = pd.x - viewOffsetX;
                        const pdLocalY = pd.y - viewOffsetY;
                        const distance = Math.sqrt((x - pdLocalX) ** 2 + (y - pdLocalY) ** 2);
                        if (distance < pd.radius) {
                            // Clear any agents assigned to this potential destination
                            for (const agent of agents) {
                                if (agent.potentialDestination === pd) {
                                    agent.potentialDestination = null;
                                    agent.currentPath = null;
                                }
                            }
                            window.potentialDestinations.splice(i, 1);
                            render();
                            updateUI();
                            return;
                        }
                    }
                }
                
                // Check for vehicle path crosswalks to delete
                if (typeof vehiclePathCrosswalks !== 'undefined' && Array.isArray(vehiclePathCrosswalks)) {
                    const cellSize = (typeof gridManager !== 'undefined' && gridManager && gridManager.cellSize) 
                        ? gridManager.cellSize : 40;
                    for (let i = vehiclePathCrosswalks.length - 1; i >= 0; i--) {
                        const cw = vehiclePathCrosswalks[i];
                        if (!cw) continue;
                        // Calculate crosswalk bounds based on cellsLong and cellsWide
                        const halfLength = (cw.cellsLong * cellSize) / 2;
                        const halfWidth = (cw.cellsWide * cellSize) / 2;
                        // Check distance to crosswalk center
                        const dist = Math.hypot(globalX - cw.x, globalY - cw.y);
                        const tolerance = Math.max(halfLength, halfWidth) + 20;
                        if (dist < tolerance) {
                            // Clear controlling traffic light reference from any traffic lights
                            if (typeof vpTrafficLights !== 'undefined' && Array.isArray(vpTrafficLights)) {
                                for (const tl of vpTrafficLights) {
                                    if (tl.linkedCrosswalks) {
                                        tl.linkedCrosswalks = tl.linkedCrosswalks.filter(
                                            link => !(link.type === 'vp' && link.index === i)
                                        );
                                        // Update indices for remaining crosswalks
                                        for (const link of tl.linkedCrosswalks) {
                                            if (link.type === 'vp' && link.index > i) {
                                                link.index--;
                                            }
                                        }
                                    }
                                }
                            }
                            vehiclePathCrosswalks.splice(i, 1);
                            // Update blocked cells
                            if (typeof updateVehiclePathBlockedCells === 'function') {
                                updateVehiclePathBlockedCells();
                            }
                            markPathfindingDirty();
                            render();
                            updateUI();
                            return;
                        }
                    }
                }
                
                // Check for traffic lights to delete
                if (typeof vpTrafficLights !== 'undefined' && Array.isArray(vpTrafficLights)) {
                    for (let i = vpTrafficLights.length - 1; i >= 0; i--) {
                        const tl = vpTrafficLights[i];
                        if (!tl) continue;
                        // Traffic lights are small, use 30 pixel tolerance
                        const dist = Math.hypot(globalX - tl.x, globalY - tl.y);
                        if (dist < 30) {
                            // Clear controllingTrafficLightId from linked crosswalks
                            if (tl.linkedCrosswalks) {
                                for (const link of tl.linkedCrosswalks) {
                                    if (link.type === 'vp' && vehiclePathCrosswalks && vehiclePathCrosswalks[link.index]) {
                                        vehiclePathCrosswalks[link.index].controllingTrafficLightId = null;
                                    } else if (link.type === 'road' && crosswalks && crosswalks[link.index]) {
                                        crosswalks[link.index].controllingTrafficLightId = null;
                                    }
                                }
                            }
                            vpTrafficLights.splice(i, 1);
                            render();
                            updateUI();
                            return;
                        }
                    }
                }
                
                // Check for regular road crosswalks to delete
                if (typeof crosswalks !== 'undefined' && Array.isArray(crosswalks) && typeof roads !== 'undefined' && Array.isArray(roads)) {
                    for (let i = crosswalks.length - 1; i >= 0; i--) {
                        const cw = crosswalks[i];
                        if (!cw) continue;
                        const road = roads[cw.roadIndex];
                        if (!road) continue;
                        // Calculate crosswalk world position from road and t parameter
                        const sx = road.start.x;
                        const sy = road.start.y;
                        const ex = road.end.x;
                        const ey = road.end.y;
                        const cwX = sx + (ex - sx) * cw.t;
                        const cwY = sy + (ey - sy) * cw.t;
                        // Check distance to crosswalk center
                        const dist = Math.hypot(globalX - cwX, globalY - cwY);
                        const tolerance = 50; // Road crosswalks are about road width
                        if (dist < tolerance) {
                            // Clear controlling traffic light reference from any traffic lights
                            if (typeof vpTrafficLights !== 'undefined' && Array.isArray(vpTrafficLights)) {
                                for (const tl of vpTrafficLights) {
                                    if (tl.linkedCrosswalks) {
                                        tl.linkedCrosswalks = tl.linkedCrosswalks.filter(
                                            link => !(link.type === 'road' && link.index === i)
                                        );
                                        // Update indices for remaining crosswalks
                                        for (const link of tl.linkedCrosswalks) {
                                            if (link.type === 'road' && link.index > i) {
                                                link.index--;
                                            }
                                        }
                                    }
                                }
                            }
                            crosswalks.splice(i, 1);
                            markPathfindingDirty();
                            render();
                            updateUI();
                            return;
                        }
                    }
                }
            }
        });
        
        canvas.addEventListener('mousemove', (e) => {
            const rect = canvas.getBoundingClientRect();
            mouseX = e.clientX - rect.left;
            mouseY = e.clientY - rect.top;
            // Convert mouse coordinates to global for world-facing operations
            const globalMouseX = mouseX + viewOffsetX;
            const globalMouseY = mouseY + viewOffsetY;
            
            // Check if mouse is within canvas bounds
            mouseInCanvas = mouseX >= 0 && mouseX <= canvas.width && mouseY >= 0 && mouseY <= canvas.height;

            // Update vehicle path crosswalk preview position
            if (currentMode === 'addCrosswalk' && window.vpCrosswalkPreview && window.vpCrosswalkPreview.active) {
                window.vpCrosswalkPreview.x = globalMouseX;
                window.vpCrosswalkPreview.y = globalMouseY;
                render();
            }

            // Update building preview position
            if (currentMode === 'addBuilding' && window.buildingPreview && window.buildingPreview.active) {
                window.buildingPreview.x = globalMouseX;
                window.buildingPreview.y = globalMouseY;
                render();
            }

            // Update decor preview position
            if (currentMode === 'addDecor' && window.decorPreview && window.decorPreview.active) {
                window.decorPreview.x = globalMouseX;
                window.decorPreview.y = globalMouseY;
                render();
            }

            // Update streetlight preview position
            if (currentMode === 'addStreetlight' && window.streetlightPreview && window.streetlightPreview.active) {
                window.streetlightPreview.x = globalMouseX;
                window.streetlightPreview.y = globalMouseY;
                render();
            }

            // Update traffic light preview position
            if (currentMode === 'addTrafficLight' && window.trafficLightPreview && window.trafficLightPreview.active) {
                window.trafficLightPreview.x = globalMouseX;
                window.trafficLightPreview.y = globalMouseY;
                render();
            }

            // Update hover grid cell for vehicle path drawing.  When in vehicle path
            // mode, compute the grid cell under the cursor and update the
            // highlight state.  If the cell changes, invoke render() to
            // refresh the highlight.  When leaving vehicle path mode, clear
            // the hover state.
            if (currentMode === 'drawVehiclePath' && mouseInCanvas) {
                let cell = null;
                if (typeof gridManager !== 'undefined' && gridManager && typeof gridManager.worldToGrid === 'function') {
                    cell = gridManager.worldToGrid(globalMouseX, globalMouseY);
                } else {
                    // Approximate grid cell using cell size of 40 if gridManager is unavailable
                    const cs = (typeof gridManager !== 'undefined' && gridManager && typeof gridManager.cellSize === 'number') ? gridManager.cellSize : 40;
                    const gx = Math.floor(globalMouseX / cs);
                    const gy = Math.floor(globalMouseY / cs);
                    cell = { x: gx, y: gy };
                }
                // Only update and rerender when the cell has changed
                if (cell && (!window.hoverVehiclePathCell || cell.x !== window.hoverVehiclePathCell.x || cell.y !== window.hoverVehiclePathCell.y)) {
                    window.hoverVehiclePathCell = { x: cell.x, y: cell.y };
                    render();
                }
            } else {
                // Clear hover state when not in vehicle path mode
                if (window.hoverVehiclePathCell) {
                    window.hoverVehiclePathCell = null;
                    render();
                }
            }
            
            if (currentMode === 'drawRoad' && isDrawingRoad) {
                // Preview the road by tracking the current mouse position.  We
                // store only local coordinates for preview; conversion to
                // global occurs on mouseup when the road is finalized.
                previewRoad = {
                    x1: roadStartX,
                    y1: roadStartY,
                    x2: mouseX,
                    y2: mouseY
                };
                render();
            } else if (currentMode === 'drawVehiclePath' && isDrawingVehiclePath) {
                // Preview the vehicle path by tracking the current mouse position.
                // Use local coordinates for the preview.  The actual path
                // creation happens on mouseup using global coordinates.
                previewVehiclePath = {
                    x1: pathStartX,
                    y1: pathStartY,
                    x2: mouseX,
                    y2: mouseY
                };
                render();
            } else if (currentMode === 'drawWall' && isDrawingWall) {
                previewWall = {
                    x1: wallStartX,
                    y1: wallStartY,
                    x2: mouseX,
                    y2: mouseY
                };
                render();
            } else if (currentMode === 'penTool' && isPenDrawing) {
                // Add point to path if it's far enough from the last point
                const lastPoint = penPath[penPath.length - 1];
                const distance = Math.sqrt((mouseX - lastPoint.x) ** 2 + (mouseY - lastPoint.y) ** 2);
                if (distance > 5) {
                    penPath.push({x: mouseX, y: mouseY});
                    render();
                }
            } else if (currentMode === 'drawBlock' && isDrawingRectangle) {
                previewRectangle = {
                    x1: rectangleStartX,
                    y1: rectangleStartY,
                    x2: mouseX,
                    y2: mouseY
                };
                render();
            } else if (currentMode === 'gridWall' && isDrawingGridWall) {
                // Create grid walls immediately while dragging.  Track that the mouse
                // has moved so we can differentiate a drag from a single click.
                if (gridManager) {
                    const gridPos = gridManager.worldToGrid(globalMouseX, globalMouseY);
                    // Only place a wall if we moved to a different grid cell
                    if (gridPos.x !== lastGridWallX || gridPos.y !== lastGridWallY) {
                        // Visiting a new cell counts as a drag
                        didMoveGridWall = true;
                        lastGridWallX = gridPos.x;
                        lastGridWallY = gridPos.y;
                        // Place a wall at the new position immediately.  Do not remove
                        // existing walls; just add.
                        if (!gridManager.isGridCellWall(gridPos.x, gridPos.y)) {
                            // Add a wall at the new cell.  Defer pathfinding
                            // recalculation until mouseup to reduce lag when
                            // dragging across many cells.  Render
                            // immediately for feedback.
                            gridManager.setGridCellWall(gridPos.x, gridPos.y, true);
                            render();
                            // Do not call updatePathfinding() or updateUI() here.
                        }
                    }
                }
            } else if (currentMode === 'gridExit' && isDrawingGridExit) {
                // Create grid exits immediately while dragging.  Track that the mouse
                // has moved so we can differentiate a drag from a single click.
                if (gridManager) {
                    const gridPos = gridManager.worldToGrid(globalMouseX, globalMouseY);
                    // Only act if we moved to a different grid cell
                    if (gridPos.x !== lastGridExitX || gridPos.y !== lastGridExitY) {
                        // Visiting a new cell counts as a drag
                        didMoveGridExit = true;
                        lastGridExitX = gridPos.x;
                        lastGridExitY = gridPos.y;
                        // Only add an exit if one does not already exist.  Do not remove
                        // existing exits when dragging.
                        if (!gridManager.isGridCellExit(gridPos.x, gridPos.y)) {
                            // Add an exit at this cell without triggering
                            // pathfinding updates during drag.  This reduces
                            // lag when drawing many exits.  The update
                            // will occur on mouseup.
                            toggleGridCellExit(gridPos.x, gridPos.y, true);
                            // Render immediately for user feedback
                            render();
                        }
                    }
                }
            } else if (currentMode === 'eraser') {
                // Always render to show eraser preview, and erase immediately if dragging
                if (isErasing) {
                    // Erase regular walls if eraseWallParts function exists
                    if (typeof eraseWallParts === 'function') {
                        eraseWallParts(globalMouseX, globalMouseY);
                    }
                    // Erase all grid walls within eraser radius immediately
                    eraseGridWallsInRadius(globalMouseX, globalMouseY, eraserRadius);
                    // Also erase any grid cell exits within the eraser radius
                    if (typeof eraseGridExitsInRadius === 'function') {
                        eraseGridExitsInRadius(globalMouseX, globalMouseY, eraserRadius);
                    }
                }
                render();
            } else if (currentMode === 'eraseRepulsion') {
                // Erase wall repulsion while dragging, similar to eraser but
                // without altering the wall geometry.  When the user
                // holds the mouse button and moves, we insert repulsion
                // breaks along the drag path.
                if (isErasingRepulsion) {
                    // Only apply a break if the cursor has moved a
                    // significant distance from the last application.
                    const distanceMoved = Math.sqrt((mouseX - lastEraseRepulsionX) ** 2 + (mouseY - lastEraseRepulsionY) ** 2);
                    if (distanceMoved > eraserRadius * 0.2) {
                        lastEraseRepulsionX = mouseX;
                        lastEraseRepulsionY = mouseY;
                        if (typeof eraseRepulsionAt === 'function') {
                            eraseRepulsionAt(globalMouseX, globalMouseY);
                        }
                    }
                }
                // Render to update eraser preview circle
                render();
            } else if (currentMode === 'door') {
                // Always render to show door preview, and create doors if dragging and moved significantly
                if (isCreatingDoor) {
                    const distanceMoved = Math.sqrt((mouseX - lastDoorX) ** 2 + (mouseY - lastDoorY) ** 2);
                    if (distanceMoved > eraserRadius * 0.3) { // Only create door if moved 30% of radius
                        lastDoorX = mouseX;
                        lastDoorY = mouseY;
                        lastDoorGlobalX = globalMouseX;
                        lastDoorGlobalY = globalMouseY;
                        if (typeof createDoorParts === 'function') {
                            createDoorParts(globalMouseX, globalMouseY);
                        }
                    }
                }
                render();
            } else if (currentMode === 'selectAgents' && isSelecting) {
                // Update selection rectangle ONLY when actively selecting with left mouse button
                previewSelection = {
                    x: Math.min(selectionStart.x, mouseX),
                    y: Math.min(selectionStart.y, mouseY),
                    width: Math.abs(mouseX - selectionStart.x),
                    height: Math.abs(mouseY - selectionStart.y)
                };
                render();
            } else {
                previewWall = null;
                previewRectangle = null;
                // ALWAYS clear selection preview when not actively selecting
                previewSelection = null;
            }
        });
        
        // Wheel event for rotating vehicle path crosswalk preview
        canvas.addEventListener('wheel', (e) => {
            if (currentMode === 'addCrosswalk' && window.vpCrosswalkPreview && window.vpCrosswalkPreview.active) {
                e.preventDefault();
                // Rotate by 15 degrees (π/12 radians) per scroll tick
                const rotationStep = Math.PI / 12;
                if (e.deltaY < 0) {
                    window.vpCrosswalkPreview.rotation += rotationStep;
                } else {
                    window.vpCrosswalkPreview.rotation -= rotationStep;
                }
                // Normalize rotation to 0-2π range
                while (window.vpCrosswalkPreview.rotation < 0) {
                    window.vpCrosswalkPreview.rotation += Math.PI * 2;
                }
                while (window.vpCrosswalkPreview.rotation >= Math.PI * 2) {
                    window.vpCrosswalkPreview.rotation -= Math.PI * 2;
                }
                render();
            }
            
            // Wheel event for rotating building preview (cycle through 0, 90, 180, 270)
            // Also swap cellsX and cellsY to physically rotate the building shape
            if (currentMode === 'addBuilding' && window.buildingPreview && window.buildingPreview.active) {
                e.preventDefault();
                const oldRotation = window.buildingPreview.rotation;
                if (e.deltaY < 0) {
                    window.buildingPreview.rotation = (window.buildingPreview.rotation + 90) % 360;
                } else {
                    window.buildingPreview.rotation = (window.buildingPreview.rotation - 90 + 360) % 360;
                }
                // Swap dimensions when rotating (5x7 <-> 7x5)
                const temp = window.buildingPreview.cellsX;
                window.buildingPreview.cellsX = window.buildingPreview.cellsY;
                window.buildingPreview.cellsY = temp;
                render();
            }
            
            // Wheel event for rotating decor preview (cycle through 0, 90, 180, 270)
            if (currentMode === 'addDecor' && window.decorPreview && window.decorPreview.active) {
                e.preventDefault();
                if (e.deltaY < 0) {
                    window.decorPreview.rotation = (window.decorPreview.rotation + 90) % 360;
                } else {
                    window.decorPreview.rotation = (window.decorPreview.rotation - 90 + 360) % 360;
                }
                render();
            }
            
            // Wheel event for rotating streetlight preview (cycle through 0, 90, 180, 270)
            if (currentMode === 'addStreetlight' && window.streetlightPreview && window.streetlightPreview.active) {
                e.preventDefault();
                if (e.deltaY < 0) {
                    window.streetlightPreview.rotation = (window.streetlightPreview.rotation + 90) % 360;
                } else {
                    window.streetlightPreview.rotation = (window.streetlightPreview.rotation - 90 + 360) % 360;
                }
                render();
            }
        }, { passive: false });
        
        // Keyboard event for adjusting vehicle path crosswalk dimensions
        // Right arrow: increase length by 1 cell
        // Left arrow: decrease length by 1 cell
        // Up arrow: increase width by 1 cell
        // Down arrow: decrease width by 1 cell
        document.addEventListener('keydown', (e) => {
            if (currentMode === 'addCrosswalk' && window.vpCrosswalkPreview && window.vpCrosswalkPreview.active) {
                if (e.key === 'ArrowRight') {
                    e.preventDefault();
                    window.vpCrosswalkPreview.cellsLong = Math.min(20, window.vpCrosswalkPreview.cellsLong + 1);
                    render();
                } else if (e.key === 'ArrowLeft') {
                    e.preventDefault();
                    window.vpCrosswalkPreview.cellsLong = Math.max(1, window.vpCrosswalkPreview.cellsLong - 1);
                    render();
                } else if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    window.vpCrosswalkPreview.cellsWide = Math.min(20, window.vpCrosswalkPreview.cellsWide + 1);
                    render();
                } else if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    window.vpCrosswalkPreview.cellsWide = Math.max(1, window.vpCrosswalkPreview.cellsWide - 1);
                    render();
                }
            }
        });
        
        canvas.addEventListener('mouseup', (e) => {
            if (currentMode === 'drawRoad' && isDrawingRoad) {
                const rect = canvas.getBoundingClientRect();
                const endX = e.clientX - rect.left;
                const endY = e.clientY - rect.top;
                // Convert end coordinates to global
                const endXGlobal = endX + viewOffsetX;
                const endYGlobal = endY + viewOffsetY;
                // Only create a road if it has a meaningful length
                const dx = endXGlobal - roadStartGlobalX;
                const dy = endYGlobal - roadStartGlobalY;
                if (Math.hypot(dx, dy) > 5) {
                    if (typeof createRoad === 'function') {
                        createRoad(roadStartGlobalX, roadStartGlobalY, endXGlobal, endYGlobal);
                    }
                }
                isDrawingRoad = false;
                previewRoad = null;
                render();
                updateUI();
            } else if (currentMode === 'drawVehiclePath' && isDrawingVehiclePath) {
                const rect = canvas.getBoundingClientRect();
                const endX = e.clientX - rect.left;
                const endY = e.clientY - rect.top;
                // Convert end coordinates to global
                let endXGlobal = endX + viewOffsetX;
                let endYGlobal = endY + viewOffsetY;
                // Snap the end point to the nearest grid cell using the same
                // logic as for the start point.  Use gridManager.cellSize if
                // available; otherwise default to 40 units.  This ensures
                // both ends of the path align to grid centres.
                let cellSize = 40;
                if (typeof gridManager !== 'undefined' && gridManager && typeof gridManager.cellSize === 'number') {
                    cellSize = gridManager.cellSize;
                }
                const gridIdxX = Math.round((endXGlobal - cellSize / 2) / cellSize);
                const gridIdxY = Math.round((endYGlobal - cellSize / 2) / cellSize);
                endXGlobal = (gridIdxX + 0.5) * cellSize;
                endYGlobal = (gridIdxY + 0.5) * cellSize;
                // Only create a path if it has a meaningful length after snapping
                const dx = endXGlobal - pathStartGlobalX;
                const dy = endYGlobal - pathStartGlobalY;
                if (Math.hypot(dx, dy) > 5) {
                    if (typeof createVehiclePath === 'function') {
                        createVehiclePath(pathStartGlobalX, pathStartGlobalY, endXGlobal, endYGlobal);
                    }
                }
                isDrawingVehiclePath = false;
                previewVehiclePath = null;
                render();
                updateUI();
            } else if (currentMode === 'drawWall' && isDrawingWall) {
                const rect = canvas.getBoundingClientRect();
                const endX = e.clientX - rect.left;
                const endY = e.clientY - rect.top;
                // Convert end coordinates to global by adding view offsets
                const endXGlobal = endX + viewOffsetX;
                const endYGlobal = endY + viewOffsetY;
                // Push a wall defined in global coordinates.  Use the
                // globally recorded start coordinates saved on mousedown.
                walls.push(new Wall(wallStartGlobalX, wallStartGlobalY, endXGlobal, endYGlobal));
                isDrawingWall = false;
                previewWall = null;
                
                markPathfindingDirty();
                render();
                updateUI();
            } else if (currentMode === 'penTool' && isPenDrawing) {
                // Convert pen path to wall segments
                for (let i = 0; i < penPath.length - 1; i++) {
                    const p1 = penPath[i];
                    const p2 = penPath[i + 1];
                    // Convert local points to global coordinates
                    const g1x = p1.x + viewOffsetX;
                    const g1y = p1.y + viewOffsetY;
                    const g2x = p2.x + viewOffsetX;
                    const g2y = p2.y + viewOffsetY;
                    walls.push(new Wall(g1x, g1y, g2x, g2y));
                }
                
                isPenDrawing = false;
                penPath = [];
                
                markPathfindingDirty();
                render();
                updateUI();
            } else if (currentMode === 'drawBlock' && isDrawingRectangle) {
                const rect = canvas.getBoundingClientRect();
                const endX = e.clientX - rect.left;
                const endY = e.clientY - rect.top;
                // Convert end coordinates to global
                const endXGlobal = endX + viewOffsetX;
                const endYGlobal = endY + viewOffsetY;
                // Determine min/max for global rectangle
                const x1Local = Math.min(rectangleStartX, endX);
                const y1Local = Math.min(rectangleStartY, endY);
                const x2Local = Math.max(rectangleStartX, endX);
                const y2Local = Math.max(rectangleStartY, endY);
                const x1Global = Math.min(rectangleStartGlobalX, endXGlobal);
                const y1Global = Math.min(rectangleStartGlobalY, endYGlobal);
                const x2Global = Math.max(rectangleStartGlobalX, endXGlobal);
                const y2Global = Math.max(rectangleStartGlobalY, endYGlobal);
                
                // Only create rectangle if it has meaningful size
                if (Math.abs(x2Local - x1Local) > 5 && Math.abs(y2Local - y1Local) > 5) {
                    walls.push(new Wall(x1Global, y1Global, x2Global, y1Global)); // Top
                    walls.push(new Wall(x2Global, y1Global, x2Global, y2Global)); // Right
                    walls.push(new Wall(x2Global, y2Global, x1Global, y2Global)); // Bottom
                    walls.push(new Wall(x1Global, y2Global, x1Global, y1Global)); // Left
                }
                
                isDrawingRectangle = false;
                previewRectangle = null;
                
                markPathfindingDirty();
                render();
                updateUI();
            }
            
            // If we were drawing grid walls, finalize the operation.  For a drag
            // (didMoveGridWall true), ensure the final cell has a wall.  For a
            // single click (didMoveGridWall false), toggle the starting cell
            // back to its original state if it originally had a wall.  We do
            // not remove walls for drag operations or double-add the start cell
            // because it was added on mousedown if necessary.
            if (isDrawingGridWall) {
                // Finalize drawing of grid walls. We defer pathfinding updates
                // until mouseup to reduce lag during drag operations.
                if (gridManager) {
                    // Determine which cell the mouse released on (global coords)
                    const rect = canvas.getBoundingClientRect();
                    const upXLocal = e.clientX - rect.left;
                    const upYLocal = e.clientY - rect.top;
                    const upXGlobal = upXLocal + viewOffsetX;
                    const upYGlobal = upYLocal + viewOffsetY;
                    let gridPos = gridManager.worldToGrid(upXGlobal, upYGlobal);
                    let needUpdate = false;
                    if (didMoveGridWall) {
                        // Dragging: clamp release cell to be adjacent to last visited
                        const dx = gridPos.x - lastGridWallX;
                        const dy = gridPos.y - lastGridWallY;
                        if (Math.abs(dx) > 1 || Math.abs(dy) > 1) {
                            const clampedX = lastGridWallX + Math.sign(dx);
                            const clampedY = lastGridWallY + Math.sign(dy);
                            gridPos = { x: clampedX, y: clampedY };
                        }
                        // If final cell is not yet a wall, add it now (no update yet)
                        if (!gridManager.isGridCellWall(gridPos.x, gridPos.y)) {
                            gridManager.setGridCellWall(gridPos.x, gridPos.y, true);
                        }
                        // Always update once after a drag to account for all placed walls
                        needUpdate = true;
                    } else {
                        // Single click: we toggled the starting cell on mousedown
                        // if it originally had no wall.  If it originally had a wall,
                        // remove it now to emulate toggle.  Either way, we need
                        // to update pathfinding once.
                        if (startGridWallX >= 0 && startGridWallY >= 0) {
                            if (startGridWallHadWall) {
                                // Remove original wall
                                gridManager.setGridCellWall(startGridWallX, startGridWallY, false);
                            }
                            // Whether we removed or added a wall, we need to update
                            needUpdate = true;
                        }
                    }
                    if (needUpdate) {
                        markPathfindingDirty();
                        render();
                        updateUI();
                    }
                }
                // Reset drawing state
                isDrawingGridWall = false;
            }
            // If we were drawing grid exits, finalize the operation.  For a drag
            // (didMoveGridExit true), ensure the final cell has an exit.  For
            // a single click (didMoveGridExit false), toggle the starting cell
            // back to its original state if it originally had an exit.  Do not
            // remove exits for drag operations or double-add the start cell
            // because it was added on mousedown if necessary.
            if (isDrawingGridExit) {
                // Finalize drawing of grid exits. Similar to grid walls, we
                // want to add an exit at the release cell but avoid
                // overshooting beyond the last visited cell when dragging.
                let performedUpdate = false;
                if (gridManager) {
                    const rect = canvas.getBoundingClientRect();
                    const upXLocal = e.clientX - rect.left;
                    const upYLocal = e.clientY - rect.top;
                    const upXGlobal = upXLocal + viewOffsetX;
                    const upYGlobal = upYLocal + viewOffsetY;
                    let gridPos = gridManager.worldToGrid(upXGlobal, upYGlobal);
                    if (didMoveGridExit) {
                        // Dragging: clamp release cell to at most one cell
                        // away from the last visited cell to prevent
                        // overshooting.
                        const dx = gridPos.x - lastGridExitX;
                        const dy = gridPos.y - lastGridExitY;
                        if (Math.abs(dx) > 1 || Math.abs(dy) > 1) {
                            const clampedX = lastGridExitX + Math.sign(dx);
                            const clampedY = lastGridExitY + Math.sign(dy);
                            gridPos = { x: clampedX, y: clampedY };
                        }
                        // Add an exit at the clamped cell if one does not exist.
                        // Use default skipUpdate=false so pathfinding is
                        // recalculated exactly once at the end of the drag.
                        if (!gridManager.isGridCellExit(gridPos.x, gridPos.y)) {
                            toggleGridCellExit(gridPos.x, gridPos.y);
                            performedUpdate = true;
                        }
                        // Do not toggle the start cell on drag
                    } else {
                        // Not dragging: single click.  If the start cell
                        // originally had an exit, remove it. Otherwise, we
                        // added an exit on mousedown and need to update
                        // pathfinding once now.
                        if (startGridExitX >= 0 && startGridExitY >= 0) {
                            if (startGridExitHadExit) {
                                // Remove the original exit and update pathfinding
                                toggleGridCellExit(startGridExitX, startGridExitY);
                                performedUpdate = true;
                            } else {
                                // We added an exit on mousedown with skipUpdate.
                                // Mark pathfinding as needing update here.
                                markPathfindingDirty();
                                // Invalidate and recalc universal paths if needed
                                if (typeof universalPathfinding !== 'undefined' && universalPathfinding && universalPathfinding.isCalculated) {
                                    if (typeof clearUniversalPaths === 'function') {
                                        clearUniversalPaths();
                                    }
                                    const blockSize = universalPathfinding.blockSize || 1;
                                    if (typeof calculateUniversalPaths === 'function') {
                                        calculateUniversalPaths(blockSize);
                                    }
                                }
                                render();
                                updateUI();
                                performedUpdate = true;
                            }
                        }
                    }
                }
                // If no update has been performed yet (e.g. no exit toggled on drag
                // because the final cell already had an exit), we still need
                // to update pathfinding once to account for any cells that
                // were added during the drag.  This ensures exits placed
                // during mousedown/mousemove are recognized by the pathfinder.
                if (!performedUpdate) {
                    markPathfindingDirty();
                    if (typeof universalPathfinding !== 'undefined' && universalPathfinding && universalPathfinding.isCalculated) {
                        if (typeof clearUniversalPaths === 'function') {
                            clearUniversalPaths();
                        }
                        const blockSize = universalPathfinding.blockSize || 1;
                        if (typeof calculateUniversalPaths === 'function') {
                            calculateUniversalPaths(blockSize);
                        }
                    }
                    render();
                    updateUI();
                }
                // Reset drawing state
                isDrawingGridExit = false;
            }
            
            // Stop erasing on mouse up
            if (isErasing) {
                isErasing = false;
            }

            // Stop erasing repulsion on mouse up
            if (isErasingRepulsion) {
                isErasingRepulsion = false;
            }
            
            // Stop creating doors on mouse up
            if (isCreatingDoor) {
                isCreatingDoor = false;
            }
            
            // Complete selection on mouse up (only for LEFT mouse button)
            if (isSelecting && e.button === 0) {
                console.log('MouseUp completing selection');
                const rect = canvas.getBoundingClientRect();
                const x2 = e.clientX - rect.left;
                const y2 = e.clientY - rect.top;
                
                // Compute the selection rectangle in canvas-local coordinates
                const selectionRect = {
                    x: Math.min(selectionStart.x, x2),
                    y: Math.min(selectionStart.y, y2),
                    width: Math.abs(x2 - selectionStart.x),
                    height: Math.abs(y2 - selectionStart.y)
                };
                // Convert the selection rectangle to global coordinates by adding the
                // current view offsets.  This ensures agents in other minimap
                // quadrants can be selected correctly when the map is panned.
                const globalSelectionRect = {
                    x: selectionRect.x + viewOffsetX,
                    y: selectionRect.y + viewOffsetY,
                    width: selectionRect.width,
                    height: selectionRect.height
                };
                
                // Clear previous selection if not holding Ctrl/Cmd
                if (!e.ctrlKey && !e.metaKey) {
                    selectedAgents = [];
                }
                
                // Add agents within the global selection rectangle
                for (const agent of agents) {
                    if (agent.x >= globalSelectionRect.x && 
                        agent.x <= globalSelectionRect.x + globalSelectionRect.width &&
                        agent.y >= globalSelectionRect.y && 
                        agent.y <= globalSelectionRect.y + globalSelectionRect.height) {
                        if (!selectedAgents.includes(agent)) {
                            selectedAgents.push(agent);
                        }
                    }
                }
                
                console.log('Selected agents count:', selectedAgents.length);
                console.log('About to call render() with selectedAgents:', selectedAgents.map(a => `Agent at (${Math.round(a.x)}, ${Math.round(a.y)})`));
                
                isSelecting = false;
                previewSelection = null;
                
                // Set a flag to prevent the click handler from immediately clearing the selection
                window.justCompletedDragSelection = true;
                setTimeout(() => {
                    window.justCompletedDragSelection = false;
                }, 100); // Clear flag after 100ms
                
                // Check if this was a simple click (not a drag) on empty space for deselection
                if (selectionRect.width < 5 && selectionRect.height < 5 && selectedAgents.length === 0) {
                    // This was a click on empty space with no agents selected, check if we had agents before
                    // We need to check if there were previously selected agents to deselect
                    if (window.previouslySelectedAgents && window.previouslySelectedAgents.length > 0) {
                        // Restore agents to their original type-based behaviors
                        window.previouslySelectedAgents.forEach(agent => {
                            // Clear any temporary destinations and queue behaviors
                            agent.tempDestination = null;
                            agent.isQueuing = false;
                            agent.queueTarget = null;
                            agent.queueLeader = null;
                            agent.isQueueHead = false;
                            
                            // Clear current path and force new pathfinding with original behavior
                            agent.currentPath = null;
                            agent.lastPathRequest = 0;
                            
                            // Restore type-specific behaviors
                            if (agent.type === 2 || agent.type === 9) {
                                agent.isExploring = true;
                                agent.canSeeDestination = false;
                            }
                        });
                        window.previouslySelectedAgents = [];
                    }
                }
                
                // Store current selection for potential deselection
                window.previouslySelectedAgents = [...selectedAgents];
                
                // Update mode indicator with selection count
                document.getElementById('modeIndicator').textContent = 
                    selectedAgents.length > 0 ? 
                    `${selectedAgents.length} agents selected` : 
                    'Drag to select multiple agents';
                
                render();
            }
            
            // ALWAYS clear selection rectangle on ANY mouseup to prevent lingering
            if (previewSelection !== null) {
                previewSelection = null;
                render();
            }
        });
        
        // Canvas mouse enter/leave events
        canvas.addEventListener('mouseenter', () => {
            // Mark that the mouse is in the canvas
            mouseInCanvas = true;
            if (typeof window !== 'undefined') {
                window.mouseInCanvas = true;
            }
            render();
        });
        
        canvas.addEventListener('mouseleave', () => {
            // Mark that the mouse is no longer within the canvas bounds.  This flag is
            // used in the mousemove handler to decide whether to update the hover
            // highlight for vehicle path drawing.  When leaving the canvas we also
            // clear any hovered vehicle path cell so that the highlight disappears.
            mouseInCanvas = false;
            if (typeof window !== 'undefined' && window.hoverVehiclePathCell) {
                window.hoverVehiclePathCell = null;
            }
            // Hide building/decor/streetlight previews when mouse leaves canvas
            if (typeof window !== 'undefined') {
                window.mouseInCanvas = false;
            }
            render(); // Re-render to hide eraser preview and remove hover highlight
        });

/*
 * Create a road given two global endpoints.  A road is represented by
 * two parallel Wall objects (stored in the global walls array) and an
 * entry in the global roads array.  Each road stores its start and
 * end positions, half width, lane offset, and nodes for rendering.
 * The roadWidth constant determines the total width of the road in
 * world units.
 */
function createRoad(x1, y1, x2, y2) {
    // Compute direction and length
    const dx = x2 - x1;
    const dy = y2 - y1;
    const length = Math.hypot(dx, dy);
    if (length < 1e-6) return;
    const dUnitX = dx / length;
    const dUnitY = dy / length;
    // Perpendicular (normal) vector
    const nUnitX = -dUnitY;
    const nUnitY = dUnitX;
    // Define road width and derive half width and lane offset
    const roadWidth = 40; // total width of the road in world units
    const halfWidth = roadWidth / 2;
    const laneOffset = halfWidth / 2;
    // Boundary lines (two walls).  Offset the endpoints along the normal.
    const b1x1 = x1 + nUnitX * halfWidth;
    const b1y1 = y1 + nUnitY * halfWidth;
    const b1x2 = x2 + nUnitX * halfWidth;
    const b1y2 = y2 + nUnitY * halfWidth;
    const b2x1 = x1 - nUnitX * halfWidth;
    const b2y1 = y1 - nUnitY * halfWidth;
    const b2x2 = x2 - nUnitX * halfWidth;
    const b2y2 = y2 - nUnitY * halfWidth;
    // Create wall objects and push to global walls array.  Track their
    // indices so we can later modify their repulsion behaviour (e.g. for
    // crosswalks).  The current length of the walls array marks the
    // index of the first boundary wall for this road.
    const wallStartIndex = walls.length;
    const wall1 = new Wall(b1x1, b1y1, b1x2, b1y2);
    const wall2 = new Wall(b2x1, b2y1, b2x2, b2y2);
    // Add only the two boundary walls.  The central dashed line is
    // purely decorative and will be drawn in animation.js, so it is
    // not added as a wall object.  This prevents the dashed line from
    // blocking agents or contributing to repulsion.  See animation.js
    // for how the dashed centre line is rendered.
    walls.push(wall1);
    walls.push(wall2);
    // ----------------------------------------------------------------
    // Construct road nodes.  Each road is decomposed into five
    // cross‑sectional bands: left boundary, left lane, centre, right
    // lane and right boundary.  Each node records both a start and end
    // position along the road, a colour and a type index.  The colour
    // is chosen from the global roadNodeColors array defined near the
    // top of this file.  Highlight flags are initialised to false.
    const offsets = [halfWidth, laneOffset, 0, -laneOffset, -halfWidth];
    const nodes = [];
    for (let i = 0; i < offsets.length; i++) {
        const off = offsets[i];
        const startX = x1 + nUnitX * off;
        const startY = y1 + nUnitY * off;
        const endX = x2 + nUnitX * off;
        const endY = y2 + nUnitY * off;
        nodes.push({
            start: { x: startX, y: startY },
            end: { x: endX, y: endY },
            color: (Array.isArray(roadNodeColors) && roadNodeColors[i]) ? roadNodeColors[i] : '#ffffff',
            type: i,
            highlightStart: false,
            highlightEnd: false,
            hideStart: false,
            hideEnd: false
        });
    }
    // Compose road object.  Include halfWidth and laneOffset for
    // downstream computations (lane guidance, vehicle sizing).  Store
    // wall indices so crosswalks can manipulate repulsion on the side
    // boundaries.  The nodes array now contains exactly five objects
    // corresponding to the cross‑sectional bands.
    const road = {
        start: { x: x1, y: y1 },
        end: { x: x2, y: y2 },
        halfWidth: halfWidth,
        laneOffset: laneOffset,
        wallIndices: [wallStartIndex, wallStartIndex + 1],
        length: length,
        nodes: nodes,
        // bridgingNodes will be assigned later if this road connects to an
        // existing road
        bridgingNodes: null,
        // the index of the road this road connects to, if any
        connectedTo: null,
        // reference to the next road if this road is continued
        nextRoad: null,
        // whether vehicles should spawn on this road
        skipSpawn: false,
        // whether to hide bridging nodes when drawing
        hideBridgingNodes: false,
        // Array indicating whether each lane (0: left/top, 1: right/bottom) is a dropoff lane.
        // Dropoff lanes cause vehicles to stop once at a random location and wait
        // for a random duration before continuing.  Initialised to false for
        // both lanes; users can toggle these via the Dropoff Lane tool.
        dropoffLanes: [false, false]
    };

    // ----------------------------------------------------------------------
    // Assign a mapIndex to this road so it remains anchored to the
    // minimap region in which it was created.  When map mode is
    // enabled, window.activeMiniMapIndex stores the currently
    // selected minimap cell.  Assigning mapIndex here allows the
    // renderer to filter roads by minimap index when drawing both the
    // main view and the minimap thumbnails.  When this road connects
    // to an existing road, inherit the mapIndex from the connected
    // road to ensure that the entire chain of connected roads belongs
    // to the same region.  If no map mode is active or the global
    // value is undefined, default to 0.
    if (typeof window !== 'undefined' && typeof window.activeMiniMapIndex === 'number') {
        road.mapIndex = window.activeMiniMapIndex;
    } else {
        road.mapIndex = 0;
    }
    if (connectedRoadIndex >= 0 && roads[connectedRoadIndex] && typeof roads[connectedRoadIndex].mapIndex !== 'undefined') {
        // Inherit the mapIndex from the connected road so that chained
        // roads do not span multiple minimap regions.  This
        // assignment occurs after setting road.mapIndex from the
        // current active minimap to ensure that explicitly drawn
        // branches still adopt the connected road's index.
        road.mapIndex = roads[connectedRoadIndex].mapIndex;
    }
    // Determine if the start of this road is close to the end of a
    // previously drawn road.  If so, establish a connection between
    // matching cross‑sectional bands.  We perform this detection before
    // adding the new road to the global roads array.
    let connectedRoad = null;
    let connectedRoadIndex = -1;
    // Iterate over existing roads; do not consider the new road (not yet added)
    for (let i = 0; i < roads.length; i++) {
        const r = roads[i];
        if (!r || !r.end) continue;
        let shouldConnect = false;
        // If a gridManager is available, only connect roads when the
        // start of the new road and the end of the existing road lie
        // within the same grid cell.  This reduces accidental
        // connections and requires more deliberate placement by the
        // user.  When no gridManager exists, fall back to the
        // Euclidean distance threshold defined by roadConnectionThreshold.
        if (typeof gridManager !== 'undefined' && gridManager && typeof gridManager.worldToGrid === 'function') {
            const startCell = gridManager.worldToGrid(x1, y1);
            const endCell = gridManager.worldToGrid(r.end.x, r.end.y);
            if (startCell && endCell && startCell.x === endCell.x && startCell.y === endCell.y) {
                shouldConnect = true;
            }
        } else {
            const dist = Math.hypot(x1 - r.end.x, y1 - r.end.y);
            if (dist <= roadConnectionThreshold) {
                shouldConnect = true;
            }
        }
        if (shouldConnect) {
            connectedRoad = r;
            connectedRoadIndex = i;
            break;
        }
    }
    // If we detected an existing road ending at the start position, determine
    // whether the starting cell is a junction.  A junction occurs when more
    // than one road/path connects or branches at the same grid cell.  In
    // such cases, we attach the new road as a branch rather than linking
    // it directly.  Branch roads do not spawn vehicles and preserve the
    // node markers so that vehicles can turn at the junction.
    let isJunction = false;
    if (connectedRoad) {
        // Determine the start cell of the new road using the grid manager
        let startCellForJunction = null;
        if (typeof gridManager !== 'undefined' && gridManager && typeof gridManager.worldToGrid === 'function') {
            startCellForJunction = gridManager.worldToGrid(x1, y1);
        }
        // Approximate the cell when gridManager is unavailable
        if (!startCellForJunction) {
            const cs = (typeof gridManager !== 'undefined' && gridManager && typeof gridManager.cellSize === 'number') ? gridManager.cellSize : 40;
            startCellForJunction = { x: Math.floor(x1 / cs), y: Math.floor(y1 / cs) };
        }
        if (startCellForJunction) {
            // Count connections at this cell: endpoints of roads and branch cells
            let connectionsAtCell = 0;
            for (const r of roads) {
                if (!r) continue;
                // Check start and end endpoints
                if (r.start && r.end) {
                    let sCell = null;
                    let eCell = null;
                    if (typeof gridManager !== 'undefined' && gridManager && typeof gridManager.worldToGrid === 'function') {
                        sCell = gridManager.worldToGrid(r.start.x, r.start.y);
                        eCell = gridManager.worldToGrid(r.end.x, r.end.y);
                    } else {
                        const cs2 = (typeof gridManager !== 'undefined' && gridManager && typeof gridManager.cellSize === 'number') ? gridManager.cellSize : 40;
                        sCell = { x: Math.floor(r.start.x / cs2), y: Math.floor(r.start.y / cs2) };
                        eCell = { x: Math.floor(r.end.x / cs2), y: Math.floor(r.end.y / cs2) };
                    }
                    if (sCell && sCell.x === startCellForJunction.x && sCell.y === startCellForJunction.y) {
                        connectionsAtCell++;
                    }
                    if (eCell && eCell.x === startCellForJunction.x && eCell.y === startCellForJunction.y) {
                        connectionsAtCell++;
                    }
                }
                // Check branch cells on this road if present
                if (r.branches && Array.isArray(r.branches)) {
                    for (const br of r.branches) {
                        if (!br || !br.cell) continue;
                        if (br.cell.x === startCellForJunction.x && br.cell.y === startCellForJunction.y) {
                            connectionsAtCell++;
                        }
                    }
                }
            }
            // Junction if more than one connection exists (connectedRoad counts as one)
            if (connectionsAtCell > 1) {
                isJunction = true;
            }
        }
    }

    if (connectedRoad && isJunction) {
        // Treat the new road as a branch originating from connectedRoad.  Do not
        // link directly or hide nodes.  Disable spawning on this road and
        // record the branch in the connected road's branches array.  The
        // branch object stores the grid cell and the lane index on the new
        // road that vehicles should join.  Determine the closest lane on
        // the new road to the junction cell to assign the lane.
        road.skipSpawn = true;
        // Determine lane assignment: compute world coordinate of junction cell
        let jx = x1;
        let jy = y1;
        if (typeof gridManager !== 'undefined' && gridManager && typeof gridManager.gridToWorld === 'function') {
            // Use the centre of the grid cell for more accurate positioning
            const world = gridManager.gridToWorld(startCellForJunction.x, startCellForJunction.y);
            if (world) {
                jx = world.x;
                jy = world.y;
            }
        }
        // Compute distance from junction point to each lane's start on the new road
        const laneIndicesForNew = [1, 3];
        let chosenLaneIdx = 0;
        let bestLaneDist = Infinity;
        for (let li = 0; li < laneIndicesForNew.length; li++) {
            const nodeIdx = laneIndicesForNew[li];
            const node = road.nodes[nodeIdx];
            if (!node || !node.start) continue;
            const dxLane = node.start.x - jx;
            const dyLane = node.start.y - jy;
            const distLane = Math.hypot(dxLane, dyLane);
            if (distLane < bestLaneDist) {
                bestLaneDist = distLane;
                chosenLaneIdx = li; // 0 for laneIndicesForNew[0] (node 1), 1 for laneIndicesForNew[1] (node 3)
            }
        }
        // Map chosenLaneIdx (0 or 1) to new road lane index (0 for node 1, 1 for node 3)
        const newRoadLaneIndex = chosenLaneIdx;
        // Record branchFrom on the new road for reference
        road.branchFrom = { road: roads.indexOf(connectedRoad), cell: startCellForJunction };
        // Attach branch information to connectedRoad
        if (!connectedRoad.branches) {
            connectedRoad.branches = [];
        }
        connectedRoad.branches.push({ path: road, cell: startCellForJunction, lane: newRoadLaneIndex });
        // Remove any spawn schedule that may have been created for this road
        if (typeof vehicleSpawnSchedules !== 'undefined' && Array.isArray(vehicleSpawnSchedules)) {
            vehicleSpawnSchedules = vehicleSpawnSchedules.filter((sched) => sched.road !== road);
            if (typeof window !== 'undefined') {
                window.vehicleSpawnSchedules = vehicleSpawnSchedules;
            }
        }
        // Push the road to the global roads array and return early to skip linking
        roads.push(road);
        // Mark pathfinding as needing update for the new road's boundaries
        if (typeof markPathfindingDirty === 'function') {
            markPathfindingDirty();
        }
        // Expose creation on window so UI can call it
        if (typeof window !== 'undefined') {
            window.createRoad = createRoad;
        }
        return road;
    }

    if (connectedRoad) {
        // Only proceed with linking logic when both roads use the new five‑band
        // node structure.  This guards against mixing old and new formats.
        if (Array.isArray(connectedRoad.nodes) && connectedRoad.nodes.length === nodes.length) {
            // Link the roads so that vehicles can continue from the old road
            // directly onto this new one.  Skip spawning on the new road to
            // avoid duplicate spawns.
            connectedRoad.nextRoad = road;
            road.skipSpawn = true;
            // Hide the visual end markers of the connected road and the
            // start markers of the new road.  These nodes still exist for
            // physics and spawning but are not drawn.
            for (let hi = 0; hi < nodes.length; hi++) {
                connectedRoad.nodes[hi].hideEnd = true;
                nodes[hi].hideStart = true;
            }
            road.connectedTo = connectedRoadIndex;
            // Compute angle between the new road and the reverse of the existing road.
            // If this angle is acute (< 90°), the border walls and lane lines
            // will overlap.  In that case, trim the extruding parts by
            // computing the intersection of each corresponding pair of
            // cross‑sectional lines and connecting them at that point.
            const odx = connectedRoad.end.x - connectedRoad.start.x;
            const ody = connectedRoad.end.y - connectedRoad.start.y;
            const rdx = x2 - x1;
            const rdy = y2 - y1;
            // Reverse the old road direction for comparison
            const rOldX = -odx;
            const rOldY = -ody;
            const normOld = Math.hypot(rOldX, rOldY);
            const normNew = Math.hypot(rdx, rdy);
            let acute = false;
            if (normOld > 1e-6 && normNew > 1e-6) {
                const dot = (rOldX * rdx + rOldY * rdy) / (normOld * normNew);
                // Clamp dot to avoid NaN from floating point errors
                const clamped = Math.min(1, Math.max(-1, dot));
                const angle = Math.acos(clamped);
                // Treat nearly all angles less than 180 degrees as requiring
                // trimming.  When angle approaches π (parallel or anti-parallel),
                // the intersection may not exist and the code below will
                // gracefully fall back to midpoints when lineIntersection
                // returns null.
                acute = angle < Math.PI - 1e-6;
            }
            const bridging = [];
            // Helper to compute intersection of two line segments extended infinitely
            const lineIntersection = (ax, ay, bx, by, cx, cy, dx2, dy2) => {
                const denom = (ax - bx) * (cy - dy2) - (ay - by) * (cx - dx2);
                if (Math.abs(denom) < 1e-12) return null;
                const numX = (ax * by - ay * bx) * (cx - dx2) - (ax - bx) * (cx * dy2 - cy * dx2);
                const numY = (ax * by - ay * bx) * (cy - dy2) - (ay - by) * (cx * dy2 - cy * dx2);
                return { x: numX / denom, y: numY / denom };
            };
            for (let i = 0; i < nodes.length; i++) {
                // Always set highlight flags regardless of trimming
                connectedRoad.nodes[i].highlightEnd = true;
                nodes[i].highlightStart = true;
                let ox = connectedRoad.nodes[i].end.x;
                let oy = connectedRoad.nodes[i].end.y;
                let nx = nodes[i].start.x;
                let ny = nodes[i].start.y;
                let intersection = null;
                if (acute) {
                    // Compute intersection between the old road's offset line and the new road's offset line.
                    const oStart = connectedRoad.nodes[i].start;
                    const oEnd = connectedRoad.nodes[i].end;
                    const nStart = nodes[i].start;
                    const nEnd = nodes[i].end;
                    intersection = lineIntersection(oStart.x, oStart.y, oEnd.x, oEnd.y, nStart.x, nStart.y, nEnd.x, nEnd.y);
                    if (intersection) {
                        ox = intersection.x;
                        oy = intersection.y;
                        nx = intersection.x;
                        ny = intersection.y;
                        // Update old road node end and new road node start to intersection
                        connectedRoad.nodes[i].end = { x: ox, y: oy };
                        nodes[i].start = { x: nx, y: ny };
                        // If this is the boundary (i==0 or i==4), update the wall endpoints accordingly
                        if (i === 0 || i === nodes.length - 1) {
                            // Old wall: update its end point
                            const oldWallIdx = connectedRoad.wallIndices[i === 0 ? 0 : 1];
                            const oldWall = walls[oldWallIdx];
                            if (oldWall) {
                                oldWall.x2 = ox;
                                oldWall.y2 = oy;
                            }
                            // New wall: update its start point (wallStartIndex corresponds to the first wall of new road)
                            const newWallIdx = wallStartIndex + (i === 0 ? 0 : 1);
                            const newWall = walls[newWallIdx];
                            if (newWall) {
                                newWall.x1 = nx;
                                newWall.y1 = ny;
                            }
                        }
                        // If this is the centre band, update road end/start for visual centre line
                        if (i === 2) {
                            // Adjust the end of the old road and the start of the new road
                            connectedRoad.end = { x: ox, y: oy };
                            road.start = { x: nx, y: ny };
                            // Update lengths
                            connectedRoad.length = Math.hypot(connectedRoad.end.x - connectedRoad.start.x, connectedRoad.end.y - connectedRoad.start.y);
                            road.length = Math.hypot(road.end.x - road.start.x, road.end.y - road.start.y);
                        }
                        // If this is one of the vehicle lanes, update the spawn schedule for the connected road
                        if (i === 1 || i === 3) {
                            // Find schedule entry for the connected road and update lane start/end
                            if (typeof vehicleSpawnSchedules !== 'undefined' && Array.isArray(vehicleSpawnSchedules)) {
                                for (const sched of vehicleSpawnSchedules) {
                                    if (sched.road === connectedRoad && Array.isArray(sched.lanes)) {
                                        // Determine which lane to update.  Vehicle paths use a single
                                        // lane (sched.lanes.length === 1) while physical roads use two
                                        // lanes.  When only one lane exists, update that lane
                                        // regardless of whether i is 1 or 3.  Otherwise map i=1 → lane 0
                                        // and i=3 → lane 1.
                                        const laneIdx = (sched.lanes.length === 1) ? 0 : ((i === 1) ? 0 : 1);
                                        if (sched.lanes[laneIdx]) {
                                            sched.lanes[laneIdx].start = connectedRoad.nodes[i].start;
                                            sched.lanes[laneIdx].end = connectedRoad.nodes[i].end;
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
                // Compute bridging node location.  When an acute angle is present
                // and we have an intersection, use the intersection point as
                // the bridging node so that extruding midpoints are not drawn.
                let bx, by;
                if (intersection) {
                    bx = intersection.x;
                    by = intersection.y;
                } else {
                    bx = (connectedRoad.nodes[i].end.x + nodes[i].start.x) / 2;
                    by = (connectedRoad.nodes[i].end.y + nodes[i].start.y) / 2;
                }
                bridging.push({ x: bx, y: by, color: nodes[i].color });
            }
            road.bridgingNodes = bridging;
            // Mark bridging nodes to be hidden during rendering
            road.hideBridgingNodes = true;
            // Ensure that no vehicle spawn schedule exists for this new road.  If
            // a schedule was created before skipSpawn was set, remove it from
            // the schedule list.  This prevents cars from spawning on the
            // new road when it is connected to an existing one.
            if (typeof vehicleSpawnSchedules !== 'undefined' && Array.isArray(vehicleSpawnSchedules)) {
                vehicleSpawnSchedules = vehicleSpawnSchedules.filter((sched) => sched.road !== road);
                // Reassign to global in case the array reference changed
                if (typeof window !== 'undefined') {
                    window.vehicleSpawnSchedules = vehicleSpawnSchedules;
                }
            }
            // Propagate spawn disabling to the connected road if it is itself
            // connected to a previous road.  In a chain of roads, only the
            // first road should spawn vehicles.  All subsequent roads
            // (including intermediate roads) must not spawn, so mark
            // connectedRoad.skipSpawn accordingly and remove its schedule.
            if (connectedRoad.connectedTo !== null) {
                connectedRoad.skipSpawn = true;
                if (typeof vehicleSpawnSchedules !== 'undefined' && Array.isArray(vehicleSpawnSchedules)) {
                    vehicleSpawnSchedules = vehicleSpawnSchedules.filter((sched) => sched.road !== connectedRoad);
                    if (typeof window !== 'undefined') {
                        window.vehicleSpawnSchedules = vehicleSpawnSchedules;
                    }
                }
            }
        }
    }
    // Add the constructed road to the global array
    roads.push(road);
    // Mark pathfinding as needing update for the new walls (boundaries)
    if (typeof markPathfindingDirty === 'function') {
        markPathfindingDirty();
    }
    // Initialise vehicle spawn schedule for this road.  Each road has
    // two vehicle lanes corresponding to the left and right lanes
    // (indices 1 and 3).  Vehicles will be spawned according to
    // randomised schedules defined below.  We skip central and
    // boundary bands when spawning vehicles.
    if (typeof vehicleSpawnSchedules !== 'undefined') {
        const currentTime = (typeof window !== 'undefined' && typeof window.simulationTime === 'number') ? window.simulationTime : 0;
        // For each lane we store start and end references.  Lane 0 is the left lane (index 1) and lane 1 is the right lane (index 3).
        const laneStartEnd = [
            { start: road.nodes[1].start, end: road.nodes[1].end },
            { start: road.nodes[3].start, end: road.nodes[3].end }
        ];
        // Create the schedule entry only if this road should spawn vehicles.
        if (!road.skipSpawn) {
            const scheduleEntry = {
                road: road,
                lanes: laneStartEnd.map((le, idx) => ({
                    nextSpawn: currentTime + (1 + Math.random() * 2),
                    start: le.start,
                    end: le.end,
                    laneIndex: idx
                }))
            };
            // The lane half width corresponds to the lane offset for sizing vehicles
            scheduleEntry.laneHalfWidth = road.laneOffset;
            vehicleSpawnSchedules.push(scheduleEntry);
        }
    }
}

/*
 * Create a stand‑alone vehicle path.  A vehicle path resembles the
 * lane guidance lines of a road but omits the boundary walls and
 * dashed centreline.  Paths are drawn by clicking and dragging like
 * roads.  When a new path is started at the end of an existing
 * path, they are linked so that vehicles traverse them in sequence.
 * Vehicles only spawn on the first path in a chain and disappear
 * when reaching the end of the final path.
 *
 * @param {number} x1 - Global x‑coordinate of the start point
 * @param {number} y1 - Global y‑coordinate of the start point
 * @param {number} x2 - Global x‑coordinate of the end point
 * @param {number} y2 - Global y‑coordinate of the end point
 */
function createVehiclePath(x1, y1, x2, y2) {
    // Compute direction and length of the proposed path
    const dx = x2 - x1;
    const dy = y2 - y1;
    const length = Math.hypot(dx, dy);
    if (length < 1e-6) return;
    const dUnitX = dx / length;
    const dUnitY = dy / length;
    // Perpendicular (normal) vector
    const nUnitX = -dUnitY;
    const nUnitY = dUnitX;
    // Define path width similar to roads.  We reuse the road width of 40
    // units to maintain consistent lane spacing (two lanes separated by
    // the centreline).  halfWidth yields the distance from the centre
    // to each boundary, and laneOffset is half that again for the
    // green lane guidance lines.  Even though boundaries are not
    // drawn, the offsets dictate the lane positions.
    const pathWidth = 40;
    const halfWidth = pathWidth / 2;
    // For vehicle paths we want a single central lane rather than two
    // parallel lanes.  Set laneOffset to 0 so that both would-be
    // lane positions coincide at the centre.  The halfWidth is
    // retained to position hidden boundaries for linking/trimming.
    const laneOffset = 0;
    // Construct path nodes.  We replicate the five‑band node
    // structure used by roads: [left boundary, left lane, centre,
    // right lane, right boundary].  Boundary and centre nodes will be
    // hidden for paths, but keeping them in the structure allows us to
    // leverage the same linking and rendering logic.  Colours are
    // drawn from the global roadNodeColors array so that node
    // highlighting remains consistent with roads.
    const offsets = [halfWidth, laneOffset, 0, -laneOffset, -halfWidth];
    const nodes = [];
    for (let i = 0; i < offsets.length; i++) {
        const off = offsets[i];
        const startX = x1 + nUnitX * off;
        const startY = y1 + nUnitY * off;
        const endX = x2 + nUnitX * off;
        const endY = y2 + nUnitY * off;
        nodes.push({
            start: { x: startX, y: startY },
            end: { x: endX, y: endY },
            color: (Array.isArray(roadNodeColors) && roadNodeColors[i]) ? roadNodeColors[i] : '#ffffff',
            type: i,
            highlightStart: false,
            highlightEnd: false,
            hideStart: false,
            hideEnd: false
        });
    }
    // Hide the boundary (indices 0 and 4) and centre (index 2) nodes
    // since vehicle paths have no walls or dashed line.  Lane nodes
    // (indices 1 and 3) remain visible so that start and end markers
    // appear when drawing and linking paths.
    [0, 2, 4].forEach(idx => {
        nodes[idx].hideStart = true;
        nodes[idx].hideEnd = true;
    });
    // Hide the second lane (node index 3) so that only a single
    // visible lane remains.  Node index 1 will serve as the lone
    // centreline for the vehicle path.
    nodes[3].hideStart = true;
    nodes[3].hideEnd = true;
    // Compose the path object.  Most properties mirror those of a
    // road, allowing vehicles to traverse paths seamlessly using
    // existing update logic.  We set wallIndices to [-1, -1] to
    // indicate that no physical walls were created, and we mark
    // isVehiclePath so the renderer can customise its appearance.  A
    // newly created path does not yet connect to any other path or
    // road (connectedTo and nextRoad remain null).
    const path = {
        start: { x: x1, y: y1 },
        end: { x: x2, y: y2 },
        halfWidth: halfWidth,
        laneOffset: laneOffset,
        wallIndices: [-1, -1],
        length: length,
        nodes: nodes,
        bridgingNodes: null,
        connectedTo: null,
        nextRoad: null,
        skipSpawn: false,
        hideBridgingNodes: false,
        isVehiclePath: true,
        // Single dropoff lane flag for vehicle paths.  When true,
        // vehicles travelling along this path will schedule a single
        // random stop between their current position and the nearest
        // vehicle ahead or the end of the path.  Waiting time is
        // chosen uniformly between 1 and 5 seconds.
        dropoffLanes: [false]
    };

    // ----------------------------------------------------------------------
    // Assign a mapIndex to this vehicle path to anchor it within the
    // minimap region where it was drawn.  Use the current
    // activeMiniMapIndex when available.  If map mode is disabled or
    // the index is undefined, default to 0.  The mapIndex will be
    // updated below if this path connects to an existing path.
    if (typeof window !== 'undefined' && typeof window.activeMiniMapIndex === 'number') {
        path.mapIndex = window.activeMiniMapIndex;
    } else {
        path.mapIndex = 0;
    }
    // Determine if the start of this path is close to the end of a
    // previously drawn path.  Only consider existing roads that
    // represent vehicle paths (roads with isVehiclePath true).  If
    // such a path is found within the connection threshold, link the
    // two so that vehicles can continue from the old path onto the
    // new one.
    let connectedRoad = null;
    let connectedRoadIndex = -1;
    // Attempt to connect this path to a previously drawn vehicle path
    // only when the start lies within the same grid cell as the end
    // of an existing path.  When a gridManager is available, use
    // worldToGrid() to convert both points to grid indices.  If
    // gridManager is not defined, fall back to the Euclidean distance
    // threshold defined by roadConnectionThreshold.  This logic
    // ensures that paths will only chain when the user clicks near
    // the existing end node's grid cell.
    for (let i = 0; i < roads.length; i++) {
        const r = roads[i];
        if (!r || !r.end || !r.isVehiclePath) continue;
        let shouldConnect = false;
        if (typeof gridManager !== 'undefined' && gridManager && typeof gridManager.worldToGrid === 'function') {
            const startCell = gridManager.worldToGrid(x1, y1);
            const endCell = gridManager.worldToGrid(r.end.x, r.end.y);
            if (startCell && endCell && startCell.x === endCell.x && startCell.y === endCell.y) {
                shouldConnect = true;
            }
        } else {
            const dist = Math.hypot(x1 - r.end.x, y1 - r.end.y);
            if (dist <= roadConnectionThreshold) {
                shouldConnect = true;
            }
        }
        if (shouldConnect) {
            connectedRoad = r;
            connectedRoadIndex = i;
            break;
        }
    }

    // If this new vehicle path connects to an existing path (identified
    // above), inherit the mapIndex from the connected path.  This
    // ensures that chains of vehicle paths remain within a single
    // minimap region.  Without this, a connected path could span
    // multiple minimaps, causing rendering inconsistencies when the
    // grid is expanded.  We perform this assignment before any
    // branching logic, as branch detection should not override the
    // region assignment.
    if (connectedRoadIndex >= 0 && roads[connectedRoadIndex] && typeof roads[connectedRoadIndex].mapIndex !== 'undefined') {
        path.mapIndex = roads[connectedRoadIndex].mapIndex;
    }

    // === Branch Detection ===
    // If we did not find a road to connect to (i.e. we are not starting
    // at the end of a previously drawn path), check whether the
    // starting grid cell lies along the interior of an existing lane.
    // When a user clicks on a grid cell through which another path
    // passes, we treat this new path as a branching path.  Vehicles
    // travelling along the original path will have a chance to turn
    // onto this branch.  Branches do not spawn new vehicles.
    let branchRoad = null;
    let branchCell = null;
    if (!connectedRoad) {
        // Determine the grid cell of the starting point if possible
        let startCell = null;
        if (typeof gridManager !== 'undefined' && gridManager && typeof gridManager.worldToGrid === 'function') {
            startCell = gridManager.worldToGrid(x1, y1);
        }
        // Helper to test if a point lies near a line segment.  Returns an
        // object with distance and parametric t or null if the segment
        // is degenerate.
        const pointLineMetrics = (px, py, xA, yA, xB, yB) => {
            const dxSeg = xB - xA;
            const dySeg = yB - yA;
            const segLenSq = dxSeg * dxSeg + dySeg * dySeg;
            if (segLenSq < 1e-8) return null;
            const t = ((px - xA) * dxSeg + (py - yA) * dySeg) / segLenSq;
            // Projection point
            const projX = xA + t * dxSeg;
            const projY = yA + t * dySeg;
            const dist = Math.hypot(px - projX, py - projY);
            return { t, dist };
        };
        // Iterate over all existing roads and paths
        for (let i = 0; i < roads.length && !branchRoad; i++) {
            const r = roads[i];
            if (!r || !r.start || !r.end) continue;
            // Skip this road if the start cell coincides with its start or end
            if (startCell && typeof gridManager !== 'undefined') {
                const startCellR = gridManager.worldToGrid(r.start.x, r.start.y);
                const endCellR = gridManager.worldToGrid(r.end.x, r.end.y);
                if (startCell && ((startCellR && startCell.x === startCellR.x && startCell.y === startCellR.y) ||
                                  (endCellR && startCell.x === endCellR.x && startCell.y === endCellR.y))) {
                    continue;
                }
            }
            // Determine lane indices based on whether this is a vehicle path (single lane)
            const laneIndices = (r.isVehiclePath ? [1] : [1, 3]);
            for (const li of laneIndices) {
                const node = r.nodes && r.nodes[li];
                if (!node || !node.start || !node.end) continue;
                // Compute metrics
                const metrics = pointLineMetrics(x1, y1, node.start.x, node.start.y, node.end.x, node.end.y);
                if (!metrics) continue;
                const tVal = metrics.t;
                const distVal = metrics.dist;
                // Accept only if the projection lies within the segment and away from endpoints
                if (tVal > 0.05 && tVal < 0.95) {
                    // Determine an acceptable distance threshold.  Use half
                    // the road's halfWidth (approx lane half width) plus a
                    // small tolerance to account for clicking near the lane
                    // centre.  If halfWidth is undefined, default to 10.
                    const halfWidthVal = (typeof r.halfWidth === 'number' ? r.halfWidth : 20);
                    const laneTol = halfWidthVal / 2 + 5;
                    if (distVal <= laneTol) {
                        branchRoad = r;
                        // Use grid cell if available; otherwise compute cell from world coordinates
                        if (startCell) {
                            branchCell = { x: startCell.x, y: startCell.y };
                        } else {
                            // Fallback: approximate cell using cell size 40
                            const cellSize = (typeof gridManager !== 'undefined' && gridManager && typeof gridManager.cellSize === 'number') ? gridManager.cellSize : 40;
                            branchCell = { x: Math.floor(x1 / cellSize), y: Math.floor(y1 / cellSize) };
                        }
                        break;
                    }
                }
            }
        }
    }
    // Before linking a new path to an existing path, check whether the
    // start cell constitutes a junction.  A junction occurs when more
    // than one road or path endpoint/branch occupies the same grid cell.
    // In such cases we treat the new path as a branch: vehicles can
    // optionally turn onto it, but it does not link into the chain and
    // does not spawn vehicles.  The junction node remains visible.
    let isJunctionPath = false;
    if (connectedRoad) {
        let startCellForJunction = null;
        if (typeof gridManager !== 'undefined' && gridManager && typeof gridManager.worldToGrid === 'function') {
            startCellForJunction = gridManager.worldToGrid(x1, y1);
        }
        if (!startCellForJunction) {
            const cs = (typeof gridManager !== 'undefined' && gridManager && typeof gridManager.cellSize === 'number') ? gridManager.cellSize : 40;
            startCellForJunction = { x: Math.floor(x1 / cs), y: Math.floor(y1 / cs) };
        }
        if (startCellForJunction) {
            let connectionsAtCell = 0;
            for (const r of roads) {
                if (!r) continue;
                if (r.start && r.end) {
                    let sCell = null;
                    let eCell = null;
                    if (typeof gridManager !== 'undefined' && gridManager && typeof gridManager.worldToGrid === 'function') {
                        sCell = gridManager.worldToGrid(r.start.x, r.start.y);
                        eCell = gridManager.worldToGrid(r.end.x, r.end.y);
                    } else {
                        const cs2 = (typeof gridManager !== 'undefined' && gridManager && typeof gridManager.cellSize === 'number') ? gridManager.cellSize : 40;
                        sCell = { x: Math.floor(r.start.x / cs2), y: Math.floor(r.start.y / cs2) };
                        eCell = { x: Math.floor(r.end.x / cs2), y: Math.floor(r.end.y / cs2) };
                    }
                    if (sCell && sCell.x === startCellForJunction.x && sCell.y === startCellForJunction.y) connectionsAtCell++;
                    if (eCell && eCell.x === startCellForJunction.x && eCell.y === startCellForJunction.y) connectionsAtCell++;
                }
                if (r.branches && Array.isArray(r.branches)) {
                    for (const br of r.branches) {
                        if (!br || !br.cell) continue;
                        if (br.cell.x === startCellForJunction.x && br.cell.y === startCellForJunction.y) connectionsAtCell++;
                    }
                }
            }
            // Also consider merges: if a road has a mergeCell matching the start cell,
            // that indicates another connection at this location.  This helps treat
            // merge points as junctions when drawing subsequent paths.
            if (!isJunctionPath) {
                // Count merge connections for all roads
                for (let ri = 0; ri < roads.length; ri++) {
                    const mr = roads[ri];
                    if (mr && mr.mergeCell && typeof mr.mergeCell.x === 'number' && typeof mr.mergeCell.y === 'number') {
                        if (mr.mergeCell.x === startCellForJunction.x && mr.mergeCell.y === startCellForJunction.y) {
                            connectionsAtCell++;
                        }
                    }
                }
            }
            // More than one connection (end/start, branch or merge) indicates a junction
            if (connectionsAtCell > 1) {
                isJunctionPath = true;
            }
        }
    }

    if (connectedRoad && isJunctionPath) {
        // Treat as a branch from connectedRoad without removing the existing
        // junction node.  We do not link the paths (nextRoad) so the node
        // remains a viable turning point.  Disable spawning on the new
        // branch so vehicles do not originate from this junction.
        path.skipSpawn = true;
        // Determine the junction grid cell.  Prefer gridManager if available.
        const junctionCell = (function () {
            if (typeof gridManager !== 'undefined' && gridManager && typeof gridManager.worldToGrid === 'function') {
                return gridManager.worldToGrid(x1, y1);
            } else {
                const cs3 = (typeof gridManager !== 'undefined' && gridManager && typeof gridManager.cellSize === 'number') ? gridManager.cellSize : 40;
                return { x: Math.floor(x1 / cs3), y: Math.floor(y1 / cs3) };
            }
        })();
        // Determine which road should own this branch.  If the connected road
        // merges into another road (mergeCell/nextRoad), we want vehicles
        // travelling on that base road to see this branch when they arrive
        // at the junction.  Otherwise, attach to the connected road.
        let baseRoad = null;
        if (connectedRoad && (connectedRoad.nextRoad || connectedRoad.mergeRoad)) {
            baseRoad = connectedRoad.nextRoad || connectedRoad.mergeRoad;
        }
        const branchRoadObj = baseRoad || connectedRoad;
        const branchRoadIndex = roads.indexOf(branchRoadObj);
        // Record branch origin on new path
        path.branchFrom = { road: branchRoadIndex, cell: junctionCell };
        // Attach branch to the base road
        if (!branchRoadObj.branches) branchRoadObj.branches = [];
        branchRoadObj.branches.push({ path: path, cell: junctionCell });
        // Unhide the junction nodes on any roads that terminate or start at this cell.
        // When linking roads, start/end markers are hidden to create a continuous
        // appearance.  At a junction we restore these markers so that the
        // intersection remains visible and vehicles can turn here.  Also
        // clear highlight flags so that restored markers render in their
        // normal (small) size rather than highlighted size.
        for (const r of roads) {
            if (!r || !r.nodes || !Array.isArray(r.nodes)) continue;
            // Determine grid cells for this road's start and end
            let sCell = null;
            let eCell = null;
            if (typeof gridManager !== 'undefined' && gridManager && typeof gridManager.worldToGrid === 'function') {
                if (r.start) sCell = gridManager.worldToGrid(r.start.x, r.start.y);
                if (r.end) eCell = gridManager.worldToGrid(r.end.x, r.end.y);
            } else {
                const cs = (typeof gridManager !== 'undefined' && gridManager && typeof gridManager.cellSize === 'number') ? gridManager.cellSize : 40;
                if (r.start) sCell = { x: Math.floor(r.start.x / cs), y: Math.floor(r.start.y / cs) };
                if (r.end) eCell = { x: Math.floor(r.end.x / cs), y: Math.floor(r.end.y / cs) };
            }
            // If the start cell matches the junction cell, unhide start markers
            if (sCell && sCell.x === junctionCell.x && sCell.y === junctionCell.y) {
                for (let i = 0; i < r.nodes.length; i++) {
                    r.nodes[i].hideStart = false;
                    r.nodes[i].highlightStart = false;
                }
            }
            // If the end cell matches the junction cell, unhide end markers
            if (eCell && eCell.x === junctionCell.x && eCell.y === junctionCell.y) {
                for (let i = 0; i < r.nodes.length; i++) {
                    r.nodes[i].hideEnd = false;
                    r.nodes[i].highlightEnd = false;
                }
            }
        }
        // Remove any spawn schedule for this path if it exists
        if (typeof vehicleSpawnSchedules !== 'undefined' && Array.isArray(vehicleSpawnSchedules)) {
            vehicleSpawnSchedules = vehicleSpawnSchedules.filter((sched) => sched.road !== path);
            if (typeof window !== 'undefined') {
                window.vehicleSpawnSchedules = vehicleSpawnSchedules;
            }
        }
        // Add the path to global roads array and return early
        roads.push(path);
        if (typeof window !== 'undefined') {
            window.createVehiclePath = createVehiclePath;
        }
        return path;
    }

    if (connectedRoad) {
        // Ensure both the old and new paths share the five‑band node
        // structure before linking.  This protects against mixing
        // incompatible formats.
        if (Array.isArray(connectedRoad.nodes) && connectedRoad.nodes.length === nodes.length) {
            // Link the paths so that vehicles proceed seamlessly.  The
            // existing path becomes the predecessor of the new one.
            connectedRoad.nextRoad = path;
            // Disable spawning on the new path so that only the first
            // path in a chain spawns vehicles.
            path.skipSpawn = true;
            // Hide the visual end markers of the connected path and the
            // start markers of the new path.  The nodes still exist
            // for vehicle scheduling but will not be drawn.
            for (let hi = 0; hi < nodes.length; hi++) {
                connectedRoad.nodes[hi].hideEnd = true;
                nodes[hi].hideStart = true;
            }
            path.connectedTo = connectedRoadIndex;
            // Compute the angle between the new path and the reverse of the
            // existing path.  If the angle is acute (< 180 degrees),
            // trimming is required to avoid overlapping lane lines.  We
            // use the same logic as in createRoad() to trim the
            // extruding parts by computing the intersection of
            // corresponding cross‑sectional lines.
            const odx = connectedRoad.end.x - connectedRoad.start.x;
            const ody = connectedRoad.end.y - connectedRoad.start.y;
            const rdx = x2 - x1;
            const rdy = y2 - y1;
            // Reverse the old path direction
            const rOldX = -odx;
            const rOldY = -ody;
            const normOld = Math.hypot(rOldX, rOldY);
            const normNew = Math.hypot(rdx, rdy);
            let acute = false;
            if (normOld > 1e-6 && normNew > 1e-6) {
                const dot = (rOldX * rdx + rOldY * rdy) / (normOld * normNew);
                const clamped = Math.min(1, Math.max(-1, dot));
                const angle = Math.acos(clamped);
                acute = angle < Math.PI - 1e-6;
            }
            const bridging = [];
            // Helper to compute intersection of two lines extended
            // infinitely.  Returns null if lines are parallel.
            const lineIntersection = (ax, ay, bx, by, cx, cy, dx2, dy2) => {
                const denom = (ax - bx) * (cy - dy2) - (ay - by) * (cx - dx2);
                if (Math.abs(denom) < 1e-12) return null;
                const numX = (ax * by - ay * bx) * (cx - dx2) - (ax - bx) * (cx * dy2 - cy * dx2);
                const numY = (ax * by - ay * bx) * (cy - dy2) - (ay - by) * (cx * dy2 - cy * dx2);
                return { x: numX / denom, y: numY / denom };
            };
            for (let i = 0; i < nodes.length; i++) {
                // Always set highlight flags regardless of trimming
                connectedRoad.nodes[i].highlightEnd = true;
                nodes[i].highlightStart = true;
                let ox = connectedRoad.nodes[i].end.x;
                let oy = connectedRoad.nodes[i].end.y;
                let nx = nodes[i].start.x;
                let ny = nodes[i].start.y;
                let intersection = null;
                if (acute) {
                    const oStart = connectedRoad.nodes[i].start;
                    const oEnd = connectedRoad.nodes[i].end;
                    const nStart = nodes[i].start;
                    const nEnd = nodes[i].end;
                    intersection = lineIntersection(oStart.x, oStart.y, oEnd.x, oEnd.y,
                                                   nStart.x, nStart.y, nEnd.x, nEnd.y);
                    if (intersection) {
                        ox = intersection.x;
                        oy = intersection.y;
                        nx = intersection.x;
                        ny = intersection.y;
                        // Update old path node end and new path node start
                        connectedRoad.nodes[i].end = { x: ox, y: oy };
                        nodes[i].start = { x: nx, y: ny };
                        // If this is a lane (indices 1 or 3), update spawn schedule
                        if (i === 1 || i === 3) {
                            if (typeof vehicleSpawnSchedules !== 'undefined' && Array.isArray(vehicleSpawnSchedules)) {
                                for (const sched of vehicleSpawnSchedules) {
                                    if (sched.road === connectedRoad && Array.isArray(sched.lanes)) {
                                        const laneIdx = (sched.lanes.length === 1) ? 0 : ((i === 1) ? 0 : 1);
                                        if (sched.lanes[laneIdx]) {
                                            sched.lanes[laneIdx].start = connectedRoad.nodes[i].start;
                                            sched.lanes[laneIdx].end = connectedRoad.nodes[i].end;
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
                // Compute bridging node location.  When an acute angle is
                // present and we have an intersection, use that point;
                // otherwise use the midpoint between the connected
                // segments.  These bridging nodes are drawn to show
                // continuity between paths.  Colours follow node colour.
                let bx, by;
                if (intersection) {
                    bx = intersection.x;
                    by = intersection.y;
                } else {
                    bx = (connectedRoad.nodes[i].end.x + nodes[i].start.x) / 2;
                    by = (connectedRoad.nodes[i].end.y + nodes[i].start.y) / 2;
                }
                bridging.push({ x: bx, y: by, color: nodes[i].color });
            }
            path.bridgingNodes = bridging;
            // Hide bridging nodes by default for vehicle paths to reduce
            // visual clutter.  Users may toggle this property later if
            // desired.
            path.hideBridgingNodes = true;
            // Ensure that no vehicle spawn schedule exists for this new
            // path.  If a schedule was created before skipSpawn was set,
            // remove it from the schedule list to avoid spawning on
            // connected paths.
            if (typeof vehicleSpawnSchedules !== 'undefined' && Array.isArray(vehicleSpawnSchedules)) {
                vehicleSpawnSchedules = vehicleSpawnSchedules.filter((sched) => sched.road !== path);
                if (typeof window !== 'undefined') {
                    window.vehicleSpawnSchedules = vehicleSpawnSchedules;
                }
            }
            // Propagate spawn disabling to the connected path if it is
            // itself connected to a previous path (forming a chain).  In
            // a chain of paths, only the first path should spawn
            // vehicles; all subsequent paths must not spawn.  Remove
            // schedules for the connected path if necessary.
            if (connectedRoad.connectedTo !== null) {
                connectedRoad.skipSpawn = true;
                if (typeof vehicleSpawnSchedules !== 'undefined' && Array.isArray(vehicleSpawnSchedules)) {
                    vehicleSpawnSchedules = vehicleSpawnSchedules.filter((sched) => sched.road !== connectedRoad);
                    if (typeof window !== 'undefined') {
                        window.vehicleSpawnSchedules = vehicleSpawnSchedules;
                    }
                }
            }
        }
    }
    // If this path originates from the interior of an existing road,
    // treat it as a branch.  Branching paths do not spawn vehicles and
    // are attached to the parent road's branches array.  The
    // branchFrom property records the road index and grid cell for
    // reference.  We mark skipSpawn early so that the spawn scheduler
    // does not create an entry for this path.
    if (branchRoad) {
        // Disable spawning on the new path
        path.skipSpawn = true;
        // Record the road index and grid cell for this branch
        const brIndex = roads.indexOf(branchRoad);
        path.branchFrom = {
            road: brIndex,
            cell: branchCell
        };
        // Initialise branches array on the parent road if needed
        if (!branchRoad.branches) {
            branchRoad.branches = [];
        }
        branchRoad.branches.push({
            path: path,
            cell: branchCell
        });
        // Ensure that no vehicle spawn schedule exists for this path
        if (typeof vehicleSpawnSchedules !== 'undefined' && Array.isArray(vehicleSpawnSchedules)) {
            vehicleSpawnSchedules = vehicleSpawnSchedules.filter((sched) => sched.road !== path);
            if (typeof window !== 'undefined') {
                window.vehicleSpawnSchedules = vehicleSpawnSchedules;
            }
        }
    }
    // === Merge Detection ===
    // If this path is neither chained to a previous path (connectedRoad)
    // nor created as a branch from an existing path (branchRoad),
    // check whether the end point of the new path lies on or very
    // near the interior of an existing road's lane.  When the
    // endpoint falls within the same grid cell as another lane or
    // projects onto a lane segment within a reasonable distance,
    // vehicles travelling on this new path should merge onto that
    // road rather than disappear.  The mergeLaneIndex property
    // records which lane of the next road to join.  The mergeCell
    // property stores the grid cell where merging occurs for
    // reference.
    let mergeRoad = null;
    let mergeLaneIndex = null;
    let mergeCell = null;
    // Even if this path originates from the interior of another road (branchRoad is set),
    // or is chained from the end of a road (connectedRoad is set), it may still
    // terminate on the interior of a different road.  In that case, vehicles
    // travelling along this new path should merge onto the next road rather than
    // disappear.  Perform merge detection unconditionally and exclude the
    // connected road itself when searching for a merge destination.  This allows
    // paths that start from an end node and end on another path to link to the
    // subsequent road, maintaining continuity.
    {
        // Determine the grid cell of the end point if possible
        let endCell = null;
        if (typeof gridManager !== 'undefined' && gridManager && typeof gridManager.worldToGrid === 'function') {
            endCell = gridManager.worldToGrid(x2, y2);
        }
        // Helper to compute distance from a point to a line segment.  We
        // reuse pointLineMetrics from branch detection above.  If
        // unavailable in this scope, re‑declare here.
        const pointLineMetricsEnd = (px, py, xA, yA, xB, yB) => {
            const dxSeg = xB - xA;
            const dySeg = yB - yA;
            const segLenSq = dxSeg * dxSeg + dySeg * dySeg;
            if (segLenSq < 1e-8) return null;
            const t = ((px - xA) * dxSeg + (py - yA) * dySeg) / segLenSq;
            const projX = xA + t * dxSeg;
            const projY = yA + t * dySeg;
            const dist = Math.hypot(px - projX, py - projY);
            return { t, dist };
        };
        let bestDist = Infinity;
        let bestRoad = null;
        let bestLaneIndex = null;
        // Iterate over all roads and paths to find the closest lane to
        // the end point.  We consider both vehicle paths and physical
        // roads.  Skip the case where the end point coincides with
        // another path's start cell; such connections are handled by
        // chaining above.
        for (let i = 0; i < roads.length; i++) {
            const r = roads[i];
            if (!r || !r.start || !r.end) continue;
            // Do not consider the road that this path started from when merging.  If
            // the start of this path was chained to the end of an existing road,
            // connectedRoad references that road.  We avoid merging back to the
            // same road to prevent immediate cycles and unintended disappearance.
            if (connectedRoad && r === connectedRoad) {
                continue;
            }
            // Determine lane indices.  Roads use indices 1 and 3, paths use 1.
            const laneIndices = (r.isVehiclePath ? [1] : [1, 3]);
            for (const li of laneIndices) {
                const node = r.nodes && r.nodes[li];
                if (!node || !node.start || !node.end) continue;
                // If we have grid information, require that the end cell
                // matches the cell of some point along the lane segment.
                let cellMatches = false;
                if (endCell && typeof gridManager !== 'undefined' && gridManager) {
                    // Project the end point onto the lane segment and clamp t
                    const metrics = pointLineMetricsEnd(x2, y2, node.start.x, node.start.y, node.end.x, node.end.y);
                    if (!metrics) continue;
                    const tVal = metrics.t;
                    // Compute the world coordinate of the projection and convert to cell
                    const projT = Math.min(1, Math.max(0, tVal));
                    const projX = node.start.x + (node.end.x - node.start.x) * projT;
                    const projY = node.start.y + (node.end.y - node.start.y) * projT;
                    const cell = gridManager.worldToGrid(projX, projY);
                    if (cell && endCell.x === cell.x && endCell.y === cell.y) {
                        cellMatches = true;
                    }
                } else {
                    // When gridManager is unavailable, fall back to distance
                    cellMatches = true;
                }
                if (!cellMatches) continue;
                // Compute distance from end point to lane segment
                const metrics = pointLineMetricsEnd(x2, y2, node.start.x, node.start.y, node.end.x, node.end.y);
                if (!metrics) continue;
                const distVal = metrics.dist;
                // Determine acceptable tolerance: half of the road's halfWidth plus
                // a margin so that ending near the lane centre counts as merge.
                const halfW = (typeof r.halfWidth === 'number' ? r.halfWidth : 20);
                const tol = halfW / 2 + 5;
                if (distVal <= tol && distVal < bestDist) {
                    bestDist = distVal;
                    bestRoad = r;
                    // Lane index 0 corresponds to node 1, lane index 1 to node 3
                    bestLaneIndex = (li === 1 ? 0 : 1);
                }
            }
        }
        if (bestRoad) {
            mergeRoad = bestRoad;
            mergeLaneIndex = bestLaneIndex;
            // Use the end cell as merge cell if available; otherwise approximate
            if (endCell) {
                mergeCell = { x: endCell.x, y: endCell.y };
            } else {
                const cs = (typeof gridManager !== 'undefined' && gridManager && typeof gridManager.cellSize === 'number') ? gridManager.cellSize : 40;
                mergeCell = { x: Math.floor(x2 / cs), y: Math.floor(y2 / cs) };
            }
        }
    }
    // If merging, set nextRoad and store lane index and cell.  Do not
    // disable spawning; vehicles will spawn on this path and later
    // merge into the existing road.  We also avoid hiding node
    // markers for merges so users can see the connection.
    if (mergeRoad) {
        path.nextRoad = mergeRoad;
        path.mergeLaneIndex = mergeLaneIndex;
        path.mergeCell = mergeCell;
        // If the end of this path coincides with the start of the merge road,
        // treat this as an effective continuation of traffic into the merge road.
        // In such a case, we should not spawn vehicles on the merge road at its
        // beginning since vehicles will arrive from this path instead.  We
        // compare the merge cell (grid) or Euclidean distance to detect this.
        let mergeStartMatches = false;
        if (mergeRoad.start) {
            // Prefer grid comparison when gridManager is available
            if (mergeCell && typeof gridManager !== 'undefined' && gridManager) {
                let startCell = null;
                if (typeof gridManager.worldToGrid === 'function') {
                    startCell = gridManager.worldToGrid(mergeRoad.start.x, mergeRoad.start.y);
                }
                if (!startCell && typeof gridManager.cellSize === 'number') {
                    const cs4 = gridManager.cellSize;
                    startCell = { x: Math.floor(mergeRoad.start.x / cs4), y: Math.floor(mergeRoad.start.y / cs4) };
                }
                if (startCell && mergeCell.x === startCell.x && mergeCell.y === startCell.y) {
                    mergeStartMatches = true;
                }
            }
            // Fallback to distance threshold when gridManager is unavailable or cells differ
            if (!mergeStartMatches) {
                const distToStart = Math.hypot(x2 - mergeRoad.start.x, y2 - mergeRoad.start.y);
                // Use the same threshold as roadConnectionThreshold (defined earlier) when available,
                // otherwise a small tolerance of 5 units
                const tol = (typeof roadConnectionThreshold !== 'undefined' ? roadConnectionThreshold : 5);
                if (distToStart <= tol) {
                    mergeStartMatches = true;
                }
            }
        }
        if (mergeStartMatches) {
            // Disable spawning on the merge road
            mergeRoad.skipSpawn = true;
            // Remove any existing spawn schedules for the merge road
            if (typeof vehicleSpawnSchedules !== 'undefined' && Array.isArray(vehicleSpawnSchedules)) {
                vehicleSpawnSchedules = vehicleSpawnSchedules.filter((sched) => sched.road !== mergeRoad);
                if (typeof window !== 'undefined') {
                    window.vehicleSpawnSchedules = vehicleSpawnSchedules;
                }
            }
        }
    }

    // Add the constructed path to the global roads array.  We reuse
    // the roads array for both physical roads and vehicle paths so
    // vehicles can traverse them seamlessly.  Path objects are
    // differentiated by the isVehiclePath flag.  Paths do not add
    // walls, so we skip calling updatePathfinding() here.
    roads.push(path);
    // Initialise vehicle spawn schedule for this path.  Each path
    // provides a single lane corresponding to node index 1.  Spawn
    // vehicles only if the path is not connected to a previous path
    // (skipSpawn is false).  We schedule random intervals between
    // 1–3 seconds for the lane.  The laneHalfWidth property is used
    // by Vehicle constructors for sizing.  For stand‑alone vehicle
    // paths, the lane offset is zero (central lane), so laneHalfWidth
    // must be set explicitly to a reasonable value.  Use half of the
    // path halfWidth (i.e. quarter of the overall path width) so
    // vehicles on stand‑alone paths have the same dimensions as
    // vehicles on roads.
    if (typeof vehicleSpawnSchedules !== 'undefined') {
        const currentTime = (typeof window !== 'undefined' && typeof window.simulationTime === 'number') ? window.simulationTime : 0;
        // Only one lane is used for vehicle paths
        const laneStartEnd = [
            { start: path.nodes[1].start, end: path.nodes[1].end }
        ];
        if (!path.skipSpawn) {
            const scheduleEntry = {
                road: path,
                lanes: laneStartEnd.map((le, idx) => ({
                    nextSpawn: currentTime + (1 + Math.random() * 2),
                    start: le.start,
                    end: le.end,
                    laneIndex: idx
                }))
            };
            // Determine an appropriate lane half width for stand‑alone
            // paths.  The halfWidth property represents half the
            // physical path width (20 units for a 40-unit path).  A
            // lane width equivalent to that of a single road lane is
            // half of halfWidth (i.e. 10 units).  Multiply this by
            // 0.5 to derive laneHalfWidth for sizing vehicles.  This
            // ensures vehicles drawn on vehicle paths have sensible
            // width and length even though laneOffset is zero.
            scheduleEntry.laneHalfWidth = path.halfWidth / 2;
            vehicleSpawnSchedules.push(scheduleEntry);
        }
    }
    // Update blocked cells for vehicle paths so agents cannot cross
    if (typeof updateVehiclePathBlockedCells === 'function') {
        updateVehiclePathBlockedCells();
    }
    // Expose the path creation function on the global object so that
    // UI code can call it directly.
    if (typeof window !== 'undefined') {
        window.createVehiclePath = createVehiclePath;
    }
}

// =============================================================================
// VEHICLE PATH CROSSWALK SYSTEM
// =============================================================================

/**
 * Update the set of blocked cells for vehicle paths. Call this after
 * creating/modifying vehicle paths or adding crosswalks to recalculate
 * which cells are blocked.
 */
function updateVehiclePathBlockedCells() {
    if (!vehiclePathBlockedCells) vehiclePathBlockedCells = new Set();
    vehiclePathBlockedCells.clear();
    
    if (!roads || !gridManager) return;
    
    const cellSize = gridManager.cellSize;
    
    // Iterate through all vehicle paths and mark their cells as blocked
    for (const road of roads) {
        if (!road || !road.isVehiclePath) continue;
        
        const sx = road.start.x;
        const sy = road.start.y;
        const ex = road.end.x;
        const ey = road.end.y;
        const dx = ex - sx;
        const dy = ey - sy;
        const length = Math.hypot(dx, dy);
        if (length < 1e-6) continue;
        
        // Unit vectors
        const ux = dx / length;
        const uy = dy / length;
        const nx = -uy;  // normal
        const ny = ux;
        
        // Sample along the path and mark cells as blocked
        // Use half-width plus a small buffer
        const halfWidth = road.halfWidth || 20;
        const sampleStep = cellSize / 2;
        
        for (let t = 0; t <= length; t += sampleStep) {
            const cx = sx + ux * t;
            const cy = sy + uy * t;
            
            // Check cells across the width of the path
            for (let w = -halfWidth; w <= halfWidth; w += cellSize / 2) {
                const px = cx + nx * w;
                const py = cy + ny * w;
                const gridPos = gridManager.worldToGrid(px, py);
                const key = `${gridPos.x},${gridPos.y}`;
                vehiclePathBlockedCells.add(key);
            }
        }
    }
    
    // Now remove blocked status for cells that are covered by crosswalks
    if (vehiclePathCrosswalks) {
        for (const cw of vehiclePathCrosswalks) {
            const cells = getVPCrosswalkCells(cw.x, cw.y, cw.rotation, cw.cellsLong, cw.cellsWide);
            for (const cell of cells) {
                const key = `${cell.x},${cell.y}`;
                vehiclePathBlockedCells.delete(key);
            }
        }
    }
    
    // Mark pathfinding as needing update to reflect blocked cells
    if (typeof markPathfindingDirty === 'function') {
        markPathfindingDirty();
    }
}

/**
 * Get the grid cells covered by a vehicle path crosswalk.
 * @param {number} cx - World X coordinate of crosswalk center
 * @param {number} cy - World Y coordinate of crosswalk center
 * @param {number} rotation - Rotation in radians
 * @param {number} cellsLong - Length in cells (default 5)
 * @param {number} cellsWide - Width in cells (default 4)
 * @returns {Array} Array of {x, y} grid cell coordinates
 */
function getVPCrosswalkCells(cx, cy, rotation, cellsLong = 5, cellsWide = 4) {
    if (!gridManager) return [];
    
    const cellSize = gridManager.cellSize;
    const cells = [];
    
    // Calculate half-dimensions in world units
    const halfLength = (cellsLong * cellSize) / 2;
    const halfWidth = (cellsWide * cellSize) / 2;
    
    // Unit vectors based on rotation
    const cosR = Math.cos(rotation);
    const sinR = Math.sin(rotation);
    
    // Sample grid cells within the rotated rectangle
    // Use a bounding box approach and check each cell
    const maxDim = Math.max(halfLength, halfWidth) + cellSize;
    const centerGrid = gridManager.worldToGrid(cx, cy);
    const radiusCells = Math.ceil(maxDim / cellSize) + 1;
    
    for (let gx = centerGrid.x - radiusCells; gx <= centerGrid.x + radiusCells; gx++) {
        for (let gy = centerGrid.y - radiusCells; gy <= centerGrid.y + radiusCells; gy++) {
            // Get world center of this cell
            const worldPos = gridManager.gridToWorld(gx, gy);
            
            // Transform to local crosswalk coordinates
            const localX = (worldPos.x - cx) * cosR + (worldPos.y - cy) * sinR;
            const localY = -(worldPos.x - cx) * sinR + (worldPos.y - cy) * cosR;
            
            // Check if within crosswalk bounds
            if (Math.abs(localX) <= halfLength && Math.abs(localY) <= halfWidth) {
                cells.push({ x: gx, y: gy });
            }
        }
    }
    
    return cells;
}

/**
 * Add a vehicle path crosswalk at the specified location.
 * @param {number} worldX - World X coordinate
 * @param {number} worldY - World Y coordinate
 * @param {number} rotation - Rotation in radians
 */
function addVehiclePathCrosswalk(worldX, worldY, rotation) {
    if (!vehiclePathCrosswalks) vehiclePathCrosswalks = [];
    
    // Find ALL vehicle paths that intersect this crosswalk
    const intersectingPaths = findAllVehiclePathsInCrosswalk(
        worldX, worldY, rotation, 
        vpCrosswalkPreview.cellsLong, 
        vpCrosswalkPreview.cellsWide
    );
    
    const cw = {
        id: nextVPCrosswalkId++,
        x: worldX,
        y: worldY,
        rotation: rotation,
        cellsLong: vpCrosswalkPreview.cellsLong,
        cellsWide: vpCrosswalkPreview.cellsWide,
        state: 2,  // Default to pedestrian mode - will be controlled by traffic light if one is nearby
        controllingTrafficLightId: null,  // Set when a traffic light binds to this crosswalk
        // Array of ALL vehicle paths that pass through this crosswalk
        linkedVehiclePathIndices: intersectingPaths,
        // Keep single index for backward compatibility (use first one or -1)
        linkedVehiclePathIndex: intersectingPaths.length > 0 ? intersectingPaths[0] : -1,
        mapIndex: (typeof window !== 'undefined' && typeof window.activeMiniMapIndex === 'number') 
            ? window.activeMiniMapIndex : 0
    };
    
    vehiclePathCrosswalks.push(cw);
    
    // Log for debugging
    if (intersectingPaths.length > 1) {
        console.log(`[Crosswalk] Created crosswalk affecting ${intersectingPaths.length} vehicle paths: ${intersectingPaths.join(', ')}`);
    }
    
    // Update blocked cells to create the passable gap
    updateVehiclePathBlockedCells();
    
    // Trigger a render
    if (typeof render === 'function') {
        render();
    }
}

/**
 * Check if a grid cell is blocked by a vehicle path.
 * @param {number} gridX - Grid X coordinate
 * @param {number} gridY - Grid Y coordinate
 * @returns {boolean} True if cell is blocked by vehicle path
 */
function isVehiclePathBlocked(gridX, gridY) {
    if (!vehiclePathBlockedCells) return false;
    return vehiclePathBlockedCells.has(`${gridX},${gridY}`);
}

/**
 * Find the nearest crosswalk (VP or regular road crosswalk) to a given position.
 * @param {number} worldX - World X coordinate
 * @param {number} worldY - World Y coordinate
 * @returns {object|null} Object with {type, index, distance, crosswalk, worldX, worldY} or null if none found
 */
function findNearestCrosswalk(worldX, worldY) {
    let nearest = null;
    let minDist = Infinity;
    
    // Check VP crosswalks
    if (vehiclePathCrosswalks && vehiclePathCrosswalks.length > 0) {
        for (let i = 0; i < vehiclePathCrosswalks.length; i++) {
            const cw = vehiclePathCrosswalks[i];
            const dist = Math.hypot(worldX - cw.x, worldY - cw.y);
            if (dist < minDist) {
                minDist = dist;
                nearest = { type: 'vp', index: i, distance: dist, crosswalk: cw, worldX: cw.x, worldY: cw.y };
            }
        }
    }
    
    // Check regular road crosswalks
    if (crosswalks && crosswalks.length > 0 && roads) {
        for (let i = 0; i < crosswalks.length; i++) {
            const cw = crosswalks[i];
            const road = roads[cw.roadIndex];
            if (!road) continue;
            // Calculate crosswalk world position
            const sx = road.start.x;
            const sy = road.start.y;
            const ex = road.end.x;
            const ey = road.end.y;
            const cx = sx + (ex - sx) * cw.t;
            const cy = sy + (ey - sy) * cw.t;
            const dist = Math.hypot(worldX - cx, worldY - cy);
            if (dist < minDist) {
                minDist = dist;
                nearest = { type: 'road', index: i, distance: dist, crosswalk: cw, worldX: cx, worldY: cy };
            }
        }
    }
    
    return nearest;
}

/**
 * Find the nearest vehicle path to a given position.
 * @param {number} worldX - World X coordinate
 * @param {number} worldY - World Y coordinate
 * @returns {object|null} Object with {index, distance, road, projX, projY} or null if none found
 */
function findNearestVehiclePath(worldX, worldY) {
    if (!roads || roads.length === 0) return null;
    
    let nearest = null;
    let minDist = Infinity;
    
    for (let i = 0; i < roads.length; i++) {
        const road = roads[i];
        if (!road || !road.isVehiclePath) continue;
        
        const sx = road.start.x;
        const sy = road.start.y;
        const ex = road.end.x;
        const ey = road.end.y;
        const dx = ex - sx;
        const dy = ey - sy;
        const lenSq = dx * dx + dy * dy;
        
        if (lenSq > 0) {
            const t = Math.max(0, Math.min(1, ((worldX - sx) * dx + (worldY - sy) * dy) / lenSq));
            const projX = sx + dx * t;
            const projY = sy + dy * t;
            const dist = Math.hypot(worldX - projX, worldY - projY);
            
            if (dist < minDist) {
                minDist = dist;
                nearest = { index: i, distance: dist, road: road, projX: projX, projY: projY, t: t };
            }
        }
    }
    
    return nearest;
}

/**
 * Find ALL vehicle paths that intersect with a crosswalk's rectangular area.
 * @param {number} cx - Crosswalk center X
 * @param {number} cy - Crosswalk center Y
 * @param {number} rotation - Crosswalk rotation in radians
 * @param {number} cellsLong - Length in cells
 * @param {number} cellsWide - Width in cells
 * @returns {number[]} Array of road indices that intersect the crosswalk
 */
function findAllVehiclePathsInCrosswalk(cx, cy, rotation, cellsLong, cellsWide) {
    if (!roads || roads.length === 0) return [];
    
    const cellSize = (typeof gridManager !== 'undefined' && gridManager && gridManager.cellSize) 
        ? gridManager.cellSize : 40;
    const halfLength = (cellsLong * cellSize) / 2;
    const halfWidth = (cellsWide * cellSize) / 2;
    
    // Get the 4 corners of the crosswalk rectangle in world coordinates
    const cos = Math.cos(rotation);
    const sin = Math.sin(rotation);
    const corners = [
        { x: cx + (-halfLength) * cos - (-halfWidth) * sin, y: cy + (-halfLength) * sin + (-halfWidth) * cos },
        { x: cx + (halfLength) * cos - (-halfWidth) * sin, y: cy + (halfLength) * sin + (-halfWidth) * cos },
        { x: cx + (halfLength) * cos - (halfWidth) * sin, y: cy + (halfLength) * sin + (halfWidth) * cos },
        { x: cx + (-halfLength) * cos - (halfWidth) * sin, y: cy + (-halfLength) * sin + (halfWidth) * cos }
    ];
    
    const intersectingPaths = [];
    
    for (let i = 0; i < roads.length; i++) {
        const road = roads[i];
        if (!road || !road.isVehiclePath) continue;
        
        const sx = road.start.x;
        const sy = road.start.y;
        const ex = road.end.x;
        const ey = road.end.y;
        
        // Check if the line segment intersects the rotated rectangle
        // We'll use a combination of checks:
        // 1. Check if either endpoint is inside the rectangle
        // 2. Check if the line intersects any of the 4 edges
        
        // Transform points to crosswalk local coordinates (unrotated)
        function toLocal(px, py) {
            const dx = px - cx;
            const dy = py - cy;
            return {
                x: dx * cos + dy * sin,
                y: -dx * sin + dy * cos
            };
        }
        
        const startLocal = toLocal(sx, sy);
        const endLocal = toLocal(ex, ey);
        
        // Check if point is inside the unrotated rectangle
        function pointInRect(lx, ly) {
            return lx >= -halfLength && lx <= halfLength && ly >= -halfWidth && ly <= halfWidth;
        }
        
        // Check if either endpoint is inside
        if (pointInRect(startLocal.x, startLocal.y) || pointInRect(endLocal.x, endLocal.y)) {
            intersectingPaths.push(i);
            continue;
        }
        
        // Check line-rectangle intersection using line clipping (Cohen-Sutherland style)
        // If the line crosses through the rectangle, we should detect it
        function lineIntersectsRect(x1, y1, x2, y2) {
            // Check intersection with each edge of the rectangle
            const edges = [
                { x1: -halfLength, y1: -halfWidth, x2: halfLength, y2: -halfWidth }, // top
                { x1: halfLength, y1: -halfWidth, x2: halfLength, y2: halfWidth },   // right
                { x1: halfLength, y1: halfWidth, x2: -halfLength, y2: halfWidth },   // bottom
                { x1: -halfLength, y1: halfWidth, x2: -halfLength, y2: -halfWidth }  // left
            ];
            
            for (const edge of edges) {
                if (lineSegmentsIntersect(x1, y1, x2, y2, edge.x1, edge.y1, edge.x2, edge.y2)) {
                    return true;
                }
            }
            return false;
        }
        
        // Line segment intersection test
        function lineSegmentsIntersect(x1, y1, x2, y2, x3, y3, x4, y4) {
            const denom = (y4 - y3) * (x2 - x1) - (x4 - x3) * (y2 - y1);
            if (Math.abs(denom) < 0.0001) return false; // parallel
            
            const ua = ((x4 - x3) * (y1 - y3) - (y4 - y3) * (x1 - x3)) / denom;
            const ub = ((x2 - x1) * (y1 - y3) - (y2 - y1) * (x1 - x3)) / denom;
            
            return ua >= 0 && ua <= 1 && ub >= 0 && ub <= 1;
        }
        
        if (lineIntersectsRect(startLocal.x, startLocal.y, endLocal.x, endLocal.y)) {
            intersectingPaths.push(i);
        }
    }
    
    return intersectingPaths;
}

/**
 * Get highlight info for traffic light preview (nearest crosswalk and vehicle path).
 * @param {number} worldX - World X coordinate
 * @param {number} worldY - World Y coordinate
 * @returns {object} Object with nearestCrosswalk and nearestVehiclePath info
 */
function getTrafficLightHighlightInfo(worldX, worldY) {
    return {
        nearestCrosswalk: findNearestCrosswalk(worldX, worldY),
        nearestVehiclePath: findNearestVehiclePath(worldX, worldY)
    };
}

/**
 * Add a traffic light at the specified world coordinates.
 * Traffic lights control crossings - they bind to ALL crosswalks within 20 cells.
 * Crosswalks themselves don't have states - the traffic light is the authority.
 * States: 0=cars go, 1=slowdown, 2=pedestrians go, 3=halt
 * @param {number} worldX - World X coordinate
 * @param {number} worldY - World Y coordinate
 * @returns {boolean} True if traffic light was placed successfully
 */
function addTrafficLight(worldX, worldY) {
    if (!vpTrafficLights) vpTrafficLights = [];
    
    // Get cell size for radius calculation (20 cells)
    const cellSize = (typeof gridManager !== 'undefined' && gridManager && gridManager.cellSize) 
        ? gridManager.cellSize : 40;
    const bindRadius = 20 * cellSize; // 20 cells in world units
    
    // Find ALL crosswalks within 20 cells
    const linkedCrosswalks = [];
    
    // Check VP crosswalks
    if (vehiclePathCrosswalks && vehiclePathCrosswalks.length > 0) {
        for (let i = 0; i < vehiclePathCrosswalks.length; i++) {
            const cw = vehiclePathCrosswalks[i];
            if (!cw) continue;
            const dist = Math.hypot(worldX - cw.x, worldY - cw.y);
            if (dist <= bindRadius) {
                linkedCrosswalks.push({ type: 'vp', index: i, distance: dist });
            }
        }
    }
    
    // Check regular road crosswalks
    if (crosswalks && crosswalks.length > 0 && roads) {
        for (let i = 0; i < crosswalks.length; i++) {
            const cw = crosswalks[i];
            if (!cw) continue;
            const road = roads[cw.roadIndex];
            if (!road) continue;
            // Calculate crosswalk world position
            const sx = road.start.x;
            const sy = road.start.y;
            const ex = road.end.x;
            const ey = road.end.y;
            const cx = sx + (ex - sx) * cw.t;
            const cy = sy + (ey - sy) * cw.t;
            const dist = Math.hypot(worldX - cx, worldY - cy);
            if (dist <= bindRadius) {
                linkedCrosswalks.push({ type: 'road', index: i, distance: dist, worldX: cx, worldY: cy });
            }
        }
    }
    
    // Collect ALL vehicle paths from all linked crosswalks
    const linkedPathsSet = new Set();
    for (const link of linkedCrosswalks) {
        if (link.type === 'vp' && vehiclePathCrosswalks && vehiclePathCrosswalks[link.index]) {
            const cw = vehiclePathCrosswalks[link.index];
            // Add all paths from this crosswalk
            if (cw.linkedVehiclePathIndices && Array.isArray(cw.linkedVehiclePathIndices)) {
                for (const pathIdx of cw.linkedVehiclePathIndices) {
                    linkedPathsSet.add(pathIdx);
                }
            } else if (cw.linkedVehiclePathIndex >= 0) {
                linkedPathsSet.add(cw.linkedVehiclePathIndex);
            }
        }
    }
    
    // Also add the nearest vehicle path to traffic light position
    const nearestVehiclePath = findNearestVehiclePath(worldX, worldY);
    if (nearestVehiclePath && nearestVehiclePath.index >= 0) {
        linkedPathsSet.add(nearestVehiclePath.index);
    }
    
    const linkedVehiclePathIndices = Array.from(linkedPathsSet);
    
    // Get current simulation time for lastChange
    let initialLastChange = 0;
    if (typeof window !== 'undefined' && typeof window.simulationTime === 'number') {
        initialLastChange = window.simulationTime;
    }
    
    const tl = {
        id: nextVPTrafficLightId++,
        x: worldX,
        y: worldY,
        state: 0,  // Start in car mode (0=cars go, 2=pedestrians go)
        lastChange: initialLastChange,
        // Array of all linked crosswalks within 20 cells
        linkedCrosswalks: linkedCrosswalks,
        // Array of ALL vehicle paths this traffic light controls
        linkedVehiclePathIndices: linkedVehiclePathIndices,
        // Keep single index for backward compatibility (use first one or -1)
        linkedVehiclePathIndex: linkedVehiclePathIndices.length > 0 ? linkedVehiclePathIndices[0] : -1,
        mapIndex: (typeof window !== 'undefined' && typeof window.activeMiniMapIndex === 'number') 
            ? window.activeMiniMapIndex : 0
    };
    
    vpTrafficLights.push(tl);
    
    // Log for debugging
    if (linkedVehiclePathIndices.length > 1) {
        console.log(`[TrafficLight] Created traffic light controlling ${linkedVehiclePathIndices.length} vehicle paths: ${linkedVehiclePathIndices.join(', ')}`);
    }
    
    // Mark all linked crosswalks as controlled by this traffic light
    for (const link of linkedCrosswalks) {
        if (link.type === 'vp' && vehiclePathCrosswalks[link.index]) {
            vehiclePathCrosswalks[link.index].controllingTrafficLightId = tl.id;
        } else if (link.type === 'road' && crosswalks[link.index]) {
            crosswalks[link.index].controllingTrafficLightId = tl.id;
        }
    }
    
    // Trigger a render
    if (typeof render === 'function') {
        render();
    }
    
    return true;
}

/**
 * Check if a position is valid for placing a traffic light.
 * Now always returns true since traffic lights can be placed anywhere.
 * @param {number} worldX - World X coordinate
 * @param {number} worldY - World Y coordinate
 * @returns {boolean} Always true
 */
function isValidTrafficLightPosition(worldX, worldY) {
    return true;
}

// === Building and Decor Placement Functions ===
// Buildings are 5x7 (or 7x5) cell blocks that act like walls
// Decor are 3x3 cell blocks that act like walls
// Both are tracked separately for CSV export

// Unique ID counters
var nextBuildingId = 1;
var nextDecorId = 1;
var nextStreetlightId = 1;
var nextVPCrosswalkId = 1;
var nextVPTrafficLightId = 1;

function addBuildingAt(worldX, worldY, cellsX, cellsY, rotation) {
    if (typeof gridManager === 'undefined' || !gridManager) return;
    
    const cellSize = gridManager.cellSize || 40;
    
    // Use provided rotation or default to 0
    const orientation = (typeof rotation === 'number') ? rotation : 0;
    
    // Calculate the top-left grid cell based on center position
    const centerGridX = Math.floor(worldX / cellSize);
    const centerGridY = Math.floor(worldY / cellSize);
    const halfX = Math.floor(cellsX / 2);
    const halfY = Math.floor(cellsY / 2);
    const startGridX = centerGridX - halfX;
    const startGridY = centerGridY - halfY;
    
    // Calculate center position for the building record
    const buildingCenterX = (startGridX + cellsX / 2) * cellSize;
    const buildingCenterY = (startGridY + cellsY / 2) * cellSize;
    
    // Create building record
    const building = {
        id: nextBuildingId++,
        x: buildingCenterX,
        y: buildingCenterY,
        cellsX: cellsX,
        cellsY: cellsY,
        orientation: orientation,
        startGridX: startGridX,
        startGridY: startGridY,
        addedTime: (typeof window.simulationTime === 'number') ? window.simulationTime : 0,
        mapIndex: (typeof window.activeMiniMapIndex === 'number') ? window.activeMiniMapIndex : 0
    };
    
    // Add to buildings array
    buildings.push(building);
    
    // Set grid cells as walls (skipRecord=true to avoid individual GridWall entries)
    for (let dy = 0; dy < cellsY; dy++) {
        for (let dx = 0; dx < cellsX; dx++) {
            const gx = startGridX + dx;
            const gy = startGridY + dy;
            if (gx >= 0 && gx < gridManager.cols && gy >= 0 && gy < gridManager.rows) {
                gridManager.setGridCellWall(gx, gy, true, true);
            }
        }
    }
    
    // Add to obstacle records for CSV export (single entity with orientation)
    if (typeof window.obstacleRecords !== 'undefined' && Array.isArray(window.obstacleRecords)) {
        window.obstacleRecords.push({
            time_added: building.addedTime,
            type: 'Building',
            id: building.id,
            x: building.x,
            y: building.y,
            z: 0,
            orientation: orientation
        });
    }
    
    // Mark pathfinding as needing update (deferred if simulation not running)
    if (typeof markPathfindingDirty === 'function') {
        markPathfindingDirty();
    }
    
    console.log(`Building ${building.id} placed at (${building.x}, ${building.y}), ${cellsX}x${cellsY} cells, orientation: ${orientation}°`);
}

function addDecorAt(worldX, worldY, cellsX, cellsY, rotation) {
    if (typeof gridManager === 'undefined' || !gridManager) return;
    
    const cellSize = gridManager.cellSize || 40;
    
    // Use provided rotation or default to 0
    const orientation = (typeof rotation === 'number') ? rotation : 0;
    
    // Calculate the top-left grid cell based on center position
    const centerGridX = Math.floor(worldX / cellSize);
    const centerGridY = Math.floor(worldY / cellSize);
    const halfX = Math.floor(cellsX / 2);
    const halfY = Math.floor(cellsY / 2);
    const startGridX = centerGridX - halfX;
    const startGridY = centerGridY - halfY;
    
    // Calculate center position for the decor record
    const decorCenterX = (startGridX + cellsX / 2) * cellSize;
    const decorCenterY = (startGridY + cellsY / 2) * cellSize;
    
    // Create decor record
    const decorItem = {
        id: nextDecorId++,
        x: decorCenterX,
        y: decorCenterY,
        cellsX: cellsX,
        cellsY: cellsY,
        orientation: orientation,
        startGridX: startGridX,
        startGridY: startGridY,
        addedTime: (typeof window.simulationTime === 'number') ? window.simulationTime : 0,
        mapIndex: (typeof window.activeMiniMapIndex === 'number') ? window.activeMiniMapIndex : 0
    };
    
    // Add to decor array
    decor.push(decorItem);
    
    // Set grid cells as walls (skipRecord=true to avoid individual GridWall entries)
    for (let dy = 0; dy < cellsY; dy++) {
        for (let dx = 0; dx < cellsX; dx++) {
            const gx = startGridX + dx;
            const gy = startGridY + dy;
            if (gx >= 0 && gx < gridManager.cols && gy >= 0 && gy < gridManager.rows) {
                gridManager.setGridCellWall(gx, gy, true, true);
            }
        }
    }
    
    // Add to obstacle records for CSV export (single entity)
    if (typeof window.obstacleRecords !== 'undefined' && Array.isArray(window.obstacleRecords)) {
        window.obstacleRecords.push({
            time_added: decorItem.addedTime,
            type: 'Decor',
            id: decorItem.id,
            x: decorItem.x,
            y: decorItem.y,
            z: 0,
            orientation: orientation
        });
    }
    
    // Mark pathfinding as needing update (deferred if simulation not running)
    if (typeof markPathfindingDirty === 'function') {
        markPathfindingDirty();
    }
    
    console.log(`Decor ${decorItem.id} placed at (${decorItem.x}, ${decorItem.y}), ${cellsX}x${cellsY} cells, orientation: ${orientation}°`);
}

function addStreetlightAt(worldX, worldY, rotation) {
    if (typeof gridManager === 'undefined' || !gridManager) return;
    
    const cellSize = gridManager.cellSize || 40;
    
    // Use provided rotation or default to 0
    const orientation = (typeof rotation === 'number') ? rotation : 0;
    
    // Calculate the grid cell based on position
    const gridX = Math.floor(worldX / cellSize);
    const gridY = Math.floor(worldY / cellSize);
    
    // Calculate center position for the streetlight record
    const streetlightCenterX = (gridX + 0.5) * cellSize;
    const streetlightCenterY = (gridY + 0.5) * cellSize;
    
    // Create streetlight record
    const streetlight = {
        id: nextStreetlightId++,
        x: streetlightCenterX,
        y: streetlightCenterY,
        gridX: gridX,
        gridY: gridY,
        orientation: orientation,
        addedTime: (typeof window.simulationTime === 'number') ? window.simulationTime : 0,
        mapIndex: (typeof window.activeMiniMapIndex === 'number') ? window.activeMiniMapIndex : 0
    };
    
    // Add to streetlights array
    streetlights.push(streetlight);
    
    // Set grid cell as wall (skipRecord=true to avoid individual GridWall entry)
    if (gridX >= 0 && gridX < gridManager.cols && gridY >= 0 && gridY < gridManager.rows) {
        gridManager.setGridCellWall(gridX, gridY, true, true);
    }
    
    // Add to obstacle records for CSV export (single entity)
    if (typeof window.obstacleRecords !== 'undefined' && Array.isArray(window.obstacleRecords)) {
        window.obstacleRecords.push({
            time_added: streetlight.addedTime,
            type: 'Streetlight',
            id: streetlight.id,
            x: streetlight.x,
            y: streetlight.y,
            z: 0,
            orientation: orientation
        });
    }
    
    // Mark pathfinding as needing update (deferred if simulation not running)
    if (typeof markPathfindingDirty === 'function') {
        markPathfindingDirty();
    }
    
    console.log(`Streetlight ${streetlight.id} placed at (${streetlight.x}, ${streetlight.y}), orientation: ${orientation}°`);
}

// Expose functions globally
if (typeof window !== 'undefined') {
    window.updateVehiclePathBlockedCells = updateVehiclePathBlockedCells;
    window.getVPCrosswalkCells = getVPCrosswalkCells;
    window.addVehiclePathCrosswalk = addVehiclePathCrosswalk;
    window.isVehiclePathBlocked = isVehiclePathBlocked;
    window.vehiclePathBlockedCells = vehiclePathBlockedCells;
    window.vehiclePathCrosswalks = vehiclePathCrosswalks;
    window.vpCrosswalkPreview = vpCrosswalkPreview;
    window.vpTrafficLights = vpTrafficLights;
    window.trafficLightPreview = trafficLightPreview;
    window.buildings = buildings;
    window.decor = decor;
    window.streetlights = streetlights;
    window.buildingPreview = buildingPreview;
    window.decorPreview = decorPreview;
    window.streetlightPreview = streetlightPreview;
    window.mouseInCanvas = true;  // Initialize to true, will be updated by mouse events
    window.addBuildingAt = addBuildingAt;
    window.addDecorAt = addDecorAt;
    window.addStreetlightAt = addStreetlightAt;
    window.removeBuilding = removeBuilding;
    window.removeDecor = removeDecor;
    window.removeStreetlight = removeStreetlight;
    window.findBuildingAt = findBuildingAt;
    window.findDecorAt = findDecorAt;
    window.findStreetlightAt = findStreetlightAt;
    window.nextBuildingId = nextBuildingId;
    window.nextDecorId = nextDecorId;
    window.nextStreetlightId = nextStreetlightId;
    window.nextVPCrosswalkId = nextVPCrosswalkId;
    window.nextVPTrafficLightId = nextVPTrafficLightId;
    window.findNearestCrosswalk = findNearestCrosswalk;
    window.findNearestVehiclePath = findNearestVehiclePath;
    window.findAllVehiclePathsInCrosswalk = findAllVehiclePathsInCrosswalk;
    window.getTrafficLightHighlightInfo = getTrafficLightHighlightInfo;
    window.addTrafficLight = addTrafficLight;
    window.isValidTrafficLightPosition = isValidTrafficLightPosition;
}

/*
 * Add a crosswalk on the nearest road at a given global coordinate.  A
 * crosswalk is defined by the fraction t of the road length at which
 * it is placed.  The crosswalks array stores objects with the road
 * index and t value.  When rendered, the crosswalk will draw a set
 * of stripes across the road at that position.
 */
function addCrosswalkAt(globalX, globalY) {
    if (!roads || roads.length === 0) return;
    let bestIndex = -1;
    let bestDist = Infinity;
    let bestT = 0;
    // Iterate over roads to find the closest road segment.  Ignore
    // stand‑alone vehicle paths (roads with isVehiclePath) because
    // crosswalks are only applicable to physical roads with walls.
    for (let i = 0; i < roads.length; i++) {
        const road = roads[i];
        // Skip vehicle paths when searching for a road to attach a crosswalk
        if (road && road.isVehiclePath) continue;
        const sx = road.start.x;
        const sy = road.start.y;
        const ex = road.end.x;
        const ey = road.end.y;
        const dx = ex - sx;
        const dy = ey - sy;
        const lenSq = dx * dx + dy * dy;
        if (lenSq === 0) continue;
        // Project point onto road line and clamp between 0 and 1
        const tCandidate = ((globalX - sx) * dx + (globalY - sy) * dy) / lenSq;
        const t = Math.max(0, Math.min(1, tCandidate));
        const projX = sx + dx * t;
        const projY = sy + dy * t;
        // Compute distance from point to line
        const dist = Math.hypot(globalX - projX, globalY - projY);
        // Only consider if within road width
        if (dist <= road.halfWidth && dist < bestDist) {
            bestDist = dist;
            bestIndex = i;
            bestT = t;
        }
    }
    // If a suitable road was found, add crosswalk entry
    if (bestIndex >= 0) {
        // Each crosswalk carries a traffic light state and last change time.
        // state: 0 = car mode, 1 = slowdown, 2 = pedestrian.  lastChange
        // records when the state last flipped.  Use simulationTime if
        // defined to align timing, else 0.
        let initialState = 0;
        let initialLastChange = 0;
        if (typeof window !== 'undefined' && typeof window.simulationTime === 'number') {
            initialLastChange = window.simulationTime;
        }
        // Derive mapIndex from the parent road so that the crosswalk is
        // anchored to the same minimap region.  If the parent road
        // lacks a mapIndex (e.g. due to legacy data), default to 0.
        let cwMapIndex = 0;
        if (roads && roads[bestIndex] && typeof roads[bestIndex].mapIndex !== 'undefined') {
            cwMapIndex = roads[bestIndex].mapIndex;
        } else if (typeof window !== 'undefined' && typeof window.activeMiniMapIndex === 'number') {
            cwMapIndex = window.activeMiniMapIndex;
        }
        crosswalks.push({ roadIndex: bestIndex, t: bestT, state: initialState, lastChange: initialLastChange, mapIndex: cwMapIndex });
        // Apply repulsion removal at the crosswalk location so agents can
        // cross the road.  This creates local gaps in the repulsion of
        // the road boundary walls corresponding to this road.
        applyCrosswalkRepulsionRemoval(bestIndex, bestT);
        // Trigger a render to show the new crosswalk
        render();
    }
}

/*
 * Given a road index and a parametric position t along that road, add
 * repulsion break ranges to the road's boundary walls.  This allows
 * agents to cross the road at the crosswalk by ignoring repulsion from
 * the walls over a small neighbourhood around the crosswalk.  The
 * break length is tied to the crosswalk stripe length used for
 * rendering (see animation.js) so that the visual crosswalk matches
 * the repulsion gap.
 */
function applyCrosswalkRepulsionRemoval(roadIndex, t) {
    if (!roads || roadIndex < 0 || roadIndex >= roads.length) return;
    const road = roads[roadIndex];
    if (!road) return;
    // Determine the break length in world units.  Use the same stripe
    // length defined in the animation code for crosswalks.  If that
    // value changes, this constant should be updated accordingly to
    // maintain a consistent repulsion gap.
    // Stripe length used in rendering.  Modify repulsion erasure to
    // extend beyond the visual stripes by a number of grid cells.
    const stripeLength = 30;
    // Determine cell size for the grid (defaults to 40 if no grid manager)
    let cellSize = 40;
    if (typeof gridManager !== 'undefined' && gridManager && typeof gridManager.cellSize === 'number') {
        cellSize = gridManager.cellSize;
    }
    // Extend the repulsion break along the road direction by six grid cells
    // (three on the start side and three on the end side).  The user
    // requested a wider removal area, so we increase the half-length
    // parameter accordingly.  Increasing this value widens the gap in
    // repulsion along the road boundaries, effectively allowing agents
    // to enter and exit the crosswalk from further away.
    const extraLength = 1 * cellSize;
    // Extend the repulsion break perpendicular to the road by four
    // grid cells (two additional grid cells on either side of the road).
    // This widens the crosswalk region so that repulsion is cleared
    // across a broader band around the road, enabling smoother
    // crossing behaviour even when agents approach from slightly
    // off-centre.
    const extraWidth = 1;
    // Compute the half length fraction relative to the road's length.
    const halfLenParam = ((stripeLength / 2) + extraLength) / road.length;
    const startT = Math.max(0, t - halfLenParam);
    const endT = Math.min(1, t + halfLenParam);
    // Apply the break to each boundary wall
    for (const wIndex of road.wallIndices) {
        const wall = walls[wIndex];
        if (!wall) continue;
        if (!Array.isArray(wall.repulsionBreaks)) {
            wall.repulsionBreaks = [];
        }
        wall.repulsionBreaks.push({ start: startT, end: endT });
    }
    // Mark pathfinding as needing update so precomputed flow fields that
    // depend on wall repulsion will be recalculated when simulation starts.
    // Without this, agents using precomputed flowfields (e.g. Type 6/7 agents)
    // would not adapt to the new passable region.
    if (typeof markPathfindingDirty === 'function') {
        markPathfindingDirty();
    }
    // Additionally clear grid cell walls in the vicinity of the crosswalk
    // so that agents can physically cross at this location.  The
    // crosswalk area spans the road width plus extra grid cells on each
    // side, and extends along the road direction for the same amount
    // used in the repulsion break.  After clearing grid walls, carve
    // gaps in the visual wall segments at the centre and edges of the
    // crosswalk to open the boundaries.  For each gap we also create
    // decorative lines across the road width so the crosswalk looks
    // continuous without blocking agents.
    if (typeof clearGridCellsForCrosswalk === 'function') {
        // Compute crosswalk half lengths in world units.  The half length is
        // half of the visual stripe plus our extended length.  The half
        // width is the road half width plus the extended width.
        const crosswalkHalfLen = (stripeLength / 2) + extraLength;
        const crosswalkHalfWidth = road.halfWidth + extraWidth;
        clearGridCellsForCrosswalk(road, t, crosswalkHalfLen, crosswalkHalfWidth);
        // Compute the centre of the crosswalk
        const sx = road.start.x;
        const sy = road.start.y;
        const ex = road.end.x;
        const ey = road.end.y;
        const dx = ex - sx;
        const dy = ey - sy;
        const len = Math.hypot(dx, dy);
        if (len > 1e-6) {
            const ux = dx / len;
            const uy = dy / len;
            // Normal vector for computing decorative line endpoints
            const nUnitX = -uy;
            const nUnitY = ux;
            const cx = sx + dx * t;
            const cy = sy + dy * t;
            // Start and end positions along the road for the crosswalk
            const startX = cx - ux * crosswalkHalfLen;
            const startY = cy - uy * crosswalkHalfLen;
            const endX = cx + ux * crosswalkHalfLen;
            const endY = cy + uy * crosswalkHalfLen;
            // Compute the intersection points of the crosswalk with the
            // road boundaries.  These are located at ±halfWidth along
            // the normal direction from the crosswalk centre.  We will
            // apply the geometry eraser at these two points to physically
            // remove the wall segments where the crosswalk meets the
            // road edges.
            const leftX = cx + nUnitX * road.halfWidth;
            const leftY = cy + nUnitY * road.halfWidth;
            const rightX = cx - nUnitX * road.halfWidth;
            const rightY = cy - nUnitY * road.halfWidth;
            // Remove grid walls at the crosswalk ends so that A* agents
            // don't treat these positions as blocked.  Use the half
            // length of the crosswalk as the radius for clearing.
            if (typeof eraseGridWallsInRadius === 'function') {
                eraseGridWallsInRadius(leftX, leftY, crosswalkHalfLen);
                eraseGridWallsInRadius(rightX, rightY, crosswalkHalfLen);
            }
            // Use the eraser tool to cut the side walls at the crosswalk
            // ends.  Temporarily set the eraser radius to cover the
            // crosswalk length so that the gap spans the entire
            // crosswalk width along the road.  Applying the eraser at
            // these two points removes the wall segments and opens the
            // crosswalk.  We do not draw decorative lines here.
            if (typeof eraseWallParts === 'function') {
                const originalRadius = typeof window.eraserRadius !== 'undefined' ? window.eraserRadius : 20;
                try {
                    window.eraserRadius = crosswalkHalfLen;
                    eraseWallParts(leftX, leftY);
                    eraseWallParts(rightX, rightY);
                } catch (e) {
                    eraseWallParts(leftX, leftY);
                    eraseWallParts(rightX, rightY);
                } finally {
                    window.eraserRadius = originalRadius;
                }
                // Mark pathfinding as needing update for the removed walls
                if (typeof markPathfindingDirty === 'function') {
                    markPathfindingDirty();
                }
                // Redraw the scene so the crosswalk opening is visible
                render();
                updateUI();
            }
        }
    }
}

/*
 * Erase repulsion at a given global coordinate.  This function is used
 * by the erase repulsion tool.  It finds all walls within a certain
 * radius of the provided point and inserts a repulsion break around
 * the projection of the point onto each wall.  The break length is
 * proportional to the eraser radius so that dragging the eraser
 * gradually clears a passable gap.  This does not remove or modify
 * the visual wall; it only affects agent repulsion calculations.
 */
function eraseRepulsionAt(globalX, globalY) {
    const breakWidth = eraserRadius * 2.0; // world units for repulsion break length
    for (const wall of walls) {
        // Skip walls already fully disabled
        if (wall.repulsionEnabled === false) continue;
        // Compute distance to wall to decide if we should apply a break
        const distance = distanceToLineSegment(globalX, globalY, wall.x1, wall.y1, wall.x2, wall.y2);
        if (distance <= eraserRadius) {
            // Compute projection parameter t along the wall
            const dx = wall.x2 - wall.x1;
            const dy = wall.y2 - wall.y1;
            const lenSq = dx * dx + dy * dy;
            let t = 0;
            let wallLen = 0;
            if (lenSq > 0) {
                t = ((globalX - wall.x1) * dx + (globalY - wall.y1) * dy) / lenSq;
                t = Math.max(0, Math.min(1, t));
                wallLen = Math.sqrt(lenSq);
            } else {
                wallLen = 0;
            }
            // Compute half length fraction for the break
            const halfParam = wallLen > 0 ? (breakWidth / 2) / wallLen : 1;
            const startT = Math.max(0, t - halfParam);
            const endT = Math.min(1, t + halfParam);
            // Insert break
            if (!Array.isArray(wall.repulsionBreaks)) {
                wall.repulsionBreaks = [];
            }
            wall.repulsionBreaks.push({ start: startT, end: endT });
        }
    }
    // Mark pathfinding as needing update so agents recompute flowfields
    // with the new passable regions when simulation starts.
    if (typeof markPathfindingDirty === 'function') {
        markPathfindingDirty();
    }
    // Re-render to provide immediate visual feedback (even though
    // repulsion changes are not visible, this keeps the UI responsive).
    render();
}

/*
 * Remove grid cell walls across the crosswalk area so agents can
 * physically traverse the crosswalk.  Given a road, a parameter t
 * along the road, and half lengths along and across the road, this
 * function iterates over nearby grid cells and clears any that fall
 * within the rectangular crosswalk region (aligned with the road).
 * The road direction and normal vectors are derived from the road
 * endpoints.  Grid cells outside the rectangle remain unchanged.
 */
function clearGridCellsForCrosswalk(road, t, halfLen, halfWidth) {
    if (!gridManager) return;
    // Compute road direction and normal
    const sx = road.start.x;
    const sy = road.start.y;
    const ex = road.end.x;
    const ey = road.end.y;
    const dx = ex - sx;
    const dy = ey - sy;
    const length = Math.hypot(dx, dy);
    if (length === 0) return;
    const dUnitX = dx / length;
    const dUnitY = dy / length;
    const nUnitX = -dUnitY;
    const nUnitY = dUnitX;
    // Crosswalk centre in world coords
    const cx = sx + dx * t;
    const cy = sy + dy * t;
    // Determine bounding box for scanning grid cells.  We choose a box
    // large enough to encompass the rotated rectangle.  Compute half
    // extents in both axes (worst case at 45° yields extra factor of
    // sqrt(2)).  We'll take a conservative bounding radius.
    const maxExtent = Math.sqrt(halfLen * halfLen + halfWidth * halfWidth);
    // Compute world bounding box
    const minX = cx - maxExtent;
    const maxX = cx + maxExtent;
    const minY = cy - maxExtent;
    const maxY = cy + maxExtent;
    // Determine grid range
    const minGrid = gridManager.worldToGrid(minX, minY);
    const maxGrid = gridManager.worldToGrid(maxX, maxY);
    // Iterate over grid cells in bounding box
    for (let gy = minGrid.y; gy <= maxGrid.y; gy++) {
        for (let gx = minGrid.x; gx <= maxGrid.x; gx++) {
            // Skip out-of-bounds
            if (gx < 0 || gy < 0 || gx >= gridManager.cols || gy >= gridManager.rows) continue;
            // Convert cell center to world coordinates
            const worldPos = gridManager.gridToWorld(gx, gy);
            // Compute relative vector from crosswalk centre
            const relX = worldPos.x - cx;
            const relY = worldPos.y - cy;
            // Project onto road direction and normal
            const along = relX * dUnitX + relY * dUnitY;
            const across = relX * nUnitX + relY * nUnitY;
            if (Math.abs(along) <= halfLen && Math.abs(across) <= halfWidth) {
                // Clear this grid cell wall if it is currently set
                if (gridManager.isGridCellWall(gx, gy)) {
                    gridManager.setGridCellWall(gx, gy, false);
                }
            }
        }
    }
    // Since we directly modified gridCellWalls, we need to update
    // the grid's blocked flags.  We can either call applyGridCellWalls
    // or manually mark these as unblocked.  Here we call applyGridCellWalls
    // after clearing.  We also mark pathfinding as needing update so that
    // cached repulsion costs and paths are updated when simulation starts.
    gridManager.applyGridCellWalls();
    if (typeof markPathfindingDirty === 'function') {
        markPathfindingDirty();
    }
}

/*
 * Spawn vehicles for a given road.  Each road defines two lanes via its
 * node list.  The first lane uses nodes[2] → nodes[3], and the second
 * lane uses nodes[4] → nodes[5].  A single vehicle is created for
 * each lane.  Vehicles are appended to the global vehicles array.
 */
function spawnVehiclesForRoad(road) {
    // Spawn a pair of vehicles for the given road.  Roads using the
    // new five‑band node structure define two vehicle lanes at indices
    // 1 and 3 (left and right lanes).  Each lane has a start and end
    // point encapsulated inside the node object.  If the road does not
    // meet these requirements, bail out early.
    if (!road || !road.nodes || road.nodes.length < 5) return;
    const lanePairs = [
        { start: road.nodes[1].start, end: road.nodes[1].end },
        { start: road.nodes[3].start, end: road.nodes[3].end }
    ];
    const laneHalfWidth = road.laneOffset;
    for (let idx = 0; idx < lanePairs.length; idx++) {
        const lane = lanePairs[idx];
        const v = new Vehicle(lane.start, lane.end, laneHalfWidth);
        v.roadIndex = Array.isArray(roads) ? roads.indexOf(road) : -1;
        // Set lane index for continuing onto connected roads
        v.laneIndex = idx;
        vehicles.push(v);
    }
}

/*
 * Vehicle class.  Vehicles travel along a straight lane defined by a
 * start and end point.  They accelerate up to a maximum speed and
 * decelerate when they detect obstacles (agents or other vehicles) in
 * their vision range ahead.  Vehicles ignore the wall repulsion and
 * standard collision avoidance forces used by regular agents.  Instead,
 * they react only to "solid objects": agents and vehicles with a
 * finite spatial footprint.  Each update integrates the vehicle's
 * position along the lane and constrains it to the interval [0,1].  When
 * a vehicle reaches the end of its lane it loops back to the start.
 */
class Vehicle {
    constructor(startNode, endNode, laneHalfWidth) {
        // Assign unique ID for CSV recording
        if (typeof Vehicle.nextId === 'undefined') Vehicle.nextId = 1;
        this.id = Vehicle.nextId++;
        
        // Spawn time tracking for CSV recording
        this.spawnTime = (typeof window !== 'undefined' && typeof window.simulationTime === 'number') 
            ? window.simulationTime : 0;
        this.despawnTime = null;
        
        // Lane endpoints
        this.start = { x: startNode.x, y: startNode.y };
        this.end = { x: endNode.x, y: endNode.y };
        // Precompute lane direction and length
        const dx = this.end.x - this.start.x;
        const dy = this.end.y - this.start.y;
        this.laneLength = Math.hypot(dx, dy);
        if (this.laneLength < 1e-6) {
            this.dirX = 0;
            this.dirY = 0;
        } else {
            this.dirX = dx / this.laneLength;
            this.dirY = dy / this.laneLength;
        }
        // Parameter along the lane [0,1]
        this.t = 0;
        // Current position (world coordinates).  Initialise at start.
        this.x = this.start.x;
        this.y = this.start.y;
        // Kinematic properties
        const v0 = 60 + Math.random() * 60; // 60–120 units/s
        this.speed = v0;
        this.maxSpeed = v0;     // units per second
        this.accel = 60;        // acceleration units per second squared
        this.decel = 500;       // deceleration units per second squared
        // Vision range controls how far ahead the vehicle scans for obstacles
        this.visionRange = 120;
        // Distance thresholds for slowing down and stopping.  Vehicles
        // maintain full speed until the obstacle is within slowDownDistance
        // units.  Between slowDownDistance and stopDistance they slow
        // down proportionally.  When within stopDistance they come to
        // a complete stop.  Increased for larger cars.
        this.slowDownDistance = 100;
        this.stopDistance = 50;
        // Vehicle dimensions for drawing.  Width is slightly smaller
        // than the lane width and length approximates a car length.  Use
        // laneHalfWidth to size vehicles proportionally to the road.
        // Multiplied by 2 for larger, more visible cars.
        this.width = laneHalfWidth * 1.6;
        this.length = laneHalfWidth * 4.0;
        // Colour for rendering vehicles (semi-opaque cyan)
        this.color = 'rgba(0, 200, 255, 0.8)';
        // Additional buffer distance when stopping for a crosswalk.  Vehicles
        // will stop this many units before reaching the crosswalk to
        // provide a safe gap for pedestrians. Increased for larger vehicles.
        this.crosswalkStopOffset = 60;

        // === Enhanced vision and popup system for vehicles ===
        // Store popups for visual notifications (e.g., "sees crosswalk", "decelerating").
        this.popups = [];
        // Record last times each type of popup was shown to avoid spamming
        this.lastSeenTimes = {
            crosswalk: 0,
            trafficLight: 0,
            decelerating: 0,
            accelerating: 0,
            onCrosswalk: 0,
            offCrosswalk: 0
        };
        // Remember the last traffic light state and index seen by this vehicle
        this.lastTrafficLightState = undefined;
        this.lastTrafficLightIndex = null;

        // Record the last time a speed change popup was shown.  Using a single
        // timestamp for both acceleration and deceleration avoids overlapping
        // popups when a vehicle alternates between speeding up and slowing
        // down in rapid succession.  Initialise to zero so that the first
        // popup can occur immediately when needed.
        this.lastSpeedPopup = 0;
        // Track the last speed for detecting acceleration/deceleration
        this.lastSpeed = 0;
        // Maintain a flag indicating whether this vehicle is currently
        // following another car (Scenario 2).  When true, deceleration
        // and acceleration popups are shown on speed changes.
        this.followingCar = false;
        // Fixed distance to maintain behind a leading vehicle when
        // following in the same lane.  This distance is proportional
        // to the vehicle length to ensure a safe gap.  Increased to
        // 1.5x car length for proper spacing with larger vehicles.
        this.fixedDistance = this.length * 1.5;

        // === New properties for enhanced agent‑like behaviour ===
        // When a vehicle is stopped for a crosswalk, it should become
        // completely immovable so that other vehicles cannot push it.
        // We track this flag to skip motion updates when stopped.
        this.isStoppedForCrosswalk = false;

        // Flag indicating whether the vehicle is currently on a crosswalk.
        // When true, the vehicle will ignore stop signals and may speed up
        // to clear the crosswalk.
        this.onCrosswalk = false;

        // Remember which crosswalk the vehicle is currently on (index in
        // crosswalks array).  This allows us to detect when the vehicle
        // leaves the crosswalk and show an "off crosswalk" popup.
        this.currentCrosswalkIndex = null;

        // Flag indicating whether the vehicle's speed has been doubled to
        // clear a crosswalk.  When the vehicle leaves the crosswalk the
        // original maxSpeed is restored.
        this.doubleSpeedActive = false;

        // Store the original maximum speed so we can restore it after
        // doubling for crosswalks.
        this.originalMaxSpeed = this.maxSpeed;

        // Track the last traffic light state observed while on a crosswalk.
        // Used to trigger acceleration when the crosswalk light changes from
        // Car mode (0) to a non‑Car mode (1, 2 or 3) while the vehicle is
        // still on the crosswalk.  Undefined until first use.
        this.lastOnCrosswalkState = undefined;

        // Flag indicating whether the vehicle has completed its journey.
        // When true, the vehicle will be removed from the simulation.
        this.finished = false;

        // === Dropoff lane state ===
        // dropoffScheduled: once the vehicle schedules a random stop on a dropoff lane,
        // this flag is set so it will not schedule another stop on the same lane.
        // dropoffStopT: parametric position along the lane where the vehicle will stop.
        // dropoffWaiting: true while the vehicle is waiting at the stop.
        // dropoffWaitRemaining: remaining waiting time in seconds.
        // lastDropoffRoad/lastDropoffLane: used to reset dropoff state when the
        // vehicle enters a new road or lane.
        this.dropoffScheduled = false;
        this.dropoffStopT = null;
        this.dropoffWaiting = false;
        this.dropoffWaitRemaining = 0;
        this.lastDropoffRoad = null;
        this.lastDropoffLane = null;

        // === Extended dropoff lane state ===
        // When entering a dropoff lane behind another vehicle, the car waits
        // for three seconds to see if the front vehicle moves before
        // scheduling its own stop.  These fields track the pending
        // evaluation and the initial gap to the front vehicle.
        this.pendingDropoffCheck = false;
        this.pendingDropoffTimer = 0;
        this.pendingMaxT = 1.0;

        // Acceleration state used after a dropoff wait.  Instead of
        // instantly resuming full speed, the vehicle gradually
        // accelerates from zero back to its current maximum speed
        // over dropoffAccelDuration seconds.
        this.dropoffAccelerating = false;
        this.dropoffAccelProgress = 0;
        this.dropoffAccelDuration = 2.0;

        // Cooldown timer for lane changes.  When a vehicle changes lanes to
        // overtake a slower vehicle, it will not attempt another lane
        // change until this countdown reaches zero.  This prevents
        // oscillations between lanes.  Measured in seconds.
        this.laneChangeCooldownRemaining = 0;

        // === Lane change state ===
        // When a vehicle elects to change lanes, it does not teleport
        // immediately.  Instead it interpolates between the current
        // lane and the target lane over a short duration.  These
        // fields track the interpolation progress and target lane
        // parameters.  laneChanging indicates an in‑progress lane
        // change, laneChangeProgress stores the progress [0,1], and
        // laneChangeDuration specifies the total time (seconds) to
        // complete the manoeuvre.  targetRoadIndex and
        // targetLaneIndex identify the lane we are switching to, while
        // targetStart/targetEnd hold the geometry of that lane.  Once
        // laneChangeProgress reaches 1 the lane change finalises and
        // these fields are cleared.
        this.laneChanging = false;
        this.laneChangeProgress = 0;
        this.laneChangeDuration = 1.0;
        this.targetRoadIndex = null;
        this.targetLaneIndex = null;
        this.targetStart = null;
        this.targetEnd = null;
        this.targetT = null;              // parametric position (0..1) along target lane
        this.targetLaneLength = 0;

        // Flag indicating whether this vehicle has already completed a
        // lane change.  Vehicles are limited to a single lane change; once
        // they have changed lanes the flag is set and no further
        // overtaking manoeuvres are attempted.  This prevents
        // oscillations across multiple lanes.
        this.hasChangedLane = false;

        // Store lane directions used during a lane change.  When
        // interpolating between lanes we blend these directions to
        // smoothly rotate the vehicle.  They are set when a lane
        // change is scheduled and cleared when complete.
        this.laneChangeOrigDirX = 0;
        this.laneChangeOrigDirY = 0;
        this.laneChangeTargetDirX = 0;
        this.laneChangeTargetDirY = 0;

        // Probability of attempting a lane change when conditions allow.
        // Each vehicle samples a random number and only initiates a lane
        // change if Math.random() < laneChangeProbability.  Adjust this
        // value (range 0–1) to tune how eager vehicles are to overtake.
        this.laneChangeProbability = 0.5;

        // === Branching state ===
        // Track the last grid cell and road where a branch decision was made.
        // This prevents multiple random branch evaluations while the
        // vehicle remains within the same cell.  When the vehicle
        // moves into a new cell or onto a new road, the branch
        // decision is reset.  branchDecision stores a boolean
        // indicating whether to branch (true), not to branch (false),
        // or undefined (not yet decided).
        this.currentBranchCell = null;
        this.branchDecision = undefined;

        // Initialize angle from direction
        this.angle = 0;
    }

    /**
     * Return the vision cone sight range for this vehicle in world
     * units.  The range is equal to the carVisionConeDisplay slider
     * value (in pixels) because the world and display share the same
     * coordinate system.  If the slider is undefined, fall back to
     * 80.  This function mirrors Agent#getCrosswalkSightRange().
     */
    getSightRange() {
        const defaultDisplay = 80;
        const display = (typeof window !== 'undefined' && typeof window.carVisionConeDisplay === 'number')
            ? window.carVisionConeDisplay
            : defaultDisplay;
        return display;
    }

    /**
     * Determine if a world point (px, py) is inside this vehicle's
     * vision cone.  Uses the global carVisionAngle slider for the
     * half‑angle (converted from degrees) and the range returned from
     * getSightRange().  Returns true if the point lies within both
     * angle and distance thresholds.  We ignore occlusion; anything
     * within the cone is considered visible.
     */
    pointInVisionCone(px, py) {
        const dx = px - this.x;
        const dy = py - this.y;
        const dist = Math.hypot(dx, dy);
        const angleToPoint = Math.atan2(dy, dx);
        // Compute difference between heading and target angle within [-pi, pi]
        const heading = Math.atan2(this.dirY, this.dirX);
        let diff = angleToPoint - heading;
        while (diff > Math.PI) diff -= 2 * Math.PI;
        while (diff < -Math.PI) diff += 2 * Math.PI;
        // Use carVisionAngle slider (default 90) if available
        const halfAngle = ((typeof window !== 'undefined' && typeof window.carVisionAngle === 'number')
            ? window.carVisionAngle
            : 90) * Math.PI / 180 / 2;
        return Math.abs(diff) <= halfAngle && dist <= this.getSightRange();
    }

    /**
     * Add a popup notification to this vehicle.  Popups are
     * lightweight objects with a text label and a start time.  They
     * fade and scroll over a five second lifespan.  This mirrors
     * Agent#createPopup().
     *
     * @param {string} text - The message to display.
     */
    createPopup(text) {
        const now = Date.now();
        this.popups.push({ text, startTime: now });
    }

    /**
     * Draw any active popups above and to the right of the vehicle.  Each
     * popup scrolls upward and fades out over five seconds.  The
     * vertical stacking order follows the order in which popups were
     * created.  This method should be called from the draw() method.
     *
     * @param {CanvasRenderingContext2D} ctx - Rendering context.
     */
    drawPopups(ctx) {
        if (!this.popups || this.popups.length === 0) return;
        const now = Date.now();
        const lifespan = 5000;
        const scrollDistance = 40;
        const lineHeight = 14;
        for (let i = 0; i < this.popups.length; i++) {
            const p = this.popups[i];
            const dt = now - p.startTime;
            if (dt >= lifespan) continue;
            const opacity = 1 - dt / lifespan;
            // Position the popups relative to the vehicle bounding box.
            // Use half the car's length for horizontal offset and half the
            // car's length for vertical offset to approximate a bounding
            // radius.  Add a small margin.
            const radiusX = this.length / 2;
            const radiusY = this.length / 2;
            const baseX = this.x + radiusX + 5;
            const baseY = this.y - radiusY - 5;
            const yOffset = - (scrollDistance * dt / lifespan) - (i * lineHeight);
            const x = baseX;
            const y = baseY + yOffset;
            ctx.save();
            ctx.globalAlpha = opacity;
            ctx.fillStyle = '#FFFFFF';
            ctx.font = '12px Arial';
            ctx.textAlign = 'left';
            ctx.textBaseline = 'bottom';
            ctx.fillText(p.text, x, y);
            ctx.restore();
        }
    }

    /**
     * Update the vehicle's vision awareness and schedule popups for
     * crosswalks and traffic lights.  This method scans visible
     * crosswalks along the vehicle's road using the vision cone and
     * records when the state of the nearest crosswalk changes.  It
     * does not influence movement directly; use update() to modify
     * speed.  Popups for acceleration/deceleration are triggered
     * elsewhere in update().
     */
    updateSight() {
        const now = Date.now();
        const popupInterval = 5000;
        // Remove expired popups (older than lifespan)
        this.popups = this.popups.filter(p => now - p.startTime < popupInterval);
        // Scan for crosswalks within the vehicle's vision cone and generate
        // popups when they become visible or when the traffic light state
        // changes.  Only consider crosswalks on the same road.
        if (typeof crosswalks !== 'undefined' && Array.isArray(crosswalks) && typeof this.roadIndex === 'number' && this.roadIndex >= 0) {
            for (let idx = 0; idx < crosswalks.length; idx++) {
                const cw = crosswalks[idx];
                if (!cw || cw.roadIndex !== this.roadIndex) continue;
                // Compute world position of crosswalk centre
                const road = roads && roads[this.roadIndex];
                if (!road || !road.start || !road.end) continue;
                const cx = road.start.x + (road.end.x - road.start.x) * cw.t;
                const cy = road.start.y + (road.end.y - road.start.y) * cw.t;
                if (this.pointInVisionCone(cx, cy)) {
                    // We see a crosswalk.  Schedule a "sees crosswalk" popup if
                    // enough time has passed since the last one.
                    if (now - this.lastSeenTimes.crosswalk > popupInterval) {
                        this.createPopup('sees crosswalk');
                        this.lastSeenTimes.crosswalk = now;
                    }
                    // Determine the traffic light state string
                    let stateStr = 'unknown';
                    const st = cw.state;
                    if (st === 0) stateStr = 'car';
                    else if (st === 1) stateStr = 'slowdown';
                    else if (st === 2) stateStr = 'pedestrian';
                    else if (st === 3) stateStr = 'halt';
                    // Trigger a popup when we see a new crosswalk or the state changes
                    if (this.lastTrafficLightIndex !== idx || this.lastTrafficLightState !== st) {
                        if (now - this.lastSeenTimes.trafficLight > popupInterval) {
                            this.createPopup(`sees traffic light: ${stateStr}`);
                            this.lastSeenTimes.trafficLight = now;
                        }
                        this.lastTrafficLightIndex = idx;
                        this.lastTrafficLightState = st;
                    }
                    // Stop scanning after the first visible crosswalk
                    break;
                }
            }
        }
    }

    /**
     * Update whether the vehicle is currently on a crosswalk.  A vehicle is
     * considered "on" a crosswalk if its centre lies within the
     * rectangular region defined by the crosswalk stripes along the road
     * direction and the road width.  This method sets the onCrosswalk
     * flag and the index of the crosswalk.  When the on/off state
     * transitions, optional popups are created (unless silent is true).
     *
     * @param {boolean} silent - If true, suppress popups on state changes.
     */
    updateCrosswalkStatus(silent = false) {
        const wasOn = this.onCrosswalk;
        this.onCrosswalk = false;
        this.currentCrosswalkIndex = null;
        // Use grid cell size for margin extension around crosswalk stripes
        let cellSize = 40;
        if (typeof gridManager !== 'undefined' && gridManager && typeof gridManager.cellSize === 'number') {
            cellSize = gridManager.cellSize;
        }
        const stripeLength = 30;
        const extraLength = 1 * cellSize;
        const crosswalkHalfLen = (stripeLength / 2) + extraLength;
        const extraWidth = 1; // slight tolerance
        // Determine margin using half of vehicle width; this approximates
        // the radius of the vehicle for crosswalk overlap checking.
        const margin = Math.max(this.width, this.length) / 2;
        if (typeof crosswalks !== 'undefined' && crosswalks && typeof roads !== 'undefined') {
            for (let idx = 0; idx < crosswalks.length; idx++) {
                const cw = crosswalks[idx];
                if (!cw) continue;
                const ri = cw.roadIndex;
                if (ri == null || ri < 0 || !roads || ri >= roads.length) continue;
                if (this.roadIndex !== undefined && ri !== this.roadIndex) continue;
                const road = roads[ri];
                if (!road || !road.start || !road.end) continue;
                // Compute road direction and normal
                const sx = road.start.x;
                const sy = road.start.y;
                const ex = road.end.x;
                const ey = road.end.y;
                const dx = ex - sx;
                const dy = ey - sy;
                const len = Math.hypot(dx, dy);
                if (len < 1e-6) continue;
                const dUnitX = dx / len;
                const dUnitY = dy / len;
                const nUnitX = -dUnitY;
                const nUnitY = dUnitX;
                // Crosswalk centre
                const cx = sx + dx * cw.t;
                const cy = sy + dy * cw.t;
                const relX = this.x - cx;
                const relY = this.y - cy;
                const along = relX * dUnitX + relY * dUnitY;
                const perp = relX * nUnitX + relY * nUnitY;
                // Crosswalk half width uses road halfWidth plus tolerance
                const cwHalfWidth = ((typeof road.halfWidth === 'number' ? road.halfWidth : 10) + extraWidth);
                if (Math.abs(perp) <= cwHalfWidth + margin && Math.abs(along) <= crosswalkHalfLen + margin) {
                    this.onCrosswalk = true;
                    this.currentCrosswalkIndex = idx;
                    this.currentCrosswalkType = 'road';
                    break;
                }
            }
        }
        
        // Also check VP crosswalks if not already on a regular crosswalk
        if (!this.onCrosswalk && typeof window !== 'undefined' && window.vehiclePathCrosswalks && Array.isArray(window.vehiclePathCrosswalks)) {
            for (let idx = 0; idx < window.vehiclePathCrosswalks.length; idx++) {
                const vpCw = window.vehiclePathCrosswalks[idx];
                if (!vpCw) continue;
                
                const cx = vpCw.x;
                const cy = vpCw.y;
                const rotation = vpCw.rotation || 0;
                const vpCellsLong = vpCw.cellsLong || 5;
                const vpCellsWide = vpCw.cellsWide || 4;
                const vpHalfLen = (vpCellsLong * cellSize) / 2;
                const vpHalfWidth = (vpCellsWide * cellSize) / 2;
                
                // Transform vehicle position to local crosswalk coordinates
                const cosR = Math.cos(rotation);
                const sinR = Math.sin(rotation);
                const relX = this.x - cx;
                const relY = this.y - cy;
                const localX = relX * cosR + relY * sinR;
                const localY = -relX * sinR + relY * cosR;
                
                // Check if vehicle is on the VP crosswalk
                if (Math.abs(localX) <= vpHalfLen + margin && Math.abs(localY) <= vpHalfWidth + margin) {
                    this.onCrosswalk = true;
                    this.currentCrosswalkIndex = idx;
                    this.currentCrosswalkType = 'vp';
                    break;
                }
            }
        }
        
        // Show popups on transition
        if (!silent) {
            const now = Date.now();
            const popupInterval = 5000;
            if (this.onCrosswalk && !wasOn) {
                if (now - this.lastSeenTimes.onCrosswalk > popupInterval) {
                    this.createPopup('on crosswalk');
                    this.lastSeenTimes.onCrosswalk = now;
                }
            } else if (!this.onCrosswalk && wasOn) {
                if (now - this.lastSeenTimes.offCrosswalk > popupInterval) {
                    this.createPopup('off crosswalk');
                    this.lastSeenTimes.offCrosswalk = now;
                }
            }
        }
    }
    update(dt) {
        // Skip update if lane has zero length
        if (this.laneLength < 1e-6) return;

        // First, update vision popups (crosswalk/traffic light) for this frame
        this.updateSight();

        // === Crosswalk occupancy and acceleration logic ===
        // Update onCrosswalk and currentCrosswalkIndex silently so we can
        // determine whether we are currently on a crosswalk.  Doing this
        // before obstacle scanning allows us to ignore upcoming
        // crosswalks when already on one and to trigger acceleration
        // when the light changes.
        this.updateCrosswalkStatus(true);
        if (this.onCrosswalk) {
            const idx = this.currentCrosswalkIndex;
            const cwType = this.currentCrosswalkType || 'road';
            let cw = null;
            
            // Get the crosswalk object based on type
            if (cwType === 'road' && idx != null && idx >= 0 && typeof crosswalks !== 'undefined' && crosswalks[idx]) {
                cw = crosswalks[idx];
            } else if (cwType === 'vp' && idx != null && idx >= 0 && typeof window !== 'undefined' && window.vehiclePathCrosswalks && window.vehiclePathCrosswalks[idx]) {
                cw = window.vehiclePathCrosswalks[idx];
            }
            
            if (cw) {
                const state = cw.state;
                // If the crosswalk light transitions from Car mode (0) to a non‑zero mode
                // while we are on the crosswalk, double our maxSpeed to clear the
                // crosswalk quickly and show an "accelerating" popup.
                if (this.lastOnCrosswalkState !== undefined && this.lastOnCrosswalkState === 0 && state !== 0) {
                    if (!this.doubleSpeedActive) {
                        // Remember original speed if not already saved
                        this.originalMaxSpeed = this.originalMaxSpeed || this.maxSpeed;
                        this.maxSpeed = this.originalMaxSpeed * 2;
                        this.doubleSpeedActive = true;
                        const nowAcc = Date.now();
                        const popupInterval = 5000;
                        if (nowAcc - this.lastSeenTimes.accelerating > popupInterval) {
                            this.createPopup('accelerating');
                            this.lastSeenTimes.accelerating = nowAcc;
                        }
                    }
                }
                // When on crosswalk and state is NOT car mode, always accelerate to clear
                if (state !== 0 && state !== undefined && !this.doubleSpeedActive) {
                    this.originalMaxSpeed = this.originalMaxSpeed || this.maxSpeed;
                    this.maxSpeed = this.originalMaxSpeed * 2;
                    this.doubleSpeedActive = true;
                }
                // If the light returns to Car mode (0), restore original speed
                if (this.doubleSpeedActive && state === 0) {
                    this.maxSpeed = this.originalMaxSpeed;
                    this.doubleSpeedActive = false;
                }
                // Record the current crosswalk state
                this.lastOnCrosswalkState = state;
            }
        } else {
            // Not on a crosswalk: restore speeds and reset crosswalk state
            if (this.doubleSpeedActive) {
                this.maxSpeed = this.originalMaxSpeed;
                this.doubleSpeedActive = false;
            }
            this.lastOnCrosswalkState = undefined;
        }

        // === Dropoff lane logic ===
        {
            // Reset dropoff state when entering a new road or lane
            if (this.lastDropoffRoad !== this.roadIndex || this.lastDropoffLane !== this.laneIndex) {
                this.dropoffScheduled = false;
                this.dropoffWaiting = false;
                this.dropoffStopT = null;
                this.dropoffWaitRemaining = 0;
                this.lastDropoffRoad = this.roadIndex;
                this.lastDropoffLane = this.laneIndex;
                // Reset pending checks and acceleration when changing lanes or roads
                this.pendingDropoffCheck = false;
                this.pendingDropoffTimer = 0;
                this.pendingMaxT = 1.0;
                this.dropoffAccelerating = false;
                this.dropoffAccelProgress = 0;
            }
            // Determine if current lane is marked as a dropoff lane
            let dropoffActive = false;
            if (typeof roads !== 'undefined' && roads && this.roadIndex != null) {
                const r = roads[this.roadIndex];
                if (r && r.dropoffLanes && r.dropoffLanes.length > this.laneIndex) {
                    dropoffActive = r.dropoffLanes[this.laneIndex];
                }
            }
            if (!dropoffActive) {
                // Clear any waiting or scheduling when not on a dropoff lane
                this.dropoffScheduled = false;
                this.dropoffWaiting = false;
                this.dropoffStopT = null;
                this.dropoffWaitRemaining = 0;
                // If we were stopped due to a dropoff, restore speed
                if (this.speed === 0) {
                    this.speed = this.maxSpeed;
                }
                // Also clear pending checks and acceleration when leaving dropoff lane
                this.pendingDropoffCheck = false;
                this.pendingDropoffTimer = 0;
                this.pendingMaxT = 1.0;
                this.dropoffAccelerating = false;
                this.dropoffAccelProgress = 0;
            } else {
                // If waiting at a dropoff, decrement timer and keep the vehicle stationary
                if (this.dropoffWaiting) {
                    this.dropoffWaitRemaining -= dt;
                    if (this.dropoffWaitRemaining <= 0) {
                        // Done waiting: clear wait state
                        this.dropoffWaiting = false;
                        this.dropoffWaitRemaining = 0;
                        // Clear the stop parameter so we don't immediately trigger another stop
                        this.dropoffStopT = null;
                        // Mark that we've already executed our drop‑off stop on this lane
                        this.dropoffScheduled = true;
                        // Begin acceleration from zero instead of instantly restoring speed
                        this.speed = 0;
                        this.dropoffAccelerating = true;
                        this.dropoffAccelProgress = 0;
                    } else {
                        // Still waiting; do not progress further in this update
                        return;
                    }
                }

                // Handle acceleration phase after waiting.  Gradually ramp up speed
                if (this.dropoffAccelerating) {
                    this.dropoffAccelProgress += dt / this.dropoffAccelDuration;
                    if (this.dropoffAccelProgress >= 1) {
                        this.dropoffAccelerating = false;
                        this.speed = this.maxSpeed;
                    } else {
                        this.speed = this.maxSpeed * this.dropoffAccelProgress;
                    }
                }

                // If no stop scheduled yet, determine whether to schedule based on vehicles ahead
                if (!this.dropoffScheduled) {
                    // Compute the furthest reachable parametric position (1.0 means lane end)
                    let maxT = 1.0;
                    if (typeof vehicles !== 'undefined' && vehicles) {
                        for (const other of vehicles) {
                            if (!other || other === this) continue;
                            if (other.roadIndex === this.roadIndex && other.laneIndex === this.laneIndex) {
                                if (other.t > this.t && other.t < maxT) {
                                    maxT = other.t;
                                }
                            }
                        }
                    }
                    // If already in a pending check, continue countdown and decide when timer expires
                    if (this.pendingDropoffCheck) {
                        this.pendingDropoffTimer -= dt;
                        if (this.pendingDropoffTimer <= 0) {
                            // Timer expired: re‑evaluate nearest vehicle ahead
                            let newMaxT = 1.0;
                            if (typeof vehicles !== 'undefined' && vehicles) {
                                for (const other of vehicles) {
                                    if (!other || other === this) continue;
                                    if (other.roadIndex === this.roadIndex && other.laneIndex === this.laneIndex) {
                                        if (other.t > this.t && other.t < newMaxT) {
                                            newMaxT = other.t;
                                        }
                                    }
                                }
                            }
                            // Determine if there is still a vehicle ahead.  If newMaxT is
                            // less than 0.999, we assume a vehicle is still occupying the lane
                            // ahead, so we schedule a stop just behind it.  Otherwise,
                            // there is no vehicle ahead and we stop at the end of the lane.
                            let stopT;
                            if (newMaxT < 0.999) {
                                // Still a vehicle ahead: stop behind it
                                stopT = Math.max(this.t, newMaxT - 0.01);
                            } else {
                                // No vehicle ahead: stop at lane end
                                stopT = 1.0;
                            }
                            // Clamp and schedule
                            this.dropoffStopT = Math.min(Math.max(stopT, this.t), 1.0);
                            this.dropoffScheduled = true;
                            // Clear pending state
                            this.pendingDropoffCheck = false;
                            this.pendingDropoffTimer = 0;
                            this.pendingMaxT = 1.0;
                            // Notify via popup that the vehicle intends to drop off
                            if (typeof this.createPopup === 'function') {
                                this.createPopup('dropping off...');
                            }
                        }
                    } else {
                        // Not currently pending a check.  Decide if we should wait before stopping when a vehicle is ahead.
                        if (maxT < 0.999) {
                            // There is a vehicle ahead; begin a pending check.  The
                            // duration of this check (in seconds) can be adjusted by
                            // modifying the value below (currently 1.0 seconds).  If
                            // the vehicle ahead does not leave the lane within this
                            // time, the car will stop behind it.  Otherwise it will
                            // proceed to the end of the lane.
                            this.pendingDropoffCheck = true;
                            this.pendingDropoffTimer = 1.0;
                            this.pendingMaxT = maxT;
                        } else {
                            // No vehicle ahead; stop at lane end
                            this.dropoffStopT = 1.0;
                            this.dropoffScheduled = true;
                            // Show popup
                            if (typeof this.createPopup === 'function') {
                                this.createPopup('dropping off...');
                            }
                        }
                    }
                }
                // If a stop has been scheduled, check if we reach the stop this update
                if (this.dropoffScheduled && this.dropoffStopT != null) {
                    const potentialT = this.t + (this.speed * dt) / this.laneLength;
                    if (potentialT >= this.dropoffStopT) {
                        // Move exactly to the stop position
                        this.t = this.dropoffStopT;
                        // Update world position
                        this.x = this.start.x + (this.end.x - this.start.x) * this.t;
                        this.y = this.start.y + (this.end.y - this.start.y) * this.t;
                        // If we have already performed our dropoff stop (should not happen), skip waiting
                        if (!this.dropoffWaiting) {
                            // Choose wait time uniformly between 1 and 5 seconds
                            this.dropoffWaiting = true;
                            this.dropoffWaitRemaining = 1 + Math.random() * 4;
                            // Stop movement
                            this.speed = 0;
                        }
                        return;
                    }
                }
            }
        }

        // === Lane change logic (overtaking) ===
        // If the vehicle has slowed down due to a slower vehicle ahead and
        // there is a parallel lane nearby (within two grid cells) that is
        // travelling in the same direction and currently free, the vehicle
        // will temporarily switch lanes to overtake.  This improved
        // implementation scans all roads and lanes, not just the same
        // road, to find a suitable adjacent lane.  Lane changes are
        // prevented while waiting or accelerating due to dropoff logic and
        // are throttled by a cooldown to avoid oscillation.
        {
            // Helper to compute distance from a point to a line segment
            function pointToSegDist(px, py, x1, y1, x2, y2) {
                const dx = x2 - x1;
                const dy = y2 - y1;
                const len2 = dx * dx + dy * dy;
                if (len2 < 1e-9) {
                    // Degenerate segment
                    return Math.hypot(px - x1, py - y1);
                }
                let t = ((px - x1) * dx + (py - y1) * dy) / len2;
                if (t < 0) t = 0;
                else if (t > 1) t = 1;
                const projX = x1 + t * dx;
                const projY = y1 + t * dy;
                return Math.hypot(px - projX, py - projY);
            }
            // Helper to project a point onto a segment and return the parametric t
            function projectT(px, py, x1, y1, x2, y2) {
                const dx = x2 - x1;
                const dy = y2 - y1;
                const len2 = dx * dx + dy * dy;
                if (len2 < 1e-9) return 0;
                let t = ((px - x1) * dx + (py - y1) * dy) / len2;
                return Math.max(0, Math.min(1, t));
            }
            // Decrement lane change cooldown
            if (this.laneChangeCooldownRemaining > 0) {
                this.laneChangeCooldownRemaining -= dt;
                if (this.laneChangeCooldownRemaining < 0) this.laneChangeCooldownRemaining = 0;
            }
            // Proceed only if not waiting/accelerating and cooldown expired
            if (!this.dropoffWaiting && !this.dropoffAccelerating && this.laneChangeCooldownRemaining <= 0) {
                // Consider lane change when significantly below max speed and
                // the vehicle has not already changed lanes.  Vehicles are
                // limited to one lane change for overtaking; once
                // hasChangedLane is true, skip scanning for adjacent lanes.
                if (!this.hasChangedLane && this.speed < this.maxSpeed * 0.8) {
                    // Determine current lane direction
                    const curDX = this.end.x - this.start.x;
                    const curDY = this.end.y - this.start.y;
                    const curLen = Math.hypot(curDX, curDY);
                    if (curLen > 1e-6) {
                        const curDirX = curDX / curLen;
                        const curDirY = curDY / curLen;
                        // Determine threshold distance for adjacency (two grid cells)
                        let adjThresh = 200; // default if grid size unknown (5 * 40)
                        if (typeof gridManager !== 'undefined' && gridManager && typeof gridManager.cellSize === 'number') {
                            adjThresh = gridManager.cellSize * 5;
                        }
                        let bestCandidate = null;
                        let bestDist = Infinity;
                        // Scan all roads and lanes
                        if (typeof roads !== 'undefined' && Array.isArray(roads)) {
                            for (let ri = 0; ri < roads.length; ri++) {
                                const road = roads[ri];
                                if (!road || !road.nodes) continue;
                                // Determine number of lanes on this road
                                const laneCount = road.isVehiclePath ? 1 : 2;
                                for (let li = 0; li < laneCount; li++) {
                                    // Skip current lane
                                    if (ri === this.roadIndex && li === this.laneIndex) continue;
                                    // Determine lane start and end points
                                    let ls, le;
                                    if (road.isVehiclePath) {
                                        // Vehicle path uses node index 1 for its single lane
                                        if (!road.nodes[1]) continue;
                                        ls = road.nodes[1].start;
                                        le = road.nodes[1].end;
                                    } else {
                                        // For roads: lane 0 -> nodes[1], lane 1 -> nodes[3]
                                        const nodeIdx = li === 0 ? 1 : 3;
                                        if (!road.nodes[nodeIdx]) continue;
                                        ls = road.nodes[nodeIdx].start;
                                        le = road.nodes[nodeIdx].end;
                                    }
                                    // Compute lane direction
                                    const candDX = le.x - ls.x;
                                    const candDY = le.y - ls.y;
                                    const candLen = Math.hypot(candDX, candDY);
                                    if (candLen < 1e-6) continue;
                                    const candDirX = candDX / candLen;
                                    const candDirY = candDY / candLen;
                                    // Orientation check: same direction (dot positive and near 1)
                                    const dot = candDirX * curDirX + candDirY * curDirY;
                                    if (dot < 0.95) continue;
                                    // Compute lateral distance from current vehicle position to candidate lane
                                    const dist = pointToSegDist(this.x, this.y, ls.x, ls.y, le.x, le.y);
                                    if (dist > adjThresh) continue;
                                    // Project vehicle position onto candidate lane to get parametric t
                                    const candT = projectT(this.x, this.y, ls.x, ls.y, le.x, le.y);
                                    // Skip lanes where the projected parametric position lies significantly
                                    // behind our current progress along the lane.  Without this
                                    // check, cars may drift backwards into lanes that are adjacent
                                    // but behind them.  Use a small tolerance to allow minor
                                    // offsets due to lane curvature or measurement error.
                                    if (typeof this.t === 'number' && candT < this.t - 0.0) {
                                        continue;
                                    }
                                    // Determine if candidate lane is empty around this t
                                    let laneEmpty = true;
                                    if (typeof vehicles !== 'undefined' && vehicles) {
                                        for (const other of vehicles) {
                                            if (!other || other === this) continue;
                                            if (other.roadIndex === ri && other.laneIndex === li) {
                                                // Compare parametric t of other vehicle on this lane
                                                // Use other.t if road matches; else project
                                                let otherT = other.t;
                                                if (other.roadIndex !== ri) {
                                                    // Different road: project position
                                                    otherT = projectT(other.x, other.y, ls.x, ls.y, le.x, le.y);
                                                }
                                                if (Math.abs(otherT - candT) < 0.2) {
                                                    laneEmpty = false;
                                                    break;
                                                }
                                            }
                                        }
                                    }
                                    if (!laneEmpty) continue;
                                    // Candidate qualifies; choose the closest laterally
                                    if (dist < bestDist) {
                                        bestDist = dist;
                                        bestCandidate = { roadIndex: ri, laneIndex: li, start: ls, end: le, candT: candT };
                                    }
                                }
                            }
                        }
                        if (bestCandidate) {
                            // Decide probabilistically whether to initiate a lane change.
                            // Each vehicle has a laneChangeProbability (0–1).  Only if the
                            // random draw is less than this value do we proceed.  This
                            // introduces variety into driver behaviour.  When the car
                            // declines to change lanes, impose a brief cooldown so that
                            // it does not immediately reconsider on the next update.
                            const prob = (typeof this.laneChangeProbability === 'number') ? this.laneChangeProbability : 0.9;
                            if (Math.random() < prob) {
                                // Schedule a gradual lane change to the best candidate.
                                this.laneChanging = true;
                                this.laneChangeProgress = 0;
                                this.laneChangeDuration = 1.0; // seconds to complete change
                                this.targetRoadIndex = bestCandidate.roadIndex;
                                this.targetLaneIndex = bestCandidate.laneIndex;
                                this.targetStart = { x: bestCandidate.start.x, y: bestCandidate.start.y };
                                this.targetEnd = { x: bestCandidate.end.x, y: bestCandidate.end.y };
                                // Align to the projected position on the target lane and cache its length
                                this.targetT = Math.max(0, Math.min(1, bestCandidate.candT));
                                this.targetLaneLength = Math.hypot(
                                this.targetEnd.x - this.targetStart.x,
                                this.targetEnd.y - this.targetStart.y
                                );
                                // Compute lane directions for smooth rotation.  We store
                                // the direction of the current lane and the target
                                // lane so that update() can blend them during the
                                // manoeuvre.
                                {
                                    const odx = this.end.x - this.start.x;
                                    const ody = this.end.y - this.start.y;
                                    const olen = Math.hypot(odx, ody);
                                    if (olen > 1e-6) {
                                        this.laneChangeOrigDirX = odx / olen;
                                        this.laneChangeOrigDirY = ody / olen;
                                    } else {
                                        this.laneChangeOrigDirX = this.dirX;
                                        this.laneChangeOrigDirY = this.dirY;
                                    }
                                    const tdx = bestCandidate.end.x - bestCandidate.start.x;
                                    const tdy = bestCandidate.end.y - bestCandidate.start.y;
                                    const tlen = Math.hypot(tdx, tdy);
                                    if (tlen > 1e-6) {
                                        this.laneChangeTargetDirX = tdx / tlen;
                                        this.laneChangeTargetDirY = tdy / tlen;
                                    } else {
                                        this.laneChangeTargetDirX = this.dirX;
                                        this.laneChangeTargetDirY = this.dirY;
                                    }
                                }
                                // Avoid repeated lane change attempts during the change
                                this.laneChangeCooldownRemaining = 2.0;
                                // Cancel any dropoff scheduling or waiting so the
                                // vehicle can smoothly complete the manoeuvre
                                this.dropoffScheduled = false;
                                this.dropoffWaiting = false;
                                this.dropoffStopT = null;
                                this.dropoffWaitRemaining = 0;
                                this.pendingDropoffCheck = false;
                                this.pendingDropoffTimer = 0;
                                this.pendingMaxT = 1.0;
                                this.dropoffAccelerating = false;
                                this.dropoffAccelerateTimer = 0;
                            } else {
                                // Do not change lanes this time; wait briefly before
                                // considering another lane change to avoid rapid oscillation.
                                this.laneChangeCooldownRemaining = 1.0;
                            }
                        }
                    }
                }
            }
        }

        // Determine detection range based on car vision slider
        const range = this.getSightRange();
        // Update the vehicle's visionRange property so that any legacy
        // code using this field is consistent with the new slider.
        this.visionRange = range;

        // Compute lane half width used for lateral filtering when searching
        // for obstacles.  Allow a bit of margin beyond the vehicle width.
        const laneHalfWidth = this.width * 0.75;

        // Track the nearest agent clearance, car clearance and crosswalk
        // stopping distance ahead of this vehicle.  Clearances are
        // measured from the front of the vehicle to the object.  A
        // positive clearance means there is space ahead; negative or
        // zero clearance means the object overlaps or we need to stop
        // immediately.
        let nearestAgentClearance = Infinity;
        let nearestCarClearance = Infinity;
        let crosswalkStopDist = Infinity;
        let crosswalkState = undefined;

        // Determine grid cell size for agent solid footprint calculation
        let cellSize = 40;
        if (typeof gridManager !== 'undefined' && gridManager && typeof gridManager.cellSize === 'number') {
            cellSize = gridManager.cellSize;
        }

        // === Search agents for obstacles ===
        if (typeof agents !== 'undefined' && Array.isArray(agents)) {
            for (const agent of agents) {
                // Skip if undefined
                if (!agent) continue;
                // Agents occupy a solid radius (approx 3× grid cell)
                const solidRadius = 1.5 * cellSize;
                const dx = agent.x - this.x;
                const dy = agent.y - this.y;
                // Project onto lane direction to measure distance ahead
                const along = dx * this.dirX + dy * this.dirY;
                if (along <= 0 || along > range) continue;
                // Compute perpendicular distance to lane
                const cross = Math.abs(dx * (-this.dirY) + dy * this.dirX);
                // Only consider agents close laterally
                if (cross <= laneHalfWidth + solidRadius) {
                    // Compute clearance from front of this vehicle
                    const clearance = along - (this.length / 2);
                    if (clearance < nearestAgentClearance) {
                        nearestAgentClearance = clearance;
                    }
                }
            }
        }

        // === Search other vehicles for obstacles (Scenario 2) ===
        if (typeof vehicles !== 'undefined' && Array.isArray(vehicles)) {
            for (const other of vehicles) {
                if (!other || other === this) continue;
                // Relative vector to the other vehicle
                const dx = other.x - this.x;
                const dy = other.y - this.y;
                // Project onto lane direction to measure how far ahead the other car is
                const along = dx * this.dirX + dy * this.dirY;
                // Only consider cars ahead of us; do not limit by vision range so that
                // following behaviour is independent of the car vision slider.
                if (along <= 0) continue;
                // Compute perpendicular distance to lane to ensure the other car is in the same lane
                const cross = Math.abs(dx * (-this.dirY) + dy * this.dirX);
                const threshold = laneHalfWidth + other.width;
                if (cross <= threshold) {
                    // Clearance (gap) from the front of this vehicle to the rear of the
                    // other vehicle.  We subtract half lengths from both vehicles to
                    // convert centre distance into front/rear gap.
                    const gap = along - (this.length / 2) - (other.length / 2);
                    if (gap < nearestCarClearance) {
                        nearestCarClearance = gap;
                    }
                }
            }
        }

        // === Search for crosswalks ahead (Scenario 1) ===
        if (typeof crosswalks !== 'undefined' && Array.isArray(crosswalks) && typeof this.roadIndex === 'number' && this.roadIndex >= 0) {
            const road = roads && roads[this.roadIndex];
            if (road && road.start && road.end) {
                for (let cwIndex = 0; cwIndex < crosswalks.length; cwIndex++) {
                    const cw = crosswalks[cwIndex];
                    if (!cw || cw.roadIndex !== this.roadIndex) continue;
                    // Skip if state is undefined or allows cars to pass (0)
                    if (cw.state === undefined || cw.state === 0) continue;
                    // If we are currently on a crosswalk, ignore crosswalks ahead.
                    if (this.onCrosswalk) continue;
                    // Determine distance along lane to crosswalk centre
                    let deltaT = cw.t - this.t;
                    if (deltaT < 0) deltaT += 1;
                    const distAlong = deltaT * this.laneLength;
                    // Consider crosswalk only if it is within vision range
                    if (distAlong > 0 && distAlong <= range) {
                        // Compute distance at which we should stop: subtract
                        // the vehicle length so that the front of the
                        // vehicle stops before entering, and subtract a
                        // stop offset to halt a bit earlier.
                        // Compute the stopping distance to the crosswalk by
                        // subtracting half of the vehicle length instead of the full
                        // length.  This yields the distance from the front of
                        // the vehicle to the crosswalk.  Also subtract the
                        // crosswalkStopOffset to halt a bit earlier.
                        const stopDist = distAlong - (this.length / 2) - this.crosswalkStopOffset;
                        // Consider this crosswalk regardless of whether the stopping distance
                        // is positive or negative.  Negative stopDist values mean the
                        // vehicle is within the stop offset and should already be stopped.
                        if (stopDist < crosswalkStopDist) {
                            crosswalkStopDist = stopDist;
                            crosswalkState = cw.state;
                        }
                    }
                }
            }
        }

        // === Search for VP crosswalks and traffic lights ahead (for vehicle paths) ===
        if (typeof window !== 'undefined' && 
            typeof this.roadIndex === 'number' && this.roadIndex >= 0 && 
            roads && roads[this.roadIndex] && roads[this.roadIndex].isVehiclePath) {
            
            const road = roads[this.roadIndex];
            const sx = road.start.x;
            const sy = road.start.y;
            const ex = road.end.x;
            const ey = road.end.y;
            const roadLen = Math.hypot(ex - sx, ey - sy);
            const ux = (ex - sx) / roadLen;
            const uy = (ey - sy) / roadLen;
            
            // Check VP crosswalks
            if (window.vehiclePathCrosswalks && Array.isArray(window.vehiclePathCrosswalks)) {
                for (const vpCw of window.vehiclePathCrosswalks) {
                    if (!vpCw) continue;
                    // Skip if state allows cars to pass (0 or undefined)
                    if (vpCw.state === undefined || vpCw.state === 0) continue;
                    // If already on crosswalk, allow car to continue through
                    if (this.onCrosswalk) continue;
                    
                    // IMPORTANT: Only affect vehicles on linked vehicle paths
                    // Check both the new array format and legacy single index
                    let isLinked = false;
                    if (vpCw.linkedVehiclePathIndices && Array.isArray(vpCw.linkedVehiclePathIndices)) {
                        isLinked = vpCw.linkedVehiclePathIndices.includes(this.roadIndex);
                    } else if (vpCw.linkedVehiclePathIndex !== undefined) {
                        isLinked = (vpCw.linkedVehiclePathIndex === this.roadIndex);
                    }
                    if (!isLinked) continue;
                    
                    // Calculate distance from vehicle to VP crosswalk
                    const dx = vpCw.x - this.x;
                    const dy = vpCw.y - this.y;
                    const distAlong = dx * this.dirX + dy * this.dirY;
                    
                    // Only consider crosswalks ahead and within range
                    if (distAlong > 0 && distAlong <= range) {
                        const stopDist = distAlong - (this.length / 2) - this.crosswalkStopOffset;
                        if (stopDist < crosswalkStopDist) {
                            crosswalkStopDist = stopDist;
                            crosswalkState = vpCw.state;
                        }
                    }
                }
            }
            
            // Check VP traffic lights - ONLY those linked to this vehicle's path
            if (window.vpTrafficLights && Array.isArray(window.vpTrafficLights)) {
                for (const tl of window.vpTrafficLights) {
                    if (!tl) continue;
                    // Skip if state allows cars to pass (0)
                    if (tl.state === 0) continue;
                    // If already on crosswalk, allow car to continue through
                    if (this.onCrosswalk) continue;
                    
                    // IMPORTANT: Only affect vehicles on linked vehicle paths
                    // Check both the new array format and legacy single index
                    let isLinked = false;
                    if (tl.linkedVehiclePathIndices && Array.isArray(tl.linkedVehiclePathIndices)) {
                        isLinked = tl.linkedVehiclePathIndices.includes(this.roadIndex);
                    } else if (tl.linkedVehiclePathIndex !== undefined) {
                        isLinked = (tl.linkedVehiclePathIndex === this.roadIndex);
                    }
                    if (!isLinked) continue;
                    
                    // Calculate distance from vehicle to traffic light
                    const dx = tl.x - this.x;
                    const dy = tl.y - this.y;
                    const distAlong = dx * this.dirX + dy * this.dirY;
                    
                    // Only consider traffic lights ahead and within range
                    if (distAlong > 0 && distAlong <= range) {
                        // Stop at the linked crosswalk position, not the traffic light position
                        let effectiveStopX = tl.x;
                        let effectiveStopY = tl.y;
                        if (tl.linkedCrosswalkX !== null && tl.linkedCrosswalkY !== null) {
                            effectiveStopX = tl.linkedCrosswalkX;
                            effectiveStopY = tl.linkedCrosswalkY;
                        }
                        const dxStop = effectiveStopX - this.x;
                        const dyStop = effectiveStopY - this.y;
                        const distAlongStop = dxStop * this.dirX + dyStop * this.dirY;
                        
                        if (distAlongStop > 0) {
                            const stopDist = distAlongStop - (this.length / 2) - this.crosswalkStopOffset;
                            if (stopDist < crosswalkStopDist) {
                                crosswalkStopDist = stopDist;
                                crosswalkState = tl.state;
                            }
                        }
                    }
                }
            }
        }

        // === Determine which obstacle is first ===
        // In order of precedence, we compare the raw clearance values
        // before adjusting for following distance or negative clamping.
        // crosswalkStopDist refers to the stopping distance relative
        // to the crosswalk; nearestCarClearance is the clearance to the
        // next vehicle; nearestAgentClearance is the clearance to the
        // nearest agent.
        let controllingType = null;
        let controllingRawDist = Infinity;
        if (nearestAgentClearance < controllingRawDist) {
            controllingRawDist = nearestAgentClearance;
            controllingType = 'agent';
        }
        if (nearestCarClearance < controllingRawDist) {
            controllingRawDist = nearestCarClearance;
            controllingType = 'car';
        }
        // Consider a crosswalk as the controlling obstacle only when we are
        // not currently on one.  If on a crosswalk, ignore upcoming
        // crosswalks.  Also only apply when the computed stop distance is
        // less than the current controlling distance.
        if (!this.onCrosswalk && crosswalkStopDist < controllingRawDist) {
            controllingRawDist = crosswalkStopDist;
            controllingType = 'crosswalk';
        }

        // === Dynamic deceleration logic ===
        // Replace the simple slow/stop threshold behaviour with a physics‑based
        // deceleration that stops the vehicle exactly at the controlling
        // distance.  We compute the required deceleration a = v^2/(2*d).
        // When d <= 0 we stop immediately.  Otherwise we reduce the
        // speed by a*dt.  When no obstacle is present (controllingType
        // undefined), we accelerate toward the current maxSpeed.
        const oldSpeed = this.speed;
        let newSpeed = this.speed;
        let d = Infinity;
        if (controllingType === 'car') {
            // Distance to next car minus desired gap
            d = nearestCarClearance - this.fixedDistance;
        } else if (controllingType === 'crosswalk') {
            d = crosswalkStopDist;
        } else if (controllingType === 'agent') {
            d = nearestAgentClearance;
        }
        if (controllingType) {
            if (!isFinite(d) || d <= 0) {
                // No room: stop immediately
                newSpeed = 0;
            } else {
                // Compute the ideal deceleration needed to stop within distance d
                const requiredDecel = (this.speed * this.speed) / (2 * d);
                let actualDecel;
                // For crosswalks, start decelerating much earlier (at 2% of max decel)
                // This ensures smooth gradual stopping rather than abrupt braking
                const decelThreshold = (controllingType === 'crosswalk') ? 0.02 : 0.1;
                // If the required decel exceeds our maximum capability, decelerate at max
                if (requiredDecel > this.decel) {
                    actualDecel = this.decel;
                } else if (requiredDecel > this.decel * decelThreshold) {
                    // Start decelerating when required decel exceeds threshold
                    actualDecel = requiredDecel;
                } else {
                    // Too far away; maintain speed (do not decelerate)
                    actualDecel = 0;
                }
                if (actualDecel > 0) {
                    // Apply deceleration
                    newSpeed = this.speed - actualDecel * dt;
                } else {
                    // When far from the obstacle, allow acceleration toward max speed
                    if (this.speed < this.maxSpeed) {
                        newSpeed = Math.min(this.speed + this.accel * dt, this.maxSpeed);
                    } else {
                        newSpeed = this.speed;
                    }
                }
                if (newSpeed < 0) newSpeed = 0;
                if (newSpeed > this.maxSpeed) newSpeed = this.maxSpeed;
            }
        } else {
            // No obstacle: accelerate toward max speed
            if (this.speed < this.maxSpeed) {
                newSpeed = Math.min(this.speed + this.accel * dt, this.maxSpeed);
            }
        }
        this.speed = newSpeed;

        // Determine whether we are following a car based on the controlling type.
        this.followingCar = (controllingType === 'car');

        // Generate acceleration/deceleration popups when following a car.  We
        // trigger a popup when the speed changes significantly (greater than
        // speedThreshold) and enough time has elapsed since the last speed
        // popup.  Using a single timestamp (lastSpeedPopup) prevents both
        // acceleration and deceleration messages from appearing in quick
        // succession when the vehicle alternately speeds up and slows down.
        const speedThreshold = 0.1;
        const now = Date.now();
        const popupInterval = 1000;
        if (this.followingCar) {
            const speedDiff = this.speed - oldSpeed;
            if (Math.abs(speedDiff) > speedThreshold && now - this.lastSpeedPopup > popupInterval) {
                if (speedDiff < 0) {
                    this.createPopup('decelerating');
                } else {
                    this.createPopup('accelerating');
                }
                this.lastSpeedPopup = now;
            }
        }

        // Update parametric position along the lane
        const travel = this.speed * dt;
        this.t += travel / this.laneLength;
        // Keep the target-lane parameter advancing at the correct rate during a lane change
        if (this.laneChanging && typeof this.targetT === 'number' && this.targetLaneLength > 1e-6) {
            this.targetT += travel / this.targetLaneLength;
            if (this.targetT > 1) this.targetT = 1;
            if (this.targetT < 0) this.targetT = 0;
        }
        if (this.t >= 1) {
            // When we reach or exceed the end of this lane, attempt to
            // continue onto a connected road if one exists.  Otherwise
            // mark this vehicle as finished so it can be removed.
            if (typeof roads !== 'undefined' && Array.isArray(roads) && typeof this.roadIndex === 'number' && this.roadIndex >= 0) {
                const curRoad = roads[this.roadIndex];
            if (curRoad && curRoad.nextRoad) {
                    const nextRoad = curRoad.nextRoad;
                    // Determine the lane index for the next road.  By
                    // default we keep the same lane index when
                    // transitioning to a chained road.  However, if
                    // curRoad specifies a mergeLaneIndex (set when
                    // this path should merge into a particular lane on
                    // the next road), override the lane index.
                    let nextLaneIndex = this.laneIndex;
                    if (curRoad.mergeLaneIndex !== undefined && curRoad.mergeLaneIndex !== null) {
                        nextLaneIndex = curRoad.mergeLaneIndex;
                    }
                    // Map lane index (0 or 1) to node index on the road (1 or 3)
                    const nextNodeIdx = (nextLaneIndex === 0 ? 1 : 3);
                    // Update start to current end (intersection point)
                    this.start = { x: this.end.x, y: this.end.y };
                    // Update end to the next road's lane end
                    const nextNode = nextRoad.nodes && nextRoad.nodes[nextNodeIdx];
                    if (nextNode) {
                        this.end = { x: nextNode.end.x, y: nextNode.end.y };
                    } else {
                        // If next node missing, terminate this vehicle
                        this.finished = true;
                        return;
                    }
                    
                    // Update lane length and calculate new direction
                    const ndx = this.end.x - this.start.x;
                    const ndy = this.end.y - this.start.y;
                    this.laneLength = Math.hypot(ndx, ndy);
                    
                    // Update direction immediately (no smooth turning)
                    if (this.laneLength < 1e-6) {
                        this.dirX = 0;
                        this.dirY = 0;
                    } else {
                        this.dirX = ndx / this.laneLength;
                        this.dirY = ndy / this.laneLength;
                    }
                    
                    // Reset parametric position and update road index
                    this.t = 0;
                    // Update road index to the next road's index
                    const idx = roads.indexOf(nextRoad);
                    this.roadIndex = idx;
                    // Update our lane index to the chosen lane for the next road
                    this.laneIndex = nextLaneIndex;
                } else {
                    // No connected road: mark finished
                    this.finished = true;
                    return;
                }
            } else {
                // Unknown road: mark finished
                this.finished = true;
                return;
            }
        }
        if (this.t < 0) this.t = 0;
        // Update world position.  When a lane change is in progress,
        // interpolate between the current lane and the target lane
        // based on laneChangeProgress.  Otherwise, follow the
        // current lane normally.
        if (this.laneChanging) {
            // Ensure a valid duration
            if (!this.laneChangeDuration || this.laneChangeDuration <= 0) {
                this.laneChangeDuration = 1.0;
            }
            // Advance progress
            this.laneChangeProgress += dt / this.laneChangeDuration;
            if (this.laneChangeProgress > 1) this.laneChangeProgress = 1;
            // Compute positions on the current and target lanes
            const curX = this.start.x + (this.end.x - this.start.x) * this.t;
            const curY = this.start.y + (this.end.y - this.start.y) * this.t;
            let targX = curX;
            let targY = curY;
            if (this.targetStart && this.targetEnd) {
                targX = this.targetStart.x + (this.targetEnd.x - this.targetStart.x) * this.t;
                targY = this.targetStart.y + (this.targetEnd.y - this.targetStart.y) * this.t;
            }
            // Use target-lane param (targetT) instead of current-lane t when sampling the target lane
            const tForTarget = (typeof this.targetT === 'number') ? this.targetT : this.t;
            if (this.targetStart && this.targetEnd) {
                targX = this.targetStart.x + (this.targetEnd.x - this.targetStart.x) * tForTarget;
                targY = this.targetStart.y + (this.targetEnd.y - this.targetStart.y) * tForTarget;
            }
            // Use a smoothstep easing function to avoid sharp turns when
            // interpolating between lanes.  This function (3p^2 - 2p^3)
            // produces zero derivatives at 0 and 1, resulting in a smooth
            // lateral drift rather than a sudden change in direction.
            const p = this.laneChangeProgress;
            const easedP = p * p * (3 - 2 * p);
            const newX = curX * (1 - easedP) + targX * easedP;
            const newY = curY * (1 - easedP) + targY * easedP;
            // Update orientation based on the movement vector between
            // successive positions.  Using the actual motion avoids
            // overshooting or rotating backward when the lateral drift is
            // slow.  The computed direction is normalised only when
            // movement length is significant.
            {
                const dX = newX - this.x;
                const dY = newY - this.y;
                const dLen = Math.hypot(dX, dY);
                if (dLen > 1e-6) {
                    this.dirX = dX / dLen;
                    this.dirY = dY / dLen;
                }
            }
            // Update position
            this.x = newX;
            this.y = newY;
            // Finalise lane change when complete
            if (this.laneChangeProgress >= 1) {
                this.laneChanging = false;
                this.laneChangeProgress = 0;
                // Apply target lane indices and geometry
                if (typeof this.targetRoadIndex === 'number') {
                    this.roadIndex = this.targetRoadIndex;
                }
                if (typeof this.targetLaneIndex === 'number') {
                    this.laneIndex = this.targetLaneIndex;
                }
                if (this.targetStart && this.targetEnd) {
                    this.start = { x: this.targetStart.x, y: this.targetStart.y };
                    this.end = { x: this.targetEnd.x, y: this.targetEnd.y };
                    const ndx = this.end.x - this.start.x;
                    const ndy = this.end.y - this.start.y;
                    const newLen = Math.hypot(ndx, ndy);
                    this.laneLength = newLen;
                    if (newLen < 1e-6) {
                        this.dirX = 0;
                        this.dirY = 0;
                    } else {
                        this.dirX = ndx / newLen;
                        this.dirY = ndy / newLen;
                    }
                }
                // Snap our lane parameter to the one we followed on the target lane
                if (typeof this.targetT === 'number') {
                    this.t = Math.max(0, Math.min(1, this.targetT));
                }
                // Clear target lane param cache
                this.targetT = null;
                this.targetLaneLength = 0;
                // Clear target fields
                this.targetStart = null;
                this.targetEnd = null;
                this.targetRoadIndex = null;
                this.targetLaneIndex = null;

                // Clear stored lane directions now that the change is complete.
                this.laneChangeOrigDirX = this.dirX;
                this.laneChangeOrigDirY = this.dirY;
                this.laneChangeTargetDirX = this.dirX;
                this.laneChangeTargetDirY = this.dirY;

                // Mark that this vehicle has completed its one and only
                // lane change.  No further overtaking attempts will be made.
                this.hasChangedLane = true;
            }
        } else {
            this.x = this.start.x + this.t * (this.end.x - this.start.x);
            this.y = this.start.y + this.t * (this.end.y - this.start.y);
        }

        // === Branch handling ===
        // Before processing crosswalks or other events, check whether
        // this vehicle should branch onto a new path.  Branches are
        // recorded on the current road's branches array and specify
        // the grid cell at which branching is permitted.  When the
        // vehicle enters such a cell, it has a chance to turn onto
        // the associated path.  After branching, the vehicle will
        // follow the new path from its start to end.
        if (typeof roads !== 'undefined' && Array.isArray(roads) && typeof this.roadIndex === 'number' && this.roadIndex >= 0) {
            const curRoad = roads[this.roadIndex];
            if (curRoad && curRoad.branches && Array.isArray(curRoad.branches) && curRoad.branches.length > 0) {
                // Determine the vehicle's current grid cell
                let cell = null;
                if (typeof gridManager !== 'undefined' && gridManager && typeof gridManager.worldToGrid === 'function') {
                    cell = gridManager.worldToGrid(this.x, this.y);
                }
                // Fallback to approximate grid cell using cell size 40 if gridManager is unavailable
                if (!cell) {
                    const cs = (typeof gridManager !== 'undefined' && gridManager && typeof gridManager.cellSize === 'number') ? gridManager.cellSize : 40;
                    cell = { x: Math.floor(this.x / cs), y: Math.floor(this.y / cs) };
                }
                if (cell) {
                    // Reset branch decision when entering a new cell or road
                    if (!this.currentBranchCell || this.currentBranchCell.road !== this.roadIndex || this.currentBranchCell.x !== cell.x || this.currentBranchCell.y !== cell.y) {
                        this.branchDecision = undefined;
                        this.currentBranchCell = { road: this.roadIndex, x: cell.x, y: cell.y };
                    }
                    // Identify all branch options originating from this cell
                    const cellBranches = [];
                    for (const br of curRoad.branches) {
                        if (!br || !br.cell || !br.path) continue;
                        if (cell.x === br.cell.x && cell.y === br.cell.y) {
                            cellBranches.push(br);
                        }
                    }
                    if (cellBranches.length > 0) {
                        // Decide once which option to take.  Options are: continue straight (index 0)
                        // or branch onto one of the cellBranches (index 1..n).  We store the chosen
                        // option in this.branchDecision as an integer where 0 means straight and
                        // 1..n correspond to the branch index in cellBranches.
                        if (this.branchDecision === undefined) {
                            const nOpts = cellBranches.length + 1;
                            const choice = Math.floor(Math.random() * nOpts);
                            this.branchDecision = choice; // 0..n
                        }
                        const decision = this.branchDecision;
                        if (decision !== undefined && decision !== null) {
                            if (decision === 0) {
                                // Continue straight.  Do nothing special but avoid redeciding in this cell
                            } else {
                                // Take the chosen branch
                                const brIdx = decision - 1;
                                const chosenBranch = cellBranches[brIdx];
                                if (chosenBranch && chosenBranch.path) {
                                    const newPath = chosenBranch.path;
                                    // Branching onto a vehicle path (single lane)
                                    if (newPath.isVehiclePath) {
                                        const newNode = newPath.nodes && newPath.nodes[1];
                                        if (newNode && newNode.start && newNode.end) {
                                            // Update start/end positions for the vehicle
                                            this.start = { x: newNode.start.x, y: newNode.start.y };
                                            this.end = { x: newNode.end.x, y: newNode.end.y };
                                            // Update lane length and calculate new direction
                                            const ndx = this.end.x - this.start.x;
                                            const ndy = this.end.y - this.start.y;
                                            this.laneLength = Math.hypot(ndx, ndy);
                                            
                                            // Update direction immediately (no smooth turning)
                                            if (this.laneLength < 1e-6) {
                                                this.dirX = 0;
                                                this.dirY = 0;
                                            } else {
                                                this.dirX = ndx / this.laneLength;
                                                this.dirY = ndy / this.laneLength;
                                            }
                                            
                                            // Reset parametric position along the new lane
                                            this.t = 0;
                                            // Update road index to the new path
                                            const idx = roads.indexOf(newPath);
                                            this.roadIndex = idx;
                                            // Vehicle paths have only one lane
                                            this.laneIndex = 0;
                                            // Resize the vehicle based on the branch path's lane width
                                            const laneHalf = (typeof newPath.halfWidth === 'number' ? newPath.halfWidth : 20) / 2;
                                            this.width = laneHalf * 1.6;
                                            this.length = laneHalf * 4.0;
                                        }
                                    } else {
                                        // Branching onto a physical road.  Use the lane index stored on the
                                        // branch object to select which lane of the new road to join.
                                        // Lane indices on roads: 0 → nodes[1] (right-hand lane), 1 → nodes[3] (left-hand lane).
                                        const laneIdx = (typeof chosenBranch.lane === 'number' ? chosenBranch.lane : 0);
                                        const laneNodeIndex = (laneIdx === 0 ? 1 : 3);
                                        const newNode = newPath.nodes && newPath.nodes[laneNodeIndex];
                                        if (newNode && newNode.start && newNode.end) {
                                            // Update start/end positions for the vehicle
                                            this.start = { x: newNode.start.x, y: newNode.start.y };
                                            this.end = { x: newNode.end.x, y: newNode.end.y };
                                            // Update lane length and calculate new direction
                                            const ndx = this.end.x - this.start.x;
                                            const ndy = this.end.y - this.start.y;
                                            this.laneLength = Math.hypot(ndx, ndy);
                                            
                                            // Update direction immediately (no smooth turning)
                                            if (this.laneLength < 1e-6) {
                                                this.dirX = 0;
                                                this.dirY = 0;
                                            } else {
                                                this.dirX = ndx / this.laneLength;
                                                this.dirY = ndy / this.laneLength;
                                            }
                                            
                                            // Reset parametric position along the new lane
                                            this.t = 0;
                                            // Update road index to the new road
                                            const newIdx = roads.indexOf(newPath);
                                            this.roadIndex = newIdx;
                                            // Update lane index to the chosen lane
                                            this.laneIndex = laneIdx;
                                            // Resize the vehicle based on the new road's lane width.  For
                                            // physical roads, lane width is half of the laneOffset (halfWidth/2).
                                            const laneHalf = (typeof newPath.laneOffset === 'number' ? newPath.laneOffset : ((typeof newPath.halfWidth === 'number' ? newPath.halfWidth : 20) / 2));
                                            this.width = laneHalf * 1.6;
                                            this.length = laneHalf * 4.0;
                                        }
                                    }
                                }
                            }
                        }
                        // If we branched or continued, clear branch decision after leaving the cell.
                        // We reset branchDecision and currentBranchCell here so that the next time we
                        // encounter a branch cell we will redecide.  Without clearing it here,
                        // the vehicle might reuse the same decision when revisiting the same cell
                        // on the new road (rare but possible in loops).
                        // Note: we defer clearing until after the cell is left by resetting when
                        // currentBranchCell changes; thus nothing to do here.
                    }
                }
            }
        }

        // Update on‑crosswalk status after moving.  This will create
        // popups for entering or leaving a crosswalk.  We avoid
        // creating popups during the initial spawn frame by calling
        // updateCrosswalkStatus with silent=false.
        this.updateCrosswalkStatus(false);

        // Record last speed for the next frame
        this.lastSpeed = this.speed;

        // Update the angle property from dirX/dirY for minimap rendering.
        // The minimap uses vehicle.angle if set, otherwise it calculates
        // from start/end which would snap instantly on lane changes.
        this.angle = Math.atan2(this.dirY, this.dirX);
    }
    draw(ctx) {
        // Skip drawing if lane is degenerate
        if (this.laneLength < 1e-6) return;
        const angle = Math.atan2(this.dirY, this.dirX);
        const cos = Math.cos(angle);
        const sin = Math.sin(angle);
        const halfL = this.length / 2;
        const halfW = this.width / 2;
        // Compute corner offsets
        const front = halfL;
        const back = -halfL;
        // Four corners relative to centre
        const corners = [
            { x: back, y: -halfW },
            { x: front, y: -halfW },
            { x: front, y: halfW },
            { x: back, y: halfW }
        ];
        // Transform and draw
        ctx.save();
        ctx.fillStyle = this.color;
        ctx.beginPath();
        for (let i = 0; i < corners.length; i++) {
            const cx = this.x + corners[i].x * cos - corners[i].y * sin;
            const cy = this.y + corners[i].x * sin + corners[i].y * cos;
            if (i === 0) {
                ctx.moveTo(cx, cy);
            } else {
                ctx.lineTo(cx, cy);
            }
        }
        ctx.closePath();
        ctx.fill();
        ctx.restore();

        // Optionally draw the vehicle's vision cone if enabled.  This
        // mirrors the agent vision rendering but uses the car vision
        // parameters.  The cone is drawn semi‑transparent for visual
        // clarity.  We ignore occlusion; this is purely for display.
        const maxDim = Math.max(this.length, this.width);
        const radius = maxDim / 2;
        const speedText = this.speed.toFixed(1) + ' km/h';
        const textX = this.x + radius + 5;
        const textY = this.y - radius - 5;
        ctx.save();
        ctx.globalAlpha = 0.5;
        ctx.fillStyle = '#FFFFFF';
        ctx.font = '12px Arial';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'bottom';
        ctx.fillText(speedText, textX, textY);
        ctx.restore();
        
        // Draw any active popups for this vehicle
        this.drawPopups(ctx);
    }
}
