/**
 * curvedPaths.js - Curved Vehicle Path System
 * 
 * A complete redesign of vehicle paths using Catmull-Rom splines for smooth curves.
 * Features:
 * - Smooth curved roads that pass through all control points
 * - Proper junction handling with connection tracking
 * - Vehicles that follow curves smoothly
 * - Lane offset calculation along curves
 */

(function() {
    'use strict';
    
    // =========================================================================
    // GLOBAL STATE
    // =========================================================================
    
    // All curved paths in the simulation
    window.curvedPaths = [];
    
    // All junctions (intersections between paths)
    window.junctions = [];
    
    // Vehicles using the curved path system
    window.curvedVehicles = [];
    
    // Path ID counter
    let pathIdCounter = 0;
    let junctionIdCounter = 0;
    let vehicleIdCounter = 0;
    
    // =========================================================================
    // CATMULL-ROM SPLINE MATH
    // =========================================================================
    
    /**
     * Evaluate a Catmull-Rom spline at parameter t
     * @param {Object} p0 - Control point before segment start
     * @param {Object} p1 - Segment start point
     * @param {Object} p2 - Segment end point
     * @param {Object} p3 - Control point after segment end
     * @param {number} t - Parameter (0-1) within this segment
     * @returns {Object} {x, y} position on curve
     */
    function catmullRom(p0, p1, p2, p3, t) {
        const t2 = t * t;
        const t3 = t2 * t;
        
        return {
            x: 0.5 * ((2 * p1.x) + 
                     (-p0.x + p2.x) * t + 
                     (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 + 
                     (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
            y: 0.5 * ((2 * p1.y) + 
                     (-p0.y + p2.y) * t + 
                     (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 + 
                     (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3)
        };
    }
    
    /**
     * Get the tangent (derivative) of Catmull-Rom spline at parameter t
     * @returns {Object} {x, y} tangent vector (not normalized)
     */
    function catmullRomTangent(p0, p1, p2, p3, t) {
        const t2 = t * t;
        
        return {
            x: 0.5 * ((-p0.x + p2.x) + 
                     2 * (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t + 
                     3 * (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t2),
            y: 0.5 * ((-p0.y + p2.y) + 
                     2 * (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t + 
                     3 * (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t2)
        };
    }
    
    /**
     * Get control points for a segment, handling edge cases
     * @param {Array} points - All points in the path
     * @param {number} segmentIndex - Which segment (0 to points.length-2)
     * @returns {Object} {p0, p1, p2, p3} control points
     */
    function getSegmentControlPoints(points, segmentIndex) {
        const n = points.length;
        
        // p1 and p2 are the segment endpoints
        const p1 = points[segmentIndex];
        const p2 = points[segmentIndex + 1];
        
        // p0: point before p1 (extrapolate if at start)
        let p0;
        if (segmentIndex > 0) {
            p0 = points[segmentIndex - 1];
        } else {
            // Extrapolate: p0 = p1 - (p2 - p1) = 2*p1 - p2
            p0 = { x: 2 * p1.x - p2.x, y: 2 * p1.y - p2.y };
        }
        
        // p3: point after p2 (extrapolate if at end)
        let p3;
        if (segmentIndex + 2 < n) {
            p3 = points[segmentIndex + 2];
        } else {
            // Extrapolate: p3 = p2 + (p2 - p1) = 2*p2 - p1
            p3 = { x: 2 * p2.x - p1.x, y: 2 * p2.y - p1.y };
        }
        
        return { p0, p1, p2, p3 };
    }
    
    // =========================================================================
    // CURVED PATH CLASS
    // =========================================================================
    
    /**
     * CurvedPath - A vehicle path defined by control points
     */
    class CurvedPath {
        constructor(points, options = {}) {
            this.id = pathIdCounter++;
            this.points = points; // Array of {x, y} control points
            this.isOneway = options.isOneway !== undefined ? options.isOneway : true;
            this.laneCount = options.laneCount || 1;
            this.laneWidth = options.laneWidth || 20;
            this.speedLimit = options.speedLimit || 100; // km/h
            this.color = options.color || '#00ff00';
            
            // Connections at start (index 0) and end (index 1)
            // Each is an array of {pathId, endpoint} where endpoint is 0 (start) or 1 (end)
            this.connections = [[], []]; // [startConnections, endConnections]
            
            // Cache the total arc length for speed calculations
            this.totalLength = this.calculateTotalLength();
            
            // Pre-compute arc length table for accurate t-to-distance mapping
            this.arcLengthTable = this.buildArcLengthTable();
        }
        
        /**
         * Get the number of curve segments (points.length - 1)
         */
        get segmentCount() {
            return Math.max(0, this.points.length - 1);
        }
        
        /**
         * Evaluate position on the path at global parameter t (0 to 1)
         * @param {number} t - Parameter from 0 (start) to 1 (end)
         * @returns {Object} {x, y} position
         */
        getPosition(t) {
            if (this.points.length < 2) {
                return this.points[0] || { x: 0, y: 0 };
            }
            
            t = Math.max(0, Math.min(1, t));
            
            // Map t to segment and local t
            const totalSegments = this.segmentCount;
            const scaledT = t * totalSegments;
            const segmentIndex = Math.min(Math.floor(scaledT), totalSegments - 1);
            const localT = scaledT - segmentIndex;
            
            const { p0, p1, p2, p3 } = getSegmentControlPoints(this.points, segmentIndex);
            return catmullRom(p0, p1, p2, p3, localT);
        }
        
        /**
         * Get tangent vector at parameter t
         * @param {number} t - Parameter from 0 to 1
         * @returns {Object} {x, y} tangent vector (normalized)
         */
        getTangent(t) {
            if (this.points.length < 2) {
                return { x: 1, y: 0 };
            }
            
            t = Math.max(0, Math.min(1, t));
            
            const totalSegments = this.segmentCount;
            const scaledT = t * totalSegments;
            const segmentIndex = Math.min(Math.floor(scaledT), totalSegments - 1);
            const localT = scaledT - segmentIndex;
            
            const { p0, p1, p2, p3 } = getSegmentControlPoints(this.points, segmentIndex);
            const tangent = catmullRomTangent(p0, p1, p2, p3, localT);
            
            // Normalize
            const len = Math.hypot(tangent.x, tangent.y);
            if (len < 0.0001) return { x: 1, y: 0 };
            return { x: tangent.x / len, y: tangent.y / len };
        }
        
        /**
         * Get normal vector (perpendicular to tangent) at parameter t
         * @param {number} t - Parameter from 0 to 1
         * @returns {Object} {x, y} normal vector pointing left of travel direction
         */
        getNormal(t) {
            const tangent = this.getTangent(t);
            // Rotate 90 degrees counter-clockwise
            return { x: -tangent.y, y: tangent.x };
        }
        
        /**
         * Get rotation angle at parameter t (for vehicle orientation)
         * @param {number} t - Parameter from 0 to 1
         * @returns {number} Angle in radians
         */
        getAngle(t) {
            const tangent = this.getTangent(t);
            return Math.atan2(tangent.y, tangent.x);
        }
        
        /**
         * Get position offset by lane
         * @param {number} t - Parameter along path
         * @param {number} laneIndex - 0 for center, positive for right, negative for left
         * @returns {Object} {x, y} position
         */
        getLanePosition(t, laneIndex = 0) {
            const pos = this.getPosition(t);
            if (laneIndex === 0) return pos;
            
            const normal = this.getNormal(t);
            const offset = laneIndex * this.laneWidth;
            return {
                x: pos.x + normal.x * offset,
                y: pos.y + normal.y * offset
            };
        }
        
        /**
         * Calculate approximate total arc length of the path
         */
        calculateTotalLength() {
            if (this.points.length < 2) return 0;
            
            let length = 0;
            const steps = this.segmentCount * 20; // 20 samples per segment
            let prevPos = this.getPosition(0);
            
            for (let i = 1; i <= steps; i++) {
                const t = i / steps;
                const pos = this.getPosition(t);
                length += Math.hypot(pos.x - prevPos.x, pos.y - prevPos.y);
                prevPos = pos;
            }
            
            return length;
        }
        
        /**
         * Build arc length lookup table for accurate distance-based movement
         */
        buildArcLengthTable() {
            const table = [{ t: 0, length: 0 }];
            const steps = Math.max(50, this.segmentCount * 20);
            let totalLength = 0;
            let prevPos = this.getPosition(0);
            
            for (let i = 1; i <= steps; i++) {
                const t = i / steps;
                const pos = this.getPosition(t);
                totalLength += Math.hypot(pos.x - prevPos.x, pos.y - prevPos.y);
                table.push({ t, length: totalLength });
                prevPos = pos;
            }
            
            return table;
        }
        
        /**
         * Convert a distance along the path to a t parameter
         * @param {number} distance - Distance from start
         * @returns {number} t parameter (0-1)
         */
        distanceToT(distance) {
            if (distance <= 0) return 0;
            if (distance >= this.totalLength) return 1;
            
            // Binary search in arc length table
            let lo = 0, hi = this.arcLengthTable.length - 1;
            while (lo < hi - 1) {
                const mid = Math.floor((lo + hi) / 2);
                if (this.arcLengthTable[mid].length < distance) {
                    lo = mid;
                } else {
                    hi = mid;
                }
            }
            
            // Interpolate between lo and hi
            const loEntry = this.arcLengthTable[lo];
            const hiEntry = this.arcLengthTable[hi];
            const segmentLength = hiEntry.length - loEntry.length;
            if (segmentLength < 0.0001) return loEntry.t;
            
            const fraction = (distance - loEntry.length) / segmentLength;
            return loEntry.t + fraction * (hiEntry.t - loEntry.t);
        }
        
        /**
         * Convert t parameter to distance along path
         * @param {number} t - Parameter (0-1)
         * @returns {number} Distance from start
         */
        tToDistance(t) {
            if (t <= 0) return 0;
            if (t >= 1) return this.totalLength;
            
            // Find bracketing entries
            for (let i = 1; i < this.arcLengthTable.length; i++) {
                if (this.arcLengthTable[i].t >= t) {
                    const lo = this.arcLengthTable[i - 1];
                    const hi = this.arcLengthTable[i];
                    const fraction = (t - lo.t) / (hi.t - lo.t);
                    return lo.length + fraction * (hi.length - lo.length);
                }
            }
            
            return this.totalLength;
        }
        
        /**
         * Get start position
         */
        getStart() {
            return this.points[0] || { x: 0, y: 0 };
        }
        
        /**
         * Get end position
         */
        getEnd() {
            return this.points[this.points.length - 1] || { x: 0, y: 0 };
        }
        
        /**
         * Add a connection at an endpoint
         * @param {number} endpoint - 0 for start, 1 for end
         * @param {number} otherPathId - ID of connected path
         * @param {number} otherEndpoint - Which end of other path (0 or 1)
         */
        addConnection(endpoint, otherPathId, otherEndpoint) {
            this.connections[endpoint].push({
                pathId: otherPathId,
                endpoint: otherEndpoint
            });
        }
    }
    
    // =========================================================================
    // JUNCTION CLASS
    // =========================================================================
    
    /**
     * Junction - An intersection point where multiple paths meet
     */
    class Junction {
        constructor(position) {
            this.id = junctionIdCounter++;
            this.position = { x: position.x, y: position.y };
            this.connectedPaths = []; // Array of {pathId, endpoint}
            this.type = 'crossing'; // 'crossing', 'merge', 'split', 'endpoint'
        }
        
        /**
         * Add a path connection to this junction
         * @param {number} pathId - ID of the path
         * @param {number} endpoint - 0 for path start, 1 for path end
         */
        addPath(pathId, endpoint) {
            // Avoid duplicates
            const exists = this.connectedPaths.some(
                c => c.pathId === pathId && c.endpoint === endpoint
            );
            if (!exists) {
                this.connectedPaths.push({ pathId, endpoint });
                this.updateType();
            }
        }
        
        /**
         * Update junction type based on connections
         */
        updateType() {
            const count = this.connectedPaths.length;
            if (count <= 1) {
                this.type = 'endpoint';
            } else if (count === 2) {
                this.type = 'merge';
            } else {
                this.type = 'crossing';
            }
        }
        
        /**
         * Get all paths that a vehicle could continue onto from a given incoming path
         * @param {number} incomingPathId - The path the vehicle is coming from
         * @param {number} incomingEndpoint - Which end of incoming path (0 or 1)
         * @returns {Array} Array of {pathId, endpoint, path} for valid continuations
         */
        getOutgoingPaths(incomingPathId, incomingEndpoint) {
            const outgoing = [];
            
            for (const conn of this.connectedPaths) {
                // Skip the incoming path
                if (conn.pathId === incomingPathId) continue;
                
                // Get the path
                const path = window.curvedPaths.find(p => p.id === conn.pathId);
                if (!path) continue;
                
                // For outgoing, the vehicle enters at conn.endpoint
                // If path is oneway, vehicle can only enter at endpoint 0 (start)
                if (path.isOneway && conn.endpoint !== 0) continue;
                
                outgoing.push({
                    pathId: conn.pathId,
                    endpoint: conn.endpoint,
                    path: path
                });
            }
            
            return outgoing;
        }
    }
    
    // =========================================================================
    // CURVED VEHICLE CLASS
    // =========================================================================
    
    /**
     * CurvedVehicle - A vehicle that follows curved paths
     */
    class CurvedVehicle {
        constructor(pathId, options = {}) {
            this.id = vehicleIdCounter++;
            this.pathId = pathId;
            this.t = options.startT || 0; // Position along path (0-1)
            this.speed = 0; // Current speed in pixels per second
            this.maxSpeed = options.maxSpeed || 80; // Max speed in pixels per second
            this.acceleration = options.acceleration || 40;
            this.deceleration = options.deceleration || 80;
            this.width = options.width || 15;
            this.length = options.length || 30;
            this.color = options.color || this.randomColor();
            this.laneOffset = options.laneOffset || 0; // Offset from center of path
            
            // Direction: 1 = forward along path, -1 = backward
            this.direction = options.direction || 1;
            
            // State
            this.state = 'moving'; // 'moving', 'waiting', 'stopped'
            this.waitTimer = 0;
            
            // Spawn and despawn tracking for CSV recording
            // Use simulation time if available, otherwise 0
            this.spawnTime = (typeof window !== 'undefined' && typeof window.simulationTime === 'number') 
                ? window.simulationTime : 0;
            this.despawnTime = null; // Set when vehicle is removed
            
            // Cache position and angle
            this.position = { x: 0, y: 0 };
            this.angle = 0;
            this.updatePositionCache();
        }
        
        randomColor() {
            const colors = ['#ff6b6b', '#4ecdc4', '#45b7d1', '#96ceb4', '#ffeaa7', '#dfe6e9', '#fd79a8', '#a29bfe'];
            return colors[Math.floor(Math.random() * colors.length)];
        }
        
        /**
         * Get the current path object
         */
        getPath() {
            return window.curvedPaths.find(p => p.id === this.pathId);
        }
        
        /**
         * Update cached position and angle
         */
        updatePositionCache() {
            const path = this.getPath();
            if (!path) return;
            
            // Get position with lane offset
            const effectiveT = this.direction === 1 ? this.t : (1 - this.t);
            this.position = path.getLanePosition(effectiveT, this.laneOffset);
            this.angle = path.getAngle(effectiveT);
            if (this.direction === -1) {
                this.angle += Math.PI; // Reverse direction
            }
        }
        
        /**
         * Update vehicle state (called each frame)
         * @param {number} dt - Delta time in seconds
         */
        update(dt) {
            const path = this.getPath();
            if (!path) return;
            
            if (this.state === 'waiting') {
                this.waitTimer -= dt;
                if (this.waitTimer <= 0) {
                    this.state = 'moving';
                }
                return;
            }
            
            if (this.state === 'stopped') return;
            
            // Check for vehicles ahead
            const vehicleAhead = this.getVehicleAhead();
            const distanceToVehicle = vehicleAhead ? vehicleAhead.distance : Infinity;
            
            // Calculate target speed based on obstacles
            let targetSpeed = this.maxSpeed;
            
            // Slow down for vehicles ahead
            const safeDistance = this.length * 2;
            if (distanceToVehicle < safeDistance * 3) {
                // Proportional slowdown
                const ratio = Math.max(0, (distanceToVehicle - safeDistance) / (safeDistance * 2));
                targetSpeed = this.maxSpeed * ratio;
            }
            
            // Check if approaching end of path
            const distanceToEnd = (1 - this.t) * path.totalLength;
            if (distanceToEnd < 100) {
                // Check for connected paths
                const endpoint = this.direction === 1 ? 1 : 0;
                const connections = path.connections[endpoint];
                
                if (connections.length === 0) {
                    // Dead end - slow down and stop
                    targetSpeed = Math.min(targetSpeed, distanceToEnd * 0.5);
                    if (distanceToEnd < 5) {
                        this.state = 'stopped';
                        this.speed = 0;
                        return;
                    }
                }
            }
            
            // Apply acceleration/deceleration
            if (this.speed < targetSpeed) {
                this.speed = Math.min(targetSpeed, this.speed + this.acceleration * dt);
            } else if (this.speed > targetSpeed) {
                this.speed = Math.max(targetSpeed, this.speed - this.deceleration * dt);
            }
            
            // Move along path
            const distanceTraveled = this.speed * dt;
            const currentDistance = path.tToDistance(this.t);
            const newDistance = currentDistance + distanceTraveled * this.direction;
            
            // Check if we've reached the end
            if (newDistance >= path.totalLength) {
                // Try to continue to next path
                const endpoint = this.direction === 1 ? 1 : 0;
                const nextPath = this.chooseNextPath(endpoint);
                
                if (nextPath) {
                    const overflow = newDistance - path.totalLength;
                    this.pathId = nextPath.pathId;
                    this.t = nextPath.path.distanceToT(overflow);
                    this.direction = nextPath.endpoint === 0 ? 1 : -1;
                } else {
                    this.t = 1;
                    this.state = 'stopped';
                }
            } else if (newDistance <= 0) {
                // Reached start going backwards
                const endpoint = 0;
                const nextPath = this.chooseNextPath(endpoint);
                
                if (nextPath) {
                    const overflow = -newDistance;
                    this.pathId = nextPath.pathId;
                    this.t = 1 - nextPath.path.distanceToT(overflow);
                    this.direction = nextPath.endpoint === 0 ? 1 : -1;
                } else {
                    this.t = 0;
                    this.state = 'stopped';
                }
            } else {
                this.t = path.distanceToT(newDistance);
            }
            
            this.updatePositionCache();
        }
        
        /**
         * Choose next path at a junction
         * @param {number} endpoint - Which end we're at (0 or 1)
         * @returns {Object|null} {pathId, endpoint, path} or null
         */
        chooseNextPath(endpoint) {
            const path = this.getPath();
            if (!path) return null;
            
            const connections = path.connections[endpoint];
            if (connections.length === 0) return null;
            
            // Filter valid connections
            const validConnections = connections.filter(conn => {
                const nextPath = window.curvedPaths.find(p => p.id === conn.pathId);
                if (!nextPath) return false;
                // For oneway paths, can only enter at start (endpoint 0)
                if (nextPath.isOneway && conn.endpoint !== 0) return false;
                return true;
            }).map(conn => ({
                ...conn,
                path: window.curvedPaths.find(p => p.id === conn.pathId)
            }));
            
            if (validConnections.length === 0) return null;
            
            // Random choice for now (could be smarter)
            return validConnections[Math.floor(Math.random() * validConnections.length)];
        }
        
        /**
         * Find the nearest vehicle ahead on the same path
         * @returns {Object|null} {vehicle, distance} or null
         */
        getVehicleAhead() {
            const path = this.getPath();
            if (!path) return null;
            
            let closest = null;
            let closestDist = Infinity;
            
            const myDistance = path.tToDistance(this.t);
            
            for (const other of window.curvedVehicles) {
                if (other.id === this.id) continue;
                if (other.pathId !== this.pathId) continue;
                if (other.laneOffset !== this.laneOffset) continue; // Different lane
                
                const otherDistance = path.tToDistance(other.t);
                const diff = this.direction === 1 
                    ? otherDistance - myDistance 
                    : myDistance - otherDistance;
                
                if (diff > 0 && diff < closestDist) {
                    closestDist = diff;
                    closest = other;
                }
            }
            
            return closest ? { vehicle: closest, distance: closestDist } : null;
        }
        
        /**
         * Render the vehicle
         * @param {CanvasRenderingContext2D} ctx
         * @param {number} offsetX - View offset X
         * @param {number} offsetY - View offset Y
         */
        render(ctx, offsetX = 0, offsetY = 0) {
            const screenX = this.position.x - offsetX;
            const screenY = this.position.y - offsetY;
            
            // Skip if off screen
            if (screenX < -50 || screenX > ctx.canvas.width + 50 ||
                screenY < -50 || screenY > ctx.canvas.height + 50) {
                return;
            }
            
            ctx.save();
            ctx.translate(screenX, screenY);
            ctx.rotate(this.angle);
            
            // Draw vehicle body
            ctx.fillStyle = this.color;
            ctx.fillRect(-this.length / 2, -this.width / 2, this.length, this.width);
            
            // Draw front indicator
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(this.length / 2 - 5, -this.width / 2 + 2, 4, this.width - 4);
            
            // Draw windows
            ctx.fillStyle = '#333333';
            ctx.fillRect(-this.length / 4, -this.width / 2 + 3, this.length / 3, this.width - 6);
            
            ctx.restore();
        }
    }
    
    // =========================================================================
    // PATH MANAGEMENT FUNCTIONS
    // =========================================================================
    
    /**
     * Create a new curved path from an array of points
     * @param {Array} points - Array of {x, y} control points
     * @param {Object} options - Path options
     * @returns {CurvedPath} The created path
     */
    function createCurvedPath(points, options = {}) {
        const path = new CurvedPath(points, options);
        window.curvedPaths.push(path);
        return path;
    }
    
    /**
     * Create a junction at a position
     * @param {Object} position - {x, y}
     * @returns {Junction}
     */
    function createJunction(position) {
        const junction = new Junction(position);
        window.junctions.push(junction);
        return junction;
    }
    
    /**
     * Find or create a junction near a position
     * @param {Object} position - {x, y}
     * @param {number} threshold - Distance threshold to consider same junction
     * @returns {Junction}
     */
    function findOrCreateJunction(position, threshold = 30) {
        for (const junction of window.junctions) {
            const dist = Math.hypot(junction.position.x - position.x, junction.position.y - position.y);
            if (dist < threshold) {
                return junction;
            }
        }
        return createJunction(position);
    }
    
    /**
     * Connect two paths at their endpoints via a junction
     * @param {CurvedPath} path1 
     * @param {number} endpoint1 - 0 for start, 1 for end
     * @param {CurvedPath} path2 
     * @param {number} endpoint2 - 0 for start, 1 for end
     */
    function connectPaths(path1, endpoint1, path2, endpoint2) {
        // Add mutual connections
        path1.addConnection(endpoint1, path2.id, endpoint2);
        path2.addConnection(endpoint2, path1.id, endpoint1);
        
        // Find/create junction
        const pos1 = endpoint1 === 0 ? path1.getStart() : path1.getEnd();
        const pos2 = endpoint2 === 0 ? path2.getStart() : path2.getEnd();
        const avgPos = { x: (pos1.x + pos2.x) / 2, y: (pos1.y + pos2.y) / 2 };
        
        const junction = findOrCreateJunction(avgPos);
        junction.addPath(path1.id, endpoint1);
        junction.addPath(path2.id, endpoint2);
    }
    
    /**
     * Auto-connect all path endpoints that are close together
     * For one-way paths, only connect END->START (flow direction)
     * @param {number} threshold - Distance threshold
     */
    function autoConnectPaths(threshold = 30) {
        const paths = window.curvedPaths;
        
        for (let i = 0; i < paths.length; i++) {
            for (let j = 0; j < paths.length; j++) {
                if (i === j) continue;
                
                const pathA = paths[i];
                const pathB = paths[j];
                
                // For one-way paths: END of A can connect to START of B
                // This allows traffic to flow from A into B
                const posAEnd = pathA.getEnd();
                const posBStart = pathB.getStart();
                
                const dist = Math.hypot(posAEnd.x - posBStart.x, posAEnd.y - posBStart.y);
                if (dist < threshold) {
                    const alreadyConnected = pathA.connections[1].some(
                        c => c.pathId === pathB.id && c.endpoint === 0
                    );
                    if (!alreadyConnected) {
                        // Connect A's end (1) to B's start (0)
                        pathA.addConnection(1, pathB.id, 0);
                        pathB.addConnection(0, pathA.id, 1);
                        
                        // Create junction
                        const avgPos = { 
                            x: (posAEnd.x + posBStart.x) / 2, 
                            y: (posAEnd.y + posBStart.y) / 2 
                        };
                        const junction = findOrCreateJunction(avgPos, threshold);
                        junction.addPath(pathA.id, 1);
                        junction.addPath(pathB.id, 0);
                    }
                }
            }
        }
    }
    
    /**
     * Spawn a vehicle on a random path
     * @param {Object} options - Vehicle options
     * @returns {CurvedVehicle}
     */
    function spawnCurvedVehicle(options = {}) {
        if (window.curvedPaths.length === 0) return null;
        
        // Pick random path
        const pathIndex = Math.floor(Math.random() * window.curvedPaths.length);
        const path = window.curvedPaths[pathIndex];
        
        const vehicle = new CurvedVehicle(path.id, {
            startT: Math.random() * 0.3, // Start near beginning
            maxSpeed: 50 + Math.random() * 50,
            ...options
        });
        
        window.curvedVehicles.push(vehicle);
        return vehicle;
    }
    
    /**
     * Spawn a vehicle at a specific path and position
     * @param {number} pathId 
     * @param {number} t - Position (0-1)
     * @param {Object} options 
     * @returns {CurvedVehicle}
     */
    function spawnVehicleAt(pathId, t = 0, options = {}) {
        const vehicle = new CurvedVehicle(pathId, {
            startT: t,
            ...options
        });
        window.curvedVehicles.push(vehicle);
        return vehicle;
    }
    
    /**
     * Update all vehicles
     * @param {number} dt - Delta time in seconds
     */
    function updateCurvedVehicles(dt) {
        for (const vehicle of window.curvedVehicles) {
            vehicle.update(dt);
        }
        
        // Remove stopped vehicles that have been stopped for a while
        // (optional cleanup)
    }
    
    /**
     * Render all curved paths
     * @param {CanvasRenderingContext2D} ctx 
     * @param {number} offsetX 
     * @param {number} offsetY 
     */
    function renderCurvedPaths(ctx, offsetX = 0, offsetY = 0) {
        for (const path of window.curvedPaths) {
            renderPath(ctx, path, offsetX, offsetY);
        }
        
        // Render junctions
        for (const junction of window.junctions) {
            renderJunction(ctx, junction, offsetX, offsetY);
        }
    }
    
    /**
     * Render a single path
     */
    function renderPath(ctx, path, offsetX, offsetY) {
        if (path.points.length < 2) return;
        
        // Check if any part of path is visible (rough bounding box)
        let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
        for (const pt of path.points) {
            minX = Math.min(minX, pt.x);
            maxX = Math.max(maxX, pt.x);
            minY = Math.min(minY, pt.y);
            maxY = Math.max(maxY, pt.y);
        }
        minX -= 50; maxX += 50; minY -= 50; maxY += 50;
        
        if (maxX < offsetX || minX > offsetX + ctx.canvas.width ||
            maxY < offsetY || minY > offsetY + ctx.canvas.height) {
            return;
        }
        
        ctx.save();
        
        // Draw the curve
        ctx.strokeStyle = path.color;
        ctx.lineWidth = 3;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        
        ctx.beginPath();
        const startPos = path.getPosition(0);
        ctx.moveTo(startPos.x - offsetX, startPos.y - offsetY);
        
        // Sample the curve
        const steps = Math.max(20, path.segmentCount * 10);
        for (let i = 1; i <= steps; i++) {
            const t = i / steps;
            const pos = path.getPosition(t);
            ctx.lineTo(pos.x - offsetX, pos.y - offsetY);
        }
        ctx.stroke();
        
        // Draw direction arrows along the path
        const arrowPositions = [0.25, 0.5, 0.75];
        for (const arrowT of arrowPositions) {
            if (path.totalLength < 80 && arrowT !== 0.5) continue; // Skip extra arrows on short paths
            
            const pos = path.getPosition(arrowT);
            const tangent = path.getTangent(arrowT);
            
            ctx.fillStyle = '#00aa00';
            ctx.beginPath();
            const ax = pos.x - offsetX;
            const ay = pos.y - offsetY;
            const arrowSize = 6;
            
            ctx.moveTo(ax + tangent.x * arrowSize, ay + tangent.y * arrowSize);
            ctx.lineTo(ax - tangent.x * arrowSize - tangent.y * arrowSize * 0.6, 
                      ay - tangent.y * arrowSize + tangent.x * arrowSize * 0.6);
            ctx.lineTo(ax - tangent.x * arrowSize + tangent.y * arrowSize * 0.6, 
                      ay - tangent.y * arrowSize - tangent.x * arrowSize * 0.6);
            ctx.closePath();
            ctx.fill();
        }
        
        // Draw start (green circle) and end (red circle) markers
        const endPos = path.getEnd();
        
        // Start marker (hollow green circle) - where vehicles enter
        ctx.strokeStyle = '#00ff00';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(startPos.x - offsetX, startPos.y - offsetY, 5, 0, Math.PI * 2);
        ctx.stroke();
        
        // End marker (hollow red circle) - where vehicles exit
        ctx.strokeStyle = '#ff4444';
        ctx.beginPath();
        ctx.arc(endPos.x - offsetX, endPos.y - offsetY, 5, 0, Math.PI * 2);
        ctx.stroke();
        
        // Show connection count at endpoints
        const startConns = path.connections[0].length;
        const endConns = path.connections[1].length;
        
        // Fill start circle if connected (green filled = has incoming traffic)
        if (startConns > 0) {
            ctx.fillStyle = 'rgba(0, 255, 0, 0.5)';
            ctx.beginPath();
            ctx.arc(startPos.x - offsetX, startPos.y - offsetY, 5, 0, Math.PI * 2);
            ctx.fill();
        }
        
        // Fill end circle if connected (red filled = has outgoing traffic)
        if (endConns > 0) {
            ctx.fillStyle = 'rgba(255, 68, 68, 0.5)';
            ctx.beginPath();
            ctx.arc(endPos.x - offsetX, endPos.y - offsetY, 5, 0, Math.PI * 2);
            ctx.fill();
        }
        
        ctx.restore();
    }
    
    /**
     * Render a junction (only crossings with 3+ paths)
     */
    function renderJunction(ctx, junction, offsetX, offsetY) {
        // Only render major junctions (3+ connections)
        if (junction.connectedPaths.length < 3) return;
        
        const x = junction.position.x - offsetX;
        const y = junction.position.y - offsetY;
        
        // Skip if off screen
        if (x < -20 || x > ctx.canvas.width + 20 ||
            y < -20 || y > ctx.canvas.height + 20) {
            return;
        }
        
        ctx.save();
        
        // Draw junction indicator
        ctx.fillStyle = '#ffaa00';
        ctx.globalAlpha = 0.3;
        ctx.beginPath();
        ctx.arc(x, y, 15, 0, Math.PI * 2);
        ctx.fill();
        
        ctx.restore();
    }
    
    /**
     * Render all vehicles
     */
    function renderCurvedVehicles(ctx, offsetX = 0, offsetY = 0) {
        for (const vehicle of window.curvedVehicles) {
            vehicle.render(ctx, offsetX, offsetY);
        }
    }
    
    /**
     * Clear all curved paths and vehicles
     */
    function clearCurvedPaths() {
        window.curvedPaths = [];
        window.junctions = [];
        window.curvedVehicles = [];
        pathIdCounter = 0;
        junctionIdCounter = 0;
        vehicleIdCounter = 0;
    }
    
    // =========================================================================
    // OSM IMPORT INTEGRATION
    // =========================================================================
    
    /**
     * Import roads from OSM data as curved paths
     * Uses spatial proximity to merge road endpoints instead of exact coordinate matching
     * @param {Array} roadElements - OSM way elements with geometry
     * @param {Function} geoToCanvas - Coordinate conversion function
     * @param {Object} options - Import options
     */
    function importOSMRoadsAsCurvedPaths(roadElements, geoToCanvas, options = {}) {
        const {
            simplificationTolerance = 5,
            laneSpacing = 30,
            connectionThreshold = 40,
            nodeSnapDistance = 15  // Distance to consider two points the same node
        } = options;
        
        // Clear existing paths
        clearCurvedPaths();
        
        console.log(`Processing ${roadElements.length} OSM road elements...`);
        
        // Step 1: Convert all roads to canvas coordinates
        const roadSegments = [];
        
        roadElements.forEach((road, roadIdx) => {
            if (!road.geometry || road.geometry.length < 2) return;
            
            const isOneway = road.tags.oneway === 'yes' || road.tags.oneway === '1';
            const isReverse = road.tags.oneway === '-1';
            
            // Convert geometry to canvas coordinates
            const points = road.geometry.map(pt => geoToCanvas(pt.lon, pt.lat));
            
            roadSegments.push({
                id: roadSegments.length,
                points: points.map(p => ({ x: p.x, y: p.y })),
                isOneway,
                isReverse,
                used: false
            });
        });
        
        console.log(`Converted ${roadSegments.length} road segments`);
        
        // Step 2: Build nodes using spatial proximity
        // Each node represents a unique location where road endpoints meet
        const nodes = []; // {x, y, segmentEnds: [{segId, isStart}]}
        
        function findOrCreateNode(x, y) {
            // Find existing node within snap distance
            for (const node of nodes) {
                const dist = Math.hypot(node.x - x, node.y - y);
                if (dist < nodeSnapDistance) {
                    return node;
                }
            }
            // Create new node
            const node = { x, y, segmentEnds: [] };
            nodes.push(node);
            return node;
        }
        
        // Register all segment endpoints with nodes
        roadSegments.forEach(seg => {
            const startPt = seg.points[0];
            const endPt = seg.points[seg.points.length - 1];
            
            const startNode = findOrCreateNode(startPt.x, startPt.y);
            startNode.segmentEnds.push({ segId: seg.id, isStart: true });
            seg.startNode = startNode;
            
            const endNode = findOrCreateNode(endPt.x, endPt.y);
            endNode.segmentEnds.push({ segId: seg.id, isStart: false });
            seg.endNode = endNode;
        });
        
        console.log(`Created ${nodes.length} unique nodes`);
        
        // Step 3: Classify nodes
        // Junction: 1 segment end (dead end) or 3+ segment ends (intersection)
        // Merge: exactly 2 segment ends (road continues through)
        nodes.forEach(node => {
            node.isJunction = node.segmentEnds.length !== 2;
            node.isMerge = node.segmentEnds.length === 2;
        });
        
        const junctionCount = nodes.filter(n => n.isJunction).length;
        const mergeCount = nodes.filter(n => n.isMerge).length;
        console.log(`Nodes: ${junctionCount} junctions, ${mergeCount} merge points`);
        
        // Step 4: Trace continuous paths from junction to junction
        const tracedPaths = [];
        
        roadSegments.forEach(seg => {
            if (seg.used) return;
            
            // Start with this segment
            let pathPoints = [...seg.points];
            seg.used = true;
            
            // Trace forward from end
            let currentNode = seg.endNode;
            let prevSegId = seg.id;
            
            while (currentNode.isMerge) {
                // Find the other segment at this node
                const otherEnd = currentNode.segmentEnds.find(e => e.segId !== prevSegId);
                if (!otherEnd) break;
                
                const nextSeg = roadSegments[otherEnd.segId];
                if (nextSeg.used) break;
                
                nextSeg.used = true;
                
                // Determine direction and append points
                if (otherEnd.isStart) {
                    // Entered at start of next segment, traverse forward
                    pathPoints.push(...nextSeg.points.slice(1));
                    currentNode = nextSeg.endNode;
                } else {
                    // Entered at end of next segment, traverse backward
                    const reversedPoints = [...nextSeg.points].reverse();
                    pathPoints.push(...reversedPoints.slice(1));
                    currentNode = nextSeg.startNode;
                }
                
                prevSegId = nextSeg.id;
            }
            
            // Trace backward from start
            currentNode = seg.startNode;
            prevSegId = seg.id;
            
            while (currentNode.isMerge) {
                const otherEnd = currentNode.segmentEnds.find(e => e.segId !== prevSegId);
                if (!otherEnd) break;
                
                const nextSeg = roadSegments[otherEnd.segId];
                if (nextSeg.used) break;
                
                nextSeg.used = true;
                
                if (otherEnd.isStart) {
                    // Other segment's START is here, it goes: here -> endNode
                    // We want to prepend points from endNode back to (but not including) here
                    const reversedPoints = [...nextSeg.points].reverse();
                    // reversedPoints = [endNode, ..., here], we want [endNode, ..., justBeforeHere]
                    pathPoints.unshift(...reversedPoints.slice(0, -1));
                    currentNode = nextSeg.endNode;
                } else {
                    // Other segment's END is here, it goes: startNode -> here
                    // We want to prepend points from startNode to (but not including) here
                    // points = [startNode, ..., here], we want [startNode, ..., justBeforeHere]
                    pathPoints.unshift(...nextSeg.points.slice(0, -1));
                    currentNode = nextSeg.startNode;
                }
                
                prevSegId = nextSeg.id;
            }
            
            if (pathPoints.length >= 2) {
                tracedPaths.push(pathPoints);
            }
        });
        
        console.log(`Traced ${tracedPaths.length} continuous paths`);
        
        // Step 5: Create curved paths
        tracedPaths.forEach(pathPoints => {
            // Apply Douglas-Peucker simplification
            const simplified = douglasPeuckerSimplify(pathPoints, simplificationTolerance);
            
            if (simplified.length < 2) return;
            
            const cleanPoints = simplified.map(p => ({ x: p.x, y: p.y }));
            
            // Create bidirectional paths
            const forwardPoints = offsetCurve(cleanPoints, laneSpacing / 2);
            createCurvedPath(forwardPoints, { isOneway: true, color: '#00ff00' });
            
            const backwardPoints = offsetCurve(cleanPoints, -laneSpacing / 2).reverse();
            createCurvedPath(backwardPoints, { isOneway: true, color: '#00ff00' });
        });
        
        // Step 6: Connect paths at junctions with increased threshold
        autoConnectPaths(connectionThreshold);
        
        // Step 7: Snap connected endpoints together for visual continuity
        snapConnectedEndpoints();
        
        console.log(`Created ${window.curvedPaths.length} curved paths and ${window.junctions.length} junctions`);
    }
    
    /**
     * Snap endpoints of connected paths together so they visually connect
     */
    function snapConnectedEndpoints() {
        for (const path of window.curvedPaths) {
            for (let endpoint = 0; endpoint <= 1; endpoint++) {
                const connections = path.connections[endpoint];
                if (connections.length === 0) continue;
                
                // Get this endpoint's position
                const myPos = endpoint === 0 ? path.getStart() : path.getEnd();
                
                // Average with all connected endpoints
                let sumX = myPos.x;
                let sumY = myPos.y;
                let count = 1;
                
                for (const conn of connections) {
                    const otherPath = window.curvedPaths.find(p => p.id === conn.pathId);
                    if (!otherPath) continue;
                    
                    const otherPos = conn.endpoint === 0 ? otherPath.getStart() : otherPath.getEnd();
                    sumX += otherPos.x;
                    sumY += otherPos.y;
                    count++;
                }
                
                const avgX = sumX / count;
                const avgY = sumY / count;
                
                // Move this endpoint to average
                if (endpoint === 0) {
                    path.points[0] = { x: avgX, y: avgY };
                } else {
                    path.points[path.points.length - 1] = { x: avgX, y: avgY };
                }
            }
        }
        
        // Rebuild arc length tables after snapping
        for (const path of window.curvedPaths) {
            path.totalLength = path.calculateTotalLength();
            path.arcLengthTable = path.buildArcLengthTable();
        }
    }
    
    /**
     * Offset a curve by a fixed distance, handling corners with miter joins
     * This creates proper corners instead of gaps
     */
    function offsetCurve(points, offset) {
        if (points.length < 2) return points;
        if (points.length === 2) {
            // Simple case: just offset the two points
            const dx = points[1].x - points[0].x;
            const dy = points[1].y - points[0].y;
            const len = Math.hypot(dx, dy);
            if (len < 0.1) return points;
            
            const nx = -dy / len;
            const ny = dx / len;
            
            return [
                { x: points[0].x + nx * offset, y: points[0].y + ny * offset },
                { x: points[1].x + nx * offset, y: points[1].y + ny * offset }
            ];
        }
        
        const result = [];
        const n = points.length;
        
        // Calculate normals for each segment
        const normals = [];
        for (let i = 0; i < n - 1; i++) {
            const dx = points[i + 1].x - points[i].x;
            const dy = points[i + 1].y - points[i].y;
            const len = Math.hypot(dx, dy);
            if (len < 0.1) {
                // Very short segment, use previous normal or default
                normals.push(normals.length > 0 ? normals[normals.length - 1] : { x: 0, y: 1 });
            } else {
                normals.push({ x: -dy / len, y: dx / len });
            }
        }
        
        // First point: just offset by first segment's normal
        result.push({
            x: points[0].x + normals[0].x * offset,
            y: points[0].y + normals[0].y * offset
        });
        
        // Middle points: use miter join
        for (let i = 1; i < n - 1; i++) {
            const n1 = normals[i - 1];
            const n2 = normals[i];
            
            // Average normal (bisector direction)
            let avgNx = n1.x + n2.x;
            let avgNy = n1.y + n2.y;
            let avgLen = Math.hypot(avgNx, avgNy);
            
            if (avgLen < 0.1) {
                // Normals are opposite (180 degree turn) - use perpendicular
                avgNx = n1.x;
                avgNy = n1.y;
                avgLen = 1;
            } else {
                avgNx /= avgLen;
                avgNy /= avgLen;
            }
            
            // Calculate miter length (how far to extend the offset)
            // miter_length = offset / cos(half_angle)
            const dot = n1.x * n2.x + n1.y * n2.y;
            const cosHalfAngle = Math.sqrt((1 + dot) / 2);
            
            let miterLength = offset;
            if (cosHalfAngle > 0.1) {
                miterLength = offset / cosHalfAngle;
                // Limit miter length to prevent spikes at sharp angles
                miterLength = Math.min(miterLength, Math.abs(offset) * 3);
            }
            
            result.push({
                x: points[i].x + avgNx * miterLength,
                y: points[i].y + avgNy * miterLength
            });
        }
        
        // Last point: just offset by last segment's normal
        result.push({
            x: points[n - 1].x + normals[n - 2].x * offset,
            y: points[n - 1].y + normals[n - 2].y * offset
        });
        
        return result;
    }
    
    /**
     * Fix self-intersections in an offset curve (happens at sharp inside corners)
     * This is now mostly handled by the miter join logic, but keep for safety
     */
    function fixSelfIntersections(points, offset) {
        return points; // Miter joins should handle this
    }
    
    /**
     * Douglas-Peucker line simplification
     */
    function douglasPeuckerSimplify(points, tolerance) {
        if (points.length <= 2) return points;
        
        let maxDist = 0;
        let maxIndex = 0;
        const first = points[0];
        const last = points[points.length - 1];
        
        for (let i = 1; i < points.length - 1; i++) {
            const dist = pointToLineDistance(points[i], first, last);
            if (dist > maxDist) {
                maxDist = dist;
                maxIndex = i;
            }
        }
        
        if (maxDist > tolerance) {
            const left = douglasPeuckerSimplify(points.slice(0, maxIndex + 1), tolerance);
            const right = douglasPeuckerSimplify(points.slice(maxIndex), tolerance);
            return left.slice(0, -1).concat(right);
        } else {
            return [first, last];
        }
    }
    
    /**
     * Calculate perpendicular distance from point to line
     */
    function pointToLineDistance(point, lineStart, lineEnd) {
        const dx = lineEnd.x - lineStart.x;
        const dy = lineEnd.y - lineStart.y;
        const lenSq = dx * dx + dy * dy;
        
        if (lenSq === 0) {
            return Math.hypot(point.x - lineStart.x, point.y - lineStart.y);
        }
        
        const t = Math.max(0, Math.min(1, 
            ((point.x - lineStart.x) * dx + (point.y - lineStart.y) * dy) / lenSq
        ));
        
        const nearestX = lineStart.x + t * dx;
        const nearestY = lineStart.y + t * dy;
        return Math.hypot(point.x - nearestX, point.y - nearestY);
    }
    
    /**
     * Offset a polyline perpendicular to its direction
     * @param {Array} points - Array of {x, y}
     * @param {number} offset - Offset distance (positive = left, negative = right)
     * @returns {Array} Offset points
     */
    function offsetPolyline(points, offset) {
        if (points.length < 2) return points;
        
        const result = [];
        
        for (let i = 0; i < points.length; i++) {
            let normal;
            
            if (i === 0) {
                // Use direction to next point
                const dx = points[1].x - points[0].x;
                const dy = points[1].y - points[0].y;
                const len = Math.hypot(dx, dy);
                normal = len > 0 ? { x: -dy / len, y: dx / len } : { x: 0, y: 1 };
            } else if (i === points.length - 1) {
                // Use direction from previous point
                const dx = points[i].x - points[i - 1].x;
                const dy = points[i].y - points[i - 1].y;
                const len = Math.hypot(dx, dy);
                normal = len > 0 ? { x: -dy / len, y: dx / len } : { x: 0, y: 1 };
            } else {
                // Average normals from both segments
                const dx1 = points[i].x - points[i - 1].x;
                const dy1 = points[i].y - points[i - 1].y;
                const len1 = Math.hypot(dx1, dy1);
                const n1 = len1 > 0 ? { x: -dy1 / len1, y: dx1 / len1 } : { x: 0, y: 1 };
                
                const dx2 = points[i + 1].x - points[i].x;
                const dy2 = points[i + 1].y - points[i].y;
                const len2 = Math.hypot(dx2, dy2);
                const n2 = len2 > 0 ? { x: -dy2 / len2, y: dx2 / len2 } : { x: 0, y: 1 };
                
                normal = { x: (n1.x + n2.x) / 2, y: (n1.y + n2.y) / 2 };
                const nLen = Math.hypot(normal.x, normal.y);
                if (nLen > 0) {
                    normal.x /= nLen;
                    normal.y /= nLen;
                }
            }
            
            result.push({
                x: points[i].x + normal.x * offset,
                y: points[i].y + normal.y * offset
            });
        }
        
        return result;
    }
    
    // =========================================================================
    // EXPOSE TO GLOBAL SCOPE
    // =========================================================================
    
    window.CurvedPath = CurvedPath;
    window.Junction = Junction;
    window.CurvedVehicle = CurvedVehicle;
    
    window.createCurvedPath = createCurvedPath;
    window.createJunction = createJunction;
    window.findOrCreateJunction = findOrCreateJunction;
    window.connectPaths = connectPaths;
    window.autoConnectPaths = autoConnectPaths;
    window.clearCurvedPaths = clearCurvedPaths;
    
    window.spawnCurvedVehicle = spawnCurvedVehicle;
    window.spawnVehicleAt = spawnVehicleAt;
    window.updateCurvedVehicles = updateCurvedVehicles;
    
    window.renderCurvedPaths = renderCurvedPaths;
    window.renderCurvedVehicles = renderCurvedVehicles;
    
    window.importOSMRoadsAsCurvedPaths = importOSMRoadsAsCurvedPaths;
    
})();
