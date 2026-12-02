import { CONTRACT_TODAY, describeDataSourceContract } from './contract';
import { DataError } from './DataSource';
import { DEMO_UNKNOWN_REG_MESSAGE, createDemoSource, memoryStore } from './demoSource';

const today = () => CONTRACT_TODAY;

describeDataSourceContract('demoSource', async () =>
  createDemoSource({ store: memoryStore(), today }),
);

describe('demoSource only', () => {
  it('explains demo mode for any other reg', async () => {
    const ds = createDemoSource({ store: memoryStore(), today });
    await expect(ds.lookupCar('AB12 CDE')).rejects.toEqual(
      new DataError('demo_unknown_reg', DEMO_UNKNOWN_REG_MESSAGE),
    );
    expect(DEMO_UNKNOWN_REG_MESSAGE).toBe(
      'Demo mode has three cars. Switch to live mode for real lookups.',
    );
  });

  it('marks forecasts as demo data', async () => {
    const ds = createDemoSource({ store: memoryStore(), today });
    const [astra] = await ds.getCars();
    expect((await ds.getForecast(astra.id)).isDemo).toBe(true);
  });

  it('keeps changes in storage across restarts, and reset puts the demo back', async () => {
    const store = memoryStore();
    const first = createDemoSource({ store, today });
    const [astra] = await first.getCars();
    await first.updateMileage(astra.id, 80000);

    const second = createDemoSource({ store, today });
    expect((await second.getCar(astra.id))?.mileage).toBe(80000);

    await second.resetDemoData();
    const third = createDemoSource({ store, today });
    const [astraAgain] = await third.getCars();
    expect(astraAgain).toMatchObject({ reg: 'ET14 UNJ', mileage: 74000 });
  });

  it('a failed write leaves stored data unchanged', async () => {
    const ds = createDemoSource({ store: memoryStore(), today });
    const [astra] = await ds.getCars();
    await expect(ds.updateMileage(astra.id, 1)).rejects.toBeInstanceOf(DataError);
    expect((await ds.getCar(astra.id))?.mileage).toBe(74000);
  });
});
