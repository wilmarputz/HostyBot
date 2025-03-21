const axios = require('axios');

class DeepseekClient {
    constructor() {
        this.apiEndpoint = process.env.DEEPSEEK_API_ENDPOINT;
        this.apiKey = process.env.DEEPSEEK_API_KEY;
    }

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
                    temperature: 0.7,
                    max_tokens: 1000,
                    stream: false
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