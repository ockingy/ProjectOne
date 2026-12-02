import { StyleSheet, Text, View } from 'react-native';

import { isDemoMode } from '../config';

export default function Home() {
  return (
    <View style={styles.container}>
      <Text style={styles.title}>CarCare</Text>
      <Text>{isDemoMode() ? 'Demo mode' : 'Live mode'}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8 },
  title: { fontSize: 24, fontWeight: '600' },
});
