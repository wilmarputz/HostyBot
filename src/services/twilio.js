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
            const language = detectLanguage(text);

            if (!session?.accommodationInfo) {
                await this.sendMessage(from, getStatusMessage('noSession', language));
                return;
            }

            const textLower = text.toLowerCase();
            const isRestaurantQuery = queryPatterns.restaurant[language].test(textLower);
            const isAttractionQuery = queryPatterns.attraction[language].test(textLower);
            const isTransportQuery = queryPatterns.transport[language].test(textLower);

            let cuisineType = null;
            if (isRestaurantQuery) {
                for (const [cuisine, patterns] of Object.entries(cuisinePatterns)) {
                    if (patterns[language].test(textLower)) {
                        cuisineType = cuisine;
                        break;
                    }
                }
            }

            try {
                if (isRestaurantQuery) {
                    await this.sendMessage(from, getStatusMessage('restaurant', language, cuisineType));
                } else if (isAttractionQuery) {
                    await this.sendMessage(from, getStatusMessage('attraction', language));
                } else if (isTransportQuery) {
                    await this.sendMessage(from, getStatusMessage('transport', language));
                }

                const response = await generateResponse(text, session.accommodationInfo, cuisineType, language);
                await this.sendMessage(from, response);
            } catch (error) {
                console.error('Error generating response:', error);

                if (error.message.includes('temporariamente indisponível') || 
                    error.message.includes('temporarily unavailable') || 
                    error.message.includes('temporalmente no disponible')) {
                    await this.sendMessage(from, getStatusMessage('unavailable', language));
                } else {
                    await this.sendMessage(from, getStatusMessage('error', language));
                }
            }
        } catch (error) {
            console.error('Error in handleTextMessage:', error);
            await this.sendMessage(from, getStatusMessage('error', language));
        }
    }
}

module.exports = TwilioWhatsAppBot;

