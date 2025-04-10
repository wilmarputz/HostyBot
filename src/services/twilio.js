/**
 * services/twilio.js
 * (VERSÃO CORRIGIDA E LIMPA - 10/Abr/2025)
 *
 * Gerencia a comunicação via WhatsApp usando Twilio.
 * Lida com sessões de usuário, recebe mensagens, chama o serviço deepseek
 * para processamento e envia respostas. Usa o idioma detectado por deepseek.
 */

const twilio = require('twilio');
// Verifica se as funções estão sendo importadas corretamente do supabase.js
const { getAccommodationInfo } = require('./supabase');
// generateResponse agora retorna um objeto { responseMessage, detectedLanguage }
const { generateResponse } = require('./deepseek');

class TwilioWhatsAppBot {
    constructor() {
        // Inicializa cliente Twilio e armazena sessões
        if (!process.env.TWILIO_ACCOUNT_SID || !process.env.TWILIO_AUTH_TOKEN || !process.env.TWILIO_PHONE_NUMBER) {
            // É crucial ter essas variáveis definidas
            console.error("[TwilioBot] ERRO FATAL: Variáveis de ambiente da Twilio não configuradas! Verifique TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_PHONE_NUMBER.");
            throw new Error("Variáveis de ambiente da Twilio não configuradas!");
        }
        try {
            this.client = twilio(process.env.TWILIO_ACCOUNT_SID, process.env.TWILIO_AUTH_TOKEN);
            this.phoneNumber = process.env.TWILIO_PHONE_NUMBER;
            this.sessions = new Map(); // Armazena sessões de usuário { accommodationCode, accommodationInfo, lastActivity }

            // Limpeza periódica de sessões inativas
            setInterval(() => this.cleanupSessions(), 60 * 60 * 1000); // A cada hora
            console.log("[TwilioBot] Bot inicializado com sucesso.");
        } catch (initError) {
             console.error("[TwilioBot] ERRO FATAL na inicialização do cliente Twilio:", initError.message);
             throw initError; // Interrompe a execução se não puder inicializar
        }
    }

    /**
     * Remove sessões inativas por mais de 24 horas.
     */
    cleanupSessions() {
        const now = Date.now();
        const expirationTime = 24 * 60 * 60 * 1000; // 24 horas em milissegundos
        let cleanedCount = 0;
        for (const [from, session] of this.sessions.entries()) {
            if (now - session.lastActivity > expirationTime) {
                this.sessions.delete(from);
                cleanedCount++;
            }
        }
        if (cleanedCount > 0) {
            console.log(`[TwilioBot] Limpeza: ${cleanedCount} sessões expiradas removidas.`);
        }
    }

    /**
     * Envia uma mensagem via WhatsApp, dividindo-a se exceder o limite.
     * @param {string} to - Número do destinatário (sem 'whatsapp:').
     * @param {string} message - Conteúdo da mensagem.
     */
    async sendMessage(to, message) {
         if (!message || typeof message !== 'string' || message.trim().length === 0) {
            console.warn(`[TwilioBot] Tentativa de enviar mensagem vazia para ${to}. Abortado.`);
            return; // Não envia mensagens vazias
         }

         try {
            const MAX_MESSAGE_LENGTH = 1600; // Limite do WhatsApp
            const recipient = `whatsapp:${to}`;
            const sender = `whatsapp:${this.phoneNumber}`;

            if (message.length <= MAX_MESSAGE_LENGTH) {
                // Envia mensagem única
                const twilioMsg = await this.client.messages.create({ body: message, from: sender, to: recipient });
                console.log(`[TwilioBot] Mensagem (SID: ${twilioMsg.sid}) enviada para ${to}`);
            } else {
                // Mensagem longa, precisa dividir
                console.log(`[TwilioBot] Mensagem longa para ${to}, dividindo...`);
                const parts = [];
                let remainingMessage = message;
                while (remainingMessage.length > 0) {
                    let partSize = Math.min(MAX_MESSAGE_LENGTH - 20, remainingMessage.length); // Reserva espaço para [X/Y]\n
                    if (partSize < remainingMessage.length) {
                        let breakPoint = remainingMessage.lastIndexOf('\n', partSize);
                        if (breakPoint === -1 || breakPoint < partSize * 0.5) {
                            breakPoint = remainingMessage.lastIndexOf(' ', partSize);
                        }
                        if (breakPoint > partSize * 0.7) { partSize = breakPoint; }
                        else { partSize = Math.min(MAX_MESSAGE_LENGTH - 20, remainingMessage.length); }
                    }
                    parts.push(remainingMessage.substring(0, partSize).trim());
                    remainingMessage = remainingMessage.substring(partSize).trim();
                }

                // Envia as partes numeradas com delay
                for (let i = 0; i < parts.length; i++) {
                    const partMessage = `[${i + 1}/${parts.length}]\n${parts[i]}`;
                    const twilioMsgPart = await this.client.messages.create({ body: partMessage, from: sender, to: recipient });
                    console.log(`[TwilioBot] Enviando parte ${i + 1}/${parts.length} (SID: ${twilioMsgPart.sid}) para ${to}`);
                    if (i < parts.length - 1) await new Promise(resolve => setTimeout(resolve, 1200)); // Delay entre partes
                }
                console.log(`[TwilioBot] Mensagem longa enviada completa para ${to}.`);
            }
         } catch (error) {
             // Log de erro melhorado
             console.error(`[TwilioBot] !!! FALHA AO ENVIAR via Twilio API para ${to} !!!`);
             console.error(`[TwilioBot] Twilio Error Code: ${error.code || 'N/A'}`);
             console.error(`[TwilioBot] Twilio Error Status: ${error.status || 'N/A'}`);
             console.error(`[TwilioBot] Twilio Error Message: ${error.message || 'N/A'}`);
             // O erro NÃO é relançado aqui para permitir que o bot continue operando se possível
         }
    }

