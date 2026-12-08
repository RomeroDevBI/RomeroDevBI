'use strict';
const $ = (s, r = document) => r.querySelector(s);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = (v) => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const fmtN = (v) => Number(v || 0).toLocaleString('pt-BR', { maximumFractionDigits: 2 });
const today = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); };
const dBR = (d) => (d ? d.split('-').reverse().join('/') : '');
const hhmm = (iso) => (iso ? new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : '—');
const STATUS = { agendado: 'Agendado', em_andamento: 'Em andamento', concluido: 'Concluído', cancelado: 'Cancelado' };
const tag = (s) => `<span class="tag ${s}">${STATUS[s] || s}</span>`;

let token = localStorage.getItem('pm4token');
let me = null;

async function api(method, path, body) {
  const r = await fetch('/api' + path, {
    method, headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await r.json().catch(() => ({}));
  if (r.status === 401 && token) { logout(); throw new Error('Sessão expirada'); }
  if (!r.ok) throw new Error(data.error || 'Erro ' + r.status);
  return data;
}
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); setTimeout(() => t.classList.remove('show'), 2600); }
function logout() { token = null; me = null; localStorage.removeItem('pm4token'); renderLogin(); }

// ---- modal de formulário genérico ----
function form(title, fields, values, onSubmit, submitLabel = 'Salvar') {
  const m = $('#modal');
  m.innerHTML = `<form method="dialog" id="mf"><h2>${esc(title)}</h2>
    ${fields.map((f) => `<label>${esc(f.label)}</label>${
      f.type === 'select' ? `<select name="${f.name}">${f.options.map((o) => `<option value="${esc(o.value)}" ${String(o.value) === String(values[f.name] ?? '') ? 'selected' : ''}>${esc(o.label)}</option>`).join('')}</select>`
      : f.type === 'textarea' ? `<textarea name="${f.name}" rows="3">${esc(values[f.name] ?? '')}</textarea>`
      : `<input name="${f.name}" type="${f.type || 'text'}" ${f.step ? `step="${f.step}"` : ''} value="${esc(values[f.name] ?? '')}" ${f.required ? 'required' : ''} ${f.autocomplete ? `autocomplete="${f.autocomplete}"` : ''}>`}`).join('')}
    <div class="err" id="merr"></div>
    <div class="acts"><button type="button" class="btn ghost" id="mc">Cancelar</button><button class="btn green">${submitLabel}</button></div></form>`;
  m.showModal();
  $('#mc').onclick = () => m.close();
  $('#mf').onsubmit = async (e) => {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(e.target));
    try { await onSubmit(data); m.close(); } catch (err) { $('#merr').textContent = err.message; }
  };
}

// ---- login ----
function renderLogin() {
  $('#app').innerHTML = `<div class="login"><form id="lf">
    <div class="brand"><span class="drop"></span>PM4 Cleaning</div>
    <label>Usuário</label><input name="username" autocomplete="username" required autofocus>
    <label>Senha</label><input name="password" type="password" autocomplete="current-password" required>
    <div class="err" id="lerr"></div><button class="btn green full">Entrar</button></form></div>`;
  $('#lf').onsubmit = async (e) => {
    e.preventDefault();
    try {
      const r = await api('POST', '/auth/login', Object.fromEntries(new FormData(e.target)));
      if (r.user.role !== 'admin') throw new Error('Este painel é restrito ao administrador. Funcionários usam o app iOS.');
      token = r.token; me = r.user; localStorage.setItem('pm4token', token); renderShell();
    } catch (err) { $('#lerr').textContent = err.message; }
  };
}

// ---- shell ----
const PAGES = { painel: ['Painel', pagePainel], agenda: ['Agenda', pageAgenda], clientes: ['Clientes', pageClientes], estoque: ['Estoque', pageEstoque], contas: ['Contas', pageContas] };
let page = 'painel';
function renderShell() {
  $('#app').innerHTML = `<div class="shell"><nav><div class="brand"><span class="drop"></span>PM4</div>
    ${Object.entries(PAGES).map(([k, [l]]) => `<a data-p="${k}" class="${k === page ? 'on' : ''}">${l}</a>`).join('')}
    <div class="sp"></div><a id="pw">Alterar minha senha</a><a id="lo">Sair (${esc(me.name)})</a></nav><main id="main"></main></div>`;
  document.querySelectorAll('nav a[data-p]').forEach((a) => (a.onclick = () => { page = a.dataset.p; renderShell(); }));
  $('#lo').onclick = logout;
  $('#pw').onclick = () => form('Alterar senha', [
    { name: 'current', label: 'Senha atual', type: 'password', required: true },
    { name: 'next', label: 'Nova senha (mín. 6 caracteres)', type: 'password', required: true }],
  {}, async (d) => { await api('POST', '/me/password', d); toast('Senha alterada'); });
  PAGES[page][1]($('#main')).catch((e) => ($('#main').innerHTML = `<div class="err">${esc(e.message)}</div>`));
}

