import { createAsyncThunk, createSlice } from '@reduxjs/toolkit';

import { apiFetch } from '../../api/client';
import {
  clearToken,
  getRefreshToken,
  getToken,
  setTokens,
} from '../../api/tokenStorage';
import { ApiError } from '../../models/api';
import type { CurrentUser, LoginResponse } from '../../models/auth';

export type AuthStatus =
  | 'loading' // bootstrapping an existing token
  | 'authenticated'
  | 'unauthenticated'
  | 'unreachable'; // a token is stored, but the server could not be asked about it

interface AuthState {
  user: CurrentUser | null;
  status: AuthStatus;
  error: string | null;
}

const initialState: AuthState = {
  user: null,
  // If a token is already stored, we bootstrap the session (loadCurrentUser) → 'loading'.
  status: getToken() ? 'loading' : 'unauthenticated',
  error: null,
};

const toMessage = (e: unknown, fallback: string): string =>
  e instanceof ApiError ? e.message : fallback;

// POST /auth/login, persist the access + refresh tokens, then resolve the full profile
// (incl. role) via /users/me. The refresh token enables transparent session refresh in
// api/client.ts (so a short-lived access token no longer bounces the operator to /login).
export const login = createAsyncThunk<
  CurrentUser,
  { email: string; password: string },
  { rejectValue: string }
>('auth/login', async (creds, { rejectWithValue }) => {
  try {
    const res = await apiFetch<LoginResponse>('/auth/login', {
      method: 'POST',
      body: creds,
    });
    setTokens(res.accessToken, res.refreshToken);
    return await apiFetch<CurrentUser>('/users/me');
  } catch (e) {
    clearToken();
    return rejectWithValue(toMessage(e, 'Login failed'));
  }
});

// Bootstrap on app load when a token is present, and again when the server could not be reached.
// Only the server's "no" ends the session. Without a connection, or with the server in trouble,
// the tokens stay and the console offers to try again.
export const loadCurrentUser = createAsyncThunk<
  CurrentUser,
  void,
  { rejectValue: 'unauthenticated' | 'unreachable' }
>('auth/loadCurrentUser', async (_, { rejectWithValue }) => {
  try {
    return await apiFetch<CurrentUser>('/users/me');
  } catch (e) {
    const isRefused = e instanceof ApiError && e.status === 401;
    return rejectWithValue(isRefused ? 'unauthenticated' : 'unreachable');
  }
});

const authSlice = createSlice({
  name: 'auth',
  initialState,
  reducers: {
    // The server refused the session (the 401 handler — the token is already cleared/dead).
    sessionExpired(state) {
      clearToken();
      // Not after signing out: a request that was still on its way can be refused then too.
      if (state.status !== 'unauthenticated') {
        state.error = 'Your session has expired. Please sign in again.';
      }
      state.user = null;
      state.status = 'unauthenticated';
    },
    // Local session teardown.
    signedOut(state) {
      clearToken();
      state.user = null;
      state.status = 'unauthenticated';
      state.error = null;
    },
    clearError(state) {
      state.error = null;
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(login.pending, (state) => {
        state.status = 'loading';
        state.error = null;
      })
      .addCase(login.fulfilled, (state, action) => {
        state.user = action.payload;
        state.status = 'authenticated';
      })
      .addCase(login.rejected, (state, action) => {
        state.status = 'unauthenticated';
        state.error = action.payload ?? 'Login failed';
      })
      .addCase(loadCurrentUser.fulfilled, (state, action) => {
        state.user = action.payload;
        state.status = 'authenticated';
      })
      .addCase(loadCurrentUser.rejected, (state, action) => {
        state.user = null;
        state.status = action.payload ?? 'unreachable';
      });
  },
});

export const { sessionExpired, signedOut, clearError } = authSlice.actions;

// Operator-initiated logout: best-effort server-side revoke of the refresh token (so a stolen
// token can't be replayed), then tear down the local session. Always resolves — a failed
// revoke still clears the client.
export const logout = createAsyncThunk<void, void>(
  'auth/logout',
  async (_, { dispatch }) => {
    const refreshToken = getRefreshToken();
    if (refreshToken) {
      try {
        await apiFetch('/auth/logout', {
          method: 'POST',
          body: { refreshToken },
        });
      } catch {
        // best-effort — clear the local session regardless
      }
    }
    dispatch(signedOut());
  },
);

export default authSlice.reducer;
