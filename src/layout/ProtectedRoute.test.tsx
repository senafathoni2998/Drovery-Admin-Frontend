import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Route, Routes } from 'react-router';

import { clearToken, getRefreshToken, setTokens } from '../api/tokenStorage';
import type { RootState } from '../app/store';
import { authedAdmin, renderWithProviders } from '../test/renderWithProviders';
import ProtectedRoute from './ProtectedRoute';

function renderGuard(preloadedState?: Partial<RootState>) {
  return renderWithProviders(
    <Routes>
      <Route path="/login" element={<div>LOGIN SCREEN</div>} />
      <Route element={<ProtectedRoute />}>
        <Route path="/" element={<div>PROTECTED CONTENT</div>} />
      </Route>
    </Routes>,
    { preloadedState, initialEntries: ['/'] },
  );
}

describe('ProtectedRoute', () => {
  it('redirects to /login when unauthenticated', () => {
    renderGuard({ auth: { user: null, status: 'unauthenticated', error: null } });
    expect(screen.getByText('LOGIN SCREEN')).toBeInTheDocument();
    expect(screen.queryByText('PROTECTED CONTENT')).not.toBeInTheDocument();
  });

  it('shows a spinner while the session is loading', () => {
    renderGuard({ auth: { user: null, status: 'loading', error: null } });
    expect(screen.getByRole('progressbar')).toBeInTheDocument();
  });

  it('renders the app shell + page for an authenticated admin', () => {
    renderGuard(authedAdmin());
    expect(screen.getByText('PROTECTED CONTENT')).toBeInTheDocument();
  });

  it('blocks a non-staff (USER) account', () => {
    renderGuard(authedAdmin({ role: 'USER' }));
    expect(screen.getByText(/staff only/i)).toBeInTheDocument();
    expect(screen.queryByText('PROTECTED CONTENT')).not.toBeInTheDocument();
  });
});

describe('ProtectedRoute, with a stored session and no answer from the server', () => {
  const fetchMock = vi.fn<() => Promise<Response>>();
  const tryAgain = () => screen.getByRole('button', { name: 'Try again' });
  const signOut = () => screen.getByRole('button', { name: 'Sign out' });

  beforeEach(() => {
    fetchMock.mockReset().mockRejectedValue(new TypeError('Failed to fetch'));
    vi.stubGlobal('fetch', fetchMock);
    setTokens('access', 'refresh');
    renderGuard({ auth: { user: null, status: 'unreachable', error: null } });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    clearToken();
  });

  it('says so, instead of asking to sign in', () => {
    expect(screen.getByRole('alert')).toHaveTextContent(
      /couldn't reach the server.*still signed in/i,
    );
    expect(screen.queryByText('LOGIN SCREEN')).not.toBeInTheDocument();
  });

  it('tries again when asked, and opens the console once that works', async () => {
    fireEvent.click(tryAgain());
    expect(tryAgain()).toBeDisabled();
    expect(signOut()).toBeDisabled();
    await waitFor(() => expect(tryAgain()).toBeEnabled());
    expect(screen.getByRole('alert')).toBeInTheDocument();

    const { user } = authedAdmin().auth!;
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ data: user })));
    fireEvent.click(tryAgain());
    expect(await screen.findByText('PROTECTED CONTENT')).toBeInTheDocument();
  });

  it('shows that it tried, even when the try fails at once', async () => {
    vi.useFakeTimers();
    fireEvent.click(tryAgain());
    await act(() => vi.advanceTimersByTimeAsync(500));
    expect(tryAgain()).toBeDisabled();
    await act(() => vi.advanceTimersByTimeAsync(100));
    expect(tryAgain()).toBeEnabled();
    vi.useRealTimers();
  });

  it('signs out when asked, also without the server', async () => {
    fireEvent.click(signOut());
    // A try now could bring the session back while it is being ended.
    expect(tryAgain()).toBeDisabled();

    expect(await screen.findByText('LOGIN SCREEN')).toBeInTheDocument();
    expect(getRefreshToken()).toBeNull();
  });
});
