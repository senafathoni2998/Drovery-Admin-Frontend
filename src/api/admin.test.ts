import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { fleetApi } from './admin';

// The page tests replace apiFetch, so they never see what is really sent. Here only fetch is
// replaced: the server refuses anything that is not one JSON object.
const fetchMock = vi.fn();

beforeEach(() => {
  fetchMock.mockReset();
  fetchMock.mockResolvedValue(
    new Response(JSON.stringify({ success: true, data: {} })),
  );
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

describe('fleetApi', () => {
  it('registers an aircraft with its data as one JSON object', async () => {
    const aircraft = {
      serial: 'DRV-002',
      model: 'Drovery X2',
      maxPayloadKg: 3,
      rangeKm: 20,
      homeBaseLat: -6.9,
      homeBaseLng: 107.6,
    };
    await fleetApi.create(aircraft);

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toMatch(/\/admin\/drones$/);
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body)).toEqual(aircraft);
  });

  it('grounds an aircraft with its data as one JSON object', async () => {
    await fleetApi.update('dr-1', { airworthy: false });

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toMatch(/\/admin\/drones\/dr-1$/);
    expect(init.method).toBe('PATCH');
    expect(JSON.parse(init.body)).toEqual({ airworthy: false });
  });
});
