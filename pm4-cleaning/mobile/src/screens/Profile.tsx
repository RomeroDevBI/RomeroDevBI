import React, { useState } from 'react';
import { Alert, ScrollView, Text, TextInput, View } from 'react-native';
import * as API from '../api';
import { useAuth } from '../App';
import { t } from '../i18n';
import { C } from '../theme';
import { Btn, Card, Chip, ErrorText, s } from '../ui';

export default function Profile() {
  const { user, signOut, lang, changeLang } = useAuth();
  const [cur, setCur] = useState('');
  const [next, setNext] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const change = async () => {
    setErr(''); setBusy(true);
    try {
      await API.api('POST', '/me/password', { current: cur, next });
      setCur(''); setNext('');
      Alert.alert(t('Pronto'), t('Senha alterada com sucesso.'));
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };

  return (
    <ScrollView style={{ backgroundColor: C.bg }} contentContainerStyle={{ padding: 14 }} keyboardShouldPersistTaps="handled">
      <Card>
        <Text style={{ fontSize: 20, fontWeight: '800', color: C.navy }}>{user.name}</Text>
        <Text style={s.mut}>{user.username} · {user.role === 'admin' ? t('Administrador') : t('Funcionário')}</Text>
      </Card>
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
      <Btn title={t('Sair')} kind="ghost" onPress={signOut} />
    </ScrollView>
  );
}
