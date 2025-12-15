// ================================================================
// GATE QUEUEING SYSTEM v3
// ================================================================
// Features:
// 1. Type 9 and Type 11 agents queue at gates
// 2. Gates placed on grid walls via UI
// 3. Gated destinations require passing through a gate first
// 4. Type 9 and Type 11 agents choose between closest or least congested gate
// ================================================================

window.gates = [];
window.gatedDestinations = []; // Destinations that require gate passage
if (typeof window.showQueueSpots === 'undefined') {
    window.showQueueSpots = true; // Default to showing queue spots
}

// Gate placement mode state
window.gatePlacementMode = false;
window.gatePlacementDirection = 'north'; // north, south, east, west
window.gatePlacementDirections = ['north', 'south', 'east', 'west'];
window.gatePlacementIndex = 0;

// ================================================================
// GATE CLASS
// ================================================================
class Gate {
    constructor(x, y, direction, options = {}) {
        this.id = Gate.nextId++;
        this.x = x;
        this.y = y;
        this.direction = direction; // Direction agents CAN pass through
        
        // Grid cells this gate occupies (for saving/loading)
        this.gridCells = options.gridCells || [];
        
        // Configuration
        this.width = options.width || 30;
        this.queueSpacing = options.queueSpacing || 35;
        this.maxQueueLength = options.maxQueueLength || 20;
        this.minProcessTime = (options.minProcessTime || 1) * 1000;
        this.maxProcessTime = (options.maxProcessTime || 5) * 1000;
        
        // Detection zone
        this.captureDistance = options.captureDistance || 100;
        this.captureWidth = options.captureWidth || 50;
        
        // State
        this.queue = []; // Only Type 9 and Type 11 agent IDs
        this.processingAgentId = null;
        this.processingEndTime = 0;
        this.isProcessing = false;
        
        // Generate queue spots
        this.queueSpots = this._generateQueueSpots();
    }
    
    // Direction vector for passing through
    getPassVector() {
        switch(this.direction) {
            case 'north': return { x: 0, y: -1 };
            case 'south': return { x: 0, y: 1 };
            case 'east':  return { x: 1, y: 0 };
            case 'west':  return { x: -1, y: 0 };
            default: return { x: 1, y: 0 };
        }
    }
    
    getApproachVector() {
        const pass = this.getPassVector();
        return { x: -pass.x, y: -pass.y };
    }
    
    _generateQueueSpots() {
        const spots = [];
        const approach = this.getApproachVector();
        for (let i = 0; i < this.maxQueueLength; i++) {
            const distance = 30 + i * this.queueSpacing;
            spots.push({
                x: this.x + approach.x * distance,
                y: this.y + approach.y * distance,
                index: i
            });
        }
        return spots;
    }
    
    isOnApproachSide(px, py) {
        const approach = this.getApproachVector();
        const dx = px - this.x;
        const dy = py - this.y;
        return (dx * approach.x + dy * approach.y) > 0;
    }
    
    isOnExitSide(px, py) {
        return !this.isOnApproachSide(px, py);
    }
    
    // Check if agent is near the gate (for blocking)
    isNearGate(agent, distance = 40) {
        const dx = agent.x - this.x;
        const dy = agent.y - this.y;
        return Math.sqrt(dx * dx + dy * dy) < distance;
    }
    
    // Check if agent should be blocked from crossing (wrong direction)
    shouldBlockAgent(agent) {
        // Only block Type 9 agents
        if ((agent.type !== 9 && agent.type !== 11)) return false;
        
        // Don't block agents who just passed through this gate
        if (agent.passingThroughGateId === this.id) return false;
        
        // Don't block agents in queue for this gate
        if (agent.queueGateId === this.id) return false;
        
        // Block if on exit side and trying to come back through
        if (this.isOnExitSide(agent.x, agent.y) && this.isNearGate(agent, 50)) {
            return true;
        }
        
        return false;
    }
    
    // Get blocking force for an agent (pushes them away from gate)
    getBlockingForce(agent) {
        if (!this.shouldBlockAgent(agent)) return null;
        
        const dx = agent.x - this.x;
        const dy = agent.y - this.y;
        const dist = Math.sqrt(dx * dx + dy * dy);
        
        if (dist < 5) return { x: 0, y: 0 };
        
        // Push away from gate
        const strength = Math.max(0, (50 - dist) / 50) * 3;
        return {
            x: (dx / dist) * strength,
            y: (dy / dist) * strength
        };
    }
    
