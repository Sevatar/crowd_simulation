        function showAgentsPopup() {
            if (agents.length === 0) {
                return; // No agents to show
            }
            
            // Create popup overlay
            const overlay = document.createElement('div');
            overlay.className = 'popup-overlay';
            
            // Create popup
            const popup = document.createElement('div');
            popup.className = 'agents-popup';
            
            // Add title
            const title = document.createElement('h3');
            title.textContent = 'Agent Details';
            popup.appendChild(title);
            
            // Create table
            const table = document.createElement('table');
            table.className = 'agents-table';
            
            // Add table header
            const thead = document.createElement('thead');
            const headerRow = document.createElement('tr');
            ['Agent', 'Type', 'Speed', 'Location', 'Activity', 'Escape Time'].forEach(headerText => {
                const th = document.createElement('th');
                th.textContent = headerText;
                headerRow.appendChild(th);
            });
            thead.appendChild(headerRow);
            table.appendChild(thead);
            
            // Add table body
            const tbody = document.createElement('tbody');
            table.appendChild(tbody);
            popup.appendChild(table);
            
            // Function to update table content
            const updateTable = () => {
                // Clear existing rows
                tbody.innerHTML = '';
                
                // Add current agent data
                agents.forEach(agent => {
                const row = document.createElement('tr');
                
                    // Symbol column (mini-camera view)
                    const symbolCell = document.createElement('td');
                    const camera = document.createElement('div');
                    camera.className = 'agent-camera';
                    
                    // Create 6x6 grid
                    const grid = document.createElement('div');
                    grid.className = 'camera-grid';
                    
                    // Get agent's grid position
                    const agentGridX = Math.floor(agent.x / gridManager.cellSize);
                    const agentGridY = Math.floor(agent.y / gridManager.cellSize);
                    
                    // Create 6x6 view around agent
                    for (let dy = -3; dy < 3; dy++) {
                        for (let dx = -3; dx < 3; dx++) {
                            const cell = document.createElement('div');
                            cell.className = 'camera-cell';
                            
                            const checkX = agentGridX + dx;
                            const checkY = agentGridY + dy;
                            
                            // Check what's at this position
                            if (dx === 0 && dy === 0) {
                                // Agent position
                                cell.className += ' camera-agent';
                                cell.style.backgroundColor = getAgentColor(agent.type);
                            } else if (checkX >= 0 && checkX < gridManager.width && 
                                     checkY >= 0 && checkY < gridManager.height) {
                                // Check for walls
                                if (gridManager.grid[checkY] && gridManager.grid[checkY][checkX] && 
                                    gridManager.grid[checkY][checkX].blocked) {
                                    cell.style.backgroundColor = '#ffffff';
                                }
                                // Check for fires
                                const fireAtPos = fires.find(f => 
                                    Math.floor(f.x / gridManager.cellSize) === checkX && 
                                    Math.floor(f.y / gridManager.cellSize) === checkY);
                                if (fireAtPos) {
                                    cell.style.backgroundColor = '#ff4444';
                                }
                                // Check for other agents
                                const otherAgent = agents.find(a => a !== agent && 
                                    Math.floor(a.x / gridManager.cellSize) === checkX && 
                                    Math.floor(a.y / gridManager.cellSize) === checkY);
                                if (otherAgent) {
                                    cell.style.backgroundColor = getAgentColor(otherAgent.type);
                                    cell.style.opacity = '0.7';
                                }
                            }
                            
                            grid.appendChild(cell);
                        }
                    }
                    
                    camera.appendChild(grid);
                    symbolCell.appendChild(camera);
                    row.appendChild(symbolCell);
                
                // Type column
                const typeCell = document.createElement('td');
                typeCell.textContent = `Type ${agent.type}`;
                row.appendChild(typeCell);
                
                // Speed column
                const speedCell = document.createElement('td');
                const currentSpeed = Math.sqrt(agent.vx * agent.vx + agent.vy * agent.vy);
                speedCell.textContent = currentSpeed.toFixed(2) + ' m/s';
                row.appendChild(speedCell);
                
                // Location column
                const locationCell = document.createElement('td');
                locationCell.textContent = `(${Math.round(agent.x)}, ${Math.round(agent.y)})`;
                row.appendChild(locationCell);
                
                // Activity column
                const activityCell = document.createElement('td');
                let activity = 'Idle';
                
                if (agent.isDead) {
                    activity = 'Dead';
                } else if (agent.hasEscaped) {
                    activity = 'Escaped';
                } else {
                    // Check if agent is following another agent (Types 3 and 4)
                    if ((agent.type === 3 || agent.type === 4) && agent.followTarget) {
                        activity = 'Following';
                    }
                    // Check if agent is near fires
                    else if (fires.some(fire => {
                        const dist = Math.sqrt((agent.x - fire.x) ** 2 + (agent.y - fire.y) ** 2);
                        return dist < 60; // Within fire avoidance range
                    })) {
                        activity = 'Avoiding danger';
                    }
                    // Check if agent has a path to destination
                    else if (agent.path && agent.path.length > 0) {
                        // Check if destination is the exit
                        if (destinations.length > 0 && agent.path[agent.path.length - 1]) {
                            const lastPoint = agent.path[agent.path.length - 1];
                            // Check if path leads to any destination
                            const isHeadingToExit = destinations.some(dest => {
                                const distToDest = Math.sqrt((lastPoint.x - dest.x) ** 2 + (lastPoint.y - dest.y) ** 2);
                                return distToDest < 50;
                            });
                            if (isHeadingToExit) {
                                activity = 'Heading to exit';
                            } else {
                                activity = 'Navigating past wall';
                            }
                        } else {
                            activity = 'Navigating past wall';
                        }
                    }
                    // Special handling for Type 1 (Random Explorer) agents
                    else if (agent.type === 1) {
                        if (currentSpeed > 0.1) {
                            activity = 'Wandering';
                        } else {
                            activity = 'Wandering';
                        }
                    }
                    // Check if agent is moving but has no clear path
                    else if (currentSpeed > 0.5) {
                        activity = 'Going for exit';
                    }
                    // Check if agent is stuck or stationary
                    else if (currentSpeed < 0.5) {
                        activity = 'Slowed down';
                    }
                }
                
                activityCell.textContent = activity;
                row.appendChild(activityCell);
                
                // Escape time column
                const escapeTimeCell = document.createElement('td');
                if (agent.hasEscaped && agent.escapeTimeDuration !== undefined) {
                    escapeTimeCell.textContent = agent.escapeTimeDuration.toFixed(1) + 's';
                } else {
                    escapeTimeCell.textContent = '-';
                }
                row.appendChild(escapeTimeCell);
                
                tbody.appendChild(row);
            });
        };
            
            // Initial table population
            updateTable();
            
            // Set up real-time updates (update every 100ms for smooth real-time feel)
            const updateInterval = setInterval(updateTable, 100);
            
            // Add to document
            document.body.appendChild(overlay);
            document.body.appendChild(popup);
            
            // Close popup when clicking overlay or pressing escape
            const closePopup = () => {
                clearInterval(updateInterval); // Stop real-time updates
                document.body.removeChild(overlay);
                document.body.removeChild(popup);
            };
            
            overlay.addEventListener('click', closePopup);
            document.addEventListener('keydown', function escapeHandler(e) {
                if (e.key === 'Escape') {
                    closePopup();
                    document.removeEventListener('keydown', escapeHandler);
                }
            });
        }
