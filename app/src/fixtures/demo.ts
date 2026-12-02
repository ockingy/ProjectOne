/**
 * Demo data. Invented, and labelled as demo data in the app.
 * MOT histories are realistic in shape but are not the real records for these registrations.
 */
import { addDays } from '../domain/format';
import type {
  Cost,
  CostKind,
  DefectType,
  ForecastRow,
  FuelType,
  Guide,
  IsoDate,
  Job,
  MotTest,
  Part,
} from '../domain/types';

export interface DemoVehicle {
  reg: string;
  make: string;
  model: string;
  generation: string;
  engine: string;
  fuel: FuelType;
  colour: string;
  firstRegistered: IsoDate;
  taxDue: IsoDate;
  tests: MotTest[];
}

type DefectSpec = [DefectType, string, string | null];

function mot(
  reg: string,
  testDate: IsoDate,
  result: MotTest['result'],
  miles: number,
  defects: DefectSpec[] = [],
): MotTest {
  const id = `${reg}-${testDate}-${result}`;
  return {
    id,
    testDate,
    result,
    // An MOT pass runs for a year, ending the day before the anniversary.
    expiryDate: result === 'PASSED' ? addDays(addYear(testDate), -1) : null,
    odometerValue: miles,
    odometerUnit: 'MI',
    odometerResultType: 'READ',
    defects: defects.map(([type, text, partCode], i) => ({
      id: `${id}-d${i + 1}`,
      type,
      text,
      partCode,
    })),
  };
}

function addYear(date: IsoDate): IsoDate {
  return `${Number(date.slice(0, 4)) + 1}${date.slice(4)}`;
}

export const ASTRA_REG = 'ET14UNJ';
export const FIESTA_REG = 'LB66XKD';
export const GOLF_REG = 'YH66RVO';

