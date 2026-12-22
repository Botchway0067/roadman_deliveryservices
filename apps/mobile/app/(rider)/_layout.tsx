import { Redirect, Tabs } from 'expo-router';
import { Home, Inbox, User, Wallet } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { RiderLocationProvider } from '@/components/RiderLocationProvider';
import { useAuth } from '@/lib/auth';
import { colors, fonts } from '@/theme';

export default function RiderLayout() {
  const { user, hydrated } = useAuth();
  const insets = useSafeAreaInsets();

  if (!hydrated) return null;
  if (!user || user.role !== 'rider') return <Redirect href="/" />;

  return (
    <RiderLocationProvider>
      <Tabs
        screenOptions={{
          headerShown: false,
          tabBarActiveTintColor: colors.ink,
          tabBarInactiveTintColor: colors.textMuted,
          tabBarStyle: {
            backgroundColor: colors.card,
            borderTopColor: colors.border,
            borderTopWidth: 1,
            height: 64 + insets.bottom,
            paddingTop: 8,
            paddingBottom: insets.bottom + 6,
          },
          tabBarLabelStyle: {
            fontFamily: fonts.semibold,
            fontSize: 11,
            letterSpacing: 0.1,
          },
        }}
      >
        <Tabs.Screen
          name="home"
          options={{
            title: 'Home',
            tabBarIcon: ({ color }) => <Home size={22} color={color} strokeWidth={2.2} />,
          }}
        />
        <Tabs.Screen
          name="offers"
          options={{
            title: 'Offers',
            tabBarIcon: ({ color }) => <Inbox size={22} color={color} strokeWidth={2.2} />,
          }}
        />
        <Tabs.Screen
          name="earnings"
          options={{
            title: 'Earnings',
            tabBarIcon: ({ color }) => <Wallet size={22} color={color} strokeWidth={2.2} />,
          }}
        />
        <Tabs.Screen
          name="account"
          options={{
            title: 'Account',
            tabBarIcon: ({ color }) => <User size={22} color={color} strokeWidth={2.2} />,
          }}
        />
        <Tabs.Screen name="onboarding" options={{ href: null }} />
        <Tabs.Screen name="job/[id]" options={{ href: null }} />
      </Tabs>
    </RiderLocationProvider>
  );
}
