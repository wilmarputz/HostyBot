const DeepseekClient = require('./DeepseekClient');
const PromptBuilder = require('./PromptBuilder');
const QueryPatterns = require('./QueryPatterns');
const googlePlaces = require('../places');

class DeepseekService {
    constructor() {
        this.client = new DeepseekClient();
    }

    async generateResponse(prompt, accommodationInfo, cuisineType = null) {
        try {
            if (!prompt || !accommodationInfo) {
                throw new Error('Missing required parameters');
            }

            const queryTypes = QueryPatterns.getQueryTypes(prompt);
            const location = `${accommodationInfo.street}, ${accommodationInfo.postal_code} ${accommodationInfo.city}, ${accommodationInfo.number}`;

            // Enrich prompt with Google Places data if it's a restaurant or attraction query
            if (queryTypes.includes('restaurant') || queryTypes.includes('attraction')) {
                const searchType = queryTypes.includes('restaurant') ? 'restaurant' : 'tourist_attraction';
                const nearbyPlaces = await googlePlaces.searchNearbyPlaces(
                    location,
                    searchType,
                    cuisineType
                );

                if (nearbyPlaces?.length > 0) {
                    const placesInfo = nearbyPlaces
                        .slice(0, 3)
                        .map(place => `${place.name} (${place.rating}⭐) - ${place.vicinity}`)
                        .join('\n');

                    prompt = `${prompt}\n\nSugestões próximas:\n${placesInfo}`;
                }
            }

            const structuredPrompt = PromptBuilder.buildStructuredPrompt(prompt, accommodationInfo);
            const systemPrompt = PromptBuilder.buildSystemPrompt(accommodationInfo);

            const response = await this.client.generateResponse(structuredPrompt, systemPrompt);
            return response;

        } catch (error) {
            console.error('Error in DeepseekService:', error);
            throw new Error('Failed to generate response');
        }
    }
}

module.exports = DeepseekService;