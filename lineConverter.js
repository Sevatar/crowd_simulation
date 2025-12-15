        // Line Detection Functions
        function detectLinesFromImage() {
            const fileInput = document.getElementById('imageUpload');
            const progressDiv = document.getElementById('detectionProgress');
            
            if (!fileInput.files[0]) {
                progressDiv.textContent = 'Please select an image first';
                return;
            }
            
            progressDiv.textContent = 'Processing image...';
            
            const file = fileInput.files[0];
            const reader = new FileReader();
            
            reader.onload = function(e) {
                const img = new Image();
                img.onload = function() {
                    processImageForLines(img, progressDiv);
                };
                img.src = e.target.result;
            };
            
            reader.readAsDataURL(file);
        }
        
        function processImageForLines(img, progressDiv) {
            progressDiv.textContent = 'Preprocessing image for 1920x1080 aspect ratio...';
            
            // Preprocess image to 1920x1080 aspect ratio
            const preprocessedData = preprocessImageAspectRatio(img);
            
            progressDiv.textContent = 'Converting to grayscale...';
            
            // Convert to grayscale
            const grayData = convertToGrayscale(preprocessedData.imageData);
            
            progressDiv.textContent = 'Detecting edges...';
            
            // Apply edge detection
            const edges = sobelEdgeDetection(grayData, preprocessedData.width, preprocessedData.height);
            
            progressDiv.textContent = 'Detecting lines...';
            
            // Detect lines
            const lines = detectLines(edges, preprocessedData.width, preprocessedData.height);
            
            progressDiv.textContent = 'Filtering and deduplicating lines...';
            
            // Filter lines (remove edges and text)
            const filteredLines = filterLines(lines, preprocessedData.width, preprocessedData.height);
            
            // Deduplicate overlapping lines
            const deduplicatedLines = deduplicateLines(filteredLines);
            
            progressDiv.textContent = 'Creating walls...';
            
            // Convert to simulation coordinates and create walls
            createWallsFromLines(deduplicatedLines, preprocessedData.width, preprocessedData.height);
            
            progressDiv.textContent = `Detected ${deduplicatedLines.length} lines and created walls`;
            
            // Update display
            render();
            updateUI();
        }
        
        function preprocessImageAspectRatio(img) {
            const targetAspectRatio = 1920 / 1080; // 16:9
            const imgAspectRatio = img.width / img.height;
            
            let canvasWidth, canvasHeight;
            let offsetX = 0, offsetY = 0;
            let drawWidth = img.width, drawHeight = img.height;
            
            if (imgAspectRatio > targetAspectRatio) {
                // Image is wider than target - add height padding
                canvasWidth = img.width;
                canvasHeight = Math.round(img.width / targetAspectRatio);
                offsetY = Math.round((canvasHeight - img.height) / 2);
            } else if (imgAspectRatio < targetAspectRatio) {
                // Image is taller than target - add width padding
                canvasHeight = img.height;
                canvasWidth = Math.round(img.height * targetAspectRatio);
                offsetX = Math.round((canvasWidth - img.width) / 2);
            } else {
                // Image already has correct aspect ratio
                canvasWidth = img.width;
                canvasHeight = img.height;
            }
            
            // Create canvas for preprocessing
            const preprocessCanvas = document.createElement('canvas');
            preprocessCanvas.width = canvasWidth;
            preprocessCanvas.height = canvasHeight;
            const preprocessCtx = preprocessCanvas.getContext('2d');
            
            // Fill with white background
            preprocessCtx.fillStyle = 'white';
            preprocessCtx.fillRect(0, 0, canvasWidth, canvasHeight);
            
            // Draw original image centered
            preprocessCtx.drawImage(img, offsetX, offsetY, drawWidth, drawHeight);
            
            // Get image data
            const imageData = preprocessCtx.getImageData(0, 0, canvasWidth, canvasHeight);
            
            return {
                imageData: imageData,
                width: canvasWidth,
                height: canvasHeight,
                originalOffsetX: offsetX,
                originalOffsetY: offsetY
            };
        }
        
        function convertToGrayscale(imageData) {
            const data = imageData.data;
            const grayData = new Uint8Array(data.length / 4);
            
            for (let i = 0; i < data.length; i += 4) {
                const gray = Math.round(0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]);
                grayData[i / 4] = gray;
            }
            
            return grayData;
        }
        
        function sobelEdgeDetection(grayData, width, height) {
            const edges = new Uint8Array(width * height);
            const sobelX = [-1, 0, 1, -2, 0, 2, -1, 0, 1];
            const sobelY = [-1, -2, -1, 0, 0, 0, 1, 2, 1];
            
            // First pass: Calculate gradients
            const gradients = new Float32Array(width * height);
            let maxGradient = 0;
            
            for (let y = 1; y < height - 1; y++) {
                for (let x = 1; x < width - 1; x++) {
                    let gx = 0, gy = 0;
                    
                    for (let ky = -1; ky <= 1; ky++) {
                        for (let kx = -1; kx <= 1; kx++) {
                            const pixel = grayData[(y + ky) * width + (x + kx)];
                            const kernelIndex = (ky + 1) * 3 + (kx + 1);
                            gx += pixel * sobelX[kernelIndex];
                            gy += pixel * sobelY[kernelIndex];
                        }
                    }
                    
                    const magnitude = Math.sqrt(gx * gx + gy * gy);
                    gradients[y * width + x] = magnitude;
                    maxGradient = Math.max(maxGradient, magnitude);
                }
            }
            
            // Second pass: Apply adaptive threshold and non-maximum suppression
            const threshold = Math.max(20, maxGradient * 0.1); // Adaptive threshold
            
            for (let y = 1; y < height - 1; y++) {
                for (let x = 1; x < width - 1; x++) {
                    const current = gradients[y * width + x];
                    
                    if (current > threshold) {
                        // Check if this is a local maximum (non-maximum suppression)
                        const neighbors = [
                            gradients[(y-1) * width + (x-1)],
                            gradients[(y-1) * width + x],
                            gradients[(y-1) * width + (x+1)],
                            gradients[y * width + (x-1)],
                            gradients[y * width + (x+1)],
                            gradients[(y+1) * width + (x-1)],
                            gradients[(y+1) * width + x],
                            gradients[(y+1) * width + (x+1)]
                        ];
                        
                        const isLocalMax = neighbors.every(neighbor => current >= neighbor);
                        edges[y * width + x] = isLocalMax ? 255 : 0;
                    } else {
                        edges[y * width + x] = 0;
                    }
                }
            }
            
            // Third pass: Apply morphological operations to connect broken edges
            return morphologicalClose(edges, width, height);
        }
        
        function morphologicalClose(edges, width, height) {
            // Dilation followed by erosion to close small gaps
            const dilated = new Uint8Array(width * height);
            const kernel = [
                [0, 1, 0],
                [1, 1, 1],
                [0, 1, 0]
            ];
            
            // Dilation
            for (let y = 1; y < height - 1; y++) {
                for (let x = 1; x < width - 1; x++) {
                    let maxVal = 0;
                    for (let ky = -1; ky <= 1; ky++) {
                        for (let kx = -1; kx <= 1; kx++) {
                            if (kernel[ky + 1][kx + 1] === 1) {
                                maxVal = Math.max(maxVal, edges[(y + ky) * width + (x + kx)]);
                            }
                        }
                    }
                    dilated[y * width + x] = maxVal;
                }
            }
            
            // Erosion
            const result = new Uint8Array(width * height);
            for (let y = 1; y < height - 1; y++) {
                for (let x = 1; x < width - 1; x++) {
                    let minVal = 255;
                    for (let ky = -1; ky <= 1; ky++) {
                        for (let kx = -1; kx <= 1; kx++) {
                            if (kernel[ky + 1][kx + 1] === 1) {
                                minVal = Math.min(minVal, dilated[(y + ky) * width + (x + kx)]);
                            }
                        }
                    }
                    result[y * width + x] = minVal;
                }
            }
            
            return result;
        }
        
        function detectLines(edges, width, height) {
            const lines = [];
            const minLineLength = 30;
            const maxLineGap = 10;
            
            // Use a more robust line detection approach
            // First, find all edge pixels
            const edgePixels = [];
            for (let y = 0; y < height; y++) {
                for (let x = 0; x < width; x++) {
                    if (edges[y * width + x] === 255) {
                        edgePixels.push({ x, y });
                    }
                }
            }
            
            // Group nearby edge pixels into line segments
            const visited = new Set();
            
            for (const pixel of edgePixels) {
                if (visited.has(`${pixel.x},${pixel.y}`)) continue;
                
                const lineSegment = growLineSegment(edges, width, height, pixel.x, pixel.y, visited, maxLineGap);
                
                if (lineSegment && lineSegment.length >= minLineLength) {
                    lines.push(lineSegment);
                }
            }
            
            return lines;
        }
        
        function growLineSegment(edges, width, height, startX, startY, visited, maxGap) {
            const segment = [{ x: startX, y: startY }];
            visited.add(`${startX},${startY}`);
            
            // Try to grow the segment in different directions
            const directions = [
                { dx: 1, dy: 0 },   // right
                { dx: -1, dy: 0 },  // left
                { dx: 0, dy: 1 },   // down
                { dx: 0, dy: -1 },  // up
                { dx: 1, dy: 1 },   // diagonal down-right
                { dx: -1, dy: -1 }, // diagonal up-left
                { dx: 1, dy: -1 },  // diagonal up-right
                { dx: -1, dy: 1 }   // diagonal down-left
            ];
            
            for (const dir of directions) {
                let x = startX + dir.dx;
                let y = startY + dir.dy;
                let gapCount = 0;
                const directionSegment = [];
                
                while (x >= 0 && x < width && y >= 0 && y < height && gapCount <= maxGap) {
                    if (edges[y * width + x] === 255 && !visited.has(`${x},${y}`)) {
                        directionSegment.push({ x, y });
                        visited.add(`${x},${y}`);
                        gapCount = 0;
                    } else if (edges[y * width + x] === 0) {
                        gapCount++;
                    }
                    
                    x += dir.dx;
                    y += dir.dy;
                }
                
                // Add the direction segment to the main segment
                if (directionSegment.length > 0) {
                    if (dir.dx < 0 || dir.dy < 0) {
                        // Prepend for negative directions
                        segment.unshift(...directionSegment.reverse());
                    } else {
                        // Append for positive directions
                        segment.push(...directionSegment);
                    }
                }
            }
            
            if (segment.length < 2) return null;
            
            // Calculate the line endpoints and length
            const start = segment[0];
            const end = segment[segment.length - 1];
            const length = Math.sqrt(Math.pow(end.x - start.x, 2) + Math.pow(end.y - start.y, 2));
            
            return {
                start: start,
                end: end,
                length: length
            };
        }
        
        function filterLines(lines, imageWidth, imageHeight) {
            const edgeMargin = parseInt(document.getElementById('edgeMargin').value);
            
            return lines.filter(line => {
                // Filter out lines too close to image edges
                if (line.start.x < edgeMargin || line.start.x > imageWidth - edgeMargin ||
                    line.start.y < edgeMargin || line.start.y > imageHeight - edgeMargin ||
                    line.end.x < edgeMargin || line.end.x > imageWidth - edgeMargin ||
                    line.end.y < edgeMargin || line.end.y > imageHeight - edgeMargin) {
                    return false;
                }
                
                // Filter out very short lines (likely text)
                if (line.length < 30) {
                    return false;
                }
                
                return true;
            });
        }
        
        function deduplicateLines(lines) {
            const deduplicatedLines = [];
            const mergeThreshold = 15; // Distance threshold for merging lines
            const angleThreshold = 10; // Angle threshold in degrees
            
            for (const line of lines) {
                let merged = false;
                
                for (let i = 0; i < deduplicatedLines.length; i++) {
                    const existingLine = deduplicatedLines[i];
                    
                    // Check if lines are similar enough to merge
                    if (shouldMergeLines(line, existingLine, mergeThreshold, angleThreshold)) {
                        // Merge the lines by extending the existing line
                        deduplicatedLines[i] = mergeLines(line, existingLine);
                        merged = true;
                        break;
                    }
                }
                
                if (!merged) {
                    deduplicatedLines.push(line);
                }
            }
            
            return deduplicatedLines;
        }
        
        function shouldMergeLines(line1, line2, distanceThreshold, angleThreshold) {
            // Calculate angles of both lines
            const angle1 = Math.atan2(line1.end.y - line1.start.y, line1.end.x - line1.start.x) * 180 / Math.PI;
            const angle2 = Math.atan2(line2.end.y - line2.start.y, line2.end.x - line2.start.x) * 180 / Math.PI;
            
            // Normalize angles to [0, 180]
            const normalizedAngle1 = Math.abs(angle1) > 90 ? Math.abs(angle1) - 180 : Math.abs(angle1);
            const normalizedAngle2 = Math.abs(angle2) > 90 ? Math.abs(angle2) - 180 : Math.abs(angle2);
            
            const angleDiff = Math.abs(normalizedAngle1 - normalizedAngle2);
            
            // Check if angles are similar
            if (angleDiff > angleThreshold && angleDiff < (180 - angleThreshold)) {
                return false;
            }
            
            // Check if lines are close enough
            const minDistance = Math.min(
                distancePointToLine(line1.start, line2),
                distancePointToLine(line1.end, line2),
                distancePointToLine(line2.start, line1),
                distancePointToLine(line2.end, line1)
            );
            
            return minDistance < distanceThreshold;
        }
        
        function distancePointToLine(point, line) {
            const A = line.end.x - line.start.x;
            const B = line.end.y - line.start.y;
            const C = point.x - line.start.x;
            const D = point.y - line.start.y;
            
            const dot = A * C + B * D;
            const lenSq = A * A + B * B;
            
            if (lenSq === 0) return Math.sqrt(C * C + D * D);
            
            const param = dot / lenSq;
            
            let xx, yy;
            if (param < 0) {
                xx = line.start.x;
                yy = line.start.y;
            } else if (param > 1) {
                xx = line.end.x;
                yy = line.end.y;
            } else {
                xx = line.start.x + param * A;
                yy = line.start.y + param * B;
            }
            
            const dx = point.x - xx;
            const dy = point.y - yy;
            return Math.sqrt(dx * dx + dy * dy);
        }
        
        function mergeLines(line1, line2) {
            // Find the extreme points to create the merged line
            const allPoints = [line1.start, line1.end, line2.start, line2.end];
            
            // Calculate the line direction
            const dx1 = line1.end.x - line1.start.x;
            const dy1 = line1.end.y - line1.start.y;
            const dx2 = line2.end.x - line2.start.x;
            const dy2 = line2.end.y - line2.start.y;
            
            // Use the longer line's direction
            const useDirection1 = line1.length >= line2.length;
            const dx = useDirection1 ? dx1 : dx2;
            const dy = useDirection1 ? dy1 : dy2;
            
            // Project all points onto the line direction and find extremes
            let minProj = Infinity, maxProj = -Infinity;
            let minPoint = null, maxPoint = null;
            
            for (const point of allPoints) {
                const proj = point.x * dx + point.y * dy;
                if (proj < minProj) {
                    minProj = proj;
                    minPoint = point;
                }
                if (proj > maxProj) {
                    maxProj = proj;
                    maxPoint = point;
                }
            }
            
            const mergedLength = Math.sqrt(
                Math.pow(maxPoint.x - minPoint.x, 2) + 
                Math.pow(maxPoint.y - minPoint.y, 2)
            );
            
            return {
                start: minPoint,
                end: maxPoint,
                length: mergedLength
            };
        }
        
        function createWallsFromLines(lines, imageWidth, imageHeight) {
            // Get simulation canvas dimensions
            const simulationCanvas = document.getElementById('simulationCanvas');
            const canvasWidth = simulationCanvas.width;
            const canvasHeight = simulationCanvas.height;
            
            // Calculate scaling factors
            const scaleX = canvasWidth / imageWidth;
            const scaleY = canvasHeight / imageHeight;
            
            lines.forEach(line => {
                // Scale coordinates to simulation canvas
                const startX = Math.round(line.start.x * scaleX);
                const startY = Math.round(line.start.y * scaleY);
                const endX = Math.round(line.end.x * scaleX);
                const endY = Math.round(line.end.y * scaleY);
                
                // Create proper Wall object using the Wall class
                const wall = new Wall(startX, startY, endX, endY);
                walls.push(wall);
            });
            
            // Reinitialize pathfinding with new walls
            initializePathfinding();
        }
        
        // Event listeners for line detection
        document.getElementById('detectLinesBtn').addEventListener('click', detectLinesFromImage);
        
        document.getElementById('edgeMargin').addEventListener('input', (e) => {
            document.getElementById('edgeMarginValue').textContent = e.target.value;
        });