import { router } from 'expo-router';
import { Text, View } from 'react-native';

import { getDataSource } from '../../data';
import { formatDate, formatNumber, formatPounds } from '../../domain/format';
import { Button, Card, ErrorText, Loading, Muted, Screen, styles } from '../../ui/kit';
import { useLoad } from '../../ui/useLoad';

export default function JobsScreen() {
  const ds = getDataSource();
  const { data, error } = useLoad(async () => {
    const main = (await ds.getCars()).find((c) => c.isMain) ?? null;
    return { main, jobs: main ? await ds.getJobs(main.id) : [] };
  });

  if (error) return <ErrorText>{error.message}</ErrorText>;
  if (!data) return <Loading />;
  const { main, jobs } = data;
  if (!main) {
    return (
      <Screen>
        <Muted>Add a car to log jobs.</Muted>
      </Screen>
    );
  }

  return (
    <Screen testID="jobs-screen">
      <Muted>
        Jobs on your {main.make} {main.model}
      </Muted>
      <Button
        label="Log a job"
        icon="add"
        testID="log-job-button"
        onPress={() => router.push({ pathname: '/log-job', params: { carId: main.id } })}
      />
      {jobs.length === 0 && <Muted>No jobs logged yet.</Muted>}
      {jobs.map((j) => (
        <Card key={j.id} testID={`job-${j.id}`}>
          <View style={styles.row}>
            <Text style={[styles.strong, styles.grow]}>{j.title}</Text>
            <Text style={styles.strong}>{formatPounds(j.cost)}</Text>
          </View>
          <Muted>
            {formatDate(j.doneOn)}
            {j.mileage !== null ? ` · ${formatNumber(j.mileage)} mi` : ''} ·{' '}
            {j.bySelf ? 'Did it myself' : 'Garage'}
          </Muted>
        </Card>
      ))}
    </Screen>
  );
}
