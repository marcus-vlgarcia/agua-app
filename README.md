# Água

PWA simples para iPhone, sem anúncios e sem eventos no Calendário.

## Já funciona
- registrar 200, 250, 300, 500 ml e 1 litro
- tamanho de copo personalizado
- valor personalizado
- meta diária
- progresso
- histórico do dia
- instalação na Tela de Início
- funcionamento offline básico
- solicitação de permissão de notificações
- teste de notificação local
- service worker preparado para receber Web Push

## Importante sobre os lembretes
O iOS não permite que um site estático acorde sozinho de 2 em 2 horas com o app fechado.
Para notificações reais em segundo plano, o service worker deste projeto já aceita Web Push, mas ainda é necessário conectar um serviço/servidor que faça os envios periódicos.

Nada é criado no Calendário.
