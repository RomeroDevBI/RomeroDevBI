import React, { useEffect, useState } from 'react';
import { Pressable, Text } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStack } from './App';
import { useSync } from './offline/store';
import { t } from './i18n';

// Faixa no topo das telas do funcionário: mostra se está offline, sincronizando ou com erro. Toque abre as pendências.
export function SyncBanner() {
  const s = useSync();
  const nav = useNavigation<NativeStackNavigationProp<RootStack>>();
  const [justSynced, setJustSynced] = useState(false);

  useEffect(() => {
    if (!s.lastSyncedAt) return;
    setJustSynced(true);
    const h = setTimeout(() => setJustSynced(false), 4000);
    return () => clearTimeout(h);
  }, [s.lastSyncedAt]);

  let bg = '', text = '';
  if (s.failed > 0) { bg = '#d64545'; text = `⚠ ${s.failed} ${t('item(ns) não enviado(s)')} — ${t('toque para ver')}`; }
  else if (s.pending > 0 && !s.up) { bg = '#8a6500'; text = `📴 ${t('Sem conexão')} — ${s.pending} ${t('pendência(s) serão enviadas automaticamente')}`; }
  else if (s.pending > 0) { bg = '#1f6fb5'; text = `🔄 ${t('Sincronizando')} ${s.pending}…`; }
  else if (!s.up) { bg = '#6b7a90'; text = `📴 ${t('Sem conexão')} — ${t('você pode continuar trabalhando; os dados serão enviados depois')}`; }
  else if (justSynced) { bg = '#1d7a24'; text = `✅ ${t('Tudo sincronizado')}`; }
  if (!bg) return null;
  return (
    <Pressable onPress={() => nav.navigate('Pending')} style={{ backgroundColor: bg, paddingVertical: 8, paddingHorizontal: 12 }}>
      <Text style={{ color: '#fff', fontWeight: '600', fontSize: 13, textAlign: 'center' }}>{text}</Text>
    </Pressable>
  );
}
