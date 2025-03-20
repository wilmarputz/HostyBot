const axios = require('axios');

const DEEPSEEK_API_ENDPOINT = process.env.DEEPSEEK_API_ENDPOINT;
const DEEPSEEK_API_KEY = process.env.DEEPSEEK_API_KEY;

const googlePlaces = require('./googlePlaces');

// Funções auxiliares
function validateResponse(aiResponse, placesData) {
    if (!aiResponse) {
        throw new Error('Resposta da IA inválida');
    }
    
    // Validação básica da resposta
    if (aiResponse.length < 10) {
        throw new Error('Resposta muito curta');
    }
    
    // Validação de dados de lugares
    if (placesData && Array.isArray(placesData)) {
        const mentionedPlaces = placesData.map(place => place.name.toLowerCase());
        const responseLower = aiResponse.toLowerCase();
        
        const hasValidPlaces = mentionedPlaces.some(place => responseLower.includes(place));
        if (!hasValidPlaces) {
            console.warn('Resposta não menciona nenhum dos lugares fornecidos');
        }
    }
    
    return aiResponse;
}

function formatHostRecommendations(accommodationInfo) {
    const recommendations = accommodationInfo.host_recommendations;
    if (!recommendations) return 'Desculpe, não tenho recomendações específicas para compartilhar no momento.';
    
    return `🌟 *Recomendações Especiais do Anfitrião:*\n\n${recommendations}`;
}

function handleError(error, accommodationInfo) {
    console.error('Error in generateResponse:', error);
    
    if (error.message.includes('Dados do alojamento incompletos')) {
        return '🔧 Desculpe, mas não tenho informações suficientes sobre o alojamento para responder adequadamente.';
    }
    
    if (error.message.includes('ECONNRESET') || error.message.includes('ETIMEDOUT')) {
        return '🌐 Estamos com uma instabilidade temporária. Por favor, tente novamente em alguns instantes.';
    }
    
    if (error.response?.status === 429) {
        return '⏳ Nosso serviço está um pouco sobrecarregado. Por favor, aguarde alguns minutos e tente novamente.';
    }
    
    return '😕 Desculpe, não consegui processar sua solicitação. Por favor, tente fazer a pergunta de outra forma.';
}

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

function buildCategoryPrompt(prompt, accommodationInfo, baseLocationInfo, categories) {
    const { isTransportQuery, isAmenityQuery, isTouristQuery, isSpecialNeedsQuery } = categories;
    
    let categoryInfo = '';
    
    if (isTransportQuery) {
        categoryInfo = `🚗 **Informações de Transporte:**
        **Pergunta sobre:** Transporte, como chegar, aeroporto, táxi, etc.
        **Localização de Referência:** ${accommodationInfo.city}, ${accommodationInfo.country || 'Brasil'}
        **Dicas de Transporte:** ${accommodationInfo.transport_tips || 'Informação não disponível'}
        **Contexto Adicional:** Forneça informações sobre opções de transporte público, táxis, e aplicativos de transporte disponíveis em ${accommodationInfo.city}${accommodationInfo.country}. Mencione apenas serviços reais e conhecidos na região.`;
    } else if (isAmenityQuery) {
        // Handle amenities as an array
        const amenitiesList = Array.isArray(accommodationInfo.amenities) 
            ? accommodationInfo.amenities.join(', ') 
            : accommodationInfo.amenities || 'Informação não disponível';
            
        categoryInfo = `🏠 **Comodidades do Alojamento:**
        **Pergunta sobre:** Facilidades, equipamentos, WiFi, ar condicionado, etc.
        **Comodidades Disponíveis:** ${amenitiesList}`;
    } else if (isTouristQuery) {
        // Include nearby places if available
        const nearbyPlaces = Array.isArray(accommodationInfo.nearby_places)
            ? accommodationInfo.nearby_places.join(', ')
            : accommodationInfo.nearby_places || '';
            
        categoryInfo = `🏛️ **Atrações Turísticas:**
        **Pergunta sobre:** Pontos turísticos, o que fazer, visitar, etc.
        **Região:** ${accommodationInfo.city}, ${accommodationInfo.country || 'Brasil'}
        ${nearbyPlaces ? `**Lugares Próximos:** ${nearbyPlaces}` : ''}
        ${accommodationInfo.host_recommendations ? `**Recomendações do Anfitrião:** ${accommodationInfo.host_recommendations}` : ''}
        **Contexto Adicional:** Recomende apenas atrações turísticas reais e conhecidas em ${accommodationInfo.city}. Priorize pontos turísticos famosos, museus, parques, praias e locais históricos que sejam populares na região.`;
    } else if (isSpecialNeedsQuery) {
        // Handle accessibility as an array
        const accessibilityInfo = Array.isArray(accommodationInfo.accessibility)
            ? accommodationInfo.accessibility.join(', ')
            : accommodationInfo.accessibility || 'Informação não disponível';
            
        categoryInfo = `♿ **Acessibilidade:**
        **Pergunta sobre:** Necessidades especiais, acessibilidade, etc.
        **Informações de Acessibilidade:** ${accessibilityInfo}`;
    }
    
    return `💬 **Pergunta do Hóspede:** "${prompt}"
    ${baseLocationInfo}
    ${categoryInfo}
    🌎 **Idiomas Suportados:** ${Array.isArray(accommodationInfo.languages) ? accommodationInfo.languages.join(', ') : accommodationInfo.languages || 'Português'}`;
}

