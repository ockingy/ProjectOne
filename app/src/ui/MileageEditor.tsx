import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { DataError, getDataSource } from '../data';
import { formatDate, formatNumber } from '../domain/format';
import type { Car } from '../domain/types';
import { confirm } from './confirm';
import { Button, Field, MileageStamp, Muted, styles } from './kit';
import { colors } from './theme';

/** Shows the car's mileage with its date, and lets the user raise it. */
export function MileageEditor({ car, onSaved }: { car: Car; onSaved: () => void }) {
  const ds = getDataSource();
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function save(overrideFloor = false) {
    const miles = Number(value.replace(/,/g, '').trim());
    if (value.trim() === '') {
      setError('Enter the mileage on the dashboard.');
      return;
    }
    if (overrideFloor) {
      const ok = await confirm(
        'Report a wrong reading',
        `The MOT recorded ${formatNumber(car.motFloor ?? 0)} miles. Only do this if that reading was wrong. ` +
          `You can do this once for this car, and ${formatNumber(miles)} becomes the new minimum.`,
        'Use my reading',
        true,
      );
      if (!ok) return;
    }
    setSaving(true);
    try {
      await ds.updateMileage(car.id, miles, { overrideFloor });
      setValue('');
      setError(null);
      onSaved();
    } catch (e) {
      setError(e instanceof DataError ? e.message : 'Could not save. Try again.');
    } finally {
      setSaving(false);
    }
  }

  const belowFloor = error !== null && error.startsWith("Mileage can't be lower");

  return (
    <View style={{ gap: 8 }}>
      <MileageStamp car={car} />
      <Field
        testID="mileage-input"
        label="Update mileage"
        value={value}
        onChangeText={(t) => {
          setValue(t);
          setError(null);
        }}
        keyboardType="number-pad"
        placeholder={car.mileage !== null ? formatNumber(car.mileage) : 'Miles'}
        error={error}
        hint={
          car.motFloor !== null && car.motFloorDate
            ? `Minimum ${formatNumber(car.motFloor)}, the MOT reading on ${formatDate(car.motFloorDate)}.`
            : undefined
        }
      />
      <Button label="Save mileage" onPress={() => save()} disabled={saving} testID="save-mileage" />
      {belowFloor && !car.floorOverrideUsed && (
        <Pressable
          testID="report-wrong-reading"
          accessibilityRole="button"
          onPress={() => save(true)}
          style={{ minHeight: 48, justifyContent: 'center' }}
        >
          <Text style={[styles.body, { color: colors.accent, textDecorationLine: 'underline' }]}>
            Report a wrong reading
          </Text>
        </Pressable>
      )}
      {car.floorOverrideUsed && <Muted>You have corrected the MOT reading for this car.</Muted>}
    </View>
  );
}
