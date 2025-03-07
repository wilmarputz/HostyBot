const twilio = require('twilio');
const { getAccommodationInfo } = require('./supabase');
const { generateResponse } = require('./deepseek');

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
            await this.client.messages.create({
                body: message,
                from: `whatsapp:${this.phoneNumber}`,
                to: `whatsapp:${to}`
            });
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
            ? accommodationInfo.house_rules.join(', ')
            : accommodationInfo.house_rules || 'Pergunte-me sobre as regras da casa!';
            
        // Format languages as a string if it's an array
        const languages = Array.isArray(accommodationInfo.languages)
            ? accommodationInfo.languages.join(', ')
            : accommodationInfo.languages || 'Português, English, Español';
            
        return `✨ *Bem-vindo ao ${accommodationInfo.name}!*\n\n` +
            `Olá! Sou seu assistente virtual e estou aqui para tornar sua estadia incrível! Aqui estão as principais informações:\n\n` +
            `📍 *Localização*\n` +
            `${accommodationInfo.street}, ${accommodationInfo.number}\n` +
            `${accommodationInfo.district ? accommodationInfo.district + ', ' : ''}${accommodationInfo.city}\n` +
            `Código Postal: ${accommodationInfo.postal_code}\n\n` +
            `⏰ *Horários Importantes*\n` +
            `Check-in: ${checkIn}\n` +
            `Check-out: ${checkOut}\n\n` +
            `📱 *Precisa de Ajuda?*\n` +
            `WhatsApp: ${accommodationInfo.whatsapp}\n\n` +
            `🏡 *Regras do Espaço*\n` +
            `${houseRules}\n\n` +
            `🌍 *Idiomas Disponíveis*\n` +
            `${languages}\n\n` +
            `💡 *Dica:* Me faça qualquer pergunta sobre a hospedagem ou a região! Estou aqui para ajudar 24/7!`;
    }
    // Add this to your handleTextMessage method in the TwilioWhatsAppBot class
    
    async handleTextMessage(from, text) {
        try {
            const session = this.sessions.get(from);
            if (!session?.accommodationInfo) {
                await this.sendMessage(from, 'Por favor, inicie a conversa enviando #CÓDIGO_DO_ALOJAMENTO');
                return;
            }
    
            // Check if it's a location-based query
            const isLocationQuery = /restaurante|visitar|turismo|atrações|lugares|próximo|perto|comer|jantar|almoço|café|bar|museu|parque/.test(text.toLowerCase());
            
            try {
                // Show typing indicator for better UX
                if (isLocationQuery) {
                    await this.sendMessage(from, '🔍 Buscando informações sobre lugares próximos...');
                }
                
                const response = await generateResponse(text, session.accommodationInfo);
                await this.sendMessage(from, response);
            } catch (error) {
                console.error('Error generating response:', error);
                
                // Provide a more user-friendly error message
                if (error.message.includes('temporariamente indisponível')) {
                    await this.sendMessage(from, '🔌 Nosso serviço de IA está temporariamente indisponível. Por favor, tente novamente em alguns instantes ou entre em contato com o anfitrião diretamente.');
                } else {
                    await this.sendMessage(from, 'Desculpe, não consegui processar sua mensagem. Por favor, tente novamente ou faça uma pergunta diferente.');
                }
            }
        } catch (error) {
            console.error('Error in handleTextMessage:', error);
            await this.sendMessage(from, 'Desculpe, não consegui processar sua mensagem. Por favor, tente novamente.');
        }
    }
}

module.exports = TwilioWhatsAppBot;