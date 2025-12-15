
// ===== FUNCTION CALLING API FOR GEMINI =====
// This API gives Gemini direct access to your simulation functions
// WITHOUT changing any of your existing code - just wrapping it!

window.simulationAPI = {
    // Clear the simulation
    clearSimulation: function() {
        walls.length = 0;
        agents.length = 0;
        fires.length = 0;
        destinations.length = 0;
        return {success: true, message: "Simulation cleared"};
    },
    
    // Create a single wall segment
    createWall: function(x1, y1, x2, y2) {
        try {
            walls.push(new Wall(x1, y1, x2, y2));
            return {success: true, message: `Wall created from (${x1},${y1}) to (${x2},${y2})`};
        } catch (error) {
            return {success: false, error: error.message};
        }
    },
    
    // Create multiple wall segments (for rooms, etc.)
    createWalls: function(wallArray) {
        try {
            const results = [];
            wallArray.forEach(wall => {
                walls.push(new Wall(wall.x1, wall.y1, wall.x2, wall.y2));
                results.push(`Wall (${wall.x1},${wall.y1}) to (${wall.x2},${wall.y2})`);
            });
            return {success: true, message: `Created ${wallArray.length} walls`, walls: results};
        } catch (error) {
            return {success: false, error: error.message};
        }
    },
    
    // Create a rectangular room with optional doors
    createRoom: function(x, y, width, height, doors = []) {
        try {
            const roomWalls = [];
            
            // Define the 4 walls of the room
            const wallDefs = {
                top: {x1: x, y1: y, x2: x + width, y2: y},
                right: {x1: x + width, y1: y, x2: x + width, y2: y + height},
                bottom: {x1: x + width, y1: y + height, x2: x, y2: y + height},
                left: {x1: x, y1: y + height, x2: x, y2: y}
            };
            
            // Create walls with doors (gaps)
            Object.keys(wallDefs).forEach(side => {
                const wall = wallDefs[side];
                const hasDoor = doors.includes(side);
                
                if (!hasDoor) {
                    // Solid wall
                    roomWalls.push(wall);
                } else {
                    // Wall with door (break into 2 segments)
                    const doorSize = 60; // Standard door size
                    
                    if (side === 'top' || side === 'bottom') {
                        // Horizontal wall with door
                        const doorCenter = wall.x1 + width / 2;
                        const doorStart = doorCenter - doorSize / 2;
                        const doorEnd = doorCenter + doorSize / 2;
                        
                        // Left segment
                        if (doorStart > wall.x1) {
                            roomWalls.push({x1: wall.x1, y1: wall.y1, x2: doorStart, y2: wall.y2});
                        }
                        // Right segment
                        if (doorEnd < wall.x2) {
                            roomWalls.push({x1: doorEnd, y1: wall.y1, x2: wall.x2, y2: wall.y2});
                        }
                    } else {
                        // Vertical wall with door (left or right)
                        const doorCenter = y + height / 2;
                        const doorStart = doorCenter - doorSize / 2;
                        const doorEnd = doorCenter + doorSize / 2;
                        
                        if (side === 'left') {
                            // Left wall: from (x, y+height) to (x, y)
                            // Top segment: from (x, y+height) to (x, doorEnd)
                            if (doorEnd < y + height) {
                                roomWalls.push({x1: x, y1: y + height, x2: x, y2: doorEnd});
                            }
                            // Bottom segment: from (x, doorStart) to (x, y)
                            if (doorStart > y) {
                                roomWalls.push({x1: x, y1: doorStart, x2: x, y2: y});
                            }
                        } else {
                            // Right wall: from (x+width, y) to (x+width, y+height)
                            // Top segment: from (x+width, y) to (x+width, doorStart)
                            if (doorStart > y) {
                                roomWalls.push({x1: x + width, y1: y, x2: x + width, y2: doorStart});
                            }
                            // Bottom segment: from (x+width, doorEnd) to (x+width, y+height)
                            if (doorEnd < y + height) {
                                roomWalls.push({x1: x + width, y1: doorEnd, x2: x + width, y2: y + height});
                            }
                        }
                    }
                }
            });
            
            // Add walls to simulation
            roomWalls.forEach(wall => {
                walls.push(new Wall(wall.x1, wall.y1, wall.x2, wall.y2));
            });
            
            console.log(`🏠 Created room with ${roomWalls.length} wall segments:`, roomWalls);
            
            return {
                success: true, 
                message: `Room created at (${x},${y}) size ${width}x${height} with doors: ${doors.join(', ') || 'none'}`,
                wallCount: roomWalls.length
            };
        } catch (error) {
            console.error('❌ Error in createRoom:', error);
            return {success: false, error: error.message};
        }
    },
    
    // Add an agent
    addAgent: function(x, y, type = 2) {
        try {
            agents.push(new Agent(x, y, type));
            const typeNames = ['Visual Explorer', 'Random Explorer', 'Informed Navigator', 'Follower', 'Smart Follower'];
            return {success: true, message: `Agent added at (${x},${y}) type: ${typeNames[type] || type}`};
        } catch (error) {
            return {success: false, error: error.message};
        }
    },
    
    // Add multiple agents
    addAgents: function(agentArray) {
        try {
            const results = [];
            agentArray.forEach(agent => {
                agents.push(new Agent(agent.x, agent.y, agent.type || 2));
                results.push(`Agent at (${agent.x},${agent.y}) type ${agent.type || 2}`);
            });
            return {success: true, message: `Added ${agentArray.length} agents`, agents: results};
        } catch (error) {
            return {success: false, error: error.message};
        }
    },
    
    // Add a fire
    addFire: function(x, y, radius = 20) {
        try {
            fires.push(new Fire(x, y, radius));
            return {success: true, message: `Fire added at (${x},${y}) radius: ${radius}`};
        } catch (error) {
            return {success: false, error: error.message};
        }
    },
    
    // Add multiple fires
    addFires: function(fireArray) {
        try {
            const results = [];
            fireArray.forEach(fire => {
                fires.push(new Fire(fire.x, fire.y, fire.radius || 20));
                results.push(`Fire at (${fire.x},${fire.y}) radius ${fire.radius || 20}`);
            });
            return {success: true, message: `Added ${fireArray.length} fires`, fires: results};
        } catch (error) {
            return {success: false, error: error.message};
        }
    },
    
    // Set destination
    setDestination: function(x, y) {
        try {
            destinations.push(new Destination(x, y));
            return {success: true, message: `Destination added at (${x},${y})`};
        } catch (error) {
            return {success: false, error: error.message};
        }
    },
    
    // Get current simulation state
    getState: function() {
        return {
            walls: walls.length,
            agents: agents.length,
            fires: fires.length,
            destinations: destinations.length,
            canvasSize: {width: 960, height: 540}
        };
    }
};

