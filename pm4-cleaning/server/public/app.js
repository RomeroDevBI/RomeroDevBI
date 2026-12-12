'use strict';
const $ = (s, r = document) => r.querySelector(s);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = (v) => Number(v || 0).toLocaleString(locale(), { style: 'currency', currency: lang === 'en' ? 'USD' : 'BRL' });
const fmtN = (v) => Number(v || 0).toLocaleString(locale(), { maximumFractionDigits: 2 });
const today = (off = 0) => { const d = new Date(); d.setDate(d.getDate() + off); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); };
const dFmt = (d) => (d ? new Date(d + 'T12:00:00').toLocaleDateString(locale()) : '');
const hhmm = (iso) => (iso ? new Date(iso).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' }) : '—');
const dur = (m) => (m == null ? '—' : `${Math.floor(m / 60)}h ${String(Math.round(m % 60)).padStart(2, '0')}m`);
const STATUS = () => ({ agendado: t('Agendado'), em_andamento: t('Em andamento'), concluido: t('Concluído'), cancelado: t('Cancelado') });
const tag = (s) => `<span class="tag ${s}">${STATUS()[s] || s}</span>`;
const url = (p) => `/api/photos/${p}?token=${encodeURIComponent(token)}`;
const KIND = () => ({ before: t('Antes'), after: t('Depois'), incident: t('Incidente') });

let token = localStorage.getItem('pm4token');
let me = null;

async function api(method, path, body) {
  const r = await fetch('/api' + path, {
    method, headers: { 'content-type': 'application/json', 'x-lang': lang, ...(token ? { authorization: 'Bearer ' + token } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await r.json().catch(() => ({}));
  if (r.status === 401 && token) { logout(); throw new Error(t('Sessão expirada')); }
  if (!r.ok) throw new Error(data.error || 'Erro ' + r.status);
  return data;
}
function toast(msg) { const x = $('#toast'); x.textContent = msg; x.classList.add('show'); setTimeout(() => x.classList.remove('show'), 2800); }
function logout() { token = null; me = null; localStorage.removeItem('pm4token'); renderLogin(); }
const langSwitch = () => `<span class="lang"><a data-l="pt" class="${lang === 'pt' ? 'on' : ''}">PT</a>|<a data-l="en" class="${lang === 'en' ? 'on' : ''}">EN</a></span>`;
function bindLang(rerender) { document.querySelectorAll('.lang a').forEach((a) => (a.onclick = () => { setLang(a.dataset.l); rerender(); })); }

// ---- modal de formulário genérico ----
function form(title, fields, values, onSubmit, submitLabel = t('Salvar')) {
  const m = $('#modal');
  m.innerHTML = `<form method="dialog" id="mf"><h2>${esc(title)}</h2>
    ${fields.map((f) => `<label>${esc(f.label)}</label>${
      f.type === 'select' ? `<select name="${f.name}">${f.options.map((o) => `<option value="${esc(o.value)}" ${String(o.value) === String(values[f.name] ?? '') ? 'selected' : ''}>${esc(o.label)}</option>`).join('')}</select>`
      : f.type === 'textarea' ? `<textarea name="${f.name}" rows="3">${esc(values[f.name] ?? '')}</textarea>`
      : `<input name="${f.name}" type="${f.type || 'text'}" ${f.step ? `step="${f.step}"` : ''} value="${esc(values[f.name] ?? '')}" ${f.required ? 'required' : ''} ${f.autocomplete ? `autocomplete="${f.autocomplete}"` : ''}>`}`).join('')}
    <div class="err" id="merr"></div>
    <div class="acts"><button type="button" class="btn ghost" id="mc">${t('Cancelar')}</button><button class="btn green">${submitLabel}</button></div></form>`;
  m.classList.remove('wide'); m.showModal();
  $('#mc').onclick = () => m.close();
  $('#mf').onsubmit = async (e) => {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(e.target));
    try { await onSubmit(data); m.close(); } catch (err) { $('#merr').textContent = err.message; }
  };
}
function panel(html) { const m = $('#modal'); m.innerHTML = html; m.classList.add('wide'); m.showModal(); return m; }

// ---- login ----
function renderLogin() {
  $('#app').innerHTML = `<div class="login"><form id="lf">
    <div style="text-align:right">${langSwitch()}</div>
    <div class="brand"><span class="drop"></span>PM4 Cleaning</div>
    <label>${t('Usuário')}</label><input name="username" autocomplete="username" required autofocus>
    <label>${t('Senha')}</label><input name="password" type="password" autocomplete="current-password" required>
    <div class="err" id="lerr"></div><button class="btn green full">${t('Entrar')}</button></form></div>`;
  bindLang(renderLogin);
  $('#lf').onsubmit = async (e) => {
    e.preventDefault();
    try {
      const r = await api('POST', '/auth/login', Object.fromEntries(new FormData(e.target)));
      if (r.user.role !== 'admin') throw new Error(t('Este painel é restrito ao administrador. Funcionários usam o app iOS.'));
      token = r.token; me = r.user; localStorage.setItem('pm4token', token); renderShell();
    } catch (err) { $('#lerr').textContent = err.message; }
  };
}

// ---- shell ----
const PAGES = { painel: ['Painel', pagePainel], agenda: ['Agenda', pageAgenda], clientes: ['Clientes', pageClientes], estoque: ['Estoque', pageEstoque], lembretes: ['Lembretes', pageLembretes], contas: ['Contas', pageContas] };
let page = 'painel';
function renderShell() {
  $('#app').innerHTML = `<div class="shell"><nav><div class="brand"><span class="drop"></span>PM4</div>
    ${Object.entries(PAGES).map(([k, [l]]) => `<a data-p="${k}" class="${k === page ? 'on' : ''}">${t(l)}</a>`).join('')}
    <div class="sp"></div><div style="padding:0 12px">${langSwitch()}</div><a id="pw">${t('Alterar minha senha')}</a><a id="lo">${t('Sair')} (${esc(me.name)})</a></nav><main id="main"></main></div>`;
  document.querySelectorAll('nav a[data-p]').forEach((a) => (a.onclick = () => { page = a.dataset.p; renderShell(); }));
  bindLang(renderShell);
  $('#lo').onclick = logout;
  $('#pw').onclick = () => form(t('Alterar senha'), [
    { name: 'current', label: t('Senha atual'), type: 'password', required: true },
    { name: 'next', label: t('Nova senha (mín. 6 caracteres)'), type: 'password', required: true }],
  {}, async (d) => { await api('POST', '/me/password', d); toast(t('Senha alterada')); });
  PAGES[page][1]($('#main')).catch((e) => ($('#main').innerHTML = `<div class="err">${esc(e.message)}</div>`));
}

// ---- Painel ----
async function pagePainel(el) {
  const first = today().slice(0, 8) + '01';
  el.innerHTML = `<h1>${t('Painel')}</h1><div class="bar"><div><label>${t('De')}</label><input type="date" id="f" value="${first}"></div><div><label>${t('Até')}</label><input type="date" id="t" value="${today()}"></div><button class="btn" id="go">${t('Atualizar')}</button></div><div id="out"></div>`;
  const load = async () => {
    const qs = `from=${$('#f').value}&to=${$('#t').value}`;
    const [r, wd, ht] = await Promise.all([api('GET', `/reports/summary?${qs}`), api('GET', `/workdays?${qs}`), api('GET', `/reports/house-times?${qs}`)]);
    const T = r.totals, max = Math.max(1, ...r.byDay.map((d) => d.receita));
    const fastest = (c) => c.by_employee[0], slowest = (c) => c.by_employee[c.by_employee.length - 1];
    $('#out').innerHTML = `<div class="cards">
      <div class="card kpi"><small>${t('Receita (concluídos)')}</small><b>${money(T.receita)}</b></div>
      <div class="card kpi"><small>${t('A receber (agendados)')}</small><b>${money(T.a_receber)}</b></div>
      <div class="card kpi"><small>${t('Serviços no período')}</small><b>${T.total}</b></div>
      <div class="card kpi"><small>${t('Concluídos')}</small><b>${T.concluido}</b></div>
      <div class="card kpi"><small>${t('Em andamento')}</small><b>${T.em_andamento}</b></div>
      <div class="card kpi"><small>${t('Cancelados')}</small><b>${T.cancelado}</b></div>
      <div class="card kpi"><small>${t('Compras de insumos')}</small><b>${money(T.compras)}</b></div></div>
      <div class="card" style="margin-bottom:18px"><b>${t('Receita por dia')}</b><div class="bars" style="margin-top:10px">${r.byDay.map((d) => `<div title="${dFmt(d.date)}: ${money(d.receita)}" style="height:${(d.receita / max) * 100}%"></div>`).join('') || `<span class="mut">${t('Sem dados no período')}</span>`}</div></div>

      <h3>${t('Jornada dos funcionários')}</h3><p class="mut" style="margin-top:-8px">${t('Da 1ª casa iniciada até a última finalizada, menos o almoço')}</p>
      <table><tr><th>${t('Data')}</th><th>${t('Funcionário')}</th><th>${t('Início')}</th><th>${t('Fim')}</th><th class="r">${t('Casas')}</th><th class="r">${t('Jornada')}</th><th class="r">${t('Almoço')}</th><th class="r">${t('Líquido')}</th></tr>
      ${wd.map((w) => `<tr><td>${dFmt(w.date)}</td><td>${esc(w.employee_name)}</td><td>${hhmm(w.first_in)}</td><td>${w.ongoing ? `<span class="tag em_andamento">${t('em curso')}</span>` : hhmm(w.last_out)}</td><td class="r">${w.houses}</td><td class="r">${dur(w.span_min)}</td><td class="r">${w.lunch_start ? `${hhmm(w.lunch_start)}–${hhmm(w.lunch_end)} (${dur(w.lunch_min)})` : '—'}</td><td class="r"><b>${dur(w.net_min)}</b></td></tr>`).join('') || `<tr><td colspan="8" class="mut">${t('Sem jornada registrada no período.')}</td></tr>`}</table>

      <h3>${t('Tempo por casa')}</h3><p class="mut" style="margin-top:-8px">${t('Quem fez cada casa e quanto tempo levou (média por funcionário)')}</p>
      <table><tr><th>${t('Cliente')}</th><th class="r">${t('Execuções')}</th><th class="r">${t('Média')}</th><th>${t('Funcionário')}</th><th>${t('Mais rápido')}</th><th>${t('Mais lento')}</th></tr>
      ${ht.clients.map((c) => `<tr><td><b>${esc(c.client_name)}</b></td><td class="r">${c.count}</td><td class="r">${dur(c.avg_min)}</td>
        <td>${c.by_employee.map((e) => `<div>${esc(e.employee_name)}: <b>${dur(e.avg_min)}</b> <span class="mut">(${e.count}×)</span></div>`).join('')}</td>
        <td>${c.by_employee.length > 1 ? `${esc(fastest(c).employee_name)}` : '—'}</td><td>${c.by_employee.length > 1 ? `${esc(slowest(c).employee_name)}` : '—'}</td></tr>`).join('') || `<tr><td colspan="6" class="mut">${t('Sem execuções com check-in/check-out no período.')}</td></tr>`}</table>
      <h3>${t('Comparação por funcionário')}</h3>
      <table><tr><th>${t('Funcionário')}</th><th class="r">${t('Casas')}</th><th class="r">${t('Média')}</th><th class="r">${t('vs. média das casas')}</th></tr>
      ${ht.employees.map((e) => `<tr><td>${esc(e.employee_name)}</td><td class="r">${e.count}</td><td class="r">${dur(e.avg_min)}</td><td class="r">${e.vs_house_pct == null ? '—' : `<span class="tag ${e.vs_house_pct <= 0 ? 'concluido' : 'cancelado'}">${e.vs_house_pct > 0 ? '+' : ''}${e.vs_house_pct}% ${e.vs_house_pct <= 0 ? t('mais rápido') : t('mais lento')}</span>`}</td></tr>`).join('') || `<tr><td colspan="4" class="mut">—</td></tr>`}</table>

      <h3>${t('Incidentes')}</h3>${r.incidents.length ? `<div class="grid">${r.incidents.map((i) => `<div class="card inc"><a href="${url(i.id)}" target="_blank" rel="noopener"><img src="${url(i.id)}" loading="lazy" alt=""></a><b>${esc(i.client_name)}</b><br><span class="mut">${dFmt(i.date)} · ${esc(i.employee_name)}</span><p>${esc(i.note)}</p></div>`).join('')}</div>` : `<p class="mut">${t('Nenhum incidente no período.')}</p>`}

      <h3>${t('Por funcionário')}</h3><table><tr><th>${t('Funcionário')}</th><th class="r">${t('Serviços')}</th><th class="r">${t('Concluídos')}</th><th class="r">${t('Horas')}</th><th class="r">${t('Receita')}</th></tr>
      ${r.byEmployee.map((e) => `<tr><td>${esc(e.name)}</td><td class="r">${e.total}</td><td class="r">${e.concluido}</td><td class="r">${fmtN(e.horas)}</td><td class="r">${money(e.receita)}</td></tr>`).join('') || '<tr><td colspan="5" class="mut">—</td></tr>'}</table>
      <h3>${t('Alertas de estoque')}</h3>${r.lowStock.length ? `<table><tr><th>${t('Insumo')}</th><th class="r">${t('Em estoque')}</th><th class="r">${t('Mínimo')}</th></tr>${r.lowStock.map((s) => `<tr><td>${esc(s.name)}</td><td class="r"><span class="tag low">${fmtN(s.central_qty)} ${esc(s.unit)}</span></td><td class="r">${fmtN(s.min_qty)}</td></tr>`).join('')}</table>` : `<p class="mut">${t('Nenhum insumo abaixo do mínimo.')}</p>`}`;
  };
  $('#go').onclick = () => load().catch((e) => toast(e.message));
  await load();
}

// ---- Agenda ----
async function pageAgenda(el) {
  const [users, clients] = await Promise.all([api('GET', '/users'), api('GET', '/clients')]);
  const emps = users.filter((u) => u.role === 'employee' && u.active);
  el.innerHTML = `<h1>${t('Agenda de serviços')}</h1><div class="bar">
    <div><label>${t('Data')}</label><input type="date" id="d" value="${today()}"></div>
    <div><label>${t('Funcionário')}</label><select id="e"><option value="">${t('Todos')}</option>${emps.map((u) => `<option value="${u.id}">${esc(u.name)}</option>`).join('')}</select></div>
    <div class="grow"></div><button class="btn green" id="new">${t('+ Novo serviço')}</button></div><div id="out"></div>`;
  const map = (lat, lng) => (lat != null ? ` <a title="${t('Ver no mapa')}" target="_blank" rel="noopener" href="https://maps.google.com/?q=${lat},${lng}">📍</a>` : '');
  const load = async () => {
    const e = $('#e').value;
    const list = await api('GET', `/services?date=${$('#d').value}${e ? '&employee_id=' + e : ''}`);
    $('#out').innerHTML = `<table><tr><th>${t('Hora')}</th><th>${t('Cliente')}</th><th>${t('Funcionário')}</th><th>${t('Check-in')}</th><th>${t('Check-out')}</th><th>${t('Duração')}</th><th>${t('Fotos')}</th><th class="r">${t('Valor')}</th><th>${t('Status')}</th><th></th></tr>
    ${list.map((s) => `<tr><td>${esc(s.start_time)}${s.end_time ? '–' + esc(s.end_time) : ''}</td><td><b>${esc(s.client_name)}</b><br><span class="mut">${esc(s.client_address)}</span>${s.notes_log.length ? `<br><span class="tag em_andamento">📝 ${s.notes_log.length}</span>` : ''}</td><td>${esc(s.employee_name)}</td>
      <td>${hhmm(s.checkin_at)}${map(s.checkin_lat, s.checkin_lng)}</td><td>${hhmm(s.checkout_at)}${map(s.checkout_lat, s.checkout_lng)}</td><td>${dur(s.duration_min)}</td>
      <td>${s.photos.length ? `📷 ${s.photos.length}` : ''}${s.photos.some((p) => p.kind === 'incident') ? ' <span class="tag low">⚠ ' + t('Incidente') + '</span>' : ''}</td>
      <td class="r">${money(s.price)}</td><td>${tag(s.status)}</td><td><button class="btn ghost sm" data-id="${s.id}">${t('Detalhes')}</button></td></tr>`).join('') || `<tr><td colspan="10" class="mut">${t('Nenhum serviço nesta data.')}</td></tr>`}</table>`;
    document.querySelectorAll('[data-id]').forEach((b) => (b.onclick = () => details(b.dataset.id)));
  };
  const fields = (isEdit) => [
    { name: 'client_id', label: t('Cliente'), type: 'select', options: clients.filter((c) => c.active).map((c) => ({ value: c.id, label: c.name })) },
    { name: 'employee_id', label: t('Funcionário'), type: 'select', options: emps.map((u) => ({ value: u.id, label: u.name })) },
    { name: 'date', label: t('Data'), type: 'date', required: true },
    { name: 'start_time', label: t('Horário inicial'), type: 'time', required: true },
    { name: 'end_time', label: t('Horário final (opcional)'), type: 'time' },
    { name: 'type', label: t('Tipo de serviço') },
    { name: 'price', label: t('Valor (R$)'), type: 'number', step: '0.01' },
    ...(isEdit ? [{ name: 'status', label: t('Status'), type: 'select', options: Object.entries(STATUS()).map(([value, label]) => ({ value, label })) }] : []),
    { name: 'notes', label: t('Observações'), type: 'textarea' }];
  const edit = (s) => form(t('Editar serviço'), fields(true), s, async (d) => { await api('PATCH', '/services/' + s.id, d); toast(t('Serviço atualizado')); await load(); });

  async function details(id) {
    const s = await api('GET', '/services/' + id);
    const cl = clients.find((c) => c.id === s.client_id);
    const grp = (k) => s.photos.filter((p) => p.kind === k);
    const m = panel(`<h2>${esc(s.client_name)} ${tag(s.status)}</h2><p class="mut">${dFmt(s.date)} · ${esc(s.start_time)} · ${esc(s.employee_name)} · ${esc(s.client_address)}</p>
      ${cl?.notes ? `<div class="card"><b>${t('Rotina / observações do cliente')}</b><p>${esc(cl.notes)}</p></div>` : ''}
      <div class="card"><b>${t('Registro')}</b><p>${t('Check-in')}: ${hhmm(s.checkin_at) === '—' ? t('Sem check-in') : hhmm(s.checkin_at)} · ${t('Check-out')}: ${hhmm(s.checkout_at)} · ${t('Duração')}: ${dur(s.duration_min)}</p>
        ${s.consumption.length ? `<p>${t('Insumos usados')}: ${s.consumption.map((c) => `${esc(c.name)} ${fmtN(c.qty)} ${esc(c.unit)}`).join(', ')}</p>` : ''}${s.checkout_notes ? `<p>“${esc(s.checkout_notes)}”</p>` : ''}</div>
      <h3>${t('Anotações e pedidos do cliente')}</h3>
      ${s.notes_log.map((n) => `<div class="note"><b>${esc(n.author)}</b> <span class="mut">${new Date(n.created_at).toLocaleString(locale())}</span><br>${esc(n.text)}</div>`).join('') || `<p class="mut">${t('Nenhuma anotação.')}</p>`}
      <div style="display:flex;gap:8px;margin-top:8px"><input id="nt" placeholder="${t('Escreva a anotação...')}"><button class="btn sm" id="na">${t('Adicionar anotação')}</button></div>
      <h3>${t('Fotos')}</h3>
      ${['before', 'after', 'incident'].map((k) => `<b>${KIND()[k]}</b><div class="grid sm">${grp(k).map((p) => `<div class="ph"><a href="${url(p.id)}" target="_blank" rel="noopener"><img src="${url(p.id)}" loading="lazy" alt=""></a>${p.note ? `<small>${esc(p.note)}</small>` : ''}<button class="x" data-del="${p.id}" title="${t('Excluir')}">×</button></div>`).join('') || `<span class="mut">${t('Sem fotos.')}</span>`}</div>`).join('')}
      <div class="acts"><button class="btn ghost" id="ed">${t('Editar')}</button><button class="btn" id="cl">${t('Fechar')}</button></div>`);
    $('#cl').onclick = () => m.close();
    $('#ed').onclick = () => { m.close(); edit(s); };
    $('#na').onclick = async () => { const v = $('#nt').value.trim(); if (!v) return; try { await api('POST', `/services/${id}/notes`, { text: v }); toast(t('Anotação adicionada')); await details(id); await load(); } catch (e) { toast(e.message); } };
    m.querySelectorAll('[data-del]').forEach((b) => (b.onclick = async () => { if (!confirm(t('Excluir foto?'))) return; await api('DELETE', '/photos/' + b.dataset.del); toast(t('Foto excluída')); await details(id); await load(); }));
  }
  $('#new').onclick = () => {
    if (!clients.some((c) => c.active) || !emps.length) return toast(t('Cadastre ao menos um cliente e um funcionário antes.'));
    form(t('Novo serviço'), fields(false), { date: $('#d').value, start_time: '08:00', type: t('Limpeza padrão'), price: 0 }, async (d) => { await api('POST', '/services', d); toast(t('Serviço agendado')); await load(); }, t('Agendar'));
  };
  $('#d').onchange = $('#e').onchange = () => load().catch((e) => toast(e.message));
  await load();
}

// ---- CSV (leitura no navegador) ----
function parseCSV(text) {
  text = text.replace(/^﻿/, '');
  const first = text.split(/\r?\n/, 1)[0];
  const delim = [';', '\t', ','].map((d) => [d, first.split(d).length]).sort((a, b) => b[1] - a[1])[0][0];
  const rows = []; let row = [], cur = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
    else if (c === '"') q = true;
    else if (c === delim) { row.push(cur); cur = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cur); rows.push(row); row = []; cur = ''; }
    else cur += c;
  }
  if (cur !== '' || row.length) { row.push(cur); rows.push(row); }
  while (rows.length && rows[rows.length - 1].every((c) => c.trim() === '')) rows.pop(); // só remove linhas vazias do final
  const [head, ...body] = rows; // linhas vazias do meio são mantidas para a numeração de erros bater com a planilha
  if (!head) return [];
  return body.map((r) => Object.fromEntries(head.map((h, i) => [h.trim(), (r[i] ?? '').trim()])));
}

// ---- Clientes ----
async function pageClientes(el) {
  let filter = '';
  const f = () => [{ name: 'name', label: t('Nome'), required: true }, { name: 'phone', label: t('Telefone') }, { name: 'address', label: t('Endereço'), required: true },
    { name: 'lang', label: t('Idioma das mensagens'), type: 'select', options: [{ value: 'pt', label: t('Português') }, { value: 'en', label: t('Inglês') }] },
    { name: 'notes', label: t('Observações (acesso, pets, chaves…)'), type: 'textarea' }];
  const load = async () => {
    const all = await api('GET', '/clients');
    const list = all.filter((c) => !filter || `${c.name} ${c.address} ${c.phone || ''}`.toLowerCase().includes(filter));
    el.innerHTML = `<h1>${t('Clientes')} <span class="mut" style="font-size:14px">(${all.length})</span></h1><div class="bar"><div class="grow"><input id="q" placeholder="${t('Buscar cliente...')}" value="${esc(filter)}"></div>
      <button class="btn ghost" id="tpl">${t('Baixar modelo')}</button><label class="btn ghost" style="margin:0;cursor:pointer;color:var(--navy);font-size:14px">${t('Importar planilha (CSV)')}<input type="file" id="imp" accept=".csv,.txt,text/csv" hidden></label>
      <button class="btn green" id="new">${t('+ Novo cliente')}</button></div>
    <table><tr><th>${t('Nome')}</th><th>${t('Telefone')}</th><th>${t('Endereço')}</th><th>${t('Observações')}</th><th></th></tr>
    ${list.map((c) => `<tr><td><b>${esc(c.name)}</b> <span class="tag">${c.lang === 'en' ? 'EN' : 'PT'}</span> ${c.active ? '' : `<span class="tag cancelado">${t('Inativo')}</span>`}</td><td>${esc(c.phone)}</td><td>${esc(c.address)}</td><td>${esc(c.notes)}</td><td><button class="btn ghost sm" data-id="${c.id}">${t('Editar')}</button></td></tr>`).join('') || `<tr><td colspan="5" class="mut">${t('Nenhum cliente.')}</td></tr>`}</table>`;
    $('#q').oninput = (e) => { filter = e.target.value.trim().toLowerCase(); const p = e.target.selectionStart; load().then(() => { const i = $('#q'); i.focus(); i.setSelectionRange(p, p); }); };
    $('#new').onclick = () => form(t('Novo cliente'), f(), { lang: lang === 'en' ? 'en' : 'pt' }, async (d) => { await api('POST', '/clients', d); await load(); });
    el.querySelectorAll('[data-id]').forEach((b) => (b.onclick = () => {
      const c = all.find((x) => x.id == b.dataset.id);
      form(t('Editar cliente'), [...f(), { name: 'active', label: t('Situação'), type: 'select', options: [{ value: 1, label: t('Ativo') }, { value: 0, label: t('Inativo') }] }], { ...c, active: c.active ? 1 : 0 },
        async (d) => { d.active = d.active === '1'; await api('PATCH', '/clients/' + c.id, d); await load(); });
    }));
    $('#tpl').onclick = () => {
      const csv = '﻿nome;telefone;endereço;observações;idioma\nMaria Silva;(555) 123-4567;"123 Main St, Apt 4";"Cão pequeno; chave com o porteiro";en\nJoão Souza;(11) 98888-7777;Rua das Flores 45;;pt\n';
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })); a.download = 'modelo-clientes.csv'; a.click();
    };
    $('#imp').onchange = async (e) => {
      const file = e.target.files[0]; if (!file) return;
      try {
        const rows = parseCSV(await file.text());
        const dry = await api('POST', '/clients/import', { rows, dry_run: true });
        const m = panel(`<h2>${t('Importar clientes')}</h2><p class="mut">${t('Arquivo lido: ')}${rows.length}${t(' linhas.')}</p>
          <div class="cards"><div class="card kpi"><small>${t('Novos')}</small><b>${dry.created}</b></div><div class="card kpi"><small>${t('Atualizados')}</small><b>${dry.updated}</b></div><div class="card kpi"><small>${t('Ignorados (vazios)')}</small><b>${dry.skipped}</b></div><div class="card kpi"><small>${t('Com erro')}</small><b>${dry.errors.length}</b></div></div>
          ${dry.errors.length ? `<table><tr><th>${t('Linha')}</th><th>${t('Erro')}</th></tr>${dry.errors.slice(0, 50).map((x) => `<tr><td>${x.row}</td><td>${esc(x.error)}</td></tr>`).join('')}</table>` : ''}
          <p class="mut">${t('Colunas aceitas: nome, telefone, endereço, observações, idioma (pt/en). Clientes já existentes (mesmo telefone ou nome+endereço) são atualizados, não duplicados.')}</p>
          <div class="err" id="merr"></div><div class="acts"><button class="btn ghost" id="cc">${t('Cancelar')}</button><button class="btn green" id="ok" ${dry.created + dry.updated ? '' : 'disabled'}>${t('Confirmar importação')}</button></div>`);
        $('#cc').onclick = () => m.close();
        $('#ok').onclick = async () => { try { const r = await api('POST', '/clients/import', { rows }); m.close(); toast(`${t('Importação concluída')}: +${r.created} / ↻${r.updated}`); await load(); } catch (err) { $('#merr').textContent = err.message; } };
      } catch (err) { toast(err.message); }
      e.target.value = '';
    };
  };
  await load();
}

