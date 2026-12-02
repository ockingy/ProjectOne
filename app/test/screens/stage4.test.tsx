import { fireEvent, renderRouter, screen, waitFor, within } from 'expo-router/testing-library';

import { freshDemo, routes } from '../setup';

describe('Log a job', () => {
  it('logging the brake discs from the guide closes the to-do and updates costs', async () => {
    const ds = freshDemo();
    const [astra] = await ds.getCars();
    await renderRouter(routes, { initialUrl: `/guide/g-astra-front-discs?carId=${astra.id}` });
    await fireEvent.press(await screen.findByTestId('log-this-job'));

    expect(await screen.findByTestId('log-job-screen')).toBeTruthy();
    expect(screen.getByTestId('job-title').props.value).toBe('Front brake discs');
    expect(screen.getByTestId('job-part-brake_disc_front').props.accessibilityState).toMatchObject({
      checked: true,
    });
    expect(screen.getByTestId('job-date').props.value).toBe('02/12/2026');
    await fireEvent.changeText(screen.getByTestId('job-cost'), '84.50');
    await fireEvent.changeText(screen.getByTestId('job-mileage'), '74500');
    await fireEvent.press(screen.getByTestId('save-job'));

    // Back on the garage: the brake disc advisory is ticked.
    await screen.findByTestId('garage-screen');
    await waitFor(() =>
      expect(
        screen.getByTestId('todo-check-brake_disc_front').props.accessibilityState,
      ).toMatchObject({ checked: true }),
    );
    expect(screen.getByTestId('todo-check-tyre').props.accessibilityState).toMatchObject({
      checked: false,
    });

    // The Costs tab shows it this month.
    await fireEvent.press(screen.getByTestId('tab-costs'));
    expect(await screen.findByTestId('month-total')).toHaveTextContent('£84.50');
    expect(screen.getByText('Front brake discs')).toBeTruthy();
  });

  it('shows the job on the Jobs tab', async () => {
    const ds = freshDemo();
    const [astra] = await ds.getCars();
    await ds.logJob({
      carId: astra.id,
      title: 'Wiper blades',
      partCode: 'wiper_blade',
      doneOn: '2026-12-01',
      mileage: null,
      cost: 18,
      bySelf: true,
    });
    await renderRouter(routes, { initialUrl: '/jobs' });
    const list = await screen.findByTestId('jobs-screen');
    expect(within(list).getByText('Wiper blades')).toBeTruthy();
    expect(within(list).getByText('1 Dec 2026 · Did it myself')).toBeTruthy();
  });

  it('validates the form and rejects mileage below the MOT reading', async () => {
    freshDemo();
    await renderRouter(routes, { initialUrl: '/log-job' });
    await fireEvent.press(await screen.findByTestId('save-job'));
    expect(screen.getByText('Enter what the job was.')).toBeTruthy();
    expect(screen.getByText('Enter the cost in pounds, like 84.50.')).toBeTruthy();

    await fireEvent.changeText(screen.getByTestId('job-title'), 'Wipers');
    await fireEvent.changeText(screen.getByTestId('job-cost'), '12');
    await fireEvent.changeText(screen.getByTestId('job-date'), '31/12/2099');
    await fireEvent.press(screen.getByTestId('save-job'));
    expect(screen.getByText("The date can't be in the future.")).toBeTruthy();

    await fireEvent.changeText(screen.getByTestId('job-date'), '01/12/2026');
    await fireEvent.changeText(screen.getByTestId('job-mileage'), '70000');
    await fireEvent.press(screen.getByTestId('save-job'));
    expect(
      await screen.findByText(
        "Mileage can't be lower than the MOT reading of 74,000 (14 Mar 2026).",
      ),
    ).toBeTruthy();
  });
});

describe('Running costs', () => {
  it('adding a fuel fill-up changes cost per mile', async () => {
    freshDemo();
    await renderRouter(routes, { initialUrl: '/costs' });
    const before = (await screen.findByTestId('cost-per-mile')).props.children;
    expect(screen.getByTestId('cost-per-mile')).toHaveTextContent('24.7p per mile');

    await fireEvent.press(screen.getByTestId('add-fuel-button'));
    await fireEvent.changeText(await screen.findByTestId('fuel-litres'), '33.5');
    await fireEvent.changeText(screen.getByTestId('fuel-amount'), '50.25');
    await fireEvent.changeText(screen.getByTestId('fuel-mileage'), '78400');
    await fireEvent.press(screen.getByTestId('save-fuel'));

    await waitFor(() =>
      expect(screen.getByTestId('cost-per-mile').props.children).not.toEqual(before),
    );
    expect(screen.getByTestId('month-total')).toHaveTextContent('£50.25');
    expect(screen.getByText('Fuel, 33.5 L')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('tab-garage'));
    expect(await screen.findByText('78,400 mi')).toBeTruthy();
  });

  it('filters the list', async () => {
    freshDemo();
    await renderRouter(routes, { initialUrl: '/costs' });
    await screen.findByTestId('cost-per-mile');
    expect(screen.getByText('Insurance renewal')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('cost-filter-fuel'));
    expect(screen.queryByText('Insurance renewal')).toBeNull();
  });
});
