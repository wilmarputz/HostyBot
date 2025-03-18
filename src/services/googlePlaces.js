const { Client } = require('@googlemaps/google-maps-services-js');
const axios = require('axios');

class GooglePlacesService {
    constructor() {
        this.client = new Client({});
        this.apiKey = process.env.GOOGLE_PLACES_API_KEY;
        // Add cache for search results
        this.cache = new Map();
        this.cacheDuration = 30 * 60 * 1000; // 30 minutes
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
            
            // Build search URL
            let searchUrl = `https://maps.googleapis.com/maps/api/place/textsearch/json?query=${encodeURIComponent(query)}&location=${lat},${lng}&radius=${radius}&language=pt-BR&key=${this.apiKey}`;
            
            if (type) {
                searchUrl += `&type=${type}`;
            }
            
            const response = await axios.get(searchUrl);
            
            if (response.data.status !== 'OK') {
                console.error('Places API error:', response.data);
                throw new Error(`Places API error: ${response.data.status}`);
            }

            // Enhanced result processing
            const results = response.data.results.map(place => ({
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
                relevanceScore: this.calculateRelevanceScore(place, query)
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

    calculateRelevanceScore(place, query) {
        let score = 0;
        
        // Rating score (0-5 points)
        score += place.rating || 0;
        
        // Number of ratings weight (0-2 points)
        score += Math.min(place.user_ratings_total / 1000, 2);
        
        // Name relevance (0-3 points)
        if (place.name.toLowerCase().includes(query.toLowerCase())) {
            score += 3;
        }
        
        // Open now bonus (2 points)
        if (place.opening_hours?.open_now) {
            score += 2;
        }

        return score;
    }

    sortByRelevance(results) {
        return results.sort((a, b) => b.relevanceScore - a.relevanceScore);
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
            const query = cuisine ? `restaurante ${cuisine}` : 'restaurante';
            const results = await this.searchNearbyPlaces(query, location, radius, 'restaurant');
            
            return results.map(place => ({
                name: place.name,
                address: place.formatted_address || 'Endereço não disponível',
                rating: place.rating || 0,
                userRatingsTotal: place.user_ratings_total || 0,
                priceLevel: place.price_level,
                types: place.types,
                location: place.geometry.location,
                placeId: place.place_id,
                openNow: place.opening_hours?.open_now,
                photos: place.photos?.map(photo => photo.photo_reference) || []
            }));
        } catch (error) {
            console.error('Error getting nearby restaurants:', error);
            throw error;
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