    isInCaptureZone(agent) {
        // ONLY capture Type 9 agents
        if ((agent.type !== 9 && agent.type !== 11)) return false;
        
        if (!this.isOnApproachSide(agent.x, agent.y)) return false;
        
        const approach = this.getApproachVector();
        const perpX = -approach.y;
        const perpY = approach.x;
        
        const dx = agent.x - this.x;
        const dy = agent.y - this.y;
        const alongDist = dx * approach.x + dy * approach.y;
        
        if (alongDist < 0 || alongDist > this.captureDistance) return false;
        
        const perpDist = Math.abs(dx * perpX + dy * perpY);
        return perpDist < this.captureWidth / 2;
    }
    
    // Get queue length (for congestion calculation)
    getQueueLength() {
        return this.queue.length;
    }
    
    // Count agents heading to this gate (not yet in queue)
    getApproachingAgentCount() {
        let count = 0;
        if (typeof agents !== 'undefined') {
            for (const agent of agents) {
                if (agent.targetGateId === this.id && !agent.isInGateQueue) {
                    count++;
                }
            }
        }
        return count;
    }
    
    // Get total queue length including approaching agents
    getTotalQueueLength() {
        return this.queue.length + this.getApproachingAgentCount();
    }
    
    // Get the position where the next person should stand (back of queue)
    // Considers both agents in queue AND agents approaching
    getBackOfQueuePosition() {
        const totalInLine = this.queue.length + this.getApproachingAgentCount();
        if (totalInLine < this.queueSpots.length) {
            return this.queueSpots[totalInLine];
        }
        // If queue is full, return the last spot
        return this.queueSpots[this.queueSpots.length - 1];
    }
    
    // Get specific position for an agent based on their arrival order
    getQueuePositionForAgent(agent) {
        // If already in queue, use their queue position
        const queueIdx = this.queue.indexOf(agent.id);
        if (queueIdx !== -1) {
            return this.queueSpots[queueIdx];
        }
        
        // Count agents who are heading here and "ahead" of this agent
        // Use agent ID as tiebreaker for consistent ordering
        let positionInLine = this.queue.length;
        
        if (typeof agents !== 'undefined') {
            for (const other of agents) {
                if (other.id === agent.id) continue;
                if (other.targetGateId !== this.id) continue;
                if (other.isInGateQueue) continue;
                
                // Other agent is also heading here - use ID to determine order
                if (other.id < agent.id) {
                    positionInLine++;
                }
            }
        }
        
        if (positionInLine < this.queueSpots.length) {
            return this.queueSpots[positionInLine];
        }
        return this.queueSpots[this.queueSpots.length - 1];
    }
    
    // Check if agent is near the back of the queue (can join)
    canAgentJoinQueue(agent) {
        if ((agent.type !== 9 && agent.type !== 11)) return false;
        if (this.queue.includes(agent.id)) return false;
        if (this.queue.length >= this.maxQueueLength) return false;
        
        // Agent must be on approach side to join queue
        if (!this.isOnApproachSide(agent.x, agent.y)) return false;
        
        // Use the agent's specific queue position
        const theirSpot = this.getQueuePositionForAgent(agent);
        if (!theirSpot) return false;
        
        const dx = agent.x - theirSpot.x;
        const dy = agent.y - theirSpot.y;
        const dist = Math.sqrt(dx * dx + dy * dy);
        
        // Can join if within 40 pixels of their queue spot
        return dist < 40;
    }
    
    addToQueue(agentId) {
        if (this.queue.includes(agentId)) return false;
        if (this.queue.length >= this.maxQueueLength) return false;
        
        // Verify agent is Type 9
        const agent = agents.find(a => a.id === agentId);
        if (!agent || (agent.type !== 9 && agent.type !== 11)) return false;
        
        this.queue.push(agentId);
        return true;
    }
    
    getQueuePosition(agentId) {
        const idx = this.queue.indexOf(agentId);
        if (idx === -1) return null;
        return this.queueSpots[idx] || null;
    }
    
