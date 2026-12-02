import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';

import { colors } from '../ui/theme';

export default function RootLayout() {
  return (
    <>
      <StatusBar style="dark" />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: colors.panel },
          headerTintColor: colors.ink,
          contentStyle: { backgroundColor: colors.bg },
        }}
      >
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="add-car" options={{ title: 'Add your car' }} />
        <Stack.Screen name="car/[id]" options={{ title: 'Car' }} />
        <Stack.Screen name="settings" options={{ title: 'Settings' }} />
        <Stack.Screen name="mot/[carId]" options={{ title: 'MOT history' }} />
        <Stack.Screen name="likely-next/[carId]" options={{ title: 'Likely next' }} />
        <Stack.Screen name="guide/[id]" options={{ title: 'Job guide' }} />
        <Stack.Screen name="log-job" options={{ title: 'Log a job' }} />
        <Stack.Screen name="add-fuel" options={{ title: 'Add fuel fill-up' }} />
      </Stack>
    </>
  );
}
