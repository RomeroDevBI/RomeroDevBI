import React, { useCallback, useState } from 'react';
import { RefreshControl, ScrollView, Text, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import * as API from '../api';
import type { Summary, User } from '../types';
import { C } from '../theme';
import { Card, ErrorText, Loading, s } from '../ui';

export default function Accounts() {
  const [sum, setSum] = useState<Summary | null>(null);
  const [users, setUsers] = useState<User[]>([]);
  const [err, setErr] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    setErr('');
    try {
      const [a, b] = await Promise.all([API.api<Summary>('GET', '/reports/summary'), API.api<User[]>('GET', '/users')]);
      setSum(a); setUsers(b);
    } catch (e) { setErr((e as Error).message); }
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const Kpi = ({ label, value }: { label: string; value: string }) => (
    <Card style={{ flex: 1, marginHorizontal: 4 }}><Text style={s.mut}>{label}</Text><Text style={{ fontSize: 20, fontWeight: '800', color: C.navy }}>{value}</Text></Card>
  );

  return (
    <ScrollView style={{ backgroundColor: C.bg }} contentContainerStyle={{ padding: 12 }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}>
      <ErrorText text={err} />
      {!sum ? <Loading /> : <>
        <Text style={s.h}>Mês atual ({sum.from.split('-').reverse().join('/')} a {sum.to.split('-').reverse().join('/')})</Text>
        <View style={{ flexDirection: 'row', marginHorizontal: -4 }}>
          <Kpi label="Receita" value={API.money(sum.totals.receita)} />
          <Kpi label="A receber" value={API.money(sum.totals.a_receber)} />
        </View>
        <View style={{ flexDirection: 'row', marginHorizontal: -4 }}>
          <Kpi label="Concluídos" value={String(sum.totals.concluido)} />
          <Kpi label="Agendados" value={String(sum.totals.agendado)} />
          <Kpi label="Cancelados" value={String(sum.totals.cancelado)} />
        </View>

        <Text style={s.h}>Por funcionário</Text>
        {sum.byEmployee.map((e) => (
          <Card key={e.id}>
            <Text style={s.title}>{e.name}</Text>
            <Text style={s.mut}>{e.concluido}/{e.total} concluídos · {API.fmtN(e.horas)} h · {API.money(e.receita)}</Text>
          </Card>
        ))}

        {sum.lowStock.length > 0 && <>
          <Text style={s.h}>Estoque baixo</Text>
          {sum.lowStock.map((x) => <Card key={x.id}><Text style={{ color: C.red, fontWeight: '700' }}>⚠️ {x.name}: {API.fmtN(x.central_qty)} {x.unit} (mín. {API.fmtN(x.min_qty)})</Text></Card>)}
        </>}

        <Text style={s.h}>Contas de usuários</Text>
        {users.map((u) => (
          <Card key={u.id}>
            <Text style={s.title}>{u.name}</Text>
            <Text style={s.mut}>{u.username} · {u.role === 'admin' ? 'Administrador' : 'Funcionário'} · {u.active ? 'Ativa' : 'Desativada'}</Text>
          </Card>
        ))}
        <Text style={[s.mut, { textAlign: 'center', marginTop: 8 }]}>Criar e editar contas: painel desktop.</Text>
      </>}
    </ScrollView>
  );
}