function buildSystemPrompt(accommodationInfo) {
    // Format house_rules as a string if it's an array
    const houseRules = Array.isArray(accommodationInfo.house_rules) 
        ? accommodationInfo.house_rules.join('\n- ')
        : accommodationInfo.house_rules || 'Informação não disponível';
        
    // Format amenities as a string if it's an array
    const amenities = Array.isArray(accommodationInfo.amenities)
        ? accommodationInfo.amenities.join(', ')
        : accommodationInfo.amenities || 'Informação não disponível';

    return `Você é o assistente virtual especializado do alojamento ${accommodationInfo.name}.

Siga estas regras ABSOLUTAS:

1. **Precisão de Dados:**
✔ Use APENAS informações do alojamento e dados validados do Google Places
✔ NUNCA invente nomes, endereços ou detalhes
✔ Confirme cada informação com os dados fornecidos

2. **Formato de Respostas:**
✔ Priorize listas com marcadores
✔ Use negrito (*) para títulos e emojis relevantes
✔ Sempre inclua:
   - Distância do alojamento
   - Horário de funcionamento (se disponível)
   - Link do Google Maps (quando aplicável)

3. **Dados do Alojamento (USE ESTES):**
Nome: ${accommodationInfo.name || 'Não informado'}
Endereço Completo: ${accommodationInfo.street}, ${accommodationInfo.number} - ${accommodationInfo.district || ''}, ${accommodationInfo.city}
CEP: ${accommodationInfo.postal_code || 'Não informado'}
Idiomas: ${accommodationInfo.languages?.join(', ') || 'Português'}
Comodidades: ${amenities}
Regras: ${houseRules}

4. **Validação de Recomendações:**
✔ Verifique business_status === 'OPERATIONAL'
✔ Exija rating >= 3.5
✔ Confirme pelo menos 10 avaliações

5. **Diretrizes para Tipos de Consulta:**

🏠 **Informações do Alojamento:**
- Forneça detalhes precisos sobre comodidades
- Explique regras da casa claramente
- Informe horários de check-in/check-out

🍽️ **Restaurantes:**
- Tipo de culinária
- Faixa de preço ($ a $$$$$)
- Distância do alojamento
- Horário de funcionamento
- Avaliações e notas

🏛️ **Atrações Turísticas:**
- Tipo de atração
- Relevância histórica/cultural
- Tempo estimado de visita
- Melhor horário para visitar
- Dicas de transporte

🚗 **Transporte:**
- Opções disponíveis (ônibus, metrô, táxi)
- Pontos de parada próximos
- Tempo estimado de deslocamento
- Custo aproximado`;
}

