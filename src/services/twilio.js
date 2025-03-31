const twilio = require('twilio');
const { getAccommodationInfo } = require('./supabase');
const { generateResponse, limitMessageSize } = require('./deepseek');

/**
 * TwilioWhatsAppBot - Class responsible for handling WhatsApp messaging through Twilio
 * Manages user sessions, message handling, and responses for the accommodation booking system
 */
class TwilioWhatsAppBot {
    constructor() {
        // Initialize Twilio client with credentials from environment variables
        this.client = twilio(process.env.TWILIO_ACCOUNT_SID, process.env.TWILIO_AUTH_TOKEN);
        this.phoneNumber = process.env.TWILIO_PHONE_NUMBER;
        // Store user sessions in memory
        this.sessions = new Map();
        
        // Cleanup inactive sessions every hour to prevent memory leaks
        setInterval(() => this.cleanupSessions(), 60 * 60 * 1000);
    }

    /**
     * Removes sessions that have been inactive for more than 24 hours
     */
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

    /**
     * Sends a WhatsApp message, handling message size limits and splitting if necessary
     * @param {string} to - Recipient phone number
     * @param {string} message - Message content to send
     */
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

    /**
     * Main entry point for handling incoming WhatsApp messages
     * Processes commands, maintains sessions, and routes messages
     * @param {Object} body - Twilio webhook request body
     */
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

    /**
     * Handles the initial #CODE command to start a new session
     * @param {string} from - Sender's phone number
     * @param {string} code - Accommodation code
     */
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

    /**
     * Builds the trilingual welcome message with accommodation details
     * @param {Object} accommodationInfo - Accommodation information
     * @param {string} checkIn - Check-in time
     * @param {string} checkOut - Check-out time
     * @returns {string} Formatted welcome message in PT, EN, and ES
     */
    buildWelcomeMessage(accommodationInfo, checkIn, checkOut) {
        const address = `${accommodationInfo.street}, ${accommodationInfo.number}, ${accommodationInfo.district}, ${accommodationInfo.city}`;
        const postalCode = accommodationInfo.postal_code;
        
        return `✨ Bem-vindo ao ${accommodationInfo.name}! ✨  

📍 *Endereço:* ${address} - CEP: ${postalCode}  

👋 Olá! Sou *Hosty*, seu assistente virtual 24/7. Posso te ajudar com:  
- 🏠 Alojamento  
- 🍽️ Restaurantes & atrações  
- 🚖 Transporte  
- 📜 Regras & horários  

🌍 *Atendo em vários idiomas, mas alguns podem ter limitações.*

--------------------------  

✨ *Welcome to ${accommodationInfo.name}!* ✨  

📍 *Address:* ${address} - ZIP: ${postalCode}  

👋 Hi! I'm *Hosty*, your 24/7 virtual assistant. I can help with:  
- 🏠 Accommodation  
- 🍽️ Restaurants & attractions  
- 🚖 Transport  
- 📜 Rules & schedules  

🌍 *I support multiple languages, but some may have limitations.*

--------------------------  

✨ *¡Bienvenido a ${accommodationInfo.name}!* ✨  

📍 *Dirección:* ${address} - CP: ${postalCode}  

👋 ¡Hola! Soy *Hosty*, tu asistente virtual 24/7. Puedo ayudarte con:  
- 🏠 Alojamiento  
- 🍽️ Restaurantes & atracciones  
- 🚖 Transporte  
- 📜 Reglas & horarios  

🌍 *Atiendo en varios idiomas, pero algunos pueden tener limitaciones.* `;
    }
    // Add this to your handleTextMessage method in the TwilioWhatsAppBot class
    
    /**
     * Processes text messages and generates appropriate responses
     * Handles different types of queries (restaurants, attractions, transport)
     * @param {string} from - Sender's phone number
     * @param {string} text - Message content
     */
    async handleTextMessage(from, text) {
        try {
            // Get user session
            const session = this.sessions.get(from);
            if (!session?.accommodationInfo) {
                await this.sendMessage(from, 'Por favor, inicie a conversa enviando #CÓDIGO_DO_ALOJAMENTO');
                return;
            }
    
            // Query patterns for different types of requests
            const queryPatterns = {
                restaurant: /restaurante|comer|jantar|almoço|café|bar|comida|culinária|gastronomia|pizzaria|lanchonete|padaria|doceria|sorveteria|delivery|ifood|food|refeição|petisco|happy\s*hour/,
                attraction: /turismo|visitar|atrações?|pontos?\s*turísticos?|o\s*que\s*fazer|museu|parque|praia|shopping|teatro|cinema|igreja|catedral|monumento|centro\s*histórico|praça|feira|mercado|galeria|exposição|show|evento/,
                transport: /aeroporto|chegar|transporte|ônibus|metrô|táxi|uber|99|cabify|como\s*chegar|estação|trem|transfer|shuttle|mobilidade|aluguel\s*de\s*carro|locadora|bicicleta|bike|patinete|van|terminal|rodoviária/
            };
            
            // Patterns for specific cuisine types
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