import { hasFeature } from '../domain/features';
import { forecastForCar, bandStart } from '../domain/forecast';
import { displayReg, normaliseReg } from '../domain/format';
import { sortGarage } from '../domain/garage';
import {
  applyEntryMileage,
  applyMotHistory,
  overrideFloor,
  setManualMileage,
} from '../domain/mileage';
import { advisoriesToTodos, closeTodosForJob, latestTest } from '../domain/todos';
import type { Car, Cost, IsoDate, Job, MotTest, Todo } from '../domain/types';
import {
  DEMO_FORECASTS,
  DEMO_GARAGE_ORDER,
  DEMO_GUIDES,
  DEMO_PARTS,
  DEMO_VEHICLES,
  demoJobsAndCosts,
  type DemoVehicle,
} from '../fixtures/demo';
import {
  DataError,
  type CarLookup,
  type DataSource,
  type Forecast,
  type NewCost,
  type NewJob,
} from './DataSource';

/** Minimal async key-value store; AsyncStorage satisfies it. */
export interface KeyValueStore {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}

export function memoryStore(): KeyValueStore {
  const map = new Map<string, string>();
  return {
    getItem: async (k) => map.get(k) ?? null,
    setItem: async (k, v) => void map.set(k, v),
    removeItem: async (k) => void map.delete(k),
  };
}

const STORAGE_KEY = 'carcare.demo.v1';

interface DemoDb {
  version: 1;
  seq: number;
  cars: Car[];
  motTests: Record<string, MotTest[]>;
  todos: Todo[];
  jobs: Job[];
  costs: Cost[];
}

export const DEMO_UNKNOWN_REG_MESSAGE =
  'Demo mode has three cars. Switch to live mode for real lookups.';

function emptyDb(): DemoDb {
  return { version: 1, seq: 0, cars: [], motTests: {}, todos: [], jobs: [], costs: [] };
}

function nextId(db: DemoDb, prefix: string): string {
  db.seq += 1;
  return `${prefix}-${db.seq}`;
}

function motExpiryOf(tests: MotTest[]): IsoDate | null {
  return latestTest(tests)?.expiryDate ?? null;
}

function buildCar(db: DemoDb, v: DemoVehicle, today: IsoDate): Car {
  const id = nextId(db, 'car');
  const motExpiry = motExpiryOf(v.tests);
  const mileage = applyMotHistory(
    {
      mileage: null,
      mileageAsOf: null,
      mileageSource: null,
      motFloor: null,
      motFloorDate: null,
      floorOverrideUsed: false,
    },
    v.tests,
  );
  const car: Car = {
    id,
    reg: v.reg,
    make: v.make,
    model: v.model,
    generation: v.generation,
    engine: v.engine,
    fuel: v.fuel,
    colour: v.colour,
    firstRegistered: v.firstRegistered,
    motExpiry,
    taxDue: v.taxDue,
    ...mileage,
    isMain: db.cars.length === 0,
  };
  db.cars.push(car);
  db.motTests[id] = v.tests;
  db.todos.push(...advisoriesToTodos(id, v.tests, motExpiry, today));
  return car;
}

function seedDb(today: IsoDate): DemoDb {
  const db = emptyDb();
  const idByReg: Record<string, string> = {};
  for (const reg of DEMO_GARAGE_ORDER) {
    idByReg[reg] = buildCar(db, DEMO_VEHICLES[reg], today).id;
  }
  const { jobs, costs } = demoJobsAndCosts(idByReg);
  db.jobs = jobs;
  db.costs = costs;
  // Seeded entries count as readings too, oldest first.
  for (const c of [...costs].sort((a, b) => a.date.localeCompare(b.date))) {
    const car = db.cars.find((x) => x.id === c.carId)!;
    Object.assign(car, applyEntryMileage(car, c.mileage, c.date));
  }
  return db;
}

function byDateDesc<T>(key: (x: T) => string) {
  return (a: T, b: T) => key(b).localeCompare(key(a));
}

