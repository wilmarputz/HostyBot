const PlacesClient = require('./PlacesClient');
const LocationFormatter = require('./LocationFormatter');
const CuisineDetector = require('./CuisineDetector');
const SearchManager = require('./SearchManager');

class PlacesService {
    constructor() {
        this.apiKey = process.env.GOOGLE_PLACES_API_KEY;
        this.client = new PlacesClient(this.apiKey);
        this.locationFormatter = new LocationFormatter();
        this.cuisineDetector = new CuisineDetector();
        this.searchManager = new SearchManager();
    }

    async searchNearbyPlaces(query, location, radius = 5000, type = null) {
        try {
            // Enhance search query with cuisine detection
            const { enhancedQuery, type: detectedType } = this.cuisineDetector.enhanceSearchQuery(query);
            const searchType = type || detectedType;

            // Format location
            const formattedLocation = this.locationFormatter.formatLocation(location);

            // Check cache
            const cacheKey = `${enhancedQuery}-${formattedLocation}-${radius}-${searchType}`;
            const cachedResults = this.searchManager.getCachedResults(cacheKey);
            if (cachedResults) return cachedResults;

            // Geocode location
            const { lat, lng } = await this.client.geocodeLocation(formattedLocation);

            // Search places
            const results = await this.client.searchPlaces(lat, lng, radius, enhancedQuery, searchType);

            // Calculate relevance scores and sort results
            const processedResults = results.map(place => ({
                ...place,
                relevanceScore: this.searchManager.calculateRelevanceScore(place, query, lat, lng)
            }));

            const sortedResults = this.searchManager.sortByRelevance(processedResults);

            // Cache results
            this.searchManager.cacheResults(cacheKey, sortedResults);

            return sortedResults;
        } catch (error) {
            console.error('Error searching places:', error.message);
            return [];
        }
    }

    async getNearbyRestaurants(location, radius = 3000, cuisine = null) {
        try {
            const query = cuisine ? `${cuisine} restaurante` : 'restaurante';
            
            console.log(`\n=== Restaurant Search Details ===`);
            console.log(`Query: "${query}"`);
            console.log(`Location: ${location}`);
            console.log(`Radius: ${radius}m`);
            console.log(`Cuisine Type: ${cuisine || 'Any'}\n`);
            
            const results = await this.searchNearbyPlaces(query, location, radius, 'restaurant');
            
            console.log('\n=== Found Restaurants ===');
            results.forEach((place, index) => {
                console.log(`\n[Restaurant ${index + 1}]`);
                console.log(`Name: ${place.name}`);
                console.log(`Address: ${place.address || 'Not available'}`);
                console.log(`Rating: ${place.rating || 'No rating'} (${place.userRatingsTotal || 0} reviews)`);
                console.log(`Price Level: ${place.priceLevel || 'Not available'}`);
                console.log(`Types: ${place.types?.join(', ') || 'Not available'}`);
                console.log(`Open Now: ${place.openNow ? 'Yes' : 'No'}`);
                console.log(`Place ID: ${place.placeId}`);
                console.log(`Relevance Score: ${place.relevanceScore?.toFixed(2) || 'Not calculated'}`);
            });
    
            const detailedResults = await Promise.all(
                results.map(async place => {
                    try {
                        const details = await this.client.getPlaceDetails(place.placeId);
                        
                        console.log(`\n=== Detailed Info for ${place.name} ===`);
                        console.log(`Phone: ${details?.formatted_phone_number || 'Not available'}`);
                        console.log(`Website: ${details?.website || 'Not available'}`);
                        console.log(`Business Status: ${details?.business_status || 'Not available'}`);
                        console.log(`Serves Vegetarian: ${details?.serves_vegetarian_food ? 'Yes' : 'No'}`);
                        console.log(`Delivery Available: ${details?.delivery ? 'Yes' : 'No'}`);
                        console.log(`Dine-in Available: ${details?.dine_in ? 'Yes' : 'No'}`);
                        console.log(`Takeout Available: ${details?.takeout ? 'Yes' : 'No'}`);
                        
                        return {
                            name: place.name,
                            address: details?.formatted_address || place.address || 'Endereço não disponível',
                            rating: place.rating || 0,
                            userRatingsTotal: place.userRatingsTotal || 0,
                            priceLevel: details?.price_level || place.priceLevel || 2,
                            openNow: details?.opening_hours?.open_now || place.openNow,
                            phoneNumber: details?.formatted_phone_number,
                            website: details?.website,
                            photos: place.photos || [],
                            businessStatus: details?.business_status,
                            servesVegetarian: details?.serves_vegetarian_food,
                            delivery: details?.delivery,
                            dineIn: details?.dine_in,
                            takeout: details?.takeout
                        };
                    } catch (error) {
                        console.warn(`\nWarning: Failed to get details for ${place.name}`);
                        console.warn(`Error: ${error.message}`);
                        return {
                            name: place.name,
                            address: place.address || 'Endereço não disponível',
                            rating: place.rating || 0,
                            userRatingsTotal: place.userRatingsTotal || 0,
                            priceLevel: place.priceLevel || 2,
                            openNow: place.openNow,
                            photos: place.photos || []
                        };
                    }
                })
            );
    
            console.log('\n=== Search Summary ===');
            console.log(`Total restaurants found: ${results.length}`);
            console.log(`Successfully fetched details: ${detailedResults.filter(Boolean).length}`);
            
            return this.searchManager.sortByRelevance(detailedResults.filter(Boolean));
        } catch (error) {
            console.error('\n=== Search Error ===');
            console.error('Error getting nearby restaurants:', error);
            throw error;
        }
    }
}

module.exports = PlacesService;