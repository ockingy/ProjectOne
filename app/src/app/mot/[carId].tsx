import { useLocalSearchParams } from 'expo-router';
import { Text, View } from 'react-native';

import { getDataSource } from '../../data';
import { readingInMiles } from '../../domain/mileage';
import { formatDate, formatNumber } from '../../domain/format';
import type { DefectType } from '../../domain/types';
import { Card, ErrorText, Loading, Muted, Pill, Screen, styles } from '../../ui/kit';
import { useLoad } from '../../ui/useLoad';

const DEFECT_TONE: Record<DefectType, 'danger' | 'warn' | 'soft'> = {
  DANGEROUS: 'danger',
  MAJOR: 'danger',
  MINOR: 'warn',
  ADVISORY: 'soft',
  PRS: 'warn',
};

const DEFECT_LABEL: Record<DefectType, string> = {
  DANGEROUS: 'Dangerous',
  MAJOR: 'Major',
  MINOR: 'Minor',
  ADVISORY: 'Advisory',
  PRS: 'Fixed at test',
};

export default function MotHistoryScreen() {
  const { carId } = useLocalSearchParams<{ carId: string }>();
  const ds = getDataSource();
  const { data, error } = useLoad(async () => {
    const [car, tests] = await Promise.all([ds.getCar(carId), ds.getMotHistory(carId)]);
    return { car, tests };
  }, carId);

  if (error) return <ErrorText>{error.message}</ErrorText>;
  if (!data) return <Loading />;
  const { car, tests } = data;

  return (
    <Screen testID="mot-history-screen">
      <Text style={styles.h1}>MOT history</Text>
      {car && (
        <Muted>
          {car.reg} · {tests.length} tests
        </Muted>
      )}
      {tests.length === 0 && <Muted>No MOT tests on record yet.</Muted>}
      {tests.map((t) => {
        const miles = readingInMiles(t);
        return (
          <Card key={t.id} testID={`mot-${t.testDate}-${t.result}`}>
            <View style={styles.row}>
              <Text style={[styles.strong, styles.grow]}>{formatDate(t.testDate)}</Text>
              <Pill tone={t.result === 'PASSED' ? 'ok' : 'danger'}>
                {t.result === 'PASSED' ? 'Pass' : 'Fail'}
              </Pill>
            </View>
            <Muted>
              {miles !== null ? `${formatNumber(miles)} mi` : 'No odometer reading'}
              {t.expiryDate ? ` · valid until ${formatDate(t.expiryDate)}` : ''}
            </Muted>
            {t.defects.map((d) => (
              <View key={d.id} style={[styles.row, { alignItems: 'flex-start' }]}>
                <Pill tone={DEFECT_TONE[d.type]}>{DEFECT_LABEL[d.type]}</Pill>
                <Text style={[styles.body, styles.grow]}>{d.text}</Text>
              </View>
            ))}
          </Card>
        );
      })}
    </Screen>
  );
}