// ---- Painel ----
async function pagePainel(el) {
  const first = today().slice(0, 8) + '01';
  el.innerHTML = `<h1>Painel</h1><div class="bar"><div><label>De</label><input type="date" id="f" value="${first}"></div><div><label>Até</label><input type="date" id="t" value="${today()}"></div><button class="btn" id="go">Atualizar</button></div><div id="out"></div>`;
  const load = async () => {
    const r = await api('GET', `/reports/summary?from=${$('#f').value}&to=${$('#t').value}`);
    const t = r.totals, max = Math.max(1, ...r.byDay.map((d) => d.receita));
    $('#out').innerHTML = `<div class="cards">
      <div class="card kpi"><small>Receita (concluídos)</small><b>${money(t.receita)}</b></div>
      <div class="card kpi"><small>A receber (agendados)</small><b>${money(t.a_receber)}</b></div>
      <div class="card kpi"><small>Serviços no período</small><b>${t.total}</b></div>
      <div class="card kpi"><small>Concluídos</small><b>${t.concluido}</b></div>
      <div class="card kpi"><small>Em andamento</small><b>${t.em_andamento}</b></div>
      <div class="card kpi"><small>Cancelados</small><b>${t.cancelado}</b></div></div>
      <div class="card" style="margin-bottom:18px"><b>Receita por dia</b><div class="bars" style="margin-top:10px">${r.byDay.map((d) => `<div title="${dBR(d.date)}: ${money(d.receita)}" style="height:${(d.receita / max) * 100}%"></div>`).join('') || '<span class="mut">Sem dados no período</span>'}</div></div>
      <h3>Por funcionário</h3><table><tr><th>Funcionário</th><th class="r">Serviços</th><th class="r">Concluídos</th><th class="r">Horas</th><th class="r">Receita</th></tr>
      ${r.byEmployee.map((e) => `<tr><td>${esc(e.name)}</td><td class="r">${e.total}</td><td class="r">${e.concluido}</td><td class="r">${fmtN(e.horas)}</td><td class="r">${money(e.receita)}</td></tr>`).join('') || '<tr><td colspan="5" class="mut">Nenhum funcionário</td></tr>'}</table>
      <h3>Alertas de estoque</h3>${r.lowStock.length ? `<table><tr><th>Insumo</th><th class="r">Em estoque</th><th class="r">Mínimo</th></tr>${r.lowStock.map((s) => `<tr><td>${esc(s.name)}</td><td class="r"><span class="tag low">${fmtN(s.central_qty)} ${esc(s.unit)}</span></td><td class="r">${fmtN(s.min_qty)}</td></tr>`).join('')}</table>` : '<p class="mut">Nenhum insumo abaixo do mínimo.</p>'}`;
  };
  $('#go').onclick = () => load().catch((e) => toast(e.message));
  await load();
}

