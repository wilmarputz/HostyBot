const twilio = require('twilio');
const { getAccommodationInfo } = require('./supabase');
const { generateResponse, limitMessageSize } = require('./deepseek');

class TwilioWhatsAppBot {
    constructor() {
        this.client = twilio(process.env.TWILIO_ACCOUNT_SID, process.env.TWILIO_AUTH_TOKEN);
        this.phoneNumber = process.env.TWILIO_PHONE_NUMBER;
        this.sessions = new Map();
        
        // Clean up old sessions every hour
        setInterval(() => this.cleanupSessions(), 60 * 60 * 1000);
    }

    cleanupSessions() {
        const now = Date.now();
        const expirationTime = 24 * 60 * 60 * 1000; // 24 hours
        
        for (const [from, session] of this.sessions.entries()) {
            if (now - session.lastActivity > expirationTime) {
                console.log('Cleaning up expired session for:', from);
                this.sessions.delete(from);
            }
        }
    }

    async sendMessage(to, message) {
        try {
            const MAX_MESSAGE_LENGTH = 1600; // Limite máximo do WhatsApp
            
            // Se a mensagem for menor que o limite, enviar normalmente
            if (message.length <= MAX_MESSAGE_LENGTH) {
                await this.client.messages.create({
                    body: message,
                    from: `whatsapp:${this.phoneNumber}`,
                    to: `whatsapp:${to}`
                });
                return;
            }
            
            // Dividir a mensagem em partes
            const parts = [];
            let remainingMessage = message;
            
            while (remainingMessage.length > 0) {
                let partSize = Math.min(MAX_MESSAGE_LENGTH - 10, remainingMessage.length); // -10 para acomodar o contador
                
                // Procurar por uma quebra de linha ou espaço próximo ao limite
                if (partSize < remainingMessage.length) {
                    const lastNewline = remainingMessage.lastIndexOf('\n', partSize);
                    const lastSpace = remainingMessage.lastIndexOf(' ', partSize);
                    const breakPoint = Math.max(
                        lastNewline !== -1 ? lastNewline : 0,
                        lastSpace !== -1 ? lastSpace : 0
                    );
                    
                    if (breakPoint > 0) {
                        partSize = breakPoint + 1;
                    }
                }
                
                parts.push(remainingMessage.substring(0, partSize));
                remainingMessage = remainingMessage.substring(partSize).trim();
            }
            
            // Enviar cada parte com numeração
            for (let i = 0; i < parts.length; i++) {
                const partMessage = `[${i + 1}/${parts.length}]\n${parts[i]}`;
                await this.client.messages.create({
                    body: partMessage,
                    from: `whatsapp:${this.phoneNumber}`,
                    to: `whatsapp:${to}`
                });
                
                // Pequeno delay entre mensagens para garantir ordem
                if (i < parts.length - 1) {
                    await new Promise(resolve => setTimeout(resolve, 1000));
                }
            }
        } catch (error) {
            console.error('Error sending WhatsApp message:', error);
            throw error;
        }
    }

