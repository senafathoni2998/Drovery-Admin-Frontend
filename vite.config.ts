import { defineConfig } from 'vitest/config';
import type { Plugin } from 'vite';
import react from '@vitejs/plugin-react';

// A chunk CYCLE is not a style nit — it ships a blank page. That is exactly how the
// "Cannot set properties of undefined (setting 'Activity')" outage happened: React's CJS exports
// shell was hoisted into one chunk while the factory that populates it landed in another, so
// whichever chunk executed first read `undefined`. ('Activity' is just the first property React 19
// assigns to its exports — the messenger, not the cause.)
//
// Under Vite 7 the guard was an `onwarn` hook that turned Rollup's CIRCULAR_CHUNK warning into a
// fatal error. Vite 8 bundles with Rolldown, which has NO equivalent warning (its
// `checks.circularDependency` is about MODULE cycles, which node_modules is full of), so that hook
// would silently never fire. Instead, inspect the emitted chunk graph directly: after chunks are
// rendered, follow every chunk's STATIC imports and fail the build if any path leads back to
// itself. (Dynamic `import()` edges are skipped: they run after both chunks have finished
// evaluating, so they cannot observe a half-initialised binding — same scope as CIRCULAR_CHUNK.)
// This checks the output itself, so it keeps working whatever the bundler or chunking rule.
function failOnChunkCycle(): Plugin {
  return {
    name: 'drovery:fail-on-chunk-cycle',
    apply: 'build',
    generateBundle(_options, bundle) {
      const imports = new Map<string, string[]>();
      for (const out of Object.values(bundle)) {
        if (out.type === 'chunk') imports.set(out.fileName, out.imports);
      }
      const DONE = 1;
      const ON_STACK = 2;
      const state = new Map<string, number>();
      const stack: string[] = [];
      const visit = (file: string): string[] | undefined => {
        state.set(file, ON_STACK);
        stack.push(file);
        for (const dep of imports.get(file) ?? []) {
          if (!imports.has(dep)) continue; // external — not ours to order
          if (state.get(dep) === ON_STACK) {
            return [...stack.slice(stack.indexOf(dep)), dep];
          }
          if (!state.has(dep)) {
            const cycle = visit(dep);
            if (cycle) return cycle;
          }
        }
        stack.pop();
        state.set(file, DONE);
        return undefined;
      };
      for (const file of imports.keys()) {
        if (state.has(file)) continue;
        const cycle = visit(file);
        if (cycle) {
          this.error(
            `Circular chunk: ${cycle.join(' -> ')}\n` +
              'A circular chunk ships a blank page: in an ESM cycle one chunk executes while ' +
              "the other's hoisted bindings are still undefined. Split node_modules further " +
              'only if you can show the chunk graph stays one-directional.',
          );
        }
      }
    },
  };
}

// https://vite.dev/config/ + https://vitest.dev/config/
export default defineConfig({
  plugins: [react(), failOnChunkCycle()],
  server: {
    port: 5174, // distinct from the mobile/other dev servers
  },
  build: {
    // The vendor chunk is ~600 kB raw / ~190 kB gzipped BY DESIGN (see codeSplitting below), so
    // it would trip Vite's default 500 kB notice on every build. Raise the bar rather than let
    // a known-and-accepted size drown the warnings that actually matter.
    chunkSizeWarningLimit: 700,
    // Vite 8: `rollupOptions` -> `rolldownOptions`, and the function form of `manualChunks` is
    // deprecated in favour of Rolldown's `output.codeSplitting.groups`.
    rolldownOptions: {
      output: {
        codeSplitting: {
          // ONE bucket for all of node_modules. The entry chunk stays pure app code (~11 kB), and
          // route pages are code-split via React.lazy — which was the whole point of splitting.
          // (Rolldown also emits a tiny `rolldown-runtime` chunk whenever groups are used; it
          // imports nothing, so it cannot take part in a cycle.)
          //
          // WHY NOT ALSO SPLIT MUI OUT. A chunk cycle is a property of the dependency GRAPH, but
          // every name/path rule partitions by NAME, and the two stop agreeing the moment a
          // package's name no longer predicts its position in the graph. That has now bitten this
          // repo once and was measured a second time:
          //
          //   react/mui/vendor  ->  `use-sync-external-store` (pulled in by react-redux, and it
          //       peer-depends on react) matched none of the react patterns, so it fell into the
          //       catch-all "vendor" while react-redux sat in "react":  vendor -> react -> vendor.
          //       That is the bug that blanked the console.
          //
          //   mui/vendor        ->  acyclic ONLY while nothing outside the @mui/@emotion/@popperjs/
          //       react-transition-group namespaces imports MUI. Verified by building it: adding one
          //       ordinary MUI-wrapping package (notistack, mui-tel-input, material-react-table) puts
          //       that package in "vendor" while it imports "mui", and MUI already imports vendor
          //       packages — so  mui -> vendor -> mui.  A routine `npm i` reintroduces the outage.
          //
          // A single chunk cannot cycle with itself, so this rule needs no re-verification when
          // package.json changes. The cost is only intra-vendor cache granularity: bumping MUI alone
          // now re-downloads React too. That is the rare event; the frequent one — an app-only deploy
          // — still busts just the ~11 kB entry chunk.
          //
          // NOTE: a group over node_modules also pulls DYNAMICALLY imported deps into this eager
          // chunk. If a heavy library is ever used by exactly one lazy route, exclude it from
          // `test` so it stays in that route's chunk instead of the initial payload.
          groups: [{ name: 'vendor', test: /[\\/]node_modules[\\/]/ }],
        },
      },
    },
  },
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: './src/setupTests.ts',
    // MUI dialog/select/portal render tests are heavy; the default 5s test timeout is too
    // tight when many files run in parallel on a small box (CPU contention inflates each
    // test's wall-clock). Give generous headroom.
    testTimeout: 20000,
    hookTimeout: 20000,
  },
});