// ---- Agenda ----
async function pageAgenda(el) {
  const [users, clients] = await Promise.all([api('GET', '/users'), api('GET', '/clients')]);
  const emps = users.filter((u) => u.role === 'employee' && u.active);
  el.innerHTML = `<h1>Agenda de serviços</h1><div class="bar">
    <div><label>Data</label><input type="date" id="d" value="${today()}"></div>
    <div><label>Funcionário</label><select id="e"><option value="">Todos</option>${emps.map((u) => `<option value="${u.id}">${esc(u.name)}</option>`).join('')}</select></div>
    <div class="grow"></div><button class="btn green" id="new">+ Novo serviço</button></div><div id="out"></div>`;
  const load = async () => {
    const e = $('#e').value;
    const list = await api('GET', `/services?date=${$('#d').value}${e ? '&employee_id=' + e : ''}`);
    $('#out').innerHTML = `<table><tr><th>Hora</th><th>Cliente</th><th>Funcionário</th><th>Tipo</th><th>Check-in</th><th>Check-out</th><th>Insumos usados</th><th class="r">Valor</th><th>Status</th><th></th></tr>
    ${list.map((s) => `<tr><td>${esc(s.start_time)}${s.end_time ? '–' + esc(s.end_time) : ''}</td><td><b>${esc(s.client_name)}</b><br><span class="mut">${esc(s.client_address)}</span></td><td>${esc(s.employee_name)}</td><td>${esc(s.type)}</td>
      <td>${hhmm(s.checkin_at)}${s.checkin_lat != null ? ` <a title="Ver no mapa" target="_blank" rel="noopener" href="https://maps.google.com/?q=${s.checkin_lat},${s.checkin_lng}">📍</a>` : ''}</td>
      <td>${hhmm(s.checkout_at)}${s.checkout_lat != null ? ` <a title="Ver no mapa" target="_blank" rel="noopener" href="https://maps.google.com/?q=${s.checkout_lat},${s.checkout_lng}">📍</a>` : ''}</td>
      <td>${s.consumption.map((c) => `${esc(c.name)}: ${fmtN(c.qty)} ${esc(c.unit)}`).join('<br>') || '<span class="mut">—</span>'}</td>
      <td class="r">${money(s.price)}</td><td>${tag(s.status)}</td><td><button class="btn ghost sm" data-id="${s.id}">Editar</button></td></tr>`).join('') || '<tr><td colspan="10" class="mut">Nenhum serviço nesta data.</td></tr>'}</table>`;
    document.querySelectorAll('[data-id]').forEach((b) => (b.onclick = () => edit(list.find((s) => s.id == b.dataset.id))));
  };
  const fields = (isEdit) => [
    { name: 'client_id', label: 'Cliente', type: 'select', options: clients.filter((c) => c.active).map((c) => ({ value: c.id, label: c.name })) },
    { name: 'employee_id', label: 'Funcionário', type: 'select', options: emps.map((u) => ({ value: u.id, label: u.name })) },
    { name: 'date', label: 'Data', type: 'date', required: true },
    { name: 'start_time', label: 'Horário inicial', type: 'time', required: true },
    { name: 'end_time', label: 'Horário final (opcional)', type: 'time' },
    { name: 'type', label: 'Tipo de serviço' },
    { name: 'price', label: 'Valor (R$)', type: 'number', step: '0.01' },
    ...(isEdit ? [{ name: 'status', label: 'Status', type: 'select', options: Object.entries(STATUS).map(([value, label]) => ({ value, label })) }] : []),
    { name: 'notes', label: 'Observações', type: 'textarea' }];
  const edit = (s) => form('Editar serviço', fields(true), s, async (d) => { await api('PATCH', '/services/' + s.id, d); toast('Serviço atualizado'); await load(); });
  $('#new').onclick = () => {
    if (!clients.some((c) => c.active) || !emps.length) return toast('Cadastre ao menos um cliente e um funcionário antes.');
    form('Novo serviço', fields(false), { date: $('#d').value, start_time: '08:00', type: 'Limpeza padrão', price: 0 }, async (d) => { await api('POST', '/services', d); toast('Serviço agendado'); await load(); }, 'Agendar');
  };
  $('#d').onchange = $('#e').onchange = () => load().catch((e) => toast(e.message));
  await load();
}

// ---- Clientes ----
async function pageClientes(el) {
  const load = async () => {
    const list = await api('GET', '/clients');
    el.innerHTML = `<h1>Clientes</h1><div class="bar"><div class="grow"></div><button class="btn green" id="new">+ Novo cliente</button></div>
    <table><tr><th>Nome</th><th>Telefone</th><th>Endereço</th><th>Observações</th><th></th></tr>
    ${list.map((c) => `<tr><td><b>${esc(c.name)}</b> ${c.active ? '' : '<span class="tag cancelado">Inativo</span>'}</td><td>${esc(c.phone)}</td><td>${esc(c.address)}</td><td>${esc(c.notes)}</td><td><button class="btn ghost sm" data-id="${c.id}">Editar</button></td></tr>`).join('') || '<tr><td colspan="5" class="mut">Nenhum cliente.</td></tr>'}</table>`;
    const f = [{ name: 'name', label: 'Nome', required: true }, { name: 'phone', label: 'Telefone' }, { name: 'address', label: 'Endereço', required: true }, { name: 'notes', label: 'Observações (acesso, pets, chaves…)', type: 'textarea' }];
    $('#new').onclick = () => form('Novo cliente', f, {}, async (d) => { await api('POST', '/clients', d); await load(); });
    el.querySelectorAll('[data-id]').forEach((b) => (b.onclick = () => {
      const c = list.find((x) => x.id == b.dataset.id);
      form('Editar cliente', [...f, { name: 'active', label: 'Situação', type: 'select', options: [{ value: 1, label: 'Ativo' }, { value: 0, label: 'Inativo' }] }], { ...c, active: c.active ? 1 : 0 },
        async (d) => { d.active = d.active === '1'; await api('PATCH', '/clients/' + c.id, d); await load(); });
    }));
  };
  await load();
}