    async handleIncomingMessage(body) {
        const from = body.From.replace('whatsapp:', '');
        const message = body.Body;

        try {
            let session = this.sessions.get(from);
            
            // Check if message is a code
            const codeMatch = message.match(/^#(\w+)$/);
            if (codeMatch) {
                const code = codeMatch[1];
                await this.handleStartCommand(from, code);
                return;
            }

            // If no session and no code, ask for code
            if (!session) {
                await this.sendMessage(from, 'Por favor, inicie a conversa enviando #CÓDIGO_DO_ALOJAMENTO');
                return;
            }

            // Update session activity
            session.lastActivity = Date.now();
            this.sessions.set(from, session);

            await this.handleTextMessage(from, message);
        } catch (error) {
            console.error('Error handling message:', error);
            await this.sendMessage(from, '🔧 Estamos com uma instabilidade técnica. Por favor, tente novamente em alguns minutos!');
        }
    }

    async handleStartCommand(from, code) {
        try {
            const accommodationInfo = await getAccommodationInfo(code);
            
            if (accommodationInfo) {
                this.sessions.set(from, {
                    accommodationCode: code,
                    accommodationInfo: accommodationInfo,
                    lastActivity: Date.now()
                });

                const checkIn = accommodationInfo.check_in_time || 'Flexível';
                const checkOut = accommodationInfo.check_out_time || 'Flexível';
                
                const welcomeMessage = this.buildWelcomeMessage(accommodationInfo, checkIn, checkOut);
                await this.sendMessage(from, welcomeMessage);
            } else {
                await this.sendMessage(from, '✨ Ops! Não encontrei esse código no sistema. Verifique se digitou corretamente e tente novamente!');
            }
        } catch (error) {
            console.error('Error processing accommodation info:', error);
            await this.sendMessage(from, '🔧 Estamos com uma instabilidade técnica. Por favor, tente novamente em alguns minutos!');
        }
    }

    buildWelcomeMessage(accommodationInfo, checkIn, checkOut) {
        // Format house_rules as a string if it's an array
        const houseRules = Array.isArray(accommodationInfo.house_rules) 
            ? accommodationInfo.house_rules.join('\n• ')
            : accommodationInfo.house_rules || 'Pergunte-me sobre as regras da casa!';
            
        // Format languages as a string if it's an array
        const languages = Array.isArray(accommodationInfo.languages)
            ? accommodationInfo.languages.join(', ')
            : accommodationInfo.languages || 'Português, English, Español';
            
        return `✨ Bem-vindo ao *${accommodationInfo.name}!*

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
    // Add this to your handleTextMessage method in the TwilioWhatsAppBot class
    
    async handleTextMessage(from, text) {
        try {
            const session = this.sessions.get(from);
            if (!session?.accommodationInfo) {
                await this.sendMessage(from, 'Por favor, inicie a conversa enviando #CÓDIGO_DO_ALOJAMENTO');
                return;
            }
    
            // Define comprehensive query patterns with cuisine types
            const queryPatterns = {
                restaurant: /restaurante|comer|jantar|almoço|café|bar|comida|culinária|gastronomia|pizzaria|lanchonete|padaria|doceria|sorveteria|delivery|ifood|food|refeição|petisco|happy\s*hour/,
                attraction: /turismo|visitar|atrações?|pontos?\s*turísticos?|o\s*que\s*fazer|museu|parque|praia|shopping|teatro|cinema|igreja|catedral|monumento|centro\s*histórico|praça|feira|mercado|galeria|exposição|show|evento/,
                transport: /aeroporto|chegar|transporte|ônibus|metrô|táxi|uber|99|cabify|como\s*chegar|estação|trem|transfer|shuttle|mobilidade|aluguel\s*de\s*carro|locadora|bicicleta|bike|patinete|van|terminal|rodoviária/
            };
            
            // Define cuisine types to detect specific food queries
            const cuisinePatterns = {
                pizza: /pizza|pizzaria|pizzas/i,
                burger: /hamburguer|burger|burguer|lanche|hambúrguer/i,
                sushi: /japonês|japonesa|sushi|japa|sashimi|temaki/i,
                chinese: /chinês|chinesa|china food|comida chinesa/i,
                italian: /italiano|italiana|massa|massas|pasta/i,
                brazilian: /brasileiro|brasileira|feijoada|churrasco/i,
                mexican: /mexicano|mexicana|tacos|burrito|nachos/i,
                indian: /indiano|indiana|curry|tandoori/i,
                vegetarian: /vegetariano|vegano|vegan|natural|orgânico/i,
                seafood: /peixe|mariscos|seafood|pescados|camarão|lagosta/i,
                arabic: /árabe|arábica|shawarma|kebab|falafel/i,
                portuguese: /portuguesa|português|bacalhau|pastel de nata/i
            };
            
            const textLower = text.toLowerCase();
            const isRestaurantQuery = queryPatterns.restaurant.test(textLower);
            const isAttractionQuery = queryPatterns.attraction.test(textLower);
            const isTransportQuery = queryPatterns.transport.test(textLower);
            
            // Detect specific cuisine type
            let cuisineType = null;
            if (isRestaurantQuery) {
                for (const [cuisine, pattern] of Object.entries(cuisinePatterns)) {
                    if (pattern.test(textLower)) {
                        cuisineType = cuisine;
                        break;
                    }
                }
            }
            
            try {
                // Show appropriate typing indicator based on query type
                if (isRestaurantQuery) {
                    if (cuisineType) {
                        await this.sendMessage(from, `🍽️ Buscando os melhores restaurantes de ${cuisineType} próximos...`);
                    } else {
                        await this.sendMessage(from, '🍽️ Buscando os melhores restaurantes próximos...');
                    }
                } else if (isAttractionQuery) {
                    await this.sendMessage(from, '🎯 Buscando atrações turísticas próximas...');
                } else if (isTransportQuery) {
                    await this.sendMessage(from, '🚌 Buscando opções de transporte próximas...');
                }
                
                // Pass the cuisine type to generateResponse
                const response = await generateResponse(text, session.accommodationInfo, cuisineType);
                await this.sendMessage(from, response);
            } catch (error) {
                console.error('Error generating response:', error);
                
                // Provide context-aware error messages
                let errorMessage = '🔧 ';
                if (isRestaurantQuery) {
                    errorMessage += 'Não consegui buscar informações sobre restaurantes no momento.';
                } else if (isAttractionQuery) {
                    errorMessage += 'Não consegui buscar informações sobre atrações turísticas no momento.';
                } else if (isTransportQuery) {
                    errorMessage += 'Não consegui buscar informações sobre transporte no momento.';
                } else {
                    errorMessage += 'Não consegui processar sua mensagem no momento.';
                }
                errorMessage += ' Por favor, tente novamente em alguns instantes.';
                
                if (error.message.includes('temporariamente indisponível')) {
                    await this.sendMessage(from, '🔌 Nosso serviço de IA está temporariamente indisponível. Por favor, tente novamente em alguns instantes ou entre em contato com o anfitrião diretamente.');
                } else {
                    await this.sendMessage(from, errorMessage);
                }
            }
        } catch (error) {
            console.error('Error in handleTextMessage:', error);
            await this.sendMessage(from, 'Desculpe, não consegui processar sua mensagem. Por favor, tente novamente.');
        }
    }
}

module.exports = TwilioWhatsAppBot;