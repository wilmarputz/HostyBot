const { Client } = require('@googlemaps/google-maps-services-js');
const axios = require('axios');

class GooglePlacesService {
    constructor() {
        this.client = new Client({});
        this.apiKey = process.env.GOOGLE_PLACES_API_KEY;
        // Add cache for search results
        this.cache = new Map();
        this.cacheDuration = 10 * 60 * 1000; // 10 minutes
    }

    /**
     * Detects postal code type (Brazilian or Portuguese)
     * @param {string} postalCode - The postal code to check
     * @returns {string} - 'BR' for Brazilian, 'PT' for Portuguese, or null if invalid
     */
    detectPostalCodeType(postalCode) {
        if (!postalCode) return null;
        
        // Remove any non-digit characters
        const cleanPostalCode = postalCode.replace(/\D/g, '');
        
        // Brazilian postal code: 8 digits (CEP)
        if (/^\d{8}$/.test(cleanPostalCode)) {
            return 'BR';
        }
        
        // Portuguese postal code: 7 digits (Código Postal)
        if (/^\d{7}$/.test(cleanPostalCode)) {
            return 'PT';
        }
        
        // Portuguese postal code with hyphen: 4 digits + hyphen + 3 digits
        if (/^\d{4}-\d{3}$/.test(postalCode)) {
            return 'PT';
        }
        
        return null;
    }

    /**
     * Format location string with emphasis on postal code for better geocoding
     * @param {string} location - The full address
     * @param {string} postalCode - The postal code
     * @returns {string} - Formatted location string
     */
    formatLocationWithPostalCode(location, postalCode) {
        if (!postalCode) return location;
        
        const cleanPostalCode = postalCode.replace(/\D/g, '');
        const postalCodeType = this.detectPostalCodeType(postalCode);
        
        if (postalCodeType === 'BR') {
            // Format: XXXXX-XXX for Brazilian postal codes
            const formattedPostalCode = `${cleanPostalCode.substring(0, 5)}-${cleanPostalCode.substring(5)}`;
            return `${formattedPostalCode}, ${location}`;
        } else if (postalCodeType === 'PT') {
            // Format: XXXX-XXX for Portuguese postal codes
            const formattedPostalCode = cleanPostalCode.length === 7 
                ? `${cleanPostalCode.substring(0, 4)}-${cleanPostalCode.substring(4)}`
                : postalCode;
            return `${formattedPostalCode}, ${location}`;
        }
        
        return location;
    }

