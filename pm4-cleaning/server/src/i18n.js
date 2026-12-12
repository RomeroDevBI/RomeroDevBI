// Tradução das mensagens da API (padrão: português). O cliente envia "X-Lang: en" ou Accept-Language.
const EN = {
  'A nova senha deve ter ao menos 6 caracteres': 'The new password must be at least 6 characters',
  'Acesso restrito ao administrador': 'Administrator access only',
  'Almoço já finalizado': 'Lunch break already ended',
  'Almoço já registrado hoje': 'Lunch break already recorded today',
  'Anotação muito longa': 'Note is too long',
  'Anotação não encontrada': 'Note not found',
  'Apenas funcionários registram almoço': 'Only employees can record lunch breaks',
  'Arquivo muito grande': 'File is too large',
  'Cliente inválido': 'Invalid client',
  'Cliente não encontrado': 'Client not found',
  'Data final inválida': 'Invalid end date',
  'Data inicial inválida': 'Invalid start date',
  'Data inválida (use AAAA-MM-DD)': 'Invalid date (use YYYY-MM-DD)',
  'Data inválida': 'Invalid date',
  'Descreva o incidente': 'Describe the incident',
  'Envio automático não configurado. Use os botões de WhatsApp/SMS ou configure o Twilio (veja o README).': 'Automatic sending is not configured. Use the WhatsApp/SMS buttons or set up Twilio (see the README).',
  'Erro interno do servidor': 'Internal server error',
  'Escreva a anotação': 'Write the note',
  'Este serviço não está disponível para check-in': 'This service is not available for check-in',
  'Este serviço não pode ser concluído': 'This service cannot be completed',
  'Este usuário já existe': 'This username already exists',
  'Estoque mínimo inválido': 'Invalid minimum stock',
  'Finalize o serviço em andamento antes de iniciar outro': 'Finish the service in progress before starting another',
  'Formato de imagem não suportado (use JPEG ou PNG)': 'Unsupported image format (use JPEG or PNG)',
  'Foto não encontrada': 'Photo not found',
  'Foto não enviada': 'No photo received',
  'Funcionário inválido': 'Invalid employee',
  'Hora inválida': 'Invalid hour',
  'Horário final inválido': 'Invalid end time',
  'Horário inválido (use HH:MM)': 'Invalid time (use HH:MM)',
  'Idioma inválido': 'Invalid language',
  'Idioma inválido (use pt ou en)': 'Invalid language (use pt or en)',
  'Inicie o almoço primeiro': 'Start the lunch break first',
  'Insumo inválido': 'Invalid supply',
  'Insumo já cadastrado': 'Supply already exists',
  'Insumo não encontrado': 'Supply not found',
  'JSON inválido': 'Invalid JSON',
  'Limite de fotos do serviço atingido': 'Photo limit for this service reached',
  'Modelo de mensagem inválido': 'Invalid message template',
  'Muitas tentativas. Aguarde 15 minutos.': 'Too many attempts. Wait 15 minutes.',
  'Nenhuma linha para importar': 'No rows to import',
  'Nome e endereço são obrigatórios': 'Name and address are required',
  'Nome e usuário são obrigatórios': 'Name and username are required',
  'Nome é obrigatório': 'Name is required',
  'Endereço é obrigatório': 'Address is required',
  'Não autenticado': 'Not authenticated',
  'Perfil inválido': 'Invalid role',
  'Período inválido': 'Invalid period',
  'Preço inválido': 'Invalid price',
  'Quantidade de insumo inválida': 'Invalid supply quantity',
  'Quantidade deve ser positiva': 'Quantity must be positive',
  'Quantidade inválida': 'Invalid quantity',
  'Rota não encontrada': 'Route not found',
  'Senha atual incorreta': 'Current password is incorrect',
  'Senha deve ter ao menos 6 caracteres': 'Password must be at least 6 characters',
  'Serviço não encontrado': 'Service not found',
  'Sessão inválida ou expirada': 'Invalid or expired session',
  'Status inválido': 'Invalid status',
  'Tipo de foto inválido': 'Invalid photo type',
  'Tipo de movimentação inválido': 'Invalid movement type',
  'Usuário não encontrado': 'User not found',
  'Usuário ou senha incorretos': 'Incorrect username or password',
  'Valor inválido': 'Invalid amount',
  'Você não pode remover seu próprio acesso de administrador': 'You cannot remove your own administrator access',
};
const PATTERNS = [
  [/^Estoque central insuficiente \(disponível: (.+)\)$/, (m) => `Not enough central stock (available: ${m[1]})`],
  [/^Funcionário possui apenas (.+) em mãos$/, (m) => `Employee only has ${m[1]} on hand`],
  [/^Máximo de (\d+) clientes por importação$/, (m) => `Maximum of ${m[1]} clients per import`],
];

const langOf = (req) => {
  const h = String(req.headers['x-lang'] || req.headers['accept-language'] || '').toLowerCase();
  return h.startsWith('en') ? 'en' : 'pt';
};

function tr(msg, lang) {
  if (lang !== 'en') return msg;
  if (EN[msg]) return EN[msg];
  for (const [re, f] of PATTERNS) { const m = msg.match(re); if (m) return f(m); }
  return msg;
}

module.exports = { tr, langOf, EN };