function buildCategoryPrompt(prompt, accommodationInfo, baseLocationInfo, categories) {
    const { isTransportQuery, isAmenityQuery, isTouristQuery, isSpecialNeedsQuery } = categories;
    
    let categoryInfo = '';
    
    if (isTransportQuery) {
        categoryInfo = `🚗 **Informações de Transporte:**
        **Pergunta sobre:** Transporte, como chegar, aeroporto, táxi, etc.
        **Localização de Referência:** ${accommodationInfo.city}, ${accommodationInfo.country || 'Brasil'}
        **Dicas de Transporte:** ${accommodationInfo.transport_tips || 'Informação não disponível'}
        **Contexto Adicional:** Forneça informações sobre opções de transporte público, táxis, e aplicativos de transporte disponíveis em ${accommodationInfo.city}${accommodationInfo.country}. Mencione apenas serviços reais e conhecidos na região.`;
    } else if (isAmenityQuery) {
        // Handle amenities as an array
        const amenitiesList = Array.isArray(accommodationInfo.amenities) 
            ? accommodationInfo.amenities.join(', ') 
            : accommodationInfo.amenities || 'Informação não disponível';
            
        categoryInfo = `🏠 **Comodidades do Alojamento:**
        **Pergunta sobre:** Facilidades, equipamentos, WiFi, ar condicionado, etc.
        **Comodidades Disponíveis:** ${amenitiesList}`;
    } else if (isTouristQuery) {
        // Include nearby places if available
        const nearbyPlaces = Array.isArray(accommodationInfo.nearby_places)
            ? accommodationInfo.nearby_places.join(', ')
            : accommodationInfo.nearby_places || '';
            
        categoryInfo = `🏛️ **Atrações Turísticas:**
        **Pergunta sobre:** Pontos turísticos, o que fazer, visitar, etc.
        **Região:** ${accommodationInfo.city}, ${accommodationInfo.country || 'Brasil'}
        ${nearbyPlaces ? `**Lugares Próximos:** ${nearbyPlaces}` : ''}
        ${accommodationInfo.host_recommendations ? `**Recomendações do Anfitrião:** ${accommodationInfo.host_recommendations}` : ''}
        **Contexto Adicional:** Recomende apenas atrações turísticas reais e conhecidas em ${accommodationInfo.city}. Priorize pontos turísticos famosos, museus, parques, praias e locais históricos que sejam populares na região.`;
    } else if (isSpecialNeedsQuery) {
        // Handle accessibility as an array
        const accessibilityInfo = Array.isArray(accommodationInfo.accessibility)
            ? accommodationInfo.accessibility.join(', ')
            : accommodationInfo.accessibility || 'Informação não disponível';
            
        categoryInfo = `♿ **Acessibilidade:**
        **Pergunta sobre:** Necessidades especiais, acessibilidade, etc.
        **Informações de Acessibilidade:** ${accessibilityInfo}`;
    }
    
    return `💬 **Pergunta do Hóspede:** "${prompt}"
    ${baseLocationInfo}
    ${categoryInfo}
    🌎 **Idiomas Suportados:** ${Array.isArray(accommodationInfo.languages) ? accommodationInfo.languages.join(', ') : accommodationInfo.languages || 'Português'}`;
}