// ---- Estoque ----
async function pageEstoque(el) {
  let tab = 'geral';
  const load = async () => {
    const [ov, supplies, users] = await Promise.all([api('GET', '/stock/overview'), api('GET', '/supplies'), api('GET', '/users')]);
    const emps = users.filter((u) => u.role === 'employee' && u.active);
    const low = supplies.filter((s) => s.active && s.low);
    el.innerHTML = `<h1>${t('Estoque de insumos')}</h1>
      ${low.length ? `<div class="card" style="border-color:var(--red);margin-bottom:12px"><b style="color:var(--red)">⚠ ${t('Insumos abaixo do mínimo')}:</b> ${low.map((s) => `${esc(s.name)} (${fmtN(s.central_qty)} ${esc(s.unit)})`).join(' · ')}</div>` : ''}
      <div class="bar"><div class="tabs">${[['geral', 'Visão geral'], ['func', 'Por funcionário'], ['mov', 'Movimentações']].map(([k, l]) => `<button data-t="${k}" class="${tab === k ? 'on' : ''}">${t(l)}</button>`).join('')}</div><div class="grow"></div>
      <button class="btn ghost" id="ns">${t('+ Novo insumo')}</button><button class="btn green" id="mv">${t('Registrar movimentação')}</button></div><div id="out"></div>`;
    el.querySelectorAll('[data-t]').forEach((b) => (b.onclick = () => { tab = b.dataset.t; load(); }));
    const out = $('#out');
    if (tab === 'geral') {
      out.innerHTML = `<table><tr><th>${t('Insumo')}</th><th class="r">${t('Estoque central')}</th><th class="r">${t('Com funcionários')}</th><th class="r">${t('Consumido (total)')}</th><th class="r">${t('Mínimo')}</th><th class="r">${t('Último preço')}</th><th class="r">${t('Valor em estoque')}</th><th></th></tr>
      ${supplies.map((s) => {
        const held = ov.employees.reduce((a, e) => a + (e.items.find((i) => i.supply_id === s.id)?.qty || 0), 0);
        return `<tr><td><b>${esc(s.name)}</b> ${s.active ? '' : `<span class="tag cancelado">${t('Inativo')}</span>`}</td><td class="r">${s.low && s.active ? `<span class="tag low">${fmtN(s.central_qty)} ${esc(s.unit)}</span>` : fmtN(s.central_qty) + ' ' + esc(s.unit)}</td><td class="r">${fmtN(held)} ${esc(s.unit)}</td><td class="r">${fmtN(s.consumed_total)} ${esc(s.unit)}</td><td class="r">${fmtN(s.min_qty)}</td><td class="r">${s.last_price == null ? '—' : money(s.last_price)}</td><td class="r">${s.stock_value == null ? '—' : money(s.stock_value)}</td><td><button class="btn ghost sm" data-s="${s.id}">${t('Editar')}</button></td></tr>`;
      }).join('') || `<tr><td colspan="8" class="mut">${t('Nenhum insumo cadastrado.')}</td></tr>`}</table>`;
      out.querySelectorAll('[data-s]').forEach((b) => (b.onclick = () => {
        const s = supplies.find((x) => x.id == b.dataset.s);
        form(t('Editar insumo'), [{ name: 'name', label: t('Nome do insumo'), required: true }, { name: 'unit', label: t('Unidade (un, L, kg…)') }, { name: 'min_qty', label: t('Estoque mínimo'), type: 'number', step: '0.01' },
          { name: 'active', label: t('Situação'), type: 'select', options: [{ value: 1, label: t('Ativo') }, { value: 0, label: t('Inativo') }] }], { ...s, active: s.active ? 1 : 0 },
        async (d) => { d.active = d.active === '1'; await api('PATCH', '/supplies/' + s.id, d); await load(); });
      }));
    } else if (tab === 'func') {
      out.innerHTML = ov.employees.map((e) => `<div class="card" style="margin-bottom:12px"><b>${esc(e.name)}</b>
        <table style="margin-top:8px"><tr><th>${t('Insumo')}</th><th class="r">${t('Em mãos')}</th><th class="r">${t('Já consumido')}</th></tr>
        ${e.items.map((i) => { const s = ov.supplies.find((x) => x.id === i.supply_id); return s ? `<tr><td>${esc(s.name)}</td><td class="r">${fmtN(i.qty)} ${esc(s.unit)}</td><td class="r">${fmtN(i.consumed)} ${esc(s.unit)}</td></tr>` : ''; }).join('') || `<tr><td colspan="3" class="mut">${t('Sem movimentações')}</td></tr>`}</table></div>`).join('') || `<p class="mut">${t('Nenhum funcionário ativo.')}</p>`;
    } else {
      const mv = await api('GET', '/supplies/movements');
      const L = { entrada: t('Entrada (compra)'), ajuste: t('Ajuste'), entrega: t('Entrega ao funcionário'), consumo: t('Consumo em serviço'), devolucao: t('Devolução'), baixa: t('Saída (baixa)') };
      out.innerHTML = `<table><tr><th>${t('Data')}</th><th>${t('Tipo')}</th><th>${t('Insumo')}</th><th class="r">${t('Quantidade')}</th><th class="r">${t('Preço unit.')}</th><th>${t('Funcionário')}</th><th>${t('Observação')}</th></tr>${mv.map((m) => `<tr><td>${new Date(m.created_at).toLocaleString(locale())}</td><td>${L[m.type]}</td><td>${esc(m.supply_name)}</td><td class="r">${fmtN(m.qty)} ${esc(m.unit)}</td><td class="r">${m.unit_price == null ? '' : money(m.unit_price)}</td><td>${esc(m.employee_name)}</td><td>${esc(m.note)}</td></tr>`).join('') || `<tr><td colspan="7" class="mut">${t('Sem movimentações.')}</td></tr>`}</table>`;
    }
    $('#ns').onclick = () => form(t('Novo insumo'), [{ name: 'name', label: t('Nome do insumo'), required: true }, { name: 'unit', label: t('Unidade (un, L, kg…)') }, { name: 'min_qty', label: t('Estoque mínimo'), type: 'number', step: '0.01' }], { unit: 'un', min_qty: 0 }, async (d) => { await api('POST', '/supplies', d); await load(); });
    $('#mv').onclick = () => {
      if (!supplies.length) return toast(t('Cadastre um insumo primeiro.'));
      form(t('Registrar movimentação'), [
        { name: 'type', label: t('Tipo'), type: 'select', options: [{ value: 'entrada', label: t('Entrada (compra/reposição)') }, { value: 'entrega', label: t('Entrega ao funcionário') }, { value: 'devolucao', label: t('Devolução do funcionário') }, { value: 'baixa', label: t('Saída do estoque (perda/descarte)') }, { value: 'ajuste', label: t('Ajuste de inventário (+/−)') }] },
        { name: 'supply_id', label: t('Insumo'), type: 'select', options: supplies.filter((s) => s.active).map((s) => ({ value: s.id, label: `${s.name} (${s.unit})` })) },
        { name: 'qty', label: t('Quantidade'), type: 'number', step: '0.01', required: true },
        { name: 'unit_price', label: t('Preço unitário de compra'), type: 'number', step: '0.01' },
        { name: 'employee_id', label: t('Funcionário (para entrega/devolução)'), type: 'select', options: emps.map((u) => ({ value: u.id, label: u.name })) },
        { name: 'note', label: t('Observação') }], {},
      async (d) => { await api('POST', '/supplies/movements', d); toast(t('Movimentação registrada')); await load(); });
    };
  };
  await load();
}

