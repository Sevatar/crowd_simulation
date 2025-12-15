        // Calculate congestion for each grid cell
        function calculateCongestion() {
            if (!gridManager) return;
            
            // Reset all congestion values
            for (let y = 0; y < gridManager.rows; y++) {
                for (let x = 0; x < gridManager.cols; x++) {
                    gridManager.grid[y][x].congestion = 0;
                }

// Clear congestion values across the entire grid
function clearCongestion() {
    if (!gridManager) return;
    for (let y = 0; y < gridManager.rows; y++) {
        for (let x = 0; x < gridManager.cols; x++) {
            gridManager.grid[y][x].congestion = 0;
        }
    }
}
            }
            
            // Calculate congestion based on nearby agents and their speeds
            for (let y = 0; y < gridManager.rows; y++) {
                for (let x = 0; x < gridManager.cols; x++) {
                    const cellCenterX = (x + 0.5) * gridSize;
                    const cellCenterY = (y + 0.5) * gridSize;
                    
                    let localDensity = 0;
                    let avgSpeed = 0;
                    let agentCount = 0;
                    let nearbyTileAgentCount = 0;
                    const influenceRadius = gridSize * 2; // Check within 2 grid cells
                    
                    // Count agents in nearby tiles (most deciding factor)
                    const tileRadius = 2; // Check 2 tiles in each direction
                    for (let dy = -tileRadius; dy <= tileRadius; dy++) {
                        for (let dx = -tileRadius; dx <= tileRadius; dx++) {
                            const checkX = x + dx;
                            const checkY = y + dy;
                            
                            if (checkX >= 0 && checkX < gridManager.cols && 
                                checkY >= 0 && checkY < gridManager.rows) {
                                
                                // Count agents in this tile
                                for (const agent of agents) {
                                    if (agent.isDead || agent.hasEscaped) continue;
                                    
                                    const agentTileX = Math.floor(agent.x / gridSize);
                                    const agentTileY = Math.floor(agent.y / gridSize);
                                    
                                    if (agentTileX === checkX && agentTileY === checkY) {
                                        // Weight by distance from center tile
                                        const tileDistance = Math.sqrt(dx * dx + dy * dy);
                                        const weight = Math.max(0, 1 - tileDistance / tileRadius);
                                        nearbyTileAgentCount += weight;
                                    }
                                }
                            }
                        }
                    }
                    
                    // Count agents within influence radius
                    for (const agent of agents) {
                        if (agent.isDead || agent.hasEscaped) continue;
                        
                        const distance = Math.sqrt(
                            (agent.x - cellCenterX) ** 2 + 
                            (agent.y - cellCenterY) ** 2
                        );
                        
                        if (distance <= influenceRadius) {
                            // Weight by inverse distance (closer agents have more influence)
                            const weight = Math.max(0, 1 - distance / influenceRadius);
                            localDensity += weight;
                            
                            // Calculate agent speed
                            const speed = Math.sqrt(agent.vx ** 2 + agent.vy ** 2);
                            avgSpeed += speed * weight;
                            agentCount += weight;
                        }
                    }
                    
                    if (agentCount > 0 || nearbyTileAgentCount > 0) {
                        if (agentCount > 0) {
                            avgSpeed /= agentCount;
                        }
                        
                        // Nearby tile agent count is the most deciding factor
                        // Normalize nearby tile agent count (assume max 8 agents in nearby tiles)
                        const normalizedTileCount = Math.min(nearbyTileAgentCount / 8, 1);
                        
                        // Normalize speed (assume max speed of 100 pixels/second)
                        const normalizedSpeed = Math.min(avgSpeed / 100, 1);
                        
                        // Congestion primarily based on nearby tile agent count, with speed as secondary factor
                        // Formula: nearby_agents_factor * 0.8 + speed_factor * 0.2
                        const speedFactor = agentCount > 0 ? (1 - normalizedSpeed * 0.7) : 1;
                        gridManager.grid[y][x].congestion = normalizedTileCount * 0.8 + speedFactor * 0.2;
                    }
                }
            }
        }