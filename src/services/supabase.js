const { createClient } = require('@supabase/supabase-js');

const supabase = createClient(
    process.env.SUPABASE_URL,
    process.env.SUPABASE_SERVICE_ROLE_KEY
);

async function getAccommodationInfo(code) {
    try {
        const { data, error } = await supabase
            .from('accommodations')
            .select('*')
            .eq('accommodation_code', code)
            .single();

        if (error) {
            console.error('Error fetching accommodation:', error.message);
            return null;
        }

        // Create a full address for geocoding with postal code prioritized
        if (data) {
            // Ensure postal code is included and properly formatted
            const postalCode = data.postal_code ? data.postal_code.trim() : '';
            
            // Format the address with postal code at the beginning for better geocoding
            data.fullAddress = postalCode 
                ? `${postalCode}, ${data.street}, ${data.number}, ${data.city}, ${data.country || 'Brasil'}`
                : `${data.street}, ${data.number}, ${data.city}, ${data.country || 'Brasil'}`;
        }

        return data;
    } catch (err) {
        console.error('Unexpected error:', err.message);
        return null;
    }
}

module.exports = {
    supabase,
    getAccommodationInfo
};