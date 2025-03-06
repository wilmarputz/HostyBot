const axios = require('axios');

const DEEPSEEK_API_ENDPOINT = process.env.DEEPSEEK_API_ENDPOINT;
const DEEPSEEK_API_KEY = process.env.DEEPSEEK_API_KEY;

function buildStructuredPrompt(prompt, accommodationInfo) {
    const promptLower = prompt.toLowerCase();
    
    const isTransportQuery = /aeroporto|chegar|transporte|ônibus|metrô|táxi|uber/.test(promptLower);
    const isAmenityQuery = /wifi|ar condicionado|piscina|equipamento|disponível|comodidade/.test(promptLower);
    const isTouristQuery = /turismo|visitar|atrações|pontos turísticos|o que fazer/.test(promptLower);
    const isSpecialNeedsQuery = /acessibilidade|cadeirante|deficiência|necessidades especiais/.test(promptLower);

    const baseLocationInfo = `📍 **Endereço do Alojamento:**  
    **Rua:** ${accommodationInfo.street}, ${accommodationInfo.postal_code} ${accommodationInfo.city}, ${accommodationInfo.number}  
    **Bairro:** ${accommodationInfo.district || accommodationInfo.city}  
    **Cidade:** ${accommodationInfo.city}`;

    if (isTransportQuery || isAmenityQuery || isTouristQuery || isSpecialNeedsQuery) {
        return buildCategoryPrompt(prompt, accommodationInfo, baseLocationInfo, {
            isTransportQuery,
            isAmenityQuery,
            isTouristQuery,
            isSpecialNeedsQuery
        });
    }

    return `💬 **Pergunta do Hóspede:** "${prompt}"  
    ${baseLocationInfo}  
    🌎 **Idiomas Suportados:** ${accommodationInfo.languages?.join(', ') || 'Português'}`;
}

async function generateResponse(prompt, accommodationInfo) {
    try {
        if (!prompt || !accommodationInfo) {
            throw new Error('Missing required parameters');
        }

        const structuredPrompt = buildStructuredPrompt(prompt, accommodationInfo);
        const response = await axios.post(
            DEEPSEEK_API_ENDPOINT,
            {
                messages: [
                    {
                        role: 'system',
                        content: buildSystemPrompt(accommodationInfo)
                    },
                    {
                        role: 'user',
                        content: structuredPrompt
                    }
                ],
                model: 'deepseek-chat',
                temperature: 0.7,
                max_tokens: 700
            },
            {
                headers: {
                    'Authorization': `Bearer ${DEEPSEEK_API_KEY}`,
                    'Content-Type': 'application/json'
                },
                timeout: 25000
            }
        );

        return response.data.choices[0].message.content.trim();
    } catch (error) {
        console.error('Deepseek API error:', error);
        throw error;
    }
}

module.exports = {
    generateResponse
};