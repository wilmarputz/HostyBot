const express = require('express');
const router = express.Router();
const twilio = require('twilio');

function validateTwilioRequest(req, res, next) {
    // Skip validation in development environment for easier testing
    if (process.env.NODE_ENV === 'development') {
        return next();
    }

    const twilioSignature = req.headers['x-twilio-signature'];
    // Fix: Use req.headers instead of req.header
    const url = `${req.protocol}://${req.get('host')}${req.originalUrl}`;
    const params = req.body;

    // Create the validator with the auth token
    const validator = twilio.webhook(process.env.TWILIO_AUTH_TOKEN);
    
    // Validate the request
    if (validator(url, params, twilioSignature)) {
        next();
    } else {
        console.error('Invalid Twilio signature', {
            signature: twilioSignature,
            url: url
        });
        res.status(403).send('Invalid Twilio signature');
    }
}

// Apply the validation middleware to all routes
router.use(validateTwilioRequest);

module.exports = router;