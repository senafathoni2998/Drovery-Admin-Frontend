import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { apiFetch, setUnauthorizedHandler } from './client';
import { clearToken, getRefreshToken, getToken, setTokens } from './tokenStorage';

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status });
const renewed = () =>
  json({ success: true, data: { accessToken: 'new', refreshToken: 'refresh-2' } });
const refused = () => json({ message: 'Unauthorized' }, 401);

// The server: it only takes the access token "new", and answers a renewal the way a test says.
const renew = vi.fn<() => Response | Promise<Response>>();
type Init = { headers: Record<string, string> };
const fetchMock = vi.fn(async (url: string, { headers }: Init) => {
  if (url.endsWith('/auth/refresh')) return renew();
  return headers.Authorization === 'Bearer new'
    ? json({ success: true, data: 'ok' })
    : refused();
});
const onSessionEnded = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal('fetch', fetchMock);
  setUnauthorizedHandler(onSessionEnded);
  // signed in, more than 15 minutes ago
  setTokens('old', 'refresh-1');
});
afterEach(() => {
  vi.unstubAllGlobals();
  clearToken();
});

const expectStillSignedIn = () => {
  expect(getRefreshToken()).toBe('refresh-1');
  expect(onSessionEnded).not.toHaveBeenCalled();
};

describe('apiFetch, when the access token has run out', () => {
  it('renews the session once for all requests and repeats them', async () => {
    renew.mockImplementation(renewed);

    await expect(
      Promise.all([apiFetch('/users'), apiFetch('/promos')]),
    ).resolves.toEqual(['ok', 'ok']);

    expect(renew).toHaveBeenCalledTimes(1);
    expect(getRefreshToken()).toBe('refresh-2');
  });

  it('ends the session when the server refuses to renew it', async () => {
    renew.mockImplementation(refused);

    await expect(apiFetch('/users')).rejects.toMatchObject({ status: 401 });

    expect(getToken()).toBeNull();
    expect(getRefreshToken()).toBeNull();
    expect(onSessionEnded).toHaveBeenCalledTimes(1);
  });

  it('repeats a request once, not over and over', async () => {
    const data = { accessToken: 'refused too', refreshToken: 'refresh-2' };
    renew.mockReturnValueOnce(json({ data })).mockImplementation(renewed);

    await expect(apiFetch('/users')).rejects.toMatchObject({ status: 401 });

    expect(renew).toHaveBeenCalledTimes(1);
  });

  // Only the server's "no" (401) ends a session. These say nothing about it.
  it.each([429, 500, 502])(
    'keeps the session when the server answers with %i, and tries again later',
    async (status) => {
      renew.mockReturnValueOnce(json({ message: 'Busy' }, status));
      await expect(apiFetch('/users')).rejects.toMatchObject({
        status,
        message: 'Busy',
      });
      expectStillSignedIn();

      renew.mockImplementation(renewed);
      await expect(apiFetch('/users')).resolves.toBe('ok');
    },
  );

  it('keeps the session when a proxy answers in place of the server', async () => {
    renew.mockReturnValue(new Response('<h1>Bad gateway</h1>', { status: 502 }));
    await expect(apiFetch('/users')).rejects.toMatchObject({ status: 502 });
    expectStillSignedIn();

    renew.mockReturnValue(new Response('<h1>Sign in to this Wi-Fi</h1>'));
    await expect(apiFetch('/users')).rejects.toThrow();
    expectStillSignedIn();
  });

  it('keeps the session when there is no answer at all', async () => {
    renew.mockRejectedValue(new TypeError('Failed to fetch'));

    await expect(apiFetch('/users')).rejects.toThrow();

    expectStillSignedIn();
  });

  it('uses the token that another tab has just fetched', async () => {
    fetchMock.mockImplementationOnce(async () => {
      setTokens('new', 'refresh-2');
      return refused();
    });

    await expect(apiFetch('/users')).resolves.toBe('ok');

    expect(renew).not.toHaveBeenCalled();
  });

  it('follows another tab that was quicker, whatever the answer here is', async () => {
    renew.mockImplementation(() => {
      setTokens('new', 'refresh-2');
      return refused();
    });

    await expect(apiFetch('/users')).resolves.toBe('ok');

    expect(getRefreshToken()).toBe('refresh-2');
    expect(onSessionEnded).not.toHaveBeenCalled();
  });

  it('does not bring back a session that was signed out meanwhile', async () => {
    renew.mockImplementation(() => {
      clearToken();
      return renewed();
    });

    await expect(apiFetch('/users')).rejects.toMatchObject({ status: 401 });

    expect(getRefreshToken()).toBeNull();
  });
});
