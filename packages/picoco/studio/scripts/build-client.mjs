import * as esbuild from 'esbuild';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = dirname(dirname(fileURLToPath(import.meta.url)));
const libDir = join(rootDir, 'lib');
mkdirSync(libDir, { recursive: true });

const result = await esbuild.build({
  entryPoints: [join(rootDir, 'src', 'client', 'index.tsx')],
  bundle: true,
  write: false,
  format: 'cjs',
  platform: 'browser',
  target: ['es2020'],
  jsx: 'automatic',
  external: ['react', 'react/jsx-runtime', 'react-dom', 'react-dom/client'],
  define: {
    'process.env.NODE_ENV': '"production"',
  },
  minify: false,
  sourcemap: false,
  legalComments: 'none',
});

const code = result.outputFiles[0].text;
const wrapped = `window.__ModuleLoader__.load({
  id: "@picoco/dsh-studio",
  factory: (require) => {
    var module = { exports: {} };
    var exports = module.exports;
    Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });
${code}
    return module.exports;
  }
});
`;

writeFileSync(join(libDir, 'client.js'), wrapped, 'utf8');
console.log(`[@picoco/dsh-studio] built client -> lib/client.js (${Buffer.byteLength(wrapped)} bytes)`);
