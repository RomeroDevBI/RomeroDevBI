import React, { createContext, useContext, useEffect, useState } from 'react';
import { NavigationContainer } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ActivityIndicator, View } from 'react-native';
import * as API from './api';
import type { User } from './types';
import { C } from './theme';
import Login from './screens/Login';
import Services from './screens/Services';
import ServiceDetail from './screens/ServiceDetail';
import Stock from './screens/Stock';
import Accounts from './screens/Accounts';
import Profile from './screens/Profile';

interface Auth { user: User; signOut: () => Promise<void> }
const AuthCtx = createContext<Auth>(null as unknown as Auth);
export const useAuth = () => useContext(AuthCtx);

export type RootStack = { Tabs: undefined; ServiceDetail: { id: number } };
const Stack = createNativeStackNavigator<RootStack>();
const Tabs = createBottomTabNavigator();

const header = { headerStyle: { backgroundColor: C.navy }, headerTintColor: '#fff', headerTitleStyle: { fontWeight: '700' as const } };

function TabsNav() {
  const { user } = useAuth();
  const admin = user.role === 'admin';
  return (
    <Tabs.Navigator screenOptions={{ ...header, tabBarActiveTintColor: C.blue }}>
      <Tabs.Screen name="Services" component={Services} options={{ title: admin ? 'Agenda' : 'Meus serviços', tabBarLabel: admin ? 'Agenda' : 'Hoje' }} />
      <Tabs.Screen name="Stock" component={Stock} options={{ title: 'Estoque de insumos', tabBarLabel: 'Estoque' }} />
      {admin && <Tabs.Screen name="Accounts" component={Accounts} options={{ title: 'Contas', tabBarLabel: 'Contas' }} />}
      <Tabs.Screen name="Profile" component={Profile} options={{ title: 'Perfil', tabBarLabel: 'Perfil' }} />
    </Tabs.Navigator>
  );
}

export default function App() {
  const [ready, setReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [url, setUrl] = useState('');

  const signOut = async () => { await API.logout(); setUser(null); };

  useEffect(() => {
    API.setUnauthorizedHandler(() => setUser(null));
    API.loadSession().then((r) => { setUrl(r.url); setUser(r.user); }).finally(() => setReady(true));
  }, []);

  if (!ready) return <View style={{ flex: 1, justifyContent: 'center' }}><ActivityIndicator color={C.blue} size="large" /></View>;

  return (
    <SafeAreaProvider>
      <StatusBar style={user ? 'light' : 'dark'} />
      {!user ? <Login initialUrl={url} onLogin={setUser} /> : (
        <AuthCtx.Provider value={{ user, signOut }}>
          <NavigationContainer>
            <Stack.Navigator screenOptions={header}>
              <Stack.Screen name="Tabs" component={TabsNav} options={{ headerShown: false }} />
              <Stack.Screen name="ServiceDetail" component={ServiceDetail} options={{ title: 'Serviço', headerBackTitle: 'Voltar' }} />
            </Stack.Navigator>
          </NavigationContainer>
        </AuthCtx.Provider>
      )}
    </SafeAreaProvider>
  );
}
