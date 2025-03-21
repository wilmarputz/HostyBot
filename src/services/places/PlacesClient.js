const { Client } = require('@googlemaps/google-maps-services-js');
const axios = require('axios');

class PlacesClient {
    constructor(apiKey) {
        this.client = new Client({});
        this.apiKey = apiKey;
    }

    async geocodeLocation(location) {
        try {
            const geocodeUrl = `https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent(location)}&key=${this.apiKey}`;
            const response = await axios.get(geocodeUrl);

            if (!response.data.results || response.data.results.length === 0) {
                throw new Error(`Could not find coordinates for location: ${location}`);
            }

            return response.data.results[0].geometry.location;
        } catch (error) {
            console.error('Geocoding failed:', error.message);
            throw error;
        }
    }

    async searchPlaces(lat, lng, radius, query, type = null) {
        try {
            let searchUrl = `https://maps.googleapis.com/maps/api/place/nearbysearch/json?location=${lat},${lng}&radius=${radius}&keyword=${encodeURIComponent(query)}&language=pt-BR&key=${this.apiKey}`;
            
            if (type) {
                searchUrl += `&type=${type}`;
            }
            
            const response = await axios.get(searchUrl);
            
            if (response.data.status !== 'OK') {
                throw new Error(`Places API error: ${response.data.status}`);
            }
            
            return response.data.results;
        } catch (error) {
            console.error('Places search failed:', error.message);
            throw error;
        }
    }

    async getPlaceDetails(placeId) {
        try {
            if (!placeId || typeof placeId !== 'string' || placeId.trim() === '') {
                throw new Error('Invalid place ID');
            }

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
                'takeout',
                'user_ratings_total'
            ].join(',');

            const url = `https://maps.googleapis.com/maps/api/place/details/json?` +
                `place_id=${encodeURIComponent(placeId.trim())}` +
                `&fields=${encodeURIComponent(fields)}` +
                `&language=pt-BR` +
                `&key=${this.apiKey}`;
            
            const response = await axios.get(url);

            if (response.data.status === 'INVALID_REQUEST') {
                throw new Error('Invalid place ID request');
            }

            if (response.data.status !== 'OK') {
                throw new Error(`Place details API error: ${response.data.status}`);
            }

            return response.data.result;
        } catch (error) {
            console.error(`Failed to get details for placeId ${placeId}:`, error.message);
            return null;
        }
    }
}

module.exports = PlacesClient;