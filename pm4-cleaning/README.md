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
| Serviços do dia (navegar entre dias) | só os seus | de todos, filtro por funcionário |
| Check-in / check-out com GPS | ✅ | acompanha (com link do mapa no painel) |
| Baixa de insumos no check-out | ✅ | — |
| Estoque | insumos em mãos | geral (central + com funcionários) e **por funcionário** |
| Agendar/editar serviços, clientes | — | painel desktop |
| Entradas, entregas e ajustes de estoque | — | painel desktop |
| Contas (usuários) e financeiro (receita, a receber, horas) | — | ✅ |

**Estoque:** compra → *estoque central*; admin faz *entrega* ao funcionário; o funcionário informa o
que usou no *check-out* (baixa automática). Há ainda devolução e ajuste de inventário, com histórico.
Insumos abaixo do mínimo geram alerta.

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

Testes da API: `cd server && npm test`.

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
