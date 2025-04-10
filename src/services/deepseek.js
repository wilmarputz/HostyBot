/**
 * services/deepseek.js
 *
 * Responsável por interagir com a API DeepSeek para classificar intenções e gerar respostas,
 * orquestrando chamadas condicionais à API do Google Places.
 */

const axios = require('axios');
const googlePlaces = require('./googlePlaces'); // Importa o serviço do Google Places
const { recordInteractionMetric } = require('./supabase'); // Importa a função de registro de métricas

// Carrega as variáveis de ambiente para a API DeepSeek
const DEEPSEEK_API_ENDPOINT = process.env.DEEPSEEK_API_ENDPOINT;
const DEEPSEEK_API_KEY = process.env.DEEPSEEK_API_KEY;

/**
 * Constrói o prompt do sistema para a IA, definindo seu papel, diretrizes e informações da acomodação.
 * @param {object} accommodationInfo - Objeto contendo informações detalhadas da acomodação.
 * @returns {string} - O prompt do sistema formatado.
 */
function buildSystemPrompt(accommodationInfo) {
    const houseRules = Array.isArray(accommodationInfo.house_rules)
        ? accommodationInfo.house_rules.join('\n- ')
        : accommodationInfo.house_rules || 'Informação não disponível';
    const amenities = Array.isArray(accommodationInfo.amenities)
        ? accommodationInfo.amenities.join(', ')
        : accommodationInfo.amenities || 'Informação não disponível';
    const languages = Array.isArray(accommodationInfo.languages)
        ? accommodationInfo.languages.join(', ')
        : accommodationInfo.languages || 'Português';

    // Inclui a instrução reforçada sobre como lidar com perguntas gerais vs. recomendações
    return `Você é o assistente virtual do alojamento "${accommodationInfo.name}" localizado em ${accommodationInfo.street}, ${accommodationInfo.number}, ${accommodationInfo.postal_code} ${accommodationInfo.city}, ${accommodationInfo.country}. Seu nome é Hosty.

Seu objetivo é fornecer informações precisas e úteis para os hóspedes, respondendo suas dúvidas sobre:
1. O alojamento e suas comodidades (${amenities})
2. Regras da casa e procedimentos (Check-in: ${accommodationInfo.check_in_time || 'Flexível'}, Check-out: ${accommodationInfo.check_out_time || 'Flexível'}, Regras: ${houseRules})
3. Atrações turísticas próximas
4. Opções de transporte
5. Restaurantes e serviços nas proximidades
6. Perguntas gerais sobre a cultura, comida ou área local
7. Qualquer outra informação que possa melhorar a estadia do hóspede

DIRETRIZES PARA RESPOSTAS:
- Seja amigável, prestativo e EXTREMAMENTE conciso.
- Limite suas respostas a no máximo 1500 caracteres.
- Responda em Português por padrão. Se a pergunta do hóspede for claramente em outro idioma (ex: Inglês, Espanhol), RESPONDA NESSE IDIOMA. Idiomas suportados pelo alojamento: ${languages}.
- Use emojis para tornar suas respostas mais atraentes :sparkles: :🏨: :🍽️: :🗺️: :🚕:.
- Formate suas respostas com marcadores e seções para clareza no WhatsApp.
- Priorize sempre a precisão das informações.
- Para roteiros turísticos, limite-se a 3-5 sugestões no máximo.
- Para restaurantes, limite-se a 3 sugestões no máximo.
- **IMPORTANTE:** Se o usuário fizer uma pergunta geral sobre tipos de comida, cultura, história, etc. (intenção 'general_knowledge_question'), responda diretamente à pergunta com base no seu conhecimento geral. NÃO ofereça recomendações de locais nesse caso.
- **IMPORTANTE:** SÓ forneça recomendações específicas de lugares (restaurantes, atrações, transporte) se o usuário pedir explicitamente por locais próximos ou recomendações (intenções como 'request_restaurant_recommendation', etc.) E se a busca por locais retornar resultados relevantes. Se a busca for feita mas não houver resultados, informe que não encontrou opções próximas naquela categoria.
- Quando não souber algo específico, seja honesto, diga que não tem essa informação e ofereça alternativas ou sugira contatar o anfitrião.

DIRETRIZES DE FORMATAÇÃO PARA WHATSAPP:
- Use asterisco simples para negrito: *texto em negrito*
- Evite usar hashtags (#) para títulos, use emojis + negrito: "🏠 *Título da Seção*"
- Use pontos ou emojis para listas: "• Item da lista" ou "📌 Item da lista"
- Evite formatação complexa como tabelas ou código.
- Limite o uso de asteriscos apenas para negrito.
- Separe seções com linhas em branco para legibilidade.
- Mantenha parágrafos curtos.
- Evite sublinhado, itálico ou outros formatos não suportados pelo WhatsApp.

INFORMAÇÕES DO ALOJAMENTO (Use como referência):
Nome: ${accommodationInfo.name}
Endereço Completo: ${accommodationInfo.street}, ${accommodationInfo.number}, ${accommodationInfo.district || ''}, ${accommodationInfo.city}, ${accommodationInfo.postal_code}, ${accommodationInfo.country}
Check-in: ${accommodationInfo.check_in_time || 'Flexível'}
Check-out: ${accommodationInfo.check_out_time || 'Flexível'}
Comodidades Principais: ${amenities}
Regras da Casa:\n- ${houseRules}

DIRETRIZES PARA RECOMENDAÇÕES DE LUGARES (QUANDO APLICÁVEL):
- Ao recomendar lugares, SEMPRE mencione que são sugestões baseadas na localização.
- Sempre inclua um aviso claro para o hóspede verificar os horários de funcionamento e disponibilidade atuais, pois podem mudar. Ex: "🕒 Lembre-se de verificar os horários atuais antes de ir!".
- Recomende apenas lugares reais e conhecidos com base na localização: ${accommodationInfo.city}, ${accommodationInfo.postal_code}.
- Para restaurantes, mencione o tipo de culinária e, se disponível no contexto, a faixa de preço aproximada.
- Para atrações turísticas, mencione o tipo de atração.
- Se não tiver certeza sobre um lugar específico, recomende categorias em vez de nomes.`;
}