export function createDemoSource(options: {
  store: KeyValueStore;
  today: () => IsoDate;
}): DataSource {
  const { store, today } = options;
  let cache: DemoDb | null = null;

  async function load(): Promise<DemoDb> {
    if (cache) return cache;
    const raw = await store.getItem(STORAGE_KEY);
    cache = raw ? (JSON.parse(raw) as DemoDb) : seedDb(today());
    if (!raw) await save(cache);
    return cache;
  }

  async function save(db: DemoDb): Promise<void> {
    cache = db;
    await store.setItem(STORAGE_KEY, JSON.stringify(db));
  }

  async function mutate<T>(fn: (db: DemoDb) => T): Promise<T> {
    const db = JSON.parse(JSON.stringify(await load())) as DemoDb;
    const result = fn(db);
    await save(db);
    return result;
  }

  function findCar(db: DemoDb, carId: string): Car {
    const car = db.cars.find((c) => c.id === carId);
    if (!car) throw new DataError('not_found', 'That car is not in your garage.');
    return car;
  }

  function checkEntryMileage(car: Car, mileage: number | null): void {
    if (mileage === null) return;
    const check = setManualMileage(car, mileage, today());
    if (!check.ok) throw new DataError('mileage_rejected', check.error);
  }

  function checkAmount(amount: number): void {
    if (!Number.isFinite(amount) || amount < 0) {
      throw new DataError('invalid_input', 'Enter an amount in pounds.');
    }
  }

  return {
    mode: 'demo',

    async getProfile() {
      return { plan: 'pro', email: null };
    },

    async getCars() {
      return sortGarage((await load()).cars);
    },

    async getCar(carId) {
      return (await load()).cars.find((c) => c.id === carId) ?? null;
    },

    async lookupCar(input): Promise<CarLookup> {
      const reg = normaliseReg(input);
      if (reg.length < 2 || reg.length > 8) {
        throw new DataError('invalid_reg', 'Enter a UK registration, like ET14 UNJ.');
      }
      const v = DEMO_VEHICLES[reg];
      if (!v) throw new DataError('demo_unknown_reg', DEMO_UNKNOWN_REG_MESSAGE);
      const db = await load();
      const mileage = applyMotHistory(
        {
          mileage: null,
          mileageAsOf: null,
          mileageSource: null,
          motFloor: null,
          motFloorDate: null,
          floorOverrideUsed: false,
        },
        v.tests,
      );
      return {
        reg: v.reg,
        make: v.make,
        model: v.model,
        engine: v.engine,
        fuel: v.fuel,
        colour: v.colour,
        firstRegistered: v.firstRegistered,
        motExpiry: motExpiryOf(v.tests),
        taxDue: v.taxDue,
        mileage: mileage.mileage,
        mileageAsOf: mileage.mileageAsOf,
        alreadyInGarage: db.cars.some((c) => normaliseReg(c.reg) === reg),
      };
    },

    async addCar(input) {
      const reg = normaliseReg(input);
      const v = DEMO_VEHICLES[reg];
      if (!v) throw new DataError('demo_unknown_reg', DEMO_UNKNOWN_REG_MESSAGE);
      return mutate((db) => {
        if (db.cars.some((c) => normaliseReg(c.reg) === reg)) {
          throw new DataError('already_in_garage', `${displayReg(reg)} is already in your garage.`);
        }
        if (db.cars.length >= 1 && !hasFeature('unlimitedCars')) {
          throw new DataError('feature_locked', 'Adding more cars is not available.');
        }
        return buildCar(db, v, today());
      });
    },

    async setMainCar(carId) {
      await mutate((db) => {
        findCar(db, carId);
        db.cars = db.cars.map((c) => ({ ...c, isMain: c.id === carId }));
      });
    },

    async updateMileage(carId, value, options) {
      return mutate((db) => {
        const car = findCar(db, carId);
        const result = options?.overrideFloor
          ? overrideFloor(car, value, today())
          : setManualMileage(car, value, today());
        if (!result.ok) throw new DataError('mileage_rejected', result.error);
        Object.assign(car, result.state);
        return { ...car };
      });
    },

    async getMotHistory(carId) {
      const db = await load();
      findCar(db, carId);
      return [...(db.motTests[carId] ?? [])].sort(
        (a, b) =>
          b.testDate.localeCompare(a.testDate) ||
          (a.result === b.result ? 0 : a.result === 'PASSED' ? -1 : 1),
      );
    },

    async getTodos(carId) {
      return (await load()).todos
        .filter((t) => t.carId === carId)
        .sort((a, b) => a.dueBy.localeCompare(b.dueBy) || a.id.localeCompare(b.id));
    },

    async setTodoDone(todoId, done) {
      await mutate((db) => {
        const todo = db.todos.find((t) => t.id === todoId);
        if (!todo) throw new DataError('not_found', 'That to-do no longer exists.');
        todo.status = done ? 'done' : 'open';
        if (!done) todo.jobId = null;
      });
    },

    async logJob(input: NewJob) {
      return mutate((db) => {
        const car = findCar(db, input.carId);
        if (!input.title.trim()) throw new DataError('invalid_input', 'Enter what the job was.');
        checkAmount(input.cost);
        checkEntryMileage(car, input.mileage);
        const job: Job = { id: nextId(db, 'job'), ...input, title: input.title.trim() };
        db.jobs.push(job);
        db.costs.push({
          id: nextId(db, 'cost'),
          carId: job.carId,
          kind: 'repair',
          date: job.doneOn,
          amount: job.cost,
          label: job.title,
          litres: null,
          mileage: job.mileage,
          jobId: job.id,
        });
        db.todos = closeTodosForJob(db.todos, job);
        Object.assign(car, applyEntryMileage(car, job.mileage, job.doneOn));
        return job;
      });
    },

    async getJobs(carId) {
      return (await load()).jobs.filter((j) => j.carId === carId).sort(byDateDesc((j) => j.doneOn));
    },

    async addCost(input: NewCost) {
      return mutate((db) => {
        const car = findCar(db, input.carId);
        checkAmount(input.amount);
        checkEntryMileage(car, input.mileage);
        if (input.litres !== null && !(input.litres > 0)) {
          throw new DataError('invalid_input', 'Enter the litres you put in.');
        }
        const cost: Cost = { id: nextId(db, 'cost'), ...input, jobId: null };
        db.costs.push(cost);
        Object.assign(car, applyEntryMileage(car, cost.mileage, cost.date));
        return cost;
      });
    },

    async getCosts(carId) {
      return (await load()).costs.filter((c) => c.carId === carId).sort(byDateDesc((c) => c.date));
    },

    async getForecast(carId): Promise<Forecast> {
      if (!hasFeature('forecasts')) {
        throw new DataError('feature_locked', 'Forecasts are not available.');
      }
      const car = findCar(await load(), carId);
      const labels = new Map(DEMO_PARTS.map((p) => [p.code, p.label]));
      return {
        rows: forecastForCar(DEMO_FORECASTS, car).map((r) => ({
          ...r,
          label: labels.get(r.partCode) ?? r.partCode,
        })),
        bandStart: car.mileage === null ? null : bandStart(car.mileage),
        isDemo: true,
      };
    },

    async getGuides(carId) {
      const car = findCar(await load(), carId);
      return DEMO_GUIDES.filter(
        (g) =>
          g.make === null ||
          (g.make === car.make &&
            g.model === car.model &&
            (g.generation === null || g.generation === car.generation)),
      );
    },

    async getGuide(guideId) {
      return DEMO_GUIDES.find((g) => g.id === guideId) ?? null;
    },

    async getParts() {
      return DEMO_PARTS;
    },

    async exportData() {
      const db = await load();
      return JSON.stringify(
        {
          exportedOn: today(),
          mode: 'demo',
          cars: db.cars,
          motTests: db.motTests,
          todos: db.todos,
          jobs: db.jobs,
          costs: db.costs,
        },
        null,
        2,
      );
    },

    async deleteAccount() {
      await save(emptyDb());
    },

    async resetDemoData() {
      await save(seedDb(today()));
    },
  };
}
