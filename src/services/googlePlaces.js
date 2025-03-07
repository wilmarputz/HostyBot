const { Client } = require('@googlemaps/google-maps-services-js');
const axios = require('axios');

class GooglePlacesService {
    constructor() {
        this.client = new Client({});
        this.apiKey = process.env.GOOGLE_PLACES_API_KEY;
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

            // Limit results to top 3 places
            return response.data.results.slice(0, 3).map(place => ({
                name: place.name,
                address: place.formatted_address,
                rating: place.rating || 0,
                userRatingsTotal: place.user_ratings_total || 0,
                types: place.types || [],
                location: place.geometry.location,
                placeId: place.place_id,
                priceLevel: place.price_level,
                openNow: place.opening_hours?.open_now
            }));
        } catch (error) {
            console.error('Error searching places:', error);
            return [];
        }
    }

    async getPlaceDetails(placeId) {
        try {
            const url = `https://maps.googleapis.com/maps/api/place/details/json?place_id=${placeId}&fields=name,formatted_address,formatted_phone_number,website,opening_hours,price_level,rating,reviews&language=pt-BR&key=${this.apiKey}`;
            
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

    // Helper method to get restaurants near a location
    async getNearbyRestaurants(location, radius = 3000, cuisine = null) {
        const query = cuisine ? `${cuisine} restaurants` : 'restaurants';
        return this.searchNearbyPlaces(query, location, radius, 'restaurant');
    }

    // Helper method to get attractions near a location
    async getNearbyAttractions(location, radius = 5000) {
        return this.searchNearbyPlaces('attractions', location, radius, 'tourist_attraction');
    }

    // Helper method to get transportation options
    async getTransportationOptions(location, radius = 3000) {
        try {
            const transportTypes = ['bus_station', 'subway_station', 'train_station', 'taxi_stand'];
            const results = {};
            
            // Extract postal code from location if present
            const postalCodeMatch = location.match(/\b(\d{4}-\d{3}|\d{5}-\d{3}|\d{7}|\d{8})\b/);
            const postalCode = postalCodeMatch ? postalCodeMatch[1] : null;
            
            // Format location with postal code for better geocoding
            const formattedLocation = postalCode 
                ? this.formatLocationWithPostalCode(location, postalCode)
                : location;
            
            // Get coordinates first
            const geocodeUrl = `https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent(formattedLocation)}&key=${this.apiKey}`;
            const geocodeResponse = await axios.get(geocodeUrl);
            
            if (!geocodeResponse.data.results || geocodeResponse.data.results.length === 0) {
                throw new Error(`Could not find coordinates for location: ${formattedLocation}`);
            }

            const { lat, lng } = geocodeResponse.data.results[0].geometry.location;
            
            // Get each transport type
            for (const type of transportTypes) {
                const url = `https://maps.googleapis.com/maps/api/place/nearbysearch/json?location=${lat},${lng}&radius=${radius}&type=${type}&language=pt-BR&key=${this.apiKey}`;
                const response = await axios.get(url);
                
                if (response.data.status === 'OK') {
                    // Limit results to top 3 places for each transport type
                    results[type] = response.data.results.slice(0, 3).map(place => ({
                        name: place.name,
                        address: place.vicinity,
                        location: place.geometry.location,
                        placeId: place.place_id
                    }));
                } else {
                    results[type] = [];
                }
            }
            
            return results;
        } catch (error) {
            console.error('Error getting transportation options:', error);
            return {};
        }
    }
}

module.exports = new GooglePlacesService();