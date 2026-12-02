/** Checks the numbers quoted in docs/DEMO.md's manual checklist (on 2 Dec 2026). */
import { costPerMile, formatCostPerMile } from '../domain/costs';
import { CONTRACT_TODAY } from './contract';
import { createDemoSource, memoryStore } from './demoSource';

it('matches the cost per mile quoted in the manual checklist', async () => {
  const ds = createDemoSource({ store: memoryStore(), today: () => CONTRACT_TODAY });
  const [astra] = await ds.getCars();
  const perMile = async () =>
    formatCostPerMile(costPerMile(await ds.getCosts(astra.id), CONTRACT_TODAY)!);
  expect(await perMile()).toBe('24.7p per mile');
  await ds.logJob({
    carId: astra.id,
    title: 'Front brake discs',
    partCode: 'brake_disc_front',
    doneOn: CONTRACT_TODAY,
    mileage: null,
    cost: 84.5,
    bySelf: true,
  });
  expect(await perMile()).toBe('26.5p per mile');
  await ds.addCost({
    carId: astra.id,
    kind: 'fuel',
    date: CONTRACT_TODAY,
    amount: 50.25,
    label: 'Fuel',
    litres: 33.5,
    mileage: 78400,
  });
  expect(await perMile()).toBe('23.9p per mile');
});
