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
    const isRestaurantQuery = /restaurante|comer|jantar|almoço|café|bar|comida|culinária|gastronomia/i.test(prompt.toLowerCase());
    
    let categoryInfo = '';
    
    if (isRestaurantQuery) {
        categoryInfo = `🍽️ **Informações de Restaurantes:**
        **Pergunta sobre:** Restaurantes, gastronomia, alimentação
        **Localização de Referência:** ${accommodationInfo.street}, ${accommodationInfo.postal_code} ${accommodationInfo.city}, ${accommodationInfo.country}`;
    } else if (isTransportQuery) {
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
- Se não tiver certeza sobre um lugar específico, recomende categorias de lugares em vez de nomes específicos"`;
}

// Modify the generateResponse function to include Google Places data
async function generateResponse(prompt, accommodationInfo, cuisineType = null) {
    try {
        if (!prompt || !accommodationInfo) {
            throw new Error('Missing required parameters');
        }

        // Define comprehensive query patterns with categories and variations
        const QUERY_PATTERNS = {
            restaurant: {
                pattern: /restaurante|comer|jantar|almoço|café|bar|comida|culinária|gastronomia|pizzaria|lanchonete|padaria|doceria|sorveteria|delivery|ifood|food|refeição|petisco|happy\s*hour|pizza|burger|sushi|japonês|japonesa|chinês|chinesa|italiano|italiana|mexicano|mexicana|árabe|indiano|indiana|vegetariano|vegano|frutos\s*do\s*mar|português|portuguesa|francês|francesa|açaí|doces|churrasco|churrascaria|fast\s*food|saudável|marmita|prato\s*feito|pf|self\s*service|buffet|rodízio|temakeria|hamburgueria|cafeteria|bistrô|cantina|rotisseria|trattoria|enoteca|pub|boteco|cervejaria|wine\s*bar|food\s*truck|food\s*park|delivery|take\s*away|drive\s*thru|gourmet|casual|fine\s*dining|fusion|contemporânea|regional|típica|tradicional|caseira|artesanal|orgânica|natural|diet|low\s*carb|sem\s*glúten|sem\s*lactose|vegana|vegetariana|pescetariana|halal|kosher/i,
                priority: ['restaurante', 'comida', 'gastronomia', 'culinária']
            },
            attraction: {
                pattern: /turismo|visitar|atrações?|pontos?\s*turísticos?|o\s*que\s*fazer|museu|parque|praia|shopping|teatro|cinema|igreja|catedral|monumento|centro\s*histórico|praça|feira|mercado|galeria|exposição|show|evento/i,
                priority: ['ponto turístico', 'atração', 'turismo']
            },
            transport: {
                pattern: /aeroporto|chegar|transporte|ônibus|metrô|táxi|uber|99|cabify|como\s*chegar|estação|trem|transfer|shuttle|mobilidade|aluguel\s*de\s*carro|locadora|bicicleta|bike|patinete|van|terminal|rodoviária/i,
                priority: ['transporte', 'como chegar', 'mobilidade']
            },
            itinerary: {
                pattern: /roteiro|itinerário|programação|agenda|plano|planejamento|dias?|tour|passeio|guia|sugestões?\s*de\s*roteiro|o\s*que\s*fazer\s*em\s*\d+\s*dias?/i,
                priority: ['roteiro', 'itinerário', 'programação']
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

        // Handle restaurant queries with cuisine type
        if (isRestaurantQuery) {
            try {
                // Use cuisine type if provided, otherwise use general restaurant search
                let searchQuery = cuisineType ? `${cuisineType} restaurante` : 'restaurante';
                
                console.log(`Searching for restaurants with query: "${searchQuery}"`);
                const restaurants = await googlePlaces.getNearbyRestaurants(location, 3000, cuisineType);
                
                if (restaurants && restaurants.length > 0) {
                    // Determinar o tipo de culinária para exibição
                    let cuisineDisplay = 'restaurantes';
                    if (cuisineType === 'pizza') {
                        cuisineDisplay = 'pizzarias';
                    } else if (cuisineType) {
                        cuisineDisplay = `restaurantes de ${cuisineType}`;
                    }
                    
                    // Construir o prompt com os dados reais dos restaurantes
                    enhancedPrompt = `🍽️ *Encontrei ${restaurants.length > 1 ? 'alguns' : 'um'} ${cuisineDisplay} próximos a você:*\n\n`;
                    
                    // Mostrar até 5 restaurantes para dar mais opções
                    restaurants.slice(0, 5).forEach((place, index) => {
                        const rating = place.rating ? `${place.rating.toFixed(1)}★` : 'Novo';
                        const reviews = place.userRatingsTotal ? ` (${place.userRatingsTotal} avaliações)` : '';
                        const price = place.priceLevel ? '€'.repeat(place.priceLevel) : '€€';
                        
                        enhancedPrompt += `*${index + 1}. ${place.name}* - ${rating}${reviews}\n`;
                        enhancedPrompt += `📍 ${place.address}\n`;
                        enhancedPrompt += `💰 Faixa de preço: ${price}\n`;
                        
                        if (place.openNow !== undefined) {
                            enhancedPrompt += `${place.openNow ? '✅ Aberto agora' : '❌ Fechado'}\n`;
                        }
                        
                        const services = [];
                        if (place.delivery) services.push('Delivery');
                        if (place.dineIn) services.push('Refeição no local');
                        if (place.takeout) services.push('Para viagem');
                        
                        if (services.length > 0) {
                            enhancedPrompt += `🛍️ Serviços: ${services.join(', ')}\n`;
                        }
                        
                        if (place.phoneNumber) {
                            enhancedPrompt += `📞 ${place.phoneNumber}\n`;
                        }
                        
                        enhancedPrompt += '\n';
                    });
        
                    enhancedPrompt += '\n⚠️ *Aviso Importante*\n';
                    enhancedPrompt += '• Recomendo verificar os horários e disponibilidade atuais\n';
                    enhancedPrompt += '• Para mais informações, entre em contato diretamente com o estabelecimento\n';
                } else {
                    enhancedPrompt = '😕 Desculpe, não encontrei restaurantes próximos neste momento.';
                }
            } catch (error) {
                console.error('Error in restaurant query:', error);
                enhancedPrompt = '❌ Desculpe, ocorreu um erro ao buscar informações sobre restaurantes.';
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

        // Handle itinerary queries
        const isItineraryQuery = queryTypes.includes('itinerary');
        if (isItineraryQuery) {
            try {
                // Extract number of days from the query
                const daysMatch = promptLower.match(/(\d+)\s*dias?/);
                const numDays = daysMatch ? parseInt(daysMatch[1]) : 2; // Default to 2 days if not specified

                // Get attractions data for the itinerary
                const attractions = await googlePlaces.getNearbyAttractions(location);
                const restaurants = await googlePlaces.getNearbyRestaurants(location, 3000);

                enhancedPrompt = `🗺️ *Roteiro Personalizado de ${numDays} ${numDays > 1 ? 'Dias' : 'Dia'} em ${accommodationInfo.city}*\n\n`;

                // Add context for AI to generate itinerary
                enhancedPrompt += `Baseado na sua localização em ${accommodationInfo.city}, aqui está uma sugestão de roteiro para ${numDays} ${numDays > 1 ? 'dias' : 'dia'}:\n\n`;

                // Add available attractions and restaurants data
                if (attractions && attractions.length > 0) {
                    enhancedPrompt += `*Atrações Turísticas Disponíveis:*\n`;
                    attractions.slice(0, 5).forEach(place => {
                        enhancedPrompt += `• ${place.name} - ${place.rating ? place.rating.toFixed(1) + '★' : 'Novo'}\n`;
                    });
                    enhancedPrompt += '\n';
                }

                if (restaurants && restaurants.length > 0) {
                    enhancedPrompt += `*Restaurantes Recomendados:*\n`;
                    restaurants.slice(0, 5).forEach(place => {
                        enhancedPrompt += `• ${place.name} - ${place.rating ? place.rating.toFixed(1) + '★' : 'Novo'}\n`;
                    });
                    enhancedPrompt += '\n';
                }

                // Add instructions for AI to generate itinerary
                enhancedPrompt += `Por favor, crie um roteiro detalhado para ${numDays} ${numDays > 1 ? 'dias' : 'dia'} incluindo:\n`;
                enhancedPrompt += `• Sugestões de horários para cada atividade\n`;
                enhancedPrompt += `• Mix de atrações turísticas e experiências gastronômicas\n`;
                enhancedPrompt += `• Dicas de transporte entre os locais\n`;
                enhancedPrompt += `• Tempo estimado em cada local\n`;
                enhancedPrompt += `• Considerações sobre horários de funcionamento\n\n`;

                // Add location context
                enhancedPrompt += `*Localização Base:* ${accommodationInfo.street}, ${accommodationInfo.district || accommodationInfo.city}\n`;
                enhancedPrompt += `*Cidade:* ${accommodationInfo.city}\n\n`;

                // Add customization note
                enhancedPrompt += `⚠️ *Observação:* Este roteiro é uma sugestão e pode ser personalizado de acordo com suas preferências e interesses.`;

            } catch (error) {
                console.error('Error generating itinerary:', error);
                enhancedPrompt = '❌ Desculpe, ocorreu um erro ao gerar o roteiro. Por favor, tente novamente em alguns instantes.';
            }
        }

        // Handle transport queries
        if (isRestaurantQuery) {
        categoryInfo = `🍽️ **Informações de Restaurantes:**
        **Pergunta sobre:** Restaurantes, gastronomia, alimentação
        **Localização de Referência:** ${accommodationInfo.street}, ${accommodationInfo.postal_code} ${accommodationInfo.city}, ${accommodationInfo.country}
        **Contexto Adicional:** Forneça informações sobre restaurantes e estabelecimentos gastronômicos próximos em ${accommodationInfo.city}. Priorize opções bem avaliadas e conhecidas na região.`;
    } else if (isTransportQuery) {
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
        
        // Rest of your existing code for API calls with retries
        let retries = 3;
        let lastError = null;
        
        while (retries > 0) {
            try {
                // Se a consulta for sobre restaurantes e tivermos dados específicos,
                // retornar diretamente o enhancedPrompt em vez de enviar para o modelo
                if (isRestaurantQuery && enhancedPrompt.includes('Encontrei')) {
                    // Adicionar uma mensagem personalizada no final
                    enhancedPrompt += '⚠️ *Aviso Importante*\n';
                    enhancedPrompt += '• Recomendo verificar os horários e disponibilidade atuais\n';
                    enhancedPrompt += '• Para mais informações, entre em contato diretamente com o estabelecimento\n\n';
                    enhancedPrompt += '🔍 *Estas são as opções mais próximas com base na sua localização atual.*\n';
                    enhancedPrompt += '😊 *Deseja mais informações sobre algum destes lugares?*';
                    
                    return enhancedPrompt;
                }
                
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
                        max_tokens: 1000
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