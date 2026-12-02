import { router } from 'expo-router';
import { Pressable, Text, View } from 'react-native';

import { clock } from '../../clock';
import { getDataSource } from '../../data';
import { formatNumber, formatShortDate } from '../../domain/format';
import type { Car } from '../../domain/types';
import {
  Button,
  Card,
  DemoTag,
  ErrorText,
  Heading,
  Loading,
  MileageStamp,
  MotPill,
  Muted,
  Pill,
  Screen,
  StarButton,
  TodoRow,
  styles,
} from '../../ui/kit';
import { useLoad } from '../../ui/useLoad';

export default function GarageScreen() {
  const ds = getDataSource();
  const today = clock.today();
  const { data, error, reload } = useLoad(async () => {
    const cars = await ds.getCars();
    const main = cars.find((c) => c.isMain) ?? null;
    const [todos, forecast, guides] = main
      ? await Promise.all([ds.getTodos(main.id), ds.getForecast(main.id), ds.getGuides(main.id)])
      : [[], null, []];
    return { cars, main, todos, forecast, guides };
  });

  if (error) return <ErrorText>{error.message}</ErrorText>;
  if (!data) return <Loading />;

  const { cars, main, todos, forecast, guides } = data;
  const guideFor = (partCode: string | null) => guides.find((g) => g.partCode === partCode);
  const others = cars.filter((c) => c !== main);
  const openCount = todos.filter((t) => t.status === 'open').length;

  async function makeMain(car: Car) {
    await ds.setMainCar(car.id);
    reload();
  }

  if (!main) {
    return (
      <Screen testID="garage-screen">
        <Card>
          <Text style={styles.h2}>Your garage is empty</Text>
          <Muted>Add your car by its registration. We fill in the rest.</Muted>
          <Button
            label="Add your car"
            icon="add"
            onPress={() => router.push('/add-car')}
            testID="add-car-button"
          />
        </Card>
      </Screen>
    );
  }

  return (
    <Screen testID="garage-screen">
      <View style={styles.row}>
        <Pill tone="accent" testID="main-car-tag">
          ★ Main car
        </Pill>
        <View style={styles.grow} />
        <Button
          label="Add car"
          kind="ghost"
          icon="add"
          onPress={() => router.push('/add-car')}
          testID="add-car-button"
        />
      </View>

      <Pressable
        testID={`garage-car-${main.reg}`}
        accessibilityRole="button"
        accessibilityLabel={`${main.make} ${main.model}, ${main.reg}, main car. Open details.`}
        onPress={() => router.push(`/car/${main.id}`)}
      >
        <Card tone="fill">
          <View style={styles.row}>
            <Text style={[styles.h2, styles.grow]}>
              {main.make} {main.model}
            </Text>
            <MotPill motExpiry={main.motExpiry} today={today} />
          </View>
          <Muted>
            {main.reg} · {main.engine}
            {main.taxDue ? ` · Tax due ${formatShortDate(main.taxDue)}` : ''}
          </Muted>
          <MileageStamp car={main} testID="garage-mileage" />
        </Card>
      </Pressable>

      <Heading right={<Pill tone="soft">{String(openCount)}</Pill>}>To do before the MOT</Heading>
      <Card testID="todo-list">
        {todos.length === 0 ? (
          <Muted>No advisories on the last MOT.</Muted>
        ) : (
          todos.map((t) => {
            const guide = guideFor(t.partCode);
            return (
              <TodoRow
                key={t.id}
                todo={t}
                onToggle={async () => {
                  await ds.setTodoDone(t.id, t.status !== 'done');
                  reload();
                }}
                onOpen={
                  guide ? () => router.push(`/guide/${guide.id}?carId=${main.id}`) : undefined
                }
              />
            );
          })
        )}
      </Card>

      <Heading right={forecast?.isDemo ? <DemoTag /> : undefined}>Likely next</Heading>
      <Pressable
        testID="likely-next-preview"
        accessibilityRole="button"
        accessibilityLabel="Likely next. See all forecasts for this car."
        onPress={() => router.push(`/likely-next/${main.id}`)}
      >
        <Card>
          {forecast && forecast.rows.length > 0 ? (
            forecast.rows.slice(0, 2).map((r) => (
              <View key={r.partCode} style={styles.row}>
                <Text style={[styles.body, styles.grow]}>{r.label}</Text>
                <Text style={styles.strong}>{r.pct}%</Text>
              </View>
            ))
          ) : (
            <Muted>No forecast for this car and mileage yet.</Muted>
          )}
          <Muted>From MOT results · see all</Muted>
        </Card>
      </Pressable>

      {others.length > 0 && <Heading>Other cars</Heading>}
      {others.map((car) => (
        <Card key={car.id} testID={`garage-car-${car.reg}`}>
          <View style={styles.row}>
            <Pressable
              style={styles.grow}
              accessibilityRole="button"
              accessibilityLabel={`${car.make} ${car.model}, ${car.reg}. Open details.`}
              onPress={() => router.push(`/car/${car.id}`)}
            >
              <Text style={styles.strong}>
                {car.make} {car.model}
              </Text>
              <Muted>
                {car.reg}
                {car.mileage !== null ? ` · ${formatNumber(car.mileage)} mi` : ''}
              </Muted>
            </Pressable>
            <MotPill motExpiry={car.motExpiry} today={today} />
            <StarButton isMain={false} reg={car.reg} onPress={() => makeMain(car)} />
          </View>
        </Card>
      ))}
    </Screen>
  );
}
