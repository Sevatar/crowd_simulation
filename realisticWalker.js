/**
 * realisticWalker.js - Realistic Pedestrian Simulation for Type 9 Agents
 * 
 * Simplified and properly tuned implementation based on:
 * - Social Force Model (Helbing & Molnár, 1995)
 * - Anticipatory collision avoidance
 * - Natural motion variation
 */

(function() {
    'use strict';
    
    // =========================================================================
    // TUNED PARAMETERS (in pixels, matching the simulation scale)
    // =========================================================================
    
    const PARAMS = {
        // Agent properties
        AGENT_RADIUS: 10,               // pixels
        
        // Walking speeds (pixels per second)
        DESIRED_SPEED_MEAN: 80,         // ~1.3 m/s at 60px/m
        DESIRED_SPEED_STD: 15,          // variation
        DESIRED_SPEED_MIN: 50,
        DESIRED_SPEED_MAX: 120,
        
        // Social Force Model - TUNED FOR STABILITY
        RELAXATION_TIME: 0.3,           // seconds - how fast to reach desired velocity
        
        // Repulsion from other agents
        AGENT_REPULSION_STRENGTH: 800,  // force magnitude
        AGENT_REPULSION_RANGE: 50,      // pixels - exponential decay range
        
        // Personal space
        PERSONAL_SPACE: 60,             // pixels - preferred distance
        
        // Anisotropic factor (react more to agents in front)
        ANISOTROPY: 0.5,                // 0 = isotropic, 1 = only front matters
        
        // Wall repulsion
        WALL_REPULSION_STRENGTH: 1200,
        WALL_REPULSION_RANGE: 30,
        
        // Fire avoidance
        FIRE_REPULSION_STRENGTH: 2000,
        FIRE_DANGER_RADIUS: 100,
        
        // Anticipatory avoidance
        LOOKAHEAD_TIME: 1.5,            // seconds
        TTC_REACT_THRESHOLD: 2.5,       // start avoiding when TTC < this
        ANTICIPATION_STRENGTH: 400,
        
        // Acceleration limits (pixels/s²)
        MAX_ACCELERATION: 150,
        MAX_DECELERATION: 200,
        
        // Speed noise for natural movement
        SPEED_NOISE: 0.03,              // 3% variation
        
        // Neighbor detection
        NEIGHBOR_DISTANCE: 150,         // pixels
        MAX_NEIGHBORS: 10
    };
    
    // =========================================================================
    // SPATIAL HASH for efficient neighbor queries
    // =========================================================================
    
    const CELL_SIZE = 60;
    let spatialCells = new Map();
    
    function clearSpatialHash() {
        spatialCells.clear();
    }
    
    function getSpatialKey(x, y) {
        return `${Math.floor(x / CELL_SIZE)},${Math.floor(y / CELL_SIZE)}`;
    }
    
    function insertIntoSpatialHash(agent) {
        const key = getSpatialKey(agent.x, agent.y);
        if (!spatialCells.has(key)) {
            spatialCells.set(key, []);
        }
        spatialCells.get(key).push(agent);
    }
    
    function getNearbyAgents(x, y, radius) {
        const nearby = [];
        const cellRadius = Math.ceil(radius / CELL_SIZE);
        const cx = Math.floor(x / CELL_SIZE);
        const cy = Math.floor(y / CELL_SIZE);
        
        for (let dx = -cellRadius; dx <= cellRadius; dx++) {
            for (let dy = -cellRadius; dy <= cellRadius; dy++) {
                const key = `${cx + dx},${cy + dy}`;
                const cell = spatialCells.get(key);
                if (cell) {
                    for (const agent of cell) {
                        const dist = Math.hypot(agent.x - x, agent.y - y);
                        if (dist <= radius) {
                            nearby.push({ agent, dist });
                        }
                    }
                }
            }
        }
        
        // Sort by distance and limit
        nearby.sort((a, b) => a.dist - b.dist);
        return nearby.slice(0, PARAMS.MAX_NEIGHBORS).map(n => n.agent);
    }
    
    // =========================================================================
    // UTILITY FUNCTIONS
    // =========================================================================
    
    function clamp(val, min, max) {
        return Math.max(min, Math.min(max, val));
    }
    
    function gaussianRandom(mean, std) {
        const u1 = Math.random();
        const u2 = Math.random();
        const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
        return mean + z * std;
    }
    
    // =========================================================================
    // INITIALIZE REALISTIC WALKER STATE
    // =========================================================================
    
    function initRealisticWalker(agent) {
        agent.rw = {
            // Individual desired speed
            desiredSpeed: clamp(
                gaussianRandom(PARAMS.DESIRED_SPEED_MEAN, PARAMS.DESIRED_SPEED_STD),
                PARAMS.DESIRED_SPEED_MIN,
                PARAMS.DESIRED_SPEED_MAX
            ),
            
            // Current velocity
            vx: 0,
            vy: 0,
            
            // Heading angle
            heading: Math.random() * Math.PI * 2,
            
            // Personal space multiplier (individual variation)
            personalSpaceMult: 0.85 + Math.random() * 0.3,
            
            // Wander target for when no destination
            wanderTarget: null,
            wanderTimer: 0,
            
            // For smooth speed variation
            speedPhase: Math.random() * Math.PI * 2
        };
        
        return agent.rw;
    }
    
    // =========================================================================
    // FORCE CALCULATIONS
    // =========================================================================
    
    /**
     * Driving force toward target
     */
    function getDrivingForce(agent, targetX, targetY) {
        const rw = agent.rw;
        
        const dx = targetX - agent.x;
        const dy = targetY - agent.y;
        const dist = Math.hypot(dx, dy);
        
        if (dist < 5) {
            return { fx: 0, fy: 0 };
        }
        
        // Desired velocity toward target
        const desiredVx = (dx / dist) * rw.desiredSpeed;
        const desiredVy = (dy / dist) * rw.desiredSpeed;
        
        // Force = (desired - current) / tau
        const fx = (desiredVx - rw.vx) / PARAMS.RELAXATION_TIME;
        const fy = (desiredVy - rw.vy) / PARAMS.RELAXATION_TIME;
        
        return { fx, fy };
    }
    
    /**
     * Repulsion from another agent
     */
    function getAgentRepulsion(agent, other) {
        const rw = agent.rw;
        
        // Vector from other to me
        const dx = agent.x - other.x;
        const dy = agent.y - other.y;
        const dist = Math.hypot(dx, dy);
        
        if (dist < 1 || dist > PARAMS.NEIGHBOR_DISTANCE) {
            return { fx: 0, fy: 0 };
        }
        
        // Direction away from other
        const nx = dx / dist;
        const ny = dy / dist;
        
        // Anisotropic factor - react more to agents in front
        let anisotropy = 1.0;
        if (rw.vx !== 0 || rw.vy !== 0) {
            const speed = Math.hypot(rw.vx, rw.vy);
            const headingX = rw.vx / speed;
            const headingY = rw.vy / speed;
            
            // Dot product with direction TO the other agent
            const toOtherX = -nx;
            const toOtherY = -ny;
            const dot = headingX * toOtherX + headingY * toOtherY;
            
            // Agents in front (dot > 0) get full weight, behind get reduced
            anisotropy = PARAMS.ANISOTROPY + (1 - PARAMS.ANISOTROPY) * (1 + dot) / 2;
        }
        
        // Exponential repulsion
        const personalSpace = PARAMS.PERSONAL_SPACE * rw.personalSpaceMult;
        const overlap = personalSpace - dist;
        
        let forceMag;
        if (overlap > 0) {
            // Inside personal space - strong repulsion
            forceMag = PARAMS.AGENT_REPULSION_STRENGTH * (1 + overlap / personalSpace);
        } else {
            // Outside personal space - exponential decay
            forceMag = PARAMS.AGENT_REPULSION_STRENGTH * Math.exp(-dist / PARAMS.AGENT_REPULSION_RANGE);
        }
        
        forceMag *= anisotropy;
        
        return {
            fx: nx * forceMag,
            fy: ny * forceMag
        };
    }
    
    /**
     * Anticipatory avoidance - avoid future collisions
     */
    function getAnticipationForce(agent, other) {
        const rw = agent.rw;
        const otherRw = other.rw || {};
        
        // My velocity
        const vx1 = rw.vx;
        const vy1 = rw.vy;
        
        // Other's velocity
        const vx2 = otherRw.vx || other.vx || 0;
        const vy2 = otherRw.vy || other.vy || 0;
        
        // Relative position and velocity
        const dpx = other.x - agent.x;
        const dpy = other.y - agent.y;
        const dvx = vx2 - vx1;
        const dvy = vy2 - vy1;
        
        // Time to closest approach
        const dvDotDv = dvx * dvx + dvy * dvy;
        if (dvDotDv < 1) {
            return { fx: 0, fy: 0 }; // Not approaching
        }
        
        const dpDotDv = dpx * dvx + dpy * dvy;
        const ttc = -dpDotDv / dvDotDv;
        
        if (ttc < 0 || ttc > PARAMS.TTC_REACT_THRESHOLD) {
            return { fx: 0, fy: 0 }; // Not a threat
        }
        
        // Position at closest approach
        const futureX1 = agent.x + vx1 * ttc;
        const futureY1 = agent.y + vy1 * ttc;
        const futureX2 = other.x + vx2 * ttc;
        const futureY2 = other.y + vy2 * ttc;
        
        const futureDx = futureX1 - futureX2;
        const futureDy = futureY1 - futureY2;
        const futureDist = Math.hypot(futureDx, futureDy);
        
        const minDist = PARAMS.AGENT_RADIUS * 4;
        
        if (futureDist > minDist) {
            return { fx: 0, fy: 0 }; // Will miss
        }
        
        // Avoidance direction
        let avoidX, avoidY;
        if (futureDist > 1) {
            avoidX = futureDx / futureDist;
            avoidY = futureDy / futureDist;
        } else {
            // Head-on collision - dodge sideways
            avoidX = -vy1;
            avoidY = vx1;
            const len = Math.hypot(avoidX, avoidY);
            if (len > 0.1) {
                avoidX /= len;
                avoidY /= len;
            } else {
                avoidX = Math.random() - 0.5;
                avoidY = Math.random() - 0.5;
            }
        }
        
        // Urgency based on time to collision
        const urgency = 1 - ttc / PARAMS.TTC_REACT_THRESHOLD;
        const forceMag = PARAMS.ANTICIPATION_STRENGTH * urgency * urgency;
        
        return {
            fx: avoidX * forceMag,
            fy: avoidY * forceMag
        };
    }
    
    /**
     * Repulsion from walls
     */
    function getWallRepulsion(agent, wall) {
        // Find closest point on wall
        const wx = wall.x2 - wall.x1;
        const wy = wall.y2 - wall.y1;
        const len2 = wx * wx + wy * wy;
        
        if (len2 < 1) return { fx: 0, fy: 0 };
        
        const t = clamp(((agent.x - wall.x1) * wx + (agent.y - wall.y1) * wy) / len2, 0, 1);
        const closestX = wall.x1 + t * wx;
        const closestY = wall.y1 + t * wy;
        
        const dx = agent.x - closestX;
        const dy = agent.y - closestY;
        const dist = Math.hypot(dx, dy);
        
        if (dist < 1 || dist > PARAMS.PERSONAL_SPACE * 2) {
            return { fx: 0, fy: 0 };
        }
        
        const nx = dx / dist;
        const ny = dy / dist;
        
        const forceMag = PARAMS.WALL_REPULSION_STRENGTH * Math.exp(-dist / PARAMS.WALL_REPULSION_RANGE);
        
        return {
            fx: nx * forceMag,
            fy: ny * forceMag
        };
    }
    
    /**
     * Repulsion from fires
     */
    function getFireRepulsion(agent, fire) {
        const dx = agent.x - fire.x;
        const dy = agent.y - fire.y;
        const dist = Math.hypot(dx, dy);
        
        const dangerRadius = (fire.radius || 30) + PARAMS.FIRE_DANGER_RADIUS;
        
        if (dist < 1 || dist > dangerRadius) {
            return { fx: 0, fy: 0 };
        }
        
        const nx = dx / dist;
        const ny = dy / dist;
        
        const forceMag = PARAMS.FIRE_REPULSION_STRENGTH * (1 - dist / dangerRadius);
        
        return {
            fx: nx * forceMag,
            fy: ny * forceMag
        };
    }
    
    // =========================================================================
    // MAIN UPDATE
    // =========================================================================
    
    function updateRealisticWalker(agent, dt) {
        // Initialize if needed
        if (!agent.rw) {
            initRealisticWalker(agent);
        }
        
        const rw = agent.rw;
        
        // Get target position
        let target = null;
        
        // Check for destination
        if (window.getNearestDestination) {
            const dest = window.getNearestDestination(agent.x, agent.y);
            if (dest) {
                target = { x: dest.x, y: dest.y };
            }
        }
        
        // Wander if no destination
        if (!target) {
            rw.wanderTimer += dt;
            
            if (!rw.wanderTarget || rw.wanderTimer > 5 || 
                Math.hypot(rw.wanderTarget.x - agent.x, rw.wanderTarget.y - agent.y) < 30) {
                
                const angle = Math.random() * Math.PI * 2;
                const dist = 150 + Math.random() * 200;
                
                rw.wanderTarget = {
                    x: agent.x + Math.cos(angle) * dist,
                    y: agent.y + Math.sin(angle) * dist
                };
                rw.wanderTimer = 0;
                
                // Clamp to world bounds
                const width = (typeof gridManager !== 'undefined' && gridManager) ? 
                    gridManager.width : (typeof canvas !== 'undefined' ? canvas.width : 960);
                const height = (typeof gridManager !== 'undefined' && gridManager) ? 
                    gridManager.height : (typeof canvas !== 'undefined' ? canvas.height : 540);
                
                rw.wanderTarget.x = clamp(rw.wanderTarget.x, 50, width - 50);
                rw.wanderTarget.y = clamp(rw.wanderTarget.y, 50, height - 50);
            }
            
            target = rw.wanderTarget;
        }
        
        // Accumulate forces
        let fx = 0, fy = 0;
        
        // 1. Driving force toward target
        const driving = getDrivingForce(agent, target.x, target.y);
        fx += driving.fx;
        fy += driving.fy;
        
        // 2. Repulsion from nearby agents
        const nearbyAgents = getNearbyAgents(agent.x, agent.y, PARAMS.NEIGHBOR_DISTANCE);
        
        for (const other of nearbyAgents) {
            if (other === agent || other.id === agent.id) continue;
            if (other.isDead || other.hasEscaped) continue;
            
            // Social force repulsion
            const repulsion = getAgentRepulsion(agent, other);
            fx += repulsion.fx;
            fy += repulsion.fy;
            
            // Anticipatory avoidance
            const anticipation = getAnticipationForce(agent, other);
            fx += anticipation.fx;
            fy += anticipation.fy;
        }
        
        // 3. Wall repulsion
        if (typeof walls !== 'undefined' && walls) {
            for (const wall of walls) {
                // Quick distance check
                const midX = (wall.x1 + wall.x2) / 2;
                const midY = (wall.y1 + wall.y2) / 2;
                if (Math.hypot(midX - agent.x, midY - agent.y) > PARAMS.PERSONAL_SPACE * 3) continue;
                
                const wallForce = getWallRepulsion(agent, wall);
                fx += wallForce.fx;
                fy += wallForce.fy;
            }
        }
        
        // 4. Fire avoidance
        if (typeof fires !== 'undefined' && fires) {
            for (const fire of fires) {
                const fireForce = getFireRepulsion(agent, fire);
                fx += fireForce.fx;
                fy += fireForce.fy;
            }
        }
        
        // Apply force to get new velocity (F = ma, assume m = 1)
        let newVx = rw.vx + fx * dt;
        let newVy = rw.vy + fy * dt;
        
        // Limit acceleration
        const dvx = newVx - rw.vx;
        const dvy = newVy - rw.vy;
        const accel = Math.hypot(dvx, dvy) / dt;
        
        const maxAccel = (Math.hypot(newVx, newVy) > Math.hypot(rw.vx, rw.vy)) ?
            PARAMS.MAX_ACCELERATION : PARAMS.MAX_DECELERATION;
        
        if (accel > maxAccel) {
            const scale = maxAccel * dt / Math.hypot(dvx, dvy);
            newVx = rw.vx + dvx * scale;
            newVy = rw.vy + dvy * scale;
        }
        
        // Add slight speed variation for natural movement
        rw.speedPhase += dt * 3;
        const speedMult = 1 + Math.sin(rw.speedPhase) * PARAMS.SPEED_NOISE;
        newVx *= speedMult;
        newVy *= speedMult;
        
        // Clamp speed
        const speed = Math.hypot(newVx, newVy);
        const maxSpeed = rw.desiredSpeed * 1.2;
        
        if (speed > maxSpeed) {
            newVx = (newVx / speed) * maxSpeed;
            newVy = (newVy / speed) * maxSpeed;
        }
        
        // Update velocity
        rw.vx = newVx;
        rw.vy = newVy;
        
        // Update heading
        if (speed > 5) {
            rw.heading = Math.atan2(rw.vy, rw.vx);
        }
        
        // Update position
        agent.x += rw.vx * dt;
        agent.y += rw.vy * dt;
        
        // Sync with base agent system
        agent.vx = rw.vx;
        agent.vy = rw.vy;
        
        if (agent.desiredVelocity) {
            agent.desiredVelocity.x = rw.vx;
            agent.desiredVelocity.y = rw.vy;
        }
    }
    
    // =========================================================================
    // SPATIAL HASH UPDATE
    // =========================================================================
    
    function updateSpatialHash(agents) {
        clearSpatialHash();
        for (const agent of agents) {
            if (!agent.isDead && !agent.hasEscaped) {
                insertIntoSpatialHash(agent);
            }
        }
    }
    
    // =========================================================================
    // EXPOSE API
    // =========================================================================
    
    window.RealisticWalker = {
        PARAMS: PARAMS,
        init: initRealisticWalker,
        update: updateRealisticWalker,
        updateSpatialHash: updateSpatialHash,
        getNearby: getNearbyAgents
    };
    
})();

