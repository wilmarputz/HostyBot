/**
 * services/deepseek.js
 * (VERSÃO COMPLETA E CORRIGIDA - 10/Abr/2025)
 *
 * Responsável por interagir com a API DeepSeek para classificar intenções e gerar respostas,
 * orquestrando chamadas condicionais à API do Google Places, gerenciando o idioma
 * e registrando métricas.
 */

const axios = require('axios');
const googlePlaces = require('./googlePlaces');
// Importa a função de registro de métricas (verifique o caminho se necessário)
const { recordInteractionMetric } = require('./supabase');

// Carrega as variáveis de ambiente para a API DeepSeek
const DEEPSEEK_API_ENDPOINT = process.env.DEEPSEEK_API_ENDPOINT;
const DEEPSEEK_API_KEY = process.env.DEEPSEEK_API_KEY;

// --- buildSystemPrompt (Mantém a versão com diretriz de idioma clara) ---
function buildSystemPrompt(accommodationInfo) {
    const houseRules = Array.isArray(accommodationInfo.house_rules) ? accommodationInfo.house_rules.join('\n- ') : accommodationInfo.house_rules || 'Informação não disponível';
    const amenities = Array.isArray(accommodationInfo.amenities) ? accommodationInfo.amenities.join(', ') : accommodationInfo.amenities || 'Informação não disponível';
    const languages = Array.isArray(accommodationInfo.languages) ? accommodationInfo.languages.join(', ') : accommodationInfo.languages || 'Português';

    return `Você é o assistente virtual do alojamento "${accommodationInfo.name}" localizado em ${accommodationInfo.street}, ${accommodationInfo.number}, ${accommodationInfo.postal_code} ${accommodationInfo.city}, ${accommodationInfo.country}. Seu nome é Hosty.\n\nSeu objetivo é fornecer informações precisas e úteis para os hóspedes...\n\nDIRETRIZES PARA RESPOSTAS:\n- ...\n- Responda SEMPRE no idioma detectado da pergunta do hóspede (o idioma será fornecido na instrução do prompt do usuário). Se, por algum motivo, o idioma não for fornecido, use Português como padrão. Idiomas que o alojamento declara suportar: ${languages}.\n- ... (Resto das diretrizes como antes) ...\n\nDIRETRIZES DE FORMATAÇÃO PARA WHATSAPP:\n- ...\n\nINFORMAÇÕES DO ALOJAMENTO (Use como referência):\nNome: ${accommodationInfo.name}\nEndereço Completo: ${accommodationInfo.street}, ${accommodationInfo.number}, ${accommodationInfo.district || ''}, ${accommodationInfo.city}, ${accommodationInfo.postal_code}, ${accommodationInfo.country}\nCheck-in: ${accommodationInfo.check_in_time || 'Flexível'}\nCheck-out: ${accommodationInfo.check_out_time || 'Flexível'}\nComodidades Principais: ${amenities}\nRegras da Casa:\n- ${houseRules}\n\nDIRETRIZES PARA RECOMENDAÇÕES DE LUGARES (QUANDO APLICÁVEL):\n- ...`;
}

// --- limitMessageSize (Mantém como está) ---
function limitMessageSize(message, maxLength = 1600) {
    if (!message || typeof message !== 'string' || message.length <= maxLength) { return message; }
    let cutPoint = message.lastIndexOf('\n', maxLength - 100);
    if (cutPoint === -1 || cutPoint < maxLength / 2) { cutPoint = maxLength - 100; }
    return message.substring(0, cutPoint) + '\n\n[...]';
}

