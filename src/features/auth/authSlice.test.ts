import { configureStore } from '@reduxjs/toolkit';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { clearToken, getRefreshToken, setTokens } from '../../api/tokenStorage';
import authReducer, { loadCurrentUser } from './authSlice';

const answer = (status: number, body: unknown = { message: 'x' }) => () =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));

beforeEach(() => setTokens('access', 'refresh'));
afterEach(() => {
  vi.unstubAllGlobals();
  clearToken();
});

/** Opens the console with a stored session. */
async function open(fetchMock: () => Promise<Response>) {
  vi.stubGlobal('fetch', vi.fn(fetchMock));
  const store = configureStore({ reducer: { auth: authReducer } });
  await store.dispatch(loadCurrentUser());
  return store.getState().auth;
}

describe('loadCurrentUser', () => {
  it('picks up the stored session', async () => {
    const user = { id: 'admin-1', role: 'ADMIN' };
    await expect(open(answer(200, { data: user }))).resolves.toMatchObject({
      status: 'authenticated',
      user,
    });
  });

  it('asks to sign in when the server refuses the session', async () => {
    await expect(open(answer(401))).resolves.toMatchObject({
      status: 'unauthenticated',
    });
    expect(getRefreshToken()).toBeNull();
  });

  it.each([
    ['429', answer(429)],
    ['502', answer(502)],
    ['nothing', () => Promise.reject(new TypeError('Failed to fetch'))],
  ])('keeps the session when the answer is %s', async (_, fetchMock) => {
    await expect(open(fetchMock)).resolves.toMatchObject({
      status: 'unreachable',
    });
    expect(getRefreshToken()).toBe('refresh');
  });
});
