const axios = require('axios');

/**
 * DeepseekClient - Handles communication with the Deepseek AI API
 * This class is responsible for sending prompts to the Deepseek API and retrieving responses
 */
class DeepseekClient {
    /**
     * Initialize the Deepseek client with API credentials
     * Reads API endpoint and key from environment variables
     */
    constructor() {
        this.apiEndpoint = process.env.DEEPSEEK_API_ENDPOINT;
        this.apiKey = process.env.DEEPSEEK_API_KEY;
    }

    /**
     * Send a prompt to the Deepseek API and get a response
     * @param {string} prompt - The user's query formatted with context
     * @param {string} systemPrompt - Instructions for the AI model
     * @returns {Promise<string>} The AI-generated response text
     * @throws {Error} If the API request fails
     */
    async generateResponse(prompt, systemPrompt) {
        try {
            const response = await axios.post(
                this.apiEndpoint,
                {
                    messages: [
                        { role: 'system', content: systemPrompt },
                        { role: 'user', content: prompt }
                    ],
                    model: 'deepseek-chat',
                    temperature: 0.7,  // Controls randomness: lower is more deterministic
                    max_tokens: 1000,  // Maximum length of generated response
                    stream: false      // Get complete response rather than streaming
                },
                {
                    headers: {
                        'Authorization': `Bearer ${this.apiKey}`,
                        'Content-Type': 'application/json'
                    }
                }
            );

            return response.data.choices[0].message.content;
        } catch (error) {
            console.error('Error generating response:', error);
            throw new Error('Failed to generate response from Deepseek API');
        }
    }
}

module.exports = DeepseekClient;