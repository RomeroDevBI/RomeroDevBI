// Importação de clientes em massa (linhas já lidas de CSV/planilha pelo painel).
const { normalizePhone } = require('./reminders');

const MAX_ROWS = 5000;
const norm = (h) => String(h).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
const ALIASES = {
  name: ['nome', 'name', 'cliente', 'client', 'customer', 'fullname', 'nomecompleto'],
  phone: ['telefone', 'phone', 'celular', 'whatsapp', 'tel', 'mobile', 'fone', 'phonenumber'],
  address: ['endereco', 'address', 'rua', 'street', 'local', 'location', 'enderecocompleto'],
  notes: ['observacoes', 'observacao', 'notes', 'note', 'obs', 'anotacoes', 'comments', 'comentarios'],
  lang: ['idioma', 'language', 'lang', 'lingua'],
};

function canonical(row) {
  const out = {};
  for (const [k, v] of Object.entries(row || {})) {
    const nk = norm(k);
    const field = Object.keys(ALIASES).find((f) => f === nk || ALIASES[f].includes(nk));
    if (field && out[field] === undefined) out[field] = v == null ? '' : String(v).trim();
  }
  return out;
}

function parseLang(v) {
  const s = norm(v || '');
  if (!s) return null;
  if (['en', 'ingles', 'english', 'eng', 'enus'].includes(s)) return 'en';
  if (['pt', 'portugues', 'portuguese', 'ptbr', 'br'].includes(s)) return 'pt';
  return undefined; // inválido
}

module.exports = ({ app, q, one, run, tx, wrap, must, adminOnly }) => {
  app.post('/api/clients/import', adminOnly, wrap((req) => {
    const rows = req.body.rows;
    must(Array.isArray(rows) && rows.length > 0, 'Nenhuma linha para importar');
    must(rows.length <= MAX_ROWS, `Máximo de ${MAX_ROWS} clientes por importação`);
    const dry = !!req.body.dry_run;
    const cc = process.env.DEFAULT_COUNTRY_CODE || '1';

    const existing = q('SELECT id, name, phone, address FROM clients');
    const byPhone = new Map(), byKey = new Map();
    const key = (n, a) => `${norm(n)}|${norm(a)}`;
    const index = (c) => {
      const p = normalizePhone(c.phone, cc);
      if (p) byPhone.set(p, c.id);
      byKey.set(key(c.name, c.address), c.id);
    };
    existing.forEach(index);

    const result = { created: 0, updated: 0, skipped: 0, errors: [], total: rows.length };
    const plan = [];
    rows.forEach((raw, i) => {
      const line = i + 2; // linha na planilha (1 = cabeçalho)
      const r = canonical(raw);
      if (!r.name && !r.address && !r.phone) { result.skipped += 1; return; } // linha vazia
      if (!r.name) return result.errors.push({ row: line, error: 'Nome é obrigatório' });
      if (!r.address) return result.errors.push({ row: line, error: 'Endereço é obrigatório' });
      const lang = parseLang(r.lang);
      if (lang === undefined) return result.errors.push({ row: line, error: 'Idioma inválido (use pt ou en)' });
      const phoneN = normalizePhone(r.phone, cc);
      const id = (phoneN && byPhone.get(phoneN)) || byKey.get(key(r.name, r.address)) || null;
      const rec = { id, name: r.name, phone: r.phone || null, address: r.address, notes: r.notes || null, lang };
      plan.push(rec);
      if (id) result.updated += 1; else result.created += 1;
      // evita duplicar dentro do próprio arquivo
      if (!id) { const fake = { id: -plan.length, name: r.name, phone: r.phone, address: r.address }; index(fake); rec.tempId = fake.id; }
      else rec.id = id;
    });
    // linhas repetidas no arquivo viram atualização da primeira
    const tempToReal = new Map();

    if (!dry) {
      tx(() => {
        for (const p of plan) {
          let id = p.id;
          if (id !== null && id < 0) id = tempToReal.get(id) ?? null;
          if (id === null) {
            const r = run('INSERT INTO clients (name,phone,address,notes,lang) VALUES (?,?,?,?,?)', p.name, p.phone, p.address, p.notes, p.lang || 'pt');
            if (p.tempId) tempToReal.set(p.tempId, Number(r.lastInsertRowid));
          } else {
            const old = one('SELECT * FROM clients WHERE id = ?', id);
            run('UPDATE clients SET name=?, phone=?, address=?, notes=?, lang=?, active=1 WHERE id=?',
              p.name, p.phone ?? old.phone, p.address, p.notes ?? old.notes, p.lang ?? old.lang, id);
          }
        }
      });
    }
    return { ...result, dry_run: dry };
  }));
};