    async searchNearbyPlaces(query, location, radius = 5000, type = null) {
        try {
            // Add search ranking parameters
            const rankByParams = {
                rating: true,           // Consider place rating
                userRatingsTotal: true, // Consider number of ratings
                prominence: true        // Consider place prominence
            };

            // Clean and enhance the search query
            const enhancedQuery = this.enhanceSearchQuery(query, type);
            
            // Get cached results if available
            const cacheKey = `${enhancedQuery}-${location}-${radius}-${type}`;
            const cachedResults = this.getCachedResults(cacheKey);
            if (cachedResults) return cachedResults;

            // Extract postal code from location if present
            const postalCodeMatch = location.match(/\b(\d{4}-\d{3}|\d{5}-\d{3}|\d{7}|\d{8})\b/);
            const postalCode = postalCodeMatch ? postalCodeMatch[1] : null;
            
            // Format location with postal code for better geocoding
            const formattedLocation = postalCode 
                ? this.formatLocationWithPostalCode(location, postalCode)
                : location;
                
            console.log(`Searching for "${query}" near ${formattedLocation}`);
            
            // Use direct axios call instead of the client for more control
            const geocodeUrl = `https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent(formattedLocation)}&key=${this.apiKey}`;
            
            const geocodeResponse = await axios.get(geocodeUrl);
            
            if (!geocodeResponse.data.results || geocodeResponse.data.results.length === 0) {
                console.error('Geocoding failed:', geocodeResponse.data);
                throw new Error(`Could not find coordinates for location: ${formattedLocation}`);
            }

            const { lat, lng } = geocodeResponse.data.results[0].geometry.location;
            console.log(`Found coordinates: ${lat}, ${lng}`);
            
            // Build search URL with rankBy=distance
            let searchUrl = `https://maps.googleapis.com/maps/api/place/nearbysearch/json?location=${lat},${lng}&rankby=distance&keyword=${encodeURIComponent(query)}&language=pt-BR&key=${this.apiKey}`;
            
            if (type) {
                searchUrl += `&type=${type}`;
            }
            
            let response = await axios.get(searchUrl);
            
            // Implement fallback if no results found
            if (response.data.results.length === 0 && type) {
                // Try again without type restriction
                searchUrl = `https://maps.googleapis.com/maps/api/place/nearbysearch/json?location=${lat},${lng}&rankby=distance&keyword=${encodeURIComponent(query)}&language=pt-BR&key=${this.apiKey}`;
                response = await axios.get(searchUrl);
            }
            
            if (response.data.status !== 'OK') {
                console.error('Places API error:', response.data);
                throw new Error(`Places API error: ${response.data.status}`);
            }

            // Calculate distances and filter results within radius
            const results = response.data.results
                .filter(place => {
                    const distance = this.calculateDistance(
                        lat,
                        lng,
                        place.geometry.location.lat,
                        place.geometry.location.lng
                    );
                    return distance <= radius;
                })
                .map(place => ({
                name: place.name,
                address: place.formatted_address,
                rating: place.rating || 0,
                userRatingsTotal: place.user_ratings_total || 0,
                types: place.types || [],
                location: place.geometry.location,
                placeId: place.place_id,
                priceLevel: place.price_level,
                openNow: place.opening_hours?.open_now,
                photos: place.photos?.map(photo => photo.photo_reference) || [],
                relevanceScore: this.calculateRelevanceScore(place, query, lat, lng)
            }));

            // Sort results by relevance score
            const sortedResults = this.sortByRelevance(results);

            // Cache the results
            this.cacheResults(cacheKey, sortedResults);

            return sortedResults;
        } catch (error) {
            console.error('Error searching places:', error.message);
            return [];
        }
    }

    // New helper methods for enhanced search functionality
    enhanceSearchQuery(query, type) {
        // Remove special characters and normalize spaces
        let enhancedQuery = query.trim().toLowerCase()
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '');

        // Add type-specific keywords
        if (type === 'restaurant') {
            enhancedQuery += ' restaurante comida';
        } else if (type === 'tourist_attraction') {
            enhancedQuery += ' ponto turístico atração';
        }

