const express = require('express');
const router = express.Router();
const twilio = require('twilio');

function validateTwilioRequest(req, res, next) {
    const twilioSignature = req.headers['x-twilio-signature'];
    const url = `${req.protocol}://${req.get('host')}${req.originalUrl}`;
    const params = req.body;

    const validator = twilio.webhook(process.env.TWILIO_AUTH_TOKEN);
    
    if (validator(url, params, twilioSignature)) {
        next();
    } else {
        res.status(403).send('Invalid Twilio signature');
    }
}

router.use(validateTwilioRequest);

module.exports = router;