// --- classifyIntent (Mantém a versão v2 com prompt melhorado) ---
async function classifyIntent(prompt, accommodationInfo) {
    const intentClassificationPrompt = `
        Analise a seguinte pergunta do hóspede, classifique a intenção principal E identifique o idioma principal da pergunta. Preste atenção a palavras indicando proximidade ('próximo', 'nearby', 'aqui perto', 'around here', 'nas redondezas') combinadas com verbos de ação ou substantivos genéricos ('comer', 'fazer', 'visitar', 'ver', 'comida', 'atrações', 'eat', 'do', 'visit', 'see', 'food', 'attractions').\n\nPergunta do Hóspede: "${prompt}"\nContexto: O hóspede está hospedado em ${accommodationInfo.city}, ${accommodationInfo.country}.\n\n1. Escolha UMA das seguintes intenções: [request_restaurant_recommendation, request_attraction_recommendation, request_transport_recommendation, accommodation_amenity_question, accommodation_rules_question, general_knowledge_question, other_request]\n2. Se a intenção for 'request_restaurant_recommendation', identifique o tipo de culinária PRINCIPAL mencionado (ex: 'pizza', 'italiano', etc.), senão use null.\n3. Identifique o idioma da 'Pergunta do Hóspede' e retorne seu código ISO 639-1 (ex: 'pt', 'en', 'es', 'fr'). Se não tiver certeza, use 'pt'.\n\nResponda APENAS no formato JSON: {"intent": "INTENCAO_ESCOLHIDA", "cuisineType": "TIPO_DE_CULINARIA_OU_NULL", "language": "CODIGO_ISO_IDIOMA"}
    `;
    try {
        console.log(`[Deepseek] Classificando intenção e idioma para: "${prompt}" (Prompt v2)`);
        const response = await axios.post(
             DEEPSEEK_API_ENDPOINT, { messages: [{ role: 'user', content: intentClassificationPrompt }], model: 'deepseek-chat', temperature: 0.1, max_tokens: 120, response_format: { type: "json_object" } }, { headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${DEEPSEEK_API_KEY}` }, timeout: 20000 }
        );
        // Lógica de parse e fallback
        if (response.data?.choices?.[0]?.message?.content) {
             const content = response.data.choices[0].message.content;
             console.log("[Deepseek] Resposta classificação bruta (v2):", content);
             try {
                const parsedResponse = JSON.parse(content);
                const intent = parsedResponse?.intent || 'other_request';
                const cuisineType = (parsedResponse?.cuisineType && parsedResponse.cuisineType.toLowerCase() !== 'null') ? parsedResponse.cuisineType.toLowerCase() : null;
                let language = parsedResponse?.language?.toLowerCase() || 'pt';
                const supportedLangs = ['pt', 'en', 'es']; if (!supportedLangs.includes(language)) { language = 'pt'; }
                console.log(`[Deepseek] Resultado Classificação -> Intenção: ${intent}, Culinária: ${cuisineType}, Idioma: ${language}`);
                return { intent, cuisineType, language };
             } catch (jsonError) {
                console.error('[Deepseek] Erro parse JSON classificação (v2):', jsonError);
                const intentMatch = content.match(/"intent":\s*"([^"]+)"/i); const cuisineMatch = content.match(/"cuisineType":\s*"([^"]+)"/i); const langMatch = content.match(/"language":\s*"([^"]+)"/i);
                const intent = intentMatch?.[1] || 'other_request'; const cuisine = cuisineMatch && cuisineMatch[1].toLowerCase() !== 'null' ? cuisineMatch[1].toLowerCase() : null; let language = langMatch && langMatch[1].length === 2 ? langMatch[1].toLowerCase() : 'pt';
                const supportedLangs = ['pt', 'en', 'es']; if (!supportedLangs.includes(language)) { language = 'pt'; }
                console.warn(`[Deepseek] Usando fallback regex -> Intenção: ${intent}, Culinária: ${cuisine}, Idioma: ${language}`);
                return { intent, cuisineType: cuisine, language };
            }
        } throw new Error('Resposta inválida classificação (v2)');
    } catch (error) {
        console.error('[Deepseek] Erro durante classificação (v2):', error.message);
        return { intent: 'other_request', cuisineType: null, language: 'pt' }; // Defaults seguros
    }
}


// --- generateResponse (VERSÃO COMPLETA E CORRIGIDA) ---
/**
 * Função principal para gerar a resposta ao usuário.
 * Retorna um objeto contendo a mensagem de resposta e o idioma detectado.
 * @param {string} prompt - A pergunta original do usuário.
 * @param {object} accommodationInfo - Informações completas da acomodação (deve incluir accommodation_code).
 * @returns {Promise<{responseMessage: string, detectedLanguage: string}>} - Objeto com a resposta e o código do idioma.
 */
async function generateResponse(prompt, accommodationInfo) {
    // *** Declaração da variável AQUI no início da função ***
    let detectedLanguage = 'pt';
    let intent = 'other_request'; // Guarda a intenção para usar no log de métrica e no prompt final

    try {
        // Validação inicial dos parâmetros
        if (!prompt || !accommodationInfo || !accommodationInfo.accommodation_code) {
            console.error("[Deepseek] Erro: Parâmetros 'prompt', 'accommodationInfo' ou 'accommodationInfo.accommodation_code' ausentes.");
            // Inclui o idioma padrão no erro lançado, mesmo que seja um erro interno
            throw new Error(`Parâmetros ausentes para generateResponse. Lang: ${detectedLanguage}`);
        }

        // ***** PASSO 1: Classificar Intenção e DETECTAR IDIOMA *****
        const classificationResult = await classifyIntent(prompt, accommodationInfo);
        intent = classificationResult.intent; // Atualiza a intenção
        const cuisineType = classificationResult.cuisineType;
        detectedLanguage = classificationResult.language || 'pt'; // Atualiza o idioma detectado

        // ***** PASSO 2: Chamar Google Places (Condicionalmente) *****
        let googlePlacesData = null;
        let placesFetchError = null;
        const locationString = (accommodationInfo.street && accommodationInfo.postal_code && accommodationInfo.city && accommodationInfo.country)
            ? `${accommodationInfo.street}, ${accommodationInfo.number || ''}, ${accommodationInfo.postal_code} ${accommodationInfo.city}, ${accommodationInfo.country}`
            : null;

        console.log(`[Deepseek] Intenção: ${intent}, Idioma: ${detectedLanguage}.`);
        if (locationString) { console.log(`[Deepseek] String de Localização para Google: ${locationString}`); }
        else { console.warn("[Deepseek] String de Localização INVÁLIDA/INCOMPLETA"); }

        if (locationString && ['request_restaurant_recommendation', 'request_attraction_recommendation', 'request_transport_recommendation'].includes(intent)) {
            try {
                console.log(`[Deepseek] >>> Chamando Google Places para ${intent} (Culinária: ${cuisineType || 'N/A'})...`);
                switch (intent) {
                    case 'request_restaurant_recommendation':
                        googlePlacesData = await googlePlaces.getNearbyRestaurants(locationString, 3000, cuisineType); break;
                    case 'request_attraction_recommendation':
                        googlePlacesData = await googlePlaces.getNearbyAttractions(locationString, 5000); break;
                    case 'request_transport_recommendation':
                        googlePlacesData = await googlePlaces.getTransportationOptions(locationString, 3000); break;
                }
                const resultCount = googlePlacesData ? (Array.isArray(googlePlacesData) ? googlePlacesData.length : (typeof googlePlacesData === 'object' ? Object.keys(googlePlacesData).length : 0)) : 0;
                console.log(`[Deepseek] <<< Google Places retornou ${resultCount} resultados (estrutura pode variar).`);

            } catch (error) {
                 console.error(`[Deepseek] !!! Erro ao chamar Google Places: ${error.message}`);
                 placesFetchError = "tive um problema ao buscar informações de locais.";
                 googlePlacesData = null;
            }
        } else if (!locationString && ['request_restaurant_recommendation', 'request_attraction_recommendation', 'request_transport_recommendation'].includes(intent)) {
             console.warn("[Deepseek] !!! Busca Google Places abortada: Endereço incompleto.");
             placesFetchError = "não tenho endereço suficiente para buscar locais.";
        } else {
             console.log("[Deepseek] Nenhuma busca no Google Places necessária.");
        }

        // ***** PASSO 3: Construir o Prompt Final para a IA *****
        let finalUserPrompt = `Hóspede Pergunta: "${prompt}"\n\n`;
        if (googlePlacesData && ( (Array.isArray(googlePlacesData) && googlePlacesData.length > 0) || (typeof googlePlacesData === 'object' && Object.values(googlePlacesData).some(list => Array.isArray(list) && list.length > 0)) ) ) {
             finalUserPrompt += `Contexto Adicional da Busca por Locais Próximos:\n`;
             let foundResults = false;
             if (intent === 'request_restaurant_recommendation' && Array.isArray(googlePlacesData) && googlePlacesData.length > 0) {
                 finalUserPrompt += "*Restaurantes Encontrados:*\n"; googlePlacesData.slice(0, 3).forEach((p, i) => { const price = p.priceLevel ? '€'.repeat(p.priceLevel) : ''; const open = p.openNow === true ? '(Aberto agora)' : (p.openNow === false ? '(Fechado agora)' : ''); finalUserPrompt += ` ${i+1}. ${p.name} (${p.rating?.toFixed(1)}★ ${price}) ${p.address} ${open}\n`;}); foundResults = true;
             } else if (intent === 'request_attraction_recommendation' && Array.isArray(googlePlacesData) && googlePlacesData.length > 0) {
                 finalUserPrompt += "*Atrações Encontradas:*\n"; googlePlacesData.slice(0, 3).forEach((p, i) => finalUserPrompt += ` ${i+1}. ${p.name} - ${p.address}\n`); foundResults = true;
             } else if (intent === 'request_transport_recommendation' && typeof googlePlacesData === 'object' && Object.values(googlePlacesData).some(list => Array.isArray(list) && list.length > 0)) {
                 finalUserPrompt += "*Opções de Transporte Encontradas:*\n"; const labels = { bus_station: 'Ônibus', subway_station: 'Metrô', train_station: 'Trem', taxi_stand: 'Táxi' }; for (const [type, places] of Object.entries(googlePlacesData)) { if (Array.isArray(places) && places.length > 0) { finalUserPrompt += `- ${labels[type] || type}: ${places.slice(0, 2).map(p => p.name).join(', ')}\n`; } } foundResults = true;
             }
             if (!foundResults) { finalUserPrompt += " -> *Não foram encontrados locais relevantes na busca.*\n"; }
             finalUserPrompt += "\n";
        } else if (googlePlacesData && !placesFetchError) { // Se não houve erro, mas veio vazio
             finalUserPrompt += "Contexto Adicional da Busca por Locais Próximos:\n -> *Não foram encontrados locais relevantes na busca.*\n\n";
        } else if (placesFetchError) {
             finalUserPrompt += `Contexto Adicional: Houve um problema na busca por locais (${placesFetchError})\n\n`;
        }
        // Instrução Final Clara para a IA, incluindo o idioma detectado
        finalUserPrompt += `Instrução Final: Responda à pergunta do hóspede na linguagem **${detectedLanguage.toUpperCase()}**. Siga todas as outras instruções (sobre intenção '${intent}', tom, formato, etc.) fornecidas no System Prompt e use o contexto adicional se relevante.`;

        // ***** PASSO 4: Chamar a IA para a Resposta Final *****
        console.log(`[Deepseek] Gerando resposta final em ${detectedLanguage.toUpperCase()}...`);
        let retries = 3;
        let lastError = null;
        let aiResponseText = ''; // Para guardar a resposta bem-sucedida

        while (retries > 0) {
            try {
                const finalResponse = await axios.post(
                    DEEPSEEK_API_ENDPOINT,
                    {
                        messages: [ { role: 'system', content: buildSystemPrompt(accommodationInfo) }, { role: 'user', content: finalUserPrompt } ],
                        model: 'deepseek-chat', temperature: 0.7, max_tokens: 1024
                    },
                    { headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${DEEPSEEK_API_KEY}` }, timeout: 60000, maxContentLength: 10*1024*1024, maxBodyLength: 10*1024*1024 }
                );

                if (finalResponse.data?.choices?.[0]?.message?.content) {
                    aiResponseText = finalResponse.data.choices[0].message.content.trim();
                    if (aiResponseText) {
                        console.log("[Deepseek] Resposta final da IA OK.");

                        // <<< REGISTRO DA MÉTRICA APÓS SUCESSO >>>
                        // Usa o accommodation_code que foi validado no início da função
                        const metricData = {
                            accommodationCode: accommodationInfo.accommodation_code,
                            intent: intent,
                            language: detectedLanguage,
                            responseLength: aiResponseText.length,
                            userQuery: prompt
                        };
                        // Chama sem await para não bloquear
                        recordInteractionMetric(metricData).catch(err => console.error("Erro não bloqueante ao gravar métrica:", err));
                        // <<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<

                        // Retorna o objeto com a resposta BEM SUCEDIDA
                        return {
                            responseMessage: limitMessageSize(aiResponseText),
                            detectedLanguage: detectedLanguage // Garante que está retornando o objeto
                        };
                    } else { throw new Error('Resposta da IA estava vazia.'); }
                } else { throw new Error('Estrutura de resposta inválida da IA.'); }

            } catch (error) { // Captura erro da chamada Axios ou do processamento da resposta
                lastError = error;
                retries--;
                const isNetworkError = error.code === 'ECONNRESET' || error.code === 'ECONNABORTED' || error.code === 'ETIMEDOUT' || error.message?.includes('timeout');
                const isRateLimit = error.response?.status === 429;
                if (!isNetworkError && !isRateLimit) { console.error("[Deepseek] Erro não recuperável IA final:", error.response ? JSON.stringify(error.response.data) : error.message); break; }
                if (retries > 0) { const delay = (3 - retries) * (isRateLimit ? 5000 : 2000); console.log(`[Deepseek] Falha IA final (${error.message||error.code}), retrying em ${delay/1000}s...`); await new Promise(r => setTimeout(r, delay)); }
            }
        } // Fim do while (retries)

        // Se saiu do loop por falha em todas as tentativas
        console.error("[Deepseek] Falha ao gerar resposta final após múltiplas tentativas:", lastError?.message);
        throw new Error(`Falha na geração da resposta final. Lang: ${detectedLanguage}`); // <<< Usa detectedLanguage

    } catch (error) { // Captura erros ocorridos ANTES do loop final ou erros relançados
        console.error('[Deepseek] Erro crítico na função generateResponse:', error.message);
        // CORREÇÃO FINAL: Usa detectedLanguage que está no escopo correto aqui
        const langWithError = error.message?.includes('Lang:') ? error.message.split('Lang: ')[1] : detectedLanguage; // <<< Usa detectedLanguage
        // Relança o erro para ser capturado no twilio.js, mantendo o idioma correto
        throw new Error(`Erro ao processar solicitação. Lang: ${langWithError}`); // <<< Usa langWithError (derivado de detectedLanguage)
    }
}


module.exports = {
    generateResponse, // Exporta a função principal
    // limitMessageSize não precisa ser exportado se só for usado aqui dentro
};