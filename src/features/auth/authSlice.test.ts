import { configureStore } from '@reduxjs/toolkit';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { clearToken, getRefreshToken, setTokens } from '../../api/tokenStorage';
import authReducer, {
  loadCurrentUser,
  login,
  logout,
  sessionExpired,
} from './authSlice';

const answer = (status: number, body: unknown = { message: 'x' }) => () =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));

beforeEach(() => setTokens('access', 'refresh'));
afterEach(() => {
  vi.unstubAllGlobals();
  clearToken();
});

const storeWith = (fetchMock: () => Promise<Response>) => {
  vi.stubGlobal('fetch', vi.fn(fetchMock));
  return configureStore({ reducer: { auth: authReducer } });
};

/** Opens the console with a stored session. */
async function open(fetchMock: () => Promise<Response>) {
  const store = storeWith(fetchMock);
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

describe('login', () => {
  it('says why the server refused', async () => {
    const message = 'Invalid email or password';
    const store = storeWith(answer(401, { message }));

    await store.dispatch(login({ email: 'a@b.test', password: 'wrong' }));

    expect(store.getState().auth).toMatchObject({
      status: 'unauthenticated',
      error: message,
    });
  });
});

describe('sessionExpired', () => {
  const signedIn = async () => {
    const store = storeWith(answer(200, { data: { id: 'admin-1' } }));
    await store.dispatch(loadCurrentUser());
    return store;
  };

  it('tells on the login page why it is back', async () => {
    const store = await signedIn();

    store.dispatch(sessionExpired());

    expect(store.getState().auth).toMatchObject({
      status: 'unauthenticated',
      user: null,
      error: 'Your session has expired. Please sign in again.',
    });
  });

  it('does not say so to somebody who signed out', async () => {
    const store = await signedIn();

    await store.dispatch(logout());
    // A request that was still on its way is refused after that.
    store.dispatch(sessionExpired());

    expect(store.getState().auth).toMatchObject({
      status: 'unauthenticated',
      error: null,
    });
  });
});
