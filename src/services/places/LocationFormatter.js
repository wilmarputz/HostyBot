class LocationFormatter {
    /**
     * Detects postal code type (Brazilian or Portuguese)
     * @param {string} postalCode - The postal code to check
     * @returns {string} - 'BR' for Brazilian, 'PT' for Portuguese, or null if invalid
     */
    detectPostalCodeType(postalCode) {
        if (!postalCode) return null;
        
        // Remove any non-digit characters
        const cleanPostalCode = postalCode.replace(/D/g, '');
        
        // Brazilian postal code: 8 digits (CEP)
        if (/^\d{8}$/.test(cleanPostalCode)) {
            return 'BR';
        }
        
        // Portuguese postal code: 7 digits (Código Postal)
        if (/^\d{7}$/.test(cleanPostalCode)) {
            return 'PT';
        }
        
        // Portuguese postal code with hyphen: 4 digits + hyphen + 3 digits
        if (/^\d{4}-\d{3}$/.test(postalCode)) {
            return 'PT';
        }
        
        return null;
    }

    /**
     * Format location string with emphasis on postal code for better geocoding
     * @param {string} location - The full address
     * @param {string} postalCode - The postal code
     * @returns {string} - Formatted location string
     */
    formatLocationWithPostalCode(location, postalCode) {
        if (!postalCode) return location;
        
        const cleanPostalCode = postalCode.replace(/\D/g, '');
        const postalCodeType = this.detectPostalCodeType(postalCode);
        
        if (postalCodeType === 'BR') {
            // Format: XXXXX-XXX for Brazilian postal codes
            const formattedPostalCode = `${cleanPostalCode.substring(0, 5)}-${cleanPostalCode.substring(5)}`;
            return `${formattedPostalCode}, ${location}`;
        } else if (postalCodeType === 'PT') {
            // Format: XXXX-XXX for Portuguese postal codes
            const formattedPostalCode = cleanPostalCode.length === 7 
                ? `${cleanPostalCode.substring(0, 4)}-${cleanPostalCode.substring(4)}`
                : postalCode;
            return `${formattedPostalCode}, ${location}`;
        }
        
        return location;
    }

    /**
     * Extract postal code from location string
     * @param {string} location - The location string to extract postal code from
     * @returns {string|null} - The extracted postal code or null if not found
     */
    extractPostalCode(location) {
        const postalCodeMatch = location.match(/\b(\d{4}-\d{3}|\d{5}-\d{3}|\d{7}|\d{8})\b/);
        return postalCodeMatch ? postalCodeMatch[1] : null;
    }

    /**
     * Format a location string for geocoding
     * @param {string} location - The location string to format
     * @returns {string} - The formatted location string
     */
    formatLocation(location) {
        const postalCode = this.extractPostalCode(location);
        return postalCode ? this.formatLocationWithPostalCode(location, postalCode) : location;
    }
}

module.exports = LocationFormatter;