    update(deltaTime) {
        const now = Date.now();
        
        // Processing complete?
        if (this.isProcessing && now >= this.processingEndTime) {
            const agent = agents.find(a => a.id === this.processingAgentId);
            if (agent) {
                // Don't teleport - just release them to walk through naturally
                agent.isInGateQueue = false;
                agent.queueGateId = null;
                agent.targetGateId = null; // Clear target - they've passed through
                agent.hasPassedGate = true; // Mark as having passed a gate
                agent.justPassedGate = true;
                agent.gatePassTime = now;
                agent.passingThroughGateId = this.id; // Track which gate they're passing through
                agent.currentPath = null; // Clear old path so they recalculate after walking through
                
                // Type 11 popup for passing through gate
                if (agent.type === 11 && typeof agent.createPopup === 'function') {
                    agent.createPopup('passed gate');
                }
            }
            
            this.queue.shift();
            this.processingAgentId = null;
            this.isProcessing = false;
            this._updateQueuePositions();
        }
        
        // Start processing next?
        if (!this.isProcessing && this.queue.length > 0) {
            const frontAgentId = this.queue[0];
            const frontAgent = agents.find(a => a.id === frontAgentId);
            
            if (frontAgent) {
                const dx = this.x - frontAgent.x;
                const dy = this.y - frontAgent.y;
                const dist = Math.sqrt(dx * dx + dy * dy);
                
                if (dist < 25) {
                    this.processingAgentId = frontAgentId;
                    this.isProcessing = true;
                    const processTime = this.minProcessTime + Math.random() * (this.maxProcessTime - this.minProcessTime);
                    this.processingEndTime = now + processTime;
                    
                    // Type 11 popup for being at gate (processing)
                    if (frontAgent.type === 11 && typeof frontAgent.createPopup === 'function') {
                        frontAgent.createPopup('at gate');
                    }
                }
            }
        }
    }
    
    _updateQueuePositions() {
        for (let i = 0; i < this.queue.length; i++) {
            const agentId = this.queue[i];
            const agent = agents.find(a => a.id === agentId);
            if (agent && this.queueSpots[i]) {
                agent.queueTargetX = this.queueSpots[i].x;
                agent.queueTargetY = this.queueSpots[i].y;
            }
        }
    }
    
    draw(ctx) {
        const pass = this.getPassVector();
        const perpX = -pass.y;
        const perpY = pass.x;
        const halfWidth = this.width / 2;
        
        // Queue spots (toggle with showQueueSpots)
        if (window.showQueueSpots) {
            for (let i = 0; i < Math.min(this.queue.length + 3, this.queueSpots.length); i++) {
                const spot = this.queueSpots[i];
                const isOccupied = i < this.queue.length;
                
                ctx.beginPath();
                ctx.arc(spot.x, spot.y, 10, 0, Math.PI * 2);
                // No fill - just stroke
                ctx.strokeStyle = isOccupied ? '#F44' : '#4F4';
                ctx.lineWidth = 2;
                ctx.stroke();
            }
        }
        
        // Gate posts
        ctx.fillStyle = '#333';
        ctx.fillRect(this.x + perpX * halfWidth - 5, this.y + perpY * halfWidth - 5, 10, 10);
        ctx.fillRect(this.x - perpX * halfWidth - 5, this.y - perpY * halfWidth - 5, 10, 10);
        
        // Gate bar
        ctx.strokeStyle = this.isProcessing ? '#FF4444' : '#FFD700';
        ctx.lineWidth = 6;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(this.x + perpX * halfWidth, this.y + perpY * halfWidth);
        ctx.lineTo(this.x - perpX * halfWidth, this.y - perpY * halfWidth);
        ctx.stroke();
        
        // Direction arrow
        ctx.fillStyle = '#AAA';
        ctx.beginPath();
        const arrowX = this.x + pass.x * 20;
        const arrowY = this.y + pass.y * 20;
        ctx.moveTo(arrowX + pass.x * 8, arrowY + pass.y * 8);
        ctx.lineTo(arrowX + perpX * 5, arrowY + perpY * 5);
        ctx.lineTo(arrowX - perpX * 5, arrowY - perpY * 5);
        ctx.closePath();
        ctx.fill();
        
        // Direction label
        ctx.fillStyle = '#FFF';
        ctx.font = 'bold 10px Arial';
        ctx.textAlign = 'center';
        ctx.fillText(this.direction.charAt(0).toUpperCase(), this.x, this.y - 25);
        
        // Queue count - top right of gate
        ctx.fillStyle = '#FFF';
        ctx.font = 'bold 12px Arial';
        ctx.textAlign = 'left';
        ctx.fillText(`Q: ${this.queue.length}`, this.x + 20, this.y - 15);
        
        // Processing timer - bottom right of gate
        if (this.isProcessing) {
            const remaining = Math.max(0, (this.processingEndTime - Date.now()) / 1000);
            ctx.fillStyle = '#F44';
            ctx.font = '10px Arial';
            ctx.textAlign = 'left';
            ctx.fillText(`${remaining.toFixed(1)}s`, this.x + 20, this.y + 20);
        }
    }
}

