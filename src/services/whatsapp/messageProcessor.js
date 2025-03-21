const QueryPatterns = require('./queryPatterns');
const MessageBuilder = require('./messageBuilder');
const { generateResponse } = require('../deepseek');

class MessageProcessor {
    constructor(messageHandler) {
        this.messageHandler = messageHandler;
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
            const session = this.sessionManager.getSession(from);
            if (!session?.accommodationInfo) {
                await this.messageHandler.sendMessage(from, 'Por favor, inicie a conversa enviando #CÓDIGO_DO_ALOJAMENTO');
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
                const typingIndicator = MessageBuilder.buildTypingIndicator(
                    isRestaurantQuery ? 'restaurant' : 
                    isAttractionQuery ? 'attraction' : 
                    isTransportQuery ? 'transport' : null,
                    cuisineType
                );

                if (typingIndicator) {
                    await this.messageHandler.sendMessage(from, typingIndicator);
                }

                // Generate and send response
                const response = await generateResponse(text, session.accommodationInfo, cuisineType);
                await this.messageHandler.sendMessage(from, response);
            } catch (error) {
                console.error('Error generating response:', error);
                const errorMessage = MessageBuilder.buildErrorMessage(
                    error,
                    isRestaurantQuery ? 'restaurant' : 
                    isAttractionQuery ? 'attraction' : 
                    isTransportQuery ? 'transport' : null
                );
                await this.messageHandler.sendMessage(from, errorMessage);
            }
        } catch (error) {
            console.error('Error in handleTextMessage:', error);
            await this.messageHandler.sendMessage(from, 'Desculpe, não consegui processar sua mensagem. Por favor, tente novamente.');
        }
    }
}

module.exports = MessageProcessor;