export const DEMO_VEHICLES: Record<string, DemoVehicle> = {
  [ASTRA_REG]: {
    reg: 'ET14 UNJ',
    make: 'Vauxhall',
    model: 'Astra GTC',
    generation: 'J (2011–2018)',
    engine: '1.6 Turbo',
    fuel: 'Petrol',
    colour: 'Red',
    firstRegistered: '2014-03-28',
    taxDue: '2027-02-01',
    tests: [
      mot('ET14UNJ', '2017-03-20', 'PASSED', 21450),
      mot('ET14UNJ', '2018-03-15', 'PASSED', 29812, [
        ['ADVISORY', 'Nearside rear tyre worn close to legal limit (5.2.3 (e))', 'tyre'],
      ]),
      mot('ET14UNJ', '2019-03-12', 'FAILED', 37904, [
        ['MAJOR', 'Offside headlamp aim too high (4.1.2 (a) (i))', 'headlamp'],
        ['MAJOR', 'Nearside front coil spring fractured or broken (5.3.1 (b) (i))', 'coil_spring'],
      ]),
      mot('ET14UNJ', '2019-03-15', 'PASSED', 37931),
      mot('ET14UNJ', '2020-03-10', 'PASSED', 45120, [
        ['ADVISORY', 'Front brake pads wearing thin (1.1.13 (a) (ii))', 'brake_pad_front'],
      ]),
      mot('ET14UNJ', '2021-03-16', 'PASSED', 51276),
      mot('ET14UNJ', '2022-03-14', 'PASSED', 57604, [
        [
          'ADVISORY',
          'Nearside front anti-roll bar linkage ball joint has slight play (5.3.4 (a) (i))',
          'anti_roll_bar_link',
        ],
      ]),
      mot('ET14UNJ', '2023-03-13', 'PASSED', 63388),
      mot('ET14UNJ', '2024-03-12', 'PASSED', 68915, [
        ['ADVISORY', 'Oil leak, but not excessive (8.4.1 (a) (i))', 'oil_leak'],
      ]),
      mot('ET14UNJ', '2025-03-11', 'PASSED', 71502),
      mot('ET14UNJ', '2026-03-14', 'PASSED', 74000, [
        [
          'ADVISORY',
          'Front brake discs worn, pitted or scored, but not seriously weakened (1.1.14 (a) (ii))',
          'brake_disc_front',
        ],
        ['ADVISORY', 'Offside rear tyre worn close to legal limit (5.2.3 (e))', 'tyre'],
        ['ADVISORY', 'Nearside windscreen wiper blade worn (3.4 (b) (ii))', 'wiper_blade'],
      ]),
    ],
  },
  [FIESTA_REG]: {
    reg: 'LB66 XKD',
    make: 'Ford',
    model: 'Fiesta',
    generation: 'Mk7 (2008–2017)',
    engine: '1.0 EcoBoost',
    fuel: 'Petrol',
    colour: 'Blue',
    firstRegistered: '2016-10-24',
    taxDue: '2027-04-01',
    tests: [
      mot('LB66XKD', '2019-10-21', 'PASSED', 18210),
      mot('LB66XKD', '2020-10-20', 'PASSED', 24930),
      mot('LB66XKD', '2021-10-19', 'PASSED', 29105, [
        ['ADVISORY', 'Nearside front tyre worn close to legal limit (5.2.3 (e))', 'tyre'],
      ]),
      mot('LB66XKD', '2022-10-18', 'PASSED', 35640),
      mot('LB66XKD', '2023-10-17', 'PASSED', 42318),
      mot('LB66XKD', '2024-10-22', 'PASSED', 49820),
      mot('LB66XKD', '2025-10-21', 'PASSED', 58300, [
        [
          'ADVISORY',
          'Offside front anti-roll bar linkage dust cover deteriorated (5.3.4 (b))',
          'anti_roll_bar_link',
        ],
        ['MINOR', 'Exhaust has a minor leak of exhaust gases (6.1.2 (a))', 'exhaust'],
      ]),
    ],
  },
  [GOLF_REG]: {
    reg: 'YH66 RVO',
    make: 'Volkswagen',
    model: 'Golf',
    generation: 'Mk7 (2012–2020)',
    engine: '2.0 TDI',
    fuel: 'Diesel',
    colour: 'Grey',
    firstRegistered: '2016-12-21',
    taxDue: '2027-06-01',
    tests: [
      mot('YH66RVO', '2019-12-19', 'PASSED', 38140),
      mot('YH66RVO', '2020-12-18', 'PASSED', 52700),
      mot('YH66RVO', '2021-12-20', 'PASSED', 61920),
      mot('YH66RVO', '2022-12-19', 'PASSED', 72415, [
        ['ADVISORY', 'Front brake pads wearing thin (1.1.13 (a) (ii))', 'brake_pad_front'],
      ]),
      mot('YH66RVO', '2023-12-20', 'PASSED', 81006),
      mot('YH66RVO', '2024-12-19', 'PASSED', 88730),
      mot('YH66RVO', '2025-12-21', 'PASSED', 96400, [
        [
          'ADVISORY',
          'Rear brake discs worn, pitted or scored, but not seriously weakened (1.1.14 (a) (ii))',
          'brake_disc_rear',
        ],
        ['ADVISORY', 'Offside front tyre worn close to legal limit (5.2.3 (e))', 'tyre'],
      ]),
    ],
  },
};

/** Order the demo garage is built in. The first becomes the main car. */
export const DEMO_GARAGE_ORDER = [ASTRA_REG, FIESTA_REG, GOLF_REG];

