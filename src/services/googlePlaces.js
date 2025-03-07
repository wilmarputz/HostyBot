const { Client } = require('@googlemaps/google-maps-services-js');
const axios = require('axios');

class GooglePlacesService {
    constructor() {
        this.client = new Client({});
        this.apiKey = process.env.GOOGLE_PLACES_API_KEY;
    }

    async searchNearbyPlaces(query, location, radius = 5000, type = null) {
        try {
            console.log(`Searching for "${query}" near ${location}`);
            
            // Use direct axios call instead of the client for more control
            const geocodeUrl = `https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent(location)}&key=${this.apiKey}`;
            
            const geocodeResponse = await axios.get(geocodeUrl);
            
            if (!geocodeResponse.data.results || geocodeResponse.data.results.length === 0) {
                console.error('Geocoding failed:', geocodeResponse.data);
                throw new Error(`Could not find coordinates for location: ${location}`);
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

            return response.data.results.map(place => ({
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
            console.error('Error searching places:', error.message);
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
            
            // Get coordinates first
            const geocodeUrl = `https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent(location)}&key=${this.apiKey}`;
            const geocodeResponse = await axios.get(geocodeUrl);
            
            if (!geocodeResponse.data.results || geocodeResponse.data.results.length === 0) {
                throw new Error(`Could not find coordinates for location: ${location}`);
            }

            const { lat, lng } = geocodeResponse.data.results[0].geometry.location;
            
            // Get each transport type
            for (const type of transportTypes) {
                const url = `https://maps.googleapis.com/maps/api/place/nearbysearch/json?location=${lat},${lng}&radius=${radius}&type=${type}&language=pt-BR&key=${this.apiKey}`;
                const response = await axios.get(url);
                
                if (response.data.status === 'OK') {
                    results[type] = response.data.results.map(place => ({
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
            console.error('Error getting transportation options:', error.message);
            return {};
        }
    }
}

module.exports = new GooglePlacesService();