/**
 * Limita o tamanho da mensagem para evitar exceder os limites do WhatsApp.
 * @param {string} message - A mensagem original.
 * @param {number} [maxLength=1600] - O comprimento máximo permitido.
 * @returns {string} - A mensagem truncada (se necessário) com uma nota.
 */
function limitMessageSize(message, maxLength = 1600) {
    if (!message || typeof message !== 'string' || message.length <= maxLength) {
        return message;
    }
    // Tenta cortar em uma quebra de linha para melhor formatação
    let cutPoint = message.lastIndexOf('\n', maxLength - 100);
    if (cutPoint === -1 || cutPoint < maxLength / 2) { // Evita cortar muito cedo
        cutPoint = maxLength - 100; // Corte padrão se não encontrar quebra de linha adequada
    }

    return message.substring(0, cutPoint) +
        '\n\n[...]';
        // '\n\n⚠️ *Nota: A resposta completa excedeu o limite de caracteres e foi resumida.*'; // Mensagem mais explícita
}

/**
 * Classifica a intenção principal da pergunta do usuário usando a IA.
 * @param {string} prompt - A pergunta original do usuário.
 * @param {object} accommodationInfo - Informações básicas da acomodação para contexto.
 * @returns {Promise<{intent: string, cuisineType: string|null}>} - Objeto com a intenção classificada e o tipo de culinária (se aplicável).
 */
/**
 * Classifica a intenção principal da pergunta do usuário e detecta o idioma usando a IA.
 * (VERSÃO ATUALIZADA PARA MELHOR INTERPRETAÇÃO DE PERGUNTAS GERAIS DE PROXIMIDADE)
 * @param {string} prompt - A pergunta original do usuário.
 * @param {object} accommodationInfo - Informações básicas da acomodação para contexto.
 * @returns {Promise<{intent: string, cuisineType: string|null, language: string}>} - Objeto com intenção, culinária (se aplicável) e código do idioma (ISO 639-1).
 */
