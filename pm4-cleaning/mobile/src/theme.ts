export const C = {
  navy: '#12306b', blue: '#1f6fb5', green: '#43b649', bg: '#f3f6fa', card: '#ffffff',
  line: '#e1e7ef', txt: '#1b2a41', mut: '#6b7a90', red: '#d64545',
};
export const STATUS_LABEL: Record<string, string> = {
  agendado: 'Agendado', em_andamento: 'Em andamento', concluido: 'Concluído', cancelado: 'Cancelado',
};
export const STATUS_COLOR: Record<string, { bg: string; fg: string }> = {
  agendado: { bg: '#e6f0fb', fg: '#1f6fb5' }, em_andamento: { bg: '#fff3d1', fg: '#8a6500' },
  concluido: { bg: '#dcf5de', fg: '#1d7a24' }, cancelado: { bg: '#fbe1e1', fg: '#d64545' },
};
