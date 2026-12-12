// Lembrete ao cliente no dia anterior à limpeza (SMS/WhatsApp).
// - Envio automático: opcional, via Twilio (variáveis TWILIO_*). Roda todo dia após REMINDER_HOUR.
// - Envio manual: a tela "Lembretes" gera a mensagem pronta com links de 1 toque para WhatsApp e SMS.

const DEFAULT_TEMPLATES = {
  pt: 'Olá {cliente}! Lembrete: sua limpeza da PM4 Cleaning está agendada para amanhã, {data}, às {hora}, com {funcionario}. Se precisar remarcar, responda esta mensagem.',
  en: 'Hi {client}! Reminder: your PM4 Cleaning appointment is tomorrow, {date}, at {time}, with {employee}. Reply to this message if you need to reschedule.',
};
const MAX_AUTO_TRIES = 3;

function normalizePhone(raw, countryCode = '1') {
  if (!raw) return null;
  const s = String(raw).trim();
  let d = s.replace(/\D/g, '');
  if (!d) return null;
  if (s.startsWith('+')) return d.length >= 8 && d.length <= 15 ? '+' + d : null;
  if (d.startsWith('00')) d = d.slice(2);
  else if (d.length <= 11 && !(d.startsWith(countryCode) && d.length === countryCode.length + 10)) d = countryCode + d.replace(/^0+/, '');
  return d.length >= 8 && d.length <= 15 ? '+' + d : null;
}

function render(tpl, v) {
  return tpl.replace(/\{(\w+)\}/g, (m, k) => (v[k] !== undefined ? v[k] : m));
}

function makeTwilioSender(env = process.env) {
  const sid = env.TWILIO_ACCOUNT_SID, tok = env.TWILIO_AUTH_TOKEN, from = env.TWILIO_FROM;
  if (!sid || !tok || !from) return null;
  const channel = (env.REMINDER_CHANNEL || 'sms').toLowerCase() === 'whatsapp' ? 'whatsapp' : 'sms';
  const send = async ({ to, body }) => {
    const wa = channel === 'whatsapp';
    const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
      method: 'POST',
      headers: { Authorization: 'Basic ' + Buffer.from(`${sid}:${tok}`).toString('base64'), 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ From: wa ? `whatsapp:${from}` : from, To: wa ? `whatsapp:${to}` : to, Body: body }),
    });
    if (!res.ok) { const j = await res.json().catch(() => ({})); throw new Error(j.message || `Twilio HTTP ${res.status}`); }
  };
  send.channel = channel;
  return send;
}