// Language detection patterns
const languagePatterns = {
    english: /^[a-zA-Z\s\d!@#$%^&*(),.?":{}|<>]*$/,
    spanish: /[áéíóúüñ¿¡]/i,
    portuguese: /[ãõêâôç]/i
};

// Multilingual query patterns
const queryPatterns = {
    restaurant: {
        pt: /restaurante|comer|jantar|almoço|café|bar|comida|culinária|gastronomia|pizzaria|lanchonete|padaria|doceria|sorveteria|delivery|ifood|food|refeição|petisco|happy\s*hour/i,
        en: /restaurant|eat|dinner|lunch|coffee|bar|food|cuisine|gastronomy|pizzeria|cafe|bakery|dessert|ice\s*cream|delivery|meal|snack|happy\s*hour/i,
        es: /restaurante|comer|cenar|almuerzo|café|bar|comida|cocina|gastronomía|pizzería|cafetería|panadería|postre|helado|delivery|comida|merienda|happy\s*hour/i
    },
    attraction: {
        pt: /turismo|visitar|atrações?|pontos?\s*turísticos?|o\s*que\s*fazer|museu|parque|praia|shopping|teatro|cinema|igreja|catedral|monumento|centro\s*histórico|praça|feira|mercado|galeria|exposição|show|evento/i,
        en: /tourism|visit|attractions?|tourist\s*spots?|what\s*to\s*do|museum|park|beach|mall|theater|cinema|church|cathedral|monument|historic\s*center|square|fair|market|gallery|exhibition|show|event/i,
        es: /turismo|visitar|atracciones?|puntos?\s*turísticos?|qué\s*hacer|museo|parque|playa|centro\s*comercial|teatro|cine|iglesia|catedral|monumento|centro\s*histórico|plaza|feria|mercado|galería|exposición|espectáculo|evento/i
    },
    transport: {
        pt: /aeroporto|chegar|transporte|ônibus|metrô|táxi|uber|99|cabify|como\s*chegar|estação|trem|transfer|shuttle|mobilidade|aluguel\s*de\s*carro|locadora|bicicleta|bike|patinete|van|terminal|rodoviária/i,
        en: /airport|arrive|transport|bus|subway|metro|taxi|uber|99|cabify|how\s*to\s*get|station|train|transfer|shuttle|mobility|car\s*rental|rental|bicycle|bike|scooter|van|terminal|bus\s*station/i,
        es: /aeropuerto|llegar|transporte|autobús|metro|taxi|uber|99|cabify|cómo\s*llegar|estación|tren|transfer|shuttle|movilidad|alquiler\s*de\s*coche|alquiler|bicicleta|bici|patinete|van|terminal|estación\s*de\s*autobuses/i
    }
};

// Multilingual cuisine patterns
const cuisinePatterns = {
    pizza: {
        pt: /pizza|pizzaria|pizzas/i,
        en: /pizza|pizzeria|pizzas/i,
        es: /pizza|pizzería|pizzas/i
    },
    burger: {
        pt: /hamburguer|burger|burguer|lanche|hambúrguer/i,
        en: /hamburger|burger|sandwich/i,
        es: /hamburguesa|burger|bocadillo/i
    },
    sushi: {
        pt: /japonês|japonesa|sushi|japa|sashimi|temaki/i,
        en: /japanese|sushi|sashimi|temaki/i,
        es: /japonés|japonesa|sushi|sashimi|temaki/i
    },
    chinese: {
        pt: /chinês|chinesa|china\s*food|comida\s*chinesa/i,
        en: /chinese|china\s*food|chinese\s*food/i,
        es: /chino|china|comida\s*china/i
    },
    italian: {
        pt: /italiano|italiana|massa|massas|pasta/i,
        en: /italian|pasta|noodles/i,
        es: /italiano|italiana|pasta|fideos/i
    },
    brazilian: {
        pt: /brasileiro|brasileira|feijoada|churrasco/i,
        en: /brazilian|feijoada|barbecue/i,
        es: /brasileño|brasileña|feijoada|churrasco/i
    },
    mexican: {
        pt: /mexicano|mexicana|tacos|burrito|nachos/i,
        en: /mexican|tacos|burrito|nachos/i,
        es: /mexicano|mexicana|tacos|burrito|nachos/i
    },
    indian: {
        pt: /indiano|indiana|curry|tandoori/i,
        en: /indian|curry|tandoori/i,
        es: /indio|india|curry|tandoori/i
    },
    vegetarian: {
        pt: /vegetariano|vegano|vegan|natural|orgânico/i,
        en: /vegetarian|vegan|natural|organic/i,
        es: /vegetariano|vegano|natural|orgánico/i
    },
    seafood: {
        pt: /peixe|mariscos|seafood|pescados|camarão|lagosta/i,
        en: /fish|seafood|shellfish|shrimp|lobster/i,
        es: /pescado|mariscos|seafood|camarón|langosta/i
    },
    arabic: {
        pt: /árabe|arábica|shawarma|kebab|falafel/i,
        en: /arabic|arabian|shawarma|kebab|falafel/i,
        es: /árabe|arábica|shawarma|kebab|falafel/i
    },
    portuguese: {
        pt: /portuguesa|português|bacalhau|pastel\s*de\s*nata/i,
        en: /portuguese|cod|custard\s*tart/i,
        es: /portuguesa|portugués|bacalao|pastel\s*de\s*nata/i
    }
};

// Detect message language
function detectLanguage(text) {
    if (languagePatterns.spanish.test(text)) return 'es';
    if (languagePatterns.portuguese.test(text)) return 'pt';
    return 'en'; // Default to English if no specific patterns are found
}

// Get status message based on language
function getStatusMessage(type, language, cuisineType = null) {
    const messages = {
        restaurant: {
            pt: cuisineType ? `🍽️ Buscando os melhores restaurantes de ${cuisineType} próximos...` : '🍽️ Buscando os melhores restaurantes próximos...',
            en: cuisineType ? `🍽️ Looking for the best ${cuisineType} restaurants nearby...` : '🍽️ Looking for the best restaurants nearby...',
            es: cuisineType ? `🍽️ Buscando los mejores restaurantes de ${cuisineType} cercanos...` : '🍽️ Buscando los mejores restaurantes cercanos...'
        },
        attraction: {
            pt: '🎯 Buscando atrações turísticas próximas...',
            en: '🎯 Looking for tourist attractions nearby...',
            es: '🎯 Buscando atracciones turísticas cercanas...'
        },
        transport: {
            pt: '🚌 Buscando opções de transporte próximas...',
            en: '🚌 Looking for transport options nearby...',
            es: '🚌 Buscando opciones de transporte cercanas...'
        },
        error: {
            pt: '🔧 Não consegui processar sua mensagem no momento. Por favor, tente novamente.',
            en: '🔧 I couldn\'t process your message at the moment. Please try again.',
            es: '🔧 No pude procesar tu mensaje en este momento. Por favor, inténtalo de nuevo.'
        },
        noSession: {
            pt: 'Por favor, inicie a conversa enviando #CÓDIGO_DO_ALOJAMENTO',
            en: 'Please start the conversation by sending #ACCOMMODATION_CODE',
            es: 'Por favor, inicia la conversación enviando #CÓDIGO_DE_ALOJAMIENTO'
        },
        unavailable: {
            pt: '🔌 Nosso serviço de IA está temporariamente indisponível. Por favor, tente novamente em alguns instantes ou entre em contato com o anfitrião diretamente.',
            en: '🔌 Our AI service is temporarily unavailable. Please try again in a few moments or contact the host directly.',
            es: '🔌 Nuestro servicio de IA está temporalmente no disponible. Por favor, inténtalo de nuevo en unos momentos o contacta directamente con el anfitrión.'
        }
    };
    return messages[type][language];
}