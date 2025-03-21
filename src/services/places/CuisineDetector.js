class CuisineDetector {
    constructor() {
        this.cuisineTypes = {
            pizza: ['pizza', 'pizzaria', 'pizzas', 'pizzeria', 'pizzaiolo', 'calzone', 'napolitana', 'margherita'],
            burger: ['hamburguer', 'burger', 'burguer', 'lanche', 'lanches', 'hambúrguer', 'cheeseburger', 'x-burger', 'x-tudo', 'artesanal'],
            sushi: ['japonês', 'japonesa', 'sushi', 'japa', 'sashimi', 'temaki', 'yakisoba', 'ramen', 'udon', 'tempura', 'oriental', 'niguiri', 'hot roll', 'maki'],
            chinesa: ['chines', 'china food', 'comida chinesa', 'oriental', 'dim sum', 'yakissoba', 'chop suey', 'wonton', 'spring roll', 'rolinho primavera'],
            italiana: ['italiano', 'massa', 'massas', 'pasta', 'cantina', 'trattoria', 'lasanha', 'nhoque', 'gnocchi', 'ravioli', 'espaguete', 'spaghetti', 'fettuccine', 'penne', 'risoto', 'risotto', 'carpaccio'],
            brasileira: ['brasileiro', 'feijoada', 'churrasco', 'self-service', 'pf', 'prato feito', 'caseira', 'regional', 'mineira', 'nordestina', 'baiana', 'acaraje', 'moqueca', 'tropeiro', 'tapioca'],
            mexicana: ['mexicano', 'tacos', 'burrito', 'nachos', 'quesadilla', 'guacamole', 'enchiladas', 'fajitas', 'tex-mex', 'tortilla'],
            indiana: ['indiano', 'curry', 'tandoori', 'naan', 'biryani', 'samosa', 'masala', 'tikka', 'chapati', 'dal'],
            vegetariana: ['vegetariano', 'vegano', 'vegan', 'natural', 'organico', 'sem carne', 'plant based', 'vegetais', 'saladeria', 'saladas'],
            frutos_do_mar: ['peixe', 'mariscos', 'seafood', 'pescados', 'camarao', 'lagosta', 'salmao', 'bacalhau', 'peixaria', 'ostras', 'moqueca', 'paella'],
            arabe: ['arabe', 'arabica', 'shawarma', 'kebab', 'falafel', 'hummus', 'kibe', 'esfiha', 'tabule', 'homus'],
            portuguesa: ['portuguesa', 'portugues', 'bacalhau', 'pastel de nata', 'bolinho de bacalhau', 'cozido', 'sardinha', 'tasca', 'taberna'],
            francesa: ['frances', 'francesa', 'patisserie', 'croissant', 'crepe', 'creperia', 'bistro', 'baguete', 'fondue'],
            acai: ['acai', 'tigela', 'bowl', 'sorveteria', 'sorvete', 'gelato', 'frozen', 'smoothie', 'vitamina'],
            doces: ['doces', 'sobremesas', 'doceria', 'chocolate', 'brigadeiro', 'confeitaria', 'patisserie', 'tortas', 'bolos', 'cookies'],
            bar: ['bar', 'boteco', 'pub', 'cervejaria', 'petiscos', 'happy hour', 'drinks', 'chopp', 'cerveja artesanal', 'bar e restaurante'],
            churrascaria: ['churrasco', 'churrascaria', 'rodizio', 'carnes', 'espeto', 'barbecue', 'bbq', 'steakhouse', 'picanha'],
            comida_rapida: ['fast food', 'fast-food', 'delivery', 'drive thru', 'to go', 'pra viagem', 'express', 'food truck', 'trailer'],
            saudavel: ['saudavel', 'fit', 'light', 'dieta', 'low carb', 'proteina', 'sem gluten', 'sem lactose', 'organico', 'natural']
        };
    }

    /**
     * Detects cuisine type from a search query
     * @param {string} query - The search query
     * @returns {string|null} - The detected cuisine type or null if not detected
     */
    detectCuisineType(query) {
        const normalizedQuery = query.toLowerCase();
        
        for (const [cuisine, keywords] of Object.entries(this.cuisineTypes)) {
            if (keywords.some(keyword => normalizedQuery.includes(keyword))) {
                return cuisine;
            }
        }
        
        return null;
    }

    /**
     * Enhances search query with cuisine type
     * @param {string} query - Original search query
     * @returns {object} - Enhanced search parameters
     */
    enhanceSearchQuery(query) {
        const cuisineType = this.detectCuisineType(query);
        
        return {
            enhancedQuery: cuisineType ? `${cuisineType} ${query}` : query,
            type: cuisineType ? 'restaurant' : null,
            detectedCuisine: cuisineType
        };
    }

    /**
     * Gets keywords for a specific cuisine type
     * @param {string} cuisineType - The cuisine type
     * @returns {string[]|null} - Array of keywords or null if cuisine type not found
     */
    getKeywordsForCuisine(cuisineType) {
        return this.cuisineTypes[cuisineType] || null;
    }

    /**
     * Gets all available cuisine types
     * @returns {string[]} - Array of cuisine types
     */
    getAllCuisineTypes() {
        return Object.keys(this.cuisineTypes);
    }
}

module.exports = CuisineDetector;