const LanguageManager = require('./languageManager');

class MessageBuilder {
    constructor() {
        this.languageManager = new LanguageManager();
    }

    buildWelcomeMessage(accommodationInfo, checkIn, checkOut, language) {
        const params = {
            name: accommodationInfo.name,
            street: accommodationInfo.street,
            number: accommodationInfo.number,
            district: accommodationInfo.district,
            city: accommodationInfo.city,
            postal_code: accommodationInfo.postal_code,
            checkIn,
            checkOut
        };

        const welcomeData = this.languageManager.getMessage('welcome', language);
        
        return `${welcomeData.title.replace('{name}', accommodationInfo.name)}

${welcomeData.intro}

${welcomeData.helpTitle}
${welcomeData.helpItems.map(item => '• ' + item).join('\n')}

${welcomeData.accommodationTitle}
${welcomeData.address}
${accommodationInfo.street}, ${accommodationInfo.number}
${accommodationInfo.district ? accommodationInfo.district + ', ' : ''}${accommodationInfo.city}
${welcomeData.postalCode} ${accommodationInfo.postal_code}

${welcomeData.scheduleTitle}
${welcomeData.checkIn} ${checkIn}
${welcomeData.checkOut} ${checkOut}

${welcomeData.usageTitle}
${welcomeData.usageItems.map(item => '✔️ ' + item).join('\n')}

${welcomeData.examplesTitle}
${welcomeData.examples.map(example => '• ' + example).join('\n')}

${welcomeData.closing}

Olá! Sou o HostyBot, seu assistente virtual 24/7. Estou aqui para tornar sua estadia mais prática e agradável! 😊

📌 *Como Posso Ajudar?*
• Informações sobre o alojamento e comodidades 🏠
• Dicas de restaurantes e atrações próximas 🍽️🎡
• Opções de transporte na região 🚕🚌
• Regras da casa e procedimentos importantes 📜
• Horários e serviços disponíveis ⏰
• Recomendações personalizadas ✨

🏡 *Detalhes do Alojamento*
📍 *Endereço:*
${accommodationInfo.street}, ${accommodationInfo.number}
${accommodationInfo.district ? accommodationInfo.district + ', ' : ''}${accommodationInfo.city}
📮 *Código Postal:* ${accommodationInfo.postal_code}

⏳ *Horários:*
✔️ Check-in: ${checkIn}
✔️ Check-out: ${checkOut}


💡 *Como Usar o HostyBot?*
✔️ Faça perguntas de forma clara e direta
✔️ Use palavras-chave como "restaurante", "turismo", "transporte"
✔️ Peça recomendações específicas (ex: "restaurante italiano próximo")
✔️ Pergunte sobre horários, regras ou comodidades
✔️ Solicite informações sobre a região

🤖 *Exemplos de Perguntas:*
• "Quais são os restaurantes mais próximos?" 🍕
• "Como chego ao centro da cidade?" 🏙️
• "Qual o horário do check-out?" ⏰
• "Tem academia por perto?" 🏋️
• "O que tem para fazer na região?" 🎭

💫 *Estou aqui para ajudar! Pergunte o que quiser!* 😃`;
    }

    buildErrorMessage(error, queryType, language) {
        if (error.message.includes('temporariamente indisponível')) {
            return this.languageManager.getMessage('errors.technical', language);
        }

        return this.languageManager.getMessage('errors.messageProcess', language);

        if (error.message.includes('temporariamente indisponível')) {
            return '🔌 Nosso serviço de IA está temporariamente indisponível. Por favor, tente novamente em alguns instantes ou entre em contato com o anfitrião diretamente.';
        }

        return errorMessage;
    }

    buildTypingIndicator(queryType, language, cuisineType = null) {
        if (queryType === 'restaurant') {
            return cuisineType
                ? `🍽️ Buscando os melhores restaurantes de ${cuisineType} próximos...`
                : '🍽️ Buscando os melhores restaurantes próximos...';
        } else if (queryType === 'attraction') {
            return '🎯 Buscando atrações turísticas próximas...';
        } else if (queryType === 'transport') {
            return '🚌 Buscando opções de transporte próximas...';
        }
        return null;
    }
}

module.exports = MessageBuilder;