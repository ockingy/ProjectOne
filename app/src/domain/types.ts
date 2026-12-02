/** Dates are ISO calendar dates, "YYYY-MM-DD", in UK local time. */
export type IsoDate = string;

export type Plan = 'free' | 'pro' | 'family';

export type MileageSource = 'mot' | 'user';

export type FuelType = 'Petrol' | 'Diesel' | 'Hybrid' | 'Electric' | 'Other';

export interface Car {
  id: string;
  reg: string; // display form, e.g. "ET14 UNJ"
  make: string;
  model: string;
  generation: string | null;
  engine: string;
  fuel: FuelType;
  colour: string;
  firstRegistered: IsoDate;
  motExpiry: IsoDate | null;
  taxDue: IsoDate | null;
  mileage: number | null;
  mileageAsOf: IsoDate | null;
  mileageSource: MileageSource | null;
  motFloor: number | null;
  motFloorDate: IsoDate | null;
  floorOverrideUsed: boolean;
  isMain: boolean;
}

export type DefectType = 'DANGEROUS' | 'MAJOR' | 'MINOR' | 'ADVISORY' | 'PRS';

export interface MotDefect {
  id: string;
  type: DefectType;
  text: string;
  partCode: string | null;
}

export type OdometerUnit = 'MI' | 'KM';
export type OdometerResultType = 'READ' | 'UNREADABLE' | 'NO_ODOMETER';

export interface MotTest {
  id: string;
  testDate: IsoDate;
  result: 'PASSED' | 'FAILED';
  expiryDate: IsoDate | null;
  odometerValue: number | null;
  odometerUnit: OdometerUnit | null;
  odometerResultType: OdometerResultType;
  defects: MotDefect[];
}

export interface Todo {
  id: string;
  carId: string;
  defectId: string | null;
  partCode: string | null;
  text: string;
  dueBy: IsoDate;
  status: 'open' | 'done';
  jobId: string | null;
}

export interface Job {
  id: string;
  carId: string;
  partCode: string | null;
  title: string;
  doneOn: IsoDate;
  mileage: number | null;
  cost: number; // pounds
  bySelf: boolean;
}

export type CostKind = 'fuel' | 'repair' | 'service' | 'tax' | 'insurance' | 'other';

export interface Cost {
  id: string;
  carId: string;
  kind: CostKind;
  date: IsoDate;
  amount: number; // pounds
  label: string;
  litres: number | null;
  mileage: number | null;
  jobId: string | null;
}

export interface Part {
  code: string;
  label: string;
  searchTerm: string;
}

export interface Guide {
  id: string;
  partCode: string;
  title: string;
  make: string | null; // null = applies to any car
  model: string | null;
  generation: string | null;
  difficulty: 'Easy' | 'Medium' | 'Hard';
  minutes: number;
  tools: string[];
  url: string;
  reviewedOn: IsoDate;
}

export interface ForecastRow {
  make: string;
  model: string;
  engine: string;
  bandStart: number; // 10,000-mile band, e.g. 70000 for 70,000–79,999
  partCode: string;
  pct: number; // 0–100, share of tests with a fail or advisory for this part
  typicalFrom: number;
  typicalTo: number;
  sampleSize: number;
}