    /**
     * Ponto de entrada principal para lidar com mensagens recebidas via webhook Twilio.
     * @param {object} body - O corpo da requisição webhook.
     */
    async handleIncomingMessage(body) {
        const from = body.From ? body.From.replace('whatsapp:', '') : null;
        const message = body.Body ? body.Body.trim() : null;
        let languageForStatus = 'pt'; // Idioma padrão inicial

        if (!from || !message) {
            console.warn("[TwilioBot] Mensagem recebida inválida (sem remetente ou corpo). Ignorando.", body);
            return;
        }

        console.log(`[TwilioBot] Mensagem recebida de ${from}: "${message}"`);

        try {
            let session = this.sessions.get(from);

            // Tratamento do Comando de Código (#CODIGO)
            const codeMatch = message.match(/^#([\w-]+)$/); // Permite letras, números e hífen no código
            if (codeMatch) {
                await this.handleStartCommand(from, codeMatch[1].toUpperCase()); // Garante código em maiúsculas
                return;
            }

            // Se não tem sessão e não é comando de código, pede o código
            if (!session || !session.accommodationInfo) { // Verifica se a info da acomodação está carregada
                console.log(`[TwilioBot] Usuário ${from} sem sessão ativa ou completa. Solicitando código.`);
                await this.sendMessage(from, getStatusMessage('noSession', languageForStatus));
                return;
            }

            // Atualiza timestamp da última atividade da sessão
            session.lastActivity = Date.now();
            this.sessions.set(from, session); // Atualiza o Map

            // Processa a mensagem de texto normal usando a sessão existente
            await this.handleTextMessage(from, message, session);

        } catch (error) {
            // Captura erros gerais não tratados nas funções filhas
            console.error(`[TwilioBot] Erro CRÍTICO ao processar mensagem de ${from}:`, error.message); // Loga a mensagem do erro
            // Tenta obter o idioma do erro se deepseek o incluiu, senão usa default
            const langMatch = error.message?.includes('Lang:') ? error.message.match(/Lang:\s*(\w{2})/) : null;
            languageForStatus = langMatch ? langMatch[1] : 'pt';
            await this.sendMessage(from, getStatusMessage('fatalError', languageForStatus));
        }
    }

    /**
     * Lida com o comando inicial #CODIGO para buscar info e iniciar sessão.
     * @param {string} from - Remetente.
     * @param {string} code - Código da acomodação (já em maiúsculas).
     */
    async handleStartCommand(from, code) {
         console.log(`[TwilioBot] Processando comando #START para ${from} com código ${code}`);
         let languageForStatus = 'pt'; // Default
         try {
             await this.sendMessage(from, getStatusMessage('processingCode', languageForStatus));
             const accommodationInfo = await getAccommodationInfo(code); // Busca no Supabase

             if (accommodationInfo) {
                console.log(`[TwilioBot] Código ${code} encontrado para ${from}. Iniciando sessão.`);
                // Armazena dados essenciais na sessão
                this.sessions.set(from, {
                    accommodationCode: code, // Guarda o código usado
                    accommodationInfo: accommodationInfo, // Guarda TODOS os dados retornados
                    lastActivity: Date.now()
                });
                // Envia mensagem de boas-vindas
                const welcomeMessage = this.buildWelcomeMessage(accommodationInfo);
                await this.sendMessage(from, welcomeMessage);
             } else {
                console.log(`[TwilioBot] Código ${code} NÃO encontrado para ${from}.`);
                await this.sendMessage(from, getStatusMessage('codeNotFound', languageForStatus));
             }
         } catch (error) {
             console.error(`[TwilioBot] Erro ao processar comando START para ${from} (código ${code}):`, error);
             await this.sendMessage(from, getStatusMessage('error', languageForStatus)); // Mensagem de erro genérica
         }
     }

    /**
     * Constrói a mensagem de boas-vindas multilíngue.
     * @param {object} accommodationInfo - Informações da acomodação.
     * @returns {string} - Mensagem formatada.
     */
    buildWelcomeMessage(accommodationInfo) {
        // Usa os dados reais da acomodação
        const name = accommodationInfo.name || 'seu alojamento';
        const address = accommodationInfo.street ? `${accommodationInfo.street}, ${accommodationInfo.number || ''}` : 'Endereço não fornecido';
        const cityZip = accommodationInfo.postal_code && accommodationInfo.city ? `${accommodationInfo.postal_code} ${accommodationInfo.city}` : (accommodationInfo.city || '');

        return `✨ Bem-vindo(a) ao ${name}! ✨\n\n📍 ${address}, ${cityZip}\n\n👋 Olá! Sou *Hosty*, seu assistente virtual 24/7. Posso te ajudar com dúvidas sobre a sua estadia, regras, comodidades e dar dicas sobre a área (restaurantes, atrações, transporte).\n\nEm que posso ajudar?\n--------------------------\n✨ *Welcome to ${name}!* ✨\n\n📍 ${address}, ${cityZip}\n\n👋 Hi! I'm *Hosty*, your 24/7 virtual assistant. I'm here to help with questions about your stay, rules, amenities, and provide tips about the area (restaurants, attractions, transport).\nHow can I assist you?\n--------------------------\n✨ *¡Bienvenido(a) a ${name}!* ✨\n\n📍 ${address}, ${cityZip}\n\n👋 ¡Hola! Soy *Hosty*, tu asistente virtual 24/7. Estoy aquí para ayudarte con dudas sobre tu estancia, reglas, servicios y darte consejos sobre la zona (restaurantes, atracciones, transporte).\n¿En qué puedo ayudarte?`;
    }

    /**
     * Processa mensagens de texto normais (após início da sessão).
     * Chama generateResponse e envia a resposta final.
     * @param {string} from - Remetente.
     * @param {string} text - Conteúdo da mensagem.
     * @param {object} session - Objeto da sessão do usuário já validado.
     */
    async handleTextMessage(from, text, session) {
        // Assume que a sessão e accommodationInfo já foram validados em handleIncomingMessage
        let language = 'pt'; // Idioma padrão inicial para status
        try {
            // 1. Envia mensagem de "Processando"
            await this.sendMessage(from, getStatusMessage('processing', language));

            // 2. Chama generateResponse (que retorna { responseMessage, detectedLanguage })
            // Passa o objeto completo accommodationInfo, que inclui o accommodation_code
            const result = await generateResponse(text, session.accommodationInfo);

            // 3. ATUALIZA o idioma com base na resposta da IA
            language = result.detectedLanguage || 'pt';
            console.log(`[TwilioBot] Idioma detectado por Deepseek para ${from}: ${language}`);

            // 4. Verifica se a resposta não está vazia e envia
            if (result.responseMessage && result.responseMessage.trim().length > 0) {
                console.log(`[TwilioBot] Tentando enviar resposta final para ${from}...`);
                await this.sendMessage(from, result.responseMessage);
                console.log(`[TwilioBot] Chamada para sendMessage (resposta final) concluída para ${from}.`);
            } else {
                console.warn(`[TwilioBot] Resposta da IA estava vazia ou inválida para ${from}. Nenhuma mensagem final enviada.`);
                // Enviar uma mensagem de fallback genérica se a IA falhar em responder
                await this.sendMessage(from, getStatusMessage('fallbackError', language)); // Usa idioma detectado se possível
            }

        } catch (error) {
            // Captura erros lançados por generateResponse
            console.error(`[TwilioBot] Erro em handleTextMessage para ${from}:`, error.message);
            // Tenta extrair o idioma da mensagem de erro
            const langMatch = error.message?.includes('Lang:') ? error.message.match(/Lang:\s*(\w{2})/) : null;
            language = langMatch ? langMatch[1] : 'pt'; // Usa idioma do erro ou default 'pt'
            await this.sendMessage(from, getStatusMessage('error', language)); // Envia mensagem de erro genérica
        }
    }

} // Fim da classe TwilioWhatsAppBot


/**
 * Retorna mensagens de status/erro traduzidas.
 * @param {string} type - O tipo de mensagem (ex: 'processing', 'error').
 * @param {string} [language='pt'] - O código ISO 639-1 do idioma ('pt', 'en', 'es').
 * @returns {string} - A mensagem traduzida ou em Português como fallback.
 */
function getStatusMessage(type, language = 'pt') {
    const messages = {
        processing: {
            pt: '⏳ Processando sua solicitação, um momento...',
            en: '⏳ Processing your request, one moment...',
            es: '⏳ Procesando su solicitud, un momento...'
        },
         processingCode: {
            pt: '⏳ Verificando o código, um momento...',
            en: '⏳ Verifying the code, one moment...',
            es: '⏳ Verificando el código, un momento...'
        },
        error: { // Erro durante o processamento pela IA ou busca (tratado)
            pt: '🔧 Desculpe, não consegui processar sua solicitação agora. Você pode tentar reformular ou perguntar novamente em alguns instantes.',
            en: '🔧 Sorry, I couldn\'t process your request right now. You could try rephrasing or asking again in a few moments.',
            es: '🔧 Lo siento, no pude procesar tu solicitud ahora. Podrías intentar reformularla o preguntar de nuevo en unos instantes.'
        },
         fallbackError: { // Erro quando a IA retorna resposta vazia
             pt: '🤔 Desculpe, não consegui encontrar uma resposta para isso no momento.',
             en: '🤔 Sorry, I couldn\'t find an answer for that right now.',
             es: '🤔 Lo siento, no pude encontrar una respuesta para eso en este momento.'
         },
         fatalError: { // Erro inesperado no bot
            pt: '🔧 Ocorreu um problema técnico inesperado. Por favor, tente novamente mais tarde.',
            en: '🔧 An unexpected technical problem occurred. Please try again later.',
            es: '🔧 Ocurrió un problema técnico inesperado. Por favor, inténtalo de nuevo más tarde.'
        },
        noSession: {
            pt: 'Olá! 👋 Para que eu possa ajudar, por favor envie primeiro o código do seu alojamento começando com # (Exemplo: #CODIGO123)',
            en: 'Hi! 👋 So I can help you, please first send your accommodation code starting with # (Example: #CODE123)',
            es: '¡Hola! 👋 Para que pueda ayudarte, por favor envía primero el código de tu alojamiento comenzando con # (Ejemplo: #CODIGO123)'
        },
         codeNotFound: {
            pt: '❌ Código não encontrado. Por favor, verifique se o código está correto e tente novamente.',
            en: '❌ Code not found. Please check if the code is correct and try again.',
            es: '❌ Código no encontrado. Por favor, comprueba si el código es correcto e inténtalo de nuevo.'
        }
        // Outras mensagens podem ser adicionadas aqui
    };

    // Garante fallback seguro para idioma e tipo
    const messageType = messages[type] || messages['error'];
    const supportedLangs = ['pt', 'en', 'es'];
    const finalLang = supportedLangs.includes(language) ? language : 'pt';

    return messageType[finalLang];
}

// Exporta a classe principal do bot
module.exports = TwilioWhatsAppBot;

// O CÓDIGO ANTIGO DE DETECÇÃO DE IDIOMA E PATTERNS FOI REMOVIDO DAQUI