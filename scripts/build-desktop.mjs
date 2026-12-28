import { build } from 'esbuild'
import manifest from '../package.json' with { type: 'json' }

// DSH's browser loader evaluates modules with the host's shared React and UI primitives.
await build({
  entryPoints: ['client/setup.jsx'],
  outfile: 'lib/desktop.js',
  bundle: true,
  format: 'cjs',
  target: 'es2022',
  external: ['react', ...manifest.dsh.client.external],
  loader: { '.css': 'text' },
  banner: {
    js: `window.__ModuleLoader__.load({ id: ${JSON.stringify(manifest.name)}, factory(require) {\nconst module = { exports: {} };`,
  },
  footer: { js: 'return module.exports;\n} });' },
})
