const path = require('node:path');
const fs = require('node:fs');
const crypto = require('node:crypto');
const os = require('node:os');
const { openDb, seedAdmin } = require('./db');
const { createApp } = require('./app');
const { makeTwilioSender } = require('./reminders');

function start({ dataDir = process.env.PM4_DATA_DIR || path.join(__dirname, '..', 'data'), port = Number(process.env.PORT) || 3000 } = {}) {
  fs.mkdirSync(dataDir, { recursive: true });
  const db = openDb(path.join(dataDir, 'pm4.sqlite'));

  // segredo JWT persistente (ou via variável de ambiente)
  let jwtSecret = process.env.JWT_SECRET;
  if (!jwtSecret) {
    const f = path.join(dataDir, '.jwt-secret');
    if (!fs.existsSync(f)) fs.writeFileSync(f, crypto.randomBytes(48).toString('hex'), { mode: 0o600 });
    jwtSecret = fs.readFileSync(f, 'utf8');
  }

  const username = process.env.ADMIN_USER || 'admin';
  const password = process.env.ADMIN_PASSWORD || 'admin123';
  if (seedAdmin(db, { username, password })) {
    console.log(`[PM4] Administrador inicial criado: usuário "${username}". TROQUE A SENHA no primeiro acesso.`);
  }

  const reminderSender = makeTwilioSender();
  const app = createApp({ db, jwtSecret, dataDir, reminderSender });
  if (reminderSender) {
    console.log(`[PM4] Lembretes automáticos ATIVOS (${reminderSender.channel}).`);
    const tick = () => app.locals.runReminders().then((r) => r.length && console.log('[PM4] Lembretes:', r.map((x) => x.status).join(','))).catch((e) => console.error('[PM4] Lembretes:', e.message));
    setInterval(tick, 5 * 60 * 1000).unref();
    setTimeout(tick, 15 * 1000).unref();
  } else {
    console.log('[PM4] Lembretes automáticos desativados (sem Twilio). Use a tela "Lembretes" para enviar por WhatsApp/SMS.');
  }
  return new Promise((resolve) => {
    const server = app.listen(port, '0.0.0.0', () => {
      const ips = Object.values(os.networkInterfaces()).flat().filter((i) => i && i.family === 'IPv4' && !i.internal).map((i) => i.address);
      console.log(`[PM4] Servidor rodando na porta ${server.address().port}`);
      console.log(`[PM4] Painel: http://localhost:${server.address().port}`);
      ips.forEach((ip) => console.log(`[PM4] Rede local (use no app iOS): http://${ip}:${server.address().port}`));
      resolve({ server, db, app });
    });
  });
}

if (require.main === module) start();
module.exports = { start };
