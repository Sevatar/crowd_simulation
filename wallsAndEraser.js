        // Erase parts of walls within eraser radius
        function eraseWallParts(x, y) {
            const newWalls = [];
            let wallsModified = false;
            
            // Also erase doors within eraser radius
            for (let i = doors.length - 1; i >= 0; i--) {
                const door = doors[i];
                const doorCenterX = (door.x1 + door.x2) / 2;
                const doorCenterY = (door.y1 + door.y2) / 2;
                const distanceToDoor = Math.sqrt((x - doorCenterX) ** 2 + (y - doorCenterY) ** 2);
                
                if (distanceToDoor <= eraserRadius) {
                    doors.splice(i, 1);
                }
            }
            
            for (const wall of walls) {
                const distance = distanceToLineSegment(x, y, wall.x1, wall.y1, wall.x2, wall.y2);
                
                if (distance <= eraserRadius) {
                    // Wall intersects with eraser, create a gap
                    wallsModified = true;
                    
                    // Find the closest point on the wall to the eraser center
                    const wallLength = Math.sqrt((wall.x2 - wall.x1) ** 2 + (wall.y2 - wall.y1) ** 2);
                    const wallDirX = (wall.x2 - wall.x1) / wallLength;
                    const wallDirY = (wall.y2 - wall.y1) / wallLength;
                    
                    // Project eraser center onto the wall line
                    const toEraserX = x - wall.x1;
                    const toEraserY = y - wall.y1;
                    const projectionLength = toEraserX * wallDirX + toEraserY * wallDirY;
                    
                    // Clamp projection to wall bounds
                    const clampedProjection = Math.max(0, Math.min(wallLength, projectionLength));
                    
                    // Create gap around the projection point
                    const gapSize = eraserRadius * 1.5;
                    const gapStart = clampedProjection - gapSize / 2;
                    const gapEnd = clampedProjection + gapSize / 2;
                    
                    // Create first wall segment (from start to gap start) if there's room
                    if (gapStart > 10) {
                        const segEndX = wall.x1 + gapStart * wallDirX;
                        const segEndY = wall.y1 + gapStart * wallDirY;
                        newWalls.push(new Wall(wall.x1, wall.y1, segEndX, segEndY));
                    }
                    
                    // Create second wall segment (from gap end to wall end) if there's room
                    if (gapEnd < wallLength - 10) {
                        const segStartX = wall.x1 + gapEnd * wallDirX;
                        const segStartY = wall.y1 + gapEnd * wallDirY;
                        newWalls.push(new Wall(segStartX, segStartY, wall.x2, wall.y2));
                    }
                } else {
                    // Wall doesn't intersect with eraser, keep it unchanged
                    newWalls.push(wall);
                }
            }
            
            if (wallsModified) {
                walls.length = 0;
                walls.push(...newWalls);
                updatePathfinding();
                updateUI();
            }
        }
        
        // Create door parts - same logic as eraser but also creates visual door indicators
        function createDoorParts(x, y) {
            const newWalls = [];
            let wallsModified = false;
            
            for (const wall of walls) {
                const distance = distanceToLineSegment(x, y, wall.x1, wall.y1, wall.x2, wall.y2);
                
                if (distance <= eraserRadius) {
                    // Wall intersects with door tool, create a gap (same as eraser)
                    wallsModified = true;
                    
                    // Find the closest point on the wall to the door center
                    const wallLength = Math.sqrt((wall.x2 - wall.x1) ** 2 + (wall.y2 - wall.y1) ** 2);
                    const wallDirX = (wall.x2 - wall.x1) / wallLength;
                    const wallDirY = (wall.y2 - wall.y1) / wallLength;
                    
                    // Project door center onto the wall line
                    const toDoorX = x - wall.x1;
                    const toDoorY = y - wall.y1;
                    const projectionLength = toDoorX * wallDirX + toDoorY * wallDirY;
                    
                    // Clamp projection to wall bounds
                    const clampedProjection = Math.max(0, Math.min(wallLength, projectionLength));
                    
                    // Create gap around the projection point (larger size for better visibility)
                    const gapSize = eraserRadius * 2.0; // Increased from 1.5 to 2.0
                    const gapStart = clampedProjection - gapSize / 2;
                    const gapEnd = clampedProjection + gapSize / 2;
                    
                    // Create first wall segment (from start to gap start) if there's room
                    if (gapStart > 10) {
                        const segEndX = wall.x1 + gapStart * wallDirX;
                        const segEndY = wall.y1 + gapStart * wallDirY;
                        newWalls.push(new Wall(wall.x1, wall.y1, segEndX, segEndY));
                    }
                    
                    // Create visual door indicator in the gap
                    if (gapEnd > gapStart && gapStart < wallLength && gapEnd > 0) {
                        const doorStartX = wall.x1 + Math.max(0, gapStart) * wallDirX;
                        const doorStartY = wall.y1 + Math.max(0, gapStart) * wallDirY;
                        const doorEndX = wall.x1 + Math.min(wallLength, gapEnd) * wallDirX;
                        const doorEndY = wall.y1 + Math.min(wallLength, gapEnd) * wallDirY;
                        doors.push(new Door(doorStartX, doorStartY, doorEndX, doorEndY));
                    }
                    
                    // Create second wall segment (from gap end to wall end) if there's room
                    if (gapEnd < wallLength - 10) {
                        const segStartX = wall.x1 + gapEnd * wallDirX;
                        const segStartY = wall.y1 + gapEnd * wallDirY;
                        newWalls.push(new Wall(segStartX, segStartY, wall.x2, wall.y2));
                    }
                } else {
                    // Wall doesn't intersect with door tool, keep it unchanged
                    newWalls.push(wall);
                }
            }
            
            if (wallsModified) {
                walls.length = 0;
                walls.push(...newWalls);
                updatePathfinding();
                updateUI();
                render();
            }
        }

        function closestPointOnLineSegment(px, py, x1, y1, x2, y2) {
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
        
        // Utility function to calculate distance from point to line segment
        function distanceToLineSegment(px, py, x1, y1, x2, y2) {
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
