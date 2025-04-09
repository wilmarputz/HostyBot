const { Client } = require('@googlemaps/google-maps-services-js');
const axios = require('axios');

class GooglePlacesService {
    constructor() {
        this.client = new Client({});
        this.apiKey = process.env.GOOGLE_PLACES_API_KEY;
        // Add cache for search results
        this.cache = new Map();
        this.cacheDuration = 10 * 60 * 1000; // 10 minutes
    }

    /**
     * Detects postal code type (Brazilian or Portuguese)
     * @param {string} postalCode - The postal code to check
     * @returns {string} - 'BR' for Brazilian, 'PT' for Portuguese, or null if invalid
     */
    detectPostalCodeType(postalCode) {
        if (!postalCode) return null;
        
        // Remove any non-digit characters
        const cleanPostalCode = postalCode.replace(/\D/g, '');
        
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

    async searchNearbyPlaces(query, location, radius = 5000, type = null) {
        try {
            // Add search ranking parameters with cuisine type priority
            const rankByParams = {
                rating: true,           // Consider place rating
                userRatingsTotal: true, // Consider number of ratings
                prominence: true,       // Consider place prominence
                cuisineMatch: true      // Prioritize cuisine type match
            };

            // Detect cuisine type from query
            const cuisineTypes = {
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

            let detectedCuisine = null;
            for (const [cuisine, keywords] of Object.entries(cuisineTypes)) {
                if (keywords.some(keyword => query.toLowerCase().includes(keyword))) {
                    detectedCuisine = cuisine;
                    break;
                }
            }

            // Adjust search parameters based on detected cuisine
            if (detectedCuisine) {
                type = 'restaurant';
                query = `${detectedCuisine} ${query}`;
            }

            // Clean and enhance the search query
            const enhancedQuery = this.enhanceSearchQuery(query, type);
            
            // Get cached results if available
            const cacheKey = `${enhancedQuery}-${location}-${radius}-${type}`;
            const cachedResults = this.getCachedResults(cacheKey);
            if (cachedResults) return cachedResults;

            // Extract postal code from location if present
            const postalCodeMatch = location.match(/\b(\d{4}-\d{3}|\d{5}-\d{3}|\d{7}|\d{8})\b/);
            const postalCode = postalCodeMatch ? postalCodeMatch[1] : null;
            
            // Format location with postal code for better geocoding
            const formattedLocation = postalCode 
                ? this.formatLocationWithPostalCode(location, postalCode)
                : location;
                
            console.log(`Searching for "${query}" near ${formattedLocation}`);
            
            // Use direct axios call instead of the client for more control
            const geocodeUrl = `https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent(formattedLocation)}&key=${this.apiKey}`;
            
            const geocodeResponse = await axios.get(geocodeUrl);
            
            if (!geocodeResponse.data.results || geocodeResponse.data.results.length === 0) {
                console.error('Geocoding failed:', geocodeResponse.data);
                throw new Error(`Could not find coordinates for location: ${formattedLocation}`);
            }

            const { lat, lng } = geocodeResponse.data.results[0].geometry.location;
            console.log(`Found coordinates: ${lat}, ${lng}`);
            
            // Implementa busca adaptativa com raios crescentes
            const searchRadii = [1000, 5000, 15000, 50000]; // Raios em metros
            let response = null;
            
            for (const currentRadius of searchRadii) {
                // Tenta busca com raio específico
                let searchUrl = `https://maps.googleapis.com/maps/api/place/nearbysearch/json?location=${lat},${lng}&radius=${currentRadius}&keyword=${encodeURIComponent(query)}&language=pt-BR&key=${this.apiKey}`;
                
                if (type) {
                    searchUrl += `&type=${type}`;
                }
                
                response = await axios.get(searchUrl);
                
                // Se encontrou resultados, interrompe a busca
                if (response.data.results && response.data.results.length > 0) {
                    console.log(`Encontrados ${response.data.results.length} resultados em um raio de ${currentRadius}m`);
                    break;
                }
                
                console.log(`Nenhum resultado encontrado em ${currentRadius}m, expandindo busca...`);
                
                // Se chegou ao último raio e não encontrou nada, tenta sem restrição de tipo
                if (currentRadius === searchRadii[searchRadii.length - 1] && type) {
                    searchUrl = `https://maps.googleapis.com/maps/api/place/nearbysearch/json?location=${lat},${lng}&radius=${currentRadius}&keyword=${encodeURIComponent(query)}&language=pt-BR&key=${this.apiKey}`;
                    response = await axios.get(searchUrl);
                }
            }
            
            if (response.data.status !== 'OK') {
                console.error('Places API error:', response.data);
                throw new Error(`Places API error: ${response.data.status}`);
            }

            // Log raw results for debugging
            console.log('Resultados brutos da API:', response.data.results.map(p => ({
                name: p.name,
                place_id: p.place_id,
                type: typeof p.place_id
            })));

            // Filter and map results with validation
            const validResults = response.data.results
                .filter(place => {
                    const isValid = place.place_id && typeof place.place_id === 'string' && place.place_id.trim() !== '';
                    if (!isValid) {
                        console.warn('Lugar encontrado sem place_id válido:', place.name);
                    }
                    return isValid;
                })
                .map(place => ({
                    // Informações básicas do estabelecimento
                    id: place.place_id.trim(),
                    business_status: place.business_status,
                    icon: place.icon,
                    icon_background_color: place.icon_background_color,
                    icon_mask_base_uri: place.icon_mask_base_uri,
                    name: place.name,
                    address: place.formatted_address || place.vicinity,
                    rating: place.rating || 0,
                    userRatingsTotal: place.user_ratings_total || 0,
                    types: place.types || [],
                    location: place.geometry.location,
                    placeId: place.place_id.trim(),
                    priceLevel: place.price_level,
                    openNow: place.opening_hours?.open_now,
                    photos: place.photos?.map(photo => photo.photo_reference) || [],
                    relevanceScore: this.calculateRelevanceScore(place, query, lat, lng),
                    // Informações adicionais
                    permanently_closed: place.permanently_closed || false,
                    temporarily_closed: place.business_status === 'CLOSED_TEMPORARILY',
                    editorial_summary: place.editorial_summary?.overview,
                    cuisine_type: place.types?.filter(type => type.includes('cuisine')).map(type => type.replace('_cuisine', '')),
                    delivery: place.delivery || false,
                    dine_in: place.dine_in || false,
                    takeout: place.takeout || false,
                    curbside_pickup: place.curbside_pickup || false,
                    reservable: place.reservable || false,
                    serves_breakfast: place.serves_breakfast || false,
                    serves_lunch: place.serves_lunch || false,
                    serves_dinner: place.serves_dinner || false,
                    serves_beer: place.serves_beer || false,
                    serves_wine: place.serves_wine || false,
                    serves_vegetarian_food: place.serves_vegetarian_food || false,
                    wheelchair_accessible_entrance: place.wheelchair_accessible_entrance || false
                }));

            console.log('Lugares válidos após filtragem:', validResults.length);

            // Sort results by relevance score
            const sortedResults = this.sortByRelevance(validResults);

            // Cache the results
            this.cacheResults(cacheKey, sortedResults);

            return sortedResults;
        } catch (error) {
            console.error('Error searching places:', error.message);
            return [];
        }
    }

    // New helper methods for enhanced search functionality
    enhanceSearchQuery(query, type) {
        // Remove special characters and normalize spaces
        let enhancedQuery = query.trim().toLowerCase()
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '');

        // Add type-specific keywords
        if (type === 'restaurant') {
            // Detect specific food type from query
            const foodKeywords = {
                pizza: ['pizza', 'pizzaria', 'pizzas'],
                burger: ['hamburguer', 'burger', 'lanche'],
                sushi: ['japonês', 'japonesa', 'sushi', 'japa']
            };

            let detectedType = null;
            for (const [type, keywords] of Object.entries(foodKeywords)) {
                if (keywords.some(keyword => query.toLowerCase().includes(keyword))) {
                    detectedType = type;
                    break;
                }
            }

            // Add more specific keywords based on detected type
            if (detectedType) {
                enhancedQuery = `${detectedType} ${enhancedQuery}`;
            }

            enhancedQuery += ' restaurante comida';
            
            // Adiciona variações comuns de tipos de comida
            const foodTypes = {
                'pizza': ['pizzaria', 'pizza', 'pizzas', 'pizzeria', 'pizzaiolo', 'calzone', 'napolitana', 'margherita'],
                'hamburguer': ['hamburger', 'burger', 'burguer', 'lanche', 'lanches', 'hambúrguer', 'cheeseburger', 'x-burger', 'x-tudo', 'artesanal'],
                'japonesa': ['japones', 'sushi', 'sashimi', 'temaki', 'yakisoba', 'ramen', 'udon', 'tempura', 'sushiman', 'japa', 'oriental', 'niguiri', 'hot roll', 'maki'],
                'chinesa': ['chines', 'china food', 'comida chinesa', 'oriental', 'dim sum', 'yakissoba', 'chop suey', 'wonton', 'spring roll', 'rolinho primavera'],
                'italiana': ['italiano', 'massa', 'massas', 'pasta', 'cantina', 'trattoria', 'lasanha', 'nhoque', 'gnocchi', 'ravioli', 'espaguete', 'spaghetti', 'fettuccine', 'penne', 'risoto', 'risotto', 'carpaccio'],
                'brasileira': ['brasileiro', 'feijoada', 'churrasco', 'self-service', 'pf', 'prato feito', 'caseira', 'regional', 'mineira', 'nordestina', 'baiana', 'acaraje', 'moqueca', 'tropeiro', 'tapioca'],
                'mexicana': ['mexicano', 'tacos', 'burrito', 'nachos', 'quesadilla', 'guacamole', 'enchiladas', 'fajitas', 'tex-mex', 'tortilla'],
                'indiana': ['indiano', 'curry', 'tandoori', 'naan', 'biryani', 'samosa', 'masala', 'tikka', 'chapati', 'dal'],
                'vegetariana': ['vegetariano', 'vegano', 'vegan', 'natural', 'organico', 'sem carne', 'plant based', 'vegetais', 'saladeria', 'saladas'],
                'frutos do mar': ['peixe', 'mariscos', 'seafood', 'pescados', 'camarao', 'lagosta', 'salmao', 'bacalhau', 'peixaria', 'ostras', 'moqueca', 'paella'],
                'cafeteria': ['cafe', 'cafeteria', 'coffee', 'cafes', 'brunch', 'breakfast', 'padaria', 'confeitaria', 'patisserie', 'doceria'],
                'arabe': ['arabe', 'arabica', 'shawarma', 'kebab', 'falafel', 'hummus', 'kibe', 'esfiha', 'tabule', 'homus'],
                'portuguesa': ['portuguesa', 'portugues', 'bacalhau', 'pastel de nata', 'bolinho de bacalhau', 'cozido', 'sardinha', 'tasca', 'taberna'],
                'francesa': ['frances', 'francesa', 'patisserie', 'croissant', 'crepe', 'creperia', 'bistro', 'baguete', 'fondue'],
                'acai': ['acai', 'tigela', 'bowl', 'sorveteria', 'sorvete', 'gelato', 'frozen', 'smoothie', 'vitamina'],
                'doces': ['doces', 'sobremesas', 'doceria', 'chocolate', 'brigadeiro', 'confeitaria', 'patisserie', 'tortas', 'bolos', 'cookies'],
                'bar': ['bar', 'boteco', 'pub', 'cervejaria', 'petiscos', 'happy hour', 'drinks', 'chopp', 'cerveja artesanal', 'bar e restaurante'],
                'churrascaria': ['churrasco', 'churrascaria', 'rodizio', 'carnes', 'espeto', 'barbecue', 'bbq', 'steakhouse', 'picanha'],
                'comida rapida': ['fast food', 'fast-food', 'delivery', 'drive thru', 'to go', 'pra viagem', 'express', 'food truck', 'trailer'],
                'saudavel': ['saudavel', 'fit', 'light', 'dieta', 'low carb', 'proteina', 'sem gluten', 'sem lactose', 'organico', 'natural']
            };

            // Verifica se a busca corresponde a algum tipo específico de comida
            for (const [foodType, variations] of Object.entries(foodTypes)) {
                if (variations.some(v => query.toLowerCase().includes(v)) || 
                    query.toLowerCase().includes(foodType)) {
                    enhancedQuery = `${enhancedQuery} ${foodType} ${variations.join(' ')}`;
                    break;
                }
            }
        } else if (type === 'tourist_attraction') {
            enhancedQuery += ' ponto turístico atração';
        }

        return enhancedQuery;
    }

    calculateRelevanceScore(place, query, originLat, originLng) {
        let score = 0;
        
        // Base score from rating and number of ratings
        if (place.rating) {
            score += place.rating * 2; // Weight rating more heavily
        }
        if (place.user_ratings_total) {
            score += Math.min(place.user_ratings_total / 100, 5); // Cap at 5 points
        }

        // Distance score (0-15 points) - Increased weight for distance
        const distance = this.calculateDistance(
            originLat,
            originLng,
            place.geometry.location.lat,
            place.geometry.location.lng
        );
        
        if (distance <= 500) { // Within 500m
            score += 15;
        } else if (distance <= 1000) { // Within 1km
            score += 12;
        } else if (distance <= 2000) { // Within 2km
            score += 9;
        } else if (distance <= 3000) { // Within 3km
            score += 6;
        } else if (distance <= 4000) { // Within 4km
            score += 3;
        }

        // Open now bonus (5 points) - Higher priority for open restaurants
        if (place.opening_hours?.open_now) {
            score += 5;
        }

        // Rating score (0-4 points) - Adjusted weight
        if (place.rating) {
            if (place.rating >= 4.5) score += 4;
            else if (place.rating >= 4.0) score += 3;
            else if (place.rating >= 3.5) score += 2;
            else if (place.rating >= 3.0) score += 1;
        }
        
        // Number of ratings weight (0-3 points) - Adjusted for reliability
        const ratingCount = place.user_ratings_total || 0;
        if (ratingCount >= 1000) score += 3;
        else if (ratingCount >= 500) score += 2;
        else if (ratingCount >= 100) score += 1;
        
        // Name and type relevance (10 points) - Increased weight for specific food type matches
        const normalizedQuery = query.toLowerCase().trim();
        const normalizedName = place.name.toLowerCase().trim();
        const normalizedTypes = place.types ? place.types.map(t => t.toLowerCase()) : [];
        
        // Define food type keywords
        const foodTypes = {
            'pizza': ['pizzaria', 'pizza', 'pizzas'],
            'hamburguer': ['hamburger', 'burger', 'burguer', 'lanche', 'lanches'],
            'japonesa': ['japones', 'sushi', 'sashimi', 'temaki'],
            'chinesa': ['chines', 'china food', 'comida chinesa'],
            'italiana': ['italiano', 'massa', 'massas', 'pasta'],
            'brasileira': ['brasileiro', 'feijoada', 'churrasco'],
            'mexicana': ['mexicano', 'tacos', 'burrito'],
            'indiana': ['indiano', 'curry'],
            'vegetariana': ['vegetariano', 'vegano', 'vegan'],
            'frutos do mar': ['peixe', 'mariscos', 'seafood']
        };

        // Check for specific food type matches
        for (const [foodType, variations] of Object.entries(foodTypes)) {
            if (variations.some(v => normalizedQuery.includes(v)) || 
                normalizedQuery.includes(foodType)) {
                // Check if place name or types match the food type
                if (variations.some(v => normalizedName.includes(v)) || 
                    normalizedName.includes(foodType) ||
                    normalizedTypes.some(t => variations.some(v => t.includes(v)))) {
                    score += 10; // High bonus for matching food type
                    break;
                }
            }
        }

        // General name relevance (3 points)
        if (normalizedName === normalizedQuery) {
            score += 3;
        } else if (normalizedName.includes(normalizedQuery)) {
            score += 2;
        }

        return score;
    }

    sortByRelevance(results) {
        return results.sort((a, b) => b.relevanceScore - a.relevanceScore);
    }

    calculateDistance(lat1, lon1, lat2, lon2) {
        const R = 6371e3; // Earth's radius in meters
        const φ1 = lat1 * Math.PI/180;
        const φ2 = lat2 * Math.PI/180;
        const Δφ = (lat2-lat1) * Math.PI/180;
        const Δλ = (lon2-lon1) * Math.PI/180;

        const a = Math.sin(Δφ/2) * Math.sin(Δφ/2) +
                Math.cos(φ1) * Math.cos(φ2) *
                Math.sin(Δλ/2) * Math.sin(Δλ/2);
        const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));

