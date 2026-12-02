import { Linking } from 'react-native';
import { fireEvent, renderRouter, screen, within } from 'expo-router/testing-library';

import { freshDemo, routes } from '../setup';

async function astraId() {
  const ds = freshDemo();
  const [astra] = await ds.getCars();
  return astra.id;
}

describe('Likely next', () => {
  it('shows bars, sample sizes, the disclaimer and the Demo data tag', async () => {
    const id = await astraId();
    await renderRouter(routes, { initialUrl: `/likely-next/${id}` });
    const arm = await screen.findByTestId('forecast-suspension_arm_front');
    expect(within(arm).getByText('Front suspension arm')).toBeTruthy();
    expect(within(arm).getByText('14%')).toBeTruthy();
    expect(within(arm).getByRole('progressbar')).toBeTruthy();
    expect(within(arm).getByText(/from 1,840 MOT results/)).toBeTruthy();
    expect(within(arm).getByText(/Most often 70k–90k mi/)).toBeTruthy();
    expect(screen.queryByTestId('forecast-catalytic_converter')).toBeNull();
    expect(screen.getByTestId('forecast-disclaimer')).toHaveTextContent(
      /Averages from MOT results for this model\. Not a diagnosis\./,
    );
    expect(screen.getByTestId('demo-data-tag')).toHaveTextContent('Demo data');
  });

  it('is previewed on the garage with the Demo data tag', async () => {
    await astraId();
    await renderRouter(routes, { initialUrl: '/' });
    const preview = await screen.findByTestId('likely-next-preview');
    expect(within(preview).getByText('Front suspension arm')).toBeTruthy();
    expect(within(preview).getByText('Water pump')).toBeTruthy();
    expect(screen.getByTestId('demo-data-tag')).toBeTruthy();
  });
});

describe('Job guide', () => {
  it('shows difficulty, tools and review date, and opens the seller search', async () => {
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    const id = await astraId();
    await renderRouter(routes, { initialUrl: `/guide/g-astra-front-discs?carId=${id}` });
    expect(await screen.findByText('Replace front brake discs and pads')).toBeTruthy();
    expect(screen.getByTestId('guide-difficulty')).toHaveTextContent('Medium');
    expect(screen.getByText('• Axle stands')).toBeTruthy();
    expect(screen.getByText(/reviewed 4 Nov 2026/)).toBeTruthy();
    expect(screen.getByTestId('affiliate-notice')).toHaveTextContent(
      "Affiliate links. We may earn commission. Check fit on the seller's site.",
    );
    await fireEvent.press(screen.getByTestId('seller-ecp'));
    expect(open).toHaveBeenCalledWith(
      'https://www.eurocarparts.com/search?q=Vauxhall%20Astra%20GTC%20front%20brake%20discs',
    );
    await fireEvent.press(screen.getByTestId('seller-gsf'));
    expect(open).toHaveBeenLastCalledWith(
      'https://www.gsfcarparts.com/search?q=Vauxhall%20Astra%20GTC%20front%20brake%20discs',
    );
    open.mockRestore();
  });

  it('opens from a to-do on the garage', async () => {
    await astraId();
    await renderRouter(routes, { initialUrl: '/' });
    await fireEvent.press(
      await screen.findByText(
        'Front brake discs worn, pitted or scored, but not seriously weakened (1.1.14 (a) (ii))',
      ),
    );
    expect(await screen.findByTestId('guide-screen')).toBeTruthy();
  });
});

describe('MOT history', () => {
  it('lists every test newest first, including the fail and its defects', async () => {
    const id = await astraId();
    await renderRouter(routes, { initialUrl: `/mot/${id}` });
    expect(await screen.findByText('ET14 UNJ · 11 tests')).toBeTruthy();
    const fail = screen.getByTestId('mot-2019-03-12-FAILED');
    expect(within(fail).getByText('Fail')).toBeTruthy();
    expect(within(fail).getByText(/headlamp aim too high/)).toBeTruthy();
    expect(within(fail).getAllByText('Major')).toHaveLength(2);
    const latest = screen.getByTestId('mot-2026-03-14-PASSED');
    expect(within(latest).getByText('74,000 mi · valid until 13 Mar 2027')).toBeTruthy();
    expect(within(latest).getAllByText('Advisory')).toHaveLength(3);
  });
});
