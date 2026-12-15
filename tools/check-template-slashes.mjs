/**
 * Pengaman build untuk bug HtmlService Apps Script: "//" mentah di dalam
 * template literal (backtick) dianggap awal komentar baris sehingga sisa
 * baris terhapus saat halaman disajikan. Cari pelanggaran di bundel final
 * sebelum ditulis ke dist/.
 *
 * Bagian ekspresi ${...} dihitung sebagai kode JavaScript biasa; template
 * literal bersarang di dalamnya tetap diperiksa. "\\/" yang di-escape tidak
 * dianggap "//" mentah.
 */

const REGEX_AFTER_KEYWORD = new Set([
  'return',
  'typeof',
  'instanceof',
  'in',
  'of',
  'new',
  'delete',
  'void',
  'throw',
  'case',
  'do',
  'else',
  'yield',
  'await',
  'extends'
]);

const REGEX_AFTER_PUNCT = new Set([
  '(',
  '{',
  '[',
  ',',
  ';',
  ':',
  '=',
  '!',
  '?',
  '&',
  '|',
  '+',
  '-',
  '*',
  '%',
  '^',
  '~',
  '<',
  '>',
  '/'
]);

/**
 * @param {string} code
 * @returns {{ index: number, line: number, column: number, snippet: string }[]}
 */
export function findRawTemplateLiteralSlashes(code) {
  const hits = [];
  const n = code.length;

  function position(index) {
    let line = 1;
    let lineStart = 0;
    for (let k = 0; k < index; k++) {
      if (code.charCodeAt(k) === 10) {
        line++;
        lineStart = k + 1;
      }
    }
    const lineEnd = code.indexOf('\n', index);
    const end = lineEnd < 0 ? n : lineEnd;
    return {
      index,
      line,
      column: index - lineStart + 1,
      snippet: code.slice(Math.max(lineStart, index - 30), Math.min(end, index + 60)).replace(/\s+/g, ' ').trim()
    };
  }

  function skipQuoted(pos, quote) {
    let k = pos + 1;
    while (k < n) {
      const c = code[k];
      if (c === '\\') {
        k += 2;
        continue;
      }
      if (c === quote) return k + 1;
      if (c === '\n' || c === '\r') return k;
      k++;
    }
    return k;
  }

  function skipRegex(pos) {
    let k = pos;
    let inClass = false;
    while (k < n) {
      const c = code[k];
      if (c === '\\') {
        k += 2;
        continue;
      }
      if (c === '\n' || c === '\r') return k;
      if (c === '[') inClass = true;
      else if (c === ']') inClass = false;
      else if (c === '/' && !inClass) {
        k++;
        while (k < n && /[A-Za-z]/.test(code[k])) k++;
        return k;
      }
      k++;
    }
    return k;
  }

  function regexAllowed(prev) {
    if (prev === 'start' || prev === 'keyword') return true;
    if (prev === 'value') return false;
    return REGEX_AFTER_PUNCT.has(prev);
  }

  function scanTemplate(pos) {
    let k = pos;
    while (k < n) {
      const c = code[k];
      if (c === '\\') {
        k += 2;
        continue;
      }
      if (c === '`') return k + 1;
      if (c === '$' && code[k + 1] === '{') {
        k = scanCode(k + 2, true);
        continue;
      }
      if (c === '/' && code[k + 1] === '/') {
        hits.push(position(k));
        k += 2;
        continue;
      }
      k++;
    }
    return k;
  }

  function scanCode(start, stopAtClosingBrace) {
    let k = start;
    let depth = 0;
    let prev = 'start';

    while (k < n) {
      const c = code[k];
      if (c === ' ' || c === '\t' || c === '\n' || c === '\r') {
        k++;
        continue;
      }

      if (c === '/' && code[k + 1] === '/') {
        k += 2;
        while (k < n && code[k] !== '\n') k++;
        continue;
      }

      if (c === '/' && code[k + 1] === '*') {
        k += 2;
        while (k < n && !(code[k] === '*' && code[k + 1] === '/')) k++;
        k += 2;
        continue;
      }

      if (c === '"' || c === "'") {
        k = skipQuoted(k, c);
        prev = 'value';
        continue;
      }

      if (c === '`') {
        k = scanTemplate(k + 1);
        prev = 'value';
        continue;
      }

      if (c === '/') {
        if (regexAllowed(prev)) {
          k = skipRegex(k + 1);
          prev = 'value';
        } else {
          k++;
          prev = '/';
        }
        continue;
      }

      if (c === '{') {
        depth++;
        k++;
        prev = '{';
        continue;
      }

      if (c === '}') {
        if (stopAtClosingBrace && depth === 0) return k + 1;
        if (depth > 0) depth--;
        k++;
        prev = '}';
        continue;
      }

      if (/[A-Za-z_$]/.test(c)) {
        let end = k + 1;
        while (end < n && /[A-Za-z0-9_$]/.test(code[end])) end++;
        const word = code.slice(k, end);
        prev = REGEX_AFTER_KEYWORD.has(word) ? 'keyword' : 'value';
        k = end;
        continue;
      }

      if (/[0-9]/.test(c)) {
        let end = k + 1;
        while (end < n && /[0-9A-Za-z_.]/.test(code[end])) end++;
        k = end;
        prev = 'value';
        continue;
      }

      prev = c;
      k++;
    }
    return k;
  }

  scanCode(0, false);
  return hits;
}

if (process.argv[1] && process.argv[1].endsWith('check-template-slashes.mjs')) {
  const { readFileSync } = await import('node:fs');
  const file = process.argv[2] || 'dist/app.js';
  const hits = findRawTemplateLiteralSlashes(readFileSync(file, 'utf8'));
  if (hits.length) {
    console.error(`✗ ${hits.length} template literal berisi "//" mentah di ${file}:`);
    for (const h of hits.slice(0, 20)) console.error(`  baris ${h.line}:${h.column} · ${h.snippet}`);
    process.exit(1);
  }
  console.log(`✓ tidak ada "//" mentah di template literal ${file}`);
}