// ---- Estoque ----
async function pageEstoque(el) {
  let tab = 'geral';
  const load = async () => {
    const [ov, supplies, users] = await Promise.all([api('GET', '/stock/overview'), api('GET', '/supplies'), api('GET', '/users')]);
    const emps = users.filter((u) => u.role === 'employee' && u.active);
    el.innerHTML = `<h1>Estoque de insumos</h1><div class="bar"><div class="tabs">${[['geral', 'Visão geral'], ['func', 'Por funcionário'], ['mov', 'Movimentações']].map(([k, l]) => `<button data-t="${k}" class="${tab === k ? 'on' : ''}">${l}</button>`).join('')}</div><div class="grow"></div>
      <button class="btn ghost" id="ns">+ Novo insumo</button><button class="btn green" id="mv">Registrar movimentação</button></div><div id="out"></div>`;
    el.querySelectorAll('[data-t]').forEach((b) => (b.onclick = () => { tab = b.dataset.t; load(); }));
    const out = $('#out');
    if (tab === 'geral') {
      out.innerHTML = `<table><tr><th>Insumo</th><th class="r">Estoque central</th><th class="r">Com funcionários</th><th class="r">Consumido (total)</th><th class="r">Mínimo</th><th></th></tr>
      ${supplies.map((s) => {
        const held = ov.employees.reduce((a, e) => a + (e.items.find((i) => i.supply_id === s.id)?.qty || 0), 0);
        return `<tr><td><b>${esc(s.name)}</b> ${s.active ? '' : '<span class="tag cancelado">Inativo</span>'}</td><td class="r">${s.low && s.active ? `<span class="tag low">${fmtN(s.central_qty)} ${esc(s.unit)}</span>` : fmtN(s.central_qty) + ' ' + esc(s.unit)}</td><td class="r">${fmtN(held)} ${esc(s.unit)}</td><td class="r">${fmtN(s.consumed_total)} ${esc(s.unit)}</td><td class="r">${fmtN(s.min_qty)}</td><td><button class="btn ghost sm" data-s="${s.id}">Editar</button></td></tr>`;
      }).join('') || '<tr><td colspan="6" class="mut">Nenhum insumo cadastrado.</td></tr>'}</table>`;
      out.querySelectorAll('[data-s]').forEach((b) => (b.onclick = () => {
        const s = supplies.find((x) => x.id == b.dataset.s);
        form('Editar insumo', [{ name: 'name', label: 'Nome', required: true }, { name: 'unit', label: 'Unidade (un, L, kg…)' }, { name: 'min_qty', label: 'Estoque mínimo', type: 'number', step: '0.01' },
          { name: 'active', label: 'Situação', type: 'select', options: [{ value: 1, label: 'Ativo' }, { value: 0, label: 'Inativo' }] }], { ...s, active: s.active ? 1 : 0 },
        async (d) => { d.active = d.active === '1'; await api('PATCH', '/supplies/' + s.id, d); await load(); });
      }));
    } else if (tab === 'func') {
      out.innerHTML = ov.employees.map((e) => `<div class="card" style="margin-bottom:12px"><b>${esc(e.name)}</b>
        <table style="margin-top:8px"><tr><th>Insumo</th><th class="r">Em mãos</th><th class="r">Já consumido</th></tr>
        ${e.items.map((i) => { const s = ov.supplies.find((x) => x.id === i.supply_id); return s ? `<tr><td>${esc(s.name)}</td><td class="r">${fmtN(i.qty)} ${esc(s.unit)}</td><td class="r">${fmtN(i.consumed)} ${esc(s.unit)}</td></tr>` : ''; }).join('') || '<tr><td colspan="3" class="mut">Sem movimentações</td></tr>'}</table></div>`).join('') || '<p class="mut">Nenhum funcionário ativo.</p>';
    } else {
      const mv = await api('GET', '/supplies/movements');
      const L = { entrada: 'Entrada (compra)', ajuste: 'Ajuste', entrega: 'Entrega ao funcionário', consumo: 'Consumo em serviço', devolucao: 'Devolução' };
      out.innerHTML = `<table><tr><th>Data</th><th>Tipo</th><th>Insumo</th><th class="r">Qtd</th><th>Funcionário</th><th>Obs.</th></tr>${mv.map((m) => `<tr><td>${new Date(m.created_at).toLocaleString('pt-BR')}</td><td>${L[m.type]}</td><td>${esc(m.supply_name)}</td><td class="r">${fmtN(m.qty)} ${esc(m.unit)}</td><td>${esc(m.employee_name)}</td><td>${esc(m.note)}</td></tr>`).join('') || '<tr><td colspan="6" class="mut">Sem movimentações.</td></tr>'}</table>`;
    }
    $('#ns').onclick = () => form('Novo insumo', [{ name: 'name', label: 'Nome', required: true }, { name: 'unit', label: 'Unidade (un, L, kg…)' }, { name: 'min_qty', label: 'Estoque mínimo', type: 'number', step: '0.01' }], { unit: 'un', min_qty: 0 }, async (d) => { await api('POST', '/supplies', d); await load(); });
    $('#mv').onclick = () => {
      if (!supplies.length) return toast('Cadastre um insumo primeiro.');
      form('Registrar movimentação', [
        { name: 'type', label: 'Tipo', type: 'select', options: [{ value: 'entrada', label: 'Entrada (compra/reposição)' }, { value: 'entrega', label: 'Entrega ao funcionário' }, { value: 'devolucao', label: 'Devolução do funcionário' }, { value: 'ajuste', label: 'Ajuste de inventário (+/−)' }] },
        { name: 'supply_id', label: 'Insumo', type: 'select', options: supplies.filter((s) => s.active).map((s) => ({ value: s.id, label: `${s.name} (${s.unit})` })) },
        { name: 'employee_id', label: 'Funcionário (para entrega/devolução)', type: 'select', options: emps.map((u) => ({ value: u.id, label: u.name })) },
        { name: 'qty', label: 'Quantidade', type: 'number', step: '0.01', required: true }, { name: 'note', label: 'Observação' }], {},
      async (d) => { await api('POST', '/supplies/movements', d); toast('Movimentação registrada'); await load(); });
    };
  };
  await load();
}

