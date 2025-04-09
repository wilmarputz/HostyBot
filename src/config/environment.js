// Lista de variáveis de ambiente obrigatórias para o funcionamento do sistema
const requiredEnvVars = [
    // Credenciais da API Twilio para envio de SMS
    'TWILIO_ACCOUNT_SID',
    'TWILIO_AUTH_TOKEN',
    'TWILIO_PHONE_NUMBER',
    // Credenciais do Supabase para banco de dados
    'SUPABASE_URL',
    'SUPABASE_SERVICE_ROLE_KEY',
    // Credenciais da API DeepSeek para processamento de IA
    'DEEPSEEK_API_KEY',
    'DEEPSEEK_API_ENDPOINT',
    // Chave da API do Google Places para serviços de localização
    'GOOGLE_PLACES_API_KEY'
];

// Função que valida se todas as variáveis de ambiente necessárias estão definidas
function validateEnvironment() {
    // Filtra as variáveis que não estão definidas no process.env
    const missingVars = requiredEnvVars.filter(varName => !process.env[varName]);
    
    // Se houver variáveis faltando, lança um erro com a lista delas
    if (missingVars.length > 0) {
        throw new Error(`Missing required environment variables: ${missingVars.join(', ')}`);
    }
}

// Exporta as funções e configurações do ambiente
module.exports = {
    validateEnvironment,
    // Porta do servidor, usa 3000 como padrão se não definida
    PORT: process.env.PORT || 3000,
    // Ambiente de execução, usa 'development' como padrão se não definido
    NODE_ENV: process.env.NODE_ENV || 'development'
};