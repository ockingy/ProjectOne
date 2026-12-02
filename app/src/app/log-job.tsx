import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Text } from 'react-native';

import { clock } from '../clock';
import { DataError, getDataSource } from '../data';
import { formatDate, formatNumber, parseUkDate, toUkDateInput } from '../domain/format';
import { parsePounds } from '../domain/money';
import {
  Button,
  Card,
  ErrorText,
  Field,
  Loading,
  Muted,
  Screen,
  Segmented,
  styles,
} from '../ui/kit';
import { useLoad } from '../ui/useLoad';

export default function LogJobScreen() {
  const params = useLocalSearchParams<{ carId?: string; partCode?: string; title?: string }>();
  const ds = getDataSource();
  const today = clock.today();
  const { data, error: loadError } = useLoad(async () => {
    const car = params.carId
      ? await ds.getCar(params.carId)
      : ((await ds.getCars()).find((c) => c.isMain) ?? null);
    const [todos, parts] = await Promise.all([car ? ds.getTodos(car.id) : [], ds.getParts()]);
    return { car, todos, parts };
  }, params.carId);

  const [title, setTitle] = useState(params.title ?? '');
  const [partCode, setPartCode] = useState<string>(params.partCode ?? 'none');
  const [date, setDate] = useState(toUkDateInput(today));
  const [cost, setCost] = useState('');
  const [mileage, setMileage] = useState('');
  const [bySelf, setBySelf] = useState<'self' | 'garage'>('self');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  if (loadError) return <ErrorText>{loadError.message}</ErrorText>;
  if (!data) return <Loading />;
  const { car, todos, parts } = data;
  if (!car) return <ErrorText>Add a car before logging a job.</ErrorText>;

  // Offer the parts from open advisories, plus whichever part this job came in with.
  const offered = new Set(
    todos.filter((t) => t.status === 'open' && t.partCode).map((t) => t.partCode as string),
  );
  if (params.partCode) offered.add(params.partCode);
  const partOptions = [
    ...parts.filter((p) => offered.has(p.code)).map((p) => ({ value: p.code, label: p.label })),
    { value: 'none', label: 'Other' },
  ];

  async function save() {
    if (!car) return;
    const next: Record<string, string> = {};
    const doneOn = parseUkDate(date);
    const pounds = parsePounds(cost);
    const miles = mileage.trim() === '' ? null : Number(mileage.replace(/,/g, ''));
    if (!title.trim()) next.title = 'Enter what the job was.';
    if (!doneOn) next.date = 'Enter a date like 02/12/2026.';
    else if (doneOn > today) next.date = "The date can't be in the future.";
    if (pounds === null) next.cost = 'Enter the cost in pounds, like 84.50.';
    if (miles !== null && !Number.isInteger(miles)) next.mileage = 'Enter a whole number of miles.';
    setErrors(next);
    if (Object.keys(next).length > 0) return;

    setSaving(true);
    try {
      await ds.logJob({
        carId: car.id,
        title: title.trim(),
        partCode: partCode === 'none' ? null : partCode,
        doneOn: doneOn!,
        mileage: miles,
        cost: pounds!,
        bySelf: bySelf === 'self',
      });
      router.dismissTo('/');
    } catch (e) {
      const message = e instanceof DataError ? e.message : 'Could not save. Try again.';
      setErrors(
        e instanceof DataError && e.code === 'mileage_rejected'
          ? { mileage: message }
          : { form: message },
      );
      setSaving(false);
    }
  }

  return (
    <Screen testID="log-job-screen">
      <Text style={styles.h1}>Log a job</Text>
      <Muted>
        {car.make} {car.model} · {car.reg}
      </Muted>
      <Field
        testID="job-title"
        label="Job"
        value={title}
        onChangeText={setTitle}
        placeholder="Front brake discs"
        error={errors.title}
      />
      <Card>
        <Text style={styles.label}>Part</Text>
        <Segmented
          label="Part"
          testID="job-part"
          vertical
          options={partOptions}
          value={partCode}
          onChange={setPartCode}
        />
        <Muted>Logging a part ticks off its advisory.</Muted>
      </Card>
      <Field
        testID="job-cost"
        label="Cost (£)"
        value={cost}
        onChangeText={setCost}
        keyboardType="decimal-pad"
        placeholder="84.50"
        error={errors.cost}
      />
      <Field
        testID="job-date"
        label="Date"
        value={date}
        onChangeText={setDate}
        keyboardType="numbers-and-punctuation"
        error={errors.date}
        hint="Day/month/year"
      />
      <Field
        testID="job-mileage"
        label="Mileage (optional)"
        value={mileage}
        onChangeText={setMileage}
        keyboardType="number-pad"
        error={errors.mileage}
        hint={
          car.motFloor !== null && car.motFloorDate
            ? `Minimum ${formatNumber(car.motFloor)}, as of ${formatDate(car.motFloorDate)}`
            : undefined
        }
      />
      <Segmented
        label="Who did the job"
        testID="job-by"
        options={[
          { value: 'self', label: 'Did it myself' },
          { value: 'garage', label: 'Garage' },
        ]}
        value={bySelf}
        onChange={setBySelf}
      />
      {errors.form && <ErrorText>{errors.form}</ErrorText>}
      <Button label="Save job" onPress={save} disabled={saving} testID="save-job" />
    </Screen>
  );
}
