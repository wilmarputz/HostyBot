class QueryPatterns {
    static PATTERNS = {
        restaurant: {
            pattern: /restaurante|comer|jantar|almoço|café|bar|comida|culinária|gastronomia|pizzaria|lanchonete|padaria|doceria|sorveteria|delivery|ifood|food|refeição|petisco|happy\s*hour|pizza|burger|sushi|japonês|japonesa|chinês|chinesa|italiano|italiana|mexicano|mexicana|árabe|indiano|indiana|vegetariano|vegano|frutos\s*do\s*mar|português|portuguesa|francês|francesa|açaí|doces|churrasco|churrascaria|fast\s*food|saudável|marmita|prato\s*feito|pf|self\s*service|buffet|rodízio|temakeria|hamburgueria|cafeteria|bistrô|cantina|rotisseria|trattoria|enoteca|pub|boteco|cervejaria|wine\s*bar|food\s*truck|food\s*park|delivery|take\s*away|drive\s*thru|gourmet|casual|fine\s*dining|fusion|contemporânea|regional|típica|tradicional|caseira|artesanal|orgânica|natural|diet|low\s*carb|sem\s*glúten|sem\s*lactose|vegana|vegetariana|pescetariana|halal|kosher/i,
            priority: ['restaurante', 'comida', 'gastronomia', 'culinária']
        },
        attraction: {
            pattern: /turismo|visitar|atrações?|pontos?\s*turísticos?|o\s*que\s*fazer|museu|parque|praia|shopping|teatro|cinema|igreja|catedral|monumento|centro\s*histórico|praça|feira|mercado|galeria|exposição|show|evento/i,
            priority: ['ponto turístico', 'atração', 'turismo']
        },
        transport: {
            pattern: /aeroporto|chegar|transporte|ônibus|metrô|táxi|uber|99|cabify|como\s*chegar|estação|trem|transfer|shuttle|mobilidade|aluguel\s*de\s*carro|locadora|bicicleta|bike|patinete|van|terminal|rodoviária/i,
            priority: ['transporte', 'como chegar', 'mobilidade']
        },
        amenity: {
            pattern: /wifi|ar\s*condicionado|piscina|equipamento|disponível|comodidade|academia|spa|sauna|jacuzzi|churrasqueira|lavanderia|cozinha|internet|tv|cabo|netflix|streaming|estacionamento|garagem|elevador|segurança|portaria|24h|24\s*horas/i,
            priority: ['comodidade', 'equipamento', 'facilidade']
        },
        specialNeeds: {
            pattern: /acessibilidade|cadeirante|deficiência|necessidades\s*especiais|mobilidade\s*reduzida|rampa|elevador|banheiro\s*adaptado|pcd|deficiente/i,
            priority: ['acessibilidade', 'adaptado', 'especial']
        }
    };

    static getQueryTypes(prompt) {
        const promptLower = prompt.toLowerCase();
        return Object.entries(this.PATTERNS).reduce((types, [type, { pattern }]) => {
            if (pattern.test(promptLower)) {
                types.push(type);
            }
            return types;
        }, []);
    }

    static getPriority(type) {
        return this.PATTERNS[type]?.priority || [];
    }
}

module.exports = QueryPatterns;