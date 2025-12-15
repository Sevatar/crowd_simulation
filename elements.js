        // Wall class
        class Wall {
            constructor(x1, y1, x2, y2) {
                this.x1 = x1;
                this.y1 = y1;
                this.x2 = x2;
                this.y2 = y2;
                // Record which minimap this wall belongs to.  When the user
                // creates a wall while map mode is active, the global
                // window.activeMiniMapIndex stores the index of the selected
                // minimap cell.  Use that index when available; otherwise
                // default to 0.  This property is used during rendering to
                // filter walls belonging to other minimaps.
                this.mapIndex = (typeof window !== 'undefined' && typeof window.activeMiniMapIndex === 'number') ? window.activeMiniMapIndex : 0;
                // Controls whether agents experience repulsion from this wall.  By
                // default all visible walls repel agents; this flag can be
                // toggled by the erase repulsion tool or when creating
                // crosswalks.  When false the wall still renders but its
                // repulsive contribution is ignored by pathfinding.  See
                // universalPathfinding.js and pathing.js for usage.
                this.repulsionEnabled = true;
                // Array of parameter ranges along the wall where repulsion
                // should be ignored.  Each entry is an object with
                // properties {start, end} corresponding to the parametric
                // coordinate (0 to 1) along the wall segment where the
                // repulsion is removed.  This allows crosswalks and the
                // erase‑repulsion tool to create local gaps without breaking
                // the wall geometry.  An empty array means repulsion applies
                // uniformly along the segment.
                this.repulsionBreaks = [];
            }

            draw(ctx) {
                // Skip drawing if this is an invisible wall
                if (this.isInvisible) {
                    return;
                }
                
                ctx.strokeStyle = '#ffffff';
                ctx.lineWidth = 4;
                ctx.beginPath();
                ctx.moveTo(this.x1, this.y1);
                ctx.lineTo(this.x2, this.y2);
                ctx.stroke();
            }
        }
        
        // Door class - visual doors that don't block movement
        class Door {
            constructor(x1, y1, x2, y2) {
                this.x1 = x1;
                this.y1 = y1;
                this.x2 = x2;
                this.y2 = y2;
                // Record minimap index for this door.  See Wall for rationale.
                this.mapIndex = (typeof window !== 'undefined' && typeof window.activeMiniMapIndex === 'number') ? window.activeMiniMapIndex : 0;
            }
            
            draw(ctx) {
                ctx.strokeStyle = '#00ffff'; // Teal color
                ctx.lineWidth = 6; // Slightly thicker than walls
                ctx.beginPath();
                ctx.moveTo(this.x1, this.y1);
                ctx.lineTo(this.x2, this.y2);
                ctx.stroke();
                
                // Add door frame effect
                ctx.strokeStyle = '#008888'; // Darker teal for frame
                ctx.lineWidth = 2;
                ctx.stroke();
            }
        }
        
        // Destination class
        class Destination {
    constructor(x, y) {
        this.x = x;
        this.y = y;
        this.radius = 35; // Bigger radius
        // Record minimap index for this destination.  Destinations
        // created via UI should appear only in their originating
        // minimap.  Default to 0 when map mode is disabled.
        this.mapIndex = (typeof window !== 'undefined' && typeof window.activeMiniMapIndex === 'number') ? window.activeMiniMapIndex : 0;

        // Assign a unique ID to this destination.  Similar to fires and grid walls,
        // each destination needs a stable identifier so that external systems
        // (e.g. Blender) can track it.  The static counter Destination.nextId
        // is initialised at module load time and incremented with each new
        // instance.  If the counter is undefined (which may occur on first
        // load or after a hot‑reload), default the ID to 1 and set up the next value.
        this.id = (typeof Destination.nextId === 'number' ? Destination.nextId : 1);
        if (typeof Destination.nextId === 'number') {
            Destination.nextId++;
        } else {
            // If Destination.nextId was undefined, set the next ID to 2
            Destination.nextId = 2;
        }

        // -----------------------------------------------------------------
        // Record the simulation time when this destination was added.  Use
        // the global window.simulationTime when available; otherwise
        // default to 0.  This timestamp is written to the obstacles CSV
        // when recording is active so that Blender can synchronise
        // appearance times for destination markers.  Mirror the logic
        // used in the Fire constructor for consistency.
        this.addedTime = (typeof window !== 'undefined' && typeof window.simulationTime === 'number') ? window.simulationTime : 0;

        // If a recording session is active, immediately record this
        // destination in the global obstacleRecords array.  Without
        // this, destinations placed by the user would not appear in
        // the exported obstacles CSV and thus would not be imported
        // by Blender.  The z‑coordinate for destinations is always 0.
        if (typeof window !== 'undefined' && window.recordActive && Array.isArray(window.obstacleRecords)) {
            window.obstacleRecords.push({
                time_added: this.addedTime,
                type: 'Destination',
                id: this.id,
                x: this.x,
                y: this.y,
                z: 0
            });
        }

        // -----------------------------------------------------------------
        // If realtime streaming is active, schedule a notification to
        // Blender describing this newly added destination.  We use a
        // zero‑delay setTimeout so that any caller can adjust the
        // destination's properties (e.g. radius) immediately after
        // construction and have those changes reflected in the
        // notification.  Without this, notifications sent from
        // scenario files or grid exit toggles would report the
        // default radius even if it is subsequently modified.
        if (typeof window !== 'undefined' &&
            window.realtimeActive &&
            typeof window.notifyNewObstacle === 'function') {
            try {
                setTimeout(() => {
                    try {
                        window.notifyNewObstacle({
                            type: 'Destination',
                            id: this.id,
                            x: this.x,
                            y: this.y,
                            z: 0,
                            // Use the current radius at the time of notification
                            radius: this.radius
                        });
                    } catch (e) {
                        console.error('Failed to notify realtime destination:', e);
                    }
                }, 0);
            } catch (e) {
                console.error('Failed to schedule realtime destination notification:', e);
            }
        }
    }
            
            draw(ctx) {
                // If this destination represents a grid-based exit, do not
                // draw the circular marker or the EXIT label.  Grid exits
                // are rendered separately by the grid manager as green
                // squares.
                if (this.isGridExit) {
                    return;
                }

                // Draw green glowing circle edge (no fill)
                ctx.strokeStyle = '#00ff66';
                ctx.lineWidth = 3;
                ctx.shadowColor = '#00ff66';
                ctx.shadowBlur = 12;
                ctx.beginPath();
                ctx.arc(this.x, this.y, this.radius, 0, Math.PI * 2);
                ctx.stroke();

                // Add inner glow
                ctx.shadowBlur = 6;
                ctx.lineWidth = 2;
                ctx.stroke();

                // Reset shadow for text
                ctx.shadowColor = 'transparent';
                ctx.shadowBlur = 0;

                // Draw white EXIT text
                ctx.fillStyle = 'white';
                ctx.font = 'bold 16px Arial';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                // ctx.fillText('', this.x, this.y);
            }
        }
        
        // PotentialDestination class - destinations that don't attract agents by default
        // but randomly pick agents and assign themselves as their goal
        class PotentialDestination {
            constructor(x, y) {
                this.x = x;
                this.y = y;
                this.radius = 35;
                this.mapIndex = (typeof window !== 'undefined' && typeof window.activeMiniMapIndex === 'number') ? window.activeMiniMapIndex : 0;
                
                // Unique ID
                this.id = (typeof PotentialDestination.nextId === 'number' ? PotentialDestination.nextId : 1);
                if (typeof PotentialDestination.nextId === 'number') {
                    PotentialDestination.nextId++;
                } else {
                    PotentialDestination.nextId = 2;
                }
                
                // Track which agents have been assigned to this destination
                this.assignedAgents = new Set();
                
                // Configuration for random agent selection
                this.selectionInterval = 2.0; // Seconds between random agent selections
                this.lastSelectionTime = 0;
                this.maxAssignedAgents = Infinity; // No limit by default
                this.selectionProbability = 0.1; // 10% chance per interval to pick an agent
                
                // Record added time for CSV export
                this.addedTime = (typeof window !== 'undefined' && typeof window.simulationTime === 'number') ? window.simulationTime : 0;
                
                // Record to obstacle CSV if recording
                if (typeof window !== 'undefined' && window.recordActive && Array.isArray(window.obstacleRecords)) {
                    window.obstacleRecords.push({
                        time_added: this.addedTime,
                        type: 'PotentialDestination',
                        id: this.id,
                        x: this.x,
                        y: this.y,
                        z: 0
                    });
                }
            }
            
            // Called each frame to potentially select a random agent
            update(agents, simulationTime) {
                if (!agents || agents.length === 0) return;
                
                const elapsed = simulationTime - this.lastSelectionTime;
                if (elapsed < this.selectionInterval) return;
                
                // Check if we've hit max assigned agents
                if (this.assignedAgents.size >= this.maxAssignedAgents) return;
                
                // Random chance to select an agent
                if (Math.random() > this.selectionProbability) {
                    this.lastSelectionTime = simulationTime;
                    return;
                }
                
                // Find eligible agents (not already assigned to this destination, on same map)
                const eligibleAgents = agents.filter(agent => {
                    if (!agent || agent.hasReachedDestination) return false;
                    if (this.assignedAgents.has(agent)) return false;
                    // Check map index if multi-map mode
                    if (typeof agent.mapIndex === 'number' && agent.mapIndex !== this.mapIndex) return false;
                    return true;
                });
                
                if (eligibleAgents.length === 0) return;
                
                // Pick a random eligible agent
                const randomAgent = eligibleAgents[Math.floor(Math.random() * eligibleAgents.length)];
                
                // Assign this potential destination as the agent's goal
                this.assignAgentToSelf(randomAgent);
                
                this.lastSelectionTime = simulationTime;
            }
            
            assignAgentToSelf(agent) {
                if (!agent) return;
                
                // Mark agent as assigned
                this.assignedAgents.add(agent);
                
                // Clear agent's current path and set new destination
                agent.currentPath = null;
                agent.currentWaypoint = 0;
                agent.hasReachedDestination = false;
                agent.lastPathRequest = 0;
                
                // Store reference to this potential destination on the agent
                agent.potentialDestination = this;
                agent.assignedDestinationX = this.x;
                agent.assignedDestinationY = this.y;
                
                // For exploring agents, reset exploration state
                if (agent.type === 2 || agent.type === 9) {
                    agent.isExploring = false;
                    agent.canSeeDestination = true;
                }
                
                console.log(`[PotentialDest] Assigned agent ${agent.id || '?'} to potential destination ${this.id} at (${this.x}, ${this.y})`);
            }
            
            // Check if an agent has reached this destination
            checkArrival(agent) {
                if (!agent || !this.assignedAgents.has(agent)) return false;
                
                const dist = Math.hypot(agent.x - this.x, agent.y - this.y);
                if (dist <= this.radius) {
                    // Agent has arrived - clean up assignment
                    this.assignedAgents.delete(agent);
                    agent.potentialDestination = null;
                    // Use proper escape() method to record removal and clean up
                    if (typeof agent.escape === 'function') {
                        agent.escape();
                    } else {
                        agent.hasReachedDestination = true;
                        agent.hasEscaped = true;
                    }
                    return true;
                }
                return false;
            }
            
            draw(ctx) {
                // Draw amber/gold glowing circle edge (different from regular green destinations)
                ctx.strokeStyle = '#ffaa00';
                ctx.lineWidth = 3;
                ctx.shadowColor = '#ffaa00';
                ctx.shadowBlur = 12;
                ctx.beginPath();
                ctx.arc(this.x, this.y, this.radius, 0, Math.PI * 2);
                ctx.stroke();
                
                // Add inner glow
                ctx.shadowBlur = 6;
                ctx.lineWidth = 2;
                ctx.stroke();
                
                // Draw dashed inner circle to indicate "potential" nature
                ctx.setLineDash([5, 5]);
                ctx.strokeStyle = '#ffcc44';
                ctx.lineWidth = 1;
                ctx.beginPath();
                ctx.arc(this.x, this.y, this.radius - 8, 0, Math.PI * 2);
                ctx.stroke();
                ctx.setLineDash([]);
                
                // Reset shadow for text
                ctx.shadowColor = 'transparent';
                ctx.shadowBlur = 0;
                
                // Draw "?" text to indicate potential/random nature
                ctx.fillStyle = '#ffaa00';
                ctx.font = 'bold 18px Arial';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText('?', this.x, this.y);
                
                // Show count of assigned agents
                if (this.assignedAgents.size > 0) {
                    ctx.fillStyle = 'white';
                    ctx.font = '10px Arial';
                    ctx.fillText(`${this.assignedAgents.size}`, this.x, this.y + 20);
                }
            }
        }
        
        // Fire class
        class Fire {
            constructor(x, y) {
                this.x = x;
                this.y = y;
                this.radius = 25; // Fire area radius
                // Record minimap index for this fire.  Invisible walls and
                // repulsion generated by this fire will share this index.
                this.mapIndex = (typeof window !== 'undefined' && typeof window.activeMiniMapIndex === 'number') ? window.activeMiniMapIndex : 0;
                this.repulsionRadius = 80; // How far agents will run from fire
                this.animationOffset = Math.random() * Math.PI * 2; // For flame animation
                this.invisibleWalls = []; // Track invisible walls created by this fire
        
        // ---------------------------------------------------------------------
        // Assign a unique ID and record the time this fire was added.
        // Fire.nextId is a static counter defined at the bottom of this file.
        // The addedTime uses the global simulationTime if available; otherwise 0.
        this.id = (typeof Fire.nextId === 'number' ? Fire.nextId : 1);
        if (typeof Fire.nextId === 'number') {
            Fire.nextId++;
        } else {
            Fire.nextId = 2;
        }
        this.addedTime = (typeof window !== 'undefined' && typeof window.simulationTime === 'number') ? window.simulationTime : 0;

        // If a recording session is active, immediately record this fire
        // in the global obstacleRecords array.  This captures fires
        // spawned during a running simulation so that they appear in
        // the final obstacle CSV.  The z‑coordinate for fires is 0.
        if (typeof window !== 'undefined' && window.recordActive && Array.isArray(window.obstacleRecords)) {
            window.obstacleRecords.push({
                time_added: this.addedTime,
                type: 'Fire',
                id: this.id,
                x: this.x,
                y: this.y,
                z: 0
            });
        }

        // If real‑time streaming is active, immediately notify Blender of
        // this fire.  Construct a simple object containing the type,
        // ID and coordinates.  The realtime module will handle the
        // coordinate transform and message dispatch.
        if (typeof window !== 'undefined' &&
            window.realtimeActive &&
            typeof window.notifyNewObstacle === 'function') {
            try {
                window.notifyNewObstacle({
                    type: 'Fire',
                    id: this.id,
                    x: this.x,
                    y: this.y,
                    z: 0,
                    radius: this.radius
                });
            } catch (e) {
                console.error('Failed to notify realtime fire:', e);
            }
        }

        // ---------------------------------------------------------------------
        // Create invisible circular walls to block pathfinding
        this.createInvisibleWalls();
            }
            
            // Create invisible circular walls around the fire to block pathfinding
            createInvisibleWalls() {
                const segments = 24; // More segments for better circular coverage
                const wallRadius = this.radius + 15; // Larger radius to ensure no paths through fire
                for (let i = 0; i < segments; i++) {
                    const angle1 = (i / segments) * Math.PI * 2;
                    const angle2 = ((i + 1) / segments) * Math.PI * 2;
                    const x1 = this.x + Math.cos(angle1) * wallRadius;
                    const y1 = this.y + Math.sin(angle1) * wallRadius;
                    const x2 = this.x + Math.cos(angle2) * wallRadius;
                    const y2 = this.y + Math.sin(angle2) * wallRadius;
                    // Create invisible wall segment
                    const wall = new Wall(x1, y1, x2, y2);
                    wall.isInvisible = true; // Mark as invisible
                    // Propagate mapIndex from the fire to the invisible wall so
                    // that it appears only when the correct minimap is active.
                    wall.mapIndex = this.mapIndex;
                    this.invisibleWalls.push(wall);
                    walls.push(wall); // Add to global walls array
                }
                // Also create a solid circular barrier in the pathfinding grid
                if (gridManager) {
                    gridManager.markCircleBlocked(this.x, this.y, wallRadius + 5);
                }
            }
            
            // Remove invisible walls when fire is destroyed
            removeInvisibleWalls() {
                for (const wall of this.invisibleWalls) {
                    const index = walls.indexOf(wall);
                    if (index > -1) {
                        walls.splice(index, 1);
                    }
                }
                this.invisibleWalls = [];
            }
            
            draw(ctx) {
                const time = Date.now() * 0.003; // Animation speed
                
                // Draw multiple flame layers for realistic fire effect
                for (let i = 0; i < 3; i++) {
                    const layerRadius = this.radius - i * 3;
                    const flameHeight = layerRadius * (1.2 + Math.sin(time + this.animationOffset + i) * 0.3);
                    
                    // Create flame shape with multiple points
                    ctx.strokeStyle = i === 0 ? '#ff6600' : (i === 1 ? '#ff8800' : '#ffaa00');
                    ctx.lineWidth = 2 - i * 0.3;
                    ctx.shadowColor = ctx.strokeStyle;
                    ctx.shadowBlur = 8 - i * 2;
                    
                    ctx.beginPath();
                    
                    // Draw flame shape
                    const points = 8;
                    for (let j = 0; j <= points; j++) {
                        const angle = (j / points) * Math.PI * 2;
                        const variation = Math.sin(time * 2 + this.animationOffset + j + i) * 0.3;
                        const currentRadius = layerRadius * (0.8 + variation);
                        
                        const x = this.x + Math.cos(angle) * currentRadius;
                        const y = this.y + Math.sin(angle) * currentRadius * (j < points/2 ? 1 : 0.7); // Make flames taller at top
                        
                        if (j === 0) {
                            ctx.moveTo(x, y);
                        } else {
                            ctx.lineTo(x, y);
                        }
                    }
                    
                    ctx.closePath();
                    ctx.stroke();
                }
                
                // Reset shadow
                ctx.shadowColor = 'transparent';
                ctx.shadowBlur = 0;
                
                // Draw "FIRE" text in center
                ctx.fillStyle = 'white';
                ctx.font = 'bold 12px Arial';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText('FIRE', this.x, this.y);
            }
            
            // Check if a point is within the repulsion radius
            isInRepulsionRange(x, y) {
                const dx = x - this.x;
                const dy = y - this.y;
                return Math.sqrt(dx * dx + dy * dy) <= this.repulsionRadius;
            }
            
            // Get repulsion force for an agent
            getRepulsionForce(agentX, agentY) {
                const dx = agentX - this.x;
                const dy = agentY - this.y;
                const distance = Math.sqrt(dx * dx + dy * dy);
                
                if (distance === 0 || distance > this.repulsionRadius) {
                    return { x: 0, y: 0 };
                }
                
                // Stronger repulsion when closer to fire
                const strength = (this.repulsionRadius - distance) / this.repulsionRadius;
                const force = strength * 2.0; // Fire repulsion strength
                
                const normalizedX = dx / distance;
                const normalizedY = dy / distance;
                
                return {
                    x: normalizedX * force,
                    y: normalizedY * force
                };
            }
        }

// Initialise the static ID counter for fires.  When the module first
// loads, Fire.nextId may be undefined.  Default it to 1 so that
// fires created in a fresh simulation receive IDs starting at 1.  This
// counter is incremented each time a new Fire is constructed.  It is
// reset in the UI reset handler to start from 1 for each new run.
if (typeof Fire.nextId === 'undefined') {
    Fire.nextId = 1;
}

// Initialise the static ID counter for destinations.  When the module
// first loads, Destination.nextId may be undefined.  Default it to 1
// so that destinations created in a fresh simulation receive IDs
// starting at 1.  This counter is incremented each time a new
// Destination is constructed.  It is not reset by the UI reset
// handler because destinations persist across runs.
if (typeof Destination.nextId === 'undefined') {
    Destination.nextId = 1;
}

// Initialise the static ID counter for potential destinations.
if (typeof PotentialDestination.nextId === 'undefined') {
    PotentialDestination.nextId = 1;
}

// Export classes to window for global access
window.Fire = Fire;
window.Wall = Wall;
window.Door = Door;
window.Destination = Destination;
window.PotentialDestination = PotentialDestination;