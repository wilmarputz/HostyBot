const axios = require('axios');

const DEEPSEEK_API_ENDPOINT = process.env.DEEPSEEK_API_ENDPOINT;
const DEEPSEEK_API_KEY = process.env.DEEPSEEK_API_KEY;

const googlePlaces = require('./googlePlaces');

function buildStructuredPrompt(prompt, accommodationInfo) {
    const promptLower = prompt.toLowerCase();
    
    const isTransportQuery = /aeroporto|chegar|transporte|ônibus|metrô|táxi|uber/.test(promptLower);
    const isAmenityQuery = /wifi|ar condicionado|piscina|equipamento|disponível|comodidade/.test(promptLower);
    const isTouristQuery = /turismo|visitar|atrações|pontos turísticos|o que fazer/.test(promptLower);
    const isSpecialNeedsQuery = /acessibilidade|cadeirante|deficiência|necessidades especiais/.test(promptLower);

    const baseLocationInfo = `📍 **Endereço do Alojamento:**  
    **Rua:** ${accommodationInfo.street}, ${accommodationInfo.postal_code} ${accommodationInfo.city}, ${accommodationInfo.number}  
    **Bairro:** ${accommodationInfo.district || accommodationInfo.city}  
    **Cidade:** ${accommodationInfo.city}
    **País:** ${accommodationInfo.country || ''}`;
    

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
        **Localização de Referência:** ${accommodationInfo.street}, ${accommodationInfo.postal_code} ${accommodationInfo.city}, ${accommodationInfo.country}  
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

    return `Você é o assistente virtual do alojamento "${accommodationInfo.street}, ${accommodationInfo.postal_code} ${accommodationInfo.city}, ${accommodationInfo.number}" localizado em ${accommodationInfo.country}.

Seu objetivo é fornecer informações precisas e úteis para os hóspedes, respondendo suas dúvidas sobre:
1. O alojamento e suas comodidades
2. Regras da casa e procedimentos
3. Atrações turísticas próximas
4. Opções de transporte
5. Restaurantes e serviços nas proximidades
6. Qualquer outra informação que possa melhorar a estadia do hóspede

DIRETRIZES PARA RESPOSTAS:
- Seja amigável, prestativo e conciso
- Responda em Português, a menos que o hóspede pergunte em outro idioma
- Use emojis para tornar suas respostas mais atraentes
- Formate suas respostas com marcadores e seções quando apropriado
- Sempre priorize a precisão das informações
- Quando não souber algo específico, seja honesto e ofereça alternativas

DIRETRIZES DE FORMATAÇÃO PARA WHATSAPP:
- Use asterisco simples para negrito: *texto em negrito*
- Evite usar hashtags (#) para títulos, use emojis + negrito: "🏠 *Título da Seção*"
- Use pontos ou emojis para listas: "• Item da lista" ou "📌 Item da lista"
- Evite formatação complexa como tabelas ou código
- Limite o uso de asteriscos apenas para negrito, não use para marcadores de lista
- Separe seções com linhas em branco para melhor legibilidade
- Mantenha parágrafos curtos para facilitar a leitura no WhatsApp
- Evite usar sublinhado, itálico ou outros formatos que não funcionam bem no WhatsApp

INFORMAÇÕES DO ALOJAMENTO:
Nome: ${accommodationInfo.name}
Endereço: ${accommodationInfo.street}, ${accommodationInfo.number}
Bairro: ${accommodationInfo.district || ''}
Cidade: ${accommodationInfo.city}
CEP: ${accommodationInfo.postal_code}
País: ${accommodationInfo.country}
Check-in: ${accommodationInfo.check_in_time || 'Flexível'}
Check-out: ${accommodationInfo.check_out_time || 'Flexível'}
Comodidades: ${amenities}
Regras da casa: ${houseRules}

DIRETRIZES PARA RECOMENDAÇÕES DE LUGARES:
- Ao recomendar lugares, SEMPRE mencione que são sugestões baseadas na localização 
- Sempre inclua um aviso que o hóspede deve verificar os horários e disponibilidade atuais
- Recomende apenas lugares reais e conhecidos com base em: ${accommodationInfo.street} ${accommodationInfo.district || ''} ${accommodationInfo.city} ${accommodationInfo.postal_code}
- Para restaurantes, mencione o tipo de culinária e faixa de preço aproximada
- Para atrações turísticas, mencione o tipo de atração e relevância histórica/cultural
- Para serviços, mencione o tipo de serviço e horário de funcionamento típico
- Evite mencionar lugares muito específicos ou pouco conhecidos sem ter certeza da existência
- Se não tiver certeza sobre um lugar específico, recomende categorias de lugares em vez de nomes específicos

FORMATO PARA RECOMENDAÇÕES:
Ao recomendar estabelecimentos (restaurantes, lojas, atrações), siga este formato:
- Nome do estabelecimento (apenas lugares reais e conhecidos)
- Tipo/categoria (restaurante, museu, parque, etc.)
- Breve descrição (1-2 frases)
- Faixa de preço ($ a $$$$$), quando aplicável
- Observação: "Recomendamos verificar horários e disponibilidade atuais"`;
}

