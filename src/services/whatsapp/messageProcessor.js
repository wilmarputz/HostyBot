const QueryPatterns = require('./queryPatterns');
const MessageBuilder = require('./messageBuilder');
const { generateResponse } = require('../deepseek');

class MessageProcessor {
    constructor(messageHandler, sessionManager) {
        this.messageHandler = messageHandler;
        this.sessionManager = sessionManager;
        this.messageBuilder = new MessageBuilder();
    }

    async handleIncomingMessage(from, body) {
        const message = body.Body;

        try {
            // Check if message is a code
            const codeMatch = message.match(/^#(\w+)$/);
            if (codeMatch) {
                const code = codeMatch[1];
                await this.handleStartCommand(from, code);
                return;
            }

            await this.handleTextMessage(from, message);
        } catch (error) {
            console.error('Error handling message:', error);
            await this.messageHandler.sendMessage(from, '🔧 Estamos com uma instabilidade técnica. Por favor, tente novamente em alguns minutos!');
        }
    }

    async handleTextMessage(from, text) {
        try {
            // Handle language selection
            if (/^[1-3]$/.test(text)) {
                const languageMap = {
                    '1': 'pt',
                    '2': 'en',
                    '3': 'es'
                };
                const language = languageMap[text];
                if (language) {
                    const session = this.sessionManager.getSession(from);
                    if (session) {
                        this.sessionManager.setLanguage(from, language);
                        const confirmation = this.sessionManager.languageManager.getMessage('languageSelection.confirmation', language);
                        await this.messageHandler.sendMessage(from, confirmation);
                        
                        // Send welcome message after language selection
                        const welcomeMessage = this.messageBuilder.buildWelcomeMessage(session.accommodationInfo, session.language);
                        await this.messageHandler.sendMessage(from, welcomeMessage);
                    }
                    return;
                }
            }

            const session = this.sessionManager.getSession(from);
            if (!session) {
                await this.messageHandler.sendMessage(from, this.messageBuilder.buildErrorMessage(
                    new Error('no_session'),
                    null,
                    this.sessionManager.languageManager.defaultLanguage
                ));
                return;
            }

            const textLower = text.toLowerCase();
            const queryTypes = QueryPatterns.detectQueryTypes(textLower);
            const cuisineType = QueryPatterns.detectCuisineType(textLower);

            const isRestaurantQuery = queryTypes.includes('restaurant');
            const isAttractionQuery = queryTypes.includes('attraction');
            const isTransportQuery = queryTypes.includes('transport');

            try {
                // Show typing indicator
                const typingIndicator = this.messageBuilder.buildTypingIndicator(
                    isRestaurantQuery ? 'restaurant' : 
                    isAttractionQuery ? 'attraction' : 
                    isTransportQuery ? 'transport' : null,
                    session.language,
                    cuisineType
                );

                if (typingIndicator) {
                    await this.messageHandler.sendMessage(from, typingIndicator);
                }

                // Generate and send response
                const response = await generateResponse(text, session.accommodationInfo, cuisineType);
                const formattedResponse = this.messageBuilder.formatResponse(response, session.language);
                await this.messageHandler.sendMessage(from, formattedResponse);
            } catch (error) {
                console.error('Error generating response:', error);
                const errorMessage = this.messageBuilder.buildErrorMessage(
                    error,
                    isRestaurantQuery ? 'restaurant' : 
                    isAttractionQuery ? 'attraction' : 
                    isTransportQuery ? 'transport' : null,
                    session.language
                );
                await this.messageHandler.sendMessage(from, errorMessage);
            }
        } catch (error) {
            console.error('Error in handleTextMessage:', error);
            const session = this.sessionManager.getSession(from);
            const errorMessage = this.messageBuilder.buildErrorMessage(
                error,
                null,
                session ? session.language : this.sessionManager.languageManager.defaultLanguage
            );
            await this.messageHandler.sendMessage(from, errorMessage);
        }
    }
}

module.exports = MessageProcessor;