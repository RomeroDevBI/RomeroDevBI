// Fotos (antes / depois / incidente) e anotações dos serviços.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const KINDS = ['before', 'after', 'incident'];
const MAX_BYTES = 10 * 1024 * 1024;
const MAX_PER_SERVICE = 60;

// Identifica o tipo real pelo conteúdo (não confia no que o cliente declara)
function sniff(buf) {
  if (buf.length > 12 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return { ext: 'jpg', mime: 'image/jpeg' };
  if (buf.length > 12 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return { ext: 'png', mime: 'image/png' };
  if (buf.length > 12 && buf.subarray(0, 4).toString() === 'RIFF' && buf.subarray(8, 12).toString() === 'WEBP') return { ext: 'webp', mime: 'image/webp' };
  return null;
}

module.exports = ({ app, q, one, run, wrap, must, HttpError, str, dataDir, atOf }) => {
  const dir = path.join(dataDir, 'photos');
  fs.mkdirSync(dir, { recursive: true });

  const serviceFor = (req) => {
    const s = one('SELECT * FROM services WHERE id = ?', Number(req.params.id));
    if (!s || (req.user.role !== 'admin' && s.employee_id !== req.user.id)) throw new HttpError(404, 'Serviço não encontrado');
    return s;
  };

  app.post('/api/services/:id/photos', wrap((req) => {
    const s = serviceFor(req);
    const { kind, data } = req.body;
    const note = str(req.body.note);
    must(KINDS.includes(kind), 'Tipo de foto inválido');
    must(typeof data === 'string' && data.length > 0, 'Foto não enviada');
    must(kind !== 'incident' || note, 'Descreva o incidente');
    must(one('SELECT COUNT(*) c FROM service_photos WHERE service_id = ?', s.id).c < MAX_PER_SERVICE, 'Limite de fotos do serviço atingido');
    const buf = Buffer.from(data.replace(/^data:[^,]*,/, ''), 'base64');
    must(buf.length > 0 && buf.length <= MAX_BYTES, 'Arquivo muito grande');
    const type = sniff(buf);
    must(type, 'Formato de imagem não suportado (use JPEG ou PNG)');
    const file = `${crypto.randomUUID()}.${type.ext}`;
    fs.writeFileSync(path.join(dir, file), buf, { mode: 0o600 });
    const r = run('INSERT INTO service_photos (service_id,kind,file,note,created_by,created_at) VALUES (?,?,?,?,?,?)', s.id, kind, file, note || null, req.user.id, atOf(req));
    return one('SELECT id, kind, note, created_at FROM service_photos WHERE id = ?', r.lastInsertRowid);
  }));

  const photoFor = (req) => {
    const p = one('SELECT * FROM service_photos WHERE id = ?', Number(req.params.id));
    const s = p && one('SELECT employee_id FROM services WHERE id = ?', p.service_id);
    if (!p || !s || (req.user.role !== 'admin' && s.employee_id !== req.user.id)) throw new HttpError(404, 'Foto não encontrada');
    return p;
  };

  app.get('/api/photos/:id', (req, res, next) => {
    try {
      const p = photoFor(req);
      const mime = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' }[path.extname(p.file).slice(1)];
      res.set({ 'Content-Type': mime, 'Cache-Control': 'private, max-age=86400', 'X-Content-Type-Options': 'nosniff' });
      res.sendFile(path.join(dir, p.file), (e) => e && next(new HttpError(404, 'Foto não encontrada')));
    } catch (e) { next(e); }
  });

  app.delete('/api/photos/:id', wrap((req) => {
    const p = photoFor(req);
    must(req.user.role === 'admin' || p.created_by === req.user.id, 'Acesso restrito ao administrador');
    run('DELETE FROM service_photos WHERE id = ?', p.id);
    fs.rmSync(path.join(dir, p.file), { force: true });
    return { ok: true };
  }));

  // Anotações: pedidos do cliente, mudanças na rotina etc.
  app.post('/api/services/:id/notes', wrap((req) => {
    const s = serviceFor(req);
    const text = str(req.body.text);
    must(text, 'Escreva a anotação');
    must(text.length <= 2000, 'Anotação muito longa');
    const r = run('INSERT INTO service_notes (service_id,user_id,text,created_at) VALUES (?,?,?,?)', s.id, req.user.id, text, atOf(req));
    return one(`SELECT n.id, n.text, n.created_at, u.name AS author FROM service_notes n JOIN users u ON u.id = n.user_id WHERE n.id = ?`, r.lastInsertRowid);
  }));

  app.delete('/api/notes/:id', wrap((req) => {
    const n = one('SELECT * FROM service_notes WHERE id = ?', Number(req.params.id));
    if (!n) throw new HttpError(404, 'Anotação não encontrada');
    must(req.user.role === 'admin' || n.user_id === req.user.id, 'Acesso restrito ao administrador');
    run('DELETE FROM service_notes WHERE id = ?', n.id);
    return { ok: true };
  }));
};
