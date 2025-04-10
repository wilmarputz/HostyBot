/**
 * Módulo de integração com o Supabase
 * Fornece funções para acessar e manipular dados de acomodações no banco de dados Supabase
 */

const { createClient } = require('@supabase/supabase-js');

// Inicializa o cliente Supabase com as credenciais do ambiente
const supabase = createClient(
    process.env.SUPABASE_URL,
    process.env.SUPABASE_SERVICE_ROLE_KEY
);

/**
 * Busca informações detalhadas de uma acomodação pelo seu código
 * @param {string} code - Código único da acomodação
 * @returns {Promise<Object|null>} Dados da acomodação ou null se não encontrada
 */
async function getAccommodationInfo(code) {
    try {
        // Consulta a tabela de acomodações filtrando pelo código
        const { data, error } = await supabase
            .from('accommodations')
            .select('*')
            .eq('accommodation_code', code)
            .single();

        // Verifica se houve erro na consulta
        if (error) {
            console.error('Error fetching accommodation:', error.message);
            return null;
        }

        // Processa os dados da acomodação se encontrada
        if (data) {
            // Formata o CEP removendo espaços extras
            const postalCode = data.postal_code ? data.postal_code.trim() : '';
            
            // Monta o endereço completo para geocodificação
            // Prioriza o CEP no início para melhor precisão na busca
            data.fullAddress = postalCode 
                ? `${postalCode}, ${data.street}, ${data.number}, ${data.city}, ${data.country || 'Brasil'}`
                : `${data.street}, ${data.number}, ${data.city}, ${data.country || 'Brasil'}`;
        }

                return data;
    } catch (err) {
        // Registra erros inesperados e retorna null para tratamento na camada superior
        console.error('Unexpected error:', err.message);
        return null;
    }
}

/**
 * Registra uma interação do bot na tabela bot_metrics.
 * @param {object} metricData - Objeto com dados: { accommodationCode, intent, language, responseLength, userQuery, ... }
 */
async function recordInteractionMetric(metricData) {
    if (!metricData || !metricData.accommodationCode || !metricData.intent) {
        console.warn("[Metrics] Dados insuficientes para registrar métrica.");
        return;
    }
    try {
        // Prepara o objeto a ser inserido, garantindo que as colunas coincidam com a tabela
        const metricRecord = {
            accommodation_code: metricData.accommodationCode,
            intent_classified: metricData.intent,
            language_detected: metricData.language || 'pt',
            response_length_chars: metricData.responseLength,
            user_query_preview: metricData.userQuery?.substring(0, 255) // Limita o tamanho do preview
            // Adicione outros campos opcionais se os estiver coletando
            // processing_time_ms: metricData.processingTime,
            // feedback_provided: metricData.feedback,
        };

        const { error } = await supabase
            .from('bot_metrics') // Nome exato da tabela criada
            .insert([metricRecord]);

        if (error) {
            console.error("[Metrics] Erro ao inserir métrica no Supabase:", error.message);
        }
        // Remover log de sucesso para não poluir muito
        // else { console.log("[Metrics] Métrica registrada."); }
    } catch (err) {
        console.error("[Metrics] Erro inesperado ao registrar métrica:", err.message);
    }
}

module.exports = {
    supabase,
    getAccommodationInfo,
    recordInteractionMetric
};