        // Agent class
        class Agent {
            constructor(x, y, type = 1) {
                // Assign a unique identifier to each agent.  This ID is
                // incremented for every new agent instance and allows
                // deterministic tracking when recording simulation data.
                this.id = Agent.nextId++;
                this.x = x;
                this.y = y;
                this.type = type;
                this.radius = 8;
                this.maxSpeed = maxSpeed;
                this.vx = 0;
                this.vy = 0;
                this.angle = 0;
                this.spawnTime = Date.now(); // Track spawn time for escape time calculation
                
                // Enhanced collision avoidance
                // Adjust the personal space based on agent type.  Social‑force
                // agents (Type 10) reserve a larger comfort zone to encourage
                // earlier lateral manoeuvres when approaching other agents.
                this.personalSpace = (type === 10) ? 40 : 20;
                this.lookAheadTime = 2.0;
                this.collisionAvoidanceForce = { x: 0, y: 0 };
                this.separationForce = { x: 0, y: 0 };
                this.wallRepulsionForce = { x: 0, y: 0 };
                this.desiredVelocity = { x: 0, y: 0 };
                
                // Pathfinding
                this.currentPath = null;
                this.currentWaypoint = 0;
                this.lastPathRequest = 0;
                // Agents will now throttle how often they request a new path based on
                // whether the underlying pathfinding grid has changed.  The global
                // window.pathVersion counter is incremented whenever updatePathfinding()
                // runs (e.g. when walls/fires/destinations change or when minimap
                // expansions occur).  Each agent tracks the last version it was
                // calculated against and only requests a new path when the version
                // differs or when it becomes stuck.  pathRequestInterval is still
                // defined to support older behaviour but is no longer used for
                // Type 2 (informed navigator) or Type 1 (random explorer) agents.
                this.pathRequestInterval = pathfindingFreq * 1000;
                this.lastKnownPathVersion = 0;
                this.hasReachedDestination = false;
                
                // Type 2 specific properties
                // Treat Type 8 agents like Type 2 for exploration behaviour
                // Type 9 (Realistic Walker) behaves like a Type 2 informed navigator.
                // Include type 9 in exploring state so that agents can wander when no destination.
                this.isExploring = (type === 2 || type === 8 || type === 11);
                this.canSeeDestination = false;
                this.destinationCheckTimer = 0;
                this.destinationCheckInterval = 500; // Check every 500ms
                this.randomTarget = null;
                this.randomTargetTimer = 0;
                this.randomTargetInterval = 3000; // Change target every 3 seconds

                // Record the minimap index for this agent.  When adding an
                // agent while map mode is active, window.activeMiniMapIndex
                // indicates which minimap is selected.  Agents are drawn
                // only when their mapIndex matches the active minimap.  If
                // undefined, default to 0.
                this.mapIndex = (typeof window !== 'undefined' && typeof window.activeMiniMapIndex === 'number') ? window.activeMiniMapIndex : 0;
                
                 // Type 3 specific properties
                this.targetAgent = null; // The agent this follower is targeting
                this.followingDistance = 25; // Preferred distance to maintain from target
                this.targetSearchTimer = 0;
                this.targetSearchInterval = 1000; // Search for new target every 1 second
                this.lastTargetPosition = null;
                
                // Type 0 specific properties (Smart Agents)
                this.isSmartAgent = type === 0;
                this.stuckDetectionThreshold = 0.05; // Much lower speed threshold - only truly stopped agents
                this.stuckTimeThreshold = 3000; // Increased to 3 seconds before considering stuck
                
                // Queue properties
                this.isQueuing = false;
                this.queuePosition = null;
                this.queueTarget = null;
                this.explorationRadius = 60; // How far to explore when stuck
                this.explorationAngle = 0; // Current exploration direction
                this.explorationTimer = 0;
                this.explorationInterval = 1500; // How long to explore in one direction
                this.isExploringAroundObstacle = false;
                this.lastStuckPosition = null;
                this.avoidanceMemory = []; // Remember recent stuck positions
                this.memoryDuration = 5000; // How long to remember stuck positions
                
                // Line-of-sight system for Type 0 agents
                this.visibleWalls = []; // Walls this agent can see
                this.visibleFires = []; // Fires this agent can see
                this.visionRange = 200; // Increased vision range so they can see obstacles better
                this.lastVisionUpdate = 0;
                this.visionUpdateInterval = 500; // Update vision every 500ms
                this.knownObstacles = new Set(); // Track known obstacle IDs
                
                // === Lightweight Anti-Oscillation System for Type 0 ===
                // Simple direction history for oscillation detection (just last 5 angles)
                this.directionHistory = []; // Last 5 movement directions
                this.lastRecordedAngle = 0;
                this.directionRecordInterval = 500; // ms between recording directions
                this.lastDirectionRecord = 0;
                
                // Oscillation detection
                this.oscillationCount = 0; // Counts direction reversals
                this.isOscillating = false;
                
                // Wall-following mode (activated when oscillating)
                this.wallFollowMode = false;
                this.wallFollowDirection = 1; // 1 = right-hand rule, -1 = left-hand rule
                this.wallFollowTimer = 0;
                this.wallFollowDuration = 5000; // How long to wall-follow before retrying normal nav
                
                // Momentum - prefer continuing in same direction
                this.lastGoodDirection = 0; // Last direction that made progress
                this.progressCheckPos = null; // Position when we last checked progress
                this.progressCheckTime = 0;
                this.progressCheckInterval = 2000; // Check progress every 2 seconds
                
                // Simple breadcrumb trail (just last 10 positions, checked infrequently)
                this.breadcrumbs = []; // [{x, y}] - max 10
                this.lastBreadcrumb = 0;
                this.breadcrumbInterval = 1000; // Drop breadcrumb every 1 second
                
                // Enhanced stuck detection for all agents
                this.stuckTimer = 0;
                this.lastPosition = { x: this.x, y: this.y };
                this.movementHistory = []; // Track recent positions
                this.historySize = 10;
                
                // Danger and death system
                this.dangerTimer = 0; // Time spent near fire
                this.dangerThreshold = 3000; // 3 seconds in milliseconds
                this.dangerDistance = 35; // Distance from fire considered dangerous
                this.isDead = false; // Death state
                this.deathTime = 0; // When the agent died
                
                // Escape system
                this.hasEscaped = false; // Escape state
                this.escapeTime = 0; // When the agent escaped
                
                // Formation system properties
                this.isInFormation = false;
                this.formationPosition = null;
                this.formationLeader = null;
                this.isFormationLeader = false;
                this.formationSpeed = 1.0;
                this.formationTolerance = 20;
                this.formationDestination = null;
                this.formationBasePosition = null;
                
        // Track whether this follower's leader has disappeared (escaped or died).
        // When true, the follower is allowed to navigate to the destination.
        this.leaderGone = false;

                // === Social Force Model support (Type 10) ===
                // Social‑force agents maintain their own path and waypoint index.
                // They periodically recompute their route to the nearest exit and
                // then use local forces to move toward a sub‑target on that path
                // while avoiding other agents and walls.
                this.sfmPath = null;
                this.sfmWaypointIndex = 0;
                this.lastSFMPathTime = 0;
                // How often (ms) to recompute the path.  Larger values reduce
                // computation cost but make the agent less responsive to changes.
                // Recompute the social‑force path more frequently (every 250ms).
                // A shorter interval makes the agent more responsive to moving
                // obstacles such as other agents.  A larger interval would
                // reduce computation but could cause the agent to follow stale
                // routes that lead into congested areas.
                this.sfmPathUpdateInterval = 250;
                // Remember the last goal (destination or temporary target) used for
                // pathfinding.  When the goal changes, the path should be
                // recalculated immediately.  This prevents agents from
                // continuing to follow a stale path when given a new right‑click
                // destination.  Initialised to null.
                this.sfmLastGoal = null;

                // Customise social‑force parameters for type 10 agents.  Extend
                // the projection horizon and neighbourhood radius used for
                // path planning to foresee potential collisions earlier.  The
                // default horizon of 1 second and radius of 2 grid cells
                // suffice for other agent types.
                this.sfmHorizon = (type === 10) ? 2.0 : 1.0;
                this.sfmGhostRadius = (type === 10) ? 3 : 2;
                // Increase replanning frequency for social‑force agents
                if (type === 10) {
                    this.sfmPathUpdateInterval = 200;
                }

                // Type 5 (Hive Mind) properties
                // No extra timers needed; these agents rely on the system to tell them when to recalculate paths.

        // Crosswalk waiting state for Type 8 agents.
        // When true, the agent is waiting at a crosswalk because it is not
        // currently in pedestrian mode.  While waiting, the agent will
        // stop moving and will resume only when the light turns green.
        this.isWaitingForCrosswalk = false;

        // Crosswalk tracking properties for Type 8 agents.  These
        // properties are used to remember which crosswalk an agent
        // first stopped at and whether they have already crossed it.
        // When an agent is first stopped at a waiting zone on side A
        // or B of a crosswalk, crosswalkIndex stores the crosswalk's
        // index in the global crosswalks array, crosswalkSide is set
        // to 'A' or 'B' accordingly, and crosswalkPassed is false.
        // After the crosswalk enters pedestrian mode and the agent
        // crosses, crosswalkPassed becomes true.  When returning from
        // the other side, the agent will not stop again at the
        // opposite waiting zone for the same crosswalk until they
        // leave the vicinity of that crosswalk and reset these flags.
        this.crosswalkIndex = null;
        this.crosswalkSide = null;
        this.crosswalkPassed = false;

        // Vision awareness for crosswalk detection (Type 8).
        // Indicates whether a crosswalk is currently inside this agent's
        // vision cone and near its intended path.  When true, the
        // drawing logic will render the agent in blue.
        this.crosswalkInSight = false;
        // Index of the crosswalk last seen (index in the global
        // `crosswalks` array).  Null when no crosswalk is in sight.
        this.crosswalkSeenIndex = null;

        // === Vision popup support (Type 8) ===
        // Popups store what the agent currently sees.  Each entry contains
        // the text to display (e.g. "sees crosswalk") and the time the
        // popup was created.  Popups are drawn near the agent and fade
        // away after five seconds while scrolling upward like movie
        // credits.  Only type 8 agents populate this array.
        this.popups = [];
        // Record the last time this agent detected each type of object.
        // This prevents spamming repeated popups if the object remains in
        // sight.  Keys correspond to the object types we check: crosswalk,
        // car, road and trafficLight.  trafficLight is triggered when
        // the agent sees a crosswalk with an associated traffic light
        // state (i.e. crosswalk.state is defined).  Each entry stores
        // the timestamp of the last popup so we can throttle new
        // messages to one every 5 seconds per type.
        this.lastSeenTimes = {
            crosswalk: 0,
            car: 0,
            road: 0,
            trafficLight: 0,
            onCrosswalk: 0,
            offCrosswalk: 0,
        };

        // Remember the last traffic light state seen along with the index of the
        // crosswalk that provided it.  This allows us to trigger a new
        // popup when the crosswalk state changes or when a new crosswalk
        // comes into view.  Without storing these values, we would
        // throttle repeated popups solely based on time, missing state
        // transitions that occur while the agent is still watching.
        this.lastTrafficLightState = undefined;
        this.lastTrafficLightIndex = null;

        // Indicates whether this agent is currently stopped because a
        // crosswalk within its vision cone is in a non-pedestrian mode
        // (Car or Halt) and the agent has not yet crossed it.  When
        // true, the agent's velocity is set to zero at the start of
        // each update and the agent will ignore navigation until the
        // traffic light switches to pedestrian mode (state 2).  Once
        // the light changes to pedestrian, this flag resets and the
        // agent resumes movement at its normal speed.
        this.isVisionStopped = false;

        // Store the original maximum speed so that it can be restored
        // after temporary adjustments (e.g. doubling speed on crosswalks).
        this.originalMaxSpeed = this.maxSpeed;

        // Track whether the agent is currently on a crosswalk.  This
        // boolean is updated each frame via updateCrosswalkStatus() and
        // used early in update() to determine behaviour.  The index of
        // the crosswalk the agent is on (if any) is stored separately.
        this.currentlyOnCrosswalk = false;
        this.onCrosswalkIndex = null;

        // When true, the agent's speed has been temporarily doubled
        // because it is crossing during a halt or car state.  This flag
        // ensures we only modify maxSpeed when necessary.
        this.doubleSpeedActive = false;
            }
            
            update(deltaTime) {
                // If agent is dead or escaped, don't update anything
                if (this.isDead || this.hasEscaped) {
                    return;
                }
                
                // Check if agent has reached the exit
                const nearestDestination = window.getNearestDestination ? window.getNearestDestination(this.x, this.y, this) : null;
                if (nearestDestination && this.distanceTo(nearestDestination.x, nearestDestination.y) < nearestDestination.radius) {
                    this.escape();
                    return;
                }
                
                // Check danger from fire
                this.updateDangerTimer(deltaTime);
                
                // If agent died from fire exposure, stop updating
                if (this.isDead) {
                    return;
                }
                
                // Reset forces
                this.collisionAvoidanceForce = { x: 0, y: 0 };
                this.separationForce = { x: 0, y: 0 };
                this.wallRepulsionForce = { x: 0, y: 0 };
                this.desiredVelocity = { x: 0, y: 0 };

                // =============================================================
                // Early crosswalk handling for Type 8 agents
                // Before performing navigation and other behaviours, update
                // crosswalk occupancy (silently) and then evaluate whether
                // to stop or adjust speed based on crosswalk visibility and
                // traffic light state.  If the agent is currently on a
                // crosswalk, it will never stop due to the light.  When the
                // light is in car (0) or halt (3) mode and the agent has
                // not yet crossed, agents not on the crosswalk will stop.
                // Agents on the crosswalk will instead double their speed
                // during these modes until they leave the crosswalk.  When
                // the light changes to pedestrian (2) or leaves the vision
                // cone, any temporary stops are lifted and speed is restored.
                if (this.type === 1 || this.type === 8 || this.type === 11) {
                    // Update crosswalk occupancy for this frame without
                    // generating popups.  This sets currentlyOnCrosswalk and
                    // onCrosswalkIndex so that behaviour decisions below
                    // reflect the agent's position at the start of the frame.
                    this.updateCrosswalkStatus(true);
                    // Update crosswalkInSight and crosswalkSeenIndex for
                    // current frame.  This ensures we have up‑to‑date
                    // information about crosswalks ahead for decision making.
                    this.checkCrosswalkInVisionAlongPath();
                    if (this.currentlyOnCrosswalk) {
                        // When on a crosswalk, never stop due to a light.
                        this.isVisionStopped = false;
                        // Determine the state of the crosswalk we are on
                        let cw = null;
                        if (this.onCrosswalkType === 'vp' && this.onCrosswalkIndex !== null && 
                            typeof window !== 'undefined' && window.vehiclePathCrosswalks && 
                            Array.isArray(window.vehiclePathCrosswalks)) {
                            const idx = this.onCrosswalkIndex;
                            if (idx >= 0 && idx < window.vehiclePathCrosswalks.length) {
                                cw = window.vehiclePathCrosswalks[idx];
                            }
                        } else if (this.onCrosswalkIndex !== null && typeof crosswalks !== 'undefined' && Array.isArray(crosswalks)) {
                            const idx = this.onCrosswalkIndex;
                            if (idx >= 0 && idx < crosswalks.length) {
                                cw = crosswalks[idx];
                            }
                        }
                        
                        // Determine if we need to speed up
                        // Speed up (2x) if:
                        // 1. Light is not pedestrian (state != 2) - need to clear quickly
                        // 2. Pedestrian mode but <= 1 second remaining - need to hurry
                        const timeRemaining = cw ? (cw.timeRemaining || 5) : 5;
                        const needToHurry = cw && (cw.state !== 2 || (cw.state === 2 && timeRemaining <= 1));
                        
                        if (needToHurry) {
                            // Double speed to clear crosswalk quickly
                            if (!this.doubleSpeedActive) {
                                this.originalMaxSpeed = this.originalMaxSpeed || this.maxSpeed;
                                this.maxSpeed = this.originalMaxSpeed * 2;
                                this.doubleSpeedActive = true;
                                // Popup for running across crosswalk
                                if (this.type === 11 || this.type === 8 || this.type === 1) {
                                    this.createPopup('hurrying!');
                                }
                            }
                        } else {
                            // Restore original speed if previously doubled
                            if (this.doubleSpeedActive) {
                                this.maxSpeed = this.originalMaxSpeed;
                                this.doubleSpeedActive = false;
                            }
                        }
                    } else {
                        // Not on a crosswalk: ensure any temporary speed boost is cleared
                        if (this.doubleSpeedActive) {
                            this.maxSpeed = this.originalMaxSpeed;
                            this.doubleSpeedActive = false;
                        }
                        // Determine if we should stop due to a crosswalk ahead
                        let cwVis = null;
                        let stopDueToVision = false;
                        
                        // Get cell size for distance calculations
                        let cellSizeForCw = 40;
                        if (typeof gridManager !== 'undefined' && gridManager && gridManager.cellSize) {
                            cellSizeForCw = gridManager.cellSize;
                        }
                        
                        if (this.crosswalkInSight && this.crosswalkSeenIndex !== null) {
                            const idx = this.crosswalkSeenIndex;
                            const seenType = this.crosswalkSeenType || 'road';
                            
                            // Check regular road crosswalks
                            if (seenType === 'road' && typeof crosswalks !== 'undefined' && Array.isArray(crosswalks)) {
                                if (idx >= 0 && idx < crosswalks.length) {
                                    cwVis = crosswalks[idx];
                                    // NEW LOGIC: Only allow crossing during pedestrian state (2) with > 1 second remaining
                                    // Stop if: not pedestrian state OR pedestrian state but <= 1 second remaining
                                    if (cwVis && !this.crosswalkPassed) {
                                        const timeRemaining = cwVis.timeRemaining || 5;
                                        if (cwVis.state !== 2 || (cwVis.state === 2 && timeRemaining <= 1)) {
                                            stopDueToVision = true;
                                        }
                                    }
                                }
                            }
                            // Check VP crosswalks
                            else if (seenType === 'vp' && typeof window !== 'undefined' && window.vehiclePathCrosswalks && Array.isArray(window.vehiclePathCrosswalks)) {
                                if (idx >= 0 && idx < window.vehiclePathCrosswalks.length) {
                                    cwVis = window.vehiclePathCrosswalks[idx];
                                    // NEW LOGIC: Only allow crossing during pedestrian state (2) with > 1 second remaining
                                    if (cwVis && !this.crosswalkPassed) {
                                        const timeRemaining = cwVis.timeRemaining || 5;
                                        if (cwVis.state !== 2 || (cwVis.state === 2 && timeRemaining <= 1)) {
                                            stopDueToVision = true;
                                        }
                                    }
                                }
                            }
                            // Check VP traffic lights
                            else if (seenType === 'vp_tl' && typeof window !== 'undefined' && window.vpTrafficLights && Array.isArray(window.vpTrafficLights)) {
                                if (idx >= 0 && idx < window.vpTrafficLights.length) {
                                    cwVis = window.vpTrafficLights[idx];
                                    if (cwVis && (cwVis.state === 0 || cwVis.state === 3) && !this.crosswalkPassed) {
                                        stopDueToVision = true;
                                        
                                        // Exception: If agent is already on or very near the crosswalk (within 2 cells),
                                        // allow them to cross immediately even during slow/halt states
                                        const linkedCwX = cwVis.linkedCrosswalkX || cwVis.x;
                                        const linkedCwY = cwVis.linkedCrosswalkY || cwVis.y;
                                        const distToCw = Math.hypot(this.x - linkedCwX, this.y - linkedCwY);
                                        const nearThreshold = cellSizeForCw * 2;  // 2 cells
                                        if (distToCw <= nearThreshold) {
                                            stopDueToVision = false;
                                            // Double speed to cross quickly
                                            if (!this.doubleSpeedActive) {
                                                this.originalMaxSpeed = this.originalMaxSpeed || this.maxSpeed;
                                                this.maxSpeed = this.originalMaxSpeed * 1.5;
                                                this.doubleSpeedActive = true;
                                                // Type 11 popup for running across crosswalk
                                                if (this.type === 11) {
                                                    this.createPopup('running');
                                                }
                                            }
                                        }
                                    }
                                }
                            }
                        }
                        if (stopDueToVision) {
                            // Type 11 popup for waiting at crosswalk (only on transition)
                            if (!this.isVisionStopped && this.type === 11) {
                                this.createPopup('waiting');
                            }
                            this.isVisionStopped = true;
                        } else {
                            // If previously stopped by vision and the crosswalk
                            // state has turned pedestrian with >1 second remaining
                            // or the crosswalk is no longer in sight, clear the stop flag.
                            if (this.isVisionStopped) {
                                if (!cwVis) {
                                    this.isVisionStopped = false;
                                } else if (cwVis.state === 2) {
                                    const timeRemaining = cwVis.timeRemaining || 5;
                                    if (timeRemaining > 1) {
                                        this.isVisionStopped = false;
                                    }
                                }
                            }
                        }
                        if (this.isVisionStopped) {
                            // Halt movement immediately and skip the rest of this update.
                            this.desiredVelocity.x = 0;
                            this.desiredVelocity.y = 0;
                            this.vx = 0;
                            this.vy = 0;
                            return;
                        }
                    }
                }
                
                // Update navigation
                this.updateNavigation(deltaTime);
                // ===== Crosswalk traffic light behaviour =====
                // For crosswalk aware agents (Type 8), use a waiting zone
                // approach.  If the agent is within the waiting zone of a
                // non-pedestrian crosswalk, it stops completely.  Other
                // Type 8 agents that are close to a waiting agent will
                // also stop to form a queue.  Agents resume moving
                // automatically when the crosswalk enters pedestrian mode.
                if (this.type === 1 || this.type === 8 || this.type === 11) {
                    let waiting = false;
                    let cwInfo = null;
                    // If the agent is currently on a crosswalk, we do not wait
                    // even if the light is red.  Agents already on the
                    // crosswalk should continue moving and may be subject to
                    // speed adjustments handled earlier.  Clear any waiting
                    // status in this case.
                    if (this.currentlyOnCrosswalk) {
                        waiting = false;
                        this.isWaitingForCrosswalk = false;
                    } else {
                        // First, if this agent is currently waiting for a crosswalk
                        // and that crosswalk has switched to pedestrian mode with
                        // more than 1 second remaining, clear waiting and mark as passed.
                        // This allows agents to resume movement when the light turns green.
                        if (this.isWaitingForCrosswalk && this.crosswalkIndex !== null && Array.isArray(crosswalks) && crosswalks[this.crosswalkIndex]) {
                            const cw = crosswalks[this.crosswalkIndex];
                            const timeRemaining = cw.timeRemaining || 5;
                            if (cw.state === 2 && timeRemaining > 1) {
                                this.crosswalkPassed = true;
                                this.isWaitingForCrosswalk = false;
                            }
                        }
                        if (typeof getCrosswalkWaitingInfo === 'function') {
                            cwInfo = getCrosswalkWaitingInfo(this);
                        }
                        // Determine if we should wait based on crosswalk state and agent history
                        if (cwInfo) {
                            // If this is a new crosswalk (or first stop), record it
                            if (this.crosswalkIndex === null || this.crosswalkIndex !== cwInfo.crosswalkArrayIndex) {
                                this.crosswalkIndex = cwInfo.crosswalkArrayIndex;
                                this.crosswalkSide = cwInfo.side;
                                this.crosswalkPassed = false;
                            }
                            const cw = crosswalks && crosswalks[cwInfo.crosswalkArrayIndex];
                            const timeRemaining = cw ? (cw.timeRemaining || 5) : 5;
                            // Agents can only cross during pedestrian state (2) with > 1 second remaining
                            // Wait if: not pedestrian state OR pedestrian with <= 1 second remaining
                            if (cw && (cw.state !== 2 || (cw.state === 2 && timeRemaining <= 1))) {
                                if (!this.crosswalkPassed) {
                                    waiting = true;
                                }
                            } else if (cw && cw.state === 2 && timeRemaining > 1) {
                                // Crosswalk is in pedestrian mode with enough time; if we were waiting, mark as passed
                                if (this.isWaitingForCrosswalk) {
                                    this.crosswalkPassed = true;
                                    this.isWaitingForCrosswalk = false;
                                }
                            }
                        }
                        // If not explicitly waiting due to the crosswalk, check queueing behind other waiting agents
                        if (!waiting && typeof agents !== 'undefined' && Array.isArray(agents)) {
                            const queueThreshold = 50;
                            for (const other of agents) {
                                if (!other || other === this) continue;
                                if (other.type === 8 && other.isWaitingForCrosswalk) {
                                    const dx = other.x - this.x;
                                    const dy = other.y - this.y;
                                    if (Math.hypot(dx, dy) < queueThreshold) {
                                        waiting = true;
                                        break;
                                    }
                                }
                            }
                        }
                    }
                    // Update waiting state
                    this.isWaitingForCrosswalk = waiting;
                    if (waiting) {
                        this.desiredVelocity.x = 0;
                        this.desiredVelocity.y = 0;
                        this.vx = 0;
                        this.vy = 0;
                        return;
                    }
                }
                
                // Apply enhanced collision avoidance - skip for agents at their queue position
                // Also skip for Type 6 (flowfield) and Type 7 (flowfield reverse) - they have no collision
                if (!this.isInGateQueue && this.type !== 6 && this.type !== 7) {
                    this.applyEnhancedCollisionAvoidance(deltaTime);
                }
                
                // For Type 6/7 flowfield agents: directly apply desiredVelocity to vx/vy
                // (no collision avoidance overhead, just pure flowfield following)
                if (this.type === 6 || this.type === 7) {
                    this.vx = this.desiredVelocity.x;
                    this.vy = this.desiredVelocity.y;
                }
                
                // Apply movement - skip for agents in gate queue to keep them fixed in place
                if (!this.isInGateQueue) {
                    this.applyMovement(deltaTime);
                }
                
                // Type 6: simple sand-like position correction after movement
                if (this.type === 6) {
                    this.applyAgentSeparation();
                }
                
                // Apply enhanced wall collision prevention - skip for agents in gate queue
                // Also skip for Type 6/7 flowfield agents - they have no collision
                if (!this.isInGateQueue && this.type !== 6 && this.type !== 7) {
                    this.enforceWallBoundaries();
                }
                
                // Update angle for rendering
                if (Math.abs(this.vx) > 0.1 || Math.abs(this.vy) > 0.1) {
                    this.angle = Math.atan2(this.vy, this.vx);
                }

                // Update crosswalk vision for Type 8 agents.  After updating
                // the facing angle we check whether there is a crosswalk
                // within the agent's vision cone and along its current
                // intended path.  If so, crosswalkInSight will be set to
                // true and crosswalkSeenIndex will contain the index of
                // that crosswalk.  Otherwise both are reset.
                if (this.type === 1 || this.type === 8 || this.type === 11) {
                    // Update crosswalk vision along the intended path for colour logic.
                    this.checkCrosswalkInVisionAlongPath();
                    // Perform generic sight detection for popups: crosswalks, cars and roads
                    // will be marked as seen when within the vision cone (ignoring occlusion).
                    this.updateSight();
                }
                
                // Keep agents within the bounds of the global map rather than just
                // the visible canvas.  When minimaps are enabled the global
                // grid spans multiple visible canvases.  Clamp using the
                // grid dimensions if available.
                if (typeof gridManager !== 'undefined' && gridManager) {
                    this.x = Math.max(this.radius, Math.min(gridManager.width - this.radius, this.x));
                    this.y = Math.max(this.radius, Math.min(gridManager.height - this.radius, this.y));
                } else {
                    this.x = Math.max(this.radius, Math.min(canvas.width - this.radius, this.x));
                    this.y = Math.max(this.radius, Math.min(canvas.height - this.radius, this.y));
                }
                /*
                 * Additional clamp to prevent agents from entering hidden minimap regions
                 * has been removed.  Previously this block would forcibly move an agent
                 * into the nearest visible minimap cell whenever it stepped into a
                 * hidden or out‑of‑range region.  This caused agents to teleport
                 * across canvases and invalidated their paths, leading to frequent
                 * path recalculations and stuttering motion.  With a multi‑canvas
                 * grid the global world spans multiple canvases; agents should
                 * remain in whatever cell they occupy even if it is not currently
                 * visible.  Pathfinding already treats hidden regions as blocked in
                 * the underlying grid via updatePathfinding(), so agents will not
                 * attempt to traverse void areas.  Leaving this code disabled
                 * preserves agent positions across canvases without teleportation.
                 */
                
                // Check if stuck
                this.checkIfStuck(deltaTime);

                // Avoid collisions with vehicles by treating them as solid objects.
                // Vehicles occupy a rectangular area roughly 3×4 grid cells in size.
                // Agents occupy a circular area roughly 3×3 grid cells.  If an
                // agent and a vehicle overlap these solid footprints, push the
                // agent away from the vehicle.  This prevents agents and
                // vehicles from occupying the same space without modifying
                // pathfinding.  Collision resolution is applied at the end
                // of the update to avoid interfering with other forces.
                // Skip for agents in gate queue to keep them fixed in place.
                // Skip for Type 6/7 flowfield agents - they have no collision.
                if (!this.isInGateQueue && this.type !== 6 && this.type !== 7 && typeof vehicles !== 'undefined' && vehicles) {
                    // Determine cell size for footprint sizing
                    let cSize = 40;
                    if (typeof gridManager !== 'undefined' && gridManager && typeof gridManager.cellSize === 'number') {
                        cSize = gridManager.cellSize;
                    }
                    const agentSolidRadius = 1.5 * cSize;
                    const vehicleSolidHalf = 2 * cSize; // approximate half diagonal of 3x4 cells
                    for (const veh of vehicles) {
                        const dx = this.x - veh.x;
                        const dy = this.y - veh.y;
                        const dist = Math.sqrt(dx * dx + dy * dy);
                        const minDist = agentSolidRadius + vehicleSolidHalf;
                        if (dist < minDist && dist > 1e-3) {
                            const overlap = minDist - dist;
                            const nx = dx / dist;
                            const ny = dy / dist;
                            // Push agent out of the overlapping region
                            this.x += nx * overlap;
                            this.y += ny * overlap;
                        }
                    }
                }
            }
            
            updateNavigation(deltaTime) {
                // Update movement history for stuck detection
                this.updateMovementHistory();
                
                // FORMATION MOVEMENT LOGIC - Priority over all other behaviors
                if (this.isInFormation && this.formationPosition) {
                    this.updateFormationMovement(deltaTime);
                    return; // Formation movement takes priority
                }
                
                // Handle temporary destination from right‑click movement
                if (this.tempDestination) {
                    // For social‑force agents (Type 10), we continue to use
                    // the specialised path planning and force model.  The
                    // updateType10Navigation method will treat tempDestination
                    // as the goal and compute a ghost‑aware path followed by
                    // social force navigation.  Skip the generic A* handling.
                    if (this.type === 10) {
                        this.updateType10Navigation(deltaTime);
                        return;
                    }

                    const dx = this.tempDestination.x - this.x;
                    const dy = this.tempDestination.y - this.y;
                    const distance = Math.sqrt(dx * dx + dy * dy);

                    if (distance < 10) {
                        // Reached temporary destination, clear it
                        this.tempDestination = null;
                        this.currentPath = null;
                    } else {
                        // Use smoothed A* pathfinding to reach temporary destination
                        if (pathManager && (!this.currentPath || this.currentPath.length === 0 || 
                            Date.now() - this.lastPathRequest > 1000)) {
                            this.currentPath = pathManager.getPath(this.x, this.y, this.tempDestination.x, this.tempDestination.y);
                            this.lastPathRequest = Date.now();
                        }

                        if (this.currentPath && this.currentPath.length > 0) {
                            // Follow the smoothed path
                            const target = this.currentPath[0];
                            const targetDx = target.x - this.x;
                            const targetDy = target.y - this.y;
                            const targetDistance = Math.sqrt(targetDx * targetDx + targetDy * targetDy);

                            if (targetDistance < 10) {
                                // Reached current waypoint, move to next
                                this.currentPath.shift();
                            }

                            if (targetDistance > 0) {
                                this.desiredVelocity.x = (targetDx / targetDistance) * this.maxSpeed;
                                this.desiredVelocity.y = (targetDy / targetDistance) * this.maxSpeed;
                            }
                        } else {
                            // Fallback to direct movement if pathfinding fails
                            this.desiredVelocity.x = (dx / distance) * this.maxSpeed;
                            this.desiredVelocity.y = (dy / distance) * this.maxSpeed;
                        }
                    }
                    return; // Skip normal navigation when moving to temp destination for other types
                }
                
                // Handle queue behavior with spatial positioning
                if (this.isQueuing && this.queuePosition) {
                    // Move to assigned queue position first
                    const dx = this.queuePosition.x - this.x;
                    const dy = this.queuePosition.y - this.y;
                    const distanceToPosition = Math.sqrt(dx * dx + dy * dy);
                    
                    if (distanceToPosition > 5) {
                        // Use A* pathfinding to reach queue position
                        if (pathManager && (!this.currentPath || this.currentPath.length === 0)) {
                            this.currentPath = pathManager.getPath(this.x, this.y, this.queuePosition.x, this.queuePosition.y);
                        }
                        
                        if (this.currentPath && this.currentPath.length > 0) {
                            // Follow the path
                            const target = this.currentPath[0];
                            const targetDx = target.x - this.x;
                            const targetDy = target.y - this.y;
                            const targetDistance = Math.sqrt(targetDx * targetDx + targetDy * targetDy);
                            
                            if (targetDistance < 10) {
                                // Reached current waypoint, move to next
                                this.currentPath.shift();
                            }
                            
                            if (targetDistance > 0) {
                                this.desiredVelocity.x = (targetDx / targetDistance) * this.maxSpeed;
                                this.desiredVelocity.y = (targetDy / targetDistance) * this.maxSpeed;
                            }
                        } else {
                            // Fallback to direct movement if pathfinding fails
                            this.desiredVelocity.x = (dx / distanceToPosition) * this.maxSpeed;
                            this.desiredVelocity.y = (dy / distanceToPosition) * this.maxSpeed;
                        }
                    } else {
                        // In position, clear path and wait for formation to complete
                        this.currentPath = null;
                        if (!window.queueFormationComplete) {
                            this.desiredVelocity.x = 0;
                            this.desiredVelocity.y = 0;
                        } else {
                            // Formation complete, follow leader or move to destination
                            if (this.isQueueHead) {
                                const nearestDestination = window.getNearestDestination ? window.getNearestDestination(this.x, this.y, this) : null;
                                if (nearestDestination) {
                                    // Queue head moves to destination using smoothed A* pathfinding
                                    const destDx = nearestDestination.x - this.x;
                                    const destDy = nearestDestination.y - this.y;
                                    const destDistance = Math.sqrt(destDx * destDx + destDy * destDy);
                                    
                                    if (destDistance > 5) {
                                        // Use smoothed A* pathfinding like Type 2 agents
                                        if (pathManager && (!this.currentPath || this.currentPath.length === 0 || 
                                            Date.now() - this.lastPathRequest > 1000)) {
                                            this.currentPath = pathManager.getPath(this.x, this.y, nearestDestination.x, nearestDestination.y);
                                            this.lastPathRequest = Date.now();
                                        }
                                        
                                        if (this.currentPath && this.currentPath.length > 0) {
                                            // Follow the smoothed path
                                            const target = this.currentPath[0];
                                            const targetDx = target.x - this.x;
                                            const targetDy = target.y - this.y;
                                            const targetDistance = Math.sqrt(targetDx * targetDx + targetDy * targetDy);
                                            
                                            if (targetDistance < 10) {
                                                // Reached current waypoint, move to next
                                                this.currentPath.shift();
                                            }
                                            
                                            if (targetDistance > 0) {
                                                this.desiredVelocity.x = (targetDx / targetDistance) * this.maxSpeed;
                                                this.desiredVelocity.y = (targetDy / targetDistance) * this.maxSpeed;
                                            }
                                        } else {
                                            // Fallback to direct movement if pathfinding fails
                                            this.desiredVelocity.x = (destDx / destDistance) * this.maxSpeed;
                                            this.desiredVelocity.y = (destDy / destDistance) * this.maxSpeed;
                                        }
                                    }
                                }
                            } else if (this.queueLeader) {
                                // Follow the leader using smoothed A* pathfinding like Type 2 agents
                                const leaderDx = this.queueLeader.x - this.x;
                                const leaderDy = this.queueLeader.y - this.y;
                                const leaderDistance = Math.sqrt(leaderDx * leaderDx + leaderDy * leaderDy);
                                const followDistance = 45; // Increased following distance to prevent crowding
                                
                                if (leaderDistance > followDistance + 5) {
                                    // Use smoothed A* pathfinding to follow the leader
                                    if (pathManager && (!this.currentPath || this.currentPath.length === 0 || 
                                        Date.now() - this.lastPathRequest > 1000)) {
                                        this.currentPath = pathManager.getPath(this.x, this.y, this.queueLeader.x, this.queueLeader.y);
                                        this.lastPathRequest = Date.now();
                                    }
                                    
                                    if (this.currentPath && this.currentPath.length > 0) {
                                        // Follow the smoothed path
                                        const target = this.currentPath[0];
                                        const targetDx = target.x - this.x;
                                        const targetDy = target.y - this.y;
                                        const targetDistance = Math.sqrt(targetDx * targetDx + targetDy * targetDy);
                                        
                                        if (targetDistance < 10) {
                                            // Reached current waypoint, move to next
                                            this.currentPath.shift();
                                        }
                                        
                                        if (targetDistance > 0) {
                                            this.desiredVelocity.x = (targetDx / targetDistance) * this.maxSpeed * 0.8;
                                            this.desiredVelocity.y = (targetDy / targetDistance) * this.maxSpeed * 0.8;
                                        }
                                    } else {
                                        // Fallback to direct movement if pathfinding fails
                                        this.desiredVelocity.x = (leaderDx / leaderDistance) * this.maxSpeed * 0.8;
                                        this.desiredVelocity.y = (leaderDy / leaderDistance) * this.maxSpeed * 0.8;
                                    }
                                } else {
                                    // Close enough to leader, maintain position
                                    this.desiredVelocity.x = 0;
                                    this.desiredVelocity.y = 0;
                                }
                            }
                        }
                    }
                } else if (this.isQueuing && this.queueTarget) {
                    // Chain-following logic: follow the target agent using smoothed A* pathfinding
                    const dx = this.queueTarget.x - this.x;
                    const dy = this.queueTarget.y - this.y;
                    const distance = Math.sqrt(dx * dx + dy * dy);
                    const followDistance = 45; // Increased following distance to prevent crowding
                    
                    if (distance > followDistance) {
                        // Use smoothed A* pathfinding to follow the target agent
                        if (pathManager && (!this.currentPath || this.currentPath.length === 0 || 
                            Date.now() - this.lastPathRequest > 1000)) {
                            this.currentPath = pathManager.getPath(this.x, this.y, this.queueTarget.x, this.queueTarget.y);
                            this.lastPathRequest = Date.now();
                        }
                        
                        if (this.currentPath && this.currentPath.length > 0) {
                            // Follow the smoothed path
                            const target = this.currentPath[0];
                            const targetDx = target.x - this.x;
                            const targetDy = target.y - this.y;
                            const targetDistance = Math.sqrt(targetDx * targetDx + targetDy * targetDy);
                            
                            if (targetDistance < 10) {
                                // Reached current waypoint, move to next
                                this.currentPath.shift();
                            }
                            
                            if (targetDistance > 0) {
                                this.desiredVelocity.x = (targetDx / targetDistance) * this.maxSpeed * 0.8;
                                this.desiredVelocity.y = (targetDy / targetDistance) * this.maxSpeed * 0.8;
                            }
                        } else {
                            // Fallback to direct movement if pathfinding fails
                            this.desiredVelocity.x = (dx / distance) * this.maxSpeed * 0.8;
                            this.desiredVelocity.y = (dy / distance) * this.maxSpeed * 0.8;
                        }
                    } else {
                        // Close enough to target, maintain position
                        this.desiredVelocity.x = 0;
                        this.desiredVelocity.y = 0;
                    }
                    return;
                }
                
                // Check if there's any destination (regular, grid, or gated)
                const hasRegularDest = window.getNearestDestination && window.getNearestDestination(this.x, this.y, this);
                const hasGridDest = window.gridDestinations && window.gridDestinations.length > 0;
                const hasGatedDest = window.gatedDestinations && window.gatedDestinations.length > 0;
                const hasAnyDestination = hasRegularDest || hasGridDest || hasGatedDest;
                
                if (!hasAnyDestination) {
                    if (this.type === 2 || this.type === 8) {
                        this.exploreRandomly(deltaTime);
                    } else if (this.type === 9 || this.type === 11) {
                        // Type 9 and 11 use RealisticWalker even when wandering
                        this.updateType9RealisticWalker(deltaTime);
                    } else if (this.type === 3) {
                        this.followNearestType1Agent(deltaTime);
                    } else if (this.type === 4) {
                        this.followNearestType2AgentWithPathfinding(deltaTime);
                    } else if (this.type === 0) {
                        // Type 0 agents explore when no destination
                        this.exploreRandomly(deltaTime);
                    }
                    return;
                }
                
                if (this.type === 0) {
                    // Type 0: Smart Agent - enhanced stuck detection and obstacle avoidance
                    this.updateType0Navigation(deltaTime);
                } else if (this.type === 1) {
                    // Type 1: Random Explorer - A* to random targets, switches when destination visible
                    this.updateType2Navigation(deltaTime);
                } else if (this.type === 2 || this.type === 8) {
                    // Type 2: Informed Navigator - knows whole map, uses A* pathfinding
                    // Type 8: Crosswalk Aware Navigator behaves identically to Type 2
                    this.updateType1Navigation();
                } else if (this.type === 9 || this.type === 11) {
                    // Type 9: Gate-Aware Navigator - A* pathfinding with gate queueing
                    // Can detect gates, queue at them, and reach gated destinations
                    this.updateType9GateAwareNavigation(deltaTime);
                } else if (this.type === 3) {
                    // Type 3: Follower - follows nearest Type 2 agent (Informed Navigator)
                    this.updateType3Navigation(deltaTime);
                } else if (this.type === 4) {
                    // Type 4: Smart Follower - uses A* to reach nearest Type 2 agent
                    this.updateType4Navigation(deltaTime);
                } else if (this.type === 5) {
                    // Type 5: Hive Mind - uses Universal Pathfinding System
                    this.updateType5Navigation();
                } else if (this.type === 6) {
                    // Type 6: Flowfield Agent
                    this.updateType6Navigation(deltaTime);
                } else if (this.type === 7) {
                    // Type 7: Global Agent - behaves like a flowfield agent when
                    // outside the currently active minimap region, and like a
                    // Type 2 informed navigator when inside the active region.
                    if (typeof this.updateType7Navigation === 'function') {
                        this.updateType7Navigation(deltaTime);
                    }
                } else if (this.type === 10) {
                    // Type 10: Literature Model 1 – employs a modified A* pathfinding
                    // algorithm along with social‑force‑style local interaction.  The
                    // agent periodically recomputes its path to the nearest exit
                    // and follows the resulting waypoints while using the existing
                    // collision avoidance system to handle repulsion from walls
                    // and other pedestrians.
                    this.updateType10Navigation(deltaTime);
                }
            }
            
            // Update danger timer based on proximity to fire
            updateDangerTimer(deltaTime) {
                let nearFire = false;
                
                // Check distance to all fires
                for (const fire of fires) {
                    const distance = this.distanceTo(fire.x, fire.y);
                    if (distance <= this.dangerDistance) {
                        nearFire = true;
                        break;
                    }
                }
                
                if (nearFire) {
                    // Increase danger timer
                    this.dangerTimer += deltaTime * 1000; // Convert to milliseconds
                    
                    // Check if agent should die
                    if (this.dangerTimer >= this.dangerThreshold) {
                        this.die();
                    }
                } else {
                    // Reset danger timer when away from fire
                    this.dangerTimer = 0;
                }
            }
            
            // Agent death
            die() {
                this.isDead = true;
                this.deathTime = Date.now();
                this.vx = 0; // Stop movement
                this.vy = 0;
                // Remove this agent from the global agents list so that
                // realtime streaming can send a removeAgent message to Blender.
                if (typeof window !== 'undefined' && Array.isArray(window.agents)) {
                    const idx = window.agents.indexOf(this);
                    if (idx !== -1) {
                        window.agents.splice(idx, 1);
                    }
                }
        // When recording, log this agent removal to the obstacle CSV.  Use
        // the current simulation time (if available) as the time_added,
        // and record the agent's last known position.  This allows the
        // removal event to be synchronised in Blender.  Only push the
        // record if a recording session is active and the obstacleRecords
        // array exists.
        if (typeof window !== 'undefined' && window.recordActive && Array.isArray(window.obstacleRecords)) {
            const simTime = (typeof window.simulationTime === 'number') ? window.simulationTime : 0;
            try {
                window.obstacleRecords.push({
                    time_added: simTime,
                    type: 'RemoveAgent',
                    id: this.id,
                    x: this.x,
                    y: this.y,
                    z: 0
                });
            } catch (e) {
                console.error('Failed to record agent removal:', e);
            }
        }
            }
            
            // Agent escape
            escape() {
                this.hasEscaped = true;
                this.escapeTime = Date.now();
                this.escapeTimeDuration = (this.escapeTime - this.spawnTime) / 1000; // Duration in seconds
                this.vx = 0; // Stop movement
                this.vy = 0;
                this.hasReachedDestination = true;
                // Remove this agent from the global agents list so that
                // realtime streaming can send a removeAgent message to Blender.
                if (typeof window !== 'undefined' && Array.isArray(window.agents)) {
                    const idx = window.agents.indexOf(this);
                    if (idx !== -1) {
                        window.agents.splice(idx, 1);
                    }
                }
        // When recording, log this agent removal to the obstacle CSV.
        // Use the current simulation time and the agent's final position.
        if (typeof window !== 'undefined' && window.recordActive && Array.isArray(window.obstacleRecords)) {
            const simTime = (typeof window.simulationTime === 'number') ? window.simulationTime : 0;
            try {
                window.obstacleRecords.push({
                    time_added: simTime,
                    type: 'RemoveAgent',
                    id: this.id,
                    x: this.x,
                    y: this.y,
                    z: 0
                });
            } catch (e) {
                console.error('Failed to record agent removal:', e);
            }
        }
            }
            
            updateType1Navigation() {
                const now = Date.now();
                
                // Get nearest destination for this agent
                const nearestDestination = window.getNearestDestination ? window.getNearestDestination(this.x, this.y, this) : null;
                
                // If no destination exists, use random exploration behavior
                if (!nearestDestination) {
                    this.exploreRandomly(0.016); // Use standard deltaTime
                    return;
                }
                
                // Request a new path only when the underlying pathfinding grid changes
                // or when the agent becomes stuck.  We track the version of the
                // pathfinding grid using window.pathVersion, which is incremented by
                // updatePathfinding() whenever obstacles/destinations change or the
                // minimap is reconfigured.  This prevents Type 2 agents from
                // recalculating their path on a fixed timer, which caused
                // lag when the world spans multiple canvases.  Note: lastPathRequest
                // and pathRequestInterval are retained for compatibility but are not
                // used for Type 2 agents.
                const currentVersion = (typeof window !== 'undefined' && window.pathVersion !== undefined) ? window.pathVersion : 0;
                // Only recalculate when path version changes or stuck for 3+ seconds
                // Do NOT use timer-based recalculation as it causes jitter
                const needsNewPath = !this.currentPath || 
                                     this.lastKnownPathVersion !== currentVersion ||
                                     this.stuckTimer > 3000;
                if (needsNewPath) {
                    this.requestNewPath(nearestDestination.x, nearestDestination.y);
                    this.lastPathRequest = now;
                    this.lastKnownPathVersion = currentVersion;
                    this.stuckTimer = 0;
                }
                
                // Follow current path
                this.followPath();
            }
            
            updateType5Navigation() {
                // Type 5: Hive Mind - uses Universal Pathfinding System
                // No individual pathfinding needed - just look up pre-calculated path
                
                // Check if universal pathfinding is available
                if (!universalPathfinding || !universalPathfinding.isReady()) {
                    // Fallback to exploration if universal paths not calculated
                    this.exploreRandomly(0.016);
                    return;
                }
                
                // Type 5 agents no longer perform per‑frame path‑block checks. The system will invalidate their
                // paths when new obstacles are added, so they simply follow the universal path until told otherwise.
                
                // Get pre-calculated path for current position if we don't have one
                if (!this.currentPath || this.currentPath.length === 0) {
                    const preCalculatedPath = universalPathfinding.getPathForPosition(this.x, this.y);
                    
                    if (preCalculatedPath && preCalculatedPath.length > 0) {
                        // Use the pre-calculated path - no computation needed!
                        this.currentPath = [...preCalculatedPath]; // Copy the path
                        this.currentWaypoint = 0;
                        
                        // Skip waypoints that are too close to current position
                        while (this.currentPath.length > 0) {
                            const firstWaypoint = this.currentPath[0];
                            const dx = firstWaypoint.x - this.x;
                            const dy = firstWaypoint.y - this.y;
                            const distance = Math.sqrt(dx * dx + dy * dy);
                            
                            if (distance < 15) {
                                this.currentPath.shift(); // Remove close waypoint
                            } else {
                                break;
                            }
                        }
                    }
                }
                
                // Follow the current path
                if (this.currentPath && this.currentPath.length > 0) {
                    this.followPath();
                } else {
                    // No path available, use exploration
                    this.exploreRandomly(0.016);
                }
            }
            
            // Check if the current path is blocked by new obstacles
            isPathBlocked() {
                if (!this.currentPath || this.currentPath.length < 2) return false;
                
                const repulsionRange = wallRepulsionRange || 30;
                
                // Check each segment of the path for obstacles
                for (let i = 0; i < this.currentPath.length - 1; i++) {
                    const start = this.currentPath[i];
                    const end = this.currentPath[i + 1];
                    
                    // Check multiple points along this path segment
                    const steps = 5;
                    for (let step = 0; step <= steps; step++) {
                        const t = step / steps;
                        const checkX = start.x + (end.x - start.x) * t;
                        const checkY = start.y + (end.y - start.y) * t;
                        
                        // Check if this point is too close to any obstacle
                        if (this.isPointNearObstacle(checkX, checkY, repulsionRange * 0.7)) {
                            return true;
                        }
                    }
                }
                
                return false;
            }
            
            // Check if a point is near any obstacle
            isPointNearObstacle(x, y, threshold) {
                // Check regular walls
                for (const wall of walls) {
                    const distance = this.distanceToLineSegment(x, y, wall.x1, wall.y1, wall.x2, wall.y2);
                    if (distance < threshold) return true;
                }
                
                // Check grid walls (optimized)
                if (gridManager && gridManager.gridCellWalls && gridManager.gridCellWalls.size > 0) {
                    const gridPos = gridManager.worldToGrid(x, y);
                    const searchRadius = Math.ceil(threshold / gridManager.cellSize);
                    
                    for (let dy = -searchRadius; dy <= searchRadius; dy++) {
                        for (let dx = -searchRadius; dx <= searchRadius; dx++) {
                            const checkGridX = gridPos.x + dx;
                            const checkGridY = gridPos.y + dy;
                            const key = `${checkGridX},${checkGridY}`;
                            
                            if (gridManager.gridCellWalls.has(key)) {
                                const gridWorldPos = gridManager.gridToWorld(checkGridX, checkGridY);
                                const dx_world = x - gridWorldPos.x;
                                const dy_world = y - gridWorldPos.y;
                                const distance = Math.sqrt(dx_world * dx_world + dy_world * dy_world);
                                
                                if (distance < threshold) return true;
                            }
                        }
                    }
                }
                
                // Check fires
                for (const fire of fires) {
                    const dx = x - fire.x;
                    const dy = y - fire.y;
                    const distance = Math.sqrt(dx * dx + dy * dy);
                    if (distance < fire.radius + threshold) return true;
                }
                
                return false;
            }
            
            // Recalculate path when blocked by new obstacles
            recalculatePathForObstacle() {
                // Find nearest destination
                const nearestDestination = window.getNearestDestination ? window.getNearestDestination(this.x, this.y, this) : null;
                
                if (nearestDestination && universalPathfinding) {
                    // Calculate a new path using the same algorithm as universal pathfinding
                    const newPath = universalPathfinding.calculateOptimalPath(this.x, this.y, nearestDestination.x, nearestDestination.y);
                    
                    if (newPath && newPath.length > 0) {
                        this.currentPath = newPath;
                        this.currentWaypoint = 0;
                        console.log(`Type 5 agent recalculated path due to obstacle`);
                    } else {
                        // If pathfinding fails, clear path and use exploration
                        this.currentPath = null;
                    }
                } else {
                    // No destination or universal pathfinding available, clear path
                    this.currentPath = null;
                }
            }
            
            // Helper function for distance to line segment (same as in universalPathfinding)
            distanceToLineSegment(px, py, x1, y1, x2, y2) {
                const A = px - x1;
                const B = py - y1;
                const C = x2 - x1;
                const D = y2 - y1;
                
                const dot = A * C + B * D;
                const lenSq = C * C + D * D;
                
                if (lenSq === 0) {
                    return Math.sqrt(A * A + B * B);
                }
                
                let param = dot / lenSq;
                
                if (param < 0) {
                    param = 0;
                } else if (param > 1) {
                    param = 1;
                }
                
                const xx = x1 + param * C;
                const yy = y1 + param * D;
                const dx = px - xx;
                const dy = py - yy;
                
                return Math.sqrt(dx * dx + dy * dy);
            }
            
            updateType2Navigation(deltaTime) {
                this.destinationCheckTimer += deltaTime * 1000;
                
                // Get nearest destination for this agent
                const nearestDestination = window.getNearestDestination ? window.getNearestDestination(this.x, this.y, this) : null;
                
                // Check if destination is visible (less frequently for performance)
                if (this.destinationCheckTimer > this.destinationCheckInterval) {
                    this.canSeeDestination = nearestDestination ? this.hasInfiniteLineOfSightToDestination(nearestDestination) : false;
                    this.destinationCheckTimer = 0;
                    
                    // If we can see the destination, switch to direct pathfinding
                    if (this.canSeeDestination && this.isExploring) {
                        this.isExploring = false;
                        this.currentPath = null; // Clear current exploration path
                        this.requestNewPath(nearestDestination.x, nearestDestination.y);
                        return;
                    }
                }
                
                if (this.canSeeDestination && !this.isExploring && nearestDestination) {
                    // Continue following path to destination
                    this.followPath();

                    // Check if we need a new path: only when the pathfinding grid has
                    // changed (pathVersion differs) or when the agent becomes stuck.
                    const now = Date.now();
                    const currentVersion = (typeof window !== 'undefined' && window.pathVersion !== undefined) ? window.pathVersion : 0;
                    if (!this.currentPath || this.lastKnownPathVersion !== currentVersion || this.stuckTimer > 3000) {
                        this.requestNewPath(nearestDestination.x, nearestDestination.y);
                        this.lastPathRequest = now;
                        this.lastKnownPathVersion = currentVersion;
                        this.stuckTimer = 0;
                    }
                } else {
                    // Continue exploring with A* pathfinding to random targets
                    this.isExploring = true;
                    this.exploreWithPathfinding(deltaTime);
                }
            }
            
            /**
             * Type 9: Realistic Walker - Uses Social Force Model with anticipatory collision avoidance
             * Based on Helbing & Molnár (1995) Social Force Model and ORCA principles
             */
            updateType9RealisticWalker(deltaTime) {
                // Use the RealisticWalker module if available
                if (typeof window.RealisticWalker !== 'undefined' && window.RealisticWalker.update) {
                    window.RealisticWalker.update(this, deltaTime);
                } else {
                    // Fallback to basic navigation if module not loaded
                    this.updateType1Navigation();
                }
            }
            
            exploreWithPathfinding(deltaTime) {
                this.randomTargetTimer += deltaTime * 1000;
                
                // Generate new random target if needed
                if (!this.randomTarget || this.randomTargetTimer > this.randomTargetInterval) {
                    this.generateRandomTarget();
                    this.randomTargetTimer = 0;
                }
                
                // Request path to random target only when needed
                // Use path version tracking instead of timer-based recalculation
                const now = Date.now();
                const currentVersion = (typeof window !== 'undefined' && window.pathVersion !== undefined) ? window.pathVersion : 0;
                const needsNewPath = !this.currentPath || 
                                     this.lastKnownPathVersion !== currentVersion ||
                                     this.stuckTimer > 3000;
                
                if (needsNewPath) {
                    this.requestNewPath(this.randomTarget.x, this.randomTarget.y);
                    this.lastPathRequest = now;
                    this.lastKnownPathVersion = currentVersion;
                    this.stuckTimer = 0;
                }
                
                // Follow current path
                this.followPath();
            }
            
            generateRandomTarget() {
                const margin = 50;
                // Generate random targets within the bounds of the global grid
                // rather than just the visible canvas.  Use gridManager
                // dimensions if available.  This ensures agents can explore
                // across all minimap regions when not constrained by the
                // camera.
                const width = (typeof gridManager !== 'undefined' && gridManager) ? gridManager.width : canvas.width;
                const height = (typeof gridManager !== 'undefined' && gridManager) ? gridManager.height : canvas.height;
                this.randomTarget = {
                    x: margin + Math.random() * (width - 2 * margin),
                    y: margin + Math.random() * (height - 2 * margin)
                };
            }
            
            exploreRandomly(deltaTime) {
                this.randomTargetTimer += deltaTime * 1000;
                
                if (!this.randomTarget || this.randomTargetTimer > this.randomTargetInterval) {
                    this.generateRandomTarget();
                    this.randomTargetTimer = 0;
                }
                
                if (this.randomTarget) {
                    const dx = this.randomTarget.x - this.x;
                    const dy = this.randomTarget.y - this.y;
                    const distance = Math.sqrt(dx * dx + dy * dy);
                    
                    if (distance > 10) {
                        this.desiredVelocity.x = (dx / distance) * this.maxSpeed;
                        this.desiredVelocity.y = (dy / distance) * this.maxSpeed;
                    }
                }
            }
            
            hasInfiniteLineOfSightToDestination(targetDestination = null) {
                const nearestDestination = targetDestination || (window.getNearestDestination ? window.getNearestDestination(this.x, this.y, this) : null);
                if (!nearestDestination) return false;
                
                // Calculate direction to destination
                const dx = nearestDestination.x - this.x;
                const dy = nearestDestination.y - this.y;
                const angleToDestination = Math.atan2(dy, dx);
                
                // Calculate the difference between agent's facing direction and destination direction
                let angleDiff = angleToDestination - this.angle;
                
                // Normalize angle difference to [-π, π]
                while (angleDiff > Math.PI) angleDiff -= 2 * Math.PI;
                while (angleDiff < -Math.PI) angleDiff += 2 * Math.PI;
                
                // Check if destination is within the vision cone
                const halfVisionAngle = (visionAngle * Math.PI / 180) / 2;
                return Math.abs(angleDiff) <= halfVisionAngle;
            }

            // === Crosswalk Vision Helpers (Type 8) ===
            // Convert the Vision Cone display slider value to a world‑unit sight range.
            // By default the slider value (visionConeDisplay) is expressed in pixels
            // and is used both to draw the vision cone on the canvas and to define
            // how far crosswalks can be detected.  Because agent and crosswalk
            // coordinates share the same pixel-based coordinate system, no
            // additional scaling is necessary: the detection range is equal to
            // the display size.  The user can adjust the slider to increase or
            // decrease both the drawn cone and the detection radius proportionally.
            getCrosswalkSightRange() {
                // Use the same value for both the display and detection range.  The
                // vision cone slider (`visionConeDisplay`) defines how far the
                // cone is drawn on the canvas in pixels; because the agent
                // coordinates and crosswalk coordinates share the same unit
                // system, we can directly use this display value as the
                // detection range.  If the slider is undefined, fall back
                // to the default value of 80.
                const defaultDisplay = 80;
                const display = (typeof window !== 'undefined' && typeof window.visionConeDisplay === 'number')
                    ? window.visionConeDisplay
                    : defaultDisplay;
                return display;
            }

            // Determine if a point (px, py) is inside this agent's vision cone.
            // Uses global `visionAngle` and the range returned from
            // getCrosswalkSightRange().  If the point lies within the
            // half‑angle and within the distance threshold, returns true.
            pointInVisionCone(px, py) {
                const dx = px - this.x;
                const dy = py - this.y;
                const dist = Math.hypot(dx, dy);
                const angleToPoint = Math.atan2(dy, dx);
                let diff = angleToPoint - this.angle;
                while (diff > Math.PI) diff -= 2 * Math.PI;
                while (diff < -Math.PI) diff += 2 * Math.PI;
                const half = ((typeof window !== 'undefined' && typeof window.visionAngle === 'number')
                    ? window.visionAngle
                    : 90) * Math.PI / 180 / 2;
                return Math.abs(diff) <= half && dist <= this.getCrosswalkSightRange();
            }

            // Compute the distance from a point to a line segment.
            pointToSegmentDistance(px, py, x1, y1, x2, y2) {
                const A = px - x1;
                const B = py - y1;
                const C = x2 - x1;
                const D = y2 - y1;
                const dot = A * C + B * D;
                const lenSq = C * C + D * D;
                if (lenSq === 0) return Math.hypot(A, B);
                let t = dot / lenSq;
                t = Math.max(0, Math.min(1, t));
                const xx = x1 + t * C;
                const yy = y1 + t * D;
                return Math.hypot(px - xx, py - yy);
            }

            // Compute the distance from a point to the agent's intended path.
            // The path is represented by the currentPath array of waypoints.
            // If there is no path, we approximate using a direct line to
            // the nearest destination (if available).  Returns Infinity if
            // insufficient data.  Only the first several segments of the
            // path are considered to avoid expensive computations.
            distancePointToIntendedPath(px, py) {
                const pts = [];
                pts.push({ x: this.x, y: this.y });
                if (this.currentPath && this.currentPath.length > 0) {
                    const maxPts = 12;
                    for (let i = 0; i < this.currentPath.length && i < maxPts; i++) {
                        const p = this.currentPath[i];
                        if (p && typeof p.x === 'number' && typeof p.y === 'number') pts.push({ x: p.x, y: p.y });
                    }
                } else if (typeof window !== 'undefined' && typeof window.getNearestDestination === 'function') {
                    const dest = window.getNearestDestination(this.x, this.y, this);
                    if (dest) pts.push({ x: dest.x, y: dest.y });
                }
                if (pts.length < 2) return Infinity;
                let best = Infinity;
                for (let i = 0; i < pts.length - 1; i++) {
                    const a = pts[i], b = pts[i + 1];
                    const d = this.pointToSegmentDistance(px, py, a.x, a.y, b.x, b.y);
                    if (d < best) best = d;
                }
                return best;
            }

            // Check whether a crosswalk lies within the agent's vision cone and near its path.
            // Iterates through the global `crosswalks` array, projects each crosswalk
            // onto its road to obtain world coordinates, and then applies two
            // conditions: (1) the crosswalk centre must be inside the vision cone,
            // and (2) it must lie within a small distance of the intended path.
            // Updates this.crosswalkInSight and this.crosswalkSeenIndex accordingly.
            checkCrosswalkInVisionAlongPath() {
                if (this.type !== 1 && this.type !== 8 && this.type !== 11) {
                    this.crosswalkInSight = false;
                    this.crosswalkSeenIndex = null;
                    return { seen: false, index: null };
                }
                let seen = false;
                let seenIndex = null;
                let seenType = null;  // 'road', 'vp', or 'vp_tl'
                
                // Check regular road crosswalks
                if (typeof roads !== 'undefined' && typeof crosswalks !== 'undefined') {
                    for (let i = 0; i < crosswalks.length; i++) {
                        const cw = crosswalks[i];
                        if (!cw) continue;
                        const ri = cw.roadIndex;
                        if (ri == null || !roads || ri < 0 || ri >= roads.length) continue;
                        const road = roads[ri];
                        if (!road || !road.start || !road.end) continue;
                        const cx = road.start.x + (road.end.x - road.start.x) * cw.t;
                        const cy = road.start.y + (road.end.y - road.start.y) * cw.t;
                        // Check if the crosswalk centre is inside the vision cone
                        if (!this.pointInVisionCone(cx, cy)) continue;
                        // Check proximity to the intended path (road width + margin)
                        const widthThreshold = (typeof road.halfWidth === 'number' ? road.halfWidth : 10) + 20;
                        const dToPath = this.distancePointToIntendedPath(cx, cy);
                        if (dToPath <= widthThreshold) {
                            seen = true;
                            seenIndex = i;
                            seenType = 'road';
                            break;
                        }
                    }
                }
                
                // Check VP crosswalks if not already found
                if (!seen && typeof window !== 'undefined' && window.vehiclePathCrosswalks && Array.isArray(window.vehiclePathCrosswalks)) {
                    for (let i = 0; i < window.vehiclePathCrosswalks.length; i++) {
                        const vpCw = window.vehiclePathCrosswalks[i];
                        if (!vpCw) continue;
                        // Check if in vision cone
                        if (!this.pointInVisionCone(vpCw.x, vpCw.y)) continue;
                        // Check proximity to intended path
                        const dToPath = this.distancePointToIntendedPath(vpCw.x, vpCw.y);
                        if (dToPath <= 100) {  // Generous threshold for VP crosswalks
                            seen = true;
                            seenIndex = i;
                            seenType = 'vp';
                            break;
                        }
                    }
                }
                
                // Check VP traffic lights if not already found
                if (!seen && typeof window !== 'undefined' && window.vpTrafficLights && Array.isArray(window.vpTrafficLights)) {
                    for (let i = 0; i < window.vpTrafficLights.length; i++) {
                        const tl = window.vpTrafficLights[i];
                        if (!tl) continue;
                        // Check if in vision cone
                        if (!this.pointInVisionCone(tl.x, tl.y)) continue;
                        // Check proximity to intended path
                        const dToPath = this.distancePointToIntendedPath(tl.x, tl.y);
                        if (dToPath <= 100) {
                            seen = true;
                            seenIndex = i;
                            seenType = 'vp_tl';
                            break;
                        }
                    }
                }
                
                this.crosswalkInSight = seen;
                this.crosswalkSeenIndex = seen ? seenIndex : null;
                this.crosswalkSeenType = seenType;
                return { seen, index: seenIndex, type: seenType };
            }

            // === Generic vision detection for Type 8 agents ===
            // This method updates what the agent currently sees inside its vision cone.
            // It scans for crosswalks, vehicles and roads without considering occlusion
            // and schedules popups to inform the user.  Each type of object is
            // throttled so that a new popup is created only once every five seconds.
            updateSight() {
                if (this.type !== 1 && this.type !== 8 && this.type !== 11) return;
                const now = Date.now();
                const popupInterval = 5000;
                // Remove expired popups (older than 5 seconds)
                this.popups = this.popups.filter(p => now - p.startTime < popupInterval);
                // Detect crosswalks within the vision cone
                let crossVisible = false;
                let seenCrosswalk = null;
                let seenCrosswalkIndex = null;
                if (typeof crosswalks !== 'undefined' && crosswalks) {
                    for (let idx = 0; idx < crosswalks.length; idx++) {
                        const cw = crosswalks[idx];
                        if (!cw) continue;
                        const ri = cw.roadIndex;
                        if (ri == null || !roads || ri < 0 || ri >= roads.length) continue;
                        const road = roads[ri];
                        if (!road || !road.start || !road.end) continue;
                        const cx = road.start.x + (road.end.x - road.start.x) * cw.t;
                        const cy = road.start.y + (road.end.y - road.start.y) * cw.t;
                        // Use simple cone check; ignore occlusion
                        if (this.pointInVisionCone(cx, cy)) {
                            crossVisible = true;
                            // Remember the first visible crosswalk for traffic light state
                            seenCrosswalk = cw;
                            seenCrosswalkIndex = idx;
                            break;
                        }
                    }
                }
                if (crossVisible && (now - this.lastSeenTimes.crosswalk > popupInterval)) {
                    this.createPopup('sees crosswalk');
                    this.lastSeenTimes.crosswalk = now;
                }
                // Detect traffic light state for visible crosswalk.  We
                // trigger a new popup whenever the state changes or the
                // crosswalk index changes, even if it happens sooner
                // than popupInterval.  This ensures agents will
                // announce when the light changes modes while they
                // continue to observe it.
                if (crossVisible && seenCrosswalk && seenCrosswalk.state !== undefined) {
                    // Determine the textual representation of the state
                    let stateText;
                    switch (seenCrosswalk.state) {
                        case 1:
                            stateText = 'slowdown';
                            break;
                        case 2:
                            stateText = 'pedestrian';
                            break;
                        case 3:
                            stateText = 'halt';
                            break;
                        case 0:
                        default:
                            stateText = 'car';
                            break;
                    }
                    // If the crosswalk or its state has changed, or the
                    // throttle interval has expired, create a new popup.
                    const stateChanged = (this.lastTrafficLightIndex !== seenCrosswalkIndex || this.lastTrafficLightState !== seenCrosswalk.state);
                    const intervalExpired = (now - this.lastSeenTimes.trafficLight > popupInterval);
                    if (stateChanged || intervalExpired) {
                        this.createPopup('sees traffic light: ' + stateText);
                        this.lastSeenTimes.trafficLight = now;
                        this.lastTrafficLightIndex = seenCrosswalkIndex;
                        this.lastTrafficLightState = seenCrosswalk.state;
                    }
                } else {
                    // No crosswalk or no state: reset the remembered state to
                    // avoid suppressing announcements when the agent next sees a
                    // crosswalk.
                    this.lastTrafficLightIndex = null;
                    this.lastTrafficLightState = undefined;
                }

                // Update crosswalk occupancy and generate on/off crosswalk
                // popups.  This call updates this.currentlyOnCrosswalk and
                // this.onCrosswalkIndex and generates "on crosswalk" or
                // "off crosswalk" popups when transitioning.  The detection
                // logic is factored into updateCrosswalkStatus() so that we
                // can reuse it early in update() before applying movement.
                this.updateCrosswalkStatus(false);
                // Detect vehicles within the vision cone
                let carVisible = false;
                if (typeof vehicles !== 'undefined' && vehicles) {
                    for (const veh of vehicles) {
                        if (!veh) continue;
                        // Use vehicle center (veh.x, veh.y) for detection
                        if (this.pointInVisionCone(veh.x, veh.y)) {
                            carVisible = true;
                            break;
                        }
                    }
                }
                if (carVisible && (now - this.lastSeenTimes.car > popupInterval)) {
                    this.createPopup('sees car');
                    this.lastSeenTimes.car = now;
                }
                // Detect roads within the vision cone
                let roadVisible = false;
                if (typeof roads !== 'undefined' && roads) {
                    for (const road of roads) {
                        if (!road || !road.start || !road.end) continue;
                        if (this.roadInVisionCone(road)) {
                            roadVisible = true;
                            break;
                        }
                    }
                }
                if (roadVisible && (now - this.lastSeenTimes.road > popupInterval)) {
                    this.createPopup('sees road');
                    this.lastSeenTimes.road = now;
                }
            }

            // Determine whether any portion of a road segment is visible within the agent's vision cone.
            // Calculates the nearest point on the road segment to the agent and checks whether
            // that point lies inside the vision cone (angle and range).  This ignores occlusion.
            roadInVisionCone(road) {
                const ax = road.start.x;
                const ay = road.start.y;
                const bx = road.end.x;
                const by = road.end.y;
                const dx = bx - ax;
                const dy = by - ay;
                let t = 0;
                const lenSq = dx * dx + dy * dy;
                if (lenSq > 0) {
                    const px = this.x - ax;
                    const py = this.y - ay;
                    t = (px * dx + py * dy) / lenSq;
                    if (t < 0) t = 0;
                    else if (t > 1) t = 1;
                }
                const cx = ax + t * dx;
                const cy = ay + t * dy;
                return this.pointInVisionCone(cx, cy);
            }

            /**
             * Update whether this agent is currently on a crosswalk.  When the
             * agent occupies the central stripes region of any crosswalk
             * (determined by distance along and perpendicular to the road),
             * this.currentlyOnCrosswalk will be set to true and
             * this.onCrosswalkIndex will store the index of that crosswalk.
             * When not on a crosswalk, both values are cleared.  Optional
             * throttled popups are generated when the agent transitions onto
             * or off of a crosswalk.
             *
             * @param {boolean} silent If true, suppress popups for on/off
             * transitions.  When false (default), popups are shown when
             * sufficient time has elapsed since the last message of the
             * same type.
             */
            updateCrosswalkStatus(silent = false) {
                if (this.type !== 1 && this.type !== 8 && this.type !== 11) return;
                const now = Date.now();
                const popupInterval = 5000;
                const wasOn = this.currentlyOnCrosswalk;
                // Reset current status
                this.currentlyOnCrosswalk = false;
                this.onCrosswalkIndex = null;
                this.onCrosswalkType = null;
                // Determine grid cell size for computing crosswalk length
                let cellSize = 40;
                if (typeof gridManager !== 'undefined' && gridManager && typeof gridManager.cellSize === 'number') {
                    cellSize = gridManager.cellSize;
                }
                const stripeLength = 30;
                // Increased extraLength by 2 cells so agents near crosswalk can cross without blocking vehicles
                const extraLength = 3 * cellSize;
                const crosswalkHalfLen = (stripeLength / 2) + extraLength;
                const extraWidth = 1;
                const margin = this.radius || 0;
                if (typeof crosswalks !== 'undefined' && crosswalks && typeof roads !== 'undefined') {
                    for (let idx = 0; idx < crosswalks.length; idx++) {
                        const cw = crosswalks[idx];
                        if (!cw) continue;
                        const ri = cw.roadIndex;
                        if (ri == null || ri < 0 || !roads || ri >= roads.length) continue;
                        const road = roads[ri];
                        if (!road || !road.start || !road.end) continue;
                        // compute road direction and normal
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
                        // crosswalk centre
                        const cx = sx + dx * cw.t;
                        const cy = sy + dy * cw.t;
                        const relX = this.x - cx;
                        const relY = this.y - cy;
                        const along = relX * dUnitX + relY * dUnitY;
                        const perp = relX * nUnitX + relY * nUnitY;
                        const cwHalfWidth = (typeof road.halfWidth === 'number' ? road.halfWidth : 10) + extraWidth;
                        if (Math.abs(perp) <= cwHalfWidth + margin && Math.abs(along) <= crosswalkHalfLen + margin) {
                            this.currentlyOnCrosswalk = true;
                            this.onCrosswalkIndex = idx;
                            this.onCrosswalkType = 'road';
                            break;
                        }
                    }
                }
                
                // Also check VP crosswalks if not already on a regular crosswalk
                if (!this.currentlyOnCrosswalk && typeof window !== 'undefined' && window.vehiclePathCrosswalks && Array.isArray(window.vehiclePathCrosswalks)) {
                    for (let idx = 0; idx < window.vehiclePathCrosswalks.length; idx++) {
                        const vpCw = window.vehiclePathCrosswalks[idx];
                        if (!vpCw) continue;
                        
                        const cx = vpCw.x;
                        const cy = vpCw.y;
                        const rotation = vpCw.rotation || 0;
                        const vpCellsLong = vpCw.cellsLong || 5;
                        const vpCellsWide = vpCw.cellsWide || 4;
                        // Increase VP crosswalk detection range by 2 cells
                        const vpHalfLen = (vpCellsLong * cellSize) / 2 + (2 * cellSize);
                        const vpHalfWidth = (vpCellsWide * cellSize) / 2 + (2 * cellSize);
                        
                        // Transform agent position to local crosswalk coordinates
                        const cosR = Math.cos(rotation);
                        const sinR = Math.sin(rotation);
                        const relX = this.x - cx;
                        const relY = this.y - cy;
                        const localX = relX * cosR + relY * sinR;
                        const localY = -relX * sinR + relY * cosR;
                        
                        // Check if agent is on the VP crosswalk
                        if (Math.abs(localX) <= vpHalfLen + margin && Math.abs(localY) <= vpHalfWidth + margin) {
                            this.currentlyOnCrosswalk = true;
                            this.onCrosswalkIndex = idx;
                            this.onCrosswalkType = 'vp';
                            break;
                        }
                    }
                }
                
                // Generate popups on transitions if not silent
                if (!silent) {
                    if (this.currentlyOnCrosswalk && !wasOn) {
                        if (now - this.lastSeenTimes.onCrosswalk > popupInterval) {
                            this.createPopup('on crosswalk');
                            this.lastSeenTimes.onCrosswalk = now;
                        }
                    } else if (!this.currentlyOnCrosswalk && wasOn) {
                        if (now - this.lastSeenTimes.offCrosswalk > popupInterval) {
                            this.createPopup('off crosswalk');
                            this.lastSeenTimes.offCrosswalk = now;
                        }
                    }
                }
            }

            // Create a new popup with the given text at the current time.  Popups are stored
            // with their creation timestamp so that they can be removed after 5 seconds.
            createPopup(text) {
                const now = Date.now();
                this.popups.push({ text, startTime: now });
            }

            // Render popups above and to the right of the agent.  Each popup fades out over
            // five seconds and scrolls upward like movie credits.  Called from the draw() method.
            drawPopups(ctx) {
                if (this.popups && this.popups.length > 0) {
                    const now = Date.now();
                    const lifespan = 5000;
                    const scrollDistance = 40; // total upward movement over lifespan (px)
                    const lineHeight = 14;     // vertical spacing between lines (px)
                    // We draw from earliest to latest to preserve stacking order
                    for (let i = 0; i < this.popups.length; i++) {
                        const p = this.popups[i];
                        const dt = now - p.startTime;
                        if (dt >= lifespan) continue;
                        const opacity = 1 - dt / lifespan;
                        const baseX = this.x + this.radius + 5;
                        const baseY = this.y - this.radius - 5;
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
            }
            
            requestNewPath(targetX, targetY) {
                if (!pathManager) return;
                
                // Pass agent type to pathfinding for Type 2 agents to use wall repulsion costs
                this.currentPath = pathManager.getPath(this.x, this.y, targetX, targetY, this.type);
                this.currentWaypoint = 0;
                
                // Skip the first waypoint if it's too close to current position
                if (this.currentPath && this.currentPath.length > 1) {
                    const firstWaypoint = this.currentPath[0];
                    const dx = firstWaypoint.x - this.x;
                    const dy = firstWaypoint.y - this.y;
                    const distance = Math.sqrt(dx * dx + dy * dy);
                    
                    if (distance < 15) {
                        this.currentPath.shift();
                    }
                }
            }
            
            followPath() {
                // Check if we have a valid path and a valid current waypoint index.
                if (!this.currentPath || !this.currentPath.length || this.currentWaypoint >= this.currentPath.length) {
                    return;
                }

                const waypoint = this.currentPath[this.currentWaypoint];
                const dx = waypoint.x - this.x;
                const dy = waypoint.y - this.y;
                const distance = Math.sqrt(dx * dx + dy * dy);
                
                // Check if we've been pushed - detect by checking if waypoint is now BEHIND us
                // relative to our movement direction or if we're far from our expected path
                if (this.currentWaypoint > 0 && distance > 30) {
                    const prevWp = this.currentPath[this.currentWaypoint - 1];
                    const pathDirX = waypoint.x - prevWp.x;
                    const pathDirY = waypoint.y - prevWp.y;
                    const toWaypointX = waypoint.x - this.x;
                    const toWaypointY = waypoint.y - this.y;
                    
                    // Dot product: if negative, we've passed the waypoint
                    const dotProduct = pathDirX * toWaypointX + pathDirY * toWaypointY;
                    
                    if (dotProduct < 0) {
                        // We've passed this waypoint, skip to next
                        this.currentWaypoint++;
                        if (this.currentWaypoint >= this.currentPath.length) {
                            this.currentPath = null;
                            this.currentWaypoint = 0;
                            return;
                        }
                    }
                }
                
                // If agent is far from current waypoint, find closest waypoint AHEAD only
                // Never backtrack to earlier waypoints
                if (distance > 60) {
                    let bestWaypointIndex = this.currentWaypoint;
                    let bestDistance = distance;
                    
                    // Only search FORWARD in the path (never go back)
                    for (let i = this.currentWaypoint + 1; i < this.currentPath.length; i++) {
                        const wp = this.currentPath[i];
                        const wpDx = wp.x - this.x;
                        const wpDy = wp.y - this.y;
                        const wpDist = Math.sqrt(wpDx * wpDx + wpDy * wpDy);
                        
                        if (wpDist < bestDistance) {
                            bestDistance = wpDist;
                            bestWaypointIndex = i;
                        }
                    }
                    
                    // Skip to the closer waypoint ahead
                    if (bestWaypointIndex > this.currentWaypoint) {
                        this.currentWaypoint = bestWaypointIndex;
                    } else if (distance > 150) {
                        // If very far and no better waypoint found ahead, clear path
                        // but only if we're really lost (increased threshold to avoid jitter)
                        this.currentPath = null;
                        this.currentWaypoint = 0;
                        return;
                    }
                }
                
                // Re-get waypoint in case we updated currentWaypoint
                if (this.currentWaypoint >= this.currentPath.length) {
                    this.currentPath = null;
                    this.currentWaypoint = 0;
                    return;
                }
                
                const currentWp = this.currentPath[this.currentWaypoint];
                const currDx = currentWp.x - this.x;
                const currDy = currentWp.y - this.y;
                const currDistance = Math.sqrt(currDx * currDx + currDy * currDy);
                
                // Check if we've reached the current waypoint
                if (currDistance < 15) {
                    this.currentWaypoint++;
                    
                    // Check if we've reached the final destination
                    if (this.currentWaypoint >= this.currentPath.length) {
                        const nearestDestination = window.getNearestDestination ? window.getNearestDestination(this.x, this.y, this) : null;
                        if (nearestDestination && this.distanceTo(nearestDestination.x, nearestDestination.y) < 25) {
                            this.hasReachedDestination = true;
                        }
                        // Clear the path to prevent further processing
                        this.currentPath = null;
                        this.currentWaypoint = 0;
                        return;
                    }
                    
                    // Move to next waypoint
                    const nextWaypoint = this.currentPath[this.currentWaypoint];
                    const nextDx = nextWaypoint.x - this.x;
                    const nextDy = nextWaypoint.y - this.y;
                    const nextDistance = Math.sqrt(nextDx * nextDx + nextDy * nextDy);
                    
                    if (nextDistance > 0) {
                        this.desiredVelocity.x = (nextDx / nextDistance) * this.maxSpeed;
                        this.desiredVelocity.y = (nextDy / nextDistance) * this.maxSpeed;
                    }
                } else {
                    // Move towards current waypoint
                    if (currDistance > 0) {
                        this.desiredVelocity.x = (currDx / currDistance) * this.maxSpeed;
                        this.desiredVelocity.y = (currDy / currDistance) * this.maxSpeed;
                    }
                }
            }
            
            // Type 3 Follower Methods
            followNearestType1Agent(deltaTime) {
                this.targetSearchTimer += deltaTime * 1000;
                
                // Search for nearest Type 1 agent periodically
                if (!this.targetAgent || this.targetSearchTimer > this.targetSearchInterval) {
                    this.targetAgent = this.findNearestType1Agent();
                    this.targetSearchTimer = 0;
                }
                
                if (this.targetAgent) {
                    const dx = this.targetAgent.x - this.x;
                    const dy = this.targetAgent.y - this.y;
                    const distance = Math.sqrt(dx * dx + dy * dy);
                    
                    // Follow at preferred distance
                    if (distance > this.followingDistance + 10) {
                        // Too far, move closer
                        this.desiredVelocity.x = (dx / distance) * this.maxSpeed;
                        this.desiredVelocity.y = (dy / distance) * this.maxSpeed;
                    } else if (distance < this.followingDistance - 10) {
                        // Too close, move away
                        this.desiredVelocity.x = -(dx / distance) * this.maxSpeed * 0.5;
                        this.desiredVelocity.y = -(dy / distance) * this.maxSpeed * 0.5;
                    } else {
                        // At good distance, match target's velocity
                        this.desiredVelocity.x = this.targetAgent.vx * 0.8;
                        this.desiredVelocity.y = this.targetAgent.vy * 0.8;
                    }
                }
            }
            
            updateType3Navigation(deltaTime) {
                this.targetSearchTimer += deltaTime * 1000;
                
                // Check if our previous leader has vanished; if so, allow us to exit
                this.checkLeaderStatus();
                
                // Search for a nearby Type 2/9 agent periodically within vision range
                if (!this.targetAgent || this.targetSearchTimer > this.targetSearchInterval) {
                    const found = this.findNearestType2AgentInRange();
                    if (found) {
                        this.targetAgent = found;
                        this.leaderGone = false; // We have a leader again
                    }
                    this.targetSearchTimer = 0;
                }

                if (this.targetAgent) {
                    // Follow the target agent, but also consider destination if very close
                    const distToTarget = this.distanceTo(this.targetAgent.x, this.targetAgent.y);
                    const nearestDestination = window.getNearestDestination ? window.getNearestDestination(this.x, this.y, this) : null;
                    const distToDestination = nearestDestination ? this.distanceTo(nearestDestination.x, nearestDestination.y) : Infinity;
                    
                    // If destination exists and we're very close to it, prioritise destination
                    if (nearestDestination && distToDestination < 50) {
                        const dx = nearestDestination.x - this.x;
                        const dy = nearestDestination.y - this.y;
                        const distance = Math.sqrt(dx * dx + dy * dy);
                        if (distance > 0) {
                            this.desiredVelocity.x = (dx / distance) * this.maxSpeed;
                            this.desiredVelocity.y = (dy / distance) * this.maxSpeed;
                        }
                    } else {
                        // Follow the target agent
                        const dx = this.targetAgent.x - this.x;
                        const dy = this.targetAgent.y - this.y;
                        
                        if (distToTarget > this.followingDistance + 10) {
                            // Too far, move closer
                            this.desiredVelocity.x = (dx / distToTarget) * this.maxSpeed;
                            this.desiredVelocity.y = (dy / distToTarget) * this.maxSpeed;
                        } else if (distToTarget < this.followingDistance - 10) {
                            // Too close, move away
                            this.desiredVelocity.x = -(dx / distToTarget) * this.maxSpeed * 0.5;
                            this.desiredVelocity.y = -(dy / distToTarget) * this.maxSpeed * 0.5;
                        } else {
                            // At good distance, match target's velocity
                            this.desiredVelocity.x = this.targetAgent.vx * 0.8;
                            this.desiredVelocity.y = this.targetAgent.vy * 0.8;
                        }
                    }
                } else {
                    // No leader in range
                    if (this.leaderGone) {
                        // Our previous leader is gone; head for the nearest destination if any
                        const nearestDestination = window.getNearestDestination ? window.getNearestDestination(this.x, this.y, this) : null;
                        if (nearestDestination) {
                            const dx = nearestDestination.x - this.x;
                            const dy = nearestDestination.y - this.y;
                            const distance = Math.sqrt(dx * dx + dy * dy);
                            if (distance > 0) {
                                this.desiredVelocity.x = (dx / distance) * this.maxSpeed;
                                this.desiredVelocity.y = (dy / distance) * this.maxSpeed;
                            }
                        } else {
                            // No destination either, wander randomly
                            if (!this.randomTarget || this.distanceTo(this.randomTarget.x, this.randomTarget.y) < 30) {
                                const width = (typeof gridManager !== 'undefined' && gridManager) ? gridManager.width : canvas.width;
                                const height = (typeof gridManager !== 'undefined' && gridManager) ? gridManager.height : canvas.height;
                                this.randomTarget = {
                                    x: Math.random() * (width - 100) + 50,
                                    y: Math.random() * (height - 100) + 50
                                };
                            }
                            const dx = this.randomTarget.x - this.x;
                            const dy = this.randomTarget.y - this.y;
                            const distance = Math.sqrt(dx * dx + dy * dy);
                            if (distance > 0) {
                                this.desiredVelocity.x = (dx / distance) * this.maxSpeed * 0.7;
                                this.desiredVelocity.y = (dy / distance) * this.maxSpeed * 0.7;
                            }
                        }
                    } else {
                        // We haven't found a leader yet; wander randomly but do NOT head to destination
                        if (!this.randomTarget || this.distanceTo(this.randomTarget.x, this.randomTarget.y) < 30) {
                            const width = (typeof gridManager !== 'undefined' && gridManager) ? gridManager.width : canvas.width;
                            const height = (typeof gridManager !== 'undefined' && gridManager) ? gridManager.height : canvas.height;
                            this.randomTarget = {
                                x: Math.random() * (width - 100) + 50,
                                y: Math.random() * (height - 100) + 50
                            };
                        }
                        const dx = this.randomTarget.x - this.x;
                        const dy = this.randomTarget.y - this.y;
                        const distance = Math.sqrt(dx * dx + dy * dy);
                        if (distance > 0) {
                            this.desiredVelocity.x = (dx / distance) * this.maxSpeed * 0.7;
                            this.desiredVelocity.y = (dy / distance) * this.maxSpeed * 0.7;
                        }
                    }
                }
            }
            
            findNearestType2Agent() {
                let nearestAgent = null;
                let nearestDistance = Infinity;
                
                for (const agent of agents) {
                    // Treat Type 9 (Realistic Walker) as equivalent to Type 2 for follower behaviour
                    if ((agent.type === 2 || agent.type === 9) && agent !== this && !agent.isDead) { // Skip dead agents
                        const distance = this.distanceTo(agent.x, agent.y);
                        if (distance < nearestDistance) {
                            nearestDistance = distance;
                            nearestAgent = agent;
                        }
                    }
                }
                
                return nearestAgent;
            }
            
            findNearestType1Agent() {
                let nearestAgent = null;
                let nearestDistance = Infinity;
                
                for (const agent of agents) {
                    if (agent.type === 1 && agent !== this && !agent.isDead) { // Skip dead agents
                        const distance = this.distanceTo(agent.x, agent.y);
                        if (distance < nearestDistance) {
                            nearestDistance = distance;
                            nearestAgent = agent;
                        }
                    }
                }
                
                return nearestAgent;
            }

            /**
             * Find the nearest Type 2 (or Type 9) agent within the vision range of this
             * agent.  Followers (Types 3 and 4) only start following when a leader
             * is within a full circular vision radius (same as Type 0 visionRange).
             * @returns {Agent|null} nearest agent within range or null
             */
            findNearestType2AgentInRange() {
                let nearestAgent = null;
                let nearestDistance = Infinity;
                const range = this.visionRange || 0;
                for (const agent of agents) {
                    // Treat Type 9 as Type 2 and skip self and dead agents
                    if ((agent.type === 2 || agent.type === 9) && agent !== this && !agent.isDead) {
                        const distance = this.distanceTo(agent.x, agent.y);
                        if (distance <= range && distance < nearestDistance) {
                            nearestDistance = distance;
                            nearestAgent = agent;
                        }
                    }
                }
                return nearestAgent;
            }

            /**
             * Check if the current leader (targetAgent) has disappeared.  If the
             * target has escaped or died, mark leaderGone = true and clear
             * targetAgent.  Followers should then be allowed to exit.
             */
            checkLeaderStatus() {
                if (this.targetAgent) {
                    if (this.targetAgent.isDead || this.targetAgent.hasEscaped) {
                        // Leader is gone (dead or has reached the destination)
                        this.leaderGone = true;
                        this.targetAgent = null;
                    }
                }
            }
            
            // Type 4 Smart Follower Methods
            updateType4Navigation(deltaTime) {
                this.targetSearchTimer += deltaTime * 1000;
                
                // Search for nearest Type 2 agent periodically
                // Check if our leader has vanished (dead or escaped)
                this.checkLeaderStatus();
                
                // Periodically search for a nearby Type 2/9 agent within vision range
                if (!this.targetAgent || this.targetSearchTimer > this.targetSearchInterval) {
                    const found = this.findNearestType2AgentInRange();
                    if (found) {
                        this.targetAgent = found;
                        this.leaderGone = false;
                    }
                    this.targetSearchTimer = 0;
                }

                if (this.targetAgent) {
                    // Use A* pathfinding to reach the leader's current location
                    // Only recalculate when target has moved significantly, path version changed, or stuck
                    const now = Date.now();
                    const currentVersion = (typeof window !== 'undefined' && window.pathVersion !== undefined) ? window.pathVersion : 0;
                    const needsNewPath = !this.currentPath ||
                        this.lastKnownPathVersion !== currentVersion ||
                        this.stuckTimer > 3000 ||
                        this.hasTargetMovedSignificantly();
                    
                    if (needsNewPath) {
                        this.requestNewPath(this.targetAgent.x, this.targetAgent.y);
                        this.lastPathRequest = now;
                        this.lastKnownPathVersion = currentVersion;
                        this.stuckTimer = 0;
                        this.lastTargetPosition = { x: this.targetAgent.x, y: this.targetAgent.y };
                    }
                    this.followPath();
                } else {
                    if (this.leaderGone) {
                        // Our leader is gone; path to the nearest destination if available
                        const nearestDestination = window.getNearestDestination ? window.getNearestDestination(this.x, this.y, this) : null;
                        if (nearestDestination) {
                            const now = Date.now();
                            const currentVersion = (typeof window !== 'undefined' && window.pathVersion !== undefined) ? window.pathVersion : 0;
                            const needsNewPath = !this.currentPath ||
                                this.lastKnownPathVersion !== currentVersion ||
                                this.stuckTimer > 3000;
                                
                            if (needsNewPath) {
                                this.requestNewPath(nearestDestination.x, nearestDestination.y);
                                this.lastPathRequest = now;
                                this.lastKnownPathVersion = currentVersion;
                                this.stuckTimer = 0;
                            }
                            this.followPath();
                        }
                    } else {
                        // No leader yet and leader is not gone: wander slowly around using random target
                        // Generate new random target if needed
                        if (!this.randomTarget || this.distanceTo(this.randomTarget.x, this.randomTarget.y) < 30) {
                            const width = (typeof gridManager !== 'undefined' && gridManager) ? gridManager.width : canvas.width;
                            const height = (typeof gridManager !== 'undefined' && gridManager) ? gridManager.height : canvas.height;
                            this.randomTarget = {
                                x: Math.random() * (width - 100) + 50,
                                y: Math.random() * (height - 100) + 50
                            };
                        }
                        const dx = this.randomTarget.x - this.x;
                        const dy = this.randomTarget.y - this.y;
                        const distance = Math.sqrt(dx * dx + dy * dy);
                        if (distance > 0) {
                            this.desiredVelocity.x = (dx / distance) * this.maxSpeed * 0.5;
                            this.desiredVelocity.y = (dy / distance) * this.maxSpeed * 0.5;
                        }
                    }
                }
            }
            
            followNearestType2AgentWithPathfinding(deltaTime) {
                this.targetSearchTimer += deltaTime * 1000;
                
                // Search for nearest Type 2 agent periodically
                if (!this.targetAgent || this.targetSearchTimer > this.targetSearchInterval) {
                    this.targetAgent = this.findNearestType2Agent();
                    this.targetSearchTimer = 0;
                }
                
                if (this.targetAgent) {
                    // Use A* pathfinding to reach the Type 2 agent's current location
                    const now = Date.now();
                    const currentVersion = (typeof window !== 'undefined' && window.pathVersion !== undefined) ? window.pathVersion : 0;
                    
                    // Request new path only if needed (path version changed, stuck, or target moved)
                    const needsNewPath = !this.currentPath || 
                        this.lastKnownPathVersion !== currentVersion ||
                        this.stuckTimer > 3000 ||
                        this.hasTargetMovedSignificantly();
                    
                    if (needsNewPath) {
                        this.requestNewPath(this.targetAgent.x, this.targetAgent.y);
                        this.lastPathRequest = now;
                        this.lastKnownPathVersion = currentVersion;
                        this.stuckTimer = 0;
                        this.lastTargetPosition = { x: this.targetAgent.x, y: this.targetAgent.y };
                    }
                    
                    // Follow current path
                    this.followPath();
                }
            }
            
            hasTargetMovedSignificantly() {
                if (!this.targetAgent || !this.lastTargetPosition) {
                    return true;
                }
                
                const dx = this.targetAgent.x - this.lastTargetPosition.x;
                const dy = this.targetAgent.y - this.lastTargetPosition.y;
                const distance = Math.sqrt(dx * dx + dy * dy);
                
                return distance > 30; // Replan if target moved more than 30 pixels
            }
            
            // Type 0 Smart Agent Methods
            updateMovementHistory() {
                // Add current position to history
                this.movementHistory.push({ x: this.x, y: this.y, time: Date.now() });
                
                // Keep only recent history
                if (this.movementHistory.length > this.historySize) {
                    this.movementHistory.shift();
                }
                
                // Clean old avoidance memory
                const now = Date.now();
                this.avoidanceMemory = this.avoidanceMemory.filter(
                    memory => now - memory.time < this.memoryDuration
                );
            }
            
            updateType0Navigation(deltaTime) {
                const now = Date.now();
                
                // Update vision periodically (every 500ms)
                if (now - this.lastVisionUpdate > this.visionUpdateInterval) {
                    this.updateVision();
                    this.lastVisionUpdate = now;
                }
                
                // Lightweight: Record direction history for oscillation detection (every 500ms)
                this.updateDirectionHistory(now);
                
                // Lightweight: Drop breadcrumbs occasionally (every 1s)
                this.updateBreadcrumbs(now);
                
                // Check for oscillation
                this.detectOscillation();
                
                // Check progress toward destination (every 2s)
                this.checkProgress(now);
                
                // Check if stuck
                const isStuck = this.detectStuckState(deltaTime);
                
                // State machine: wall-follow mode takes priority when oscillating
                if (this.wallFollowMode) {
                    this.executeWallFollow(deltaTime, now);
                } else if (isStuck && this.stuckTimer > 2000) {
                    // Stuck - start exploring
                    if (!this.isExploringAroundObstacle) {
                        this.startObstacleExploration();
                    } else {
                        this.continueObstacleExploration(deltaTime);
                    }
                } else if (this.isOscillating) {
                    // Detected oscillation - switch to wall-following
                    this.startWallFollow(now);
                } else if (this.isExploringAroundObstacle && !isStuck) {
                    // Recovered from stuck
                    this.isExploringAroundObstacle = false;
                    this.explorationTimer = 0;
                    this.currentPath = null;
                    this.performType0Navigation();
                } else if (!this.isExploringAroundObstacle) {
                    // Normal navigation with momentum
                    this.performType0NavigationWithMomentum();
                } else {
                    this.continueObstacleExploration(deltaTime);
                }
            }
            
            // Lightweight direction history update
            updateDirectionHistory(now) {
                if (now - this.lastDirectionRecord < this.directionRecordInterval) return;
                
                // Only record if we're actually moving
                const speed = Math.hypot(this.vx, this.vy);
                if (speed < 0.1) return;
                
                const currentAngle = Math.atan2(this.vy, this.vx);
                this.directionHistory.push(currentAngle);
                
                // Keep only last 5 directions
                if (this.directionHistory.length > 5) {
                    this.directionHistory.shift();
                }
                
                this.lastRecordedAngle = currentAngle;
                this.lastDirectionRecord = now;
            }
            
            // Lightweight breadcrumb update
            updateBreadcrumbs(now) {
                if (now - this.lastBreadcrumb < this.breadcrumbInterval) return;
                
                this.breadcrumbs.push({ x: this.x, y: this.y });
                
                // Keep only last 10 breadcrumbs
                if (this.breadcrumbs.length > 10) {
                    this.breadcrumbs.shift();
                }
                
                this.lastBreadcrumb = now;
            }
            
            // Detect oscillation (back-and-forth movement)
            detectOscillation() {
                if (this.directionHistory.length < 4) {
                    this.isOscillating = false;
                    return;
                }
                
                // Check for direction reversals
                let reversals = 0;
                for (let i = 1; i < this.directionHistory.length; i++) {
                    const prev = this.directionHistory[i - 1];
                    const curr = this.directionHistory[i];
                    let diff = Math.abs(curr - prev);
                    if (diff > Math.PI) diff = 2 * Math.PI - diff;
                    
                    // If direction changed by more than 120 degrees, it's a reversal
                    if (diff > Math.PI * 0.67) {
                        reversals++;
                    }
                }
                
                // Also check if we're near an old breadcrumb (circling back)
                let nearOldBreadcrumb = false;
                if (this.breadcrumbs.length >= 5) {
                    for (let i = 0; i < this.breadcrumbs.length - 3; i++) {
                        const crumb = this.breadcrumbs[i];
                        const dist = Math.hypot(this.x - crumb.x, this.y - crumb.y);
                        if (dist < 30) {
                            nearOldBreadcrumb = true;
                            break;
                        }
                    }
                }
                
                // Oscillating if 2+ reversals in last 4 moves OR circling back
                this.isOscillating = (reversals >= 2) || nearOldBreadcrumb;
                
                if (this.isOscillating) {
                    this.oscillationCount++;
                }
            }
            
            // Check if we're making progress toward destination
            checkProgress(now) {
                if (now - this.progressCheckTime < this.progressCheckInterval) return;
                
                const dest = window.getNearestDestination ? window.getNearestDestination(this.x, this.y, this) : null;
                if (!dest) return;
                
                const currentDist = Math.hypot(this.x - dest.x, this.y - dest.y);
                
                if (this.progressCheckPos) {
                    const prevDist = Math.hypot(this.progressCheckPos.x - dest.x, this.progressCheckPos.y - dest.y);
                    
                    // If we made progress, remember this direction as good
                    if (currentDist < prevDist - 10) {
                        this.lastGoodDirection = Math.atan2(this.vy, this.vx);
                    }
                }
                
                this.progressCheckPos = { x: this.x, y: this.y };
                this.progressCheckTime = now;
            }
            
            // Start wall-following mode
            startWallFollow(now) {
                this.wallFollowMode = true;
                this.wallFollowTimer = 0;
                
                // Alternate between left and right wall following based on oscillation count
                this.wallFollowDirection = (this.oscillationCount % 2 === 0) ? 1 : -1;
                
                // Clear oscillation state
                this.isOscillating = false;
                this.directionHistory = [];
                this.breadcrumbs = [];
            }
            
            // Execute wall-following behavior
            executeWallFollow(deltaTime, now) {
                this.wallFollowTimer += deltaTime * 1000;
                
                // Exit wall-follow mode after duration
                if (this.wallFollowTimer > this.wallFollowDuration) {
                    this.wallFollowMode = false;
                    this.oscillationCount = 0;
                    this.currentPath = null;
                    return;
                }
                
                // Find nearest visible wall
                let nearestWall = null;
                let nearestDist = Infinity;
                
                for (const wall of this.visibleWalls) {
                    const dist = this.distanceToWall(wall);
                    if (dist < nearestDist) {
                        nearestDist = dist;
                        nearestWall = wall;
                    }
                }
                
                const dest = window.getNearestDestination ? window.getNearestDestination(this.x, this.y, this) : null;
                
                if (nearestWall && nearestDist < 80) {
                    // Wall-follow: move parallel to wall
                    const wallAngle = Math.atan2(nearestWall.y2 - nearestWall.y1, nearestWall.x2 - nearestWall.x1);
                    
                    // Choose direction along wall that's more toward destination
                    let moveAngle = wallAngle;
                    if (dest) {
                        const destAngle = Math.atan2(dest.y - this.y, dest.x - this.x);
                        let diff1 = Math.abs(wallAngle - destAngle);
                        let diff2 = Math.abs((wallAngle + Math.PI) - destAngle);
                        if (diff1 > Math.PI) diff1 = 2 * Math.PI - diff1;
                        if (diff2 > Math.PI) diff2 = 2 * Math.PI - diff2;
                        
                        moveAngle = (diff1 < diff2) ? wallAngle : wallAngle + Math.PI;
                    } else {
                        // No destination - use wall-follow direction preference
                        moveAngle = wallAngle + (this.wallFollowDirection * Math.PI / 2);
                    }
                    
                    // Add slight push away from wall
                    const wallMidX = (nearestWall.x1 + nearestWall.x2) / 2;
                    const wallMidY = (nearestWall.y1 + nearestWall.y2) / 2;
                    const awayAngle = Math.atan2(this.y - wallMidY, this.x - wallMidX);
                    
                    // Blend move angle with away angle
                    const blendedAngle = moveAngle + (awayAngle - moveAngle) * 0.2;
                    
                    this.desiredVelocity.x = Math.cos(blendedAngle) * this.maxSpeed;
                    this.desiredVelocity.y = Math.sin(blendedAngle) * this.maxSpeed;
                } else if (dest) {
                    // No wall nearby - move toward destination
                    const dx = dest.x - this.x;
                    const dy = dest.y - this.y;
                    const dist = Math.hypot(dx, dy);
                    if (dist > 0) {
                        this.desiredVelocity.x = (dx / dist) * this.maxSpeed;
                        this.desiredVelocity.y = (dy / dist) * this.maxSpeed;
                    }
                } else {
                    // No wall, no destination - just explore
                    this.desiredVelocity.x = Math.cos(this.angle) * this.maxSpeed;
                    this.desiredVelocity.y = Math.sin(this.angle) * this.maxSpeed;
                }
            }
            
            // Normal navigation with momentum (prefer continuing in same direction)
            performType0NavigationWithMomentum() {
                // Use standard Type 0 navigation
                this.performType0Navigation();
                
                // Add momentum bias - if we have a good direction, slightly favor it
                if (this.lastGoodDirection !== 0) {
                    const currentAngle = Math.atan2(this.desiredVelocity.y, this.desiredVelocity.x);
                    let angleDiff = this.lastGoodDirection - currentAngle;
                    if (angleDiff > Math.PI) angleDiff -= 2 * Math.PI;
                    if (angleDiff < -Math.PI) angleDiff += 2 * Math.PI;
                    
                    // Only apply momentum if not turning too sharply
                    if (Math.abs(angleDiff) < Math.PI / 2) {
                        const momentum = 0.1;
                        const blendedAngle = currentAngle + angleDiff * momentum;
                        const speed = Math.hypot(this.desiredVelocity.x, this.desiredVelocity.y);
                        this.desiredVelocity.x = Math.cos(blendedAngle) * speed;
                        this.desiredVelocity.y = Math.sin(blendedAngle) * speed;
                    }
                }
            }
            
            // Update vision system for Type 0 agents
            updateVision() {
                const previousObstacleCount = this.knownObstacles.size;
                
                // Clear current visible obstacles
                this.visibleWalls = [];
                this.visibleFires = [];
                
                // Check walls within vision range
                for (let i = 0; i < walls.length; i++) {
                    const wall = walls[i];
                    if (this.canSeeWall(wall)) {
                        this.visibleWalls.push(wall);
                        this.knownObstacles.add(`wall_${i}`);
                    }
                }
                
                // Check grid cell walls within vision range
                if (gridManager && gridManager.gridCellWalls) {
                    for (const key of gridManager.gridCellWalls) {
                        const [gridX, gridY] = key.split(',').map(Number);
                        const gridWorldPos = gridManager.gridToWorld(gridX, gridY);
                        
                        // IMPROVED: Check if grid cell wall is within vision range
                        // Check distance to center and also to edges of the cell
                        const cellSize = gridManager.cellSize;
                        const halfCell = cellSize / 2;
                        const centerDistance = this.distanceTo(gridWorldPos.x, gridWorldPos.y);
                        
                        // Check if any part of the grid cell is within vision range
                        const corners = [
                            {x: gridWorldPos.x - halfCell, y: gridWorldPos.y - halfCell},
                            {x: gridWorldPos.x + halfCell, y: gridWorldPos.y - halfCell},
                            {x: gridWorldPos.x + halfCell, y: gridWorldPos.y + halfCell},
                            {x: gridWorldPos.x - halfCell, y: gridWorldPos.y + halfCell}
                        ];
                        
                        let isVisible = centerDistance <= this.visionRange;
                        if (!isVisible) {
                            // Check if any corner is within vision range
                            for (const corner of corners) {
                                if (this.distanceTo(corner.x, corner.y) <= this.visionRange) {
                                    isVisible = true;
                                    break;
                                }
                            }
                        }
                        
                        if (isVisible) {
                            // Create a wall-like object for the grid cell
                            const gridWall = {
                                x1: gridWorldPos.x - halfCell,
                                y1: gridWorldPos.y - halfCell,
                                x2: gridWorldPos.x + halfCell,
                                y2: gridWorldPos.y + halfCell,
                                isGridWall: true,
                                gridX: gridX,
                                gridY: gridY
                            };
                            
                            // Check if agent can see this grid wall (not blocked by other obstacles)
                            if (this.canSeeGridWall(gridWall)) {
                                this.visibleWalls.push(gridWall);
                                this.knownObstacles.add(`gridwall_${key}`);
                            }
                        }
                    }
                }
                
                // Check fires within vision range
                for (let i = 0; i < fires.length; i++) {
                    const fire = fires[i];
                    if (this.canSeeFire(fire)) {
                        this.visibleFires.push(fire);
                        this.knownObstacles.add(`fire_${i}`);
                    }
                }
                
                // If new obstacles discovered, update path
                if (this.knownObstacles.size > previousObstacleCount) {
                    this.currentPath = null; // Force path recalculation
                }
            }
            
            // Check if agent can see a wall (not blocked by other walls)
            canSeeWall(wall) {
                // Check if wall is within vision range
                const wallMidX = (wall.x1 + wall.x2) / 2;
                const wallMidY = (wall.y1 + wall.y2) / 2;
                const distanceToWall = this.distanceTo(wallMidX, wallMidY);
                
                if (distanceToWall > this.visionRange) {
                    return false;
                }
                
                // Check line of sight to wall (not blocked by other visible walls)
                return this.hasLineOfSight(this.x, this.y, wallMidX, wallMidY, wall);
            }
            
            // Check if agent can see a grid wall (not blocked by other obstacles)
            canSeeGridWall(gridWall) {
                // Grid wall center position
                const gridWallMidX = (gridWall.x1 + gridWall.x2) / 2;
                const gridWallMidY = (gridWall.y1 + gridWall.y2) / 2;
                
                // FIXED: Check line of sight excluding the target Grid Wall itself
                return this.hasLineOfSightToGridWall(this.x, this.y, gridWallMidX, gridWallMidY, gridWall);
            }
            
            // Check line of sight to a Grid Wall, excluding the target Grid Wall from blocking
            hasLineOfSightToGridWall(x1, y1, x2, y2, excludeGridWall) {
                // Check against regular walls
                for (const wall of walls) {
                    if (wall.isInvisible) continue;
                    
                    if (this.lineIntersectsWall(x1, y1, x2, y2, wall)) {
                        return false;
                    }
                }
                
                // Check against grid cell walls (excluding the target Grid Wall)
                if (gridManager && gridManager.gridCellWalls) {
                    for (const key of gridManager.gridCellWalls) {
                        const [gridX, gridY] = key.split(',').map(Number);
                        
                        // Skip the target Grid Wall
                        if (excludeGridWall && gridX === excludeGridWall.gridX && gridY === excludeGridWall.gridY) {
                            continue;
                        }
                        
                        const gridWorldPos = gridManager.gridToWorld(gridX, gridY);
                        const cellSize = gridManager.cellSize;
                        const halfCell = cellSize / 2;
                        
                        // Create wall segments for the grid cell (4 sides of the rectangle)
                        const gridWallSegments = [
                            { x1: gridWorldPos.x - halfCell, y1: gridWorldPos.y - halfCell, x2: gridWorldPos.x + halfCell, y2: gridWorldPos.y - halfCell }, // top
                            { x1: gridWorldPos.x + halfCell, y1: gridWorldPos.y - halfCell, x2: gridWorldPos.x + halfCell, y2: gridWorldPos.y + halfCell }, // right
                            { x1: gridWorldPos.x + halfCell, y1: gridWorldPos.y + halfCell, x2: gridWorldPos.x - halfCell, y2: gridWorldPos.y + halfCell }, // bottom
                            { x1: gridWorldPos.x - halfCell, y1: gridWorldPos.y + halfCell, x2: gridWorldPos.x - halfCell, y2: gridWorldPos.y - halfCell }  // left
                        ];
                        
                        for (const segment of gridWallSegments) {
                            if (this.lineIntersectsWall(x1, y1, x2, y2, segment)) {
                                return false;
                            }
                        }
                    }
                }
                
                return true;
            }
            
            // Check if agent can see a fire (not blocked by walls)
            canSeeFire(fire) {
                const distanceToFire = this.distanceTo(fire.x, fire.y);
                
                if (distanceToFire > this.visionRange) {
                    return false;
                }
                
                // Check line of sight to fire
                return this.hasLineOfSight(this.x, this.y, fire.x, fire.y);
            }
            
            // Check line of sight between two points
            hasLineOfSight(x1, y1, x2, y2, excludeWall = null) {
                // For Type 0 agents, always check against ALL walls (not just visible ones)
                // This ensures they can't see through walls they haven't discovered yet
                for (const wall of walls) {
                    if (wall === excludeWall || wall.isInvisible) continue;
                    
                    if (this.lineIntersectsWall(x1, y1, x2, y2, wall)) {
                        return false;
                    }
                }
                
                // Also check against grid cell walls
                if (gridManager && gridManager.gridCellWalls) {
                    for (const key of gridManager.gridCellWalls) {
                        const [gridX, gridY] = key.split(',').map(Number);
                        const gridWorldPos = gridManager.gridToWorld(gridX, gridY);
                        const cellSize = gridManager.cellSize;
                        const halfCell = cellSize / 2;
                        
                        // Create wall segments for the grid cell (4 sides of the rectangle)
                        const gridWallSegments = [
                            { x1: gridWorldPos.x - halfCell, y1: gridWorldPos.y - halfCell, x2: gridWorldPos.x + halfCell, y2: gridWorldPos.y - halfCell }, // top
                            { x1: gridWorldPos.x + halfCell, y1: gridWorldPos.y - halfCell, x2: gridWorldPos.x + halfCell, y2: gridWorldPos.y + halfCell }, // right
                            { x1: gridWorldPos.x + halfCell, y1: gridWorldPos.y + halfCell, x2: gridWorldPos.x - halfCell, y2: gridWorldPos.y + halfCell }, // bottom
                            { x1: gridWorldPos.x - halfCell, y1: gridWorldPos.y + halfCell, x2: gridWorldPos.x - halfCell, y2: gridWorldPos.y - halfCell }  // left
                        ];
                        
                        for (const segment of gridWallSegments) {
                            if (this.lineIntersectsWall(x1, y1, x2, y2, segment)) {
                                return false;
                            }
                        }
                    }
                }
                
                return true;
            }
            
            // Check if a line intersects with a wall
            lineIntersectsWall(x1, y1, x2, y2, wall) {
                // Line-line intersection algorithm
                const denom = (x1 - x2) * (wall.y1 - wall.y2) - (y1 - y2) * (wall.x1 - wall.x2);
                
                if (Math.abs(denom) < 0.0001) {
                    return false; // Lines are parallel
                }
                
                const t = ((x1 - wall.x1) * (wall.y1 - wall.y2) - (y1 - wall.y1) * (wall.x1 - wall.x2)) / denom;
                const u = -((x1 - x2) * (y1 - wall.y1) - (y1 - y2) * (x1 - wall.x1)) / denom;
                
                return t >= 0 && t <= 1 && u >= 0 && u <= 1;
            }
            
            // Type 0 specific pathfinding using only visible obstacles
            performType0Navigation() {
                const now = Date.now();
                
                // Get nearest destination for this agent
                const nearestDestination = window.getNearestDestination ? window.getNearestDestination(this.x, this.y, this) : null;
                if (!nearestDestination) return;
                
                // For Type 0 agents, only request new path if they don't have one yet
                // Do NOT automatically recalculate paths based on time intervals
                if (!this.currentPath) {
                    this.requestType0Path(nearestDestination.x, nearestDestination.y);
                    this.lastPathRequest = now;
                }
                
                // Follow current path
                this.followPath();
            }
            
            // Request path using only visible obstacles
            requestType0Path(targetX, targetY) {
                if (!pathManager || !gridManager) return;
                
                // Create a temporary grid manager with only visible obstacles
                // Type 0 agents should only avoid obstacles they can see
                // IMPORTANT: Use same dimensions and cell size as main grid
                // Create a temporary grid using the dimensions of the global
                // grid manager rather than the visible canvas.  This
                // allows Type 0 agents to plan paths across the full map
                // when minimaps are active.
                const tempWidth = (typeof gridManager !== 'undefined' && gridManager) ? gridManager.width : canvas.width;
                const tempHeight = (typeof gridManager !== 'undefined' && gridManager) ? gridManager.height : canvas.height;
                const tempGrid = new GridManager(tempWidth, tempHeight, gridManager.cellSize);
                
                // Add only visible walls to the grid
                for (const wall of this.visibleWalls) {
                    if (wall.isGridWall) {
                        // FIXED: For grid walls, expand the blocked area to account for agent radius
                        // This prevents agents from trying to navigate through narrow gaps
                        const agentRadius = this.radius;
                        const cellSize = gridManager.cellSize;
                        const expansionCells = Math.ceil(agentRadius / cellSize);
                        
                        // Mark the main grid wall cell and surrounding cells
                        for (let dx = -expansionCells; dx <= expansionCells; dx++) {
                            for (let dy = -expansionCells; dy <= expansionCells; dy++) {
                                const expandedX = wall.gridX + dx;
                                const expandedY = wall.gridY + dy;
                                
                                // Check if the expanded cell is within reasonable distance
                                const distance = Math.sqrt(dx * dx + dy * dy) * cellSize;
                                if (distance <= agentRadius + cellSize/2) {
                                    tempGrid.setGridCellWall(expandedX, expandedY, true);
                                }
                            }
                        }
                    } else {
                        // For regular walls, mark the line as blocked.  If the wall
                        // has repulsion breaks, do not block the segments
                        // corresponding to those breaks so that agents can
                        // cross at crosswalks or where repulsion has been
                        // erased.  Walls with repulsion disabled entirely
                        // still block the grid since the geometry remains.
                        if (Array.isArray(wall.repulsionBreaks) && wall.repulsionBreaks.length > 0) {
                            // Sort breaks and construct block segments
                            const breaks = wall.repulsionBreaks.slice().sort((a, b) => a.start - b.start);
                            let currentStart = 0;
                            const toPoint = (t) => {
                                const x = wall.x1 + (wall.x2 - wall.x1) * t;
                                const y = wall.y1 + (wall.y2 - wall.y1) * t;
                                return { x, y };
                            };
                            for (const br of breaks) {
                                const segStartT = currentStart;
                                const segEndT = Math.max(0, Math.min(1, br.start));
                                if (segEndT > segStartT) {
                                    const p1 = toPoint(segStartT);
                                    const p2 = toPoint(segEndT);
                                    tempGrid.markLineBlocked(p1.x, p1.y, p2.x, p2.y);
                                }
                                currentStart = Math.max(currentStart, Math.min(1, br.end));
                            }
                            if (currentStart < 1) {
                                const p1 = toPoint(currentStart);
                                const p2 = toPoint(1);
                                tempGrid.markLineBlocked(p1.x, p1.y, p2.x, p2.y);
                            }
                        } else {
                            tempGrid.markLineBlocked(wall.x1, wall.y1, wall.x2, wall.y2);
                        }
                    }
                }
                
                // Add only visible fires to the grid
                for (const fire of this.visibleFires) {
                    tempGrid.markCircleBlocked(fire.x, fire.y, fire.radius + 20);
                }
                
                // Use temporary pathfinding with visible obstacles only
                this.currentPath = this.findPathWithGrid(tempGrid, this.x, this.y, targetX, targetY);
                this.currentWaypoint = 0;
                
                // Skip the first waypoint if it's too close to current position
                if (this.currentPath && this.currentPath.length > 1) {
                    const firstWaypoint = this.currentPath[0];
                    const distToFirst = this.distanceTo(firstWaypoint.x, firstWaypoint.y);
                    if (distToFirst < 15) {
                        this.currentWaypoint = 1;
                    }
                }
            }
            
            // Calculate wall repulsion cost for Type 0 agents using only visible obstacles
            calculateWallRepulsionCostForType0(worldX, worldY) {
                let repulsionCost = 0;
                const maxRepulsionDistance = wallRepulsionRange; // Use dynamic slider value
                
                // Check repulsion from visible walls only
                for (const wall of this.visibleWalls) {
                    let distance;
                    
                    if (wall.isGridWall) {
                        // For grid walls, calculate distance to rectangle center
                        const centerX = (wall.x1 + wall.x2) / 2;
                        const centerY = (wall.y1 + wall.y2) / 2;
                        const dx = worldX - centerX;
                        const dy = worldY - centerY;
                        distance = Math.sqrt(dx * dx + dy * dy);
                    } else {
                        // For regular walls, calculate distance to line segment
                        distance = this.distanceToLineSegment(worldX, worldY, wall.x1, wall.y1, wall.x2, wall.y2);
                    }
                    
                    if (distance < maxRepulsionDistance) {
                        // Higher cost for positions closer to walls
                        const normalizedDistance = distance / maxRepulsionDistance;
                        const repulsionStrength = (1 - normalizedDistance) * 10; // Scale factor
                        repulsionCost += repulsionStrength;
                    }
                }
                
                // Check repulsion from visible fires only
                for (const fire of this.visibleFires) {
                    const dx = worldX - fire.x;
                    const dy = worldY - fire.y;
                    const distance = Math.sqrt(dx * dx + dy * dy);
                    const fireRadius = fire.radius;
                    const maxFireRepulsionDistance = fireRadius + 50;
                    
                    if (distance < maxFireRepulsionDistance) {
                        const distanceFromEdge = distance - fireRadius;
                        if (distanceFromEdge < 50) {
                            const normalizedDistance = Math.max(0, distanceFromEdge) / 50;
                            const repulsionStrength = (1 - normalizedDistance) * 15; // Higher cost for fire
                            repulsionCost += repulsionStrength;
                        }
                    }
                }
                
                return repulsionCost;
            }
            
            // Custom pathfinding using a specific grid
            findPathWithGrid(grid, startX, startY, endX, endY) {
                const startTime = performance.now();
                
                const start = grid.worldToGrid(startX, startY);
                const end = grid.worldToGrid(endX, endY);
                
                // Check if start or end is blocked
                if (grid.isBlocked(start.x, start.y) || grid.isBlocked(end.x, end.y)) {
                    lastPathfindingTime = performance.now() - startTime;
                    return null;
                }
                
                // A* algorithm
                const openSet = [{ ...start, f: 0, g: 0, h: 0, parent: null }];
                const closedSet = new Set();
                const openSetMap = new Map();
                openSetMap.set(`${start.x},${start.y}`, openSet[0]);
                
                while (openSet.length > 0) {
                    // Find node with lowest f score
                    let current = openSet[0];
                    let currentIndex = 0;
                    
                    for (let i = 1; i < openSet.length; i++) {
                        if (openSet[i].f < current.f) {
                            current = openSet[i];
                            currentIndex = i;
                        }
                    }
                    
                    // Remove current from open set
                    openSet.splice(currentIndex, 1);
                    openSetMap.delete(`${current.x},${current.y}`);
                    closedSet.add(`${current.x},${current.y}`);
                    
                    // Check if we reached the goal
                    if (current.x === end.x && current.y === end.y) {
                        const path = [];
                        let node = current;
                        while (node) {
                            const worldPos = grid.gridToWorld(node.x, node.y);
                            path.unshift(worldPos);
                            node = node.parent;
                        }
                        lastPathfindingTime = performance.now() - startTime;
                        return path;
                    }
                    
                    // Check neighbors
                    const neighbors = grid.getNeighbors(current.x, current.y);
                    
                    for (const neighbor of neighbors) {
                        const neighborKey = `${neighbor.x},${neighbor.y}`;
                        
                        if (closedSet.has(neighborKey)) continue;
                        
                        // Calculate base cost
                        let g = current.g + neighbor.cost;
                        
                        // Add wall repulsion cost for Type 0 agents
                        const worldPos = grid.gridToWorld(neighbor.x, neighbor.y);
                        const repulsionCost = this.calculateWallRepulsionCostForType0(worldPos.x, worldPos.y);
                        g += repulsionCost;
                        
                        const h = Math.sqrt(Math.pow(neighbor.x - end.x, 2) + Math.pow(neighbor.y - end.y, 2));
                        const f = g + h;
                        
                        const existingNode = openSetMap.get(neighborKey);
                        
                        if (!existingNode || g < existingNode.g) {
                            const node = {
                                x: neighbor.x,
                                y: neighbor.y,
                                f, g, h,
                                parent: current
                            };
                            
                            if (!existingNode) {
                                openSet.push(node);
                                openSetMap.set(neighborKey, node);
                            } else {
                                // Update existing node
                                existingNode.f = f;
                                existingNode.g = g;
                                existingNode.h = h;
                                existingNode.parent = current;
                            }
                        }
                    }
                }
                
                lastPathfindingTime = performance.now() - startTime;
                return null; // No path found
            }
            
            detectStuckState(deltaTime) {
                // Calculate current speed
                const currentSpeed = Math.sqrt(this.vx * this.vx + this.vy * this.vy);
                
                // Only consider stuck if agent is essentially motionless
                if (currentSpeed < this.stuckDetectionThreshold) {
                    this.stuckTimer += deltaTime * 1000;
                } else {
                    this.stuckTimer = 0;
                    return false;
                }
                
                // Consider stuck only if motionless for the full threshold time AND near an obstacle
                if (this.stuckTimer > this.stuckTimeThreshold) {
                    // Additional check: are we near fire or walls?
                    const nearObstacle = this.isNearObstacle();
                    if (nearObstacle) {
                        return true;
                    }
                }
                
                return false;
            }
            
            // Check if agent is currently blocked by obstacles in their immediate path
            isCurrentlyBlocked() {
                if (!destination) return false;
                
                // Check if there's a direct obstacle blocking the path to destination
                const dx = destination.x - this.x;
                const dy = destination.y - this.y;
                const distance = Math.sqrt(dx * dx + dy * dy);
                
                if (distance === 0) return false;
                
                // Normalize direction
                const dirX = dx / distance;
                const dirY = dy / distance;
                
                // Check a short distance ahead (about 2-3 agent radii)
                const checkDistance = this.radius * 3;
                const checkX = this.x + dirX * checkDistance;
                const checkY = this.y + dirY * checkDistance;
                
                // For Type 0 agents, only check visible obstacles
                if (this.type === 0) {
                    // Check if blocked by visible fire
                    for (const fire of this.visibleFires) {
                        const distToFire = this.distanceTo(fire.x, fire.y);
                        const checkDistToFire = Math.sqrt((checkX - fire.x) ** 2 + (checkY - fire.y) ** 2);
                        if (checkDistToFire < fire.radius + this.radius + 10) {
                            return true;
                        }
                    }
                    
                    // Check if blocked by visible walls
                    for (const wall of this.visibleWalls) {
                        if (this.lineIntersectsWall(this.x, this.y, checkX, checkY, wall)) {
                            return true;
                        }
                    }
                } else {
                    // For other agent types, check all obstacles
                    // Check if blocked by fire
                    for (const fire of fires) {
                        const checkDistToFire = Math.sqrt((checkX - fire.x) ** 2 + (checkY - fire.y) ** 2);
                        if (checkDistToFire < fire.radius + this.radius + 10) {
                            return true;
                        }
                    }
                    
                    // Check if blocked by walls
                    for (const wall of walls) {
                        if (this.lineIntersectsWall(this.x, this.y, checkX, checkY, wall)) {
                            return true;
                        }
                    }
                }
                
                return false;
            }
            
            isNearObstacle() {
                // For Type 0 agents, only check visible obstacles
                if (this.type === 0) {
                    // Check if near visible fire
                    for (const fire of this.visibleFires) {
                        const distance = this.distanceTo(fire.x, fire.y);
                        if (distance < fire.radius + 40) {
                            return true;
                        }
                    }
                    
                    // Check if near visible walls
                    for (const wall of this.visibleWalls) {
                        const distance = this.distanceToWall(wall);
                        if (distance < 30) {
                            return true;
                        }
                    }
                } else {
                    // For other agent types, check all obstacles
                    // Check if near fire
                    for (const fire of fires) {
                        const distance = this.distanceTo(fire.x, fire.y);
                        if (distance < fire.radius + 40) {
                            return true;
                        }
                    }
                    
                    // Check if near walls
                    for (const wall of walls) {
                        const distance = this.distanceToWall(wall);
                        if (distance < 30) {
                            return true;
                        }
                    }
                }
                
                return false;
            }
            
            startObstacleExploration() {
                this.isExploringAroundObstacle = true;
                this.explorationTimer = 0;
                const now = Date.now();
                
                // Remember this stuck position
                this.lastStuckPosition = { x: this.x, y: this.y };
                this.avoidanceMemory.push({
                    x: this.x,
                    y: this.y,
                    time: now
                });
                
                // Clean up old avoidance memories
                this.avoidanceMemory = this.avoidanceMemory.filter(m => now - m.time < 15000);
                
                // Choose exploration direction
                this.explorationAngle = this.findBestExplorationDirection();
            }
            
            findBestExplorationDirection() {
                const numDirections = 8;
                let bestAngle = 0;
                let bestScore = -Infinity;
                
                for (let i = 0; i < numDirections; i++) {
                    const angle = (i / numDirections) * Math.PI * 2;
                    const score = this.evaluateDirection(angle);
                    
                    if (score > bestScore) {
                        bestScore = score;
                        bestAngle = angle;
                    }
                }
                
                return bestAngle;
            }
            
            evaluateDirection(angle) {
                const testDistance = this.explorationRadius;
                const testX = this.x + Math.cos(angle) * testDistance;
                const testY = this.y + Math.sin(angle) * testDistance;
                
                let score = 100; // Base score
                
                // For Type 0 agents, use lightweight breadcrumb checking
                if (this.type === 0) {
                    // Penalize directions toward visible fire
                    for (const fire of this.visibleFires) {
                        const distToFire = Math.sqrt((testX - fire.x) ** 2 + (testY - fire.y) ** 2);
                        if (distToFire < fire.radius + 50) {
                            score -= 200;
                        }
                    }
                    
                    // Penalize directions toward visible walls
                    for (const wall of this.visibleWalls) {
                        const distToWall = this.pointDistanceToWall(testX, testY, wall);
                        if (distToWall < 30) {
                            score -= 150;
                        }
                    }
                    
                    // Penalize directions toward recent breadcrumbs (avoid revisiting)
                    if (this.breadcrumbs) {
                        for (const crumb of this.breadcrumbs) {
                            const dist = Math.hypot(testX - crumb.x, testY - crumb.y);
                            if (dist < 35) {
                                score -= 60;
                                break;
                            }
                        }
                    }
                } else {
                    // For other agent types, consider all obstacles
                    // Penalize directions toward fire
                    for (const fire of fires) {
                        const distToFire = Math.sqrt((testX - fire.x) ** 2 + (testY - fire.y) ** 2);
                        if (distToFire < fire.radius + 50) {
                            score -= 200;
                        }
                    }
                    
                    // Penalize directions toward walls
                    for (const wall of walls) {
                        const distToWall = this.pointDistanceToWall(testX, testY, wall);
                        if (distToWall < 30) {
                            score -= 150;
                        }
                    }
                }
                
                // Penalize directions toward remembered stuck positions
                for (const memory of this.avoidanceMemory) {
                    const distToMemory = Math.sqrt((testX - memory.x) ** 2 + (testY - memory.y) ** 2);
                    if (distToMemory < 40) {
                        score -= 100;
                    }
                }
                
                // Bonus for directions toward destination
                if (destination) {
                    const destAngle = Math.atan2(destination.y - this.y, destination.x - this.x);
                    const angleDiff = Math.abs(angle - destAngle);
                    const normalizedDiff = Math.min(angleDiff, Math.PI * 2 - angleDiff);
                    score += (Math.PI - normalizedDiff) * 30;
                }
                
                return score;
            }
            
            continueObstacleExploration(deltaTime) {
                this.explorationTimer += deltaTime * 1000;
                
                // Move in exploration direction
                this.desiredVelocity.x = Math.cos(this.explorationAngle) * this.maxSpeed;
                this.desiredVelocity.y = Math.sin(this.explorationAngle) * this.maxSpeed;
                
                // Check if we should stop exploring
                if (this.explorationTimer > this.explorationInterval) {
                    // Check if we're clear of obstacles
                    if (!this.isNearObstacle()) {
                        this.isExploringAroundObstacle = false;
                        this.explorationTimer = 0;
                    } else {
                        // Try a new direction
                        this.explorationAngle = this.findBestExplorationDirection();
                        this.explorationTimer = 0;
                    }
                }
            }
            
            performNormalNavigation() {
                const now = Date.now();
                const currentVersion = (typeof window !== 'undefined' && window.pathVersion !== undefined) ? window.pathVersion : 0;
                const destination = window.getNearestDestination ? window.getNearestDestination(this.x, this.y, this) : null;
                
                if (!destination) return;
                
                // Request new path only when needed
                const needsNewPath = !this.currentPath || 
                    this.lastKnownPathVersion !== currentVersion ||
                    this.stuckTimer > 3000;
                
                if (needsNewPath) {
                    this.requestNewPath(destination.x, destination.y);
                    this.lastPathRequest = now;
                    this.lastKnownPathVersion = currentVersion;
                    this.stuckTimer = 0;
                }
                
                // Follow current path
                this.followPath();
            }
            
            distanceToWall(wall) {
                return this.distanceToLineSegment(this.x, this.y, wall.x1, wall.y1, wall.x2, wall.y2);
            }
            
            pointDistanceToWall(x, y, wall) {
                // Calculate distance from point to wall line segment
                const A = x - wall.x1;
                const B = y - wall.y1;
                const C = wall.x2 - wall.x1;
                const D = wall.y2 - wall.y1;
                
                const dot = A * C + B * D;
                const lenSq = C * C + D * D;
                
                if (lenSq === 0) return Math.sqrt(A * A + B * B);
                
                let param = dot / lenSq;
                param = Math.max(0, Math.min(1, param));
                
                const xx = wall.x1 + param * C;
                const yy = wall.y1 + param * D;
                
                const dx = x - xx;
                const dy = y - yy;
                
                return Math.sqrt(dx * dx + dy * dy);
            }
            
            applyEnhancedCollisionAvoidance(deltaTime) {
                // Apply collision avoidance with other agents
                this.calculateCollisionAvoidance();
                
                // Apply separation force
                this.calculateSeparation();
                
                // Apply enhanced wall avoidance
                this.addWallRepulsion();
                
                // Combine all forces with desired velocity
                const steeringForceX = this.desiredVelocity.x - this.vx;
                const steeringForceY = this.desiredVelocity.y - this.vy;
                
                  // Apply forces with different weights
                let totalForceX, totalForceY;
                
                // Standard force combination for all agents
                totalForceX = steeringForceX * 0.7 + 
                              this.collisionAvoidanceForce.x * collisionStrength + 
                              this.separationForce.x * 0.5 + 
                              this.wallRepulsionForce.x * wallRepulsionStrength;
                    
                totalForceY = steeringForceY * 0.7 + 
                              this.collisionAvoidanceForce.y * collisionStrength + 
                              this.separationForce.y * 0.5 + 
                              this.wallRepulsionForce.y * wallRepulsionStrength;
                
                // Apply acceleration limits
                const maxAcceleration = this.maxSpeed * 2;
                const acceleration = Math.sqrt(totalForceX * totalForceX + totalForceY * totalForceY);
                
                // FRAME-RATE INDEPENDENT force application
                // Scale by deltaTime * 60 so that at any FPS, the same total force is applied per second
                const dtScale = deltaTime * 60;
                
                if (acceleration > maxAcceleration) {
                    const scale = maxAcceleration / acceleration;
                    this.vx += totalForceX * scale * 0.1 * dtScale;
                    this.vy += totalForceY * scale * 0.1 * dtScale;
                } else {
                    this.vx += totalForceX * 0.1 * dtScale;
                    this.vy += totalForceY * 0.1 * dtScale;
                }
            }
            
            calculateCollisionAvoidance() {
                // Expand the collision detection radius for social‑force (Type 10) agents.
                // Type 10 agents need to perceive nearby agents from farther away to
                // plan avoidance manoeuvres proactively.  Use twice the global
                // collisionRadius for them; other agents retain the default value.
                let avoidanceRadius = collisionRadius;
                if (this.type === 10) {
                    avoidanceRadius = collisionRadius * 2;
                }
                
                // Use spatial partitioning for O(n) collision detection instead of O(n²)
                const nearbyAgents = this.getNearbyAgents(avoidanceRadius * 2);
                
                for (const other of nearbyAgents) {
                    if (other === this || other.isDead || other.hasEscaped) continue;
                    
                    collisionChecksPerFrame++;
                    
                    const dx = other.x - this.x;
                    const dy = other.y - this.y;
                    const distance = Math.sqrt(dx * dx + dy * dy);
                    
                    if (distance < avoidanceRadius && distance > 0) {
                        // Predict future collision
                        const relativeVelocityX = other.vx - this.vx;
                        const relativeVelocityY = other.vy - this.vy;
                        
                        // Time to closest approach
                        const timeToClosest = -(dx * relativeVelocityX + dy * relativeVelocityY) / 
                                            (relativeVelocityX * relativeVelocityX + relativeVelocityY * relativeVelocityY + 0.001);
                        
                        if (timeToClosest > 0 && timeToClosest < this.lookAheadTime) {
                            // Predict positions at closest approach
                            const futureX = this.x + this.vx * timeToClosest;
                            const futureY = this.y + this.vy * timeToClosest;
                            const otherFutureX = other.x + other.vx * timeToClosest;
                            const otherFutureY = other.y + other.vy * timeToClosest;
                            
                            const futureDx = otherFutureX - futureX;
                            const futureDy = otherFutureY - futureY;
                            const futureDistance = Math.sqrt(futureDx * futureDx + futureDy * futureDy);
                            
                            // If collision predicted, apply avoidance force
                            if (futureDistance < this.radius + other.radius + 5) {
                                const avoidanceStrength = (avoidanceRadius - distance) / avoidanceRadius;
                                const urgency = Math.max(0, 1 - timeToClosest / this.lookAheadTime);
                                
                                // Calculate avoidance direction (perpendicular to relative velocity)
                                let avoidX, avoidY;
                                if (Math.abs(relativeVelocityX) > 0.1 || Math.abs(relativeVelocityY) > 0.1) {
                                    // Perpendicular to relative velocity
                                    avoidX = -relativeVelocityY;
                                    avoidY = relativeVelocityX;
                                } else {
                                    // Direct separation if no relative velocity
                                    avoidX = -dx;
                                    avoidY = -dy;
                                }
                                
                                const avoidLength = Math.sqrt(avoidX * avoidX + avoidY * avoidY);
                                if (avoidLength > 0) {
                                    avoidX /= avoidLength;
                                    avoidY /= avoidLength;
                                    
                                // Check if both agents are in the same queue
                                const repulsionMultiplier = (this.isQueuing && other.isQueuing) ? 0.1 : 1.0;
                                
                                const force = avoidanceStrength * urgency * 2.0 * repulsionMultiplier;
                                this.collisionAvoidanceForce.x += avoidX * force;
                                this.collisionAvoidanceForce.y += avoidY * force;
                                }
                            }
                        }
                        
                        // Also apply immediate separation if too close
                        if (distance < this.radius + other.radius + 10) {
                            // Check if both agents are in the same queue
                            const repulsionMultiplier = (this.isQueuing && other.isQueuing) ? 0.1 : 1.0;
                            
                            const separationStrength = (this.radius + other.radius + 10 - distance) / 10;
                            this.collisionAvoidanceForce.x -= (dx / distance) * separationStrength * 1.5 * repulsionMultiplier;
                            this.collisionAvoidanceForce.y -= (dy / distance) * separationStrength * 1.5 * repulsionMultiplier;
                        }
                    }
                }
            }
            
            calculateSeparation() {
                let separationX = 0;
                let separationY = 0;
                let neighborCount = 0;
                
                // Use spatial partitioning for separation as well
                const nearbyAgents = this.getNearbyAgents(this.personalSpace);
                
                for (const other of nearbyAgents) {
                    if (other === this || other.isDead || other.hasEscaped) continue;
                    
                    const dx = other.x - this.x;
                    const dy = other.y - this.y;
                    const distance = Math.sqrt(dx * dx + dy * dy);
                    
                    if (distance < this.personalSpace && distance > 0) {
                        // Check if both agents are in the same queue
                        const repulsionMultiplier = (this.isQueuing && other.isQueuing) ? 0.1 : 1.0;
                        
                        // Weight by inverse distance
                        const weight = (1.0 / distance) * repulsionMultiplier;
                        separationX -= (dx / distance) * weight;
                        separationY -= (dy / distance) * weight;
                        neighborCount++;
                    }
                }
                
                if (neighborCount > 0) {
                    this.separationForce.x = separationX / neighborCount;
                    this.separationForce.y = separationY / neighborCount;
                }
            }
            
            addWallRepulsion() {
                this.wallRepulsionForce = { x: 0, y: 0 };
                
                // Use the global slider value for how far away walls exert a
                // repulsive influence.  Fall back to a sensible default if
                // the slider is unset.
                const maxRepulsionDistance = (typeof wallRepulsionRange !== 'undefined' && wallRepulsionRange > 0) ? wallRepulsionRange : 10;
                // Minimum distance at which repulsion ramps up exponentially.
                // Keep a small fixed value to avoid division by zero near
                // walls.  You can adjust this value if you want walls to
                // push harder or softer at very close range.
                const minRepulsionDistance = 4;
                
                // REGULAR WALL REPULSION
                for (const wall of walls) {
                    const distance = this.distanceToLineSegment(this.x, this.y, wall.x1, wall.y1, wall.x2, wall.y2);
                    
                    if (distance < maxRepulsionDistance) {
                        const closest = this.closestPointOnLineSegment(this.x, this.y, wall.x1, wall.y1, wall.x2, wall.y2);
                        const dx = this.x - closest.x;
                        const dy = this.y - closest.y;
                        const dist = Math.sqrt(dx * dx + dy * dy);
                        
                        if (dist > 0) {
                            let repulsionStrength;
                            
                            // ENHANCED WALL ENDPOINT DETECTION
                            const endpointThreshold = 15; // Distance to consider "near endpoint"
                            const distToStart = Math.sqrt((closest.x - wall.x1) * (closest.x - wall.x1) + (closest.y - wall.y1) * (closest.y - wall.y1));
                            const distToEnd = Math.sqrt((closest.x - wall.x2) * (closest.x - wall.x2) + (closest.y - wall.y2) * (closest.y - wall.y2));
                            const isNearEndpoint = distToStart < endpointThreshold || distToEnd < endpointThreshold;
                            
                            // PARALLEL MOVEMENT DETECTION
                            const wallVectorX = wall.x2 - wall.x1;
                            const wallVectorY = wall.y2 - wall.y1;
                            const wallLength = Math.sqrt(wallVectorX * wallVectorX + wallVectorY * wallVectorY);
                            const wallUnitX = wallVectorX / wallLength;
                            const wallUnitY = wallVectorY / wallLength;
                            
                            // Check if agent is moving parallel to wall (not into it)
                            const velocityDotWall = Math.abs(this.vx * wallUnitX + this.vy * wallUnitY);
                            const velocityMagnitude = Math.sqrt(this.vx * this.vx + this.vy * this.vy);
                            const isMovingParallel = velocityMagnitude > 0.1 && velocityDotWall / velocityMagnitude > 0.7;
                            
                            if (distance <= minRepulsionDistance) {
                                // EXPONENTIAL SCALING for very close distances
                                const normalizedDistance = Math.max(0.1, distance / minRepulsionDistance);
                                repulsionStrength = wallRepulsionStrength * Math.pow(1 / normalizedDistance, 1.5); // Gentler exponential
                                repulsionStrength = Math.min(repulsionStrength, wallRepulsionStrength * 8); // Lower force cap
                            } else {
                                // LINEAR SCALING for normal distances
                                repulsionStrength = wallRepulsionStrength * (maxRepulsionDistance - distance) / maxRepulsionDistance;
                            }
                            
                            // APPLY ENDPOINT AND PARALLEL MOVEMENT REDUCTIONS
                            if (isNearEndpoint) {
                                repulsionStrength *= 0.3; // Reduce to 30% near endpoints
                            }
                            
                            if (isMovingParallel) {
                                repulsionStrength *= 0.4; // Reduce to 40% when moving parallel
                            }
                            
                            // ANTI-STICKING MECHANISM
                            const currentSpeed = Math.sqrt(this.vx * this.vx + this.vy * this.vy);
                            if (currentSpeed < 0.15 && distance < 20) { // Agent is stuck near wall
                                // Add small random nudge to break deadlock
                                const randomAngle = Math.random() * Math.PI * 2;
                                this.wallRepulsionForce.x += Math.cos(randomAngle) * 0.8;
                                this.wallRepulsionForce.y += Math.sin(randomAngle) * 0.8;
                            }
                            
                            // Apply the repulsion force
                            this.wallRepulsionForce.x += (dx / dist) * repulsionStrength;
                            this.wallRepulsionForce.y += (dy / dist) * repulsionStrength;
                        }
                    }
                }
                
                // GRID CELL WALL REPULSION - Add repulsion from grid walls and vehicle paths
                const hasGridWalls = gridManager && gridManager.gridCellWalls.size > 0;
                const hasVehiclePathBlocked = typeof window !== 'undefined' && window.vehiclePathBlockedCells && window.vehiclePathBlockedCells.size > 0;
                if (gridManager && (hasGridWalls || hasVehiclePathBlocked)) {
                    const gridRepulsion = gridManager.getGridCellWallRepulsion(this.x, this.y, maxRepulsionDistance);
                    this.wallRepulsionForce.x += gridRepulsion.x * wallRepulsionStrength;
                    this.wallRepulsionForce.y += gridRepulsion.y * wallRepulsionStrength;
                }
                
                // FIRE COLLISION - Treat fires as circular walls
                for (const fire of fires) {
                    const dx = this.x - fire.x;
                    const dy = this.y - fire.y;
                    const distance = Math.sqrt(dx * dx + dy * dy);
                    const fireRadius = fire.radius;
                    const maxRepulsionDistance = fireRadius + wallRepulsionRange;
                    const minRepulsionDistance = fireRadius + 4;
                    
                    if (distance < maxRepulsionDistance) {
                        const distanceFromEdge = distance - fireRadius;
                        
                        if (distanceFromEdge > 0 && distance > 0) {
                            let repulsionStrength;
                            
                            if (distanceFromEdge <= 4) {
                                // EXPONENTIAL SCALING for very close distances
                                const normalizedDistance = Math.max(0.1, distanceFromEdge / 4);
                                repulsionStrength = wallRepulsionStrength * Math.pow(1 / normalizedDistance, 1.5);
                                repulsionStrength = Math.min(repulsionStrength, wallRepulsionStrength * 8);
                            } else {
                                // LINEAR SCALING for normal distances
                                const maxDistance = maxRepulsionDistance - fireRadius;
                                repulsionStrength = wallRepulsionStrength * (maxDistance - distanceFromEdge) / maxDistance;
                            }
                            
                            // ANTI-STICKING MECHANISM for fire
                            const currentSpeed = Math.sqrt(this.vx * this.vx + this.vy * this.vy);
                            if (currentSpeed < 0.15 && distanceFromEdge < 20) {
                                const randomAngle = Math.random() * Math.PI * 2;
                                this.wallRepulsionForce.x += Math.cos(randomAngle) * 0.8;
                                this.wallRepulsionForce.y += Math.sin(randomAngle) * 0.8;
                            }
                            
                            // Apply the repulsion force (away from fire center)
                            this.wallRepulsionForce.x += (dx / distance) * repulsionStrength;
                            this.wallRepulsionForce.y += (dy / distance) * repulsionStrength;
                        }
                    }
                }
            }
            
            // HARD BOUNDARY ENFORCEMENT - prevents agents from ever crossing wall lines
            enforceWallBoundaries() {
                let correctionApplied = false;
                
                // REGULAR WALL BOUNDARY ENFORCEMENT
                for (const wall of walls) {
                    const distance = this.distanceToLineSegment(this.x, this.y, wall.x1, wall.y1, wall.x2, wall.y2);
                    
                    // If agent is too close to wall (within radius), push it away
                    if (distance < this.radius + 2) { // +2 for safety margin
                        const closest = this.closestPointOnLineSegment(this.x, this.y, wall.x1, wall.y1, wall.x2, wall.y2);
                        const dx = this.x - closest.x;
                        const dy = this.y - closest.y;
                        const dist = Math.sqrt(dx * dx + dy * dy);
                        
                        if (dist > 0) {
                            // Calculate required distance to maintain safe separation
                            const requiredDistance = this.radius + 2;
                            const correctionDistance = requiredDistance - dist;
                            
                            if (correctionDistance > 0) {
                                // Push agent away from wall
                                const correctionX = (dx / dist) * correctionDistance;
                                const correctionY = (dy / dist) * correctionDistance;
                                
                                this.x += correctionX;
                                this.y += correctionY;
                                
                                // Also dampen velocity in the direction of the wall
                                const wallNormalX = dx / dist;
                                const wallNormalY = dy / dist;
                                const velocityDotNormal = this.vx * wallNormalX + this.vy * wallNormalY;
                                
                                if (velocityDotNormal < 0) { // Moving towards wall
                                    this.vx -= velocityDotNormal * wallNormalX * 1.5; // Remove velocity component towards wall
                                    this.vy -= velocityDotNormal * wallNormalY * 1.5;
                                }
                                
                                correctionApplied = true;
                                wallCorrectionsPerFrame++;
                            }
                        }
                    }
                }
                
                // GRID CELL WALL BOUNDARY ENFORCEMENT
                if (gridManager && gridManager.gridCellWalls.size > 0) {
                    for (const key of gridManager.gridCellWalls) {
                        const [gridX, gridY] = key.split(',').map(Number);
                        const worldPos = gridManager.gridToWorld(gridX, gridY);
                        const halfCell = gridManager.cellSize / 2;
                        
                        // Check if agent is inside or too close to the grid cell wall
                        const dx = this.x - worldPos.x;
                        const dy = this.y - worldPos.y;
                        
                        // Check collision with the rectangular grid cell
                        const closestX = Math.max(worldPos.x - halfCell, Math.min(this.x, worldPos.x + halfCell));
                        const closestY = Math.max(worldPos.y - halfCell, Math.min(this.y, worldPos.y + halfCell));
                        
                        const distanceX = this.x - closestX;
                        const distanceY = this.y - closestY;
                        const distance = Math.sqrt(distanceX * distanceX + distanceY * distanceY);
                        
                        if (distance < this.radius + 2) { // +2 for safety margin
                            if (distance > 0) {
                                // Calculate required distance to maintain safe separation
                                const requiredDistance = this.radius + 2;
                                const correctionDistance = requiredDistance - distance;
                                
                                if (correctionDistance > 0) {
                                    // Push agent away from grid wall
                                    const correctionX = (distanceX / distance) * correctionDistance;
                                    const correctionY = (distanceY / distance) * correctionDistance;
                                    
                                    this.x += correctionX;
                                    this.y += correctionY;
                                    
                                    // Also dampen velocity in the direction of the wall
                                    const wallNormalX = distanceX / distance;
                                    const wallNormalY = distanceY / distance;
                                    const velocityDotNormal = this.vx * wallNormalX + this.vy * wallNormalY;
                                    
                                    if (velocityDotNormal < 0) { // Moving towards wall
                                        this.vx -= velocityDotNormal * wallNormalX * 1.5; // Remove velocity component towards wall
                                        this.vy -= velocityDotNormal * wallNormalY * 1.5;
                                    }
                                    
                                    correctionApplied = true;
                                    wallCorrectionsPerFrame++;
                                }
                            } else {
                                // Agent is exactly at the center of the grid cell, push in a random direction
                                const randomAngle = Math.random() * Math.PI * 2;
                                const pushDistance = this.radius + 2;
                                this.x += Math.cos(randomAngle) * pushDistance;
                                this.y += Math.sin(randomAngle) * pushDistance;
                                correctionApplied = true;
                                wallCorrectionsPerFrame++;
                            }
                        }
                    }
                }
                
                return correctionApplied;
            }
            
            applyMovement(deltaTime) {
                // Maintain minimum speed to preserve momentum
                const currentSpeed = Math.sqrt(this.vx * this.vx + this.vy * this.vy);
                const minSpeed = this.maxSpeed * 0.3; // 30% of max speed
                
                if (currentSpeed > 0 && currentSpeed < minSpeed) {
                    const scale = minSpeed / currentSpeed;
                    this.vx *= scale;
                    this.vy *= scale;
                }
                
                // Limit speed
                if (currentSpeed > this.maxSpeed) {
                    const scale = this.maxSpeed / currentSpeed;
                    this.vx *= scale;
                    this.vy *= scale;
                }
                
                // Apply velocity damping - FRAME-RATE INDEPENDENT
                // At 60 FPS (deltaTime=1/60), dampingFactor = 0.95^1 = 0.95
                // At 30 FPS (deltaTime=1/30), dampingFactor = 0.95^2 = 0.9025
                // This ensures consistent damping over real time regardless of FPS
                const dampingFactor = Math.pow(0.95, deltaTime * 60);
                this.vx *= dampingFactor;
                this.vy *= dampingFactor;
                
                // Update position
                this.x += this.vx * deltaTime * 60;
                this.y += this.vy * deltaTime * 60;
            }
            
            checkIfStuck(deltaTime) {
                const distance = this.distanceTo(this.lastPosition.x, this.lastPosition.y);
                
                if (distance < 2) {
                    this.stuckTimer += deltaTime * 1000;
                } else {
                    this.stuckTimer = 0;
                    this.lastPosition = { x: this.x, y: this.y };
                }
            }
            
            distanceTo(x, y) {
                const dx = x - this.x;
                const dy = y - this.y;
                return Math.sqrt(dx * dx + dy * dy);
            }
            
            distanceToLineSegment(px, py, x1, y1, x2, y2) {
                const A = px - x1;
                const B = py - y1;
                const C = x2 - x1;
                const D = y2 - y1;
                
                const dot = A * C + B * D;
                const lenSq = C * C + D * D;
                
                if (lenSq === 0) return Math.sqrt(A * A + B * B);
                
                let param = dot / lenSq;
                param = Math.max(0, Math.min(1, param));
                
                const xx = x1 + param * C;
                const yy = y1 + param * D;
                
                const dx = px - xx;
                const dy = py - yy;
                return Math.sqrt(dx * dx + dy * dy);
            }
            
            closestPointOnLineSegment(px, py, x1, y1, x2, y2) {
                const A = px - x1;
                const B = py - y1;
                const C = x2 - x1;
                const D = y2 - y1;
                
                const dot = A * C + B * D;
                const lenSq = C * C + D * D;
                
                if (lenSq === 0) return { x: x1, y: y1 };
                
                let param = dot / lenSq;
                param = Math.max(0, Math.min(1, param));
                
                return {
                    x: x1 + param * C,
                    y: y1 + param * D
                };
            }
            
            draw(ctx) {
                // Hide escaped agents entirely (do not draw)
                if (this.hasEscaped) {
                    return;
                }
                // If agent is dead, draw red skull/cross
                if (this.isDead) {
                    ctx.save();
                    
                    // Draw red glowing skull background
                    ctx.strokeStyle = '#ff0000';
                    ctx.lineWidth = 3;
                    ctx.shadowColor = '#ff0000';
                    ctx.shadowBlur = 12;
                    ctx.beginPath();
                    ctx.arc(this.x, this.y, this.radius + 2, 0, Math.PI * 2);
                    ctx.stroke();
                    
                    // Draw skull symbol (X)
                    ctx.strokeStyle = '#ff0000';
                    ctx.lineWidth = 3;
                    ctx.shadowColor = '#ff0000';
                    ctx.shadowBlur = extraGlow ? 16 : 8;
                    
                    // Draw X (cross)
                    const crossSize = this.radius * 0.8;
                    ctx.beginPath();
                    ctx.moveTo(this.x - crossSize, this.y - crossSize);
                    ctx.lineTo(this.x + crossSize, this.y + crossSize);
                    ctx.moveTo(this.x + crossSize, this.y - crossSize);
                    ctx.lineTo(this.x - crossSize, this.y + crossSize);
                    ctx.stroke();
                    
                    ctx.restore();
                    return;
                }
                
                // Draw danger warning if near fire
                if (this.dangerTimer > 0 && this.dangerTimer < this.dangerThreshold) {
                    ctx.save();
                    const dangerProgress = this.dangerTimer / this.dangerThreshold;
                    const warningIntensity = Math.sin(Date.now() * 0.01) * 0.5 + 0.5; // Pulsing effect
                    
                    ctx.strokeStyle = `rgba(255, 0, 0, ${dangerProgress * warningIntensity})`;
                    ctx.lineWidth = 3;
                    ctx.shadowColor = '#ff0000';
                    ctx.shadowBlur = 10;
                    ctx.beginPath();
                    ctx.arc(this.x, this.y, this.radius + 5, 0, Math.PI * 2);
                    ctx.stroke();
                    ctx.restore();
                }
                
                // Draw selection indicator if agent is selected
                if (selectedAgents.includes(this)) {
                    ctx.save();
                    
                    // Different indicator for queue head
                    if (this.isQueueHead) {
                        // Solid yellow circle with crown symbol for queue head
                        ctx.strokeStyle = '#ffff00'; // Yellow
                        ctx.lineWidth = 3;
                        ctx.beginPath();
                        ctx.arc(this.x, this.y, 20, 0, Math.PI * 2);
                        ctx.stroke();
                        
                        // Draw crown symbol
                        ctx.fillStyle = '#ffff00';
                        ctx.font = '16px Arial';
                        ctx.textAlign = 'center';
                        ctx.textBaseline = 'middle';
                        ctx.fillText('♔', this.x, this.y - 25);
                    } else {
                        // Regular dashed circle for queue followers
                        ctx.strokeStyle = '#ffff00'; // Yellow
                        ctx.lineWidth = 2;
                        ctx.setLineDash([5, 5]); // Dashed line
                        ctx.beginPath();
                        ctx.arc(this.x, this.y, 20, 0, Math.PI * 2);
                        ctx.stroke();
                        ctx.setLineDash([]); // Reset dash
                    }
                    
                    ctx.restore();
                }
                
                // Draw collision circle if enabled and not escaped
                if (showCollisionCircles && !this.hasEscaped) {
                    ctx.save();
                    ctx.globalAlpha = 0.2;
                    ctx.strokeStyle = '#ff6b6b';
                    ctx.lineWidth = 1;
                    ctx.beginPath();
                    ctx.arc(this.x, this.y, collisionRadius, 0, Math.PI * 2);
                    ctx.stroke();
                    
                    // Personal space circle
                    ctx.strokeStyle = '#ffa726';
                    ctx.beginPath();
                    ctx.arc(this.x, this.y, this.personalSpace, 0, Math.PI * 2);
                    ctx.stroke();
                    ctx.restore();
                }
                
                // Draw vision cone for Type 2, Type 8 and Type 9 (Realistic Walker) agents if enabled (DIRECTIONAL CONE)
                if (showVisionCones && (this.type === 2 || this.type === 8 || this.type === 11) && !this.hasEscaped) {
                    ctx.save();
                    ctx.globalAlpha = 0.15;
                    ctx.fillStyle = '#FF9800'; // Orange for Type 2 and Type 9 (Realistic Walker)
                    
                    // Draw directional vision cone
                    const halfAngle = (visionAngle * Math.PI / 180) / 2;
                    const displayRange = visionConeDisplay; // Use display size
                    
                    ctx.beginPath();
                    ctx.moveTo(this.x, this.y);
                    ctx.arc(this.x, this.y, displayRange, this.angle - halfAngle, this.angle + halfAngle);
                    ctx.closePath();
                    ctx.fill();
                    
                    // Draw cone outline
                    ctx.globalAlpha = 0.3;
                    ctx.strokeStyle = '#FF9800';
                    ctx.lineWidth = 2;
                    ctx.stroke();
                    ctx.restore();
                }
                
                // Draw vision cone for Type 0 agents if enabled (DIRECTIONAL CONE)
                if (showVisionCones && this.type === 0 && !this.hasEscaped) {
                    ctx.save();
                    ctx.globalAlpha = 0.15;
                    ctx.fillStyle = '#00FFFF'; // Cyan for Type 0
                    
                    // Draw directional vision cone
                    const halfAngle = (visionAngle * Math.PI / 180) / 2;
                    const displayRange = Math.min(this.visionRange, visionConeDisplay); // Use actual vision range but cap at display size
                    
                    ctx.beginPath();
                    ctx.moveTo(this.x, this.y);
                    ctx.arc(this.x, this.y, displayRange, this.angle - halfAngle, this.angle + halfAngle);
                    ctx.closePath();
                    ctx.fill();
                    
                    // Draw cone outline
                    ctx.globalAlpha = 0.3;
                    ctx.strokeStyle = '#00FFFF';
                    ctx.lineWidth = 2;
                    ctx.stroke();
                    ctx.restore();
                    
                    // Draw wall-follow mode indicator
                    if (this.wallFollowMode) {
                        ctx.save();
                        ctx.fillStyle = '#FFA500'; // Orange when wall-following
                        ctx.beginPath();
                        ctx.arc(this.x, this.y - this.radius - 8, 4, 0, Math.PI * 2);
                        ctx.fill();
                        ctx.restore();
                    } else if (this.isOscillating) {
                        ctx.save();
                        ctx.strokeStyle = '#FFD700'; // Gold ring when oscillation detected
                        ctx.lineWidth = 2;
                        ctx.globalAlpha = 0.7;
                        ctx.beginPath();
                        ctx.arc(this.x, this.y, this.radius + 5, 0, Math.PI * 2);
                        ctx.stroke();
                        ctx.restore();
                    }
                }
                
                // Draw vision cone for Type 1 agents if enabled (DIRECTIONAL CONE)
                if (showVisionCones && this.type === 1 && !this.hasEscaped) {
                    ctx.save();
                    ctx.globalAlpha = 0.15;
                    ctx.fillStyle = '#B968C7'; // Brighter purple for Type 1
                    
                    // Draw directional vision cone
                    const halfAngle = (visionAngle * Math.PI / 180) / 2;
                    const displayRange = visionConeDisplay; // Use display size
                    
                    ctx.beginPath();
                    ctx.moveTo(this.x, this.y);
                    ctx.arc(this.x, this.y, displayRange, this.angle - halfAngle, this.angle + halfAngle);
                    ctx.closePath();
                    ctx.fill();
                    
                    // Draw cone outline
                    ctx.globalAlpha = 0.3;
                    ctx.strokeStyle = '#B968C7';
                    ctx.lineWidth = 2;
                    ctx.stroke();
                    ctx.restore();
                }
                
                // Draw vision cone for Type 4 agents if enabled (DIRECTIONAL CONE)
                if (showVisionCones && this.type === 4 && !this.hasEscaped) {
                    ctx.save();
                    ctx.globalAlpha = 0.15;
                    ctx.fillStyle = '#9C27B0'; // Purple for Type 4
                    
                    // Draw directional vision cone
                    const halfAngle = (visionAngle * Math.PI / 180) / 2;
                    const displayRange = visionConeDisplay; // Use display size
                    
                    ctx.beginPath();
                    ctx.moveTo(this.x, this.y);
                    ctx.arc(this.x, this.y, displayRange, this.angle - halfAngle, this.angle + halfAngle);
                    ctx.closePath();
                    ctx.fill();
                    
                    // Draw cone outline
                    ctx.globalAlpha = 0.3;
                    ctx.strokeStyle = '#9C27B0';
                    ctx.lineWidth = 2;
                    ctx.stroke();
                    ctx.restore();
                }
                
                // Draw path if enabled.  For Type 7 agents, suppress path
                // visualization when they are outside the active minimap
                // region (i.e., when they are using flowfield navigation
                // instead of A*).  Paths remain visible for Type 7 agents
                // when spotlighted.
                {
                    let drawPath = showPaths && this.currentPath && this.currentPath.length > 1;
                    if (drawPath && this.type === 7) {
                        let offsetX = 0;
                        let offsetY = 0;
                        if (typeof window !== 'undefined') {
                            offsetX = window.viewOffsetX || 0;
                            offsetY = window.viewOffsetY || 0;
                        }
                        // Determine if agent is within the visible quadrant
                        const inActive = (this.x >= offsetX && this.x < offsetX + canvas.width &&
                                          this.y >= offsetY && this.y < offsetY + canvas.height);
                        if (!inActive) {
                            drawPath = false;
                        }
                    }
                    if (drawPath) {
                        ctx.save();
                        ctx.strokeStyle = this.hasReachedDestination ? '#4CAF50' : 
                                         (this.type === 1 ? '#4CAF50' : '#FF9800');
                        ctx.lineWidth = 2;
                        ctx.setLineDash([5, 5]);
                        ctx.beginPath();
                        ctx.moveTo(this.x, this.y);
                        for (let i = this.currentWaypoint; i < this.currentPath.length; i++) {
                            const waypoint = this.currentPath[i];
                            ctx.lineTo(waypoint.x, waypoint.y);
                        }
                        ctx.stroke();
                        ctx.restore();
                    }

                    // Additionally draw the social‑force path for Type 10 agents when paths are visible.
                    // This provides visual feedback on the planned route that Type 10 agents
                    // follow to reach their destination.  Use a teal colour consistent
                    // with the Type 10 agent’s appearance.  Draw only if the agent has
                    // a valid SFM path with more than one waypoint remaining.
                    let drawSfmPath = showPaths && this.type === 10 && this.sfmPath && this.sfmPath.length > 1;
                    if (drawSfmPath) {
                        ctx.save();
                        // If the agent has reached its destination, use green; otherwise use teal.
                        ctx.strokeStyle = this.hasReachedDestination ? '#4CAF50' : '#00BFA6';
                        ctx.lineWidth = 2;
                        ctx.setLineDash([5, 5]);
                        ctx.beginPath();
                        ctx.moveTo(this.x, this.y);
                        for (let i = this.sfmWaypointIndex; i < this.sfmPath.length; i++) {
                            const wp = this.sfmPath[i];
                            ctx.lineTo(wp.x, wp.y);
                        }
                        ctx.stroke();
                        ctx.restore();
                    }
                }
                
                // Draw agent
                ctx.save();
                
                // Type 6 and Type 7 flowfield agents: simple small white dots (no collision, minimal rendering)
                if (this.type === 6 || this.type === 7) {
                    ctx.fillStyle = '#FFFFFF';
                    ctx.beginPath();
                    ctx.arc(this.x, this.y, 3, 0, Math.PI * 2);  // Small 3px radius dot
                    ctx.fill();
                    ctx.restore();
                    return;  // Skip all other rendering for flowfield agents
                }
                
                // Determine color based on state
                let color;
                let extraGlow = false;
                if (this.hasEscaped) {
                    color = '#808080'; // Grey for escaped agents
                } else if (this.hasReachedDestination) {
                    color = '#4CAF50'; // Green for reached destination
                } else if (this.type === 0) {
                    // State-based coloring for Type 0 agents
                    if (this.wallFollowMode) {
                        color = '#FFA500'; // Orange when wall-following
                    } else if (this.isExploringAroundObstacle) {
                        color = '#00FFFF'; // Bright cyan when exploring around obstacle
                    } else if (this.isOscillating) {
                        color = '#FFD700'; // Gold when oscillation detected
                    } else {
                        color = '#00BCD4'; // Cyan for normal exploring
                    }
                } else if (this.type === 1) {
                    color = this.canSeeDestination ? '#2196F3' : '#B968C7'; // Blue if can see destination, brighter purple for exploring
                } else if (this.type === 2 || this.type === 8 || this.type === 11) {
                    // Orange for Type 2 (Informed Navigator) and Type 8 (Crosswalk Aware).
                    // When a Type 8 agent detects a crosswalk in its vision cone and along its
                    // intended path, it turns blue (#2196F3) to indicate awareness; otherwise
                    // it remains orange (#FF9800).  Type 2 agents always stay orange.
                    color = (this.type === 8 || this.type === 11 && this.crosswalkInSight) ? '#2196F3' : '#FF9800';
                } else if (this.type === 3) {
                    // If the follower has a leader, use a brighter color
                    if (this.targetAgent && !this.leaderGone) {
                        color = '#FF9800'; // Brighter orange when following a leader
                        extraGlow = true;
                    } else {
                        color = '#FF5722'; // Red-orange for Type 3 followers
                    }
                } else if (this.type === 4) {
                    // If the smart follower has a leader, use a brighter purple
                    if (this.targetAgent && !this.leaderGone) {
                        color = '#E040FB'; // Bright magenta when following a leader
                        extraGlow = true;
                    } else {
                        color = '#9C27B0'; // Purple for Type 4 smart followers
                    }
                } else if (this.type === 5) {
                    color = '#00FF00'; // Bright green for Type 5 Hive Mind
                } else if (this.type === 9) {
                    // Type 9: Realistic Walker.  Use a golden colour to distinguish from other types.
                    color = '#FFC107';
                } else if (this.type === 10) {
                    // Type 10: Literature Model 1.  Use a teal colour to distinguish this
                    // agent from other types.
                    color = '#00BFA6';
                } else if (this.type === 11) {
                    // Type 11: Citizens 2.0 agents.  Use a pink colour to distinguish
                    // reinforcement‑learning agents from other types.  The
                    // hue (#E91E63) is chosen to stand out against existing
                    // agent palettes.
                    color = '#E91E63';
                } else {
                    color = '#FFFFFF'; // White fallback for unknown types
                }
                
                // Draw agent with glowing neon edge
                ctx.strokeStyle = color;
                ctx.lineWidth = 2;
                ctx.shadowColor = color;
                ctx.shadowBlur = extraGlow ? 16 : 8;
                ctx.beginPath();
                ctx.arc(this.x, this.y, this.radius, 0, Math.PI * 2);
                ctx.stroke();
                
                // Add inner glow
                ctx.shadowBlur = extraGlow ? 8 : 4;
                ctx.lineWidth = 1;
                ctx.stroke();
                
                // Reset shadow for direction indicator
                ctx.shadowColor = 'transparent';
                ctx.shadowBlur = 0;
                
                // Draw direction indicator with glow
                ctx.strokeStyle = color;
                ctx.lineWidth = 2;
                ctx.shadowColor = color;
                ctx.shadowBlur = extraGlow ? 12 : 6;
                ctx.beginPath();
                ctx.moveTo(this.x, this.y);
                ctx.lineTo(
                    this.x + Math.cos(this.angle) * this.radius * 0.8,
                    this.y + Math.sin(this.angle) * this.radius * 0.8
                );
                ctx.stroke();

                // After drawing the agent and its direction indicator, render any
                // vision popups for type 8 agents.  Popups scroll upward and
                // fade out over time.  Each call to drawPopups() will
                // handle its own context state.
                if (this.type === 8 || this.type === 11) {
                    this.drawPopups(ctx);
                }

                ctx.restore();
            }
            
            // Formation movement logic - based on Total War/Bannerlord mechanics
            // Formation movement logic - optimized for efficiency over stampede
            updateFormationMovement(deltaTime) {
                if (!this.formationPosition) return;
                
                // Formation leader behavior - uses optimized pathfinding
                if (this.isFormationLeader) {
                    let targetDestination = window.formationDestination || (window.getNearestDestination ? window.getNearestDestination(this.x, this.y, this) : null);
                    
                    if (targetDestination) {
                        // Leader uses enhanced pathfinding with formation awareness
                        const currentVersion = (typeof window !== 'undefined' && window.pathVersion !== undefined) ? window.pathVersion : 0;
                        const needsNewPath = !this.currentPath || this.currentPath.length === 0 || 
                            this.lastKnownPathVersion !== currentVersion ||
                            this.stuckTimer > 2000;
                            
                        if (pathManager && needsNewPath) {
                            // Get optimal path avoiding crowded areas
                            this.currentPath = pathManager.getPath(this.x, this.y, targetDestination.x, targetDestination.y);
                            this.lastPathRequest = Date.now();
                            this.lastKnownPathVersion = currentVersion;
                        }
                        
                        if (this.currentPath && this.currentPath.length > 0) {
                            const target = this.currentPath[0];
                            const targetDx = target.x - this.x;
                            const targetDy = target.y - this.y;
                            const targetDistance = Math.sqrt(targetDx * targetDx + targetDy * targetDy);
                            
                            if (targetDistance < 15) { // Faster waypoint progression
                                this.currentPath.shift();
                            }
                            
                            if (targetDistance > 0) {
                                // Formation leader moves at optimal speed
                                const speed = this.maxSpeed * this.formationSpeed;
                                this.desiredVelocity.x = (targetDx / targetDistance) * speed;
                                this.desiredVelocity.y = (targetDy / targetDistance) * speed;
                            }
                        } else {
                            // Direct movement with collision avoidance
                            const dx = targetDestination.x - this.x;
                            const dy = targetDestination.y - this.y;
                            const distance = Math.sqrt(dx * dx + dy * dy);
                            
                            if (distance > 15) {
                                // Check for obstacles and other agents in the way
                                let avoidanceX = 0, avoidanceY = 0;
                                
                                // Simple obstacle avoidance for formation leader
                                agents.forEach(other => {
                                    if (other !== this && !other.isInFormation) {
                                        const otherDx = other.x - this.x;
                                        const otherDy = other.y - this.y;
                                        const otherDist = Math.sqrt(otherDx * otherDx + otherDy * otherDy);
                                        
                                        if (otherDist < 50 && otherDist > 0) {
                                            // Avoid other agents
                                            avoidanceX -= (otherDx / otherDist) * (50 - otherDist) * 0.3;
                                            avoidanceY -= (otherDy / otherDist) * (50 - otherDist) * 0.3;
                                        }
                                    }
                                });
                                
                                const speed = this.maxSpeed * this.formationSpeed;
                                this.desiredVelocity.x = ((dx / distance) + avoidanceX) * speed;
                                this.desiredVelocity.y = ((dy / distance) + avoidanceY) * speed;
                            } else {
                                this.desiredVelocity.x = 0;
                                this.desiredVelocity.y = 0;
                            }
                        }
                    }
                    
                    // Update formation positions based on leader's movement
                    this.updateFormationPositions();
                    return;
                }
                
                // Follower behavior - efficient formation following
                const dx = this.formationPosition.x - this.x;
                const dy = this.formationPosition.y - this.y;
                const distance = Math.sqrt(dx * dx + dy * dy);
                
                // Dynamic tolerance based on formation movement
                const dynamicTolerance = this.formationLeader && this.formationLeader.desiredVelocity ? 
                    Math.max(this.formationTolerance, Math.sqrt(
                        this.formationLeader.desiredVelocity.x * this.formationLeader.desiredVelocity.x + 
                        this.formationLeader.desiredVelocity.y * this.formationLeader.desiredVelocity.y
                    ) * 2) : this.formationTolerance;
                
                // If close enough to formation position, maintain position
                if (distance <= dynamicTolerance) {
                    // Match leader's movement when in position
                    if (this.formationLeader) {
                        this.desiredVelocity.x = this.formationLeader.desiredVelocity.x * 0.9;
                        this.desiredVelocity.y = this.formationLeader.desiredVelocity.y * 0.9;
                    } else {
                        this.desiredVelocity.x = 0;
                        this.desiredVelocity.y = 0;
                    }
                    return;
                }
                
                // Move toward formation position efficiently
                if (distance > 30) {
                    // Use pathfinding for longer distances
                    if (pathManager && (!this.currentPath || this.currentPath.length === 0 || 
                        Date.now() - this.lastPathRequest > 800)) {
                        this.currentPath = pathManager.getPath(this.x, this.y, this.formationPosition.x, this.formationPosition.y);
                        this.lastPathRequest = Date.now();
                    }
                    
                    if (this.currentPath && this.currentPath.length > 0) {
                        const target = this.currentPath[0];
                        const targetDx = target.x - this.x;
                        const targetDy = target.y - this.y;
                        const targetDistance = Math.sqrt(targetDx * targetDx + targetDy * targetDy);
                        
                        if (targetDistance < 15) {
                            this.currentPath.shift();
                        }
                        
                        if (targetDistance > 0) {
                            const speed = this.maxSpeed * this.formationSpeed;
                            this.desiredVelocity.x = (targetDx / targetDistance) * speed;
                            this.desiredVelocity.y = (targetDy / targetDistance) * speed;
                        }
                    } else {
                        // Direct movement for shorter distances
                        const speed = this.maxSpeed * this.formationSpeed;
                        this.desiredVelocity.x = (dx / distance) * speed;
                        this.desiredVelocity.y = (dy / distance) * speed;
                    }
                } else {
                    // Direct movement for shorter distances with collision avoidance
                    let avoidanceX = 0, avoidanceY = 0;
                    
                    // Avoid other non-formation agents
                    agents.forEach(other => {
                        if (other !== this && !other.isInFormation) {
                            const otherDx = other.x - this.x;
                            const otherDy = other.y - this.y;
                            const otherDist = Math.sqrt(otherDx * otherDx + otherDy * otherDy);
                            
                            if (otherDist < 40 && otherDist > 0) {
                                avoidanceX -= (otherDx / otherDist) * (40 - otherDist) * 0.2;
                                avoidanceY -= (otherDy / otherDist) * (40 - otherDist) * 0.2;
                            }
                        }
                    });
                    
                    const speed = this.maxSpeed * this.formationSpeed;
                    this.desiredVelocity.x = ((dx / distance) + avoidanceX) * speed;
                    this.desiredVelocity.y = ((dy / distance) + avoidanceY) * speed;
                }
            }

            
            // Update formation positions based on leader's current position
            updateFormationPositions() {
                if (!this.isFormationLeader) return;
                
                // Update all formation members' positions relative to leader
                agents.forEach(agent => {
                    if (agent.isInFormation && agent.formationLeader === this && agent !== this) {
                        // Update follower's formation position relative to leader's current position
                        agent.formationPosition.x = this.x + agent.baseFormationPosition.x;
                        agent.formationPosition.y = this.y + agent.baseFormationPosition.y;
                    }
                });
            }
            
            // Spatial partitioning for efficient neighbor finding
            getNearbyAgents(radius) {
                const nearby = [];
                const radiusSquared = radius * radius;
                
                // Simple spatial optimization: only check agents within bounding box
                for (const other of agents) {
                    if (other === this || other.isDead || other.hasEscaped) continue;
                    
                    // Quick bounding box check first
                    const dx = Math.abs(other.x - this.x);
                    const dy = Math.abs(other.y - this.y);
                    
                    if (dx <= radius && dy <= radius) {
                        // More precise distance check
                        const distanceSquared = dx * dx + dy * dy;
                        if (distanceSquared <= radiusSquared) {
                            nearby.push(other);
                        }
                    }
                }
                
                return nearby;
            }
        }

        // Type 7: Global Agent navigation.  Global agents combine global
        // flowfield behaviour (Type 6) when outside the spotlighted quadrant
        // with informed A* navigation (Type 2) when inside.  Switching
        // minimaps bumps window.pathVersion so that Type 7 agents
        // recalculate their paths when the spotlight changes.  Pathfinding
        // for Type 7 agents uses the unpatched isBlocked function (see
        // pathing.js) so that hidden minimap regions do not appear as walls.
        Agent.prototype.updateType7Navigation = function updateType7Navigation(deltaTime) {
            // Determine if the agent's global position lies within the
            // boundaries of the current visible quadrant.  Use the viewOffset
            // values defined in canvas.js.  If not defined, default to the
            // top-left quadrant.
            let offsetX = 0;
            let offsetY = 0;
            if (typeof window !== 'undefined') {
                offsetX = window.viewOffsetX || 0;
                offsetY = window.viewOffsetY || 0;
            }
            const inActiveRegion = (this.x >= offsetX && this.x < offsetX + canvas.width &&
                                    this.y >= offsetY && this.y < offsetY + canvas.height);
            if (inActiveRegion) {
                // Use informed navigation when inside the spotlight.  This
                // leverages the pathing fixes in pathing.js so that the
                // agent computes routes across hidden regions.
                this.updateType1Navigation();
            } else {
                // Use flowfield navigation when outside the spotlight
                this.updateType6Navigation(deltaTime);
            }
        };
        // Note: Flowfield navigation for Type 6 agents is defined on Agent.prototype
        // after the class definition.  See the bottom of this file.

        function createEvacuationFormation(agents, formationType = 'evacuation_queue') {
            const agentCount = agents.length;
            if (agentCount === 0) return [];
            
            // Calculate center position of selected agents
            const centerX = agents.reduce((sum, agent) => sum + agent.x, 0) / agentCount;
            const centerY = agents.reduce((sum, agent) => sum + agent.y, 0) / agentCount;
            
            const positions = [];
            const spacing = 30; // Tighter spacing for faster movement
            
            switch (formationType) {
                case 'evacuation_queue':
                    // Single-file queue formation optimized for exit efficiency
                    // Calculate direction toward nearest exit for optimal queue orientation
                    let queueAngle = 0;
                    if (destinations.length > 0) {
                        // Find nearest destination
                        let nearestDest = destinations[0];
                        let minDistance = Math.sqrt((nearestDest.x - centerX) ** 2 + (nearestDest.y - centerY) ** 2);
                        
                        for (let i = 1; i < destinations.length; i++) {
                            const dist = Math.sqrt((destinations[i].x - centerX) ** 2 + (destinations[i].y - centerY) ** 2);
                            if (dist < minDistance) {
                                minDistance = dist;
                                nearestDest = destinations[i];
                            }
                        }
                        
                        const dx = nearestDest.x - centerX;
                        const dy = nearestDest.y - centerY;
                        queueAngle = Math.atan2(dy, dx);
                    }
                    
                    // Create staggered single-file queue
                    for (let i = 0; i < agentCount; i++) {
                        // Stagger positions to prevent simultaneous arrival at exit
                        const offset = (i - (agentCount - 1) / 2) * spacing;
                        const staggerX = centerX + Math.cos(queueAngle + Math.PI/2) * offset;
                        const staggerY = centerY + Math.sin(queueAngle + Math.PI/2) * offset;
                        
                        positions.push({
                            x: staggerX,
                            y: staggerY,
                            priority: i // Queue position priority
                        });
                    }
                    break;
                    
                case 'double_file':
                    // Double-file formation for wider exits
                    const rows = Math.ceil(agentCount / 2);
                    for (let i = 0; i < agentCount; i++) {
                        const row = Math.floor(i / 2);
                        const col = i % 2;
                        positions.push({
                            x: centerX + (col - 0.5) * spacing * 0.8,
                            y: centerY + (row - (rows - 1) / 2) * spacing,
                            priority: row
                        });
                    }
                    break;
                    
                default:
                    // Fallback to single queue
                    for (let i = 0; i < agentCount; i++) {
                        positions.push({
                            x: centerX,
                            y: centerY + (i - (agentCount - 1) / 2) * spacing,
                            priority: i
                        });
                    }
            }
            
            return positions;
        }
    
    // Standalone function for assigning evacuation positions
    function assignEvacuationPositions(agents, positions) {
        // Sort agents by evacuation priority (fastest/most capable first)
        const sortedAgents = [...agents].sort((a, b) => {
            // Priority: Type 2 > Type 0 > Type 1 (emergency response capability)
            const priorityA = a.type === 2 ? 3 : (a.type === 0 ? 2 : 1);
            const priorityB = b.type === 2 ? 3 : (b.type === 0 ? 2 : 1);
            if (priorityA !== priorityB) return priorityB - priorityA;
            
            // Secondary: Speed capability
            return b.maxSpeed - a.maxSpeed;
        });
        
        // Assign positions with queue leader at front
        let leader = null;
        sortedAgents.forEach((agent, index) => {
            const position = positions[index];
            if (position) {
                // Set evacuation formation properties
                agent.isInFormation = true;
                agent.formationPosition = { x: position.x, y: position.y };
                agent.baseFormationPosition = { 
                    x: position.x - sortedAgents[0].x, 
                    y: position.y - sortedAgents[0].y 
                };
                agent.formationSpeed = 1.0; // Normal speed but better coordination
                agent.formationTolerance = 10; // Smaller tolerance for urgency
                agent.queuePriority = position.priority;
                
                // First agent becomes evacuation leader
                if (index === 0) {
                    agent.isFormationLeader = true;
                    agent.formationLeader = null;
                    leader = agent;
                } else {
                    agent.isFormationLeader = false;
                    agent.formationLeader = leader;
                }
                
                // Clear conflicting states
                agent.tempDestination = null;
                agent.currentPath = [];
                agent.isInQueue = false;
                agent.queueTarget = null;
            }
        });
        
        return leader;
    }

// ================================================================
// TYPE 9: Gate-Aware Navigator
// ================================================================
// Uses A* pathfinding like Type 2, but with additional features:
// 1. Can detect and queue at gates
// 2. For gated destinations, paths through a gate first
// 3. Chooses between closest or least congested gate (random)
// ================================================================

Agent.prototype.updateType9GateAwareNavigation = function(deltaTime) {
    // Initialize gate properties if needed
    if (typeof this.isInGateQueue === 'undefined') {
        this.isInGateQueue = false;
        this.queueGateId = null;
        this.queueTargetX = 0;
        this.queueTargetY = 0;
        this.justPassedGate = false;
        this.gatePassTime = 0;
        this.hasPassedGate = false;
        this.targetGateId = null; // Gate we're heading to
        this.needsGateForDestination = false;
        this.passingThroughGateId = null; // Gate we're currently walking through
    }
    
    // Clear justPassedGate flag after delay
    if (this.justPassedGate && Date.now() - this.gatePassTime > 2000) {
        this.justPassedGate = false;
    }
    
    // ================================================================
    // IF IN QUEUE: Move to queue spot and STOP
    // ================================================================
    if (this.isInGateQueue) {
        const gate = window.gates ? window.gates.find(g => g.id === this.queueGateId) : null;
        
        if (!gate) {
            this.isInGateQueue = false;
            this.queueGateId = null;
            return;
        }
        
        const queueIdx = gate.queue.indexOf(this.id);
        
        if (queueIdx === -1) {
            // Passed through
            this.isInGateQueue = false;
            this.queueGateId = null;
            return;
        }
        
        // Determine target position
        let targetX, targetY;
        
        if (queueIdx === 0 && !gate.isProcessing) {
            // Front of queue - move to gate
            targetX = gate.x;
            targetY = gate.y;
        } else {
            // Wait at queue spot
            const spot = gate.queueSpots[queueIdx];
            if (spot) {
                targetX = spot.x;
                targetY = spot.y;
            } else {
                targetX = this.queueTargetX;
                targetY = this.queueTargetY;
            }
        }
        
        // Move toward target
        const dx = targetX - this.x;
        const dy = targetY - this.y;
        const dist = Math.sqrt(dx * dx + dy * dy);
        
        if (dist > 3) {
            const speed = Math.min(this.maxSpeed * 0.7, dist * 3);
            this.vx = (dx / dist) * speed;
            this.vy = (dy / dist) * speed;
            // Use deltaTime * 60 for consistency with rest of codebase
            this.x += this.vx * deltaTime * 60;
            this.y += this.vy * deltaTime * 60;
            this.angle = Math.atan2(dy, dx);
        } else {
            // At position - STOP and wait
            this.vx = 0;
            this.vy = 0;
        }
        
        return; // Don't do normal navigation while queuing
    }
    
    // ================================================================
    // IF WALKING THROUGH GATE: Move to exit side before normal navigation
    // ================================================================
    if (this.passingThroughGateId) {
        const gate = window.gates ? window.gates.find(g => g.id === this.passingThroughGateId) : null;
        
        if (gate) {
            // Target is 60 pixels past the gate on exit side
            const passVector = gate.getPassVector();
            const exitX = gate.x + passVector.x * 60;
            const exitY = gate.y + passVector.y * 60;
            
            const dx = exitX - this.x;
            const dy = exitY - this.y;
            const dist = Math.sqrt(dx * dx + dy * dy);
            
            if (dist > 10) {
                // Walk toward exit point
                const speed = this.maxSpeed * 0.8;
                this.vx = (dx / dist) * speed;
                this.vy = (dy / dist) * speed;
                // Use deltaTime * 60 for consistency with rest of codebase
                this.x += this.vx * deltaTime * 60;
                this.y += this.vy * deltaTime * 60;
                this.angle = Math.atan2(dy, dx);
                return; // Don't do normal navigation yet
            } else {
                // Reached exit side - clear the flag and resume normal navigation
                this.passingThroughGateId = null;
            }
        } else {
            // Gate doesn't exist anymore
            this.passingThroughGateId = null;
        }
    }
    
    // ================================================================
    // DETERMINE DESTINATION
    // ================================================================
    const now = Date.now();
    let destination = null;
    
    // Ensure gatedDestinations array exists
    if (!window.gatedDestinations) {
        window.gatedDestinations = [];
    }
    
    // Check for gated destinations first - use direct search as fallback
    if (window.gatedDestinations.length > 0) {
        let nearestGated = null;
        
        // Try function first, then fall back to direct search
        if (typeof window.getNearestGatedDestination === 'function') {
            nearestGated = window.getNearestGatedDestination(this.x, this.y);
        } else {
            // Direct search fallback
            let nearestDist = Infinity;
            for (const gd of window.gatedDestinations) {
                const dx = gd.x - this.x;
                const dy = gd.y - this.y;
                const dist = Math.sqrt(dx * dx + dy * dy);
                if (dist < nearestDist) {
                    nearestDist = dist;
                    nearestGated = gd;
                }
            }
        }
        
        if (nearestGated) {
            destination = nearestGated;
        }
    }
    
    // If no gated destination, check grid destinations
    if (!destination && window.gridDestinations && window.gridDestinations.length > 0) {
        let nearestGridDest = null;
        let nearestDist = Infinity;
        for (const gd of window.gridDestinations) {
            const dx = gd.x - this.x;
            const dy = gd.y - this.y;
            const dist = Math.sqrt(dx * dx + dy * dy);
            if (dist < nearestDist) {
                nearestDist = dist;
                nearestGridDest = gd;
            }
        }
        destination = nearestGridDest;
    }
    
    // If still no destination, use normal destination
    if (!destination) {
        destination = window.getNearestDestination ? 
            window.getNearestDestination(this.x, this.y, this) : null;
    }
    
    if (!destination) {
        // No destination found - just stop, don't zoom around
        this.vx = 0;
        this.vy = 0;
        return;
    }
    
    // ================================================================
    // IF GATES EXIST AND HASN'T PASSED GATE: Go to gate first
    // (This applies to ALL destination types for Type 9 agents)
    // ================================================================
    if (!this.hasPassedGate && window.gates && window.gates.length > 0) {
        // Choose a gate if we haven't already
        if (!this.targetGateId || !window.gates.find(g => g.id === this.targetGateId)) {
            // Choose between closest or least congested (50/50 random)
            const chosenGate = typeof window.chooseGateForAgent === 'function' ?
                window.chooseGateForAgent(this) : null;
            
            if (chosenGate) {
                this.targetGateId = chosenGate.id;
                console.log(`Agent ${this.id} chose gate ${chosenGate.id} (queue: ${chosenGate.getQueueLength()})`);
                // Type 11 popup for going to gate
                if (this.type === 11) {
                    this.createPopup('going to gate');
                }
            }
        }
        
        // Path to the chosen gate's queue
        const targetGate = window.gates.find(g => g.id === this.targetGateId);
        
        if (targetGate) {
            // Get THIS agent's specific queue position (accounts for other approaching agents)
            const queueSpot = targetGate.getQueuePositionForAgent(this);
            
            // Use queue spot position, or fall back to gate approach position
            let targetX, targetY;
            if (queueSpot) {
                targetX = queueSpot.x;
                targetY = queueSpot.y;
            } else {
                // Fallback to approach position if no queue spot
                const approach = targetGate.getApproachVector();
                targetX = targetGate.x + approach.x * 60;
                targetY = targetGate.y + approach.y * 60;
            }
            
            // Request path to queue position
            const currentVersion = (typeof window.pathVersion !== 'undefined') ? window.pathVersion : 0;
            const needsNewPath = !this.currentPath || 
                                 this.lastKnownPathVersion !== currentVersion ||
                                 this.stuckTimer > 3000 ||
                                 this.lastQueueTargetX !== targetX ||
                                 this.lastQueueTargetY !== targetY;
            
            if (needsNewPath) {
                this.requestNewPath(targetX, targetY);
                this.lastPathRequest = now;
                this.lastKnownPathVersion = currentVersion;
                this.stuckTimer = 0;
                this.lastQueueTargetX = targetX;
                this.lastQueueTargetY = targetY;
            }
            
            this.followPath();
            return;
        }
        // If no valid gate found (agent is on wrong side of all gates),
        // fall through to go directly to destination - they don't need to queue
    }
    
    // ================================================================
    // GO DIRECTLY TO DESTINATION
    // (Either: already passed gate, OR no gates exist)
    // ================================================================
    
    // Check if reached gated destination - escape!
    if (destination.isGatedDestination) {
        const dx = destination.x - this.x;
        const dy = destination.y - this.y;
        const dist = Math.sqrt(dx * dx + dy * dy);
        
        if (dist < (destination.radius || 30)) {
            // Use the proper escape() method to record removal and clean up
            this.escape();
            if (typeof window.agentsEscaped !== 'undefined') {
                window.agentsEscaped++;
            }
            return;
        }
    }
    
    const currentVersion = (typeof window.pathVersion !== 'undefined') ? window.pathVersion : 0;
    const needsNewPath = !this.currentPath || 
                         this.lastKnownPathVersion !== currentVersion ||
                         this.stuckTimer > 3000;
    
    if (needsNewPath) {
        this.requestNewPath(destination.x, destination.y);
        this.lastPathRequest = now;
        this.lastKnownPathVersion = currentVersion;
        this.stuckTimer = 0;
    }
    
    this.followPath();
};

// Simple position correction for Type 6 flowfield agents
// No detection/avoidance - just push apart if overlapping (like sand particles)
Agent.prototype.applyAgentSeparation = function applyAgentSeparation() {
    const minDist = this.radius * 2;
    const minDistSq = minDist * minDist;
    
    for (let i = 0; i < agents.length; i++) {
        const other = agents[i];
        if (other === this) continue;
        
        const dx = this.x - other.x;
        const dy = this.y - other.y;
        const distSq = dx * dx + dy * dy;
        
        // If overlapping, push apart
        if (distSq < minDistSq && distSq > 0.0001) {
            const dist = Math.sqrt(distSq);
            const overlap = (minDist - dist) * 0.5; // Each agent moves half
            const nx = dx / dist;
            const ny = dy / dist;
            
            this.x += nx * overlap;
            this.y += ny * overlap;
        }
    }
};

// Attach flowfield navigation method for Type 6 agents to Agent prototype.
// This method uses the global flowfield data (if available) to determine the
// desired velocity towards an exit.  If the flowfield is disabled or not
// computed, the agent will wander randomly using the existing exploreRandomly
// behaviour (similar to Type 1 agents).
if (typeof Agent !== 'undefined') {
    Agent.prototype.updateType6Navigation = function updateType6Navigation(deltaTime) {
        // Use flowfield only when enabled and available
        if (window.flowfieldEnabled && gridManager && gridManager.flowField) {
            // Convert current world position to grid coordinates
            const cell = gridManager.worldToGrid(this.x, this.y);
            // Retrieve the flow vector for this cell
            const vec = gridManager.getFlowVector(cell.x, cell.y);
            if (vec && (vec.dx !== 0 || vec.dy !== 0)) {
                // Normalize the vector and set desired velocity towards it
                const length = Math.sqrt(vec.dx * vec.dx + vec.dy * vec.dy);
                const speed = this.maxSpeed;
                this.desiredVelocity.x = (vec.dx / Math.max(1e-3, length)) * speed;
                this.desiredVelocity.y = (vec.dy / Math.max(1e-3, length)) * speed;
                return;
            }
        }
        // Fall back to random exploration if flowfield not available
        this.exploreRandomly(deltaTime);
    };
}

// -----------------------------------------------------------------------------
// Type 11 Navigation (Reinforcement‑Learning Agents)
//
// Citizens 2.0 agents will eventually use reinforcement learning to make navigation
// decisions based on experience.  At present, RL agents exhibit the same
// simple random exploration behaviour as visual explorers (Type 0) by
// wandering toward randomly chosen targets within the bounds of the world.
// They do not use pathfinding algorithms such as A* or flowfields.  When
// reinforcement learning is implemented, this method should be updated to
// incorporate the learned policy.
if (typeof Agent !== 'undefined') {
    /**
     * Update the navigation for Type 11 (reinforcement‑learning) agents.
     *
     * This implementation uses a generalised policy trained on multiple
     * scenarios.  Each state is described by the local obstacle pattern
     * (blocked/unblocked in the four cardinal directions) and the bearing
     * to the nearest exit.  The agent queries a compact Q‑table (loaded
     * from rl_policy.js) via `getRLAction(stateIndex)` to obtain the best
     * action.  When no policy is available, the agent reverts to random
     * exploration.
     *
     * @param {number} deltaTime Time elapsed since the last update in seconds
     */
    Agent.prototype.updateType11Navigation = function updateType11Navigation(deltaTime) {
        // Ensure policy and helper exist
        if (typeof type11Policy !== 'undefined' && typeof getRLAction === 'function') {
            try {
                const cellSize = type11Policy.cellSize || 20;
                // Helper to test if a world position lies in an obstacle
                function isBlockedAt(px, py) {
                    if (typeof gridManager !== 'undefined' && gridManager) {
                        const cell = gridManager.worldToGrid(px, py);
                        return gridManager.isBlocked(cell.x, cell.y);
                    }
                    // Fallback: no gridManager – consider it free
                    return false;
                }
                // Build a 3×3 occupancy bitmask around the agent.  Bits are
                // numbered 0–7 in clockwise order starting at north‑west:
                // 0: NW, 1: N, 2: NE, 3: W, 4: E, 5: SW, 6: S, 7: SE.
                let bits = 0;
                const offsets = [
                    { dx: -1, dy: -1 }, // NW
                    { dx:  0, dy: -1 }, // N
                    { dx:  1, dy: -1 }, // NE
                    { dx: -1, dy:  0 }, // W
                    { dx:  1, dy:  0 }, // E
                    { dx: -1, dy:  1 }, // SW
                    { dx:  0, dy:  1 }, // S
                    { dx:  1, dy:  1 }, // SE
                ];
                for (let i = 0; i < offsets.length; i++) {
                    const off = offsets[i];
                    const px = this.x + off.dx * cellSize;
                    const py = this.y + off.dy * cellSize;
                    if (isBlockedAt(px, py)) bits |= (1 << i);
                }
                // Determine bearing to nearest exit (unchanged)
                let dirIdx = 0;
                if (typeof window.getNearestDestination === 'function') {
                    const nearest = window.getNearestDestination(this.x, this.y, this);
                    if (nearest) {
                        const dx = nearest.x - this.x;
                        const dy = nearest.y - this.y;
                        // Convert to compass angle (0° = east, 90° = north)
                        let angle = Math.atan2(-dy, dx) * 180 / Math.PI;
                        if (angle < 0) angle += 360;
                        dirIdx = Math.floor((angle + 22.5) / 45) % 8;
                    }
                }
                const stateIndex = bits * 8 + dirIdx;
                const action = getRLAction(stateIndex);
                // Map action to desired velocity (0=up,1=down,2=left,3=right)
                let dxAct = 0;
                let dyAct = 0;
                switch (action) {
                    case 0: // up
                        dyAct = -1;
                        break;
                    case 1: // down
                        dyAct = 1;
                        break;
                    case 2: // left
                        dxAct = -1;
                        break;
                    case 3: // right
                        dxAct = 1;
                        break;
                    default:
                        // Unknown action – explore randomly
                        this.exploreRandomly(deltaTime);
                        return;
                }
                this.desiredVelocity.x = dxAct * this.maxSpeed;
                this.desiredVelocity.y = dyAct * this.maxSpeed;
            } catch (err) {
                // On any error, fall back to random exploration
                this.exploreRandomly(deltaTime);
            }
        } else {
            // Policy not loaded – explore randomly
            this.exploreRandomly(deltaTime);
        }
    };
}

// -----------------------------------------------------------------------------
// Type 10 Navigation (Literature Model 1)
//
// This agent uses a modified A* pathfinding algorithm inspired by
// contemporary literature.  The algorithm allows diagonal movement and
// incorporates local social‑force behaviour through the simulation's
// existing collision avoidance system.  Paths are recalculated at most
// twice per second to reduce computational overhead.  During each frame
// the agent moves toward its next waypoint with maximum speed.  When
// approaching other agents or walls, the enhanced collision avoidance
// (already implemented in applyEnhancedCollisionAvoidance) applies
// repulsive forces.  This combination yields smooth navigation around
// obstacles and responsive adaptation to dynamic crowds.

// Compute a modified A* path from the agent's current position to the
// specified goal coordinates.  The returned path is an array of world
// positions.  Diagonal moves are permitted and cost more than orthogonal
// moves.  Blocked grid cells are ignored.  Repulsion from other agents
// is not encoded into the path cost here because local avoidance is
// handled separately.
Agent.prototype.modifiedAStarPath = function modifiedAStarPath(goalX, goalY) {
    // Require a valid grid manager and at least one destination
    if (typeof gridManager === 'undefined' || !gridManager) return null;

    // Convert start and goal positions to grid coordinates
    const start = gridManager.worldToGrid(this.x, this.y);
    const goal = gridManager.worldToGrid(goalX, goalY);

    // Early out if start or goal are blocked
    if (gridManager.isBlocked(start.x, start.y) || gridManager.isBlocked(goal.x, goal.y)) {
        return null;
    }

    // Open list (array used as simple priority queue)
    const openSet = [];
    // Map to quickly retrieve nodes in openSet by key
    const openMap = new Map();
    // Closed set tracks processed nodes
    const closedSet = new Set();

    // Heuristic function: Euclidean distance
    function heuristic(ax, ay, bx, by) {
        return Math.hypot(ax - bx, ay - by);
    }

    // Helper to push a node into the open set maintaining f‑score ordering
    function pushNode(node) {
        openSet.push(node);
    }

    // Initialize starting node
    const startNode = {
        x: start.x,
        y: start.y,
        g: 0,
        h: heuristic(start.x, start.y, goal.x, goal.y),
        f: 0 + heuristic(start.x, start.y, goal.x, goal.y),
        parent: null
    };
    openSet.push(startNode);
    openMap.set(`${start.x},${start.y}`, startNode);

    // Main search loop
    while (openSet.length > 0) {
        // Find node with lowest f in openSet
        let currentIndex = 0;
        let current = openSet[0];
        for (let i = 1; i < openSet.length; i++) {
            if (openSet[i].f < current.f) {
                current = openSet[i];
                currentIndex = i;
            }
        }
        // Remove current from openSet
        openSet.splice(currentIndex, 1);
        openMap.delete(`${current.x},${current.y}`);
        closedSet.add(`${current.x},${current.y}`);

        // Check goal reached
        if (current.x === goal.x && current.y === goal.y) {
            const path = [];
            let node = current;
            // Reconstruct path from goal to start
            while (node) {
                const worldPos = gridManager.gridToWorld(node.x, node.y);
                path.unshift({ x: worldPos.x, y: worldPos.y });
                node = node.parent;
            }
            return path;
        }

        // Explore neighbours (8‑connected grid)
        const neighbors = gridManager.getNeighbors(current.x, current.y);
        for (const nb of neighbors) {
            const key = `${nb.x},${nb.y}`;
            if (closedSet.has(key)) continue;

            // Movement cost: base cell cost scaled by distance between cells
            const dx = nb.x - current.x;
            const dy = nb.y - current.y;
            const movementCost = nb.cost * Math.hypot(dx, dy);
            const tentativeG = current.g + movementCost;

            const existing = openMap.get(key);
            if (!existing || tentativeG < existing.g) {
                const hVal = heuristic(nb.x, nb.y, goal.x, goal.y);
                const fVal = tentativeG + hVal;
                const newNode = {
                    x: nb.x,
                    y: nb.y,
                    g: tentativeG,
                    h: hVal,
                    f: fVal,
                    parent: current
                };
                openMap.set(key, newNode);
                pushNode(newNode);
            }
        }
    }
    // No path found
    return null;
};

/**
 * Compute a path to the given goal using a dynamic cost map that
 * penalises grid cells near predicted positions of other agents.  This
 * method implements a variant of A* that uses a local cost layer
 * derived from "ghost" positions.  The ghost positions are
 * computed by projecting each other agent along its current velocity
 * for a short time horizon.  Cells occupied by a ghost or within one
 * cell of a ghost incur an additional cost that encourages the
 * planner to choose alternate routes around slower agents.  If no
 * alternative route exists the algorithm will still traverse these
 * high‑cost cells, but only as a last resort.
 *
 * @param {number} goalX The destination x coordinate in world space.
 * @param {number} goalY The destination y coordinate in world space.
 * @returns {Array|null} An array of world‑space waypoints or null if no path is found.
 */
Agent.prototype.computeSFMPath = function computeSFMPath(goalX, goalY) {
    // Require gridManager to be defined
    if (typeof gridManager === 'undefined' || !gridManager) return null;
    const start = gridManager.worldToGrid(this.x, this.y);
    const goal = gridManager.worldToGrid(goalX, goalY);
    // Early out if start or goal blocked
    if (gridManager.isBlocked(start.x, start.y) || gridManager.isBlocked(goal.x, goal.y)) return null;
    
    // Use cached ghost cells if available and recent (within 100ms)
    const timeHorizon = (typeof this.sfmHorizon === 'number') ? this.sfmHorizon : 1.0;
    const now = Date.now();
    let ghostCells;
    if (this._cachedGhostCells && this._cachedGhostTime && (now - this._cachedGhostTime) < 100) {
        ghostCells = this._cachedGhostCells;
    } else {
        ghostCells = this._getGhostCells(timeHorizon);
        this._cachedGhostCells = ghostCells;
        this._cachedGhostTime = now;
    }
    
    // Binary heap for O(log n) priority queue operations
    const heap = [];
    const heapPush = (node) => {
        heap.push(node);
        let i = heap.length - 1;
        while (i > 0) {
            const parent = (i - 1) >> 1;
            if (heap[parent].f <= heap[i].f) break;
            const tmp = heap[parent];
            heap[parent] = heap[i];
            heap[i] = tmp;
            i = parent;
        }
    };
    const heapPop = () => {
        if (heap.length === 0) return null;
        const top = heap[0];
        const last = heap.pop();
        if (heap.length > 0) {
            heap[0] = last;
            let i = 0;
            while (true) {
                const left = 2 * i + 1;
                const right = 2 * i + 2;
                let smallest = i;
                if (left < heap.length && heap[left].f < heap[smallest].f) smallest = left;
                if (right < heap.length && heap[right].f < heap[smallest].f) smallest = right;
                if (smallest === i) break;
                const tmp = heap[i];
                heap[i] = heap[smallest];
                heap[smallest] = tmp;
                i = smallest;
            }
        }
        return top;
    };
    
    const gScore = new Map();
    const closedSet = new Set();
    
    // Use numeric key encoding for faster Map/Set lookups
    const cols = gridManager.cols || 1000;
    const encodeKey = (x, y) => y * cols + x;
    
    // Manhattan heuristic is faster than Euclidean and admissible for grid
    const heuristic = (ax, ay, bx, by) => Math.abs(ax - bx) + Math.abs(ay - by);
    
    const startH = heuristic(start.x, start.y, goal.x, goal.y);
    const startKey = encodeKey(start.x, start.y);
    heapPush({ x: start.x, y: start.y, g: 0, h: startH, f: startH, parent: null, key: startKey });
    gScore.set(startKey, 0);
    
    const ghostPenalty = 100;
    const maxIterations = 20000;
    let iterations = 0;
    
    while (heap.length > 0) {
        const current = heapPop();
        const currentKey = current.key;
        
        if (closedSet.has(currentKey)) continue;
        closedSet.add(currentKey);
        
        // Goal check
        if (current.x === goal.x && current.y === goal.y) {
            const path = [];
            let node = current;
            while (node) {
                const worldPos = gridManager.gridToWorld(node.x, node.y);
                path.unshift({ x: worldPos.x, y: worldPos.y });
                node = node.parent;
            }
            return path;
        }
        
        if (++iterations > maxIterations) break;
        
        // Neighbour exploration (8-connected)
        const neighbours = gridManager.getNeighbors(current.x, current.y);
        for (let ni = 0; ni < neighbours.length; ni++) {
            const nb = neighbours[ni];
            const nKey = encodeKey(nb.x, nb.y);
            if (closedSet.has(nKey)) continue;
            if (gridManager.isBlocked(nb.x, nb.y)) continue;
            
            const ghostKey = nb.x + ',' + nb.y;
            if (ghostCells.has(ghostKey)) continue;
            
            const dx = nb.x - current.x;
            const dy = nb.y - current.y;
            const baseCost = nb.cost * Math.hypot(dx, dy);
            
            // Simplified ghost adjacency check
            let ghostCost = 0;
            for (let oy = -1; oy <= 1 && ghostCost === 0; oy++) {
                for (let ox = -1; ox <= 1; ox++) {
                    if (ox === 0 && oy === 0) continue;
                    if (ghostCells.has((nb.x + ox) + ',' + (nb.y + oy))) {
                        ghostCost = ghostPenalty * 0.5;
                        break;
                    }
                }
            }
            
            const tentativeG = current.g + baseCost + ghostCost;
            const existingG = gScore.get(nKey);
            if (existingG === undefined || tentativeG < existingG) {
                gScore.set(nKey, tentativeG);
                const hVal = heuristic(nb.x, nb.y, goal.x, goal.y);
                heapPush({ x: nb.x, y: nb.y, g: tentativeG, h: hVal, f: tentativeG + hVal, parent: current, key: nKey });
            }
        }
    }
    // No path found
    return null;
};

/**
 * Build a set of grid coordinates representing predicted positions of
 * other agents (“ghosts”) after a short time horizon.  Each entry in
 * the returned set is a string key "x,y" corresponding to a grid
 * cell occupied by a ghost.  Only agents that are alive and have not
 * escaped contribute to the set.  The projection assumes constant
 * velocity over the specified horizon.
 *
 * @param {number} horizon The prediction time horizon in seconds.
 * @returns {Set<string>} Set of grid cell keys predicted to be occupied.
 */
Agent.prototype._getGhostCells = function _getGhostCells(horizon) {
    const ghost = new Set();
    if (typeof gridManager === 'undefined' || !gridManager) return ghost;
    const agentList = agents;
    const len = agentList.length;
    const radius = (typeof this.sfmGhostRadius === 'number') ? this.sfmGhostRadius : 2;
    const cols = gridManager.cols;
    const rows = gridManager.rows;
    
    for (let i = 0; i < len; i++) {
        const other = agentList[i];
        if (other === this || other.isDead || other.hasEscaped) continue;
        const px = other.x + other.vx * horizon;
        const py = other.y + other.vy * horizon;
        const gridPos = gridManager.worldToGrid(px, py);
        const cx = gridPos.x;
        const cy = gridPos.y;
        
        // Mark center and neighbouring cells
        for (let oy = -radius; oy <= radius; oy++) {
            const ny = cy + oy;
            if (ny < 0 || ny >= rows) continue;
            for (let ox = -radius; ox <= radius; ox++) {
                const nx = cx + ox;
                if (nx < 0 || nx >= cols) continue;
                ghost.add(nx + ',' + ny);
            }
        }
    }
    return ghost;
};

// Navigation logic for Type 10 agents.  Social‑force agents compute a
// path to the nearest destination and then use forces to follow that
// path while avoiding other pedestrians and walls.  When no
// destination exists they wander randomly.
Agent.prototype.updateType10Navigation = function updateType10Navigation(deltaTime) {
    // Find the nearest exit/destination in world coordinates.  If none
    // exist the agent behaves like a random explorer.
    // Determine the current goal.  Use a temporary destination if one
    // has been set via right‑click; otherwise fall back to the nearest
    // exit.  If no exit exists and no temporary destination is set,
    // perform random exploration.
    let goal = null;
    if (this.tempDestination) {
        goal = this.tempDestination;
    } else {
        const nearestDestination = (typeof window !== 'undefined' && window.getNearestDestination)
            ? window.getNearestDestination(this.x, this.y, this)
            : null;
        if (nearestDestination) goal = nearestDestination;
    }
    if (!goal) {
        // No target available – wander randomly
        this.exploreRandomly(deltaTime);
        return;
    }

    // If the target has changed since the last update, invalidate the
    // current SFM path so that a new path will be computed.  Compare
    // both x and y coordinates with a small tolerance to avoid
    // oscillations.  Update sfmLastGoal to the new goal when it
    // differs.  Without this check the agent might continue following
    // an old path when the goal changes (e.g. due to right‑click).
    if (!this.sfmLastGoal || Math.abs(this.sfmLastGoal.x - goal.x) > 1e-3 || Math.abs(this.sfmLastGoal.y - goal.y) > 1e-3) {
        this.sfmPath = null;
        this.sfmWaypointIndex = 0;
        this.lastSFMPathTime = 0;
        this.sfmLastGoal = { x: goal.x, y: goal.y };
    }

    const now = Date.now();
    // Determine if there are any predicted dynamic obstacles (ghosts) along the
    // straight line from the agent to its goal.  Only allow a direct path
    // when no ghosts lie within a narrow corridor of the segment.  This
    // prevents agents from colliding when other pedestrians are moving
    // directly between them and the exit.
    let hasDynamicObstacleOnPath = false;
    if (typeof gridManager !== 'undefined' && gridManager && typeof this._getGhostCells === 'function') {
        const timeHorizon = (typeof this.sfmHorizon === 'number') ? this.sfmHorizon : 1.0;
        // Use cached ghost cells if recent to avoid redundant computation
        let ghostCells;
        if (this._cachedGhostCells && this._cachedGhostTime && (now - this._cachedGhostTime) < 100) {
            ghostCells = this._cachedGhostCells;
        } else {
            ghostCells = this._getGhostCells(timeHorizon);
            this._cachedGhostCells = ghostCells;
            this._cachedGhostTime = now;
        }
        const dxGoal = goal.x - this.x;
        const dyGoal = goal.y - this.y;
        const distSq = dxGoal * dxGoal + dyGoal * dyGoal;
        const dist = Math.sqrt(distSq);
        // Corridor width scales with personal space and the social force radius slider.  Prefer the
        // value exposed on the global `window` object, but fall back to the
        // `socialForceRadius` variable if available.  If neither is defined, use the
        // default of 1.25.  This fallback ensures that the corridor width reflects
        // the user's slider even when the code is executed in a different scope or
        // bundler environment where `window.socialForceRadius` might be undefined.
        let factor;
        if (typeof window !== 'undefined' && typeof window.socialForceRadius === 'number') {
            factor = window.socialForceRadius;
        } else if (typeof socialForceRadius === 'number') {
            factor = socialForceRadius;
        } else {
            factor = 1.25;
        }
        // Compute a corridor width for dynamic obstacle avoidance.  Use the agent’s
        // radius plus a scaled personal space so that the corridor expands or
        // contracts in line with the social‑force radius slider.  Without
        // scaling only the personal space, the corridor would grow too quickly
        // (by including the agent’s radius multiple times), leading to
        // unnecessarily wide clearances.  By multiplying only personalSpace
        // by the factor, we mirror the behaviour of the repulsion range.
        const corridorWidth = this.radius + this.personalSpace * factor;
        if (dist > 1e-3) {
            for (const cellKey of ghostCells) {
                const parts = cellKey.split(',');
                if (parts.length !== 2) continue;
                const cx = parseInt(parts[0], 10);
                const cy = parseInt(parts[1], 10);
                if (isNaN(cx) || isNaN(cy)) continue;
                // Convert the grid cell centre to world coordinates
                const worldPos = gridManager.gridToWorld(cx, cy);
                const wx = worldPos.x;
                const wy = worldPos.y;
                // Compute projection of ghost onto line segment
                const tx = wx - this.x;
                const ty = wy - this.y;
                const t = (tx * dxGoal + ty * dyGoal) / distSq;
                if (t < 0 || t > 1) continue; // outside segment
                // Compute perpendicular distance from ghost to the line
                const cross = dxGoal * (this.y - wy) - dyGoal * (this.x - wx);
                const d = Math.abs(cross) / dist;
                if (d < corridorWidth) {
                    hasDynamicObstacleOnPath = true;
                    break;
                }
            }
        }
    }

    // If there is a clear line of sight to the goal (no static walls) and no
    // predicted dynamic obstacles within the corridor, override the planned
    // path and head directly toward the destination.  Otherwise, follow
    // ghost‑aware pathfinding with periodic replanning.
    const hasLine = (typeof this.hasLineOfSight === 'function') ? this.hasLineOfSight(this.x, this.y, goal.x, goal.y) : false;
    if (hasLine && !hasDynamicObstacleOnPath) {
        this.sfmPath = [{ x: goal.x, y: goal.y }];
        this.sfmWaypointIndex = 0;
        this.lastSFMPathTime = now;
    } else {
        // Periodically recompute the path to the destination or when the current
        // path is exhausted.  Avoid recalculating the path on every frame so
        // agents follow their original route and can return to it after
        // temporarily avoiding obstacles.  Replanning occurs when there is
        // no current path, the path is empty, the last plan is stale based on
        // sfmPathUpdateInterval, or when the agent has reached the end of
        // its waypoint list.
        if (!this.sfmPath || this.sfmPath.length === 0 ||
            !this.lastSFMPathTime || (now - this.lastSFMPathTime > this.sfmPathUpdateInterval) ||
            this.sfmWaypointIndex >= this.sfmPath.length) {
            // Use the dynamic ghost‑aware pathfinding for Social Force Model
            const newPath = this.computeSFMPath(goal.x, goal.y);
            if (Array.isArray(newPath) && newPath.length > 0) {
                this.sfmPath = newPath;
                this.sfmWaypointIndex = 0;
            } else {
                // Fall back to a direct waypoint at the destination if no path is found
                this.sfmPath = [{ x: goal.x, y: goal.y }];
                this.sfmWaypointIndex = 0;
            }
            this.lastSFMPathTime = now;
        }
    }

    // Choose a sub‑target ahead on the path to promote overtaking.
    const skipAhead = 2;
    const targetIndex = Math.min(this.sfmWaypointIndex + skipAhead, this.sfmPath.length - 1);
    const target = this.sfmPath[targetIndex];
    // Advance the waypoint index when close to the current waypoint.  Use
    // a tolerance based on the agent radius to smooth progression.
    let dxTarget = target.x - this.x;
    let dyTarget = target.y - this.y;
    let distToTarget = Math.hypot(dxTarget, dyTarget);
    if (distToTarget < this.radius * 1.5 && this.sfmWaypointIndex < this.sfmPath.length - 1) {
        this.sfmWaypointIndex++;
    }

    // Compute the desired direction toward the selected sub‑target
    let desiredDirX = 0;
    let desiredDirY = 0;
    if (distToTarget > 1e-3) {
        desiredDirX = dxTarget / distToTarget;
        desiredDirY = dyTarget / distToTarget;
    }

    // Retrieve UI-tuned parameters for wall repulsion if available.  If the
    // UI sliders are defined on window, use them; otherwise fallback to
    // sensible defaults.  These values influence how strongly agents
    // respond to walls.
    const wallRepulsionRangeVal = (typeof window !== 'undefined' && typeof window.wallRepulsionRange === 'number')
        ? window.wallRepulsionRange
        : 20;
    const wallRepulsionStrengthVal = (typeof window !== 'undefined' && typeof window.wallRepulsionStrength === 'number')
        ? window.wallRepulsionStrength
        : 5;

    // Social force parameters.  tau controls how quickly agents
    // accelerate to match their desired velocity.  v0 is the desired
    // speed (equal to the global maxSpeed for this agent).  The
    // repulsion coefficients define how strongly agents push away from
    // each other.
    const tau = 0.5;
    const v0 = this.maxSpeed;
        // Strength of inter-agent repulsion.  Social‑force (Type 10) agents
        // use a stronger repulsion to create a broader force field.  To
        // allow the social force radius slider to influence behaviour,
        // scale the base strength by the same multiplier used for personal
        // space.  A factor >1 makes repulsion stronger and causes agents
        // to separate earlier; a factor <1 weakens the force so that
        // agents can pass closer before pushing away.  Other agent types
        // retain the default base strength.
        let agentRepulsionStrength;
        if (this.type === 10) {
            // Determine the multiplier as before.  Fall back to 1 when
            // undefined so that the default behaviour is preserved.
            let repulseFactor;
            if (typeof window !== 'undefined' && typeof window.socialForceRadius === 'number') {
                repulseFactor = window.socialForceRadius;
            } else if (typeof socialForceRadius === 'number') {
                repulseFactor = socialForceRadius;
            } else {
                repulseFactor = 1;
            }
            agentRepulsionStrength = 200 * repulseFactor;
        } else {
            agentRepulsionStrength = 100;
        }

        // Initialise the force accumulator with the motive force
        let fx = (v0 * desiredDirX - this.vx) / tau;
        let fy = (v0 * desiredDirY - this.vy) / tau;

        // Pre‑compute the heading angle and unit vector for this agent.  The
        // desired direction (desiredDirX, desiredDirY) points toward the
        // current waypoint on the SFM path.  We will use this heading
        // information to weight repulsion forces based on whether other
        // agents lie ahead of the agent or behind it.  Agents should
        // prioritise avoiding those directly in front of them, while
        // gently repelling those behind to reduce jittering.  If the
        // desired direction is zero (e.g. when at the target), default to
        // facing right (0 radians).
        let headingAngle = 0;
        if (desiredDirX || desiredDirY) {
            headingAngle = Math.atan2(desiredDirY, desiredDirX);
        }

    // Apply repulsive forces from other agents.  Only consider agents
    // that are alive and present in the simulation.  Two mechanisms are
    // employed:
    //  1. A simple overlap-based repulsion that activates when another
    //     agent encroaches on this agent’s personal space.  The force
    //     grows with the degree of overlap and pushes directly away
    //     from the neighbour.
    //  2. A predictive collision avoidance force that anticipates
    //     head‑on collisions.  By projecting the relative motion of
    //     agents into the future, we estimate the time to closest
    //     approach.  If two agents are on a collision course within
    //     a short time horizon and will come closer than their
    //     combined radii plus personal space, a lateral force is
    //     applied perpendicular to the relative velocity.  The
    //     direction of this lateral force is chosen so that agents
    //     consistently steer to the side rather than pass through
    //     each other.  The magnitude of the lateral force increases
    //     as the predicted separation shrinks and the time to
    //     collision decreases.
    for (const other of agents) {
        if (other === this || other.isDead || other.hasEscaped) continue;
        const dx = this.x - other.x;
        const dy = this.y - other.y;
        const dist = Math.hypot(dx, dy);
        if (dist < 1e-3) continue;
        // Preferred gap between agents.  For non‑social‑force agents (types other than 10),
        // this is simply the sum of both radii plus the agent’s personal space.  For
        // social‑force agents (Type 10), we scale the personal space by the UI‑controlled
        // multiplier, effectively increasing or decreasing how far the agent wants to
        // keep from others.  The repulsion range is set equal to this desired gap so that
        // the force activates exactly at the boundary of the personal space.  This yields
        // intuitive behaviour: increasing the slider expands the comfort zone; decreasing
        // it allows agents to pack more tightly before repulsive forces apply.
        let desiredGap;
        let repulsionRange;
        if (this.type === 10) {
            // Determine the multiplier from the global slider.  Prefer the value exposed
            // on the global `window` object, but fall back to the `socialForceRadius`
            // variable if it exists.  If both are undefined, use the original
            // default of 2.5 (matching the previous behaviour).  This ensures that
            // adjusting the social‑force radius via the UI slider has an effect on
            // the desired gap for Type 10 agents.
            let factor;
            if (typeof window !== 'undefined' && typeof window.socialForceRadius === 'number') {
                factor = window.socialForceRadius;
            } else if (typeof socialForceRadius === 'number') {
                factor = socialForceRadius;
            } else {
                factor = 2.5;
            }
            const effectivePersonalSpace = this.personalSpace * factor;
            desiredGap = this.radius + other.radius + effectivePersonalSpace;
            repulsionRange = desiredGap;
        } else {
            desiredGap = this.radius + other.radius + this.personalSpace;
            repulsionRange = desiredGap;
        }
        // Compute field‑of‑view weighting.  Determine the angle from this
        // agent to the other agent relative to our current heading.  Agents
        // will react more strongly to neighbours within their forward
        // vision and less to those behind.  frontFactor scales from 1
        // (directly ahead) to 0 (directly behind).  This reduces jitter
        // when agents are followed closely from behind and encourages
        // proactive steering around obstacles in front.
        const rx = other.x - this.x;
        const ry = other.y - this.y;
        let relAngle = Math.atan2(ry, rx) - headingAngle;
        // Normalize to [-π, π]
        while (relAngle > Math.PI) relAngle -= 2 * Math.PI;
        while (relAngle < -Math.PI) relAngle += 2 * Math.PI;
        const frontFactor = Math.max(0, Math.cos(relAngle));

        if (dist < repulsionRange) {
            const overlap = repulsionRange - dist;
            // Gradually scale the repulsion based on how deep into the
            // repulsion field the neighbour is.  Use the extended
            // repulsionRange instead of desiredGap so that the force ramps
            // up smoothly over a larger distance.  The repulsion
            // coefficient is scaled by agentRepulsionStrength.
            const repulsion = (overlap / repulsionRange) * agentRepulsionStrength;
            const nx = dx / dist;
            const ny = dy / dist;
            // Weight the direct repulsion by the front factor.  Agents
            // prioritise repulsion for neighbours ahead (frontFactor≈1)
            // but still exert a small force for those behind (frontFactor≈0),
            // reducing overlap without causing excessive jitter.  A
            // baseline of 0.2 ensures some repulsion even when the
            // neighbour is directly behind.
            const fRep = repulsion * (0.2 + 0.8 * frontFactor);
            fx += fRep * nx;
            fy += fRep * ny;
        }
        // Predictive collision avoidance
        // Compute relative velocity (this.v - other.v)
        const dvx = this.vx - other.vx;
        const dvy = this.vy - other.vy;
        const vRelSq = dvx * dvx + dvy * dvy;
        if (vRelSq > 1e-4) {
            // Time at which the distance between agents is minimal under
            // constant velocity assumption.  Negative values indicate
            // divergence rather than convergence.
            const dot = dx * dvx + dy * dvy;
            const timeToClosest = -dot / vRelSq;
            // Only consider collisions within a horizon scaled by sfmHorizon
            // and when agents are moving toward each other.  Using a longer
            // horizon for Type 10 agents (e.g. 2 seconds) allows them to
            // foresee and avoid collisions earlier.  Non‑social‑force
            // agents use the default horizon of 1 second.
            const horizon = (this.type === 10) ? this.sfmHorizon : 1.0;
            if (timeToClosest > 0 && timeToClosest < horizon) {
                // Predict separation at closest approach
                const px = dx + dvx * timeToClosest;
                const py = dy + dvy * timeToClosest;
                const distAtClosest = Math.hypot(px, py);
                // Allow a larger safety buffer when computing lateral avoidance.
                // Use the same extended repulsion range for social‑force
                // agents so that they begin side‑stepping when another
                // pedestrian enters their force field, not just when the
                // personal space is about to be breached.  Other agents
                // fall back to the default desiredGap.
                const safeGap = (this.type === 10) ? repulsionRange : desiredGap;
                if (distAtClosest < safeGap) {
                    // Determine lateral unit vector perpendicular to relative velocity
                    const vRelMag = Math.sqrt(vRelSq);
                    // Perpendicular vectors: (-vy, vx) and (vy, -vx).  Use the
                    // sign of the cross product between relative velocity and
                    // displacement to consistently choose a side.  This
                    // prevents oscillations where two agents both choose
                    // opposite sides every frame.
                    const cross = dx * dvy - dy * dvx;
                    const sign = cross >= 0 ? 1 : -1;
                    const perpX = -dvy / vRelMag;
                    const perpY = dvx / vRelMag;
                    // Strength of avoidance increases as the predicted
                    // distance shrinks and as the time to closest
                    // approach decreases.  Tunable constants scale the
                    // influence so that early avoidance occurs.  The
                    // multipliers have been chosen empirically.  Weight
                    // further by the field‑of‑view factor so that only
                    // collisions within the forward hemisphere trigger
                    // strong steering.
                    const proximityFactor = (safeGap - distAtClosest) / safeGap;
                    const timeFactor = 1 / Math.max(timeToClosest, 0.1);
                    const baseAvoidance = 10 * proximityFactor * timeFactor;
                    const avoidanceStrength = baseAvoidance * (0.3 + 0.7 * frontFactor);
                    fx += sign * perpX * avoidanceStrength;
                    fy += sign * perpY * avoidanceStrength;
                }
            }
        }
    }

    // Apply repulsive forces from wall segments.  Each wall is defined
    // by its endpoints (x1,y1)→(x2,y2).  Skip walls that explicitly
    // disable repulsion.  The repulsive strength diminishes linearly
    // with distance from the wall up to the specified range.
    for (const wall of walls) {
        if (!wall) continue;
        if (wall.repulsionEnabled === false) continue;
        // Compute the closest point on the wall segment to this agent
        const px = this.x;
        const py = this.y;
        const ax = wall.x1;
        const ay = wall.y1;
        const bx = wall.x2;
        const by = wall.y2;
        const abx = bx - ax;
        const aby = by - ay;
        const abLenSq = abx * abx + aby * aby;
        let t = 0;
        if (abLenSq > 0) {
            t = ((px - ax) * abx + (py - ay) * aby) / abLenSq;
            t = Math.max(0, Math.min(1, t));
        }
        const cx = ax + t * abx;
        const cy = ay + t * aby;
        const dxw = px - cx;
        const dyw = py - cy;
        const dist = Math.hypot(dxw, dyw);
        if (dist < wallRepulsionRangeVal && dist > 1e-3) {
            const overlap = wallRepulsionRangeVal - dist;
            const repulsion = (overlap / wallRepulsionRangeVal) * wallRepulsionStrengthVal;
            const nx = dxw / dist;
            const ny = dyw / dist;
            fx += repulsion * nx;
            fy += repulsion * ny;
        }
    }

    // -------------------------------------------------------------------------
    // Generic collision avoidance and separation
    // In addition to the social‑force repulsion above, incorporate the
    // enhanced collision avoidance system used by other agent types.  This
    // system predicts potential collisions and applies lateral forces to
    // steer agents away from one another.  Separation forces further
    // discourage agents from clustering.  We clear any existing values on
    // the force accumulators and then compute new contributions.  These
    // contributions are scaled by the same weights used in
    // applyEnhancedCollisionAvoidance(): collisionStrength controls the
    // intensity of collision avoidance, while separation is weighted by 0.5.
    if (typeof this.calculateCollisionAvoidance === 'function' && typeof this.calculateSeparation === 'function') {
        // Reset the forces from the previous tick
        this.collisionAvoidanceForce.x = 0;
        this.collisionAvoidanceForce.y = 0;
        this.separationForce.x = 0;
        this.separationForce.y = 0;
        // Compute predictive collision avoidance and separation
        this.calculateCollisionAvoidance();
        this.calculateSeparation();
        // Use global strengths if defined; otherwise fall back to defaults
        const cs = (typeof collisionStrength !== 'undefined') ? collisionStrength : 1.0;
        // Separation weight is fixed at 0.5 as in applyEnhancedCollisionAvoidance
        fx += this.collisionAvoidanceForce.x * cs + this.separationForce.x * 0.5;
        fy += this.collisionAvoidanceForce.y * cs + this.separationForce.y * 0.5;
    }

    // Integrate the accelerations into velocity and clamp to max speed
    const dtSec = deltaTime / 1000;
    this.vx += fx * dtSec;
    this.vy += fy * dtSec;
    const speed = Math.hypot(this.vx, this.vy);
    if (speed > this.maxSpeed) {
        const scale = this.maxSpeed / speed;
        this.vx *= scale;
        this.vy *= scale;
    }

    // Update the position
    this.x += this.vx * dtSec;
    this.y += this.vy * dtSec;
    // Constrain the agent to the bounds of the grid or canvas
    if (typeof gridManager !== 'undefined' && gridManager) {
        const maxX = gridManager.cols * gridManager.cellSize;
        const maxY = gridManager.rows * gridManager.cellSize;
        this.x = Math.max(0, Math.min(this.x, maxX));
        this.y = Math.max(0, Math.min(this.y, maxY));
    } else if (typeof canvas !== 'undefined') {
        this.x = Math.max(0, Math.min(this.x, canvas.width));
        this.y = Math.max(0, Math.min(this.y, canvas.height));
    }

    // Set desiredVelocity for diagnostic drawing (not used for motion integration)
    this.desiredVelocity.x = v0 * desiredDirX;
    this.desiredVelocity.y = v0 * desiredDirY;

    // If the agent was moving toward a temporary destination set via
    // right‑click and has now reached it (within a small tolerance),
    // clear the temporary destination so that future updates revert to
    // the nearest exit or other permanent goals.  Also reset the SFM
    // path to force a fresh computation on the next update.  Without
    // clearing, the agent would continue to replan toward the same
    // static point indefinitely.
    if (this.tempDestination) {
        const dxGoal = this.x - this.tempDestination.x;
        const dyGoal = this.y - this.tempDestination.y;
        const distToGoal = Math.hypot(dxGoal, dyGoal);
        if (distToGoal < (this.radius * 1.5)) {
            this.tempDestination = null;
            this.sfmPath = null;
            this.sfmWaypointIndex = 0;
            this.lastSFMPathTime = 0;
            this.sfmLastGoal = null;
        }
    }
};

// ================================================================
// Crosswalk Awareness for Type 8 Agents
//
// A helper to determine whether a crosswalk aware agent should stop
// when approaching a crosswalk.  Crosswalks in car (state 0) allow
// unrestricted passage.  In slowdown (1) or pedestrian (2) mode,
// agents should wait before entering the crosswalk.  The helper
// checks if the agent lies within a rectangular band around any
// relevant crosswalk and returns true if so.
function shouldStopForCrosswalk(agent) {
    if (!agent || typeof agent.x !== 'number' || typeof agent.y !== 'number') return false;
    if (typeof crosswalks === 'undefined' || typeof roads === 'undefined') return false;
    if (!Array.isArray(crosswalks) || !Array.isArray(roads)) return false;
    // Determine cell size for computing extra length.  Use gridManager if available.
    let cellSize = 40;
    if (typeof gridManager !== 'undefined' && gridManager && typeof gridManager.cellSize === 'number') {
        cellSize = gridManager.cellSize;
    }
    const stripeLength = 30;
    const extraLength = 1 * cellSize;
    const crosswalkHalfLen = (stripeLength / 2) + extraLength;
    const extraWidth = 1; // in grid cells
    for (const cw of crosswalks) {
        if (!cw) continue;
        // skip pedestrian mode crosswalks with > 1 second remaining
        // Block if: not pedestrian state OR pedestrian with <= 1 second remaining
        const timeRemaining = cw.timeRemaining || 5;
        if (typeof cw.state === 'number' && cw.state === 2 && timeRemaining > 1) continue;
        const ri = cw.roadIndex;
        if (ri < 0 || ri >= roads.length) continue;
        const road = roads[ri];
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
        // Relative vector to agent
        const relX = agent.x - cx;
        const relY = agent.y - cy;
        // Components in along and perpendicular directions
        const along = relX * dUnitX + relY * dUnitY;
        const perp = relX * nUnitX + relY * nUnitY;
        // Half width includes the road half width plus extra grid cells
        const cwHalfWidth = road.halfWidth + extraWidth;
        const margin = agent.radius || 0;
        if (Math.abs(along) <= crosswalkHalfLen + margin && Math.abs(perp) <= cwHalfWidth + margin) {
            return true;
        }
    }
    return false;
}

/*
 * crosswalkStopTarget:
 *
 * For a crosswalk aware agent, return a target position on the
 * roadside where the agent should cluster when the crosswalk is not
 * in pedestrian mode.  This helper expands upon the basic boolean
 * check performed by shouldStopForCrosswalk() by also returning
 * coordinates for the edge of the road on the agent's side.  If the
 * agent is not currently within a blocking crosswalk region or the
 * crosswalk is in pedestrian mode, shouldStop will be false and the
 * returned coordinates will be undefined.
 */
function crosswalkStopTarget(agent) {
    const result = { shouldStop: false, x: undefined, y: undefined };
    if (!agent || typeof agent.x !== 'number' || typeof agent.y !== 'number') return result;
    if (typeof crosswalks === 'undefined' || typeof roads === 'undefined') return result;
    if (!Array.isArray(crosswalks) || !Array.isArray(roads)) return result;
    // Determine grid cell size for computing extra length similar to shouldStopForCrosswalk
    let cellSize = 40;
    if (typeof gridManager !== 'undefined' && gridManager && typeof gridManager.cellSize === 'number') {
        cellSize = gridManager.cellSize;
    }
    const stripeLength = 30;
    const extraLength = 1 * cellSize;
    const crosswalkHalfLen = (stripeLength / 2) + extraLength;
    const extraWidth = 1; // in grid cells
    for (const cw of crosswalks) {
        if (!cw) continue;
        // skip pedestrian mode crosswalks with > 1 second remaining
        const timeRemaining = cw.timeRemaining || 5;
        if (typeof cw.state === 'number' && cw.state === 2 && timeRemaining > 1) continue;
        const ri = cw.roadIndex;
        if (ri < 0 || ri >= roads.length) continue;
        const road = roads[ri];
        // compute road direction and normal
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
        // crosswalk centre
        const cx = sx + dx * cw.t;
        const cy = sy + dy * cw.t;
        // relative position vector from crosswalk centre to agent
        const relX = agent.x - cx;
        const relY = agent.y - cy;
        // components along road direction and perpendicular direction
        const along = relX * dUnitX + relY * dUnitY;
        const perp = relX * nUnitX + relY * nUnitY;
        // crosswalk half width: road half width plus extra grid cells
        const cwHalfWidth = road.halfWidth + extraWidth;
        const margin = agent.radius || 0;
        if (Math.abs(along) <= crosswalkHalfLen + margin && Math.abs(perp) <= cwHalfWidth + margin) {
            // The agent is within the blocking crosswalk zone.  Determine
            // which side of the road the agent is on based on the sign
            // of the perpendicular component.  Positive perp means agent
            // is to the left of the road direction; negative means to
            // the right.  We position the agent just outside the road
            // boundary plus a small margin so they cluster on the
            // roadside.
            const sign = (perp >= 0 ? 1 : -1);
            const offset = road.halfWidth + agent.radius + 5; // 5 px margin
            result.x = cx + nUnitX * offset * sign;
            result.y = cy + nUnitY * offset * sign;
            result.shouldStop = true;
            return result;
        }
    }
    return result;
}

/*
 * isInCrosswalkWaitingZone:
 *
 * Determine whether a crosswalk aware agent should begin waiting due
 * to an upcoming crosswalk that is not in pedestrian mode.  The
 * waiting zone extends beyond the visual crosswalk area by a
 * configurable length along the road direction.  If the agent is
 * within this zone, it will stop moving until the light turns green.
 */
function isInCrosswalkWaitingZone(agent) {
    if (!agent || typeof agent.x !== 'number' || typeof agent.y !== 'number') return false;
    if (typeof crosswalks === 'undefined' || typeof roads === 'undefined') return false;
    if (!Array.isArray(crosswalks) || !Array.isArray(roads)) return false;
    // Determine grid cell size for computing extra length similar to crosswalkStopTarget
    let cellSize = 40;
    if (typeof gridManager !== 'undefined' && gridManager && typeof gridManager.cellSize === 'number') {
        cellSize = gridManager.cellSize;
    }
    const stripeLength = 30;
    const extraLength = 1 * cellSize;
    const crosswalkHalfLen = (stripeLength / 2) + extraLength;
    // Additional waiting zone length beyond the crosswalk half length.  Agents
    // within this distance (ahead of the crosswalk) will begin waiting.
    const waitingLength = 60; // in world units
    const extraWidth = 1; // extra grid cells included in crosswalk width
    for (const cw of crosswalks) {
        if (!cw) continue;
        // skip pedestrian mode crosswalks with > 1 second remaining
        const timeRemaining = cw.timeRemaining || 5;
        if (typeof cw.state === 'number' && cw.state === 2 && timeRemaining > 1) continue;
        const ri = cw.roadIndex;
        if (ri < 0 || ri >= roads.length) continue;
        const road = roads[ri];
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
        // crosswalk centre
        const cx = sx + dx * cw.t;
        const cy = sy + dy * cw.t;
        const relX = agent.x - cx;
        const relY = agent.y - cy;
        const along = relX * dUnitX + relY * dUnitY;
        const perp = relX * nUnitX + relY * nUnitY;
        const cwHalfWidth = road.halfWidth + extraWidth;
        const margin = agent.radius || 0;
        // Check if agent is within the width of the road (plus margin)
        if (Math.abs(perp) <= cwHalfWidth + margin) {
            // Waiting zone excludes the central crosswalk area.  Agents
            // must be outside the visual crosswalk (|along| > crosswalkHalfLen)
            // but within the extended waiting region (|along| ≤ crosswalkHalfLen + waitingLength).
            if (Math.abs(along) > crosswalkHalfLen && Math.abs(along) <= crosswalkHalfLen + waitingLength) {
                return true;
            }
        }
    }
    return false;
}

/*
 * getCrosswalkWaitingInfo:
 *
 * Determine if a Type 8 agent is approaching a non-pedestrian
 * crosswalk and should wait.  Returns an object describing the
 * crosswalk index (in the crosswalks array), the road index, and
 * which side of the crosswalk ("A" or "B") the agent is on.  The
 * waiting zone extends beyond the visual crosswalk area.  Only
 * crosswalks whose state is not pedestrian (state 2) are considered.
 *
 * Returns null if the agent is not in a waiting zone for any
 * crosswalk.
 */
function getCrosswalkWaitingInfo(agent) {
    if (!agent || typeof agent.x !== 'number' || typeof agent.y !== 'number') return null;
    let cellSize = 40;
    if (typeof gridManager !== 'undefined' && gridManager && typeof gridManager.cellSize === 'number') {
        cellSize = gridManager.cellSize;
    }
    const stripeLength = 30;
    const extraLength = 1 * cellSize;
    const crosswalkHalfLen = (stripeLength / 2) + extraLength;
    const waitingLength = 60; // additional waiting zone length in world units
    const extraWidth = 1; // extra grid cells included in crosswalk width
    
    // Check regular road crosswalks
    if (typeof crosswalks !== 'undefined' && Array.isArray(crosswalks) && 
        typeof roads !== 'undefined' && Array.isArray(roads)) {
        for (let idx = 0; idx < crosswalks.length; idx++) {
            const cw = crosswalks[idx];
            if (!cw) continue;
            // Skip pedestrian mode crosswalks with > 1 second remaining
            const timeRemaining = cw.timeRemaining || 5;
            if (cw.state === 2 && timeRemaining > 1) continue;
            const ri = cw.roadIndex;
            if (ri < 0 || ri >= roads.length) continue;
            const road = roads[ri];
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
            // crosswalk centre
            const cx = sx + dx * cw.t;
            const cy = sy + dy * cw.t;
            const relX = agent.x - cx;
            const relY = agent.y - cy;
            const along = relX * dUnitX + relY * dUnitY;
            const perp = relX * nUnitX + relY * nUnitY;
            const cwHalfWidth = road.halfWidth + extraWidth;
            const margin = agent.radius || 0;
            // Check if within road width
            if (Math.abs(perp) <= cwHalfWidth + margin) {
                // Determine waiting zone: outside the crosswalk central area but
                // within the extended waiting zone length.
                if (Math.abs(along) > crosswalkHalfLen && Math.abs(along) <= crosswalkHalfLen + waitingLength) {
                    // Determine side based on sign of along
                    const side = (along >= 0 ? 'B' : 'A');
                    return { crosswalkArrayIndex: idx, crosswalkIndex: ri, side: side, type: 'road' };
                }
            }
        }
    }
    
    // Check VP crosswalks
    if (typeof window !== 'undefined' && window.vehiclePathCrosswalks && Array.isArray(window.vehiclePathCrosswalks)) {
        const vpCellsLong = 5;
        const vpCellsWide = 4;
        const vpHalfLen = (vpCellsLong * cellSize) / 2;
        const vpHalfWidth = (vpCellsWide * cellSize) / 2;
        
        for (let idx = 0; idx < window.vehiclePathCrosswalks.length; idx++) {
            const vpCw = window.vehiclePathCrosswalks[idx];
            if (!vpCw) continue;
            // Skip pedestrian mode (state 2) with > 1 second remaining
            const timeRemaining = vpCw.timeRemaining || 5;
            if (vpCw.state === 2 && timeRemaining > 1) continue;
            
            const cx = vpCw.x;
            const cy = vpCw.y;
            const rotation = vpCw.rotation || 0;
            const cosR = Math.cos(rotation);
            const sinR = Math.sin(rotation);
            
            // Transform agent position to local crosswalk coordinates
            const relX = agent.x - cx;
            const relY = agent.y - cy;
            const localX = relX * cosR + relY * sinR;
            const localY = -relX * sinR + relY * cosR;
            
            const margin = agent.radius || 0;
            
            // Check if within crosswalk width (perpendicular to stripes)
            if (Math.abs(localY) <= vpHalfWidth + margin + waitingLength) {
                // Check if in waiting zone (outside crosswalk but within waiting distance)
                if (Math.abs(localX) <= vpHalfLen + margin) {
                    // Within crosswalk area
                    continue;
                }
                if (Math.abs(localX) <= vpHalfLen + waitingLength) {
                    const side = (localX >= 0 ? 'B' : 'A');
                    return { crosswalkArrayIndex: idx, crosswalkIndex: -1, side: side, type: 'vp' };
                }
            }
        }
    }
    
    // Check VP traffic lights (agents should wait near traffic lights too)
    if (typeof window !== 'undefined' && window.vpTrafficLights && Array.isArray(window.vpTrafficLights)) {
        for (let idx = 0; idx < window.vpTrafficLights.length; idx++) {
            const tl = window.vpTrafficLights[idx];
            if (!tl) continue;
            // Skip pedestrian mode (state 2) with > 1 second remaining
            const timeRemaining = tl.timeRemaining || 5;
            if (tl.state === 2 && timeRemaining > 1) continue;
            
            const dist = Math.hypot(agent.x - tl.x, agent.y - tl.y);
            const margin = agent.radius || 0;
            
            // If within waiting distance of traffic light
            if (dist <= cellSize * 3 + margin) {
                // Determine which crosswalk this traffic light is linked to
                if (tl.linkedCrosswalkType === 'vp') {
                    return { crosswalkArrayIndex: tl.linkedCrosswalkIndex, crosswalkIndex: -1, side: 'A', type: 'vp_tl', tlIndex: idx };
                }
            }
        }
    }
    
    return null;
}

// Expose helper globally
if (typeof window !== 'undefined') {
    window.getCrosswalkWaitingInfo = getCrosswalkWaitingInfo;
}

// Expose helper globally
if (typeof window !== 'undefined') {
    window.isInCrosswalkWaitingZone = isInCrosswalkWaitingZone;
}

// Expose helper globally
if (typeof window !== 'undefined') {
    window.crosswalkStopTarget = crosswalkStopTarget;
}

// Expose helper globally
if (typeof window !== 'undefined') {
    window.shouldStopForCrosswalk = shouldStopForCrosswalk;
}

// Initialize the static counter for agent IDs.  Each time a new
// Agent instance is created its constructor increments this value.
// Resetting this counter (e.g. on simulation reset) can be done
// externally by assigning Agent.nextId = 1.
Agent.nextId = 1;
