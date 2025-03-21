class PromptBuilder {
    static buildStructuredPrompt(prompt, accommodationInfo) {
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
            return this.buildCategoryPrompt(prompt, accommodationInfo, baseLocationInfo, {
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

    static buildCategoryPrompt(prompt, accommodationInfo, baseLocationInfo, categories) {
        const { isTransportQuery, isAmenityQuery, isTouristQuery, isSpecialNeedsQuery } = categories;
        
        if (isTransportQuery) {
            return `🚖 **Informações sobre Transporte**  
${baseLocationInfo}  

**Pergunta do hóspede:** "${prompt}"  

🛣️ **Dicas do Anfitrião:** ${accommodationInfo.transport_tips || 'Não informado'}  

✅ **Por favor, forneça detalhes sobre:**  
1. Opções de transporte disponíveis (Uber, táxi, transporte público).  
2. Tempo médio de deslocamento até os principais pontos de interesse.  
3. Custos aproximados (se aplicável).  
4. Recomendações específicas do anfitrião.  
🎯 **Responda de forma clara e objetiva!**`;
        } else if (isAmenityQuery) {
            return `🏡 **Comodidades e Equipamentos**  
${baseLocationInfo}  

**Pergunta do hóspede:** "${prompt}"  

🔒 **Restrições do Alojamento:** ${accommodationInfo.restrictions || 'Nenhuma'}  

✅ **Informe ao hóspede:**  
1. Se a comodidade solicitada está disponível.  
2. Condições de uso (horários, custos adicionais).  
3. Restrições importantes (se houver).  
🎯 **Seja claro e direto!**`;
        } else if (isTouristQuery) {
            return `🌍 **Atrações Turísticas Próximas**  
${baseLocationInfo}  

**Pergunta do hóspede:** "${prompt}"  

🗺️ **Guia Turístico Disponível?** ${accommodationInfo.tourist_guide ? 'Sim' : 'Não'}  

✅ **Forneça detalhes sobre:**  
1. Principais pontos turísticos próximos.  
2. Distância e opções de transporte.  
3. Horários de funcionamento e custos (se relevante).  
🎯 **Use emojis e seja objetivo!**`;
        } else if (isSpecialNeedsQuery) {
            const accessibilityInfo = Array.isArray(accommodationInfo.accessibility)
                ? accommodationInfo.accessibility.join(', ')
                : accommodationInfo.accessibility || 'Informação não disponível';
                
            return `♿ **Acessibilidade**
${baseLocationInfo}

**Pergunta do hóspede:** "${prompt}"

**Informações de Acessibilidade:** ${accessibilityInfo}

✅ **Forneça detalhes sobre:**
1. Recursos de acessibilidade disponíveis.
2. Adaptações específicas para necessidades especiais.
3. Recomendações e limitações importantes.
🎯 **Seja claro e objetivo!**`;
        }
        
        return `💬 **Pergunta do Hóspede:** "${prompt}"
${baseLocationInfo}
🌎 **Idiomas Suportados:** ${Array.isArray(accommodationInfo.languages) ? accommodationInfo.languages.join(', ') : accommodationInfo.languages || 'Português'}`;
    }

    static buildSystemPrompt(accommodationInfo) {
        const houseRules = Array.isArray(accommodationInfo.house_rules) 
            ? accommodationInfo.house_rules.join('\n- ')
            : accommodationInfo.house_rules || 'Informação não disponível';
            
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
- Seja amigável, prestativo e EXTREMAMENTE conciso
- Limite suas respostas a no máximo 1500 caracteres
- Responda em Português, a menos que o hóspede pergunte em outro idioma
- Use emojis para tornar suas respostas mais atraentes
- Formate suas respostas com marcadores e seções quando apropriado
- Sempre priorize a precisão das informações
- Para roteiros turísticos, limite-se a 3-5 sugestões no máximo
- Para restaurantes, limite-se a 3 sugestões no máximo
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
Regras da casa: ${houseRules}`;
    }
}

module.exports = PromptBuilder;