// ---- Contas (usuários) ----
async function pageContas(el) {
  const load = async () => {
    const list = await api('GET', '/users');
    el.innerHTML = `<h1>Contas de usuários</h1><div class="bar"><div class="grow"></div><button class="btn green" id="new">+ Nova conta</button></div>
    <table><tr><th>Nome</th><th>Usuário</th><th>Perfil</th><th>Telefone</th><th>Situação</th><th></th></tr>
    ${list.map((u) => `<tr><td><b>${esc(u.name)}</b></td><td>${esc(u.username)}</td><td>${u.role === 'admin' ? 'Administrador' : 'Funcionário'}</td><td>${esc(u.phone)}</td><td>${u.active ? '<span class="tag concluido">Ativa</span>' : '<span class="tag cancelado">Desativada</span>'}</td><td><button class="btn ghost sm" data-id="${u.id}">Editar</button></td></tr>`).join('')}</table>`;
    const roles = [{ value: 'employee', label: 'Funcionário' }, { value: 'admin', label: 'Administrador' }];
    $('#new').onclick = () => form('Nova conta', [{ name: 'name', label: 'Nome completo', required: true }, { name: 'username', label: 'Usuário (login)', required: true, autocomplete: 'off' },
      { name: 'password', label: 'Senha (mín. 6 caracteres)', type: 'password', required: true, autocomplete: 'new-password' }, { name: 'role', label: 'Perfil', type: 'select', options: roles }, { name: 'phone', label: 'Telefone' }], { role: 'employee' },
    async (d) => { await api('POST', '/users', d); await load(); });
    el.querySelectorAll('[data-id]').forEach((b) => (b.onclick = () => {
      const u = list.find((x) => x.id == b.dataset.id);
      form('Editar conta — ' + u.username, [{ name: 'name', label: 'Nome', required: true }, { name: 'phone', label: 'Telefone' }, { name: 'role', label: 'Perfil', type: 'select', options: roles },
        { name: 'active', label: 'Situação', type: 'select', options: [{ value: 1, label: 'Ativa' }, { value: 0, label: 'Desativada' }] },
        { name: 'password', label: 'Nova senha (deixe em branco para manter)', type: 'password', autocomplete: 'new-password' }], { ...u, active: u.active ? 1 : 0, password: '' },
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
