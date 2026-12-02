import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Tabs } from 'expo-router/js-tabs';
import { Pressable, type ColorValue } from 'react-native';

import { colors, TOUCH } from '../../ui/theme';

type IconName = keyof typeof Ionicons.glyphMap;

function tabIcon(name: IconName) {
  return function TabIcon({ color, size }: { color: ColorValue; size: number }) {
    return <Ionicons name={name} color={color as string} size={size} />;
  };
}

function HeaderButton({
  icon,
  label,
  onPress,
  testID,
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
  testID: string;
}) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={{ minWidth: TOUCH, minHeight: TOUCH, alignItems: 'center', justifyContent: 'center' }}
    >
      <Ionicons name={icon} size={24} color={colors.ink} />
    </Pressable>
  );
}

export default function TabsLayout() {
  return (
    <Tabs
      screenOptions={{
        tabBarActiveTintColor: colors.ink,
        tabBarInactiveTintColor: colors.muted,
        headerStyle: { backgroundColor: colors.panel },
        headerTintColor: colors.ink,
        headerRight: () => (
          <HeaderButton
            testID="open-settings"
            icon="settings-outline"
            label="Settings"
            onPress={() => router.push('/settings')}
          />
        ),
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Garage',
          headerTitle: 'My garage',
          tabBarIcon: tabIcon('car-outline'),
          tabBarButtonTestID: 'tab-garage',
        }}
      />
      <Tabs.Screen
        name="jobs"
        options={{
          title: 'Jobs',
          tabBarIcon: tabIcon('construct-outline'),
          tabBarButtonTestID: 'tab-jobs',
        }}
      />
      <Tabs.Screen
        name="costs"
        options={{
          title: 'Costs',
          tabBarIcon: tabIcon('cash-outline'),
          tabBarButtonTestID: 'tab-costs',
        }}
      />
      <Tabs.Screen
        name="guides"
        options={{
          title: 'Guides',
          tabBarIcon: tabIcon('book-outline'),
          tabBarButtonTestID: 'tab-guides',
        }}
      />
    </Tabs>
  );
}
