import { fireEvent, renderRouter, screen, waitFor, within } from 'expo-router/testing-library';

import { freshDemo, routes } from '../setup';

describe('Garage', () => {
  it('shows ET14 UNJ first as the main car with an MOT countdown', async () => {
    freshDemo();
    await renderRouter(routes, { initialUrl: '/' });
    const main = await screen.findByTestId('garage-car-ET14 UNJ');
    expect(within(main).getByText('Vauxhall Astra GTC')).toBeTruthy();
    expect(within(main).getByText('MOT in 101 days')).toBeTruthy();
    expect(screen.getByTestId('main-car-tag')).toBeTruthy();
  });

  it('lists the other cars by next MOT date', async () => {
    freshDemo();
    await renderRouter(routes, { initialUrl: '/' });
    await screen.findByTestId('garage-car-ET14 UNJ');
    const ids = screen.getAllByTestId(/^garage-car-/).map((el) => el.props.testID as string);
    expect(ids).toEqual(['garage-car-ET14 UNJ', 'garage-car-LB66 XKD', 'garage-car-YH66 RVO']);
    expect(screen.getByText('MOT expired 43 days ago')).toBeTruthy();
    expect(screen.getByText('MOT in 18 days')).toBeTruthy();
  });

  it('starring another car moves it to the top', async () => {
    freshDemo();
    await renderRouter(routes, { initialUrl: '/' });
    await fireEvent.press(await screen.findByTestId('star-YH66 RVO'));
    const order = () =>
      screen.getAllByTestId(/^garage-car-/).map((el) => el.props.testID as string);
    await waitFor(() =>
      expect(order()).toEqual([
        'garage-car-YH66 RVO',
        'garage-car-LB66 XKD',
        'garage-car-ET14 UNJ',
      ]),
    );
  });

  it('shows the three advisories as to-dos and ticks one off', async () => {
    freshDemo();
    await renderRouter(routes, { initialUrl: '/' });
    const list = await screen.findByTestId('todo-list');
    expect(within(list).getAllByText('Advisory · do by 27 Feb')).toHaveLength(3);
    const check = screen.getByTestId('todo-check-wiper_blade');
    expect(check.props.accessibilityState).toMatchObject({ checked: false });
    await fireEvent.press(check);
    expect(await within(list).findByText('Done')).toBeTruthy();
    expect(screen.getByTestId('todo-check-wiper_blade').props.accessibilityState).toMatchObject({
      checked: true,
    });
  });

  it('shows an empty garage with an add button', async () => {
    const ds = freshDemo();
    await ds.deleteAccount();
    await renderRouter(routes, { initialUrl: '/' });
    expect(await screen.findByText('Your garage is empty')).toBeTruthy();
  });
});
