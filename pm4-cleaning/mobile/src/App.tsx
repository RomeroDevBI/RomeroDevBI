import React, { createContext, useContext, useEffect, useState } from 'react';
import { NavigationContainer } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ActivityIndicator, View } from 'react-native';
import * as API from './api';
import { Lang, t } from './i18n';
import type { User } from './types';
import { C } from './theme';
import Login from './screens/Login';
import Services from './screens/Services';
import ServiceDetail from './screens/ServiceDetail';
import Stock from './screens/Stock';
import Dashboard from './screens/Dashboard';
import Accounts from './screens/Accounts';
import Profile from './screens/Profile';
import Pending from './screens/Pending';
import { startOffline, stopOffline } from './offline/store';

interface Auth { user: User; signOut: () => Promise<void>; lang: Lang; changeLang: (l: Lang) => void }
const AuthCtx = createContext<Auth>(null as unknown as Auth);
export const useAuth = () => useContext(AuthCtx);
// Contexto simples para telas sem usuário (login) também trocarem o idioma
export const LangCtx = createContext<{ lang: Lang; changeLang: (l: Lang) => void }>({ lang: 'pt', changeLang: () => {} });

export type RootStack = { Tabs: undefined; ServiceDetail: { id: number }; Pending: undefined };
const Stack = createNativeStackNavigator<RootStack>();
const Tabs = createBottomTabNavigator();

const header = { headerStyle: { backgroundColor: C.navy }, headerTintColor: '#fff', headerTitleStyle: { fontWeight: '700' as const } };

function TabsNav() {
  const { user } = useAuth();
  const admin = user.role === 'admin';
  return (
    <Tabs.Navigator screenOptions={{ ...header, tabBarActiveTintColor: C.blue }}>
      <Tabs.Screen name="Services" component={Services} options={{ title: admin ? t('Agenda') : t('Meus serviços'), tabBarLabel: admin ? t('Agenda') : t('Hoje') }} />
      {admin && <Tabs.Screen name="Dashboard" component={Dashboard} options={{ title: t('Painel'), tabBarLabel: t('Painel') }} />}
      <Tabs.Screen name="Stock" component={Stock} options={{ title: t('Estoque de insumos'), tabBarLabel: t('Estoque') }} />
      {admin && <Tabs.Screen name="Accounts" component={Accounts} options={{ title: t('Contas'), tabBarLabel: t('Contas') }} />}
      <Tabs.Screen name="Profile" component={Profile} options={{ title: t('Perfil'), tabBarLabel: t('Perfil') }} />
    </Tabs.Navigator>
  );
}

export default function App() {
  const [ready, setReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [url, setUrl] = useState('');
  const [lang, setLang] = useState<Lang>('pt');

  // Funcionário: liga o modo offline (fila + cache + sincronização automática) enquanto estiver logado
  useEffect(() => {
    if (user?.role === 'employee') void startOffline(user);
    else void stopOffline(false);
  }, [user]);

  const signOut = async () => { await stopOffline(true); await API.logout(); setUser(null); };
  const changeLang = (l: Lang) => { API.saveLang(l).then(() => setLang(l)); };

  useEffect(() => {
    API.setUnauthorizedHandler(() => setUser(null));
    (async () => {
      setLang(await API.loadLang());
      const r = await API.loadSession();
      setUrl(r.url); setUser(r.user);
    })().finally(() => setReady(true));
  }, []);

  if (!ready) return <View style={{ flex: 1, justifyContent: 'center' }}><ActivityIndicator color={C.blue} size="large" /></View>;

  return (
    <SafeAreaProvider>
      <StatusBar style={user ? 'light' : 'dark'} />
      <LangCtx.Provider value={{ lang, changeLang }}>
        {!user ? <Login initialUrl={url} onLogin={setUser} /> : (
          <AuthCtx.Provider value={{ user, signOut, lang, changeLang }}>
            {/* key={lang}: remonta a navegação para aplicar o novo idioma em títulos e abas */}
            <NavigationContainer key={lang}>
              <Stack.Navigator screenOptions={header}>
                <Stack.Screen name="Tabs" component={TabsNav} options={{ headerShown: false }} />
                <Stack.Screen name="ServiceDetail" component={ServiceDetail} options={{ title: t('Serviço'), headerBackTitle: t('Voltar') }} />
                <Stack.Screen name="Pending" component={Pending} options={{ title: t('Pendências de sincronização'), headerBackTitle: t('Voltar') }} />
              </Stack.Navigator>
            </NavigationContainer>
          </AuthCtx.Provider>
        )}
      </LangCtx.Provider>
    </SafeAreaProvider>
  );
}
