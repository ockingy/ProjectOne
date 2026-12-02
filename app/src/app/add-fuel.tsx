import { router } from 'expo-router';
import { useState } from 'react';
import { Text } from 'react-native';

import { clock } from '../clock';
import { DataError, getDataSource } from '../data';
import { formatDate, formatNumber } from '../domain/format';
import { parsePounds } from '../domain/money';
import { Button, ErrorText, Field, Loading, Muted, Screen, styles } from '../ui/kit';
import { useLoad } from '../ui/useLoad';

/** Quick fill-up: litres, price, mileage. Dated today. */
export default function AddFuelScreen() {
  const ds = getDataSource();
  const { data: car, error: loadError } = useLoad(
    async () => (await ds.getCars()).find((c) => c.isMain) ?? null,
  );
  const [litres, setLitres] = useState('');
  const [amount, setAmount] = useState('');
  const [mileage, setMileage] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  if (loadError) return <ErrorText>{loadError.message}</ErrorText>;
  if (car === undefined) return <Loading />;
  if (!car) return <ErrorText>Add a car first.</ErrorText>;

  async function save() {
    if (!car) return;
    const next: Record<string, string> = {};
    const l = Number(litres.replace(',', '.'));
    const pounds = parsePounds(amount);
    const miles = mileage.trim() === '' ? null : Number(mileage.replace(/,/g, ''));
    if (!(l > 0 && l < 200)) next.litres = 'Enter the litres, like 32.1.';
    if (pounds === null) next.amount = 'Enter the total in pounds, like 47.80.';
    if (miles !== null && !Number.isInteger(miles)) next.mileage = 'Enter a whole number of miles.';
    setErrors(next);
    if (Object.keys(next).length > 0) return;
    setSaving(true);
    try {
      await ds.addCost({
        carId: car.id,
        kind: 'fuel',
        date: clock.today(),
        amount: pounds!,
        label: 'Fuel',
        litres: Math.round(l * 100) / 100,
        mileage: miles,
      });
      router.back();
    } catch (e) {
      const message = e instanceof DataError ? e.message : 'Could not save. Try again.';
      setErrors({ mileage: message });
      setSaving(false);
    }
  }

  return (
    <Screen testID="add-fuel-screen">
      <Text style={styles.h1}>Add fuel fill-up</Text>
      <Muted>
        {car.make} {car.model} · today, {formatDate(clock.today())}
      </Muted>
      <Field
        testID="fuel-litres"
        label="Litres"
        value={litres}
        onChangeText={setLitres}
        keyboardType="decimal-pad"
        placeholder="32.1"
        error={errors.litres}
      />
      <Field
        testID="fuel-amount"
        label="Total price (£)"
        value={amount}
        onChangeText={setAmount}
        keyboardType="decimal-pad"
        placeholder="47.80"
        error={errors.amount}
      />
      <Field
        testID="fuel-mileage"
        label="Mileage"
        value={mileage}
        onChangeText={setMileage}
        keyboardType="number-pad"
        error={errors.mileage}
        hint={
          car.motFloor !== null
            ? `Used for cost per mile. Minimum ${formatNumber(car.motFloor)}.`
            : 'Used for cost per mile.'
        }
      />
      <Button label="Save fill-up" onPress={save} disabled={saving} testID="save-fuel" />
    </Screen>
  );
}
