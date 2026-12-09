// Converts a web-starter-docs page's <main> HTML into the Markdown that read_docs serves.
// Used by build-data.mjs; kept separate so it can be tested without running the build.

export const decode = (s) => s
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
  .replace(/&nbsp;/g, ' ').replace(/&rarr;/g, '→').replace(/&larr;/g, '←').replace(/&mdash;/g, '—')
  .replace(/&amp;/g, '&');

// One table cell as a single line of inline Markdown. Pipes are escaped so they stay inside the
// cell (GFM honours \| inside code spans in tables too).
function cellText(html) {
  const s = html
    .replace(/<code[^>]*>([\s\S]*?)<\/code>/gi, '`$1`')
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]+>/g, '');
  return decode(s).replace(/\s+/g, ' ').trim().replace(/\|/g, '\\|');
}

const rowsOf = (html) => [...html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)]
  .map(([, row]) => [...row.matchAll(/<t[hd][^>]*>([\s\S]*?)<\/t[hd]>/gi)].map(([, cell]) => cellText(cell)));

// A whole <table> as a GFM table: header row, separator row, one line per row. The header is
// the <thead> row, or the first row when there is no <thead>. A table with no body rows (one
// that JavaScript fills in on the page) has nothing to say in Markdown, so it becomes ''.
export function tableToMarkdown(html) {
  const thead = html.match(/<thead[^>]*>([\s\S]*?)<\/thead>/i);
  const rows = thead ? [rowsOf(thead[1])[0], ...rowsOf(html.replace(thead[0], ''))] : rowsOf(html);
  const [header, ...body] = rows;
  if (!header || body.length === 0) return '';
  const width = Math.max(...rows.map((r) => r.length));
  const line = (cells) => `| ${Array.from({ length: width }, (_, i) => cells[i] ?? '').join(' | ')} |`;
  return [line(header), line(Array(width).fill('---')), ...body.map(line)].join('\n');
}

export function htmlToMarkdown(html) {
  let s = html;
  s = s.replace(/<(script|style|svg|nav)\b[\s\S]*?<\/\1>/gi, '');
  s = s.replace(/<aside[^>]*aria-label="About Design Bytes"[\s\S]*?<\/aside>/gi, '');
  s = s.replace(/<div class="docs-pagination"[\s\S]*?<\/div>\s*(?=<\/article>|<\/div><!--|$)/gi, '');
  // Code blocks and tables first, so the line-by-line clean-up below leaves them intact.
  const blocks = [];
  const keep = (md) => {
    if (!md) return '\n\n';
    blocks.push(md);
    return `\n\n@@BLOCK${blocks.length - 1}@@\n\n`;
  };
  s = s.replace(/<pre[^>]*>([\s\S]*?)<\/pre>/gi, (_, code) => keep('```\n' + decode(code.replace(/<[^>]+>/g, '')).trim() + '\n```'));
  s = s.replace(/<table\b[\s\S]*?<\/table>/gi, (table) => keep(tableToMarkdown(table)));
  s = s.replace(/<h1[^>]*>([\s\S]*?)<\/h1>/gi, '\n\n# $1\n\n');
  s = s.replace(/<h2[^>]*>([\s\S]*?)<\/h2>/gi, '\n\n## $1\n\n');
  s = s.replace(/<h3[^>]*>([\s\S]*?)<\/h3>/gi, '\n\n### $1\n\n');
  s = s.replace(/<h4[^>]*>([\s\S]*?)<\/h4>/gi, '\n\n#### $1\n\n');
  s = s.replace(/<code[^>]*>([\s\S]*?)<\/code>/gi, '`$1`');
  s = s.replace(/<li[^>]*>/gi, '\n- ');
  s = s.replace(/<br\s*\/?>/gi, '\n');
  s = s.replace(/<\/(p|div|section|article|header|ul|ol|blockquote)>/gi, '\n\n');
  s = s.replace(/<[^>]+>/g, '');
  s = decode(s);
  s = s.split('\n').map((l) => l.replace(/[ \t]+/g, ' ').trim()).join('\n');
  s = s.replace(/\n{3,}/g, '\n\n').trim();
  s = s.replace(/@@BLOCK(\d+)@@/g, (_, i) => blocks[Number(i)]);
  return s + '\n';
}
