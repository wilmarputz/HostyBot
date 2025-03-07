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

        // Create a full address for geocoding
        if (data) {
            data.fullAddress = `${data.street}, ${data.number}, ${data.city}, ${data.postal_code}, ${data.country || 'Brasil'}`;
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