import { render, screen } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import App from '../../../src/app/App';

vi.mock('../../../src/features/auth/routes/LoginRoute', () => ({
  default: () => { throw new Error('private diagnostic detail'); },
}));

vi.mock('../../../src/features/auth/services/authApi', async (importOriginal) => ({
  ...await importOriginal<typeof import('../../../src/features/auth/services/authApi')>(),
  getCurrentUser: vi.fn().mockResolvedValue({ id: 'user-id' }),
}));

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  window.history.replaceState(null, '', '/');
});

test('shows a friendly recovery page for an unexpected route error', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});

  render(<App />);

  expect(await screen.findByRole('heading', { name: 'Something went wrong' })).toBeVisible();
  expect(screen.getByText(/unsaved changes may be lost/i)).toBeVisible();
  expect(screen.getByRole('button', { name: 'Reload page' })).toBeVisible();
  expect(screen.getByRole('link', { name: 'Go to home' })).toHaveAttribute('href', '/home');
  expect(screen.queryByText(/private diagnostic detail/i)).not.toBeInTheDocument();
  expect(console.error).toHaveBeenCalled();
});
