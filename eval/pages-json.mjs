// Writes public/pages.json: every line of the 16 pages, wrapped to a column. The landing page draws the whole manual from it.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
const dir = new URL('../corpus/', import.meta.url), WIDE = 70;
export function pages() {
  let total = 0;
  const docs = readdirSync(dir).filter(f => f.endsWith('.mdx')).sort().map(f => {
    const raw = readFileSync(new URL(f, dir), 'utf8').split('\n'); total += raw.length - 1;
    const out = []; let code = false;
    raw.forEach((l, i) => {
      if (/^\s*```/.test(l)) { code = !code; return; }
      if (/^(---|import |<\/?[A-Z])/.test(l)) return;
      const head = !code && /^#+\s/.test(l), text = (code ? l : l.replace(/^#+\s/, '').replace(/[`*]/g, '').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')).trimEnd();
      if (!text) { if (out.length && out.at(-1)[1]) out.push([i + 1, '', 0]); return; }
      const kind = head ? 2 : code ? 1 : 0;
      if (code) { out.push([i + 1, text.slice(0, WIDE + 6), kind]); return; }
      let line = ''; for (const w of text.split(' ')) { if ((line + ' ' + w).trim().length > WIDE) { out.push([i + 1, line, kind]); line = w; } else line = (line + ' ' + w).trim(); } if (line) out.push([i + 1, line, kind]);
    });
    return { file: f.replace('.mdx', '').replace(/__/g, ' / '), lines: out };
  });
  return { total, docs };
}
if (process.argv[1]?.endsWith('pages-json.mjs')) { const p = pages(); writeFileSync(new URL('../public/pages.json', import.meta.url), `${JSON.stringify(p)}\n`); console.log(p.total, 'lines in', p.docs.length, 'pages,', p.docs.reduce((n, d) => n + d.lines.length, 0), 'drawn'); }