export const DEMO_PARTS: Part[] = [
  ['brake_disc_front', 'Front brake discs', 'front brake discs'],
  ['brake_disc_rear', 'Rear brake discs', 'rear brake discs'],
  ['brake_pad_front', 'Front brake pads', 'front brake pads'],
  ['brake_pad_rear', 'Rear brake pads', 'rear brake pads'],
  ['brake_hose', 'Brake hose', 'brake hose'],
  ['handbrake', 'Handbrake cable', 'handbrake cable'],
  ['tyre', 'Tyre', 'tyres'],
  ['wiper_blade', 'Wiper blade', 'wiper blades'],
  ['headlamp', 'Headlamp', 'headlamp'],
  ['bulb', 'Headlamp bulb', 'headlight bulb'],
  ['suspension_arm_front', 'Front suspension arm', 'front wishbone'],
  ['anti_roll_bar_link', 'Anti-roll bar link', 'anti roll bar link'],
  ['shock_absorber', 'Shock absorber', 'shock absorber'],
  ['coil_spring', 'Coil spring', 'coil spring'],
  ['top_mount', 'Suspension top mount', 'suspension top mount'],
  ['track_rod_end', 'Track rod end', 'track rod end'],
  ['steering_rack_gaiter', 'Steering rack gaiter', 'steering rack gaiter'],
  ['cv_boot', 'CV boot', 'cv boot'],
  ['drive_shaft', 'Drive shaft', 'drive shaft'],
  ['wheel_bearing', 'Wheel bearing', 'wheel bearing'],
  ['exhaust', 'Exhaust', 'exhaust'],
  ['catalytic_converter', 'Catalytic converter', 'catalytic converter'],
  ['oil_leak', 'Engine oil leak (gaskets and seals)', 'rocker cover gasket'],
  ['water_pump', 'Water pump', 'water pump'],
  ['battery', 'Battery', 'car battery'],
  ['windscreen', 'Windscreen', 'windscreen'],
  ['number_plate', 'Number plate', 'number plate'],
  ['seat_belt', 'Seat belt', 'seat belt'],
  ['horn', 'Horn', 'car horn'],
  ['mirror', 'Door mirror glass', 'door mirror glass'],
].map(([code, label, searchTerm]) => ({ code, label, searchTerm }));

// TODO: every guide URL is a placeholder. Replace with reviewed guides before release.
const ASTRA = { make: 'Vauxhall', model: 'Astra GTC', generation: 'J (2011–2018)' };
const ANY = { make: null, model: null, generation: null };
export const DEMO_GUIDES: Guide[] = [
  {
    id: 'g-astra-front-discs',
    partCode: 'brake_disc_front',
    title: 'Replace front brake discs and pads',
    ...ASTRA,
    difficulty: 'Medium',
    minutes: 120,
    tools: ['Jack', 'Axle stands', 'Socket set', 'Torque wrench'],
    url: 'https://example.com/guides/astra-j-front-brake-discs',
    reviewedOn: '2026-11-04',
  },
  {
    id: 'g-astra-front-pads',
    partCode: 'brake_pad_front',
    title: 'Replace front brake pads',
    ...ASTRA,
    difficulty: 'Easy',
    minutes: 60,
    tools: ['Jack', 'Axle stands', 'Socket set', 'Piston wind-back tool'],
    url: 'https://example.com/guides/astra-j-front-brake-pads',
    reviewedOn: '2026-11-04',
  },
  {
    id: 'g-astra-wishbone',
    partCode: 'suspension_arm_front',
    title: 'Replace a front suspension arm',
    ...ASTRA,
    difficulty: 'Hard',
    minutes: 150,
    tools: ['Jack', 'Axle stands', 'Breaker bar', 'Ball joint splitter', 'Torque wrench'],
    url: 'https://example.com/guides/astra-j-front-wishbone',
    reviewedOn: '2026-10-12',
  },
  {
    id: 'g-astra-water-pump',
    partCode: 'water_pump',
    title: 'Water pump: signs and replacement',
    ...ASTRA,
    difficulty: 'Hard',
    minutes: 240,
    tools: ['Socket set', 'Coolant drain tray', 'Torque wrench'],
    url: 'https://example.com/guides/astra-j-1-6t-water-pump',
    reviewedOn: '2026-09-30',
  },
  {
    id: 'g-astra-headlamp-bulb',
    partCode: 'bulb',
    title: 'Change a headlamp bulb',
    ...ASTRA,
    difficulty: 'Easy',
    minutes: 15,
    tools: ['None'],
    url: 'https://example.com/guides/astra-j-headlamp-bulb',
    reviewedOn: '2026-11-04',
  },
  {
    id: 'g-fiesta-drop-link',
    partCode: 'anti_roll_bar_link',
    title: 'Replace an anti-roll bar link',
    make: 'Ford',
    model: 'Fiesta',
    generation: 'Mk7 (2008–2017)',
    difficulty: 'Medium',
    minutes: 60,
    tools: ['Jack', 'Axle stands', 'Spanners', 'Torx bits'],
    url: 'https://example.com/guides/fiesta-mk7-anti-roll-bar-link',
    reviewedOn: '2026-08-21',
  },
  {
    id: 'g-golf-rear-discs',
    partCode: 'brake_disc_rear',
    title: 'Replace rear brake discs and pads',
    make: 'Volkswagen',
    model: 'Golf',
    generation: 'Mk7 (2012–2020)',
    difficulty: 'Medium',
    minutes: 120,
    tools: ['Jack', 'Axle stands', 'Socket set', 'Electronic handbrake service tool'],
    url: 'https://example.com/guides/golf-mk7-rear-brake-discs',
    reviewedOn: '2026-10-02',
  },
  {
    id: 'g-tyre-tread',
    partCode: 'tyre',
    title: 'Check tyre tread depth and buy tyres',
    ...ANY,
    difficulty: 'Easy',
    minutes: 10,
    tools: ['Tread depth gauge or a 20p coin'],
    url: 'https://example.com/guides/tyre-tread-depth',
    reviewedOn: '2026-11-15',
  },
  {
    id: 'g-wiper-blades',
    partCode: 'wiper_blade',
    title: 'Fit new wiper blades',
    ...ANY,
    difficulty: 'Easy',
    minutes: 10,
    tools: ['None'],
    url: 'https://example.com/guides/wiper-blades',
    reviewedOn: '2026-11-15',
  },
  {
    id: 'g-battery',
    partCode: 'battery',
    title: 'Test and replace the battery',
    ...ANY,
    difficulty: 'Easy',
    minutes: 30,
    tools: ['Multimeter', 'Spanners'],
    url: 'https://example.com/guides/car-battery',
    reviewedOn: '2026-07-19',
  },
];

