import React, { useCallback, useState } from 'react';
import { RefreshControl, ScrollView, Text } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import * as API from '../api';
import { t } from '../i18n';
import type { User } from '../types';
import { C } from '../theme';
import { Card, ErrorText, Loading, s } from '../ui';

export default function Accounts() {
  const [users, setUsers] = useState<User[] | null>(null);
  const [err, setErr] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    setErr('');
    try { setUsers(await API.api<User[]>('GET', '/users')); } catch (e) { setErr((e as Error).message); }
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  return (
    <ScrollView style={{ backgroundColor: C.bg }} contentContainerStyle={{ padding: 12 }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}>
      <Text style={s.h}>{t('Contas de usuários')}</Text>
      <ErrorText text={err} />
      {!users ? <Loading /> : users.map((u) => (
        <Card key={u.id}>
          <Text style={s.title}>{u.name}</Text>
          <Text style={s.mut}>{u.username} · {u.role === 'admin' ? t('Administrador') : t('Funcionário')} · {u.active ? t('Ativa') : t('Desativada')}</Text>
        </Card>
      ))}
      <Text style={[s.mut, { textAlign: 'center', marginTop: 8 }]}>{t('Criar e editar contas: painel desktop.')}</Text>
    </ScrollView>
  );
}