// Function calling tools definition for Gemini
const simulationTools = [
    {
        name: "clearSimulation",
        description: "Clear all walls, agents, fires, and destination from the simulation",
        parameters: {
            type: "object",
            properties: {},
            required: []
        }
    },
    {
        name: "createRoom",
        description: "Create a rectangular room with optional doors",
        parameters: {
            type: "object",
            properties: {
                x: {type: "number", description: "Left edge x coordinate"},
                y: {type: "number", description: "Top edge y coordinate"},
                width: {type: "number", description: "Room width"},
                height: {type: "number", description: "Room height"},
                doors: {
                    type: "array",
                    items: {type: "string", enum: ["top", "bottom", "left", "right"]},
                    description: "Array of door positions"
                }
            },
            required: ["x", "y", "width", "height"]
        }
    },
    {
        name: "createWalls",
        description: "Create multiple wall segments",
        parameters: {
            type: "object",
            properties: {
                wallArray: {
                    type: "array",
                    items: {
                        type: "object",
                        properties: {
                            x1: {type: "number"}, y1: {type: "number"},
                            x2: {type: "number"}, y2: {type: "number"}
                        },
                        required: ["x1", "y1", "x2", "y2"]
                    }
                }
            },
            required: ["wallArray"]
        }
    },
    {
        name: "addAgents",
        description: "Add multiple agents to the simulation",
        parameters: {
            type: "object",
            properties: {
                agentArray: {
                    type: "array",
                    items: {
                        type: "object",
                        properties: {
                            x: {type: "number"}, y: {type: "number"},
                            type: {type: "integer", minimum: 0, maximum: 4, description: "0=Visual Explorer, 1=Random Explorer, 2=Informed Navigator, 3=Follower, 4=Smart Follower"}
                        },
                        required: ["x", "y"]
                    }
                }
            },
            required: ["agentArray"]
        }
    },
    {
        name: "addFires",
        description: "Add multiple fires to the simulation",
        parameters: {
            type: "object",
            properties: {
                fireArray: {
                    type: "array",
                    items: {
                        type: "object",
                        properties: {
                            x: {type: "number"}, y: {type: "number"},
                            radius: {type: "number", description: "Fire radius, default 20"}
                        },
                        required: ["x", "y"]
                    }
                }
            },
            required: ["fireArray"]
        }
    },
    {
        name: "setDestination",
        description: "Set the evacuation destination point",
        parameters: {
            type: "object",
            properties: {
                x: {type: "number"}, y: {type: "number"}
            },
            required: ["x", "y"]
        }
    }
];

        async function generateScenarioWithGemini(apiKey, prompt) {
            // Enhance prompt with RAG if available
            if (typeof ragSystem !== 'undefined' && ragSystem.isInitialized) {
                prompt = ragSystem.enhancePrompt(prompt);
            }
            
            const systemPrompt = `You are a crowd simulation scenario generator. Generate a JSON response that describes a crowd evacuation scenario based on the user's prompt. 

The response should include:
1. walls: Array of wall objects with {x1, y1, x2, y2} coordinates (canvas is 960x540)
2. agents: Array of agent objects with {x, y, type} where type is 0-4
3. fires: Array of fire objects with {x, y} coordinates (USE STRATEGICALLY - see guidelines below)
4. destination: Object with {x, y} coordinates for the exit
5. description: Brief description of the scenario

Agent types:
- Type 0: Visual Explorer (cyan) - Can only see obstacles within vision range
- Type 1: Random Explorer (purple) - Explores randomly until destination is visible
- Type 2: Informed Navigator (orange) - Knows the full map, uses optimal pathfinding
- Type 3: Follower (red-orange) - Follows nearest Type 2 agent using simple movement
- Type 4: Smart Follower (purple) - Uses A* pathfinding to reach nearest Type 2 agent

FIRE USAGE GUIDELINES:
- Fires create danger zones that repel agents and can kill them if they get too close
- Use fires to simulate:
  * Building fires (place in rooms/corridors to block paths)
  * Kitchen fires (place in kitchen areas)
  * Electrical fires (place near equipment/server rooms)
  * Vehicle fires (place in parking areas)
  * Industrial accidents (place in factory/warehouse areas)
- Strategic placement: Block optimal escape routes to force agents to find alternatives
- Realistic scenarios: Don't overuse fires - 1-3 fires per scenario is usually sufficient
- Fire effects: Agents will avoid fires and may die if forced too close by crowds

DOOR TOOL UNDERSTANDING:
The simulation has a "Door Tool" that creates openings in existing walls by removing wall segments. When users mention doors, understand that:
1. First, you should create solid walls to form rooms/buildings
2. Then, the Door Tool can be used to create openings in those walls
3. For AI generation, simulate this by breaking walls into segments with gaps

OFFICE SCENARIO APPROACH:
For "office with two doors" requests:
1. Create rectangular walls forming the office perimeter
2. Add smaller rectangular walls inside for desks/furniture
3. Break the perimeter walls to create door openings (simulate Door Tool usage)
4. Place agents inside the office
5. Set destination outside the office

CRITICAL: DOOR AND OPENING CREATION GUIDELINES:
When the user mentions ANY of these keywords, you MUST create openings in walls:
- "door", "doors", "doorway", "doorways"
- "exit", "exits", "escape", "escape point", "escape route"
- "opening", "openings", "passage", "passageway"
- "entrance", "gateway", "access point"

HOW TO CREATE OPENINGS:
1. BREAK WALLS INTO SEGMENTS: Instead of one long wall, create multiple shorter walls with gaps
2. STANDARD DOOR WIDTH: Leave 40-60 pixel gaps for doors
3. EMERGENCY EXIT WIDTH: Leave 60-80 pixel gaps for emergency exits
4. MULTIPLE EXITS: Always provide at least 2 escape routes when possible

EXAMPLES OF PROPER OPENING CREATION:

❌ WRONG - Solid wall with no openings:
{"x1": 100, "y1": 100, "x2": 700, "y2": 100}

✅ CORRECT - Wall with door opening:
[
  {"x1": 100, "y1": 100, "x2": 300, "y2": 100},
  {"x1": 350, "y1": 100, "x2": 700, "y2": 100}
]
(This creates a 50-pixel door opening between x=300 and x=350)

✅ CORRECT - Wall with multiple doors:
[
  {"x1": 100, "y1": 100, "x2": 250, "y2": 100},
  {"x1": 300, "y1": 100, "x2": 450, "y2": 100},
  {"x1": 500, "y1": 100, "x2": 700, "y2": 100}
]
(This creates two 50-pixel openings: x=250-300 and x=450-500)

ROOM WITH DOORS EXAMPLE:
{
  "walls": [
    {"x1": 100, "y1": 100, "x2": 250, "y2": 100},
    {"x1": 300, "y1": 100, "x2": 700, "y2": 100},
    {"x1": 700, "y1": 100, "x2": 700, "y2": 300},
    {"x1": 700, "y1": 300, "x2": 550, "y2": 300},
    {"x1": 500, "y1": 300, "x2": 100, "y2": 300},
    {"x1": 100, "y1": 300, "x2": 100, "y2": 100}
  ],
  "description": "Room with door at top (x=250-300) and emergency exit at bottom (x=500-550)"
}

SCENARIO EXAMPLES:

Office Building with Emergency Exits:
{
  "walls": [
    {"x1": 100, "y1": 100, "x2": 250, "y2": 100},
    {"x1": 300, "y1": 100, "x2": 700, "y2": 100},
    {"x1": 100, "y1": 100, "x2": 100, "y2": 180},
    {"x1": 100, "y1": 230, "x2": 100, "y2": 400},
    {"x1": 700, "y1": 100, "x2": 700, "y2": 400},
    {"x1": 100, "y1": 400, "x2": 350, "y2": 400},
    {"x1": 410, "y1": 400, "x2": 700, "y2": 400},
    {"x1": 300, "y1": 100, "x2": 300, "y2": 250},
    {"x1": 500, "y1": 250, "x2": 500, "y2": 400}
  ],
  "agents": [
    {"x": 150, "y": 150, "type": 2},
    {"x": 200, "y": 180, "type": 3},
    {"x": 250, "y": 160, "type": 3},
    {"x": 550, "y": 300, "type": 1},
    {"x": 600, "y": 320, "type": 0}
  ],
  "fires": [{"x": 400, "y": 200}],
  "destination": {"x": 275, "y": 50},
  "description": "Office with main door (top: x=250-300), side exit (left: y=180-230), and emergency exit (bottom: x=350-410)"
}

School Classroom Evacuation:
{
  "walls": [
    {"x1": 50, "y1": 50, "x2": 750, "y2": 50},
    {"x1": 50, "y1": 50, "x2": 50, "y2": 350},
    {"x1": 750, "y1": 50, "x2": 750, "y2": 350},
    {"x1": 50, "y1": 350, "x2": 200, "y2": 350},
    {"x1": 250, "y1": 350, "x2": 550, "y2": 350},
    {"x1": 600, "y1": 350, "x2": 750, "y2": 350},
    {"x1": 200, "y1": 200, "x2": 350, "y2": 200},
    {"x1": 400, "y1": 200, "x2": 700, "y2": 200}
  ],
  "agents": [
    {"x": 300, "y": 120, "type": 2},
    {"x": 250, "y": 140, "type": 3},
    {"x": 350, "y": 140, "type": 3},
    {"x": 600, "y": 120, "type": 2},
    {"x": 550, "y": 140, "type": 3},
    {"x": 650, "y": 140, "type": 3}
  ],
  "fires": [{"x": 150, "y": 280}],
  "destination": {"x": 225, "y": 380},
  "description": "School with main exit (bottom: x=250-550), emergency exit (bottom: x=550-600), and classroom doors (middle: x=350-400)"
}

Keep coordinates within canvas bounds (0-800 width, 0-600 height). Make realistic evacuation scenarios with appropriate agent type distribution and strategic fire placement.`;

            const fullPrompt = `${systemPrompt}\n\nUser request: ${prompt}\n\nGenerate the JSON scenario:`;
            
            const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=${apiKey}`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                    contents: [{
                        parts: [{
                            text: fullPrompt
                        }]
                    }]
                })
            });
            
            if (!response.ok) {
                throw new Error(`Gemini API error: ${response.status} ${response.statusText}`);
            }
            
            const data = await response.json();
            
            if (!data.candidates || !data.candidates[0] || !data.candidates[0].content) {
                throw new Error('Invalid response from Gemini API');
            }
            
            const generatedText = data.candidates[0].content.parts[0].text;
            
            // Extract JSON from the response (it might be wrapped in markdown code blocks)
            const jsonMatch = generatedText.match(/```(?:json)?\s*(\{[\s\S]*?\})\s*```/) || 
                             generatedText.match(/(\{[\s\S]*\})/);
            
            if (!jsonMatch) {
                throw new Error('Could not extract JSON from Gemini response');
            }
            
            return JSON.parse(jsonMatch[1]);
        }

        async function applyGeneratedScenario(scenarioData) {
            // Widen grid-based exits to ensure doorways span at least 3 contiguous cells
            try {
                if (typeof widenGridExits === 'function') {
                    widenGridExits(scenarioData);
                }
            } catch (err) {
                console.error('Failed to widen exits:', err);
            }

            // Clear existing scenario
            agents = [];
            walls = [];
            doors = [];
            // Remove invisible walls for all fires before clearing
            for (const fire of fires) {
                fire.removeInvisibleWalls();
            }
            fires = [];
            destinations = [];
            
            // Add walls
            if (scenarioData.walls) {
                for (const wall of scenarioData.walls) {
                    walls.push(new Wall(wall.x1, wall.y1, wall.x2, wall.y2));
                }
            }
            
            // Add agents
            if (scenarioData.agents) {
                for (const agent of scenarioData.agents) {
                    // Ensure agent type is valid (0-4)
                    const agentType = Math.max(0, Math.min(4, agent.type || 1));
                    // Ensure coordinates are within bounds
                    const x = Math.max(20, Math.min(780, agent.x || 100));
                    const y = Math.max(20, Math.min(580, agent.y || 100));
                    agents.push(new Agent(x, y, agentType));
                }
            }
            
            // Add fires
            if (scenarioData.fires) {
                for (const fire of scenarioData.fires) {
                    const x = Math.max(20, Math.min(780, fire.x || 100));
                    const y = Math.max(20, Math.min(580, fire.y || 100));
                    fires.push(new Fire(x, y));
                }
            }
            
            // Set destinations (handle both single destination and multiple destinations)
            if (scenarioData.destination) {
                // Legacy support for single destination
                const x = Math.max(20, Math.min(780, scenarioData.destination.x || 50));
                const y = Math.max(20, Math.min(580, scenarioData.destination.y || 50));
                destinations.push(new Destination(x, y));
            } else if (scenarioData.destinations) {
                // New support for multiple destinations
                for (const dest of scenarioData.destinations) {
                    const x = Math.max(20, Math.min(780, dest.x || 50));
                    const y = Math.max(20, Math.min(580, dest.y || 50));
                    destinations.push(new Destination(x, y));
                }
            }
            
            /*
             * Apply any grid based walls or exits if present on the scenario.
             * When using LLMs that work in grid coordinates the response
             * may include `gridWalls` and `gridExits` arrays.  These
             * arrays contain either pairs of numbers (e.g. [gx, gy]) or
             * objects with gridX/gridY properties.  We translate them
             * into calls on the GridManager here.  Before applying
             * grid data we clear any existing grid cell walls/exits and
             * remove associated destinations.  This ensures that a
             * newly generated scenario does not accumulate stale
             * grid-based geometry from previous runs.
             */
            if (scenarioData.gridWalls || scenarioData.gridExits) {
                if (typeof gridManager !== 'undefined' && gridManager) {
                    // Clear existing grid cells
                    if (typeof gridManager.clearGridCellWalls === 'function') {
                        gridManager.clearGridCellWalls();
                    }
                    if (typeof gridManager.clearGridCellExits === 'function') {
                        gridManager.clearGridCellExits();
                    }
                    // Also clear mapping of exits to destinations
                    if (typeof window !== 'undefined' && window.gridExitDestMap) {
                        window.gridExitDestMap.clear();
                    }
                }
                // Remove any existing grid‑based destinations
                if (destinations) {
                    destinations = destinations.filter(d => !d.isGridExit);
                }
            }
            // Apply grid walls
            if (scenarioData.gridWalls && typeof gridManager !== 'undefined' && gridManager) {
                for (const cell of scenarioData.gridWalls) {
                    let gx, gy;
                    if (Array.isArray(cell)) {
                        [gx, gy] = cell;
                    } else if (cell && typeof cell === 'object') {
                        gx = cell.gridX ?? cell.x ?? cell.gx;
                        gy = cell.gridY ?? cell.y ?? cell.gy;
                    }
                    if (Number.isFinite(gx) && Number.isFinite(gy)) {
                        gridManager.setGridCellWall(gx, gy, true);
                    }
                }
            }
            // Apply grid exits
            if (scenarioData.gridExits && typeof gridManager !== 'undefined' && gridManager) {
                for (const cell of scenarioData.gridExits) {
                    let gx, gy;
                    if (Array.isArray(cell)) {
                        [gx, gy] = cell;
                    } else if (cell && typeof cell === 'object') {
                        gx = cell.gridX ?? cell.x ?? cell.gx;
                        gy = cell.gridY ?? cell.y ?? cell.gy;
                    }
                    if (Number.isFinite(gx) && Number.isFinite(gy)) {
                        // Mark exit in grid manager
                        gridManager.setGridCellExit(gx, gy, true);
                        // Create corresponding hidden Destination so agents can pathfind to it
                        const worldPos = gridManager.gridToWorld(gx, gy);
                        const dest = new Destination(worldPos.x, worldPos.y);
                        dest.radius = gridManager.cellSize * 0.5;
                        dest.gridKey = `${gx},${gy}`;
                        dest.isGridExit = true;
                        destinations.push(dest);
                        if (typeof window !== 'undefined') {
                            if (!window.gridExitDestMap) window.gridExitDestMap = new Map();
                            window.gridExitDestMap.set(`${gx},${gy}`, dest);
                        }
                    }
                }
            }

            // Update the simulation after placing all objects
            updatePathfinding();
            render();
            updateUI();
        }

/**
 * Ensure all doorways/exits in a scenario span at least three contiguous grid cells.
 * This helper inspects the gridExits array on the passed scenarioData object,
 * determines clusters of adjacent exit cells, and expands them horizontally or
 * vertically to guarantee a minimum width/height of three cells.  When
 * expanding an exit cluster any newly added exit cells are removed from
 * gridWalls to maintain an opening.  The function updates the
 * scenarioData.gridExits and scenarioData.gridWalls arrays in place.
 *
 * @param {Object} scenarioData The scenario data containing gridExits and gridWalls.
 */
function widenGridExits(scenarioData) {
    if (!scenarioData || !scenarioData.gridExits) {
        return;
    }
    // Normalize gridExits to a set of string keys and track original entries.
    const exitSet = new Set();
    const originalExits = [];
    scenarioData.gridExits.forEach(cell => {
        let gx, gy;
        if (Array.isArray(cell)) {
            [gx, gy] = cell;
        } else if (cell && typeof cell === 'object') {
            gx = cell.gridX ?? cell.x ?? cell.gx;
            gy = cell.gridY ?? cell.y ?? cell.gy;
        }
        if (Number.isFinite(gx) && Number.isFinite(gy)) {
            const key = `${gx},${gy}`;
            if (!exitSet.has(key)) {
                exitSet.add(key);
                originalExits.push([gx, gy]);
            }
        }
    });
    // Normalize gridWalls to a set of string keys for quick lookup/removal.
    let gridWallsSet = new Set();
    if (scenarioData.gridWalls) {
        scenarioData.gridWalls.forEach(cell => {
            let gx, gy;
            if (Array.isArray(cell)) {
                [gx, gy] = cell;
            } else if (cell && typeof cell === 'object') {
                gx = cell.gridX ?? cell.x ?? cell.gx;
                gy = cell.gridY ?? cell.y ?? cell.gy;
            }
            if (Number.isFinite(gx) && Number.isFinite(gy)) {
                gridWallsSet.add(`${gx},${gy}`);
            }
        });
    }
    // Helper to check if a coordinate is inside grid bounds.
    function inBounds(x, y) {
        return x >= 0 && x <= 95 && y >= 0 && y <= 53;
    }
    // For each original exit cell, examine horizontal and vertical neighbourhoods.
    for (const [gx, gy] of originalExits) {
        // Compute the extent of the existing cluster horizontally.
        let minHX = gx, maxHX = gx;
        let xLeft = gx - 1;
        while (exitSet.has(`${xLeft},${gy}`)) {
            minHX = xLeft;
            xLeft--;
        }
        let xRight = gx + 1;
        while (exitSet.has(`${xRight},${gy}`)) {
            maxHX = xRight;
            xRight++;
        }
        const horLen = maxHX - minHX + 1;
        // Compute vertical extent.
        let minVY = gy, maxVY = gy;
        let yUp = gy - 1;
        while (exitSet.has(`${gx},${yUp}`)) {
            minVY = yUp;
            yUp--;
        }
        let yDown = gy + 1;
        while (exitSet.has(`${gx},${yDown}`)) {
            maxVY = yDown;
            yDown++;
        }
        const verLen = maxVY - minVY + 1;
        // Determine orientation: prefer the longer existing dimension.
        const orientation = verLen > horLen ? 'vertical' : 'horizontal';
        // Determine cluster length in chosen orientation.
        const clusterLen = orientation === 'vertical' ? verLen : horLen;
        // If cluster is already at least 3, skip.
        if (clusterLen >= 3) {
            continue;
        }
        // Compute how many new cells needed.
        const needed = 3 - clusterLen;
        if (orientation === 'horizontal') {
            // Expand horizontally.  Attempt to add cells to both sides to keep centre alignment.
            let currentMinX = minHX;
            let currentMaxX = maxHX;
            let added = 0;
            let offset = 1;
            while (added < needed) {
                // Try left
                const nxL = currentMinX - 1;
                if (offset % 2 === 1 && inBounds(nxL, gy)) {
                    const key = `${nxL},${gy}`;
                    if (!exitSet.has(key)) {
                        exitSet.add(key);
                        if (gridWallsSet.has(key)) gridWallsSet.delete(key);
                        added++;
                        currentMinX = nxL;
                        if (added === needed) break;
                    }
                }
                // Try right
                const nxR = currentMaxX + 1;
                if (inBounds(nxR, gy) && added < needed) {
                    const key = `${nxR},${gy}`;
                    if (!exitSet.has(key)) {
                        exitSet.add(key);
                        if (gridWallsSet.has(key)) gridWallsSet.delete(key);
                        added++;
                        currentMaxX = nxR;
                    }
                }
                offset++;
            }
        } else {
            // Expand vertically.
            let currentMinY = minVY;
            let currentMaxY = maxVY;
            let added = 0;
            let offset = 1;
            while (added < needed) {
                // Try up
                const nyU = currentMinY - 1;
                if (offset % 2 === 1 && inBounds(gx, nyU)) {
                    const key = `${gx},${nyU}`;
                    if (!exitSet.has(key)) {
                        exitSet.add(key);
                        if (gridWallsSet.has(key)) gridWallsSet.delete(key);
                        added++;
                        currentMinY = nyU;
                        if (added === needed) break;
                    }
                }
                // Try down
                const nyD = currentMaxY + 1;
                if (inBounds(gx, nyD) && added < needed) {
                    const key = `${gx},${nyD}`;
                    if (!exitSet.has(key)) {
                        exitSet.add(key);
                        if (gridWallsSet.has(key)) gridWallsSet.delete(key);
                        added++;
                        currentMaxY = nyD;
                    }
                }
                offset++;
            }
        }
    }
    // Update scenarioData with widened exits and modified walls.
    scenarioData.gridExits = Array.from(exitSet).map(key => {
        const [xStr, yStr] = key.split(',');
        return [Number(xStr), Number(yStr)];
    });
    if (scenarioData.gridWalls) {
        scenarioData.gridWalls = Array.from(gridWallsSet).map(key => {
            const [xStr, yStr] = key.split(',');
            return [Number(xStr), Number(yStr)];
        });
    }
}