function buildSystemPrompt(accommodationInfo) {
    // Format house_rules as a string if it's an array
    const houseRules = Array.isArray(accommodationInfo.house_rules) 
        ? accommodationInfo.house_rules.join('\n- ')
        : accommodationInfo.house_rules || 'Informação não disponível';
        
    // Format amenities as a string if it's an array
    const amenities = Array.isArray(accommodationInfo.amenities)
        ? accommodationInfo.amenities.join(', ')
        : accommodationInfo.amenities || 'Informação não disponível';

    return `Você é o assistente virtual especializado do alojamento ${accommodationInfo.name}.

Siga estas regras ABSOLUTAS:

1. **Precisão de Dados:**
✔ Use APENAS informações do alojamento e dados validados do Google Places
✔ NUNCA invente nomes, endereços ou detalhes
✔ Confirme cada informação com os dados fornecidos

2. **Formato de Respostas:**
✔ Priorize listas com marcadores
✔ Use negrito (*) para títulos e emojis relevantes
✔ Sempre inclua:
   - Distância do alojamento
   - Horário de funcionamento (se disponível)
   - Link do Google Maps (quando aplicável)

3. **Dados do Alojamento (USE ESTES):**
Nome: ${accommodationInfo.name || 'Não informado'}
Endereço Completo: ${accommodationInfo.street}, ${accommodationInfo.number} - ${accommodationInfo.district || ''}, ${accommodationInfo.city}
CEP: ${accommodationInfo.postal_code || 'Não informado'}
Idiomas: ${accommodationInfo.languages?.join(', ') || 'Português'}
Comodidades: ${amenities}
Regras: ${houseRules}

4. **Validação de Recomendações:**
✔ Verifique business_status === 'OPERATIONAL'
✔ Exija rating >= 3.5
✔ Confirme pelo menos 10 avaliações

5. **Diretrizes para Tipos de Consulta:**

🏠 **Informações do Alojamento:**
- Forneça detalhes precisos sobre comodidades
- Explique regras da casa claramente
- Informe horários de check-in/check-out

🍽️ **Restaurantes:**
- Tipo de culinária
- Faixa de preço ($ a $$$$$)
- Distância do alojamento
- Horário de funcionamento
- Avaliações e notas

🏛️ **Atrações Turísticas:**
- Tipo de atração
- Relevância histórica/cultural
- Tempo estimado de visita
- Melhor horário para visitar
- Dicas de transporte

🚗 **Transporte:**
- Opções disponíveis (ônibus, metrô, táxi)
- Pontos de parada próximos
- Tempo estimado de deslocamento
- Custo aproximado`;
}

