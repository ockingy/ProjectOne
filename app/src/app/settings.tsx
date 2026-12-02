import { router } from 'expo-router';
import { useState } from 'react';
import { Share, Text, View } from 'react-native';

import { getDataSource } from '../data';
import { Button, Card, Heading, Muted, Pill, Screen, styles } from '../ui/kit';
import { confirm } from '../ui/confirm';
import { useLoad } from '../ui/useLoad';

export default function SettingsScreen() {
  const ds = getDataSource();
  const demo = ds.mode === 'demo';
  const { data: profile } = useLoad(() => ds.getProfile());
  const [message, setMessage] = useState<string | null>(null);

  async function reset() {
    if (
      !(await confirm('Reset demo data?', 'Your changes are replaced by the demo cars.', 'Reset'))
    ) {
      return;
    }
    await ds.resetDemoData();
    setMessage('Demo data reset.');
    router.dismissTo('/');
  }

  async function exportData() {
    const json = await ds.exportData();
    await Share.share({ title: 'My car data', message: json });
  }

  async function deleteAll() {
    const ok = await confirm(
      'Delete account and data?',
      demo
        ? 'This empties your garage on this phone. Reset demo data brings the demo cars back.'
        : 'This deletes your account, cars, jobs, costs and receipts. It cannot be undone.',
      'Delete',
      true,
    );
    if (!ok) return;
    await ds.deleteAccount();
    setMessage('Deleted.');
    router.dismissTo('/');
  }

  return (
    <Screen testID="settings-screen">
      <Heading>Mode</Heading>
      <Card>
        <View style={styles.row}>
          <Text style={[styles.strong, styles.grow]}>{demo ? 'Demo mode' : 'Live mode'}</Text>
          <Pill tone={demo ? 'warn' : 'ok'} testID="mode-indicator">
            {demo ? 'Demo' : 'Live'}
          </Pill>
        </View>
        <Muted>
          {demo
            ? 'Everything here is demo data, stored only on this phone. The three cars, MOT histories and forecasts are invented examples.'
            : 'Car details and MOT history come from the DVLA and DVSA.'}
        </Muted>
        {demo && (
          <Button label="Reset demo data" kind="ghost" onPress={reset} testID="reset-demo" />
        )}
      </Card>

      <Heading>Account</Heading>
      <Card>
        <Muted>
          {demo ? 'No account in demo mode.' : (profile?.email ?? 'Signed in anonymously.')}
        </Muted>
        <Button label="Export my data" kind="ghost" icon="share-outline" onPress={exportData} />
        <Button
          label="Delete account and data"
          kind="danger"
          icon="trash-outline"
          onPress={deleteAll}
          testID="delete-account"
        />
      </Card>
      {message && <Muted>{message}</Muted>}
    </Screen>
  );
}
