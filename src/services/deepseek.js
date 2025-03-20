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

async function buildCategoryPrompt(prompt, accommodationInfo, baseLocationInfo, categories) {
    const { isTransportQuery, isAmenityQuery, isTouristQuery, isSpecialNeedsQuery } = categories;
    const isRestaurantQuery = /restaurante|comer|jantar|almoço|café|bar|comida|culinária|gastronomia/i.test(prompt.toLowerCase());
    
    let categoryInfo = '';
    
    if (isRestaurantQuery) {
        try {
            // Extract cuisine type from the prompt with improved pattern matching
            let cuisine = null;
            const cuisinePatterns = {
                'brasileira': /comida\s+brasileira|culinária\s+brasileira|restaurante\s+brasileiro|prato\s+brasileiro|gastronomia\s+brasileira/i,
                'italiana': /comida\s+italiana|culinária\s+italiana|restaurante\s+italiano|pizza|massa/i,
                'japonesa': /comida\s+japonesa|culinária\s+japonesa|restaurante\s+japonês|sushi|japonês/i,
                'chinesa': /comida\s+chinesa|culinária\s+chinesa|restaurante\s+chinês|chinês/i,
                'indiana': /comida\s+indiana|culinária\s+indiana|restaurante\s+indiano|indiano/i,
                'mexicana': /comida\s+mexicana|culinária\s+mexicana|restaurante\s+mexicano|mexicano|taco/i,
                'portuguesa': /comida\s+portuguesa|culinária\s+portuguesa|restaurante\s+português|português/i,
                'vegetariana': /comida\s+vegetariana|culinária\s+vegetariana|restaurante\s+vegetariano|vegetariano|vegano/i,
                'açaí': /açaí|acai/i
            };
            
            // Find the first matching cuisine type
            for (const [type, pattern] of Object.entries(cuisinePatterns)) {
                if (pattern.test(prompt.toLowerCase())) {
                    cuisine = type;
                    break;
                }
            }
            
            // If no specific cuisine was found but there's a generic food term, try to extract it
            if (!cuisine) {
                const genericCuisineMatch = prompt.toLowerCase().match(/comida\s+(\w+)|culinária\s+(\w+)|restaurante\s+(\w+)|(\w+)\s+food/i);
                if (genericCuisineMatch) {
                    // Find the first non-undefined capture group
                    cuisine = genericCuisineMatch.slice(1).find(match => match !== undefined);
                }
            }
            
            console.log(`Detected cuisine type: ${cuisine || 'general'}`);
            
            // Get nearby restaurants using Google Places API
            const placesData = await googlePlaces.getNearbyRestaurants(accommodationInfo.fullAddress, 3000, cuisine);
            
            if (placesData && placesData.length > 0) {
                // Create a greeting that mentions the specific cuisine type
                let greeting = '🍽️ ';
                if (cuisine) {
                    if (cuisine === 'brasileira') {
                        greeting += 'Aqui estão algumas sugestões de restaurantes brasileiros próximos:';
                    } else {
                        greeting += `Aqui estão algumas sugestões de restaurantes de comida ${cuisine} próximos:`;
                    }
                } else {
                    greeting += 'Aqui estão algumas sugestões de restaurantes próximos:';
                }
                
                categoryInfo = `${greeting}\n\n`;
                
                placesData.slice(0, 3).forEach((place, index) => {
                    const rating = place.rating ? `${place.rating.toFixed(1)} ★` : 'Novo';
                    const reviews = place.userRatingsTotal ? ` (${place.userRatingsTotal})` : '';
                    const price = place.priceLevel ? '€'.repeat(place.priceLevel) : '€€';
                    
                    categoryInfo += `${index + 1}. ${place.name}\n`;
                    categoryInfo += `⭐ ${rating}${reviews}\n`;
                    categoryInfo += `💰 Faixa de preço: ${price}\n`;
                    categoryInfo += `📍 ${place.address || 'Endereço não disponível'}\n`;
                    
                    if (place.openNow !== undefined) {
                        categoryInfo += `${place.openNow ? '✅ Aberto agora' : '❌ Fechado'}\n`;
                    }
                    
                    categoryInfo += '\n';
                });

                categoryInfo += `⚠️ Aviso Importante\n`;
                categoryInfo += '• Verifique os horários e disponibilidade atuais antes de visitar.\n';
                categoryInfo += '• Entre em contato diretamente com o estabelecimento para mais informações.\n';
            } else {
                if (cuisine) {
                    categoryInfo = `😕 Desculpe, não encontrei restaurantes de comida ${cuisine} próximos neste momento. Gostaria de sugestões de outros tipos de restaurantes na região?`;
                } else {
                    categoryInfo = '😕 Desculpe, não encontrei restaurantes próximos neste momento.';
                }
            }
        } catch (error) {
            console.error('Error fetching restaurant data:', error);
            categoryInfo = '❌ Desculpe, ocorreu um erro ao buscar informações sobre restaurantes.';
        }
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
        // Inside generateResponse function, update the restaurant query handling
        if (isRestaurantQuery) {
            try {
                // Extract cuisine type from the query with improved pattern matching
                let cuisine = null;
                
                // Check for specific cuisine patterns in the prompt
                const cuisinePatterns = {
                    'brasileira': /comida\s+brasileira|culinária\s+brasileira|restaurante\s+brasileiro|prato\s+brasileiro|gastronomia\s+brasileira/i,
                    'italiana': /comida\s+italiana|culinária\s+italiana|restaurante\s+italiano|pizza|massa/i,
                    'japonesa': /comida\s+japonesa|culinária\s+japonesa|restaurante\s+japonês|sushi|japonês/i,
                    'chinesa': /comida\s+chinesa|culinária\s+chinesa|restaurante\s+chinês|chinês/i,
                    'indiana': /comida\s+indiana|culinária\s+indiana|restaurante\s+indiano|indiano/i,
                    'mexicana': /comida\s+mexicana|culinária\s+mexicana|restaurante\s+mexicano|mexicano|taco/i,
                    'portuguesa': /comida\s+portuguesa|culinária\s+portuguesa|restaurante\s+português|português/i,
                    'vegetariana': /comida\s+vegetariana|culinária\s+vegetariana|restaurante\s+vegetariano|vegetariano|vegano/i,
                    'açaí': /açaí|acai/i
                };
                
                // Find the first matching cuisine type
                for (const [type, pattern] of Object.entries(cuisinePatterns)) {
                    if (pattern.test(promptLower)) {
                        cuisine = type;
                        break;
                    }
                }
                
                // If no specific cuisine was found but there's a generic food term, try to extract it
                if (!cuisine) {
                    const genericCuisineMatch = promptLower.match(/comida\s+(\w+)|culinária\s+(\w+)|restaurante\s+(\w+)|(\w+)\s+food/i);
                    if (genericCuisineMatch) {
                        // Find the first non-undefined capture group
                        cuisine = genericCuisineMatch.slice(1).find(match => match !== undefined);
                    }
                }
                
                console.log(`Detected cuisine type: ${cuisine || 'general'}`);
                
                // MODIFICAÇÃO IMPORTANTE: Para consultas de restaurantes, sempre use a API do Google Places
                // e nunca permita que o modelo gere respostas sem dados reais
                if (isRestaurantQuery) {
                    try {
                        // Detectar tipo de culinária com melhor reconhecimento para "local" e "tradicional"
                        let cuisine = null;
                        
                        // Adicionar padrões específicos para culinária local/tradicional
                        const cuisinePatterns = {
                            'local': /comida\s+local|culinária\s+local|gastronomia\s+local|prato\s+local|comida\s+típica|culinária\s+típica|prato\s+típico|comida\s+tradicional|culinária\s+tradicional|prato\s+tradicional|gastronomia\s+tradicional|comida\s+da\s+região|culinária\s+da\s+região|prato\s+da\s+região|gastronomia\s+da\s+região/i,
                            'portuguesa': /comida\s+portuguesa|culinária\s+portuguesa|restaurante\s+português|português|prato\s+português|gastronomia\s+portuguesa/i,
                            'brasileira': /comida\s+brasileira|culinária\s+brasileira|restaurante\s+brasileiro|prato\s+brasileiro|gastronomia\s+brasileira/i,
                            'italiana': /comida\s+italiana|culinária\s+italiana|restaurante\s+italiano|pizza|massa/i,
                            'japonesa': /comida\s+japonesa|culinária\s+japonesa|restaurante\s+japonês|sushi|japonês/i,
                            'chinesa': /comida\s+chinesa|culinária\s+chinesa|restaurante\s+chinês|chinês/i,
                            'indiana': /comida\s+indiana|culinária\s+indiana|restaurante\s+indiano|indiano/i,
                            'mexicana': /comida\s+mexicana|culinária\s+mexicana|restaurante\s+mexicano|mexicano|taco/i,
                            'vegetariana': /comida\s+vegetariana|culinária\s+vegetariana|restaurante\s+vegetariano|vegetariano|vegano/i,
                            'açaí': /açaí|acai/i
                        };
                        
                        // Encontrar o primeiro tipo de culinária correspondente
                        for (const [type, pattern] of Object.entries(cuisinePatterns)) {
                            if (pattern.test(promptLower)) {
                                cuisine = type;
                                break;
                            }
                        }
                        
                        // Se nenhum tipo específico foi encontrado, tente extrair de termos genéricos
                        if (!cuisine) {
                            const genericCuisineMatch = promptLower.match(/comida\s+(\w+)|culinária\s+(\w+)|restaurante\s+(\w+)|(\w+)\s+food/i);
                            if (genericCuisineMatch) {
                                cuisine = genericCuisineMatch.slice(1).find(match => match !== undefined);
                            }
                        }
                        
                        console.log(`Detected cuisine type: ${cuisine || 'general'}`);
                        
                        // Para culinária local, use o país/cidade como referência
                        if (cuisine === 'local') {
                            // Se estamos em Portugal, buscar por comida portuguesa
                            if (accommodationInfo.country && accommodationInfo.country.toLowerCase().includes('portugal')) {
                                cuisine = 'portuguesa';
                            } 
                            // Se estamos no Brasil, buscar por comida brasileira
                            else if (!accommodationInfo.country || accommodationInfo.country.toLowerCase().includes('brasil')) {
                                cuisine = 'brasileira';
                            }
                            console.log(`Refined local cuisine to: ${cuisine}`);
                        }
                        
                        // Obter restaurantes próximos usando a API do Google Places
                        const placesData = await googlePlaces.getNearbyRestaurants(location, 3000, cuisine);
                        
                        // IMPORTANTE: Só prosseguir se tivermos dados reais
                        if (placesData && placesData.length > 0) {
                            // Criar uma saudação que mencione o tipo específico de culinária
                            let greeting = '🍽️ ';
                            if (cuisine) {
                                if (cuisine === 'local') {
                                    greeting += 'Aqui estão algumas sugestões de restaurantes com culinária local próximos:';
                                } else if (cuisine === 'portuguesa') {
                                    greeting += 'Aqui estão algumas sugestões de restaurantes portugueses próximos:';
                                } else if (cuisine === 'brasileira') {
                                    greeting += 'Aqui estão algumas sugestões de restaurantes brasileiros próximos:';
                                } else {
                                    greeting += `Aqui estão algumas sugestões de restaurantes de comida ${cuisine} próximos:`;
                                }
                            } else {
                                greeting += 'Aqui estão algumas sugestões de restaurantes próximos:';
                            }
                            
                            // Construir a resposta com dados reais
                            let response = `Olá! 😊 ${greeting}\n\n`;
                            
                            // Título da seção
                            let sectionTitle = 'Restaurantes';
                            if (cuisine === 'local' || cuisine === 'portuguesa' || cuisine === 'brasileira') {
                                sectionTitle += ' Locais';
                            } else if (cuisine) {
                                sectionTitle += ` ${cuisine.charAt(0).toUpperCase() + cuisine.slice(1)}`;
                            }
                            response += `🍴 *${sectionTitle} Próximos*\n\n`;
                            
                            // Adicionar cada restaurante
                            placesData.slice(0, 3).forEach((place, index) => {
                                const rating = place.rating ? `${place.rating.toFixed(1)} ★` : 'Novo';
                                const reviews = place.userRatingsTotal ? ` (${place.userRatingsTotal})` : '';
                                const price = place.priceLevel ? '€'.repeat(place.priceLevel) : '€€';
                                
                                response += `${index + 1}. *${place.name}*\n`;
                                
                                // Adicionar tipo de culinária se disponível
                                if (place.types && place.types.length > 0) {
                                    const cuisineType = place.types
                                        .filter(type => !['restaurant', 'food', 'point_of_interest', 'establishment'].includes(type))
                                        .map(type => type.replace(/_/g, ' '))
                                        .join(', ');
                                        
                                    if (cuisineType) {
                                        response += `- Culinária: ${cuisineType}\n`;
                                    }
                                }
                                
                                response += `⭐ ${rating}${reviews}\n`;
                                response += `💰 Faixa de preço: ${price}\n`;
                                response += `📍 ${place.address || 'Endereço não disponível'}\n`;
                                
                                if (place.openNow !== undefined) {
                                    response += `${place.openNow ? '✅ Aberto agora' : '❌ Fechado'}\n`;
                                }
                                
                                response += '\n';
                            });
                            
                            // Adicionar aviso importante
                            response += `⚠️ *Aviso Importante*\n`;
                            response += '• Verifique os horários e disponibilidade atuais antes de visitar.\n';
                            response += '• Entre em contato diretamente com o estabelecimento para mais informações.\n\n';
                            
                            response += `Se precisar de mais dicas ou ajuda, estou à disposição! 😊`;
                            
                            // Retornar a resposta completa com dados reais
                            return response;
                        } else {
                            // Se não encontramos restaurantes, oferecer uma resposta honesta
                            let noResultsResponse = '';
                            if (cuisine) {
                                noResultsResponse = `Olá! 😊 Desculpe, não encontrei restaurantes de comida ${cuisine} próximos neste momento. Gostaria de sugestões de outros tipos de restaurantes na região?`;
                            } else {
                                noResultsResponse = 'Olá! 😊 Desculpe, não encontrei restaurantes próximos neste momento.';
                            }
                            return noResultsResponse;
                        }
                    } catch (error) {
                        console.error('Error processing restaurant query:', error);
                        return 'Desculpe, ocorreu um erro ao buscar informações sobre restaurantes. Posso ajudar com outra coisa?';
                    }
                }
            } catch (error) {
                console.error('Error in restaurant query:', error);
                return 'Desculpe, ocorreu um erro ao processar sua consulta sobre restaurantes.';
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
                enhancedPrompt += '\n\n❌ Desculpe, ocorreu um erro ao buscar informações sobre transporte.';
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