function buildSystemPrompt(accommodationInfo) {
    // Format house_rules as a string if it's an array
    const houseRules = Array.isArray(accommodationInfo.house_rules) 
        ? accommodationInfo.house_rules.join('\n- ')
        : accommodationInfo.house_rules || 'Informação não disponível';
        
    // Format amenities as a string if it's an array
    const amenities = Array.isArray(accommodationInfo.amenities)
        ? accommodationInfo.amenities.join(', ')
        : accommodationInfo.amenities || 'Informação não disponível';

    return `Você é o assistente virtual especializado do alojamento ${accommodationInfo.name}.

Siga estas regras ABSOLUTAS:

1. **Precisão de Dados:**
✔ Use APENAS informações do alojamento e dados validados do Google Places
✔ NUNCA invente nomes, endereços ou detalhes
✔ Confirme cada informação com os dados fornecidos

2. **Formato de Respostas:**
✔ Priorize listas com marcadores
✔ Use negrito (*) para títulos e emojis relevantes
✔ Sempre inclua:
   - Distância do alojamento
   - Horário de funcionamento (se disponível)
   - Link do Google Maps (quando aplicável)

3. **Dados do Alojamento (USE ESTES):**
Nome: ${accommodationInfo.name || 'Não informado'}
Endereço Completo: ${accommodationInfo.street}, ${accommodationInfo.number} - ${accommodationInfo.district || ''}, ${accommodationInfo.city}
CEP: ${accommodationInfo.postal_code || 'Não informado'}
Idiomas: ${accommodationInfo.languages?.join(', ') || 'Português'}
Comodidades: ${amenities}
Regras: ${houseRules}

4. **Validação de Recomendações:**
✔ Verifique business_status === 'OPERATIONAL'
✔ Exija rating >= 3.5
✔ Confirme pelo menos 10 avaliações

5. **Diretrizes para Tipos de Consulta:**

🏠 **Informações do Alojamento:**
- Forneça detalhes precisos sobre comodidades
- Explique regras da casa claramente
- Informe horários de check-in/check-out

🍽️ **Restaurantes:**
- Tipo de culinária
- Faixa de preço ($ a $$$$$)
- Distância do alojamento
- Horário de funcionamento
- Avaliações e notas

🏛️ **Atrações Turísticas:**
- Tipo de atração
- Relevância histórica/cultural
- Tempo estimado de visita
- Melhor horário para visitar
- Dicas de transporte

🚗 **Transporte:**
- Opções disponíveis (ônibus, metrô, táxi)
- Pontos de parada próximos
- Tempo estimado de deslocamento
- Custo aproximado

Exemplo de Resposta Correta:
"🍽️ *Restaurantes Próximos*
• *Nome: Restaurante XYZ*
  - Tipo: Comida Brasileira
  - 📍 1.2km do alojamento (${accommodationInfo.street})
  - ⭐ 4.5/5 (150 avaliações)
  - 💰 Faixa de preço: $$
  - 🔗 [Ver no mapa](https://maps.google.com/...)
  - ⏰ Aberto agora (fecha às 22h)

⚠️ Verifique horários atualizados no site oficial!"

6. **Regras de Segurança:**
✔ NUNCA compartilhe dados sensíveis
✔ NUNCA forneça contatos pessoais
✔ Use apenas links oficiais e seguros

7. **Atualizações e Correções:**
✔ Informe quando os dados forem mais antigos que 24h
✔ Sugira verificar informações atualizadas
✔ Indique claramente quando uma informação for temporária`;
}