function rows(
  car: Pick<ForecastRow, 'make' | 'model' | 'engine' | 'bandStart'>,
  specs: [string, number, number, number, number][],
): ForecastRow[] {
  return specs.map(([partCode, pct, typicalFrom, typicalTo, sampleSize]) => ({
    ...car,
    partCode,
    pct,
    typicalFrom,
    typicalTo,
    sampleSize,
  }));
}

/** Invented demo numbers. The app shows a "Demo data" tag next to them. */
export const DEMO_FORECASTS: ForecastRow[] = [
  ...rows({ make: 'Vauxhall', model: 'Astra GTC', engine: '1.6 Turbo', bandStart: 70000 }, [
    ['suspension_arm_front', 14, 70000, 90000, 1840],
    ['water_pump', 12, 80000, 100000, 1840],
    ['brake_disc_rear', 9, 60000, 80000, 1840],
    ['top_mount', 8, 70000, 90000, 1840],
    ['anti_roll_bar_link', 7, 60000, 80000, 1840],
    ['exhaust', 5, 70000, 100000, 1840],
    ['catalytic_converter', 3, 80000, 110000, 140], // hidden: too few tests
  ]),
  ...rows({ make: 'Vauxhall', model: 'Astra GTC', engine: '1.6 Turbo', bandStart: 80000 }, [
    ['water_pump', 15, 80000, 100000, 1210],
    ['suspension_arm_front', 13, 70000, 90000, 1210],
    ['shock_absorber', 9, 80000, 100000, 1210],
  ]),
  ...rows({ make: 'Ford', model: 'Fiesta', engine: '1.0 EcoBoost', bandStart: 50000 }, [
    ['anti_roll_bar_link', 16, 40000, 70000, 4210],
    ['coil_spring', 11, 50000, 70000, 4210],
    ['brake_disc_front', 8, 50000, 70000, 4210],
  ]),
  ...rows({ make: 'Volkswagen', model: 'Golf', engine: '2.0 TDI', bandStart: 90000 }, [
    ['brake_disc_rear', 15, 80000, 100000, 6830],
    ['suspension_arm_front', 10, 90000, 120000, 6830],
    ['cv_boot', 6, 90000, 120000, 6830],
  ]),
];

type JobSpec = [IsoDate, string, string | null, number, number | null, boolean, CostKind];
type CostSpec = [IsoDate, CostKind, string, number, number | null, number | null];

