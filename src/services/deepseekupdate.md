// COLE ESTA FUNÇÃO NO LUGAR DA classifyIntent EXISTENTE EM services/deepseek.js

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