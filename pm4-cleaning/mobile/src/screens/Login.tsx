import React, { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import * as API from '../api';
import type { User } from '../types';
import { C } from '../theme';
import { t } from '../i18n';
import { LangSwitch } from '../ui_lang';
import { Btn, ErrorText, s } from '../ui';

export default function Login({ initialUrl, onLogin }: { initialUrl: string; onLogin: (u: User) => void }) {
  const [url, setUrl] = useState(initialUrl);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    setErr(''); setBusy(true);
    try { onLogin(await API.login(url, username.trim(), password)); }
    catch (e) { setErr((e as Error).message); }
    finally { setBusy(false); }
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: C.navy }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={st.wrap} keyboardShouldPersistTaps="handled">
        <LangSwitch />
        <View style={st.drop} />
        <Text style={st.brand}>PM4 Cleaning</Text>
        <Text style={st.sub}>{t('Agendamentos, check-in e check-out')}</Text>
        <View style={st.card}>
          <Text style={st.lbl}>{t('Servidor')}</Text>
          <TextInput style={s.input} value={url} onChangeText={setUrl} placeholder="http://192.168.0.10:3000" autoCapitalize="none" autoCorrect={false} keyboardType="url" />
          <Text style={st.lbl}>{t('Usuário')}</Text>
          <TextInput style={s.input} value={username} onChangeText={setUsername} autoCapitalize="none" autoCorrect={false} textContentType="username" />
          <Text style={st.lbl}>{t('Senha')}</Text>
          <TextInput style={s.input} value={password} onChangeText={setPassword} secureTextEntry textContentType="password" onSubmitEditing={submit} />
          <ErrorText text={err} />
          <Btn title={t('Entrar')} onPress={submit} loading={busy} disabled={!url || !username || !password} />
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const st = StyleSheet.create({
  wrap: { flexGrow: 1, justifyContent: 'center', padding: 24 },
  drop: { width: 56, height: 70, borderRadius: 40, borderTopLeftRadius: 40, backgroundColor: C.green, alignSelf: 'center', transform: [{ rotate: '0deg' }], borderBottomLeftRadius: 28, borderBottomRightRadius: 28 },
  brand: { color: '#fff', fontSize: 30, fontWeight: '800', textAlign: 'center', marginTop: 12 },
  sub: { color: '#b9cdf2', textAlign: 'center', marginBottom: 24 },
  card: { backgroundColor: '#fff', borderRadius: 16, padding: 18 },
  lbl: { fontSize: 12, fontWeight: '700', color: C.mut, marginTop: 12, marginBottom: 4 },
});
