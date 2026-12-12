import React, { useState } from 'react';
import { Alert, ScrollView, Text, TextInput, View } from 'react-native';
import * as API from '../api';
import { useAuth } from '../App';
import { t } from '../i18n';
import { C } from '../theme';
import { Btn, Card, Chip, ErrorText, s } from '../ui';
import { SyncBanner } from '../ui_sync';
import { useSync } from '../offline/store';
import { useNavigation } from '@react-navigation/native';

export default function Profile() {
  const { user, signOut, lang, changeLang } = useAuth();
  const [cur, setCur] = useState('');
  const [next, setNext] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const sync = useSync();
  const nav = useNavigation<{ navigate: (n: string) => void }>();
  const left = sync.pending + sync.failed;
  const leave = () => {
    if (!left) return void signOut();
    Alert.alert(t('Há pendências não enviadas'), t('Se você sair agora, elas serão apagadas. Conecte-se para sincronizar antes de sair.'), [
      { text: t('Cancelar'), style: 'cancel' }, { text: t('Sair mesmo assim'), style: 'destructive', onPress: () => void signOut() },
    ]);
  };

  const change = async () => {
    setErr(''); setBusy(true);
    try {
      await API.api('POST', '/me/password', { current: cur, next });
      setCur(''); setNext('');
      Alert.alert(t('Pronto'), t('Senha alterada com sucesso.'));
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };

  return (
    <View style={{ flex: 1 }}>
    {user.role === 'employee' && <SyncBanner />}
    <ScrollView style={{ backgroundColor: C.bg }} contentContainerStyle={{ padding: 14 }} keyboardShouldPersistTaps="handled">
      <Card>
        <Text style={{ fontSize: 20, fontWeight: '800', color: C.navy }}>{user.name}</Text>
        <Text style={s.mut}>{user.username} · {user.role === 'admin' ? t('Administrador') : t('Funcionário')}</Text>
      </Card>
      {user.role === 'employee' && (
        <Card>
          <Text style={s.title}>{t('Pendências de sincronização')}</Text>
          <Text style={s.mut}>{left} {t('Pendências').toLowerCase()} · {sync.up ? t('Conectado ao servidor') : t('Sem conexão com o servidor')}</Text>
          <Btn title={t('Ver pendências')} kind="ghost" onPress={() => nav.navigate('Pending')} />
        </Card>
      )}
      <Card>
        <Text style={s.title}>{t('Idioma')}</Text>
        <View style={{ flexDirection: 'row', marginTop: 10 }}>
          <Chip label="🇧🇷 Português" on={lang === 'pt'} onPress={() => changeLang('pt')} />
          <Chip label="🇺🇸 English" on={lang === 'en'} onPress={() => changeLang('en')} />
        </View>
      </Card>
      <Card>
        <Text style={s.title}>{t('Alterar senha')}</Text>
        <TextInput style={[s.input, { marginTop: 10 }]} placeholder={t('Senha atual')} secureTextEntry value={cur} onChangeText={setCur} />
        <TextInput style={[s.input, { marginTop: 10 }]} placeholder={t('Nova senha (mín. 6 caracteres)')} secureTextEntry value={next} onChangeText={setNext} />
        <ErrorText text={err} />
        <Btn title={t('Salvar nova senha')} onPress={change} loading={busy} disabled={!cur || next.length < 6} kind="blue" />
      </Card>
      <Btn title={t('Sair')} kind="ghost" onPress={leave} />
    </ScrollView>
    </View>
  );
}