// ---- Lembretes ----
async function pageLembretes(el) {
  let date = today(1);
  const load = async () => {
    const [r, cfg] = await Promise.all([api('GET', '/reminders?date=' + date), api('GET', '/reminders/config')]);
    const ST = { pending: t('Pendente'), sent: t('Enviado'), manual: t('Enviado (manual)'), failed: t('Falhou') };
    el.innerHTML = `<h1>${t('Lembretes ao cliente')}</h1>
      <div class="card" style="margin-bottom:14px"><b>${cfg.auto_enabled ? '✅ ' + t('Envio automático ativo') + ` (${cfg.channel.toUpperCase()} · ${cfg.hour}h)` : '⚪ ' + t('Envio automático desativado')}</b>
        ${cfg.auto_enabled ? '' : `<p class="mut" style="margin:6px 0 0">${t('Sem o Twilio configurado, use os botões de WhatsApp/SMS: abrem a mensagem pronta para enviar com 1 toque.')}</p>`}</div>
      <div class="bar"><div><label>${t('Serviços do dia')}</label><input type="date" id="d" value="${date}"></div><div class="grow"></div>
        <button class="btn ghost" id="cfg">${t('Modelo da mensagem')}</button>${cfg.auto_enabled ? `<button class="btn green" id="all">${t('Enviar pendentes agora')}</button>` : ''}</div>
      <table><tr><th>${t('Hora')}</th><th>${t('Cliente')}</th><th>${t('Telefone')}</th><th>${t('Mensagem')}</th><th>${t('Status')}</th><th></th></tr>
      ${r.items.map((i) => `<tr><td>${esc(i.time)}</td><td><b>${esc(i.client_name)}</b> <span class="tag">${i.client_lang === 'en' ? 'EN' : 'PT'}</span><br><span class="mut">${esc(i.employee_name)}</span></td>
        <td>${i.phone ? esc(i.phone) : `<span class="tag low">${t('Sem telefone')}</span>`}</td><td style="max-width:360px"><small>${esc(i.message)}</small></td>
        <td><span class="tag ${i.status === 'failed' ? 'cancelado' : i.status === 'pending' ? 'agendado' : 'concluido'}">${ST[i.status]}</span>${i.error ? `<br><small class="mut">${esc(i.error)}</small>` : ''}</td>
        <td style="white-space:nowrap">${i.phone ? `<a class="btn sm green" target="_blank" rel="noopener" href="${i.wa_link}" data-m="${i.service_id}">WhatsApp</a> <a class="btn sm ghost" href="${i.sms_link}" data-m="${i.service_id}">SMS</a>` : ''}</td></tr>`).join('') || `<tr><td colspan="6" class="mut">${t('Nenhum serviço para lembrar nesta data.')}</td></tr>`}</table>`;
    $('#d').onchange = (e) => { date = e.target.value; load(); };
    el.querySelectorAll('[data-m]').forEach((a) => a.addEventListener('click', () => { api('POST', `/reminders/${a.dataset.m}/manual`).then(() => setTimeout(load, 800)).catch(() => {}); }));
    if ($('#all')) $('#all').onclick = async () => { try { const x = await api('POST', '/reminders/send', { date }); toast(`${t('Resultado do envio')}: ${x.results.map((y) => y.status).join(', ') || '—'}`); await load(); } catch (e) { toast(e.message); } };
    $('#cfg').onclick = () => form(t('Modelo da mensagem'), [
      { name: 'template_pt', label: t('Modelo em português'), type: 'textarea' }, { name: 'template_en', label: t('Modelo em inglês'), type: 'textarea' },
      { name: 'hour', label: t('Hora do envio automático (0–23)'), type: 'number' }], { ...cfg },
    async (d) => { await api('PUT', '/reminders/config', d); toast(t('Configuração salva')); await load(); });
  };
  await load();
}

