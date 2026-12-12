// Almoço, jornada (início da 1ª casa → fim da última) e comparação de tempo por casa.
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const mins = (a, b) => (a && b ? Math.max(0, (new Date(b) - new Date(a)) / 60000) : null);
const round1 = (v) => (v === null ? null : Math.round(v * 10) / 10);

module.exports = ({ app, q, one, run, wrap, must, HttpError, adminOnly, atOf }) => {
  const localToday = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); };
  const dateOf = (v) => { const d = v || localToday(); must(DATE_RE.test(d), 'Data inválida'); return d; };

  // ----- almoço (funcionário) -----
  app.post('/api/lunch/start', wrap((req) => {
    must(req.user.role === 'employee', 'Apenas funcionários registram almoço');
    const date = dateOf(req.body.date);
    must(!one('SELECT 1 FROM lunch_breaks WHERE employee_id = ? AND date = ?', req.user.id, date), 'Almoço já registrado hoje');
    run('INSERT INTO lunch_breaks (employee_id,date,start_at) VALUES (?,?,?)', req.user.id, date, atOf(req));
    return one('SELECT * FROM lunch_breaks WHERE employee_id = ? AND date = ?', req.user.id, date);
  }));

  app.post('/api/lunch/end', wrap((req) => {
    must(req.user.role === 'employee', 'Apenas funcionários registram almoço');
    const date = dateOf(req.body.date);
    const l = one('SELECT * FROM lunch_breaks WHERE employee_id = ? AND date = ?', req.user.id, date);
    must(l, 'Inicie o almoço primeiro');
    must(!l.end_at, 'Almoço já finalizado');
    run('UPDATE lunch_breaks SET end_at = ? WHERE id = ?', atOf(req) < l.start_at ? l.start_at : atOf(req), l.id);
    return one('SELECT * FROM lunch_breaks WHERE id = ?', l.id);
  }));

  // ----- jornada: da 1ª casa iniciada até a última finalizada -----
  function workdays(from, to, employeeId) {
    const p = [from, to];
    const empSql = employeeId ? 'AND s.employee_id = ?' : '';
    if (employeeId) p.push(employeeId);
    const svcs = q(`SELECT s.employee_id, s.date, s.checkin_at, s.checkout_at, s.status FROM services s
                    WHERE s.date BETWEEN ? AND ? AND s.status IN ('em_andamento','concluido') ${empSql}`, ...p);
    const lunches = q(`SELECT * FROM lunch_breaks WHERE date BETWEEN ? AND ? ${employeeId ? 'AND employee_id = ?' : ''}`, ...p);
    const names = Object.fromEntries(q('SELECT id, name FROM users').map((u) => [u.id, u.name]));
    const days = new Map();
    const get = (emp, date) => {
      const k = `${emp}|${date}`;
      if (!days.has(k)) days.set(k, { employee_id: emp, employee_name: names[emp], date, first_in: null, last_out: null, houses: 0, ongoing: false, lunch_start: null, lunch_end: null });
      return days.get(k);
    };
    for (const s of svcs) {
      const d = get(s.employee_id, s.date);
      d.houses += 1;
      if (s.status === 'em_andamento') d.ongoing = true;
      if (s.checkin_at && (!d.first_in || s.checkin_at < d.first_in)) d.first_in = s.checkin_at;
      if (s.checkout_at && (!d.last_out || s.checkout_at > d.last_out)) d.last_out = s.checkout_at;
    }
    for (const l of lunches) { const d = get(l.employee_id, l.date); d.lunch_start = l.start_at; d.lunch_end = l.end_at; }
    const now = new Date().toISOString();
    return [...days.values()].map((d) => {
      const end = d.ongoing ? now : d.last_out;
      const span = mins(d.first_in, end);
      const lunch = d.lunch_start ? mins(d.lunch_start, d.lunch_end || now) : 0;
      return { ...d, span_min: round1(span), lunch_min: round1(lunch), net_min: span === null ? null : round1(Math.max(0, span - lunch)) };
    }).sort((a, b) => b.date.localeCompare(a.date) || String(a.employee_name).localeCompare(String(b.employee_name)));
  }

  app.get('/api/workdays', wrap((req) => {
    const date = req.query.date;
    const from = req.query.from || date || localToday();
    const to = req.query.to || date || from;
    must(DATE_RE.test(from) && DATE_RE.test(to), 'Período inválido');
    const emp = req.user.role === 'admin' ? (req.query.employee_id ? Number(req.query.employee_id) : null) : req.user.id;
    return workdays(from, to, emp);
  }));

  // ----- comparação de tempo por casa e por funcionário -----
  app.get('/api/reports/house-times', adminOnly, wrap((req) => {
    const to = req.query.to || localToday();
    const from = req.query.from || to.slice(0, 8) + '01';
    must(DATE_RE.test(from) && DATE_RE.test(to), 'Período inválido');
    const rows = q(`SELECT s.id, s.date, s.client_id, c.name AS client_name, s.employee_id, u.name AS employee_name,
                      ROUND((julianday(s.checkout_at) - julianday(s.checkin_at)) * 1440, 1) AS duration_min
                    FROM services s JOIN clients c ON c.id = s.client_id JOIN users u ON u.id = s.employee_id
                    WHERE s.status = 'concluido' AND s.checkin_at IS NOT NULL AND s.checkout_at IS NOT NULL AND s.date BETWEEN ? AND ?
                    ORDER BY s.date DESC, s.id DESC`, from, to).filter((r) => r.duration_min > 0);
    const avg = (a) => a.reduce((x, y) => x + y, 0) / a.length;
    const byClient = new Map();
    for (const r of rows) {
      if (!byClient.has(r.client_id)) byClient.set(r.client_id, { client_id: r.client_id, client_name: r.client_name, rows: [] });
      byClient.get(r.client_id).rows.push(r);
    }
    const clients = [...byClient.values()].map((c) => {
      const d = c.rows.map((r) => r.duration_min);
      const emps = new Map();
      for (const r of c.rows) {
        if (!emps.has(r.employee_id)) emps.set(r.employee_id, { employee_id: r.employee_id, employee_name: r.employee_name, d: [] });
        emps.get(r.employee_id).d.push(r.duration_min);
      }
      return {
        client_id: c.client_id, client_name: c.client_name, count: d.length,
        avg_min: round1(avg(d)), min_min: Math.min(...d), max_min: Math.max(...d),
        by_employee: [...emps.values()].map((e) => ({ employee_id: e.employee_id, employee_name: e.employee_name, count: e.d.length, avg_min: round1(avg(e.d)) }))
          .sort((a, b) => a.avg_min - b.avg_min),
      };
    }).sort((a, b) => a.client_name.localeCompare(b.client_name));
    // desempenho relativo: tempo do funcionário ÷ média da casa (só casas com 2+ execuções)
    const houseAvg = Object.fromEntries(clients.map((c) => [c.client_id, c]));
    const perEmp = new Map();
    for (const r of rows) {
      const h = houseAvg[r.client_id];
      if (!perEmp.has(r.employee_id)) perEmp.set(r.employee_id, { employee_id: r.employee_id, employee_name: r.employee_name, count: 0, total: 0, ratios: [] });
      const e = perEmp.get(r.employee_id);
      e.count += 1; e.total += r.duration_min;
      if (h.count >= 2) e.ratios.push(r.duration_min / h.avg_min);
    }
    const employees = [...perEmp.values()].map((e) => ({
      employee_id: e.employee_id, employee_name: e.employee_name, count: e.count, avg_min: round1(e.total / e.count),
      vs_house_pct: e.ratios.length ? Math.round((avg(e.ratios) - 1) * 100) : null, // negativo = mais rápido que a média das casas
    })).sort((a, b) => a.employee_name.localeCompare(b.employee_name));
    return { from, to, clients, employees, services: rows.slice(0, 500) };
  }));
};
