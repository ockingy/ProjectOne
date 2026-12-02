/**
 * The DataSource contract. Every implementation (demoSource now, supabaseSource in Stage 9)
 * runs this same suite against the same demo fixtures, so they cannot drift apart.
 *
 * `makeSource` must return a fresh source holding the demo garage, with "today" = 2 Dec 2026.
 */
import { DataError, type DataSource } from './DataSource';

export const CONTRACT_TODAY = '2026-12-02';

async function rejection(promise: Promise<unknown>): Promise<DataError> {
  try {
    await promise;
  } catch (e) {
    if (e instanceof DataError) return e;
    throw e;
  }
  throw new Error('Expected a DataError, but the call succeeded');
}

export function describeDataSourceContract(name: string, makeSource: () => Promise<DataSource>) {
  describe(`DataSource contract: ${name}`, () => {
    let ds: DataSource;
    const astraId = async () => (await ds.getCars()).find((c) => c.reg === 'ET14 UNJ')!.id;

    beforeEach(async () => {
      ds = await makeSource();
    });

    it('lists the main car first, then by next MOT date', async () => {
      const cars = await ds.getCars();
      expect(cars.map((c) => [c.reg, c.isMain])).toEqual([
        ['ET14 UNJ', true],
        ['LB66 XKD', false], // expired 20 Oct 2026
        ['YH66 RVO', false], // due 20 Dec 2026
      ]);
    });

    it('holds the Astra details, mileage dated by its latest reading, floor from the MOT', async () => {
      const car = await ds.getCar(await astraId());
      expect(car).toMatchObject({
        make: 'Vauxhall',
        model: 'Astra GTC',
        engine: '1.6 Turbo',
        colour: 'Red',
        fuel: 'Petrol',
        motExpiry: '2027-03-13',
        mileage: 77690, // the latest fill-up, 24 Nov 2026
        mileageAsOf: '2026-11-24',
        mileageSource: 'user',
        motFloor: 74000,
        motFloorDate: '2026-03-14',
      });
    });

    it('looks up a reg however it is typed', async () => {
      const found = await ds.lookupCar(' et14unj ');
      expect(found).toMatchObject({ reg: 'ET14 UNJ', make: 'Vauxhall', alreadyInGarage: true });
    });

    it('refuses to add a car that is already in the garage', async () => {
      expect((await rejection(ds.addCar('ET14 UNJ'))).code).toBe('already_in_garage');
    });

    it('rejects mileage below the MOT floor and accepts it at or above, dated today', async () => {
      const id = await astraId();
      const low = await rejection(ds.updateMileage(id, 60000));
      expect(low.code).toBe('mileage_rejected');
      expect(low.message).toBe(
        "Mileage can't be lower than the MOT reading of 74,000 (14 Mar 2026).",
      );
      const car = await ds.updateMileage(id, 75000);
      expect(car).toMatchObject({
        mileage: 75000,
        mileageAsOf: CONTRACT_TODAY,
        mileageSource: 'user',
      });
      expect((await ds.getCar(id))?.mileage).toBe(75000);
    });

    it('lets the floor be overridden once', async () => {
      const id = await astraId();
      await ds.updateMileage(id, 47000, { overrideFloor: true });
      expect((await ds.getCar(id))?.mileage).toBe(47000);
      expect((await rejection(ds.updateMileage(id, 40000, { overrideFloor: true }))).code).toBe(
        'mileage_rejected',
      );
    });

    it('moves a starred car to the top', async () => {
      const golf = (await ds.getCars()).find((c) => c.reg === 'YH66 RVO')!;
      await ds.setMainCar(golf.id);
      const cars = await ds.getCars();
      expect(cars.map((c) => c.reg)).toEqual(['YH66 RVO', 'LB66 XKD', 'ET14 UNJ']);
      expect(cars.filter((c) => c.isMain)).toHaveLength(1);
    });

    it('returns MOT history newest first', async () => {
      const history = await ds.getMotHistory(await astraId());
      expect(history).toHaveLength(11);
      expect(history[0].testDate).toBe('2026-03-14');
      expect(history.filter((t) => t.result === 'FAILED')).toHaveLength(1);
    });

    it('turns the latest advisories into to-dos due 14 days before MOT expiry', async () => {
      const todos = await ds.getTodos(await astraId());
      expect(todos.map((t) => [t.partCode, t.dueBy, t.status])).toEqual([
        ['brake_disc_front', '2027-02-27', 'open'],
        ['tyre', '2027-02-27', 'open'],
        ['wiper_blade', '2027-02-27', 'open'],
      ]);
    });

    it('ticks and unticks a to-do', async () => {
      const id = await astraId();
      const [first] = await ds.getTodos(id);
      await ds.setTodoDone(first.id, true);
      expect((await ds.getTodos(id))[0].status).toBe('done');
      await ds.setTodoDone(first.id, false);
      expect((await ds.getTodos(id))[0].status).toBe('open');
    });

    it('logging a job ticks the matching to-do and adds a cost', async () => {
      const id = await astraId();
      const job = await ds.logJob({
        carId: id,
        title: 'Front brake discs',
        partCode: 'brake_disc_front',
        doneOn: CONTRACT_TODAY,
        mileage: 74500,
        cost: 84.5,
        bySelf: true,
      });
      const todos = await ds.getTodos(id);
      expect(todos.find((t) => t.partCode === 'brake_disc_front')).toMatchObject({
        status: 'done',
        jobId: job.id,
      });
      expect(todos.filter((t) => t.status === 'open')).toHaveLength(2);
      expect((await ds.getJobs(id))[0].id).toBe(job.id);
      expect((await ds.getCosts(id))[0]).toMatchObject({ amount: 84.5, jobId: job.id });
    });

    it('a job or fill-up with higher mileage raises the car mileage, dated by the entry', async () => {
      const id = await astraId();
      await ds.logJob({
        carId: id,
        title: 'Wipers',
        partCode: 'wiper_blade',
        doneOn: '2026-12-01',
        mileage: 78000,
        cost: 12,
        bySelf: true,
      });
      expect(await ds.getCar(id)).toMatchObject({ mileage: 78000, mileageAsOf: '2026-12-01' });
      await ds.addCost({
        carId: id,
        kind: 'fuel',
        date: CONTRACT_TODAY,
        amount: 50,
        label: 'Fuel',
        litres: 33,
        mileage: 76000, // lower: ignored
      });
      expect(await ds.getCar(id)).toMatchObject({ mileage: 78000, mileageAsOf: '2026-12-01' });
      await ds.addCost({
        carId: id,
        kind: 'fuel',
        date: CONTRACT_TODAY,
        amount: 50,
        label: 'Fuel',
        litres: 33,
        mileage: 78400,
      });
      expect(await ds.getCar(id)).toMatchObject({
        mileage: 78400,
        mileageAsOf: CONTRACT_TODAY,
        mileageSource: 'user',
        motFloor: 74000,
      });
    });

    it('rejects a job or fill-up with mileage below the MOT floor', async () => {
      const id = await astraId();
      const job = rejection(
        ds.logJob({
          carId: id,
          title: 'Wipers',
          partCode: 'wiper_blade',
          doneOn: CONTRACT_TODAY,
          mileage: 70000,
          cost: 12,
          bySelf: true,
        }),
      );
      expect((await job).code).toBe('mileage_rejected');
      const fuel = rejection(
        ds.addCost({
          carId: id,
          kind: 'fuel',
          date: CONTRACT_TODAY,
          amount: 50,
          label: 'Fuel',
          litres: 33,
          mileage: 1,
        }),
      );
      expect((await fuel).code).toBe('mileage_rejected');
    });

    it('adds a fuel fill-up at the top of the costs list', async () => {
      const id = await astraId();
      await ds.addCost({
        carId: id,
        kind: 'fuel',
        date: CONTRACT_TODAY,
        amount: 50.25,
        label: 'Fuel',
        litres: 33.5,
        mileage: 78100,
      });
      expect((await ds.getCosts(id))[0]).toMatchObject({ amount: 50.25, litres: 33.5 });
    });

    it('forecasts for the car band, biggest share first, hiding small samples', async () => {
      const forecast = await ds.getForecast(await astraId());
      expect(forecast.bandStart).toBe(70000);
      expect(forecast.rows.map((r) => r.partCode)).toEqual([
        'suspension_arm_front',
        'water_pump',
        'brake_disc_rear',
        'top_mount',
        'anti_roll_bar_link',
        'exhaust',
      ]);
      expect(forecast.rows[0]).toMatchObject({ label: 'Front suspension arm', sampleSize: 1840 });
    });

    it('lists guides for this car and generic guides only', async () => {
      const guides = await ds.getGuides(await astraId());
      const ids = guides.map((g) => g.id);
      expect(ids).toContain('g-astra-front-discs');
      expect(ids).toContain('g-tyre-tread');
      expect(ids).not.toContain('g-fiesta-drop-link');
      expect(await ds.getGuide('g-astra-front-discs')).toMatchObject({ difficulty: 'Medium' });
    });

    it('has 30 parts', async () => {
      expect(await ds.getParts()).toHaveLength(30);
    });

    it('exports data as JSON including the cars', async () => {
      const exported = JSON.parse(await ds.exportData());
      expect(exported.cars.map((c: { reg: string }) => c.reg)).toContain('ET14 UNJ');
    });

    it('after deleting the account the garage is empty and the next car becomes main', async () => {
      await ds.deleteAccount();
      expect(await ds.getCars()).toEqual([]);
      const added = await ds.addCar('et14unj');
      expect(added).toMatchObject({ reg: 'ET14 UNJ', isMain: true, mileage: 74000 });
      expect(await ds.getTodos(added.id)).toHaveLength(3);
    });
  });
}
