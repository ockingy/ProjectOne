import { render, screen } from '@testing-library/react-native';

import Home from '../../src/app/index';

it('shows the app name and mode', async () => {
  await render(<Home />);
  expect(screen.getByText('CarCare')).toBeTruthy();
  expect(screen.getByText('Demo mode')).toBeTruthy();
});
