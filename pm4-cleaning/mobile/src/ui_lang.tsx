import React, { useContext } from 'react';
import { Pressable, Text, View } from 'react-native';
import { LangCtx } from './App';
import { C } from './theme';

// Seletor PT | EN
export function LangSwitch({ dark }: { dark?: boolean }) {
  const { lang, changeLang } = useContext(LangCtx);
  return (
    <View style={{ flexDirection: 'row', alignSelf: 'flex-end' }}>
      {(['pt', 'en'] as const).map((l) => (
        <Pressable key={l} onPress={() => changeLang(l)} style={{ paddingHorizontal: 12, paddingVertical: 6, borderRadius: 99, backgroundColor: lang === l ? (dark ? C.navy : '#ffffff33') : 'transparent' }}>
          <Text style={{ color: lang === l ? '#fff' : dark ? C.navy : '#b9cdf2', fontWeight: '700' }}>{l.toUpperCase()}</Text>
        </Pressable>
      ))}
    </View>
  );
}
