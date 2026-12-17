import { render, screen } from '@testing-library/react';
import App from './App';
import { supabase } from './config/supabase';

jest.mock('./supabaseClient', () => ({ __esModule: true, default: {} }));
jest.mock('./config/supabase', () => ({
  supabase: {
    auth: {
      getSession: jest.fn(),
      onAuthStateChange: jest.fn(() => ({ data: { subscription: { unsubscribe: jest.fn() } } })),
    },
  },
}));

it('requires sign-in before displaying Daily Sales', async () => {
  window.history.replaceState(null, '', '/sales');
  supabase.auth.getSession.mockResolvedValue({ data: { session: null } });
  supabase.auth.onAuthStateChange.mockReturnValue({ data: { subscription: { unsubscribe: jest.fn() } } });
  render(<App />);
  expect(await screen.findByRole('button', { name: /sign in/i })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'New sale' })).not.toBeInTheDocument();
});
