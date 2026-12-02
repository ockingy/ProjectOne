import { Alert } from 'react-native';
import { fireEvent, renderRouter, screen } from 'expo-router/testing-library';

import { freshDemo, routes } from '../setup';

async function openAstra() {
  const ds = freshDemo();
  const [astra] = await ds.getCars();
  await renderRouter(routes, { initialUrl: `/car/${astra.id}` });
  await screen.findByTestId('car-screen');
  return { ds, astra };
}

describe('Car screen mileage', () => {
  it('shows mileage with the date it comes from', async () => {
    await openAstra();
    expect(screen.getByTestId('mileage-value')).toHaveTextContent('74,000 mi');
    expect(screen.getByTestId('mileage-value-stamp')).toHaveTextContent(
      'as of 14 Mar 2026, from MOT',
    );
  });

  it('rejects a value below the MOT reading, then accepts a higher one dated today', async () => {
    await openAstra();
    await fireEvent.changeText(screen.getByTestId('mileage-input'), '60000');
    await fireEvent.press(screen.getByTestId('save-mileage'));
    expect(
      await screen.findByText(
        "Mileage can't be lower than the MOT reading of 74,000 (14 Mar 2026).",
      ),
    ).toBeTruthy();
    expect(screen.getByTestId('mileage-value')).toHaveTextContent('74,000 mi');

    await fireEvent.changeText(screen.getByTestId('mileage-input'), '75000');
    await fireEvent.press(screen.getByTestId('save-mileage'));
    expect(await screen.findByText('as of 2 Dec 2026')).toBeTruthy();
    expect(screen.getByTestId('mileage-value')).toHaveTextContent('75,000 mi');
  });

  it('offers "Report a wrong reading" after a rejection, with a warning', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation((_t, _m, buttons) => {
      buttons?.find((b) => b.text === 'Use my reading')?.onPress?.();
    });
    await openAstra();
    await fireEvent.changeText(screen.getByTestId('mileage-input'), '47000');
    await fireEvent.press(screen.getByTestId('save-mileage'));
    await fireEvent.press(await screen.findByTestId('report-wrong-reading'));
    expect(alert).toHaveBeenCalledWith(
      'Report a wrong reading',
      expect.stringContaining('You can do this once'),
      expect.any(Array),
      expect.any(Object),
    );
    expect(
      await screen.findByText('You have corrected the MOT reading for this car.'),
    ).toBeTruthy();
    expect(screen.getByTestId('mileage-value')).toHaveTextContent('47,000 mi');
    alert.mockRestore();
  });
});

describe('Add car', () => {
  it('adds ET14 UNJ to an empty garage as the main car', async () => {
    const ds = freshDemo();
    await ds.deleteAccount();
    await renderRouter(routes, { initialUrl: '/add-car' });
    await fireEvent.changeText(await screen.findByTestId('plate-input'), 'et14 unj');
    await fireEvent.press(screen.getByTestId('lookup-button'));
    expect(await screen.findByText('Vauxhall Astra GTC 1.6 Turbo')).toBeTruthy();
    expect(screen.getByText('2014 · Red · Petrol')).toBeTruthy();
    expect(screen.getByText('13 Mar 2027')).toBeTruthy();
    expect(screen.getByTestId('add-car-mileage').props.value).toBe('74000');
    expect(screen.getByText(/From MOT, 14 Mar 2026/)).toBeTruthy();

    await fireEvent.press(screen.getByTestId('add-to-garage'));
    expect(await screen.findByTestId('garage-car-ET14 UNJ')).toBeTruthy();
    expect(screen.getByTestId('main-car-tag')).toBeTruthy();
  });

  it('will not add with mileage below the MOT reading', async () => {
    const ds = freshDemo();
    await ds.deleteAccount();
    await renderRouter(routes, { initialUrl: '/add-car' });
    await fireEvent.changeText(await screen.findByTestId('plate-input'), 'ET14UNJ');
    await fireEvent.press(screen.getByTestId('lookup-button'));
    await fireEvent.changeText(await screen.findByTestId('add-car-mileage'), '1000');
    await fireEvent.press(screen.getByTestId('add-to-garage'));
    expect(
      await screen.findByText(
        "Mileage can't be lower than the MOT reading of 74,000 (14 Mar 2026).",
      ),
    ).toBeTruthy();
    expect(await ds.getCars()).toEqual([]);
  });

  it('explains demo mode for any other registration', async () => {
    freshDemo();
    await renderRouter(routes, { initialUrl: '/add-car' });
    await fireEvent.changeText(await screen.findByTestId('plate-input'), 'AB12 CDE');
    await fireEvent.press(screen.getByTestId('lookup-button'));
    expect(
      await screen.findByText('Demo mode has three cars. Switch to live mode for real lookups.'),
    ).toBeTruthy();
  });

  it('says when the car is already in the garage', async () => {
    freshDemo();
    await renderRouter(routes, { initialUrl: '/add-car' });
    await fireEvent.changeText(await screen.findByTestId('plate-input'), 'LB66XKD');
    await fireEvent.press(screen.getByTestId('lookup-button'));
    expect(await screen.findByText('LB66 XKD is already in your garage.')).toBeTruthy();
  });
});

describe('Settings', () => {
  it('shows demo mode and resets demo data', async () => {
    jest.spyOn(Alert, 'alert').mockImplementation((_t, _m, buttons) => {
      buttons?.find((b) => b.text === 'Reset')?.onPress?.();
    });
    const ds = freshDemo();
    const [astra] = await ds.getCars();
    await ds.updateMileage(astra.id, 90000);
    await renderRouter(routes, { initialUrl: '/settings' });
    expect(await screen.findByTestId('mode-indicator')).toHaveTextContent('Demo');
    await fireEvent.press(screen.getByTestId('reset-demo'));
    expect(await screen.findByTestId('garage-car-ET14 UNJ')).toBeTruthy();
    expect((await ds.getCar(astra.id))?.mileage).toBe(74000);
    jest.restoreAllMocks();
  });
});
