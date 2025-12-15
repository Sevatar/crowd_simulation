/*
 * realtime.js – A lightweight WebSocket client for streaming simulation
 * data from the browser to Blender in real time.  This module
 * establishes a connection to a local WebSocket server (e.g. the
 * blender_websocket.py script) and periodically sends agent updates
 * and obstacle events.  Coordinates are transformed so that the
 * origin lies at the bottom‑left of the simulation world, matching
 * the CSV coordinate system used by the offline exporter.
 */

(() => {
    /**
     * Append a raw JSON message to the message log.  The log is a
     * scrolling div inserted under the Instructions heading.  Each
     * message is displayed on its own line.  If the log does not
     * exist (e.g. the page omits the Instructions section), this
     * function silently does nothing.
     *
     * @param {string} data  The raw data passed to WebSocket.send().
     */
    function appendLogMessage(data) {
        const logBox = document.getElementById('messageLog');
        if (!logBox) return;
        const entry = document.createElement('div');
        // Escape less-than characters to prevent HTML injection.  We
        // deliberately avoid JSON.parse here because the caller
        // provides the exact raw string that was sent to the
        // WebSocket.  Displaying the raw text makes it easier to
        // correlate with the Blender receiver.
        entry.textContent = data;
        logBox.appendChild(entry);
        // Auto‑scroll to the bottom so the latest message is visible.
        logBox.scrollTop = logBox.scrollHeight;
    }

    // Once the DOM is loaded, insert a scrolling message log under
    // the Instructions panel.  If multiple instructions panels are
    // present (e.g. in different layouts), we choose the first.  The
    // log is given a fixed height and a semi‑transparent background to
    // remain unobtrusive.
    if (typeof document !== 'undefined') {
        document.addEventListener('DOMContentLoaded', () => {
            try {
                // Look for the instructions container.  It has a class
                // of "canvas-info-box" and contains the mode indicator.
                const infoBoxes = document.getElementsByClassName('canvas-info-box');
                if (infoBoxes.length > 0) {
                    const box = infoBoxes[0];
                    // Avoid inserting multiple logs if this code runs again.
                    if (!document.getElementById('messageLog')) {
                        const log = document.createElement('div');
                        log.id = 'messageLog';
                        // Minimal styling: scrollable with a fixed height.
                        log.style.height = '100px';
                        log.style.overflowY = 'auto';
                        log.style.marginTop = '10px';
                        log.style.padding = '5px';
                        log.style.background = 'rgba(0, 0, 0, 0.3)';
                        log.style.border = '1px solid rgba(255, 255, 255, 0.2)';
                        log.style.fontSize = '11px';
                        log.style.color = '#ffffff';
                        box.appendChild(log);
                    }
                }
            } catch (e) {
                console.error('[realtime] Failed to insert message log:', e);
            }
        });
    }
    // Internal state.  The WebSocket instance and interval handle are
    // stored here so they can be cleaned up when streaming stops.
    let socket = null;
    let updateInterval = null;
    // Flag indicating whether a realtime session is active.  When
    // false, calls to notifyNewObstacle() and update messages do
    // nothing.
    window.realtimeActive = false;
    // Origin offsets used to convert simulation coordinates into a
    // bottom‑left coordinate system.  These are computed once at
    // connection time and remain constant for the duration of the
    // session.  This mirrors the transformation applied when
    // generating CSVs in stopRecording().
    window.realtimeOriginMinX = 0;
    window.realtimeOriginMaxY = 0;

    /**
     * Compute the minimum X and maximum Y across all current agents,
     * fires and grid walls.  These values are used to anchor the
     * coordinate system such that the leftmost X maps to zero and the
     * bottommost Y maps to zero.  If no entities are present, the
     * origin defaults to (0,0).
     */
    function computeOrigin() {
        let minX = Infinity;
        let maxY = -Infinity;
        // Agents
        if (Array.isArray(window.agents)) {
            for (const a of window.agents) {
                if (typeof a.x === 'number' && a.x < minX) minX = a.x;
                if (typeof a.y === 'number' && a.y > maxY) maxY = a.y;
            }
        }
        // Fires
        if (Array.isArray(window.fires)) {
            for (const f of window.fires) {
                if (typeof f.x === 'number' && f.x < minX) minX = f.x;
                if (typeof f.y === 'number' && f.y > maxY) maxY = f.y;
            }
        }
        // Grid walls
        if (window.gridManager && window.gridManager.gridCellWalls) {
            for (const key of window.gridManager.gridCellWalls) {
                const parts = key.split(',');
                const gx = parseInt(parts[0], 10);
                const gy = parseInt(parts[1], 10);
                const worldPos = (typeof window.gridManager.gridToWorld === 'function')
                    ? window.gridManager.gridToWorld(gx, gy)
                    : { x: 0, y: 0 };
                if (worldPos.x < minX) minX = worldPos.x;
                if (worldPos.y > maxY) maxY = worldPos.y;
            }
        }
        // Destinations (exits)
        // Include existing destinations when computing the origin so that
        // their coordinates are also considered when anchoring the
        // bottom-left origin.  Without this, a map with only exits
        // would default to a (0,0) origin when no agents/fires/walls are present.
        if (Array.isArray(window.destinations)) {
            for (const d of window.destinations) {
                if (typeof d.x === 'number' && d.x < minX) minX = d.x;
                if (typeof d.y === 'number' && d.y > maxY) maxY = d.y;
            }
        }
        if (!isFinite(minX)) minX = 0;
        if (!isFinite(maxY)) maxY = 0;
        window.realtimeOriginMinX = minX;
        window.realtimeOriginMaxY = maxY;
    }

    /**
     * Convert a simulation coordinate (x,y) into bottom‑left based
     * coordinates using the current origin offsets.  Returns an
     * object with x and y properties.
     */
    function toBL(x, y) {
        return {
            x: x - window.realtimeOriginMinX,
            y: window.realtimeOriginMaxY - y
        };
    }

    /**
     * Establish a realtime streaming session.  Computes the origin
     * offsets, opens a WebSocket to ws://localhost:8765, emits the
     * initial state of all agents and obstacles, then schedules
     * periodic agent updates at ~24 Hz.  If a session is already
     * active this function does nothing.
     */
    window.setupRealtime = function setupRealtime() {
        // If a realtime session is already active, reset it before
        // starting a new one.  This allows repeated calls to
        // setupRealtime() to reopen a WebSocket when the server
        // becomes available after a failed attempt.  Otherwise the
        // previous session would keep realtimeActive=true and block
        // further calls.
        if (window.realtimeActive) {
            if (typeof window.closeRealtime === 'function') {
                window.closeRealtime();
            }
        }
        // Compute coordinate origin from current scene
        computeOrigin();
        // Attempt to open a WebSocket connection.  If this fails, we
        // still proceed so that messages are generated and logged
        // locally.  The socket may remain null, in which case no
        // network communication occurs.
        try {
            socket = new WebSocket('ws://localhost:8765');
        } catch (e) {
            console.error('[realtime] Unable to open WebSocket:', e);
            socket = null;
        }
        // Mark the session as active.  We log and generate messages
        // regardless of whether the WebSocket is available.
        window.realtimeActive = true;

        // Build the initial state message capturing all current
        // agents, fires, grid walls and destinations.  This mirrors
        // the format expected by Blender.  A new 'destination'
        // category is added to the obstacles object so that exits
        // present at the time streaming begins will appear in
        // Blender without requiring the user to recreate them.
        const initMsg = { type: 'initialState', agents: [], obstacles: { fire: [], gridwall: [], destination: [] } };
        // Agents
        if (Array.isArray(window.agents)) {
            for (const a of window.agents) {
                if (a.id == null) continue;
                const bl = toBL(a.x || 0, a.y || 0);
                let yawDeg;
                if (typeof a.angle === 'number') {
                    yawDeg = -(a.angle * 180 / Math.PI);
                } else if (typeof a.vy === 'number' && typeof a.vx === 'number') {
                    yawDeg = Math.atan2(-a.vy, a.vx) * 180 / Math.PI;
                } else {
                    yawDeg = 0;
                }
                initMsg.agents.push({
                    id: a.id,
                    x: bl.x,
                    y: bl.y,
                    z: (typeof a.z === 'number') ? a.z : 0,
                    yaw_deg: yawDeg
                });
            }
        }
        // Fires
        if (Array.isArray(window.fires)) {
            for (const f of window.fires) {
                const bl = toBL(f.x || 0, f.y || 0);
                initMsg.obstacles.fire.push({
                    id: f.id,
                    x: bl.x,
                    y: bl.y,
                    z: 0,
                    radius: (typeof f.radius === 'number') ? f.radius : 10
                });
            }
        }
        // Grid walls
        if (window.gridManager && window.gridManager.gridCellWalls) {
            for (const key of window.gridManager.gridCellWalls) {
                const id = window.gridManager.gridWallIds ? window.gridManager.gridWallIds.get(key) : undefined;
                const parts = key.split(',');
                const gx = parseInt(parts[0], 10);
                const gy = parseInt(parts[1], 10);
                const worldPos = (typeof window.gridManager.gridToWorld === 'function')
                    ? window.gridManager.gridToWorld(gx, gy)
                    : { x: 0, y: 0 };
                const bl = toBL(worldPos.x, worldPos.y);
                initMsg.obstacles.gridwall.push({
                    id: id,
                    x: bl.x,
                    y: bl.y,
                    z: 0,
                    size: window.gridManager.cellSize
                });
            }
        }
        // Destinations
        if (Array.isArray(window.destinations)) {
            for (const d of window.destinations) {
                if (d.id == null) continue;
                const bl = toBL(d.x || 0, d.y || 0);
                initMsg.obstacles.destination.push({
                    id: d.id,
                    x: bl.x,
                    y: bl.y,
                    z: 0,
                    radius: (typeof d.radius === 'number') ? d.radius : 10
                });
            }
        }
        // Log the initial state message immediately
        try {
            appendLogMessage(JSON.stringify(initMsg));
        } catch (_) {
            // ignore logging errors
        }
        // Send the initial state once the WebSocket opens.  We don't
        // send immediately here because the socket may not yet be
        // ready.  Instead, register an onopen handler if a socket
        // exists.  If the connection never opens, this initial
        // message will never be transmitted over the network.
        if (socket) {
            socket.addEventListener('open', () => {
                try {
                    socket.send(JSON.stringify(initMsg));
                } catch (e) {
                    console.error('[realtime] Failed to send initial state:', e);
                }
            });
            // Suppress verbose WebSocket errors.  If the server is not
            // running, the error event will fire.  We provide a
            // concise warning instead of dumping the entire event
            // object to the console.
            socket.addEventListener('error', () => {
                console.warn('[realtime] WebSocket connection error; messages will only be logged locally.');
            });
            socket.addEventListener('close', () => {
                window.realtimeActive = false;
                if (updateInterval) {
                    clearInterval(updateInterval);
                    updateInterval = null;
                }
                socket = null;
            });
        }
        // Track current IDs so that removals can be detected.  These
        // sets mirror the contents of the initial message.  On
        // subsequent updates we will compare against these sets to
        // find agents or obstacles that have disappeared and send
        // corresponding remove events (and log them).
        window.prevAgentIds = new Set(initMsg.agents.map(a => a.id));
        window.prevFireIds = new Set(initMsg.obstacles.fire.map(f => f.id));
        window.prevGridWallIds = new Set(initMsg.obstacles.gridwall.map(g => g.id));
        window.prevDestinationIds = new Set(initMsg.obstacles.destination.map(d => d.id));
        // Schedule periodic agent updates.  Even if the socket is not
        // open, this will produce and log update messages.  When
        // a connection is available, updates will also be sent.
        updateInterval = setInterval(() => {
            if (!window.realtimeActive) return;
            // Build agent update message
            const msg = { type: 'agentUpdate', agents: [] };
            if (Array.isArray(window.agents)) {
                for (const a of window.agents) {
                    if (a.id == null) continue;
                    const bl = toBL(a.x || 0, a.y || 0);
                    let yawDeg;
                    if (typeof a.angle === 'number') {
                        yawDeg = -(a.angle * 180 / Math.PI);
                    } else if (typeof a.vy === 'number' && typeof a.vx === 'number') {
                        yawDeg = Math.atan2(-a.vy, a.vx) * 180 / Math.PI;
                    } else {
                        yawDeg = 0;
                    }
                    msg.agents.push({
                        id: a.id,
                        x: bl.x,
                        y: bl.y,
                        z: (typeof a.z === 'number') ? a.z : 0,
                        yaw_deg: yawDeg
                    });
                }
            }
            // Log the update message
            try {
                appendLogMessage(JSON.stringify(msg));
            } catch (_) {
                // ignore logging errors
            }
            // Send update if socket is open
            if (socket && socket.readyState === WebSocket.OPEN) {
                try {
                    socket.send(JSON.stringify(msg));
                } catch (e) {
                    console.error('[realtime] Failed to send agent update:', e);
                }
            }

            // Detect removed agents
            try {
                const currentIds = new Set();
                if (Array.isArray(window.agents)) {
                    for (const a of window.agents) {
                        if (a.id != null) currentIds.add(a.id);
                    }
                }
                const removedAgents = [];
                for (const id of window.prevAgentIds) {
                    if (!currentIds.has(id)) removedAgents.push(id);
                }
                window.prevAgentIds = currentIds;
                if (removedAgents.length > 0) {
                    const rmMsg = { type: 'removeAgent', agents: removedAgents };
                    try {
                        appendLogMessage(JSON.stringify(rmMsg));
                    } catch (_) {
                        /* ignore logging errors */
                    }
                    if (socket && socket.readyState === WebSocket.OPEN) {
                        try {
                            socket.send(JSON.stringify(rmMsg));
                        } catch (e) {
                            console.error('[realtime] Failed to send removeAgent:', e);
                        }
                    }
                }
            } catch (err) {
                console.error('[realtime] Error detecting removed agents:', err);
            }

            // Detect removed fires
            try {
                const currentFireIds = new Set();
                if (Array.isArray(window.fires)) {
                    for (const f of window.fires) {
                        if (f.id != null) currentFireIds.add(f.id);
                    }
                }
                const removedFires = [];
                for (const fid of window.prevFireIds) {
                    if (!currentFireIds.has(fid)) removedFires.push({ type: 'fire', id: fid });
                }
                window.prevFireIds = currentFireIds;
                if (removedFires.length > 0) {
                    const rmMsg = { type: 'removeObstacle', obstacles: removedFires };
                    try {
                        appendLogMessage(JSON.stringify(rmMsg));
                    } catch (_) {
                        /* ignore logging errors */
                    }
                    if (socket && socket.readyState === WebSocket.OPEN) {
                        try {
                            socket.send(JSON.stringify(rmMsg));
                        } catch (e) {
                            console.error('[realtime] Failed to send removeObstacle (fires):', e);
                        }
                    }
                }
            } catch (err) {
                console.error('[realtime] Error detecting removed fires:', err);
            }

            // Detect removed grid walls
            try {
                const currentWallIds = new Set();
                if (window.gridManager && window.gridManager.gridCellWalls && window.gridManager.gridWallIds) {
                    for (const key of window.gridManager.gridCellWalls) {
                        const id = window.gridManager.gridWallIds.get(key);
                        if (id != null) currentWallIds.add(id);
                    }
                }
                const removedWalls = [];
                for (const gid of window.prevGridWallIds) {
                    if (!currentWallIds.has(gid)) removedWalls.push({ type: 'gridwall', id: gid });
                }
                window.prevGridWallIds = currentWallIds;
                if (removedWalls.length > 0) {
                    const rmMsg = { type: 'removeObstacle', obstacles: removedWalls };
                    try {
                        appendLogMessage(JSON.stringify(rmMsg));
                    } catch (_) {
                        /* ignore logging errors */
                    }
                    if (socket && socket.readyState === WebSocket.OPEN) {
                        try {
                            socket.send(JSON.stringify(rmMsg));
                        } catch (e) {
                            console.error('[realtime] Failed to send removeObstacle (walls):', e);
                        }
                    }
                }
            } catch (err) {
                console.error('[realtime] Error detecting removed walls:', err);
            }

            // Detect removed destinations
            try {
                const currentDestIds = new Set();
                if (Array.isArray(window.destinations)) {
                    for (const d of window.destinations) {
                        if (d.id != null) currentDestIds.add(d.id);
                    }
                }
                const removedDests = [];
                for (const did of window.prevDestinationIds) {
                    if (!currentDestIds.has(did)) removedDests.push({ type: 'destination', id: did });
                }
                window.prevDestinationIds = currentDestIds;
                if (removedDests.length > 0) {
                    const rmMsg = { type: 'removeObstacle', obstacles: removedDests };
                    try {
                        appendLogMessage(JSON.stringify(rmMsg));
                    } catch (_) {
                        /* ignore logging errors */
                    }
                    if (socket && socket.readyState === WebSocket.OPEN) {
                        try {
                            socket.send(JSON.stringify(rmMsg));
                        } catch (e) {
                            console.error('[realtime] Failed to send removeObstacle (destinations):', e);
                        }
                    }
                }
            } catch (err) {
                console.error('[realtime] Error detecting removed destinations:', err);
            }
        }, 1000 / 60);
    };

    /**
     * Send a new obstacle event.  The provided object must have
     * properties type, id, x, y, z and optionally radius or size.
     * Coordinates are automatically transformed into the bottom‑left
     * system.  If realtime streaming is not active this call does
     * nothing.
     *
     * @param {Object} ob
     */
    window.notifyNewObstacle = function notifyNewObstacle(ob) {
        try {
            const bl = toBL(ob.x || 0, ob.y || 0);
            const payload = {
                type: 'newObstacle',
                obstacles: [Object.assign({}, ob, { x: bl.x, y: bl.y })]
            };
            // Normalize the type to lowercase for Blender
            if (typeof ob.type === 'string') {
                payload.obstacles[0].type = ob.type.toLowerCase();
            }
            // Always log the payload so the user can see it, even if
            // the WebSocket is unavailable or the session is inactive.
            try {
                appendLogMessage(JSON.stringify(payload));
            } catch (_) {
                /* ignore logging errors */
            }
            // Only attempt to send if the socket exists and is open.
            if (socket && socket.readyState === WebSocket.OPEN) {
                try {
                    socket.send(JSON.stringify(payload));
                } catch (e) {
                    console.error('[realtime] Failed to send new obstacle:', e);
                }
            }
        } catch (e) {
            console.error('[realtime] Failed to process new obstacle:', e);
        }
    };

    /**
     * Send a remove obstacle event.  The provided object must have
     * properties type and id.  The type is normalised to lowercase
     * before being sent, since Blender expects lowercase obstacle
     * types (e.g. 'gridwall' instead of 'GridWall').  If realtime
     * streaming is not active this call does nothing.
     *
     * @param {Object} ob
     */
    window.notifyRemoveObstacle = function notifyRemoveObstacle(ob) {
        try {
            if (!ob || ob.id == null) return;
            const type = (typeof ob.type === 'string') ? ob.type.toLowerCase() : ob.type;
            const payload = {
                type: 'removeObstacle',
                obstacles: [ { type: type, id: ob.id } ]
            };
            // Always log the payload so the user can see it, even if
            // the WebSocket is unavailable or the session is inactive.
            try {
                appendLogMessage(JSON.stringify(payload));
            } catch (_) {
                /* ignore logging errors */
            }
            if (socket && socket.readyState === WebSocket.OPEN) {
                try {
                    socket.send(JSON.stringify(payload));
                } catch (e) {
                    console.error('[realtime] Failed to send remove obstacle:', e);
                }
            }
        } catch (e) {
            console.error('[realtime] Failed to process remove obstacle:', e);
        }
    };

    /**
     * Close the realtime WebSocket connection and cancel the update
     * interval.  This is called automatically when recording stops
     * but can be invoked manually (e.g. when toggling the Record
     * button off during a simulation run).
     */
    window.closeRealtime = function closeRealtime() {
        // Log the end-of-stream message so it appears in the message log
        try {
            appendLogMessage(JSON.stringify({ type: 'endOfStream' }));
        } catch (_) {
            /* ignore logging errors */
        }
        // Mark session inactive and clear the update timer
        window.realtimeActive = false;
        if (updateInterval) {
            clearInterval(updateInterval);
            updateInterval = null;
        }
        if (socket) {
            // Attempt to notify Blender that the stream has ended
            if (socket.readyState === WebSocket.OPEN) {
                try {
                    socket.send(JSON.stringify({ type: 'endOfStream' }));
                } catch (e) {
                    console.error('[realtime] Failed to send end-of-stream:', e);
                }
            }
            try {
                socket.close();
            } catch (e) {
                console.error('[realtime] Error closing WebSocket:', e);
            }
            socket = null;
        }
    };
})();