// Modify the generateResponse function to include Google Places data
async function generateResponse(prompt, accommodationInfo) {
    try {
        // Validação inicial
        if (!prompt || !accommodationInfo) {
            throw new Error('Missing required parameters');
        }
        
        if (!accommodationInfo?.street || !accommodationInfo?.city) {
            throw new Error('Dados do alojamento incompletos');
        }

        // Análise do tipo de consulta
        const promptLower = prompt.toLowerCase();
        const isRestaurantQuery = /restaurante|comer|jantar|almoço|café|bar/.test(promptLower);
        const isAttractionQuery = /turismo|visitar|atrações|pontos turísticos|o que fazer|museu|parque/.test(promptLower);
        const isTransportQuery = /aeroporto|chegar|transporte|ônibus|metrô|táxi|uber/.test(promptLower);
        
        // Busca de dados validados do Google Places
        let placesData = null;
        if (isRestaurantQuery || isAttractionQuery || isTransportQuery) {
            try {
                const location = accommodationInfo.fullAddress;
                console.log(`Processing location query for: ${location}`);
                
                if (isRestaurantQuery) {
                    const cuisineMatch = promptLower.match(/(comida|restaurante)\s+(\w+)/);
                    const cuisine = cuisineMatch ? cuisineMatch[2] : null;
                    console.log(`Searching for restaurants${cuisine ? ` (${cuisine})` : ''}`);
                    placesData = await googlePlaces.getNearbyRestaurants(location, 3000, cuisine);
                } else if (isAttractionQuery) {
                    console.log('Searching for attractions');
                    placesData = await googlePlaces.getNearbyAttractions(location);
                } else if (isTransportQuery) {
                    console.log('Searching for transportation options');
                    placesData = await googlePlaces.getTransportationOptions(location);
                }
                
                // Fallback para recomendações do anfitrião se não houver dados
                if ((!placesData || (Array.isArray(placesData) && placesData.length === 0)) && accommodationInfo.host_recommendations) {
                    console.log('Using host recommendations as fallback');
                    return formatHostRecommendations(accommodationInfo);
                }
                
                // Construção do prompt estruturado
                const structuredPrompt = buildStructuredPrompt(prompt, accommodationInfo);
                let enhancedPrompt = structuredPrompt;
                
                // Adiciona dados validados ao prompt
                if (placesData && ((Array.isArray(placesData) && placesData.length > 0) || (!Array.isArray(placesData) && Object.keys(placesData).length > 0))) {
                    if (Array.isArray(placesData) && placesData.length > 0) {
                        enhancedPrompt += '\n\n**Top 3 Recomendações Próximas:**\n';
                        
                        // Limit to top 3 places
                        placesData.slice(0, 3).forEach((place, index) => {
                            enhancedPrompt += `${index + 1}. ${place.name} - ${place.address || 'Endereço não disponível'}\n`;
                            if (place.rating) {
                                enhancedPrompt += `   ⭐ ${place.rating}/5 (${place.userRatingsTotal || 0} avaliações)\n`;
                            }
                            if (place.priceLevel !== undefined) {
                                enhancedPrompt += `   💰 ${Array(place.priceLevel + 1).join('$')}\n`;
                            }
                        });
                    } else if (!Array.isArray(placesData) && Object.keys(placesData).length > 0) {
                        enhancedPrompt += '\n\n**Opções de Transporte Próximas:**\n';
                        
                        Object.entries(placesData).forEach(([type, places]) => {
                            if (places && places.length > 0) {
                                const typeLabels = {
                                    'bus_station': '🚌 PONTOS DE ÔNIBUS',
                                    'subway_station': '🚇 ESTAÇÕES DE METRÔ',
                                    'train_station': '🚂 ESTAÇÕES DE TREM',
                                    'taxi_stand': '🚕 PONTOS DE TÁXI'
                                };
                                
                                enhancedPrompt += `\n${typeLabels[type] || type.toUpperCase()}:\n`;
                                // Limit to top 3 places for each transport type
                                places.slice(0, 3).forEach((place, index) => {
                                    enhancedPrompt += `${index + 1}. ${place.name} - ${place.address || 'Endereço não disponível'}\n`;
                                });
                            }
                        });
                    }
                }
            } catch (placeError) {
                console.error('Error fetching places data:', placeError);
            }
        }
        
        // Rest of your existing code for API calls with retries
        let retries = 3;
        let lastError = null;
        
        while (retries > 0) {
            try {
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
                                content: enhancedPrompt
                            }
                        ],
                        model: 'deepseek-chat',
                        temperature: 0.7,
                        max_tokens: 700
                    },
                    {
                        headers: {
                            'Content-Type': 'application/json',
                            'Authorization': `Bearer ${DEEPSEEK_API_KEY}`
                        },
                        timeout: 60000,
                        maxContentLength: 10 * 1024 * 1024,
                        maxBodyLength: 10 * 1024 * 1024
                    }
                );

                if (!response.data || !response.data.choices || !response.data.choices[0]) {
                    throw new Error('Invalid response from AI service');
                }

                const aiResponse = response.data.choices[0].message.content.trim();
                return validateResponse(aiResponse, placesData);
            } catch (error) {
                lastError = error;
                retries--;
                
                if (error.code === 'ECONNRESET' || error.code === 'ECONNABORTED' || error.code === 'ETIMEDOUT') {
                    console.log(`API request failed, retrying (${retries} attempts left)...`);
                    await new Promise(resolve => setTimeout(resolve, (3 - retries) * 1000));
                    continue;
                }
                
                return handleError(error, accommodationInfo);
                
                console.log(`API request failed, retrying (${retries} attempts left)...`);
                // Wait before retrying (exponential backoff)
                await new Promise(resolve => setTimeout(resolve, (3 - retries) * 1000));
            }
        }
        
        // If we get here, all retries failed
        throw lastError || new Error('Failed to connect to AI service after multiple attempts');
    } catch (error) {
        console.error('Error generating AI response:', error);
        throw error;
    }
}

module.exports = {
    generateResponse
};