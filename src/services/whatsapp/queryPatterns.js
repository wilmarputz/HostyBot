class QueryPatterns {
    static getQueryPatterns() {
        return {
            restaurant: {
                pattern: /restaurante|comer|jantar|almoço|café|bar|comida|culinária|gastronomia|pizzaria|lanchonete|padaria|doceria|sorveteria|delivery|ifood|food|refeição|petisco|happy\s*hour/,
                priority: ['restaurante', 'comida', 'gastronomia', 'culinária']
            },
            attraction: {
                pattern: /turismo|visitar|atrações?|pontos?\s*turísticos?|o\s*que\s*fazer|museu|parque|praia|shopping|teatro|cinema|igreja|catedral|monumento|centro\s*histórico|praça|feira|mercado|galeria|exposição|show|evento/,
                priority: ['ponto turístico', 'atração', 'turismo']
            },
            transport: {
                pattern: /aeroporto|chegar|transporte|ônibus|metrô|táxi|uber|99|cabify|como\s*chegar|estação|trem|transfer|shuttle|mobilidade|aluguel\s*de\s*carro|locadora|bicicleta|bike|patinete|van|terminal|rodoviária/,
                priority: ['transporte', 'como chegar', 'mobilidade']
            }
        };
    }

    static getCuisinePatterns() {
        return {
            pizza: /pizza|pizzaria|pizzas/i,
            burger: /hamburguer|burger|burguer|lanche|hambúrguer/i,
            sushi: /japonês|japonesa|sushi|japa|sashimi|temaki/i,
            chinese: /chinês|chinesa|china food|comida chinesa/i,
            italian: /italiano|italiana|massa|massas|pasta/i,
            brazilian: /brasileiro|brasileira|feijoada|churrasco/i,
            mexican: /mexicano|mexicana|tacos|burrito|nachos/i,
            indian: /indiano|indiana|curry|tandoori/i,
            vegetarian: /vegetariano|vegano|vegan|natural|orgânico/i,
            seafood: /peixe|mariscos|seafood|pescados|camarão|lagosta/i,
            arabic: /árabe|arábica|shawarma|kebab|falafel/i,
            portuguese: /portuguesa|português|bacalhau|pastel de nata/i
        };
    }

    static detectQueryTypes(text) {
        const textLower = text.toLowerCase();
        const patterns = this.getQueryPatterns();
        
        return Object.entries(patterns).reduce((types, [type, { pattern }]) => {
            if (pattern.test(textLower)) {
                types.push(type);
            }
            return types;
        }, []);
    }

    static detectCuisineType(text) {
        const textLower = text.toLowerCase();
        const patterns = this.getCuisinePatterns();
        
        for (const [cuisine, pattern] of Object.entries(patterns)) {
            if (pattern.test(textLower)) {
                return cuisine;
            }
        }
        return null;
    }
}

module.exports = QueryPatterns;