// ---- Contas (usuários) ----
async function pageContas(el) {
  const load = async () => {
    const list = await api('GET', '/users');
    el.innerHTML = `<h1>${t('Contas de usuários')}</h1><div class="bar"><div class="grow"></div><button class="btn green" id="new">${t('+ Nova conta')}</button></div>
    <table><tr><th>${t('Nome')}</th><th>${t('Usuário')}</th><th>${t('Perfil')}</th><th>${t('Telefone')}</th><th>${t('Situação')}</th><th></th></tr>
    ${list.map((u) => `<tr><td><b>${esc(u.name)}</b></td><td>${esc(u.username)}</td><td>${u.role === 'admin' ? t('Administrador') : t('Funcionário')}</td><td>${esc(u.phone)}</td><td>${u.active ? `<span class="tag concluido">${t('Ativa')}</span>` : `<span class="tag cancelado">${t('Desativada')}</span>`}</td><td><button class="btn ghost sm" data-id="${u.id}">${t('Editar')}</button></td></tr>`).join('')}</table>`;
    const roles = [{ value: 'employee', label: t('Funcionário') }, { value: 'admin', label: t('Administrador') }];
    $('#new').onclick = () => form(t('Nova conta'), [{ name: 'name', label: t('Nome completo'), required: true }, { name: 'username', label: t('Usuário (login)'), required: true, autocomplete: 'off' },
      { name: 'password', label: t('Senha (mín. 6 caracteres)'), type: 'password', required: true, autocomplete: 'new-password' }, { name: 'role', label: t('Perfil'), type: 'select', options: roles }, { name: 'phone', label: t('Telefone') }], { role: 'employee' },
    async (d) => { await api('POST', '/users', d); await load(); });
    el.querySelectorAll('[data-id]').forEach((b) => (b.onclick = () => {
      const u = list.find((x) => x.id == b.dataset.id);
      form(t('Editar conta') + ' — ' + u.username, [{ name: 'name', label: t('Nome'), required: true }, { name: 'phone', label: t('Telefone') }, { name: 'role', label: t('Perfil'), type: 'select', options: roles },
        { name: 'active', label: t('Situação'), type: 'select', options: [{ value: 1, label: t('Ativa') }, { value: 0, label: t('Desativada') }] },
        { name: 'password', label: t('Nova senha (deixe em branco para manter)'), type: 'password', autocomplete: 'new-password' }], { ...u, active: u.active ? 1 : 0, password: '' },
      async (d) => { d.active = d.active === '1'; if (!d.password) delete d.password; await api('PATCH', '/users/' + u.id, d); await load(); });
    }));
  };
  await load();
}

(async () => {
  if (token) {
    try { me = await api('GET', '/me'); if (me.role !== 'admin') throw 0; return renderShell(); } catch { logout(); return; }
  }
  renderLogin();
})();