function register({ app, q, one, run, wrap, must, adminOnly, str, reminderSender }) {
  const cc = process.env.DEFAULT_COUNTRY_CODE || '1';
  const getSetting = (k, d) => one('SELECT value FROM settings WHERE key = ?', k)?.value ?? d;
  const setSetting = (k, v) => run('INSERT INTO settings (key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', k, v);
  const localDate = (offsetDays = 0) => {
    const d = new Date(); d.setDate(d.getDate() + offsetDays);
    return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
  };
  const config = () => ({
    template_pt: getSetting('reminder_template_pt', DEFAULT_TEMPLATES.pt),
    template_en: getSetting('reminder_template_en', DEFAULT_TEMPLATES.en),
    hour: Number(getSetting('reminder_hour', process.env.REMINDER_HOUR || '18')),
  });

  function messageFor(s, cfg = config()) {
    const lang = s.client_lang === 'en' ? 'en' : 'pt';
    const loc = lang === 'en' ? 'en-US' : 'pt-BR';
    const date = new Date(s.date + 'T12:00:00').toLocaleDateString(loc, { weekday: 'long', day: 'numeric', month: 'long' });
    const first = (s.client_name || '').split(' ')[0];
    const vars = { cliente: first, client: first, data: date, date, hora: s.start_time, time: s.start_time,
      funcionario: s.employee_name.split(' ')[0], employee: s.employee_name.split(' ')[0], endereco: s.client_address, address: s.client_address };
    return render(lang === 'en' ? cfg.template_en : cfg.template_pt, vars);
  }

  function listFor(date) {
    const cfg = config();
    return q(`SELECT s.id, s.date, s.start_time, c.id AS client_id, c.name AS client_name, c.phone AS client_phone, c.lang AS client_lang,
                     c.address AS client_address, u.name AS employee_name
              FROM services s JOIN clients c ON c.id = s.client_id JOIN users u ON u.id = s.employee_id
              WHERE s.date = ? AND s.status IN ('agendado','em_andamento') ORDER BY s.start_time, s.id`, date).map((s) => {
      const phone = normalizePhone(s.client_phone, cc);
      const message = messageFor(s, cfg);
      const rems = q('SELECT status, error, channel, sent_at FROM reminders WHERE service_id = ? ORDER BY id DESC', s.id);
      const done = rems.find((r) => r.status === 'sent' || r.status === 'manual');
      return {
        service_id: s.id, date: s.date, time: s.start_time, client_name: s.client_name, client_lang: s.client_lang,
        employee_name: s.employee_name, phone, message,
        status: done ? done.status : rems[0]?.status === 'failed' ? 'failed' : 'pending',
        sent_at: done?.sent_at || null, error: done ? null : rems[0]?.error || null,
        fails: rems.filter((r) => r.status === 'failed').length,
        wa_link: phone ? `https://wa.me/${phone.slice(1)}?text=${encodeURIComponent(message)}` : null,
        sms_link: phone ? `sms:${phone}?&body=${encodeURIComponent(message)}` : null,
      };
    });
  }

  async function sendBatch(items) {
    const results = [];
    for (const it of items) {
      if (!it.phone) { results.push({ service_id: it.service_id, status: 'skipped', error: 'no_phone' }); continue; }
      try {
        await reminderSender({ to: it.phone, body: it.message });
        run("INSERT INTO reminders (service_id, channel, status) VALUES (?,?,'sent')", it.service_id, reminderSender.channel || 'sms');
        results.push({ service_id: it.service_id, status: 'sent' });
      } catch (e) {
        run("INSERT INTO reminders (service_id, channel, status, error) VALUES (?,?,'failed',?)", it.service_id, reminderSender.channel || 'sms', String(e.message).slice(0, 300));
        results.push({ service_id: it.service_id, status: 'failed', error: String(e.message) });
      }
    }
    return results;
  }

  // Chamado periodicamente pelo servidor: envia os lembretes de amanhã após a hora configurada.
  app.locals.runReminders = async (now = new Date()) => {
    if (!reminderSender) return [];
    if (now.getHours() < config().hour) return [];
    const todo = listFor(localDate(1)).filter((r) => r.status === 'pending' && r.fails < MAX_AUTO_TRIES && r.phone);
    return sendBatch(todo);
  };

  app.get('/api/reminders/config', adminOnly, wrap(() => ({
    ...config(), auto_enabled: !!reminderSender, channel: reminderSender?.channel || null, country_code: cc, defaults: DEFAULT_TEMPLATES,
  })));

  app.put('/api/reminders/config', adminOnly, wrap((req) => {
    const b = req.body;
    for (const [k, key] of [['template_pt', 'reminder_template_pt'], ['template_en', 'reminder_template_en']]) {
      if (b[k] !== undefined) { const t = str(b[k]); must(t && t.length <= 600, 'Modelo de mensagem inválido'); setSetting(key, t); }
    }
    if (b.hour !== undefined) { const h = Number(b.hour); must(Number.isInteger(h) && h >= 0 && h <= 23, 'Hora inválida'); setSetting('reminder_hour', String(h)); }
    return { ...config(), auto_enabled: !!reminderSender, channel: reminderSender?.channel || null, country_code: cc, defaults: DEFAULT_TEMPLATES };
  }));

  app.get('/api/reminders', adminOnly, wrap((req) => {
    const date = req.query.date || localDate(1);
    must(/^\d{4}-\d{2}-\d{2}$/.test(date), 'Data inválida');
    return { date, items: listFor(date) };
  }));

  // envio pelo provedor (SMS/WhatsApp), imediato
  app.post('/api/reminders/send', adminOnly, async (req, res, next) => {
    try {
      must(reminderSender, 'Envio automático não configurado. Use os botões de WhatsApp/SMS ou configure o Twilio (veja o README).');
      const date = req.body.date || localDate(1);
      const ids = Array.isArray(req.body.service_ids) ? req.body.service_ids.map(Number) : null;
      const todo = listFor(date).filter((r) => (ids ? ids.includes(r.service_id) : r.status !== 'sent' && r.status !== 'manual'));
      res.json({ results: await sendBatch(todo) });
    } catch (e) { next(e); }
  });

  // registra que o envio foi feito manualmente (WhatsApp/SMS abertos no aparelho)
  app.post('/api/reminders/:serviceId/manual', adminOnly, wrap((req) => {
    must(one('SELECT 1 FROM services WHERE id = ?', Number(req.params.serviceId)), 'Serviço não encontrado');
    run("INSERT INTO reminders (service_id, channel, status) VALUES (?, 'manual', 'manual')", Number(req.params.serviceId));
    return { ok: true };
  }));
}

module.exports = { register, normalizePhone, makeTwilioSender, DEFAULT_TEMPLATES };
