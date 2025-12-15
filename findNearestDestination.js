// Helper function to find nearest destination to a given position
function findNearestDestination(x, y) {
    if (destinations.length === 0) return null;
    
    let nearestDest = null;
    let nearestDistance = Infinity;
    
    for (const dest of destinations) {
        const dx = dest.x - x;
        const dy = dest.y - y;
        const distance = Math.sqrt(dx * dx + dy * dy);
        
        if (distance < nearestDistance) {
            nearestDistance = distance;
            nearestDest = dest;
        }
    }
    
    return nearestDest;
};