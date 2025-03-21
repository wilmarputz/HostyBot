class SearchManager {
    constructor() {
        this.cache = new Map();
        this.cacheDuration = 10 * 60 * 1000; // 10 minutes
    }

    /**
     * Get cached results for a search query
     * @param {string} cacheKey - The cache key
     * @returns {Array|null} - Cached results or null if not found/expired
     */
    getCachedResults(cacheKey) {
        const cached = this.cache.get(cacheKey);
        if (!cached) return null;

        const now = Date.now();
        if (now - cached.timestamp > this.cacheDuration) {
            this.cache.delete(cacheKey);
            return null;
        }

        return cached.results;
    }

    /**
     * Cache search results
     * @param {string} cacheKey - The cache key
     * @param {Array} results - The results to cache
     */
    cacheResults(cacheKey, results) {
        this.cache.set(cacheKey, {
            timestamp: Date.now(),
            results
        });
    }

    /**
     * Calculate relevance score for a place
     * @param {Object} place - The place object
     * @param {string} query - The search query
     * @param {number} userLat - User's latitude
     * @param {number} userLng - User's longitude
     * @returns {number} - The calculated relevance score
     */
    calculateRelevanceScore(place, query, userLat, userLng) {
        const weights = {
            rating: 0.3,
            distance: 0.2,
            userRatings: 0.2,
            nameMatch: 0.2,
            priceLevel: 0.1
        };

        let score = 0;

        // Rating score (0-5)
        if (place.rating) {
            score += (place.rating / 5) * weights.rating;
        }

        // Distance score (inverse of distance, normalized)
        if (place.geometry?.location) {
            const distance = this.calculateDistance(
                userLat,
                userLng,
                place.geometry.location.lat,
                place.geometry.location.lng
            );
            score += (1 - Math.min(distance / 5000, 1)) * weights.distance;
        }

        // User ratings count score (logarithmic scale)
        if (place.user_ratings_total) {
            const normalizedRatings = Math.min(Math.log10(place.user_ratings_total) / 3, 1);
            score += normalizedRatings * weights.userRatings;
        }

        // Name match score
        const normalizedName = place.name.toLowerCase();
        const normalizedQuery = query.toLowerCase();
        if (normalizedName.includes(normalizedQuery)) {
            score += weights.nameMatch;
        }

        // Price level score (inverse, as lower prices are often preferred)
        if (typeof place.price_level === 'number') {
            score += ((5 - place.price_level) / 4) * weights.priceLevel;
        }

        return score;
    }

    /**
     * Calculate distance between two points using Haversine formula
     * @param {number} lat1 - First latitude
     * @param {number} lon1 - First longitude
     * @param {number} lat2 - Second latitude
     * @param {number} lon2 - Second longitude
     * @returns {number} - Distance in kilometers
     */
    calculateDistance(lat1, lon1, lat2, lon2) {
        const R = 6371; // Earth's radius in kilometers
        const dLat = this.toRad(lat2 - lat1);
        const dLon = this.toRad(lon2 - lon1);
        const a =
            Math.sin(dLat / 2) * Math.sin(dLat / 2) +
            Math.cos(this.toRad(lat1)) *
            Math.cos(this.toRad(lat2)) *
            Math.sin(dLon / 2) *
            Math.sin(dLon / 2);
        const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
        return R * c;
    }

    /**
     * Convert degrees to radians
     * @param {number} degrees - Angle in degrees
     * @returns {number} - Angle in radians
     */
    toRad(degrees) {
        return degrees * Math.PI / 180;
    }

    /**
     * Sort results by relevance score
     * @param {Array} results - Array of place results
     * @returns {Array} - Sorted results
     */
    sortByRelevance(results) {
        return results.sort((a, b) => {
            const scoreA = a.relevanceScore || 0;
            const scoreB = b.relevanceScore || 0;
            return scoreB - scoreA;
        });
    }
}

module.exports = SearchManager;