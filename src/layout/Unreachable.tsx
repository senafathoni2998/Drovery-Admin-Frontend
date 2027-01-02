import { Box, Button, Stack, Typography } from '@mui/material';
import { useState } from 'react';

import { useAppDispatch } from '../app/hooks';
import { loadCurrentUser, logout } from '../features/auth/authSlice';

// Without a connection a try fails at once. This long the button shows that it did try.
const SHOW_TRYING_MS = 600;

/** Takes the place of the console when a session is stored but the server does not answer. */
export default function Unreachable() {
  const dispatch = useAppDispatch();
  // One at a time: a try could bring the session back while it is being ended.
  const [busy, setBusy] = useState<'retry' | 'signOut' | null>(null);

  const retry = async () => {
    setBusy('retry');
    await Promise.all([
      dispatch(loadCurrentUser()),
      new Promise((resolve) => setTimeout(resolve, SHOW_TRYING_MS)),
    ]);
    setBusy(null);
  };

  const signOut = () => {
    setBusy('signOut');
    void dispatch(logout());
  };

  return (
    <Box sx={{ height: '100vh', display: 'grid', placeItems: 'center', p: 2 }}>
      <Stack spacing={2} sx={{ alignItems: 'center', textAlign: 'center' }}>
        <Box role="alert">
          <Typography variant="h6">Couldn&apos;t reach the server</Typography>
          <Typography color="textSecondary">
            You&apos;re still signed in. Check your connection, or try again in
            a moment.
          </Typography>
        </Box>
        <Stack direction="row" spacing={1}>
          <Button
            variant="contained"
            loading={busy === 'retry'}
            disabled={busy === 'signOut'}
            onClick={retry}
          >
            Try again
          </Button>
          <Button
            variant="outlined"
            loading={busy === 'signOut'}
            disabled={busy === 'retry'}
            onClick={signOut}
          >
            Sign out
          </Button>
        </Stack>
      </Stack>
    </Box>
  );
}