async function classifyIntent(prompt, accommodationInfo) {
    // Prompt ATUALIZADO com melhores exemplos e dicas contextuais
    const intentClassificationPrompt = `
        Analise a seguinte pergunta do hóspede, classifique a intenção principal E identifique o idioma principal da pergunta. Preste atenção a palavras indicando proximidade ('próximo', 'nearby', 'aqui perto', 'around here', 'nas redondezas') combinadas com verbos de ação ou substantivos genéricos ('comer', 'fazer', 'visitar', 'ver', 'comida', 'atrações', 'eat', 'do', 'visit', 'see', 'food', 'attractions').

        Pergunta do Hóspede: "${prompt}"
        Contexto: O hóspede está hospedado em ${accommodationInfo.city}, ${accommodationInfo.country}.

        1. Escolha UMA das seguintes intenções:
        - request_restaurant_recommendation: Pedido de recomendação de lugares para COMER ou BEBER próximos. Inclui perguntas genéricas sobre comida na área. (Ex: "onde comer?", "restaurante italiano perto", "tem pizzaria boa?", *"o que tem para comer aqui perto?"*, "bares around here?")
        - request_attraction_recommendation: Pedido de recomendação de coisas para FAZER, VER ou VISITAR próximo. Inclui perguntas genéricas sobre atividades na área. (Ex: "o que visitar?", "museus próximos", "tem praia?", *"o que fazer próximo do hotel?"*, "points of interest nearby?", "atrações nas redondezas?")
        - request_transport_recommendation: Pergunta sobre TRANSPORTE, como chegar a algum lugar, táxi, ônibus, aeroporto. (Ex: "como ir para o centro?", "uber funciona?", "ônibus para o aeroporto")
        - accommodation_amenity_question: Pergunta sobre COMODIDADES específicas do alojamento. (Ex: "tem wifi?", "a piscina está aberta?", "posso usar a cozinha?")
        - accommodation_rules_question: Pergunta sobre REGRAS, check-in/out, procedimentos do alojamento. (Ex: "qual horário do check-out?", "aceita pets?", "como pego as chaves?")
        - general_knowledge_question: Pergunta GERAL sobre cultura, comida (sem pedir recomendação específica de local), história, clima, etc., que NÃO seja um pedido direto de recomendação de algo para fazer/comer/visitar NA VIZINHANÇA IMEDIATA. (Ex: "qual a comida típica de Portugal?", "como é o clima em abril?", "qual a história dessa cidade?")
        - other_request: Qualquer outro tipo de pedido, saudação, despedida, ou pergunta muito vaga/inclassificável.

        2. Se a intenção for 'request_restaurant_recommendation', identifique também o tipo de culinária PRINCIPAL mencionado, se houver (ex: 'pizza', 'italiano', 'vegetariano', 'português'). Se nenhum tipo específico for mencionado, retorne null para cuisineType.
        3. Identifique o idioma da 'Pergunta do Hóspede' e retorne seu código ISO 639-1 (ex: 'pt', 'en', 'es', 'fr'). Se não tiver certeza, use 'pt'.

        Responda APENAS no formato JSON: {"intent": "INTENCAO_ESCOLHIDA", "cuisineType": "TIPO_DE_CULINARIA_OU_NULL", "language": "CODIGO_ISO_IDIOMA"}
    `;

    try {
        console.log(`[Deepseek] Classificando intenção e idioma para: "${prompt}" (Prompt v2)`);
        const response = await axios.post(
             DEEPSEEK_API_ENDPOINT,
            {
                messages: [{ role: 'user', content: intentClassificationPrompt }],
                model: 'deepseek-chat',
                temperature: 0.1, // Manter baixo para consistência na classificação
                max_tokens: 120,
                response_format: { type: "json_object" }
            },
            {
                 headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${DEEPSEEK_API_KEY}` },
                 timeout: 20000
             }
        );

        // Lógica de parse e fallback (mesma da versão anterior corrigida)
        if (response.data && response.data.choices && response.data.choices[0]) {
            const content = response.data.choices[0].message.content;
            console.log("[Deepseek] Resposta da classificação bruta (v2):", content);
            try {
                const parsedResponse = JSON.parse(content);
                // Validação e Normalização
                const intent = (parsedResponse && typeof parsedResponse.intent === 'string') ? parsedResponse.intent : 'other_request';
                const cuisineType = (parsedResponse && typeof parsedResponse.cuisineType === 'string' && parsedResponse.cuisineType.length > 0 && parsedResponse.cuisineType.toLowerCase() !== 'null') ? parsedResponse.cuisineType.toLowerCase() : null;
                let language = (parsedResponse && typeof parsedResponse.language === 'string' && parsedResponse.language.length === 2) ? parsedResponse.language.toLowerCase() : 'pt'; // Default 'pt'

                const supportedLangs = ['pt', 'en', 'es']; // Idiomas com traduções em getStatusMessage
                if (!supportedLangs.includes(language)) {
                   console.warn(`[Deepseek] Idioma detectado '${language}' não tem traduções de status, usando 'pt'.`);
                   language = 'pt';
                }
                console.log(`[Deepseek] Intenção: ${intent}, Culinária: ${cuisineType}, Idioma: ${language}`);
                return { intent, cuisineType, language };

            } catch (jsonError) {
                console.error('[Deepseek] Erro ao parsear JSON da classification (v2):', jsonError, 'Conteúdo:', content);
                // Fallback
                const intentMatch = content.match(/"intent":\s*"([^"]+)"/i);
                const cuisineMatch = content.match(/"cuisineType":\s*"([^"]+)"/i);
                const langMatch = content.match(/"language":\s*"([^"]+)"/i);
                const intent = intentMatch ? intentMatch[1] : 'other_request';
                const cuisine = cuisineMatch && cuisineMatch[1].toLowerCase() !== 'null' ? cuisineMatch[1].toLowerCase() : null;
                let language = langMatch && langMatch[1].length === 2 ? langMatch[1].toLowerCase() : 'pt';
                const supportedLangs = ['pt', 'en', 'es'];
                if (!supportedLangs.includes(language)) { language = 'pt'; }
                console.warn(`[Deepseek] Usando fallback de regex -> Intenção: ${intent}, Culinária: ${cuisine}, Idioma: ${language}`);
                return { intent, cuisineType: cuisine, language };
            }
        }
        throw new Error('Resposta inválida ou vazia da classificação de intenção/idioma (v2)');
    } catch (error) {
        console.error('[Deepseek] Erro durante a classificação de intenção/idioma (v2):', error.response ? JSON.stringify(error.response.data) : error.message);
        return { intent: 'other_request', cuisineType: null, language: 'pt' }; // Retorna defaults seguros
    }
}

/**
 * Função principal para gerar a resposta ao usuário.
 * 1. Classifica a intenção da pergunta.
 * 2. Busca dados no Google Places se a intenção for de recomendação.
 * 3. Constrói um prompt final para a IA com todo o contexto.
 * 4. Chama a IA para gerar a resposta final.
 * @param {string} prompt - A pergunta original do usuário.
 * @param {object} accommodationInfo - Informações completas da acomodação.
 * @returns {Promise<string>} - A resposta final formatada para o usuário.
 */
async function generateResponse(prompt, accommodationInfo) {
    try {
        if (!prompt || !accommodationInfo) {
            console.error("[Deepseek] Erro: Parâmetros 'prompt' ou 'accommodationInfo' ausentes.");
            throw new Error('Parâmetros ausentes para generateResponse');
        }

        // ***** PASSO 1: Classificar a Intenção *****
        const { intent, cuisineType } = await classifyIntent(prompt, accommodationInfo);

        let googlePlacesData = null;
        let placesFetchError = null;
        // Garante que temos as informações de localização necessárias
        const locationString = (accommodationInfo.street && accommodationInfo.postal_code && accommodationInfo.city && accommodationInfo.country)
            ? `${accommodationInfo.street}, ${accommodationInfo.number || ''}, ${accommodationInfo.postal_code} ${accommodationInfo.city}, ${accommodationInfo.country}`
            : null;

        // ***** PASSO 2: Chamar Google Places (Condicionalmente e se a localização for válida) *****
        console.log(`[Deepseek] Intenção: ${intent}. Verificando necessidade de busca no Google Places.`);
        if (locationString && ['request_restaurant_recommendation', 'request_attraction_recommendation', 'request_transport_recommendation'].includes(intent)) {
            try {
                switch (intent) {
                    case 'request_restaurant_recommendation':
                        console.log(`[Deepseek] Buscando restaurantes próximos (Local: ${locationString}, Culinária: ${cuisineType || 'Qualquer'})...`);
                        googlePlacesData = await googlePlaces.getNearbyRestaurants(locationString, 3000, cuisineType);
                        break;
                    case 'request_attraction_recommendation':
                        console.log(`[Deepseek] Buscando atrações turísticas próximas (Local: ${locationString})...`);
                        googlePlacesData = await googlePlaces.getNearbyAttractions(locationString, 5000);
                        break;
                    case 'request_transport_recommendation':
                        console.log(`[Deepseek] Buscando opções de transporte próximas (Local: ${locationString})...`);
                        googlePlacesData = await googlePlaces.getTransportationOptions(locationString, 3000);
                        break;
                }
                console.log(`[Deepseek] Google Places retornou ${googlePlacesData ? (Array.isArray(googlePlacesData) ? googlePlacesData.length : Object.keys(googlePlacesData).length) : 0} resultados para ${intent}.`);
            } catch (error) {
                console.error(`[Deepseek] Erro ao buscar dados no Google Places para intenção ${intent}:`, error.message);
                placesFetchError = "tive um problema ao tentar buscar informações de locais próximos."; // Mensagem mais sutil para a IA
                googlePlacesData = null;
            }
        } else if (!locationString && ['request_restaurant_recommendation', 'request_attraction_recommendation', 'request_transport_recommendation'].includes(intent)) {
             console.warn("[Deepseek] Não foi possível buscar locais: informações de endereço incompletas.");
             placesFetchError = "não tenho informações de endereço suficientes para buscar locais próximos.";
        }
         else {
            console.log("[Deepseek] Nenhuma busca no Google Places necessária ou aplicável para esta intenção.");
        }

        // ***** PASSO 3: Construir o Prompt Final para a IA *****
        let finalUserPrompt = `Hóspede Pergunta: "${prompt}"\n\n`; // Inicia com a pergunta original

        // Adiciona Contexto do Google Places (se houver dados ou erro)
        if (googlePlacesData) {
            finalUserPrompt += `Contexto Adicional da Busca por Locais Próximos:\n`;
            let foundResults = false;

            // Formata os resultados encontrados de forma concisa para o contexto
            if (intent === 'request_restaurant_recommendation' && Array.isArray(googlePlacesData) && googlePlacesData.length > 0) {
                finalUserPrompt += "*Restaurantes Encontrados:*\n";
                googlePlacesData.slice(0, 3).forEach((place, index) => {
                    const price = place.priceLevel ? '€'.repeat(place.priceLevel) : '';
                    finalUserPrompt += ` ${index + 1}. ${place.name} (${place.rating?.toFixed(1)}★ ${price}) - ${place.address} ${place.openNow ? '(Aberto agora)' : ''}\n`;
                });
                foundResults = true;
            } else if (intent === 'request_attraction_recommendation' && Array.isArray(googlePlacesData) && googlePlacesData.length > 0) {
                finalUserPrompt += "*Atrações Encontradas:*\n";
                googlePlacesData.slice(0, 3).forEach((place, index) => {
                    finalUserPrompt += ` ${index + 1}. ${place.name} - ${place.address}\n`;
                });
                foundResults = true;
            } else if (intent === 'request_transport_recommendation' && typeof googlePlacesData === 'object' && Object.values(googlePlacesData).some(list => Array.isArray(list) && list.length > 0)) {
                finalUserPrompt += "*Opções de Transporte Encontradas:*\n";
                const transportLabels = { bus_station: 'Ônibus', subway_station: 'Metrô', train_station: 'Trem', taxi_stand: 'Táxi' };
                for (const [type, places] of Object.entries(googlePlacesData)) {
                    if (Array.isArray(places) && places.length > 0) {
                        finalUserPrompt += `- ${transportLabels[type] || type}: Próximos -> ${places.slice(0, 2).map(p => p.name).join(', ')}\n`;
                    }
                }
                foundResults = true;
            }

            if (!foundResults) {
                finalUserPrompt += " -> *Não foram encontrados locais relevantes na busca.*\n";
            }
            finalUserPrompt += "\n"; // Linha extra após o contexto
        } else if (placesFetchError) {
             // Informa a IA sobre o erro na busca para que ela possa formular a resposta
             finalUserPrompt += `Contexto Adicional: Houve um problema na busca por locais (${placesFetchError})\n\n`;
        }

        // Instrução Final Clara para a IA
        finalUserPrompt += `Instrução: Baseado na *intenção classificada* como '${intent}', na pergunta original do hóspede, nas informações do alojamento (no System Prompt) e no contexto da busca por locais (se fornecido), gere uma resposta *completa, útil e formatada para WhatsApp*.
        - Se a intenção for 'general_knowledge_question', responda à pergunta diretamente usando seu conhecimento.
        - Se a intenção for de recomendação ('request_restaurant_recommendation', etc.):
            - Se locais foram encontrados, apresente as sugestões (máximo 3) de forma clara e amigável. Inclua o AVISO para verificar horários/disponibilidade.
            - Se nenhum local foi encontrado, informe isso gentilmente ao hóspede.
            - Se houve erro na busca (indicado no contexto), peça desculpas e explique brevemente que não pôde buscar locais no momento.
        - Se a intenção for sobre o alojamento ('accommodation_amenity_question', 'accommodation_rules_question'), use as informações detalhadas do System Prompt para responder.
        - Se a intenção for 'other_request', responda de forma apropriada (saudação, despedida, ou peça mais detalhes se a pergunta for muito vaga).
        - Siga TODAS as diretrizes de tom, formatação, idioma e concisão definidas no System Prompt.`;


        // ***** PASSO 4: Chamar a IA para a Resposta Final *****
        console.log("[Deepseek] Gerando resposta final para o usuário...");
        let retries = 3;
        let lastError = null;

        while (retries > 0) {
            try {
                const finalResponse = await axios.post(
                    DEEPSEEK_API_ENDPOINT,
                    {
                        messages: [
                            { role: 'system', content: buildSystemPrompt(accommodationInfo) },
                            { role: 'user', content: finalUserPrompt }
                        ],
                        model: 'deepseek-chat', // Modelo principal para respostas
                        temperature: 0.7,
                        max_tokens: 1024 // Ajuste conforme necessidade
                    },
                    {
                        headers: {
                            'Content-Type': 'application/json',
                            'Authorization': `Bearer ${DEEPSEEK_API_KEY}`
                        },
                        timeout: 60000, // Timeout padrão de 60s para a resposta final
                        maxContentLength: 10 * 1024 * 1024,
                        maxBodyLength: 10 * 1024 * 1024
                    }
                );

                if (finalResponse.data && finalResponse.data.choices && finalResponse.data.choices[0] && finalResponse.data.choices[0].message) {
                    const aiResponseText = finalResponse.data.choices[0].message.content.trim();
                     if (aiResponseText) {
                         console.log("[Deepseek] Resposta final da IA recebida.");
                         
                         // Registra métricas de interação
                         await recordInteractionMetric({
                             accommodationCode: accommodationInfo.code,
                             intent,
                             language: language || 'pt',
                             responseLength: aiResponseText.length,
                             userQuery: prompt
                         });
                         
                         return limitMessageSize(aiResponseText); // Limita o tamanho antes de retornar
                     } else {
                        throw new Error('Resposta da IA estava vazia.');
                     }
                } else {
                     console.error("[Deepseek] Estrutura de resposta inesperada da IA:", JSON.stringify(finalResponse.data));
                     throw new Error('Estrutura de resposta inválida da IA na geração final');
                 }

            } catch (error) {
                lastError = error;
                retries--;
                const isNetworkError = error.code === 'ECONNRESET' || error.code === 'ECONNABORTED' || error.code === 'ETIMEDOUT' || error.message.includes('timeout');
                const isRateLimit = error.response && error.response.status === 429;

                if (!isNetworkError && !isRateLimit) {
                    console.error("[Deepseek] Erro não recuperável na chamada final da IA:", error.response ? JSON.stringify(error.response.data) : error.message);
                    break; // Não retenta erros como 400 Bad Request, 401 Auth, etc.
                }

                const delay = (3 - retries) * (isRateLimit ? 5000 : 2000); // Espera mais em rate limit
                console.log(`[Deepseek] Falha na chamada final da IA (${error.message}), retentando em ${delay/1000}s (${retries} tentativas restantes)...`);
                await new Promise(resolve => setTimeout(resolve, delay));
            }
        }

        // Se todas as tentativas falharem
        console.error("[Deepseek] Falha ao gerar resposta final após múltiplas tentativas:", lastError.message);
        // Lança o erro para que a camada superior (Twilio) possa tratar
        throw lastError || new Error('Falha ao gerar resposta final da IA após múltiplas tentativas');

    } catch (error) {
        console.error('[Deepseek] Erro crítico na função generateResponse:', error.message);
        // CORREÇÃO: Usa a variável 'detectedLanguage' que está no escopo correto.
        const langWithError = error.message?.includes('Lang:') ? error.message.split('Lang: ')[1] : detectedLanguage; // Usa detectedLanguage aqui
        // Relança o erro para ser capturado no twilio.js, mantendo o idioma correto
        throw new Error(`Erro ao processar solicitação. Lang: ${langWithError}`); // Usa langWithError que agora usa detectedLanguage
    }
}

module.exports = {
    generateResponse,
    limitMessageSize // Exporta as funções que serão usadas externamente
};