import type {
  Car,
  Cost,
  CostKind,
  ForecastRow,
  FuelType,
  Guide,
  IsoDate,
  Job,
  MotTest,
  Part,
  Plan,
  Todo,
} from '../domain/types';

/** The only way screens reach data. Implemented by demoSource and (later) supabaseSource. */
export interface DataSource {
  readonly mode: 'demo' | 'live';

  getProfile(): Promise<Profile>;

  /** Garage order: main car first, then by next MOT date. */
  getCars(): Promise<Car[]>;
  getCar(carId: string): Promise<Car | null>;
  /** Looks a reg up without saving it. Throws DataError('not_found' | 'demo_unknown_reg'). */
  lookupCar(reg: string): Promise<CarLookup>;
  /** Adds a looked-up car. The first car added becomes the main car. */
  addCar(reg: string): Promise<Car>;
  setMainCar(carId: string): Promise<void>;
  /** Manual mileage. Throws DataError('mileage_rejected') below the MOT floor. */
  updateMileage(carId: string, value: number, options?: { overrideFloor?: boolean }): Promise<Car>;

  /** Newest first. */
  getMotHistory(carId: string): Promise<MotTest[]>;
  getTodos(carId: string): Promise<Todo[]>;
  setTodoDone(todoId: string, done: boolean): Promise<void>;

  /** Saves the job and a matching cost entry, and ticks open to-dos for the same part. */
  logJob(input: NewJob): Promise<Job>;
  /** Newest first. */
  getJobs(carId: string): Promise<Job[]>;
  addCost(input: NewCost): Promise<Cost>;
  /** Newest first. */
  getCosts(carId: string): Promise<Cost[]>;

  getForecast(carId: string): Promise<Forecast>;
  /** Guides for this car's make, model and generation, plus generic guides. */
  getGuides(carId: string): Promise<Guide[]>;
  getGuide(guideId: string): Promise<Guide | null>;
  getParts(): Promise<Part[]>;

  /** JSON export of everything stored for this user. */
  exportData(): Promise<string>;
  /** Deletes the account and all its data. In demo mode this empties the garage. */
  deleteAccount(): Promise<void>;
  /** Demo only: put the bundled demo data back. */
  resetDemoData(): Promise<void>;
}

export interface Profile {
  plan: Plan;
  email: string | null;
}

export interface CarLookup {
  reg: string;
  make: string;
  model: string;
  engine: string;
  fuel: FuelType;
  colour: string;
  firstRegistered: IsoDate;
  motExpiry: IsoDate | null;
  taxDue: IsoDate | null;
  mileage: number | null;
  mileageAsOf: IsoDate | null;
  alreadyInGarage: boolean;
}

export interface NewJob {
  carId: string;
  title: string;
  partCode: string | null;
  doneOn: IsoDate;
  mileage: number | null;
  cost: number;
  bySelf: boolean;
}

export interface NewCost {
  carId: string;
  kind: CostKind;
  date: IsoDate;
  amount: number;
  label: string;
  litres: number | null;
  mileage: number | null;
}

export interface Forecast {
  rows: (ForecastRow & { label: string })[];
  bandStart: number | null;
  isDemo: boolean;
}

export type DataErrorCode =
  | 'not_found'
  | 'demo_unknown_reg'
  | 'already_in_garage'
  | 'invalid_reg'
  | 'mileage_rejected'
  | 'invalid_input'
  | 'feature_locked';

/** An error with a message that is safe to show the user as-is. */
export class DataError extends Error {
  constructor(
    readonly code: DataErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'DataError';
  }
}
