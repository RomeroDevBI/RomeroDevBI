// Português é a chave; o inglês vem do mapa abaixo. `t()` lê o idioma atual (trocado em App via setLang).
export type Lang = 'pt' | 'en';
let current: Lang = 'pt';
export const getLang = () => current;
export const setCurrentLang = (l: Lang) => { current = l; };
export const detectLang = (): Lang => {
  try { return Intl.DateTimeFormat().resolvedOptions().locale.toLowerCase().startsWith('pt') ? 'pt' : 'en'; } catch { return 'pt'; }
};
export const locale = () => (current === 'en' ? 'en-US' : 'pt-BR');

const EN: Record<string, string> = {
  'Servidor': 'Server', 'Usuário': 'Username', 'Senha': 'Password', 'Entrar': 'Sign in', 'Sair': 'Sign out', 'Agendamentos, check-in e check-out': 'Scheduling, check-in and check-out',
  'Meus serviços': 'My services', 'Hoje': 'Today', 'Agenda': 'Schedule', 'Painel': 'Dashboard', 'Estoque': 'Stock', 'Contas': 'Accounts', 'Perfil': 'Profile', 'Serviço': 'Service', 'Voltar': 'Back',
  'Estoque de insumos': 'Supply stock', 'Voltar para hoje': 'Back to today', 'Nenhum serviço neste dia.': 'No services on this day.', 'Todos': 'All', 'previstos': 'expected',
  'serviço(s)': 'service(s)', 'Agendado': 'Scheduled', 'Em andamento': 'In progress', 'Concluído': 'Completed', 'Cancelado': 'Canceled',
  'Jornada de hoje': 'Today’s workday', 'Jornada': 'Workday', 'Início': 'Start', 'Fim': 'End', 'Líquido': 'Net', 'descontando o almoço': 'minus lunch', 'em curso': 'ongoing', 'Sem casas iniciadas ainda': 'No houses started yet',
  'A jornada conta do início da 1ª casa ao fim da última.': 'Workday counts from the start of the 1st house to the end of the last.',
  'Almoço': 'Lunch', 'Iniciar almoço': 'Start lunch', 'Finalizar almoço': 'End lunch', 'Almoço iniciado às': 'Lunch started at', 'Almoço registrado': 'Lunch recorded',
  'Endereço': 'Address', 'Obs. do cliente': 'Client notes', 'Obs. do serviço': 'Service notes', 'Rotina / pedidos do cliente': 'Client routine / requests',
  'Registro': 'Record', 'Check-in': 'Check-in', 'Check-out': 'Check-out', 'Duração': 'Duration', 'Insumos utilizados': 'Supplies used', 'Em mãos': 'On hand',
  'Fazer check-in (opcional)': 'Check in (optional)', 'Concluir serviço (check-out)': 'Finish service (check-out)',
  'O check-in é opcional. Você pode concluir o serviço direto.': 'Check-in is optional. You can finish the service directly.',
  'Iniciar o serviço em': 'Start the service at', 'Finalizar o serviço e registrar os insumos usados?': 'Finish the service and record the supplies used?',
  'Serviço concluído': 'Service completed', 'Check-out registrado com sucesso.': 'Check-out recorded successfully.',
  'Cancelar': 'Cancel', 'Confirmar': 'Confirm', 'OK': 'OK', 'Pronto': 'Done', 'Erro': 'Error', 'Salvar': 'Save', 'Adicionar': 'Add',
  'Quantidade de insumo inválida': 'Invalid supply quantity', 'Nenhum insumo cadastrado.': 'No supplies yet.', 'Observações do serviço': 'Service notes', 'Algo a registrar? (opcional)': 'Anything to record? (optional)',
  'Fotos': 'Photos', 'Antes': 'Before', 'Depois': 'After', 'Incidente': 'Incident', 'Sem fotos': 'No photos', 'Adicionar foto': 'Add photo', 'Tirar foto': 'Take photo', 'Escolher da galeria': 'Choose from gallery',
  'Enviando foto...': 'Uploading photo...', 'Excluir foto?': 'Delete photo?', 'Excluir': 'Delete', 'Segure a foto para excluir': 'Hold a photo to delete',
  'Permita o acesso à câmera nos Ajustes do iPhone.': 'Allow camera access in iPhone Settings.',
  'Reportar incidente': 'Report incident', 'Descreva o incidente (ex.: item quebrado, dano, acidente)': 'Describe the incident (e.g. broken item, damage, accident)', 'Descreva o incidente primeiro.': 'Describe the incident first.', 'Incidente reportado': 'Incident reported', 'Reportar com foto': 'Report with photo',
  'Anotações': 'Notes', 'Pedido do cliente ou mudança na rotina da limpeza': 'Client request or change to the cleaning routine', 'Nenhuma anotação ainda.': 'No notes yet.', 'Salvar anotação': 'Save note',
  'Insumos que estão com você. A baixa é feita no check-out de cada serviço.': 'Supplies you have on hand. They are deducted at each service check-out.',
  'Visão geral': 'Overview', 'Por funcionário': 'By employee', 'Nenhum funcionário ativo.': 'No active employees.', 'Sem movimentações': 'No movements', 'consumiu': 'used',
  'Estoque central': 'Central stock', 'mínimo': 'minimum', 'com funcionários': 'with employees', 'último preço': 'last price', 'valor em estoque': 'stock value',
  'Insumos abaixo do mínimo': 'Supplies below minimum', 'Entradas, compras (com preço) e entregas de insumos são registradas no painel desktop.': 'Purchases (with prices), entries and deliveries are recorded in the desktop panel.',
  'Mês atual': 'Current month', 'Receita': 'Revenue', 'A receber': 'To receive', 'Compras': 'Purchases', 'Concluídos': 'Completed', 'Agendados': 'Scheduled', 'Cancelados': 'Canceled',
  'Jornada dos funcionários (hoje)': 'Employee workdays (today)', 'Ninguém iniciou o dia ainda.': 'Nobody has started the day yet.', 'casas': 'houses',
  'Tempo por casa': 'Time per house', 'Quem fez e quanto tempo levou (média)': 'Who did it and how long it took (average)', 'Sem execuções com check-in e check-out no mês.': 'No runs with check-in and check-out this month.',
  'Comparação por funcionário': 'Comparison by employee', 'mais rápido': 'faster', 'mais lento': 'slower', 'que a média das casas': 'than the house average', 'Incidentes do mês': 'Incidents this month', 'Nenhum incidente no mês.': 'No incidents this month.',
  'Estoque baixo': 'Low stock', 'Contas de usuários': 'User accounts', 'Administrador': 'Administrator', 'Funcionário': 'Employee', 'Ativa': 'Active', 'Desativada': 'Disabled', 'Criar e editar contas: painel desktop.': 'Create and edit accounts: desktop panel.',
  'Alterar senha': 'Change password', 'Senha atual': 'Current password', 'Nova senha (mín. 6 caracteres)': 'New password (min. 6 characters)', 'Salvar nova senha': 'Save new password', 'Senha alterada com sucesso.': 'Password changed successfully.',
  'Idioma': 'Language', 'Português': 'Portuguese', 'English': 'English',
  'Informe o endereço do servidor': 'Enter the server address', 'Não foi possível conectar ao servidor. Verifique o endereço e a rede Wi‑Fi.': 'Could not connect to the server. Check the address and your Wi‑Fi network.',
  'Insumos': 'Supplies', 'Carregando...': 'Loading...',
  'item(ns) não enviado(s)': 'item(s) not sent', 'toque para ver': 'tap to view', 'Sem conexão': 'No connection', 'pendência(s) serão enviadas automaticamente': 'pending item(s) will be sent automatically',
  'Sincronizando': 'Syncing', 'você pode continuar trabalhando; os dados serão enviados depois': 'you can keep working; data will be sent later', 'Tudo sincronizado': 'All synced',
  'Pendências de sincronização': 'Sync queue', 'Conectado ao servidor': 'Connected to the server', 'Sem conexão com o servidor': 'No connection to the server',
  'Tudo que você registra fica salvo no aparelho e é enviado automaticamente quando houver conexão.': 'Everything you record is saved on the device and sent automatically when a connection is available.',
  'Sincronizar agora': 'Sync now', 'Sincronizando…': 'Syncing…', 'Nada pendente. Tudo sincronizado!': 'Nothing pending. All synced!', 'Registrado às': 'Recorded at', 'O servidor recusou': 'The server rejected it',
  'Tentar de novo': 'Try again', 'Descartar': 'Discard', 'Aguardando envio': 'Waiting to send', 'Esta ação ainda não foi enviada. Descartar apaga o registro do aparelho.': 'This action has not been sent yet. Discarding deletes the record from the device.',
  'insumos': 'supplies', 'Dados salvos no aparelho (sem conexão)': 'Data saved on the device (offline)', 'Salvo no aparelho — será enviado quando houver conexão.': 'Saved on the device — it will be sent when a connection is available.',
  'Finalize o serviço em andamento antes de iniciar outro': 'Finish the service in progress before starting another', 'Aguardando envio ao servidor': 'Waiting to be sent to the server',
  'Sem conexão e sem dados salvos para esta tela.': 'No connection and no saved data for this screen.', 'Foto não encontrada no aparelho': 'Photo not found on the device',
  'Há pendências não enviadas': 'There are unsent items', 'Se você sair agora, elas serão apagadas. Conecte-se para sincronizar antes de sair.': 'If you sign out now they will be deleted. Connect to sync before signing out.', 'Sair mesmo assim': 'Sign out anyway',
  'Pendências': 'Pending items', 'Ver pendências': 'View pending items', 'Para abrir o app sem conexão, entre uma vez com internet/Wi‑Fi do servidor.': 'To use the app offline, sign in once while connected to the server.',

};

export const t = (s: string): string => (current === 'en' ? EN[s] ?? s : s);
export const statusLabel = (s: string) => t({ agendado: 'Agendado', em_andamento: 'Em andamento', concluido: 'Concluído', cancelado: 'Cancelado' }[s] || s);
