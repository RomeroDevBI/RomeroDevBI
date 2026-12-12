# PM4 Cleaning — Agendamento, Check-in/Check-out e Estoque

Sistema para a operação de limpeza residencial: agenda de serviços, check-in/check-out dos
funcionários no cliente (com localização), controle de insumos e visão administrativa.

```
pm4-cleaning/
├── server/   API (Node + SQLite) + painel administrativo web
├── desktop/  App desktop (Electron) — embute o servidor; instalar na máquina servidora
└── mobile/   App iOS (Expo / React Native) — funcionários e administrador
```

## Funcionalidades

| | Funcionário (iOS) | Administrador (iOS + desktop) |
|---|---|---|
| Login com usuário e senha | ✅ | ✅ |
| Agenda de serviços por dia | **só os seus** | de todos, com filtro por funcionário |
| Check-in / check-out em cada casa (GPS) | ✅ **opcional** — dá para concluir direto | acompanha (link do mapa no painel) |
| Almoço (iniciar / finalizar) | ✅ | vê na jornada |
| **Jornada**: 1ª casa iniciada → última finalizada (− almoço) | vê a própria | ✅ por dia e funcionário |
| Fotos de **antes** e **depois** | ✅ (câmera ou galeria) | vê / exclui |
| **Reportar incidente** (descrição + foto) | ✅ | vê no painel (galeria de incidentes) |
| Anotações (pedido do cliente / mudança de rotina) | ✅ por serviço | vê; rotina fixa no cadastro do cliente |
| Painel: tempo por casa, **quem fez** e comparação entre funcionários | — | ✅ |
| Estoque: entradas (com **preço de compra**), entregas, baixas, ajustes | insumos em mãos | ✅ geral + por funcionário, valor em estoque, **alerta de estoque baixo** |
| Lembrete ao cliente no dia anterior (WhatsApp / SMS) | — | ✅ |
| Importação de clientes em massa (CSV) | — | ✅ |
| Português / English | ✅ | ✅ (app, painel e mensagens aos clientes) |

**Jornada de trabalho:** conta do check-in da primeira casa ao check-out da última. Como o check-in é
opcional, só entram no cálculo as casas em que houve check-in/check-out; sem check-in na 1ª casa a jornada
começa na primeira que tiver. O almoço é descontado no tempo líquido.

**Estoque:** compra → *estoque central* (com preço unitário); admin faz *entrega* ao funcionário; o
funcionário informa o que usou no *check-out* (baixa automática). Há devolução, *baixa* (perda/descarte) e
ajuste de inventário, com histórico. Insumos abaixo do mínimo geram alerta no painel e no app.

## Modo offline (funcionário sem internet)

O app do funcionário funciona **sem sinal**: tudo é gravado primeiro no aparelho e enviado ao servidor
automaticamente, em segundo plano, quando a conexão voltar.

- **Funciona offline:** ver a agenda (hoje, ontem e os próximos 7 dias, já carregados), check-in/check-out,
  almoço, fotos (antes/depois/incidente), anotações, baixa de insumos e a jornada do dia.
- **Horário real:** cada ação guarda a hora em que foi feita, não a hora do envio — a jornada e o tempo por
  casa saem corretos mesmo se a sincronização ocorrer horas depois.
- **Faixa de status** no topo das telas: 📴 sem conexão · 🔄 sincronizando · ✅ tudo sincronizado · ⚠ item com erro.
  Toque nela (ou em Perfil → *Ver pendências*) para ver a fila, **Sincronizar agora**, tentar de novo ou descartar.
- **Sem duplicar:** cada ação tem um identificador único; se a conexão cair no meio do envio, o reenvio não repete
  fotos, anotações nem baixas de estoque. O envio respeita a ordem em que as ações foram feitas.
- **Conflitos:** se o servidor recusar uma ação (ex.: o admin cancelou o serviço enquanto o funcionário estava
  offline), ela fica marcada com o motivo e **não trava** as demais.
- **Primeiro acesso:** o funcionário precisa entrar uma vez com conexão ao servidor (Wi‑Fi da empresa/VPN). Depois disso
  o app abre e funciona mesmo sem sinal. Sair da conta com pendências não enviadas pede confirmação (elas seriam apagadas).
