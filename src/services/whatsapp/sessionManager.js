const LanguageManager = require('./languageManager');

class SessionManager {
    constructor() {
        this.sessions = new Map();
        this.sessionTimeout = 24 * 60 * 60 * 1000; // 24 hours
        this.languageManager = new LanguageManager();
        
        // Clean up old sessions every hour
        setInterval(() => this.cleanupSessions(), 60 * 60 * 1000);
    }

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

    getSession(from) {
        const session = this.sessions.get(from);
        if (!session) return null;

        // Check if session has expired
        if (Date.now() - session.lastActivity > this.sessionTimeout) {
            this.sessions.delete(from);
            return null;
        }

        return session;
    }

    setLanguage(from, language) {
        const session = this.sessions.get(from);
        if (session) {
            session.language = language;
            session.lastActivity = Date.now();
            this.sessions.set(from, session);
        }
    }

    getLanguage(from) {
        const session = this.getSession(from);
        return session ? session.language : this.languageManager.defaultLanguage;
    }

    setSession(from, accommodationCode, accommodationInfo, language = null) {
        this.sessions.set(from, {
            accommodationCode,
            accommodationInfo,
            lastActivity: Date.now(),
            language: language || this.languageManager.defaultLanguage
        });
    }

    updateSessionActivity(from) {
        const session = this.sessions.get(from);
        if (session) {
            session.lastActivity = Date.now();
            this.sessions.set(from, session);
        }
    }

    deleteSession(from) {
        this.sessions.delete(from);
    }
}

module.exports = SessionManager;