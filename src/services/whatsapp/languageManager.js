class LanguageManager {
    constructor() {
        this.languages = {
            pt: require('../../i18n/pt'),
            en: require('../../i18n/en'),
            es: require('../../i18n/es')
        };
        this.defaultLanguage = 'pt';
    }

    getMessage(key, language, params = {}) {
        const langData = this.languages[language] || this.languages[this.defaultLanguage];
        const keys = key.split('.');
        let message = keys.reduce((obj, k) => obj && obj[k], langData);

        if (!message) {
            message = keys.reduce((obj, k) => obj && obj[k], this.languages[this.defaultLanguage]);
        }

        if (typeof message === 'string') {
            return this.replaceParams(message, params);
        }

        return message;
    }

    replaceParams(message, params) {
        return Object.entries(params).reduce((msg, [key, value]) => {
            return msg.replace(`{${key}}`, value);
        }, message);
    }

    isValidLanguage(language) {
        return Object.keys(this.languages).includes(language);
    }

    getLanguageFromCode(code) {
        switch(code) {
            case '1': return 'pt';
            case '2': return 'en';
            case '3': return 'es';
            default: return null;
        }
    }
}

module.exports = LanguageManager;