        return enhancedQuery;
    }

    calculateRelevanceScore(place, query, originLat, originLng) {
        let score = 0;
        
        // Distance score (0-15 points) - Increased weight for distance
        if (place.geometry && place.geometry.location && originLat && originLng) {
            const distance = this.calculateDistance(
                originLat,
                originLng,
                place.geometry.location.lat,
                place.geometry.location.lng
            );
            
            if (distance <= 500) { // Within 500m
                score += 15;
            } else if (distance <= 1000) { // Within 1km
                score += 12;
            } else if (distance <= 2000) { // Within 2km
                score += 9;
            } else if (distance <= 3000) { // Within 3km
                score += 6;
            } else if (distance <= 4000) { // Within 4km
                score += 3;
            }
        }
    
        // Open now bonus (5 points) - Higher priority for open restaurants
        if (place.opening_hours?.open_now) {
            score += 5;
        }
    
        // Rating score (0-4 points) - Adjusted weight
        if (place.rating) {
            if (place.rating >= 4.5) score += 4;
            else if (place.rating >= 4.0) score += 3;
            else if (place.rating >= 3.5) score += 2;
            else if (place.rating >= 3.0) score += 1;
        }
        
        // Number of ratings weight (0-3 points) - Adjusted for reliability
        const ratingCount = place.user_ratings_total || 0;
        if (ratingCount >= 1000) score += 3;
        else if (ratingCount >= 500) score += 2;
        else if (ratingCount >= 100) score += 1;
        
        // Name relevance (3 points) - Maintained weight for exact matches
        if (query && place.name) {
            const normalizedQuery = query.toLowerCase().trim();
            const normalizedName = place.name.toLowerCase().trim();
            if (normalizedName === normalizedQuery) {
                score += 3;
            } else if (normalizedName.includes(normalizedQuery)) {
                score += 2;
            }
        }
    
        return score;
    }

    sortByRelevance(results) {
        return results.sort((a, b) => b.relevanceScore - a.relevanceScore);
    }

    calculateDistance(lat1, lon1, lat2, lon2) {
        const R = 6371e3; // Earth's radius in meters
        const φ1 = lat1 * Math.PI/180;
        const φ2 = lat2 * Math.PI/180;
        const Δφ = (lat2-lat1) * Math.PI/180;
        const Δλ = (lon2-lon1) * Math.PI/180;

        const a = Math.sin(Δφ/2) * Math.sin(Δφ/2) +
                Math.cos(φ1) * Math.cos(φ2) *
                Math.sin(Δλ/2) * Math.sin(Δλ/2);
        const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));

        return R * c; // Distance in meters
    }

    getCachedResults(key) {
        const cached = this.cache.get(key);
        if (cached && Date.now() - cached.timestamp < this.cacheDuration) {
            return cached.data;
        }
        return null;
    }

    async getNearbyRestaurants(location, radius = 3000, cuisine = null) {
        try {
            let query = 'restaurante';
            let type = 'restaurant';
            
            // If cuisine is specified, use it to refine the search
            if (cuisine) {
                // Map cuisine types to appropriate search terms
                const cuisineMap = {
                    'brasileira': 'restaurante brasileiro comida brasileira feijoada churrascaria',
                    'italiana': 'restaurante italiano pizza pasta',
                    'japonesa': 'restaurante japonês sushi',
                    'chinesa': 'restaurante chinês comida chinesa',
                    'indiana': 'restaurante indiano comida indiana',
                    'mexicana': 'restaurante mexicano comida mexicana',
                    'portuguesa': 'restaurante português comida portuguesa',
                    'vegetariana': 'restaurante vegetariano vegano',
                    'açaí': 'açaí açaí bowl'
                };
                
                query = cuisineMap[cuisine.toLowerCase()] || `restaurante ${cuisine}`;
            }

            console.log(`Searching for restaurants with query: ${query}`);
            
            // Extract coordinates from location if it's a string
            let originLat, originLng;
            if (typeof location === 'string') {
                // Get coordinates from the location string
                const geocodeUrl = `https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent(location)}&key=${this.apiKey}`;
                const geocodeResponse = await axios.get(geocodeUrl);
                
                if (geocodeResponse.data.results && geocodeResponse.data.results.length > 0) {
                    const { lat, lng } = geocodeResponse.data.results[0].geometry.location;
                    originLat = lat;
                    originLng = lng;
                } else {
                    throw new Error(`Could not geocode location: ${location}`);
                }
            } else if (location && location.lat && location.lng) {
                // Location is already an object with coordinates
                originLat = location.lat;
                originLng = location.lng;
            } else {
                throw new Error('Invalid location format');
            }
            
            const results = await this.searchNearbyPlaces(query, location, radius, type);
            
            // Get detailed information for each place
            const detailedResults = await Promise.all(
                results.slice(0, 10).map(async place => {
                    try {
                        const details = await this.getPlaceDetails(place.placeId);
                        return {
                            name: place.name,
                            address: details?.formatted_address || place.address || 'Endereço não disponível',
                            rating: place.rating || 0,
                            userRatingsTotal: place.userRatingsTotal || 0,
                            priceLevel: details?.price_level || place.priceLevel,
                            openNow: details?.current_opening_hours?.open_now || place.openNow,
                            phoneNumber: details?.formatted_phone_number,
                            website: details?.website,
                            types: place.types,
                            relevanceScore: place.relevanceScore || 0
                        };
                    } catch (error) {
                        console.error(`Error getting details for place ${place.name}:`, error);
                        return place; // Return the original place if details fetch fails
                    }
                })
            );
    
            // Additional filtering for cuisine type if specified
            let filteredResults = detailedResults;
            if (cuisine) {
                // Create a regex pattern for the cuisine keywords
                const cuisineKeywords = cuisine.toLowerCase().split(/\s+/);
                const cuisinePattern = new RegExp(cuisineKeywords.join('|'), 'i');
                
                // Filter results that match the cuisine in name or types
                const strictlyFilteredResults = detailedResults.filter(place => {
                    const nameMatch = cuisinePattern.test(place.name.toLowerCase());
                    const typesMatch = place.types && place.types.some(type => 
                        cuisinePattern.test(type.replace(/_/g, ' '))
                    );
                    return nameMatch || typesMatch;
                });
                
                // If filtering removed too many results, use a more lenient approach
                if (strictlyFilteredResults.length >= 2) {
                    filteredResults = strictlyFilteredResults;
                } else {
                    console.log('Too few results after strict cuisine filtering, using original results');
                }
            }

            return this.sortByRelevance(filteredResults);
        } catch (error) {
            console.error('Error getting nearby restaurants:', error);
            // Return empty array instead of throwing to prevent cascading errors
            return [];
        }
    }

    async getNearbyAttractions(location, radius = 5000) {
        try {
            const results = await this.searchNearbyPlaces('pontos turísticos', location, radius, 'tourist_attraction');
            
            return results.map(place => ({
                name: place.name,
                address: place.formatted_address || 'Endereço não disponível',
                rating: place.rating || 0,
                userRatingsTotal: place.user_ratings_total || 0,
                types: place.types,
                location: place.geometry.location,
                placeId: place.place_id,
                photos: place.photos?.map(photo => photo.photo_reference) || []
            }));
        } catch (error) {
            console.error('Error getting nearby attractions:', error);
            throw error;
        }
    }

    async getPlaceDetails(placeId) {
        try {
            const detailsUrl = `https://maps.googleapis.com/maps/api/place/details/json?place_id=${placeId}&fields=formatted_address,formatted_phone_number,website,current_opening_hours,delivery,dine_in,takeout&language=pt-BR&key=${this.apiKey}`;
            
            const response = await axios.get(detailsUrl);
            
            if (response.data.status !== 'OK') {
                console.error('Place Details API error:', response.data);
                return null;
            }
            
            return response.data.result;
        } catch (error) {
            console.error('Error getting place details:', error);
            return null;
        }
    }

    async getTransportationOptions(location, radius = 3000) {
        try {
            const transportTypes = ['bus_station', 'subway_station', 'train_station', 'taxi_stand'];
            const results = {};
            
            for (const type of transportTypes) {
                const places = await this.searchNearbyPlaces(
                    type.replace('_', ' '),
                    location,
                    radius,
                    type
                );
                
                results[type] = places.map(place => ({
                    name: place.name,
                    address: place.formatted_address || 'Endereço não disponível',
                    location: place.geometry.location,
                    placeId: place.place_id
                }));
            }
            
            return results;
        } catch (error) {
            console.error('Error getting transportation options:', error);
            throw error;
        }
    }

    cacheResults(key, data) {
        this.cache.set(key, {
            data,
            timestamp: Date.now()
        });
    }

    // Enhance getPlaceDetails to include more information
    async getPlaceDetails(placeId) {
        try {
            const fields = [
                'name',
                'formatted_address',
                'formatted_phone_number',
                'website',
                'opening_hours',
                'price_level',
                'rating',
                'reviews',
                'photos',
                'editorial_summary',
                'current_opening_hours',
                'business_status',
                'wheelchair_accessible_entrance',
                'serves_vegetarian_food',
                'serves_wine',
                'serves_beer',
                'delivery',
                'dine_in',
                'takeout'
            ].join(',');

            const url = `https://maps.googleapis.com/maps/api/place/details/json?` +
                `place_id=${placeId}` +
                `&fields=${fields}` +
                `&language=pt-BR` +
                `&key=${this.apiKey}`;
            
            const response = await axios.get(url);

            if (response.data.status !== 'OK') {
                throw new Error(`Place details API error: ${response.data.status}`);
            }

            return response.data.result;
        } catch (error) {
            console.error('Error getting place details:', error.message);
            return null;
        }
    }
}

module.exports = new GooglePlacesService();
