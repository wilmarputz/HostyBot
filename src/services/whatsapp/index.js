const twilio = require('twilio');
const { getAccommodationInfo } = require('../supabase');
const SessionManager = require('./sessionManager');
const MessageHandler = require('./messageHandler');
const MessageProcessor = require('./messageProcessor');
const MessageBuilder = require('./messageBuilder');
const LanguageManager = require('./languageManager');

class WhatsAppBot {
    constructor() {
        this.client = twilio(process.env.TWILIO_ACCOUNT_SID, process.env.TWILIO_AUTH_TOKEN);
        this.phoneNumber = process.env.TWILIO_PHONE_NUMBER;
        this.languageManager = new LanguageManager();
        this.sessionManager = new SessionManager();
        this.messageHandler = new MessageHandler(this.client, this.phoneNumber, this.sessionManager, this.languageManager);
        this.messageProcessor = new MessageProcessor(this.messageHandler, this.sessionManager);
        this.messageBuilder = new MessageBuilder();
    }

    async handleIncomingMessage(body) {
        const from = body.From.replace('whatsapp:', '');
        const message = body.Body;

        try {
            let session = this.sessionManager.getSession(from);
            
            // Check if message is a code
            const codeMatch = message.match(/^#(\w+)$/);
            if (codeMatch) {
                const code = codeMatch[1];
                await this.handleStartCommand(from, code);
                return;
            }

            // Check if message is a language selection
            if (!session?.language && /^[123]$/.test(message)) {
                const language = this.languageManager.getLanguageFromCode(message);
                if (language) {
                    this.sessionManager.setLanguage(from, language);
                    const confirmation = this.languageManager.getMessage('languageSelection.confirmation', language);
                    await this.messageHandler.sendMessage(from, confirmation);
                    return;
                }
            }

            // If no session and no code, ask for code
            if (!session) {
                const noCodeMessage = this.languageManager.getMessage('errors.noCode', this.languageManager.defaultLanguage);
                await this.messageHandler.sendMessage(from, noCodeMessage);
                return;
            }

            // Update session activity
            this.sessionManager.updateSessionActivity(from);

            await this.messageProcessor.handleTextMessage(from, message);
        } catch (error) {
            console.error('Error handling message:', error);
            const errorMessage = this.languageManager.getMessage('errors.technical', this.languageManager.defaultLanguage);
            await this.messageHandler.sendMessage(from, errorMessage);
        }
    }

    async handleStartCommand(from, code) {
        try {
            const accommodationInfo = await getAccommodationInfo(code);
            
            if (accommodationInfo) {
                this.sessionManager.setSession(from, code, accommodationInfo);
                
                // Send language selection prompt
                const languagePrompt = this.languageManager.getMessage('languageSelection.prompt', this.languageManager.defaultLanguage);
                await this.messageHandler.sendMessage(from, languagePrompt);
            } else {
                const invalidCodeMessage = this.languageManager.getMessage('errors.invalidCode', this.languageManager.defaultLanguage);
                await this.messageHandler.sendMessage(from, invalidCodeMessage);
            }
        } catch (error) {
            console.error('Error processing accommodation info:', error);
            const errorMessage = this.languageManager.getMessage('errors.technical', this.languageManager.defaultLanguage);
            await this.messageHandler.sendMessage(from, errorMessage);
        }
    }
}

module.exports = WhatsAppBot;