- O administrador (iOS/desktop) trabalha sempre online.

Observações: o relógio do aparelho define o horário da ação (o servidor aceita até 30 dias no passado e rejeita horários
futuros). O app mantém no aparelho só os últimos dias de agenda; fotos pendentes ficam guardadas até o envio.

## Lembretes ao cliente (mensagem no dia anterior)

Tela **Lembretes** do painel: lista os serviços de amanhã com a mensagem pronta (no idioma de cada cliente,
editável) e botões **WhatsApp** e **SMS** que abrem o app do aparelho com o texto preenchido — 1 toque para enviar.

Envio **automático** (opcional, via [Twilio](https://www.twilio.com)): defina as variáveis antes de iniciar o servidor.

| Variável | Exemplo |
|---|---|
| `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN` | credenciais da conta Twilio |
| `TWILIO_FROM` | número remetente, ex. `+15551234567` |
| `REMINDER_CHANNEL` | `sms` (padrão) ou `whatsapp` |
| `REMINDER_HOUR` | hora do envio diário, padrão `18` (ajustável também no painel) |
| `DEFAULT_COUNTRY_CODE` | código do país para telefones sem `+`, padrão `1` (EUA). Brasil: `55` |

O servidor envia 1 lembrete por serviço, tenta até 3 vezes em caso de falha e mostra o status na tela.
WhatsApp comercial exige modelo de mensagem aprovado pela Meta; SMS funciona direto.

## Importar clientes em massa

Painel → **Clientes → Importar planilha (CSV)**. Exporte o Excel/Google Sheets como CSV. Colunas aceitas
(português ou inglês): `nome/name`, `telefone/phone`, `endereço/address`, `observações/notes`, `idioma/language` (pt/en).
Mostra uma prévia (novos, atualizados, erros por linha) antes de confirmar. Reimportar não duplica: clientes com o
mesmo telefone (ou nome + endereço) são atualizados. **Baixar modelo** gera um CSV de exemplo.

## 1. Servidor / desktop

Requer Node 22.13+.

```bash
cd server && npm install && npm start      # http://localhost:3000
```

Primeiro acesso: usuário `admin`, senha `admin123` — **troque em “Alterar minha senha”**.
Defina outros valores iniciais com `ADMIN_USER`, `ADMIN_PASSWORD`; porta com `PORT`;
pasta dos dados (SQLite) com `PM4_DATA_DIR` (padrão `server/data/`, faça backup dela).
O console mostra o IP da rede local (ex.: `http://192.168.0.10:3000`), usado no app iOS.

Versão desktop instalável (Electron, abre o painel e roda o servidor junto):

```bash
cd desktop && npm install
npm start        # executa
npm run dist     # gera instalador (.dmg / .exe / AppImage) em desktop/dist
```

Testes: `cd server && npm test` (API + sincronização offline ponta a ponta) e `cd mobile && npm test` (lógica offline do app).

Fotos ficam em `PM4_DATA_DIR/photos` e o banco em `PM4_DATA_DIR/pm4.sqlite` — **faça backup das duas**.
Bancos criados em versões anteriores são migrados automaticamente na primeira inicialização.

## 2. App iOS

```bash
cd mobile && npm install
npx expo install --fix     # alinha as versões do SDK Expo
npx expo start             # abra no iPhone com o app Expo Go, ou: npm run ios (Mac + Xcode)
```

Na tela de login informe o endereço do servidor (`http://IP-DO-SERVIDOR:3000`), usuário e senha.
iPhone e servidor precisam estar na mesma rede (ou use VPN / HTTPS público — veja abaixo).
Para publicar na App Store: `npx eas build --platform ios` (conta Apple Developer necessária).

## Segurança e produção

- Senhas guardadas com bcrypt; sessão por token JWT (30 dias), guardado no Keychain do iOS.
- Bloqueio de tentativas de login repetidas. Funcionários só acessam os próprios serviços.
- Fora da rede local, coloque o servidor atrás de HTTPS (ex.: Caddy/Nginx ou Cloudflare Tunnel);
  o app iOS aceita `http` apenas para IPs/`.local` da rede interna.
- Faça backup periódico de `PM4_DATA_DIR`.
