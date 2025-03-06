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