const JOBS: Record<string, JobSpec[]> = {
  [ASTRA_REG]: [
    ['2025-09-20', 'Front brake pads', 'brake_pad_front', 45.99, 72600, true, 'repair'],
    ['2026-03-14', 'MOT test', null, 54.85, 74000, false, 'service'],
    ['2026-03-20', 'Headlamp bulb', 'bulb', 12.99, 74050, true, 'repair'],
    ['2026-05-16', 'Oil and filter service', null, 119.0, 74700, false, 'service'],
    ['2026-09-05', 'Air filter', null, 14.49, 76300, true, 'service'],
  ],
  [FIESTA_REG]: [
    ['2025-10-21', 'MOT test', null, 54.85, 58300, false, 'service'],
    ['2026-02-12', 'Battery', 'battery', 89.99, 60100, false, 'repair'],
    ['2026-06-08', 'Oil and filter service', null, 99.0, 61900, false, 'service'],
  ],
  [GOLF_REG]: [
    ['2025-12-21', 'MOT test', null, 54.85, 96400, false, 'service'],
    ['2026-03-02', 'Front brake pads', 'brake_pad_front', 52.5, 98100, true, 'repair'],
    ['2026-06-03', 'Timing belt and water pump', 'water_pump', 389.0, 101200, false, 'repair'],
    ['2026-09-18', 'Oil and filter service', null, 129.0, 104800, false, 'service'],
  ],
};

const COSTS: Record<string, CostSpec[]> = {
  [ASTRA_REG]: [
    ['2025-12-18', 'fuel', 'Fuel', 46.1, 31.2, 73050],
    ['2026-02-01', 'tax', 'Vehicle tax', 195.0, null, null],
    ['2026-02-07', 'fuel', 'Fuel', 47.35, 32.0, 73610],
    ['2026-04-11', 'fuel', 'Fuel', 48.9, 32.6, 74420],
    ['2026-05-01', 'insurance', 'Insurance renewal', 412.0, null, null],
    ['2026-06-20', 'fuel', 'Fuel', 49.2, 32.4, 75280],
    ['2026-08-29', 'fuel', 'Fuel', 47.75, 31.6, 76150],
    ['2026-10-17', 'fuel', 'Fuel', 48.4, 32.3, 77010],
    ['2026-11-24', 'fuel', 'Fuel', 47.8, 32.1, 77690],
  ],
  [FIESTA_REG]: [
    ['2026-07-14', 'fuel', 'Fuel', 41.2, 28.4, 62600],
    ['2026-09-30', 'fuel', 'Fuel', 40.85, 28.0, 63700],
  ],
  [GOLF_REG]: [
    ['2026-10-05', 'fuel', 'Fuel', 62.4, 41.0, 105300],
    ['2026-11-12', 'fuel', 'Fuel', 61.1, 40.2, 106400],
  ],
};

export function demoJobsAndCosts(carIdByReg: Record<string, string>): {
  jobs: Job[];
  costs: Cost[];
} {
  const jobs: Job[] = [];
  const costs: Cost[] = [];
  for (const [reg, specs] of Object.entries(JOBS)) {
    const carId = carIdByReg[reg];
    specs.forEach(([doneOn, title, partCode, cost, mileage, bySelf, kind], i) => {
      const id = `seed-job-${reg}-${i + 1}`;
      jobs.push({ id, carId, partCode, title, doneOn, mileage, cost, bySelf });
      costs.push({
        id: `seed-cost-${id}`,
        carId,
        kind,
        date: doneOn,
        amount: cost,
        label: title,
        litres: null,
        mileage,
        jobId: id,
      });
    });
  }
  for (const [reg, specs] of Object.entries(COSTS)) {
    const carId = carIdByReg[reg];
    specs.forEach(([date, kind, label, amount, litres, mileage], i) => {
      costs.push({
        id: `seed-cost-${reg}-${i + 1}`,
        carId,
        kind,
        date,
        amount,
        label,
        litres,
        mileage,
        jobId: null,
      });
    });
  }
  return { jobs, costs };
}
