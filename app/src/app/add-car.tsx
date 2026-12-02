import { router } from 'expo-router';
import { useState } from 'react';
import { Text, TextInput, View } from 'react-native';

import { getDataSource, DataError, type CarLookup } from '../data';
import { displayReg, formatDate, normaliseReg } from '../domain/format';
import { setManualMileage } from '../domain/mileage';
import { clock } from '../clock';
import { Button, Card, ErrorText, Field, KeyValue, Muted, Screen, styles } from '../ui/kit';
import { colors, radius, TOUCH } from '../ui/theme';

export default function AddCarScreen() {
  const ds = getDataSource();
  const [reg, setReg] = useState('');
  const [found, setFound] = useState<CarLookup | null>(null);
  const [mileage, setMileage] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [mileageError, setMileageError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function lookUp() {
    setBusy(true);
    setError(null);
    setFound(null);
    try {
      const result = await ds.lookupCar(reg);
      setFound(result);
      setMileage(result.mileage !== null ? String(result.mileage) : '');
    } catch (e) {
      setError(e instanceof DataError ? e.message : 'Lookup failed. Try again.');
    } finally {
      setBusy(false);
    }
  }

  async function add() {
    if (!found) return;
    const typed = mileage.trim() === '' ? null : Number(mileage.replace(/,/g, ''));
    // Check the typed mileage against the MOT reading before saving anything.
    if (typed !== null && typed !== found.mileage) {
      const check = setManualMileage(
        {
          mileage: found.mileage,
          mileageAsOf: found.mileageAsOf,
          mileageSource: 'mot',
          motFloor: found.mileage,
          motFloorDate: found.mileageAsOf,
          floorOverrideUsed: false,
        },
        typed,
        clock.today(),
      );
      if (!check.ok) {
        setMileageError(check.error);
        return;
      }
    }
    setBusy(true);
    try {
      const car = await ds.addCar(found.reg);
      if (typed !== null && typed !== car.mileage) await ds.updateMileage(car.id, typed);
      router.dismissTo('/');
    } catch (e) {
      setError(e instanceof DataError ? e.message : 'Could not add the car. Try again.');
      setBusy(false);
    }
  }

  return (
    <Screen testID="add-car-screen">
      <Text style={styles.h1}>Add your car</Text>
      <Muted>Enter your registration. We do the rest.</Muted>
      <TextInput
        testID="plate-input"
        accessibilityLabel="Registration"
        value={reg}
        onChangeText={(t) => {
          setReg(t.toUpperCase());
          setFound(null);
          setError(null);
        }}
        onSubmitEditing={lookUp}
        placeholder="AB12 CDE"
        placeholderTextColor={colors.muted}
        autoCapitalize="characters"
        autoCorrect={false}
        maxLength={10}
        returnKeyType="search"
        style={{
          minHeight: TOUCH + 12,
          borderWidth: 2,
          borderColor: colors.ink,
          borderRadius: radius.sm,
          backgroundColor: '#f7d117',
          fontSize: 26,
          fontWeight: '700',
          letterSpacing: 3,
          textAlign: 'center',
          color: colors.ink,
        }}
      />
      <Button
        label={busy && !found ? 'Looking up…' : 'Look up car'}
        onPress={lookUp}
        disabled={busy || normaliseReg(reg).length < 2}
        testID="lookup-button"
      />
      {error && <ErrorText testID="lookup-error">{error}</ErrorText>}

      {found && (
        <>
          <Card testID="lookup-result">
            <Text style={styles.h2}>
              {found.make} {found.model} {found.engine}
            </Text>
            <Muted>
              {found.firstRegistered.slice(0, 4)} · {found.colour} · {found.fuel}
            </Muted>
            <KeyValue
              label="MOT valid until"
              value={found.motExpiry ? formatDate(found.motExpiry) : 'No MOT on record'}
            />
            <KeyValue label="Tax due" value={found.taxDue ? formatDate(found.taxDue) : 'Unknown'} />
          </Card>

          {found.alreadyInGarage ? (
            <>
              <Muted>{displayReg(found.reg)} is already in your garage.</Muted>
              <Button label="Back to garage" onPress={() => router.dismissTo('/')} />
            </>
          ) : (
            <>
              <Field
                testID="add-car-mileage"
                label="Current mileage"
                value={mileage}
                onChangeText={(t) => {
                  setMileage(t);
                  setMileageError(null);
                }}
                keyboardType="number-pad"
                error={mileageError}
                hint={
                  found.mileageAsOf
                    ? `From MOT, ${formatDate(found.mileageAsOf)}. You can raise this. You can't set it lower than the MOT reading.`
                    : 'No MOT reading yet. Enter the mileage on the dashboard.'
                }
              />
              <View style={{ height: 4 }} />
              <Button label="Add to garage" onPress={add} disabled={busy} testID="add-to-garage" />
            </>
          )}
        </>
      )}
    </Screen>
  );
}
