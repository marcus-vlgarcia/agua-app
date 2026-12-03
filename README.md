# Água

PWA pessoal para registrar o consumo de água e receber lembretes por notificação push. É leve, sem anúncios e não cria eventos no Calendário.

**Aplicativo:** [marcus-vlgarcia.github.io/agua-app](https://marcus-vlgarcia.github.io/agua-app/)

## O que o app faz

- Registra rapidamente 200, 250, 300, 500 ml, 1 litro, o tamanho do copo ou um valor personalizado.
- Permite definir a meta diária e acompanha total, porcentagem e o que falta para concluí-la.
- Mostra o último registro na tela inicial e mantém os dias registrados neste dispositivo.
- Exibe calendário com metas atingidas, médias de 7 e 30 dias, gráfico semanal, sequência de metas e períodos de maior e menor consumo registrado.
- Configura lembretes por intervalo, horário inicial e final — inclusive em períodos que atravessam a meia-noite.
- Pode ser instalado como aplicativo no iPhone e Android.
- Continua disponível offline para a interface e o registro local básico.
- Usa OneSignal para permissão e entrega de notificações push.
- Conecta-se a um Cloudflare Worker para gravar a agenda e disparar um teste de notificação.

## Arquitetura

```text
PWA hospedado no GitHub Pages
  ├─ app.js: interface, estado local e sincronização da agenda
  ├─ service-worker.js: cache offline + Worker do OneSignal
  └─ OneSignal Web SDK: inscrição e identificação do dispositivo
                         │
                         ▼
Cloudflare Worker ── Cloudflare KV
  ├─ POST /config: salva/atualiza a agenda por dispositivo
  ├─ POST /test: solicita um push de teste
  └─ Cron Trigger: localiza agendas vencidas e chama a API do OneSignal
                         │
                         ▼
                   OneSignal → notificação no dispositivo
```

O aplicativo gera e preserva localmente um `deviceId` e um token de cliente. O identificador enviado ao OneSignal é `agua-<deviceId>`, o que permite ao Worker atingir somente o dispositivo cuja agenda está sendo processada.

## Estrutura do projeto

```text
.
├── index.html            # Estrutura da interface e configuração inicial do OneSignal
├── app.js                # Estado, registros, configuração e chamadas ao Worker
├── style.css             # Estilos da interface
├── service-worker.js     # Cache do PWA e import do Service Worker do OneSignal
├── manifest.webmanifest  # Metadados de instalação do PWA
├── icon.svg              # Ícone do aplicativo
└── README.md
```

O código do Worker/KV fica na implantação Cloudflare e não deve ser substituído por alterações neste repositório sem uma migração planejada. Assim, a publicação do front-end permanece independente da operação das notificações.

## Executar localmente

Não há dependências de build. Sirva os arquivos com um servidor HTTP local — abrir `index.html` diretamente pode impedir o registro do service worker.

```bash
git clone https://github.com/marcus-vlgarcia/agua-app.git
cd agua-app
python3 -m http.server 8080
```

Abra `http://localhost:8080`. Para testar o fluxo real de push, use uma origem HTTPS configurada no OneSignal; o GitHub Pages já oferece HTTPS.

## Instalar como aplicativo

### iPhone / iPad

1. Abra o app no **Safari**.
2. Toque em **Compartilhar**.
3. Escolha **Adicionar à Tela de Início** e confirme.
4. Abra o ícone instalado antes de ativar as notificações.

### Android

1. Abra o app no Chrome.
2. No menu de três pontos, toque em **Instalar app** ou **Adicionar à tela inicial**.
3. Abra o app instalado e ative as notificações quando solicitado.

O suporte a push pode variar de acordo com navegador, versão do sistema e permissões do aparelho. Se uma permissão tiver sido negada, ela deve ser liberada nas configurações do sistema/navegador antes de tentar novamente.

## Configurar lembretes e push

1. Instale o app e toque em **Ativar notificações**.
2. Em **Configurações** (ícone de engrenagem), informe a URL HTTPS pública do Cloudflare Worker, por exemplo `https://agua-reminder.exemplo.workers.dev`.
3. Em **Lembretes**, escolha intervalo, primeiro e último horário e ative a chave de lembretes.
4. Em **Configurações**, use **Testar envio pelo servidor** e confira se a notificação chegou ao dispositivo.

O endereço do Worker e as preferências ficam no armazenamento local. Alterar o horário, o intervalo ou a chave de lembretes atualiza a agenda. **Agenda sincronizada ✓** confirma que o Worker aceitou a configuração. A tela também exibe quando ocorreu a última sincronização. Se estiver sem conexão, o app guarda a alteração e tenta enviá-la quando for aberto novamente ou quando a conexão voltar com o app aberto.

O próximo lembrete é estimado a partir da agenda local, incluindo a extensão do dia anterior quando a janela atravessa a meia-noite. A entrega depende do Cron e da inscrição para push no aparelho.

### Contrato esperado pelo front-end

Todas as chamadas são `POST` com JSON e incluem `token` e `externalId` automaticamente. O Worker deve responder JSON e aceitar CORS para o domínio do GitHub Pages.

| Rota | Campos adicionais | Finalidade |
| --- | --- | --- |
| `/config` | `enabled`, `start`, `end`, `interval`, `timezone` | Cria ou atualiza a agenda do dispositivo no KV. |
| `/test` | — | Envia um push de teste para o `externalId` do dispositivo. |

Em caso de erro, o app espera uma resposta JSON com `error`; mensagens adequadas são exibidas na tela de status do servidor.

## Backend Cloudflare: Worker, KV e Cron

O Worker em produção é responsável pelo agendamento; o navegador não precisa (nem consegue de modo confiável) acordar sozinho com o app fechado. Para manter a integração já validada, confira estes pontos antes de alterar o backend:

1. **KV:** mantenha um namespace vinculado ao Worker para armazenar as agendas por dispositivo, horários, intervalo, fuso e último envio.
2. **CORS:** permita `POST`, `Content-Type` e a origem `https://marcus-vlgarcia.github.io` (e a origem local apenas durante desenvolvimento).
3. **OneSignal:** mantenha as credenciais no ambiente/secrets do Worker — nunca no repositório ou no navegador. O Worker deve enviar ao `externalId` recebido, não a uma lista global de usuários.
4. **Cron Trigger:** execute com frequência suficiente para identificar horários vencidos e registrar o último envio; isso evita lembretes duplicados em execuções seguintes.
5. **Fuso horário:** respeite o campo IANA `timezone` recebido em `/config`, em vez de assumir o fuso do Worker.
6. **Teste:** mantenha `/test` separado do Cron para diagnosticar inscrição, CORS e credenciais sem esperar o próximo ciclo.

Após alterar Worker, KV, Cron ou a configuração do OneSignal, valide: ativação de push no celular, salvamento da agenda, botão de teste e ao menos um lembrete agendado. Não publique segredos, tokens de REST API, IDs privados de KV ou arquivos de ambiente.

## PWA e publicação

O front-end é publicado pelo GitHub Pages a partir da branch configurada no repositório. O `service-worker.js` usa cache de rede com fallback offline e também importa o service worker do OneSignal. Mudanças nesse arquivo exigem cuidado: ele é parte do caminho de recebimento de Web Push.

O `index.html` contém a configuração do OneSignal e o escopo do service worker para `/agua-app/`. Se o nome do repositório, o domínio ou a pasta de publicação mudar, revise esses dois valores antes de publicar.

## Dados e privacidade

- Registros de água, meta, copo, horários, URL do Worker e identificadores do dispositivo ficam no `localStorage` do navegador. Ao mudar de dia, o app arquiva os registros e a meta usada naquele dia. A atualização preserva os registros ainda presentes na instalação.
- As médias incluem os dias com registros entre os últimos 7 ou 30 dias, inclusive hoje.
- Limpar os dados do navegador ou remover o app instalado apaga esse estado local; ele não é sincronizado entre aparelhos.
- O backend recebe somente o necessário para a agenda e a entrega do push. Revise a política do OneSignal e a configuração do Worker se o app for compartilhado com outras pessoas.

## Próximos passos

- Versionar o código do Cloudflare Worker e a configuração de infraestrutura neste repositório, sem expor secrets.
- Depois de versionar e validar o Worker em ambiente separado, implementar adiamento de 15 minutos, pausa até amanhã, agendas por dia da semana e regras baseadas no último consumo e na meta. O Cron precisa aplicar essas regras para que funcionem com o app fechado.
- Validar agendas compartilhadas ou independentes entre aparelhos e preparar o empacotamento Android.
- Considerar exportação/importação do histórico e backup opcional, com consentimento do usuário.
- Automatizar a verificação de arquivos estáticos e do manifesto em cada publicação.

## Princípio de manutenção

Ao evoluir este projeto, preserve o fluxo **PWA → OneSignal → Worker/KV/Cron → OneSignal → dispositivo**. Alterações no visual ou no registro local não devem remover a identificação `agua-<deviceId>`, as rotas `/config` e `/test`, nem o `service-worker.js` integrado ao OneSignal sem uma substituição testada ponta a ponta.
