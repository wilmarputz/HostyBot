require('dotenv').config();
const express = require('express');
const twilio = require('twilio');
const TwilioWhatsAppBot = require('./src/services/whatsapp');
const { validateEnvironment, PORT } = require('./src/config/environment');

// Initialize Express app
const app = express();
const messageQueue = [];
let isProcessing = false;

// Middleware
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Initialize WhatsApp bot
const whatsappBot = new TwilioWhatsAppBot();

async function processQueue() {
    if (isProcessing || messageQueue.length === 0) return;
    
    isProcessing = true;
    
    while (messageQueue.length > 0) {
        const { body, from } = messageQueue.shift();
        try {
            await whatsappBot.handleIncomingMessage(body);
        } catch (error) {
            console.error('Error processing message for:', from, error);
        }
    }
    
    isProcessing = false;
}

// Twilio WhatsApp webhook - Direct implementation without router middleware
app.post('/webhook/whatsapp', async (req, res) => {
    // Respond immediately to Twilio
    const twiml = new twilio.twiml.MessagingResponse();
    res.writeHead(200, { 'Content-Type': 'text/xml' });
    res.end(twiml.toString());

    try {
        const from = req.body.From;
        console.log('Webhook received:', {
            messageBody: req.body.Body,
            from: from,
            timestamp: new Date().toISOString()
        });
        
        messageQueue.push({
            body: req.body,
            from: from
        });
        
        setTimeout(processQueue, 0);
    } catch (error) {
        console.error('Error queueing message:', error);
    }
});

// Health check endpoint
app.get('/health', (req, res) => {
    res.status(200).json({
        status: 'healthy',
        queueLength: messageQueue.length,
        isProcessing: isProcessing
    });
});

// Error handling middleware
app.use((err, req, res, next) => {
    console.error('Unhandled error:', err);
    res.status(500).json({
        error: 'Internal server error',
        message: process.env.NODE_ENV === 'development' ? err.message : undefined
    });
});

// Start server
async function startServer() {
    try {
        validateEnvironment();
        app.listen(PORT, () => {
            console.log(`HostWise server running on port ${PORT}`);
        });
    } catch (error) {
        console.error('Failed to start server:', error);
        process.exit(1);
    }
}

startServer();

// Graceful shutdown
process.on('SIGTERM', () => {
    console.log('SIGTERM received. Shutting down gracefully...');
    process.exit(0);
});

process.on('SIGINT', () => {
    console.log('SIGINT received. Shutting down gracefully...');
    process.exit(0);
});