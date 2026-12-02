import { router } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';

import { clock } from '../../clock';
import { getDataSource } from '../../data';
import { costPerMile, formatCostPerMile, monthlyTotals } from '../../domain/costs';
import { formatNumber, formatPounds, formatShortDate } from '../../domain/format';
import type { CostKind } from '../../domain/types';
import {
  Button,
  Card,
  ErrorText,
  Loading,
  Muted,
  Pill,
  Screen,
  Segmented,
  styles,
} from '../../ui/kit';
import { colors } from '../../ui/theme';
import { useLoad } from '../../ui/useLoad';

type Filter = 'all' | 'fuel' | 'work' | 'other';
const FILTERS: { value: Filter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'fuel', label: 'Fuel' },
  { value: 'work', label: 'Repairs' },
  { value: 'other', label: 'Tax etc.' },
];
const KIND_LABEL: Record<CostKind, string> = {
  fuel: 'Fuel',
  repair: 'Repair',
  service: 'Service',
  tax: 'Tax',
  insurance: 'Insurance',
  other: 'Other',
};

function matches(filter: Filter, kind: CostKind): boolean {
  if (filter === 'all') return true;
  if (filter === 'fuel') return kind === 'fuel';
  if (filter === 'work') return kind === 'repair' || kind === 'service';
  return kind === 'tax' || kind === 'insurance' || kind === 'other';
}

export default function CostsScreen() {
  const ds = getDataSource();
  const today = clock.today();
  const [filter, setFilter] = useState<Filter>('all');
  const { data, error } = useLoad(async () => {
    const main = (await ds.getCars()).find((c) => c.isMain) ?? null;
    return { main, costs: main ? await ds.getCosts(main.id) : [] };
  });

  if (error) return <ErrorText>{error.message}</ErrorText>;
  if (!data) return <Loading />;
  const { main, costs } = data;
  if (!main) {
    return (
      <Screen>
        <Muted>Add a car to track costs.</Muted>
      </Screen>
    );
  }

  const shown = costs.filter((c) => matches(filter, c.kind));
  const months = monthlyTotals(shown, today);
  const thisMonth = months[months.length - 1];
  const yearTotal = shown
    .filter((c) => c.date > `${Number(today.slice(0, 4)) - 1}${today.slice(4)}`)
    .reduce((s, c) => s + c.amount, 0);
  const perMile = costPerMile(costs, today);
  const maxMonth = Math.max(...months.map((m) => m.total), 1);

  return (
    <Screen testID="costs-screen">
      <Segmented
        label="Show"
        options={FILTERS}
        value={filter}
        onChange={setFilter}
        testID="cost-filter"
      />
      <Card tone="fill">
        <Muted>This month</Muted>
        <View style={styles.row}>
          <Text style={[styles.h1, styles.grow]} testID="month-total">
            {formatPounds(thisMonth.total)}
          </Text>
          {perMile !== null && <Pill testID="cost-per-mile">{formatCostPerMile(perMile)}</Pill>}
        </View>
        <Muted>Last 12 months {formatPounds(yearTotal)}</Muted>
      </Card>

      <View
        accessible
        accessibilityLabel={`Monthly totals: ${months.map((m) => `${m.label} ${formatPounds(m.total)}`).join(', ')}`}
        style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 6, height: 80 }}
      >
        {months.map((m, i) => (
          <View
            key={m.month}
            style={{
              flex: 1,
              height: Math.max(2, (m.total / maxMonth) * 64),
              backgroundColor: i === months.length - 1 ? colors.ink : colors.line,
              borderTopLeftRadius: 3,
              borderTopRightRadius: 3,
            }}
          />
        ))}
      </View>
      <View style={styles.row}>
        {months.map((m) => (
          <Text key={m.month} style={[styles.stamp, { flex: 1, textAlign: 'center' }]}>
            {m.label}
          </Text>
        ))}
      </View>

      <Button
        label="Add fuel fill-up"
        kind="ghost"
        icon="add"
        testID="add-fuel-button"
        onPress={() => router.push('/add-fuel')}
      />

      <Card>
        {shown.length === 0 && <Muted>Nothing here yet.</Muted>}
        {shown.map((c) => (
          <View key={c.id} style={styles.row} testID={`cost-${c.id}`}>
            <View style={styles.grow}>
              <Text style={styles.body}>
                {c.label}
                {c.litres !== null ? `, ${c.litres} L` : ''}
              </Text>
              <Muted>
                {formatShortDate(c.date)} {c.date.slice(0, 4)} · {KIND_LABEL[c.kind]}
                {c.mileage !== null ? ` · ${formatNumber(c.mileage)} mi` : ''}
              </Muted>
            </View>
            <Text style={styles.strong}>{formatPounds(c.amount)}</Text>
          </View>
        ))}
      </Card>
    </Screen>
  );
}