        return R * c; // Distance in meters
    }

    getCachedResults(key) {
        const cached = this.cache.get(key);
        if (cached && Date.now() - cached.timestamp < this.cacheDuration) {
            console.log(`[Cache] HIT: ${key}`);
            return cached.data;
        }
        return null;
    }

    /**
     * Armazena os resultados da busca no cache.
     * @param {string} key - A chave do cache.
     * @param {any} data - Os dados a serem armazenados.
     */
    cacheResults(key, data) {
        if (!key || !data) return; // Não armazena se chave ou dados forem inválidos
        console.log(`[Cache] SET: ${key} (Resultados: ${Array.isArray(data) ? data.length : 'N/A'})`);
        this.cache.set(key, {
            data,
            timestamp: Date.now()
        });
    }

    async getNearbyRestaurants(location, radius = 3000, cuisine = null) {
        try {
            // Create a more specific query if cuisine is provided
            let query = cuisine 
                ? `${cuisine} restaurante` 
                : 'restaurante';
            
            let type = 'restaurant';
            
            console.log(`\n=== Restaurant Search Details ===`);
            console.log(`Query: "${query}"`);
            console.log(`Location: ${location}`);
            console.log(`Radius: ${radius}m`);
            console.log(`Cuisine Type: ${cuisine || 'Any'}\n`);
            
            const results = await this.searchNearbyPlaces(query, location, radius, type);
            
            console.log('\n=== Found Restaurants ===');
            results.forEach((place, index) => {
                console.log(`\n[Restaurant ${index + 1}]`);
                console.log(`Name: ${place.name}`);
                console.log(`Address: ${place.address || 'Not available'}`);
                console.log(`Rating: ${place.rating || 'No rating'} (${place.userRatingsTotal || 0} reviews)`);
                console.log(`Price Level: ${place.priceLevel || 'Not available'}`);
                console.log(`Types: ${place.types?.join(', ') || 'Not available'}`);
                console.log(`Open Now: ${place.openNow ? 'Yes' : 'No'}`);
                console.log(`Place ID: ${place.placeId}`);
                console.log(`Relevance Score: ${place.relevanceScore?.toFixed(2) || 'Not calculated'}`);
            });
    
            const detailedResults = await Promise.all(
                results.map(async place => {
                    try {
                        const details = await this.getPlaceDetails(place.placeId);
                        
                        console.log(`\n=== Detailed Info for ${place.name} ===`);
                        console.log(`Phone: ${details?.formatted_phone_number || 'Not available'}`);
                        console.log(`Website: ${details?.website || 'Not available'}`);
                        console.log(`Business Status: ${details?.business_status || 'Not available'}`);
                        console.log(`Serves Vegetarian: ${details?.serves_vegetarian_food ? 'Yes' : 'No'}`);
                        console.log(`Delivery Available: ${details?.delivery ? 'Yes' : 'No'}`);
                        console.log(`Dine-in Available: ${details?.dine_in ? 'Yes' : 'No'}`);
                        console.log(`Takeout Available: ${details?.takeout ? 'Yes' : 'No'}`);
                        
                        return {
                            name: place.name,
                            address: details?.formatted_address || place.address || 'Endereço não disponível',
                            rating: place.rating || 0,
                            userRatingsTotal: place.userRatingsTotal || 0,
                            priceLevel: details?.price_level || place.priceLevel || 2,
                            openNow: details?.opening_hours?.open_now || place.openNow,
                            phoneNumber: details?.formatted_phone_number,
                            website: details?.website,
                            photos: place.photos || [],
                            businessStatus: details?.business_status,
                            servesVegetarian: details?.serves_vegetarian_food,
                            delivery: details?.delivery,
                            dineIn: details?.dine_in,
                            takeout: details?.takeout
                        };
                    } catch (error) {
                        console.warn(`\nWarning: Failed to get details for ${place.name}`);
                        console.warn(`Error: ${error.message}`);
                        return {
                            name: place.name,
                            address: place.address || 'Endereço não disponível',
                            rating: place.rating || 0,
                            userRatingsTotal: place.userRatingsTotal || 0,
                            priceLevel: place.priceLevel || 2,
                            openNow: place.openNow,
                            photos: place.photos || []
                        };
                    }
                })
            );
    
            console.log('\n=== Search Summary ===');
            console.log(`Total restaurants found: ${results.length}`);
            console.log(`Successfully fetched details: ${detailedResults.filter(Boolean).length}`);
            
            return this.sortByRelevance(detailedResults.filter(Boolean));
        } catch (error) {
            console.error('\n=== Search Error ===');
            console.error('Error getting nearby restaurants:', error);
            throw error;
        }
    }

    async getNearbyAttractions(location, radius = 5000) {
        console.log(`\n[GooglePlaces] Iniciando getNearbyAttractions... Local: "${location}", Raio: ${radius}`);
        try {
            const results = await this.searchNearbyPlaces('pontos turísticos', location, radius, 'tourist_attraction');
            console.log(`[GooglePlaces] searchNearbyPlaces retornou ${results.length} atrações candidatas.`);

            // Mapeamento CORRIGIDO com Optional Chaining (?.) para segurança
            const mappedResults = results.map(place => ({
                name: place?.name || 'Nome indisponível',
                address: place?.address || 'Endereço indisponível', // Usa address mapeado por searchNearbyPlaces
                rating: place?.rating, // Será undefined se não existir
                userRatingsTotal: place?.userRatingsTotal, // Será undefined se não existir
                types: place?.types, // Será undefined se não existir
                // Usa optional chaining para location
                location: place?.location, // <<< MUDANÇA AQUI: Retorna undefined sem erro se place ou location for undefined
                placeId: place?.placeId,
                photos: place?.photos // Usa photos mapeado por searchNearbyPlaces
            })).filter(place => place.placeId); // Garante que só entrem resultados com placeId

            console.log(`[GooglePlaces] Mapeado ${mappedResults.length} atrações válidas para retornar.`);
            return mappedResults;

        } catch (error) {
             console.error('[GooglePlaces] !!! Erro em getNearbyAttractions:', error);
             // Retorna array vazio em caso de erro para não quebrar o fluxo
             return [];
             // Ou relança se preferir: throw error;
        }
    }

    async getPlaceDetails(placeId) {
        try {
            // Strict validation of placeId
            if (!placeId) {
                console.error('placeId is undefined or null');
                return null;
            }

            if (typeof placeId !== 'string') {
                console.error(`Invalid placeId type: ${typeof placeId}`);
                return null;
            }

            const trimmedPlaceId = placeId.trim();
            if (trimmedPlaceId === '') {
                console.error('placeId is empty after trim');
                return null;
            }

            // Debug logging
            console.log(`Fetching details for placeId: "${trimmedPlaceId}" (Type: ${typeof trimmedPlaceId})`);

            // Define comprehensive fields
            const validFields = [
                'name',
                'formatted_address',
                'formatted_phone_number',
                'website',
                'opening_hours',
                'price_level',
                'rating',
                'reviews',
                'photos',
                'editorial_summary',
                'current_opening_hours',
                'business_status',
                'wheelchair_accessible_entrance',
                'serves_vegetarian_food',
                'serves_wine',
                'serves_beer',
                'delivery',
                'dine_in',
                'takeout',
                'user_ratings_total'
            ].join(',');

            const url = `https://maps.googleapis.com/maps/api/place/details/json?` +
                `place_id=${encodeURIComponent(trimmedPlaceId)}` +
                `&fields=${encodeURIComponent(validFields)}` +
                `&language=pt-BR` +
                `&key=${this.apiKey}`;
            
            const response = await axios.get(url);
            console.log('API Response Status:', response.data.status);

            if (response.data.status === 'INVALID_REQUEST') {
                console.warn(`Invalid request for placeId: ${trimmedPlaceId}`);
                return null;
            }

            if (response.data.status !== 'OK') {
                throw new Error(`Place details API error: ${response.data.status}`);
            }

            return response.data.result;
        } catch (error) {
            console.error(`Failed to get details for placeId ${placeId}:`, error.response?.data || error.message);
            return null;
        }
    }

    async getTransportationOptions(location, radius = 3000) {
        console.log(`\n[GooglePlaces] Iniciando getTransportationOptions... Local: "${location}", Raio: ${radius}`);
       try {
           const transportTypes = ['bus_station', 'subway_station', 'train_station', 'taxi_stand'];
           const results = {};
           for (const type of transportTypes) {
                console.log(`[GooglePlaces] Buscando opções de transporte tipo: ${type}`);
                // Chama searchNearbyPlaces, que já tem logs internos
                const places = await this.searchNearbyPlaces(
                    type.replace('_', ' '), // ex: 'bus station'
                    location,
                    radius,
                    type
                );

                // Mapeamento CORRIGIDO com Optional Chaining (?.)
                results[type] = places.map(place => ({
                    name: place?.name || 'Nome indisponível', // Fallback para nome
                    address: place?.address || 'Endereço indisponível', // Usa address mapeado por searchNearbyPlaces
                    // Usa optional chaining para acessar location com segurança
                    location: place?.location, // <<< MUDANÇA AQUI: Se place ou location for undefined, o resultado será undefined (sem erro)
                    placeId: place?.placeId
                })).filter(place => place.placeId); // Garante que só entrem resultados com placeId

                console.log(`[GooglePlaces] Mapeado ${results[type].length} locais válidos para ${type}`);
           }
           return results;
       } catch (error) {
            console.error('[GooglePlaces] !!! Erro em getTransportationOptions:', error);
            // Em vez de relançar, retorna um objeto vazio ou com erro para deepseek tratar
            // return {}; // Retorna objeto vazio
            // Ou relança para tratamento genérico de erro
            throw error;
       }
   }
}

module.exports = new GooglePlacesService();