Gate.nextId = 1;

// ================================================================
// GATED DESTINATION CLASS
// ================================================================
class GatedDestination {
    constructor(x, y, radius = 15) {
        this.id = GatedDestination.nextId++;
        this.x = x;
        this.y = y;
        this.radius = radius;
        this.isGatedDestination = true;
        this.gridKey = null;
    }
    
    draw(ctx) {
        // Draw with distinct appearance (purple with gate icon)
        ctx.beginPath();
        ctx.arc(this.x, this.y, this.radius, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(180, 100, 255, 0.5)';
        ctx.fill();
        ctx.strokeStyle = '#A050FF';
        ctx.lineWidth = 3;
        ctx.stroke();
        
        // Gate icon (small bars)
        ctx.strokeStyle = '#FFF';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(this.x - 5, this.y - 5);
        ctx.lineTo(this.x - 5, this.y + 5);
        ctx.moveTo(this.x + 5, this.y - 5);
        ctx.lineTo(this.x + 5, this.y + 5);
        ctx.moveTo(this.x - 5, this.y);
        ctx.lineTo(this.x + 5, this.y);
        ctx.stroke();
    }
}

GatedDestination.nextId = 1;

// ================================================================
// GATE PLACEMENT FUNCTIONS
// ================================================================

function toggleGatePlacementMode() {
    if (!window.gatePlacementMode) {
        // Enable gate placement
        window.gatePlacementMode = true;
        window.gatePlacementIndex = 0;
        window.gatePlacementDirection = window.gatePlacementDirections[0];
    } else {
        // Cycle through directions
        window.gatePlacementIndex = (window.gatePlacementIndex + 1) % 4;
        window.gatePlacementDirection = window.gatePlacementDirections[window.gatePlacementIndex];
    }
    
    updateGateButtonText();
    return window.gatePlacementDirection;
}

function disableGatePlacementMode() {
    window.gatePlacementMode = false;
    updateGateButtonText();
}

function updateGateButtonText() {
    const btn = document.getElementById('addGateBtn');
    if (btn) {
        if (window.gatePlacementMode) {
            const dir = window.gatePlacementDirection.charAt(0).toUpperCase() + 
                        window.gatePlacementDirection.slice(1);
            btn.textContent = `Add Gates (${dir})`;
            btn.classList.add('active');
        } else {
            btn.textContent = 'Add Gates';
            btn.classList.remove('active');
        }
    }
}

// Place a gate on grid wall cells
function placeGateOnWall(gridX, gridY) {
    if (!window.gatePlacementMode || !gridManager) return false;
    
    const direction = window.gatePlacementDirection;
    const isHorizontal = (direction === 'north' || direction === 'south');
    
    // Find 3 consecutive wall cells
    let wallCells = [];
    
    if (isHorizontal) {
        // Check horizontal (left, center, right)
        for (let dx = -1; dx <= 1; dx++) {
            const gx = gridX + dx;
            const gy = gridY;
            if (gx >= 0 && gx < gridManager.cols && 
                gridManager.grid[gy] && gridManager.grid[gy][gx] && 
                gridManager.grid[gy][gx].blocked) {
                wallCells.push({gx, gy});
            }
        }
    } else {
        // Check vertical (up, center, down)
        for (let dy = -1; dy <= 1; dy++) {
            const gx = gridX;
            const gy = gridY + dy;
            if (gy >= 0 && gy < gridManager.rows && 
                gridManager.grid[gy] && gridManager.grid[gy][gx] && 
                gridManager.grid[gy][gx].blocked) {
                wallCells.push({gx, gy});
            }
        }
    }
    
    // Need exactly 3 consecutive wall cells
    if (wallCells.length < 3) {
        console.log("Need 3 consecutive wall cells for gate placement");
        return false;
    }
    
    // Use the 3 cells (centered on click or first 3 if more)
    wallCells = wallCells.slice(0, 3);
    
    // Remove wall cells
    wallCells.forEach(({gx, gy}) => {
        gridManager.setGridCellWall(gx, gy, false);
    });
    
    // Calculate gate center position
    const centerCell = wallCells[1]; // Middle cell
    const worldPos = gridManager.gridToWorld(centerCell.gx, centerCell.gy);
    
    // Create gate
    const gate = new Gate(worldPos.x, worldPos.y, direction, {
        gridCells: wallCells,
        width: gridManager.cellSize * 2.5,
        captureWidth: gridManager.cellSize * 3,
        captureDistance: gridManager.cellSize * 10
    });
    
    window.gates.push(gate);
    
    // Update pathfinding
    if (typeof updatePathfinding === 'function') {
        updatePathfinding();
    }
    
    console.log(`Gate placed at (${worldPos.x}, ${worldPos.y}) facing ${direction}`);
    return true;
}

// ================================================================
// GATE FINDING FOR TYPE 9 AGENTS
// ================================================================

// Find closest gate to agent (based on distance to back of queue)
// ONLY considers gates where agent is on the approach side
function findClosestGate(agent) {
    if (!window.gates || window.gates.length === 0) return null;
    
    let closest = null;
    let closestDist = Infinity;
    
    for (const gate of window.gates) {
        // ONLY consider gates where agent is on approach side
        if (!gate.isOnApproachSide(agent.x, agent.y)) continue;
        
        // Measure distance to back of queue, not to gate itself
        const queueSpot = gate.getBackOfQueuePosition();
        const targetX = queueSpot ? queueSpot.x : gate.x;
        const targetY = queueSpot ? queueSpot.y : gate.y;
        
        const dx = targetX - agent.x;
        const dy = targetY - agent.y;
        const dist = Math.sqrt(dx * dx + dy * dy);
        
        if (dist < closestDist) {
            closestDist = dist;
            closest = gate;
        }
    }
    
    return closest;
}

// Find least congested gate (balances queue length and distance to queue)
// ONLY considers gates where agent is on the approach side
function findLeastCongestedGate(agent) {
    if (!window.gates || window.gates.length === 0) return null;
    
    let best = null;
    let bestScore = Infinity;
    
    for (const gate of window.gates) {
        // ONLY consider gates where agent is on approach side
        if (!gate.isOnApproachSide(agent.x, agent.y)) continue;
        
        // Measure distance to back of queue, not to gate itself
        const queueSpot = gate.getBackOfQueuePosition();
        const targetX = queueSpot ? queueSpot.x : gate.x;
        const targetY = queueSpot ? queueSpot.y : gate.y;
        
        const dx = targetX - agent.x;
        const dy = targetY - agent.y;
        const dist = Math.sqrt(dx * dx + dy * dy);
        
        // Score = TOTAL queue length (including approaching) * weight + distance
        const score = gate.getTotalQueueLength() * 30 + dist * 0.5;
        
        if (score < bestScore) {
            bestScore = score;
            best = gate;
        }
    }
    
    return best;
}

// Choose gate (random between closest and least congested)
function chooseGateForAgent(agent) {
    const closest = findClosestGate(agent);
    const leastCongested = findLeastCongestedGate(agent);
    
    if (!closest && !leastCongested) return null;
    if (!closest) return leastCongested;
    if (!leastCongested) return closest;
    
    // 50% chance each
    return Math.random() < 0.5 ? closest : leastCongested;
}

// ================================================================
// CHECK IF DESTINATION IS GATED
// ================================================================

function isGatedDestination(dest) {
    if (!dest) return false;
    
    // Check if it's in gatedDestinations array
    if (dest.isGatedDestination) return true;
    
    // Check global array
    for (const gd of window.gatedDestinations) {
        if (gd.x === dest.x && gd.y === dest.y) return true;
    }
    
    return false;
}

// Get nearest gated destination
function getNearestGatedDestination(x, y) {
    if (!window.gatedDestinations || window.gatedDestinations.length === 0) return null;
    
    let nearest = null;
    let nearestDist = Infinity;
    
    for (const gd of window.gatedDestinations) {
        const dx = gd.x - x;
        const dy = gd.y - y;
        const dist = Math.sqrt(dx * dx + dy * dy);
        
        if (dist < nearestDist) {
            nearestDist = dist;
            nearest = gd;
        }
    }
    
    return nearest;
}

// ================================================================
// GLOBAL UPDATE FUNCTIONS
// ================================================================

function updateGates(deltaTime) {
    if (!window.gates) return;
    
    // First: Apply blocking forces to Type 9 and Type 11 agents on wrong side
    for (const agent of agents) {
        if ((agent.type !== 9 && agent.type !== 11)) continue;
        if (agent.isDead || agent.hasEscaped) continue;
        
        // Skip agents currently walking through a gate - they handle their own movement
        if (agent.passingThroughGateId) continue;
        
        // Skip agents already in a queue - they should stay at their queue position
        if (agent.isInGateQueue) continue;
        
        // Apply blocking forces from all gates
        for (const gate of window.gates) {
            const force = gate.getBlockingForce(agent);
            if (force) {
                agent.x += force.x;
                agent.y += force.y;
            }
        }
    }
    
    // Check for Type 9 agents that can join queues
    for (const agent of agents) {
        // Type 9 and Type 11 agents can queue
        if ((agent.type !== 9 && agent.type !== 11)) continue;
        
        if (agent.isInGateQueue) continue;
        if (agent.passingThroughGateId) continue; // Currently walking through a gate
        if (agent.justPassedGate && Date.now() - agent.gatePassTime < 2000) continue;
        if (agent.isDead || agent.hasEscaped) continue;
        
        // If agent has a target gate, ONLY check that gate's queue spot
        // Do NOT use capture zone - agent should go to back of queue
        if (agent.targetGateId) {
            const targetGate = window.gates.find(g => g.id === agent.targetGateId);
            if (targetGate && targetGate.canAgentJoinQueue(agent)) {
                if (targetGate.addToQueue(agent.id)) {
                    agent.isInGateQueue = true;
                    agent.queueGateId = targetGate.id;
                    
                    // Type 11 popup for queueing
                    if (agent.type === 11 && typeof agent.createPopup === 'function') {
                        agent.createPopup('queueing');
                    }
                    
                    const spot = targetGate.getQueuePosition(agent.id);
                    if (spot) {
                        agent.queueTargetX = spot.x;
                        agent.queueTargetY = spot.y;
                    }
                }
            }
            // Skip capture zone check - agent knows where to go
            continue;
        }
        
        // Only for agents WITHOUT a target gate: use capture zone as fallback
        for (const gate of window.gates) {
            if (gate.canAgentJoinQueue(agent)) {
                if (gate.addToQueue(agent.id)) {
                    agent.isInGateQueue = true;
                    agent.queueGateId = gate.id;
                    
                    // Type 11 popup for queueing
                    if (agent.type === 11 && typeof agent.createPopup === 'function') {
                        agent.createPopup('queueing');
                    }
                    
                    const spot = gate.getQueuePosition(agent.id);
                    if (spot) {
                        agent.queueTargetX = spot.x;
                        agent.queueTargetY = spot.y;
                    }
                }
                break;
            }
        }
    }
    
    // Update gate processing
    for (const gate of window.gates) {
        gate.update(deltaTime);
    }
}

function drawGates(ctx) {
    if (!window.gates) return;
    for (const gate of window.gates) {
        gate.draw(ctx);
    }
    
    // Draw gated destinations
    for (const gd of window.gatedDestinations) {
        gd.draw(ctx);
    }
}

function clearGates() {
    // Restore wall cells for each gate
    if (window.gates && gridManager) {
        for (const gate of window.gates) {
            if (gate.gridCells) {
                gate.gridCells.forEach(({gx, gy}) => {
                    gridManager.setGridCellWall(gx, gy, true);
                });
            }
        }
    }
    window.gates = [];
}

function clearGatedDestinations() {
    window.gatedDestinations = [];
}

// Add a gated destination at position
function addGatedDestination(x, y) {
    const gd = new GatedDestination(x, y);
    window.gatedDestinations.push(gd);
    return gd;
}

// Expose globally
window.Gate = Gate;
window.GatedDestination = GatedDestination;
window.updateGates = updateGates;
window.drawGates = drawGates;
window.clearGates = clearGates;
window.toggleGatePlacementMode = toggleGatePlacementMode;
window.disableGatePlacementMode = disableGatePlacementMode;
window.placeGateOnWall = placeGateOnWall;
window.findClosestGate = findClosestGate;
window.findLeastCongestedGate = findLeastCongestedGate;
window.chooseGateForAgent = chooseGateForAgent;
window.isGatedDestination = isGatedDestination;
window.getNearestGatedDestination = getNearestGatedDestination;
window.addGatedDestination = addGatedDestination;
window.clearGatedDestinations = clearGatedDestinations;

console.log("Gate System v3 loaded");
console.log("- Type 9 and Type 11 agents queue at gates");
console.log("- Use Add Gates button to place gates on walls");
console.log("- Gated destinations require passing through gate first");
