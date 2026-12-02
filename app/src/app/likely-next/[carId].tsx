import { router, useLocalSearchParams } from 'expo-router';
import { Pressable, Text, View } from 'react-native';

import { getDataSource } from '../../data';
import { FORECAST_DISCLAIMER } from '../../domain/forecast';
import { formatNumber } from '../../domain/format';
import { Card, DemoTag, ErrorText, Loading, Muted, PercentBar, Screen, styles } from '../../ui/kit';
import { colors } from '../../ui/theme';
import { useLoad } from '../../ui/useLoad';

function miles(n: number) {
  return `${formatNumber(Math.round(n / 1000))}k`;
}

export default function LikelyNextScreen() {
  const { carId } = useLocalSearchParams<{ carId: string }>();
  const ds = getDataSource();
  const { data, error } = useLoad(async () => {
    const [car, forecast, guides] = await Promise.all([
      ds.getCar(carId),
      ds.getForecast(carId),
      ds.getGuides(carId),
    ]);
    return { car, forecast, guides };
  }, carId);

  if (error) return <ErrorText>{error.message}</ErrorText>;
  if (!data) return <Loading />;
  const { car, forecast, guides } = data;
  if (!car) return <ErrorText>That car is not in your garage.</ErrorText>;
  const scaleMax = Math.max(...forecast.rows.map((r) => r.pct), 1);

  return (
    <Screen testID="likely-next-screen">
      <View style={styles.row}>
        <Text style={[styles.h1, styles.grow]}>Likely next</Text>
        {forecast.isDemo && <DemoTag />}
      </View>
      <Muted>
        {car.make} {car.model} {car.engine}
        {forecast.bandStart !== null
          ? ` · ${formatNumber(forecast.bandStart)}–${formatNumber(forecast.bandStart + 9999)} mi`
          : ''}
      </Muted>

      {forecast.rows.length === 0 ? (
        <Card>
          <Muted>
            {car.mileage === null
              ? 'Add your mileage to see a forecast.'
              : 'Not enough MOT results for this model and mileage yet.'}
          </Muted>
        </Card>
      ) : (
        forecast.rows.map((r) => {
          const guide = guides.find((g) => g.partCode === r.partCode);
          return (
            <Card key={r.partCode} testID={`forecast-${r.partCode}`}>
              <View style={styles.row}>
                <Text style={[styles.strong, styles.grow]}>{r.label}</Text>
                <Text style={styles.strong}>{r.pct}%</Text>
              </View>
              <PercentBar
                pct={r.pct}
                scaleMax={scaleMax}
                label={`${r.label}, ${r.pct}% of tests`}
              />
              <Muted>
                Most often {miles(r.typicalFrom)}–{miles(r.typicalTo)} mi · from{' '}
                {formatNumber(r.sampleSize)} MOT results
              </Muted>
              {guide && (
                <Pressable
                  accessibilityRole="link"
                  onPress={() => router.push(`/guide/${guide.id}?carId=${car.id}`)}
                  style={{ minHeight: 44, justifyContent: 'center' }}
                >
                  <Text style={[styles.body, { color: colors.accent }]}>Show how to check</Text>
                </Pressable>
              )}
            </Card>
          );
        })
      )}

      <Text style={styles.muted} testID="forecast-disclaimer">
        {FORECAST_DISCLAIMER} Have anything unusual checked by a garage.
      </Text>
    </Screen>
  );
}
