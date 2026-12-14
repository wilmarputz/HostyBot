> **Projeto arquivado (dezembro de 2026).** O HostyBot não está mais em operação nem recebe manutenção; o código fica público como referência e parte do meu portfólio. / **Archived project (December 2026)** — no longer running or maintained; kept public as a portfolio reference.

# 🏠 HostyBot - Assistente Virtual para Hospedagens

## 📝 Sobre o Projeto

HostyBot é um assistente virtual multilingue desenvolvido para melhorar a experiência dos hóspedes em acomodações. Através do WhatsApp, o bot oferece suporte 24/7, fornecendo informações sobre a hospedagem, atrações locais, restaurantes e muito mais.

## ✨ Funcionalidades

- 🌍 Suporte multilingue (Português, Inglês, Espanhol)
- 🏨 Informações sobre check-in/check-out
- 📍 Detalhes sobre a localização e endereço
- 🍽️ Recomendações de restaurantes
- 🎯 Pontos turísticos e atrações
- 🚗 Informações sobre transporte
- 📜 Regras e horários da hospedagem

## 🛠️ Tecnologias Utilizadas

- Node.js
- Express.js
- Twilio (API WhatsApp)
- Supabase (Banco de dados)
- Google Maps Services
- Winston (Logging)

## 📁 Estrutura do Projeto

```
HostyBot/
├── src/
│   ├── config/
│   ├── routes/
│   ├── services/
│   └── utils/
├── server.js
├── package.json
└── README.md
```

## ⚙️ Requisitos do Sistema

- Node.js (versão LTS recomendada)
- NPM ou Yarn
- Conta Twilio com WhatsApp Business API habilitada
- Conta Supabase
- Chave de API do Google Maps (opcional)

## 🚀 Instalação e Configuração

1. Clone o repositório:
```bash
git clone [URL_DO_REPOSITÓRIO]
cd HostyBot
```

2. Instale as dependências:
```bash
npm install
```

3. Configure as variáveis de ambiente:
Crie um arquivo `.env` na raiz do projeto com as seguintes variáveis:

```env
TWILIO_ACCOUNT_SID=seu_account_sid
TWILIO_AUTH_TOKEN=seu_auth_token
TWILIO_PHONE_NUMBER=seu_numero_whatsapp
SUPABASE_URL=sua_url_supabase
SUPABASE_KEY=sua_chave_supabase
GOOGLE_MAPS_API_KEY=sua_chave_google_maps
```

4. Inicie o servidor:
```bash
npm start
```

Para desenvolvimento:
```bash
npm run dev
```

## 🌐 Deploy

O projeto está configurado para deploy na Railway.app. O arquivo `railway.toml` contém as configurações necessárias para o deploy automático.

## 🔄 Fluxo de Funcionamento

1. O hóspede inicia a conversa enviando `#CÓDIGO_DO_ALOJAMENTO`
2. O bot valida o código e retorna as informações iniciais da hospedagem
3. O hóspede pode fazer perguntas sobre:
   - Informações da hospedagem
   - Restaurantes próximos
   - Atrações turísticas
   - Transporte
   - Regras e horários

## 🤝 Contribuindo

Contribuições são sempre bem-vindas! Por favor, siga estes passos:

1. Faça um fork do projeto
2. Crie uma branch para sua feature (`git checkout -b feature/AmazingFeature`)
3. Commit suas mudanças (`git commit -m 'Add some AmazingFeature'`)
4. Push para a branch (`git push origin feature/AmazingFeature`)
5. Abra um Pull Request

## 📄 Licença

Este projeto está sob a licença MIT. Veja o arquivo `LICENSE` para mais detalhes.

## 📞 Suporte

Para suporte e dúvidas, por favor abra uma issue no repositório do projeto.

---

Desenvolvido com ❤️ 