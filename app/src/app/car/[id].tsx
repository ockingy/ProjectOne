import { Stack, router, useLocalSearchParams } from 'expo-router';
import { Text, View } from 'react-native';

import { clock } from '../../clock';
import { getDataSource } from '../../data';
import { formatDate } from '../../domain/format';
import {
  Button,
  Card,
  ErrorText,
  Heading,
  KeyValue,
  Loading,
  MotPill,
  Muted,
  Pill,
  Screen,
  TodoRow,
  styles,
} from '../../ui/kit';
import { MileageEditor } from '../../ui/MileageEditor';
import { useLoad } from '../../ui/useLoad';

export default function CarScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const ds = getDataSource();
  const { data, error, reload } = useLoad(async () => {
    const car = await ds.getCar(id);
    const todos = car ? await ds.getTodos(car.id) : [];
    return { car, todos };
  }, id);

  if (error) return <ErrorText>{error.message}</ErrorText>;
  if (!data) return <Loading />;
  const { car, todos } = data;
  if (!car) return <ErrorText>That car is not in your garage.</ErrorText>;

  return (
    <Screen testID="car-screen">
      <Stack.Screen options={{ title: car.reg }} />
      <View style={styles.row}>
        <Text style={[styles.h1, styles.grow]}>
          {car.make} {car.model}
        </Text>
        {car.isMain && (
          <Pill tone="accent" testID="main-car-tag">
            ★ Main car
          </Pill>
        )}
      </View>
      <Muted>
        {car.reg} · {car.engine} · {car.colour} · {car.fuel}
      </Muted>

      <Card>
        <View style={styles.row}>
          <Text style={[styles.strong, styles.grow]}>MOT</Text>
          <MotPill motExpiry={car.motExpiry} today={clock.today()} />
        </View>
        <KeyValue
          label="Valid until"
          value={car.motExpiry ? formatDate(car.motExpiry) : 'No MOT on record'}
        />
        <KeyValue label="Tax due" value={car.taxDue ? formatDate(car.taxDue) : 'Unknown'} />
        <KeyValue label="First registered" value={formatDate(car.firstRegistered)} />
      </Card>

      <View style={styles.row}>
        <View style={styles.grow}>
          <Button
            label="MOT history"
            kind="ghost"
            icon="time-outline"
            testID="open-mot-history"
            onPress={() => router.push(`/mot/${car.id}`)}
          />
        </View>
        <View style={styles.grow}>
          <Button
            label="Likely next"
            kind="ghost"
            icon="analytics-outline"
            testID="open-likely-next"
            onPress={() => router.push(`/likely-next/${car.id}`)}
          />
        </View>
      </View>

      <Heading>Mileage</Heading>
      <Card>
        <MileageEditor car={car} onSaved={reload} />
      </Card>

      {!car.isMain && (
        <Button
          label="Make this my main car"
          kind="ghost"
          icon="star-outline"
          testID="make-main"
          onPress={async () => {
            await ds.setMainCar(car.id);
            reload();
          }}
        />
      )}

      <Heading>To do before the MOT</Heading>
      <Card>
        {todos.length === 0 ? (
          <Muted>No advisories on the last MOT.</Muted>
        ) : (
          todos.map((t) => (
            <TodoRow
              key={t.id}
              todo={t}
              onToggle={async () => {
                await ds.setTodoDone(t.id, t.status !== 'done');
                reload();
              }}
            />
          ))
        )}
      </Card>
      <Button label="Back to garage" kind="ghost" onPress={() => router.dismissTo('/')} />
    </Screen>
  );
}
