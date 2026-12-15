/**
 * Build JS (dist/app.js) untuk web statis dan GAS:
 * - Vue dibundel ke app.js (runtime saja, tanpa compiler) → tidak ada CDN Vue.
 * - Template di src/js/templates.js dikompilasi saat build menjadi render
 *   function dengan @vue/compiler-dom (mode module), jadi browser tidak perlu
 *   mengompilasi template saat halaman dibuka dan tidak butuh `unsafe-eval`.
 *
 * Jalankan: npm run build:js
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { build } from 'esbuild';
import { compile } from '@vue/compiler-dom';
import * as tpls from '../src/js/templates.js';

const IMPORT_RE = /^import\s*\{([^}]*)\}\s*from\s*"vue"\s*$/m;

/** Ubah semua template menjadi satu modul berisi render function. */
function compileTemplates() {
  const helpers = new Map(); // alias → nama asli di "vue"
  const parts = [];
  for (const [name, source] of Object.entries(tpls)) {
    if (typeof source !== 'string') continue;
    const { code } = compile(source, { mode: 'module', prefixIdentifiers: true, hoistStatic: true });
    const imp = code.match(IMPORT_RE);
    if (!imp) throw new Error(`Template ${name}: import helper Vue tidak ditemukan di hasil kompilasi.`);
    for (const spec of imp[1].split(',').map((s) => s.trim()).filter(Boolean)) {
      const [orig, alias] = spec.split(/\s+as\s+/);
      helpers.set(alias || orig, orig);
    }
    let body = code.replace(IMPORT_RE, '').trim();
    const exports = body.match(/\bexport\b/g) || [];
    if (exports.length !== 1 || !/\bexport\s+function\s+render\b/.test(body)) {
      throw new Error(`Template ${name}: bentuk hasil kompilasi tidak dikenal (export=${exports.length}).`);
    }
    body = body.replace(/\bexport\s+function\s+render\b/, 'return function render');
    parts.push(`export const ${name} = /*#__PURE__*/ (() => {\n${body}\n})();`);
  }
  const importLine = `import { ${[...helpers]
    .map(([alias, orig]) => (alias === orig ? orig : `${orig} as ${alias}`))
    .join(', ')} } from "vue";`;
  return `${importLine}\n\n${parts.join('\n\n')}\n`;
}

const virtualTemplates = compileTemplates();

const vueTemplatesPlugin = {
  name: 'vue-templates',
  setup(b) {
    b.onResolve({ filter: /^\.\/templates\.js$/ }, (args) => ({
      path: 'templates-compiled.js',
      namespace: 'vue-tpl',
      pluginData: { resolveDir: args.resolveDir }
    }));
    b.onLoad({ filter: /.*/, namespace: 'vue-tpl' }, (args) => ({
      contents: virtualTemplates,
      loader: 'js',
      resolveDir: args.pluginData.resolveDir
    }));
  }
};

await build({
  entryPoints: ['src/js/main.js'],
  bundle: true,
  format: 'iife',
  outfile: 'dist/app.js',
  minify: true,
  target: 'es2020',
  define: {
    __VUE_OPTIONS_API__: 'false',
    __VUE_PROD_DEVTOOLS__: 'false',
    __VUE_PROD_HYDRATION_MISMATCH_DETAILS__: 'false'
  },
  plugins: [vueTemplatesPlugin],
  logLevel: 'error'
});

/* Bug HtmlService Apps Script: "//" di dalam template literal (backtick)
 * dianggap awal komentar baris, sehingga sisa baris terhapus saat halaman
 * disajikan lewat Apps Script. Tulis "://" sebagai ":\/\/" agar tidak ada
 * "//" mentah; nilainya tetap sama di string, template literal, dan regex. */
const bundle = readFileSync('dist/app.js', 'utf8');
const safeBundle = bundle.split('://').join(String.raw`:\/\/`);
if (safeBundle !== bundle) writeFileSync('dist/app.js', safeBundle);

console.log('dist/app.js siap (Vue runtime + template terkompilasi)');
