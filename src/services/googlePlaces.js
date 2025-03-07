const { Client } = require('@googlemaps/google-maps-services-js');

class GooglePlacesService {
    constructor() {
        this.client = new Client({});
        this.apiKey = process.env.GOOGLE_PLACES_API_KEY;
    }

    async searchNearbyPlaces(query, location, radius = 5000, type = null) {
        try {
            // First try to get the location coordinates
            const geocodeParams = {
                params: {
                    address: location,
                    key: this.apiKey
                }
            };

            const geocodeResponse = await this.client.geocode(geocodeParams);
            
            if (geocodeResponse.data.results.length === 0) {
                throw new Error(`Could not find coordinates for location: ${location}`);
            }

            const { lat, lng } = geocodeResponse.data.results[0].geometry.location;
            
            // Now search for places near that location
            const searchParams = {
                params: {
                    query: query,
                    location: `${lat},${lng}`,
                    radius: radius,
                    key: this.apiKey,
                    language: 'pt-BR'
                }
            };
            
            if (type) {
                searchParams.params.type = type;
            }

            const response = await this.client.textSearch(searchParams);
            
            if (response.data.status !== 'OK') {
                throw new Error(`Places API error: ${response.data.status}`);
            }

            return response.data.results.map(place => ({
                name: place.name,
                address: place.formatted_address,
                rating: place.rating,
                userRatingsTotal: place.user_ratings_total,
                types: place.types,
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
            const response = await this.client.placeDetails({
                params: {
                    place_id: placeId,
                    key: this.apiKey,
                    language: 'pt-BR',
                    fields: ['name', 'formatted_address', 'formatted_phone_number', 'website', 'opening_hours', 'price_level', 'rating', 'reviews']
                }
            });

            if (response.data.status !== 'OK') {
                throw new Error(`Place details API error: ${response.data.status}`);
            }

            return response.data.result;
        } catch (error) {
            console.error('Error getting place details:', error);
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
        const transportTypes = ['bus_station', 'subway_station', 'train_station', 'taxi_stand'];
        const results = {};
        
        for (const type of transportTypes) {
            results[type] = await this.searchNearbyPlaces('', location, radius, type);
        }
        
        return results;
    }
}

module.exports = new GooglePlacesService();