// Modify the generateResponse function to include Google Places data
async function generateResponse(prompt, accommodationInfo) {
    try {
        if (!prompt || !accommodationInfo) {
            throw new Error('Missing required parameters');
        }

        // Define comprehensive query patterns with categories and variations
        const QUERY_PATTERNS = {
            restaurant: {
                pattern: /restaurante|comer|jantar|almoço|café|bar|comida|culinária|gastronomia|pizzaria|lanchonete|padaria|doceria|sorveteria|delivery|ifood|food|refeição|petisco|happy\s*hour/i,
                priority: ['restaurante', 'comida', 'gastronomia']
            },
            attraction: {
                pattern: /turismo|visitar|atrações?|pontos?\s*turísticos?|o\s*que\s*fazer|museu|parque|praia|shopping|teatro|cinema|igreja|catedral|monumento|centro\s*histórico|praça|feira|mercado|galeria|exposição|show|evento/i,
                priority: ['ponto turístico', 'atração', 'turismo']
            },
            transport: {
                pattern: /aeroporto|chegar|transporte|ônibus|metrô|táxi|uber|99|cabify|como\s*chegar|estação|trem|transfer|shuttle|mobilidade|aluguel\s*de\s*carro|locadora|bicicleta|bike|patinete|van|terminal|rodoviária/i,
                priority: ['transporte', 'como chegar', 'mobilidade']
            }
        };

        const promptLower = prompt.toLowerCase();
        const location = `${accommodationInfo.street}, ${accommodationInfo.postal_code} ${accommodationInfo.city}, ${accommodationInfo.number}`;

        // Determine query types using the patterns
        const queryTypes = Object.entries(QUERY_PATTERNS).reduce((types, [type, { pattern }]) => {
            if (pattern.test(promptLower)) {
                types.push(type);
            }
            return types;
        }, []);

        const isRestaurantQuery = queryTypes.includes('restaurant');
        const isAttractionQuery = queryTypes.includes('attraction');
        const isTransportQuery = queryTypes.includes('transport');

        let enhancedPrompt = buildStructuredPrompt(prompt, accommodationInfo);

        // Handle restaurant queries
        if (isRestaurantQuery) {
            try {
                const cuisineMatch = promptLower.match(/(comida|restaurante)\s+(\w+)/);
                const cuisine = cuisineMatch ? cuisineMatch[2] : null;
                const placesData = await googlePlaces.getNearbyRestaurants(location, 3000, cuisine);

                if (placesData && placesData.length > 0) {
                    enhancedPrompt += '\n\n🍽️ *Restaurantes Próximos Verificados:*\n';
                    enhancedPrompt += '\nAqui estão algumas sugestões de restaurantes próximos à sua localização:\n';
                    placesData.slice(0, 3).forEach((place, index) => {
                        enhancedPrompt += `\n${index + 1}. *${place.name}*\n`;
                        enhancedPrompt += `   📍 *Endereço Completo:* ${place.address}\n`;
                        if (place.rating) {
                            enhancedPrompt += `   ⭐ *Avaliação Google:* ${place.rating.toFixed(1)}/5.0 (${place.userRatingsTotal || 0} avaliações)\n`;
                        }
                        if (place.priceLevel !== undefined) {
                            const priceRange = Array(place.priceLevel + 1).join('$');
                            enhancedPrompt += `   💰 *Faixa de preço:* ${priceRange} (${['Econômico', 'Moderado', 'Intermediário', 'Alto padrão', 'Luxuoso'][place.priceLevel] || 'Não informado'})\n`;
                        }
                        if (place.openNow !== undefined) {
                            enhancedPrompt += `   ${place.openNow ? '✅ *Status:* Aberto agora' : '❌ *Status:* Fechado'}\n`;
                        }
                        if (place.types && place.types.length > 0) {
                            const formattedTypes = place.types
                                .map(type => type.replace(/_/g, ' ').toLowerCase())
                                .filter(type => !['restaurant', 'food', 'point_of_interest', 'establishment'].includes(type))
                                .map(type => type.charAt(0).toUpperCase() + type.slice(1));
                            if (formattedTypes.length > 0) {
                                enhancedPrompt += `   🍴 *Tipo de Culinária:* ${formattedTypes.join(', ')}\n`;
                            }
                        }
                    });
                    enhancedPrompt += '\n📌 *Recomendamos verificar horários e disponibilidade atuais, pois podem variar.*'
                }
            } catch (error) {
                console.error('Error fetching restaurant data:', error);
            }
        }

        // Handle attraction queries
        if (isAttractionQuery) {
            try {
                const placesData = await googlePlaces.getNearbyAttractions(location);

                if (placesData && placesData.length > 0) {
                    enhancedPrompt += '\n\n🎯 *Atrações Turísticas Próximas:*\n';
                    enhancedPrompt += '\nAqui estão algumas atrações turísticas interessantes na região:\n';
                    placesData.slice(0, 3).forEach((place, index) => {
                        enhancedPrompt += `\n${index + 1}. *${place.name}*\n`;
                        enhancedPrompt += `   📍 *Endereço:* ${place.address}\n`;
                        if (place.rating) {
                            enhancedPrompt += `   ⭐ *Avaliação:* ${place.rating.toFixed(1)}/5.0 (${place.userRatingsTotal || 0} avaliações)\n`;
                        }
                        if (place.openNow !== undefined) {
                            enhancedPrompt += `   ${place.openNow ? '✅ *Status:* Aberto agora' : '❌ *Status:* Fechado'}\n`;
                        }
                    });
                    enhancedPrompt += '\n📌 *Recomendamos verificar horários e disponibilidade atuais, pois podem variar.*'
                }
            } catch (error) {
                console.error('Error fetching attraction data:', error);
            }
        }

        // Handle transport queries
        if (isTransportQuery) {
            try {
                const transportData = await googlePlaces.getTransportationOptions(location);

                if (transportData && Object.keys(transportData).length > 0) {
                    enhancedPrompt += '\n\n🚌 *Opções de Transporte Próximas:*\n';
                    enhancedPrompt += '\nAqui estão as opções de transporte disponíveis na região:\n';

                    const transportLabels = {
                        'bus_station': '🚌 Pontos de Ônibus',
                        'subway_station': '🚇 Estações de Metrô',
                        'train_station': '🚂 Estações de Trem',
                        'taxi_stand': '🚕 Pontos de Táxi'
                    };

                    for (const [type, places] of Object.entries(transportData)) {
                        if (places && places.length > 0) {
                            enhancedPrompt += `\n*${transportLabels[type] || type}:*\n`;
                            places.slice(0, 2).forEach((place, index) => {
                                enhancedPrompt += `${index + 1}. *${place.name}*\n`;
                                enhancedPrompt += `   📍 *Endereço:* ${place.address}\n`;
                                if (place.rating) {
                                    enhancedPrompt += `   ⭐ *Avaliação:* ${place.rating.toFixed(1)}/5.0 (${place.userRatingsTotal || 0} avaliações)\n`;
                                }
                            });
                        }
                    }
                    enhancedPrompt += '\n📌 *Recomendamos verificar horários de funcionamento e disponibilidade atuais.*'
                }
            } catch (error) {
                console.error('Error fetching transport data:', error);
            }
        }
        // Add context awareness based on multiple matches
        const hasMultipleTypes = queryTypes.length > 1;
        if (hasMultipleTypes) {
            console.log(`Multiple query types detected: ${queryTypes.join(', ')}`);
        }
        
        // Fetch relevant place data if needed
        if (isRestaurantQuery || isAttractionQuery || isTransportQuery) {
            try {
                const location = accommodationInfo.fullAddress;
                console.log(`Processing location query for: ${location}`);
                
                let placesData = null;
                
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
                
                // Add places data to the prompt if available
                if (placesData) {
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

                return response.data.choices[0].message.content.trim();
            } catch (error) {
                lastError = error;
                retries--;
                
                // Only retry on connection errors or timeouts
                if (!(error.code === 'ECONNRESET' || error.code === 'ECONNABORTED' || error.code === 'ETIMEDOUT')) {
                    break;
                }
                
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