const MessageBuilder = require('./messageBuilder');

class MessageHandler {
    constructor(client, phoneNumber, sessionManager, languageManager) {
        this.client = client;
        this.phoneNumber = phoneNumber;
        this.sessionManager = sessionManager;
        this.languageManager = languageManager;
        this.messageBuilder = new MessageBuilder();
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
}

module.exports = MessageHandler;