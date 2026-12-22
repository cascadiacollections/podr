/**
 * readHtmlText (the fast string reader) must give the same text DOMParser's
 * body.textContent gives, whenever it does not refuse. The seeded comparison
 * is deterministic: the same fragments every run.
 */
import { toPlainText } from '../feed';
import { readHtmlText } from '../htmlText';

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const PIECES = [
  'a',
  'b',
  ' ',
  '\n',
  'x y',
  '<p>',
  '</p>',
  '<br>',
  '<b>',
  '</b>',
  '<!--',
  '-->',
  '<!-->',
  '<!--->',
  '--!>',
  '<pre>',
  '</pre>',
  '<a href="x">',
  '</a>',
  '&amp;',
  '&lt;',
  '&#65;',
  '&#x41;',
  '<',
  '>',
  '&',
  '<3',
  '<li>',
  '<ul>',
  '</ul>',
  '<select>',
  '<option>',
  '<div>',
  '</div>',
  '<listing>',
  '<body>',
  '<html>',
  '</body>',
  '<hr>',
  '<img src=x>',
  '<input>',
  '<span a=b>',
  '<image>',
  '<p/>',
  '</br>',
  '<math>',
  // Tree rules, odd tag spellings, and character references the parser remaps
  '<table>',
  '</table>',
  '<tr>',
  '<td>',
  '</td>',
  '<caption>',
  '<frameset>',
  '<noscript>',
  '<rb>',
  '<P>',
  '</P >',
  '<p\n>',
  '<BR/>',
  '<SCRIPT>',
  '</>',
  '<a/b>',
  "<a title='>'>",
  '<![CDATA[',
  'x]]>',
  '&amp',
  '&lt',
  '&not',
  '&notit;',
  '&ampere;',
  '&#0;',
  '&#128;',
  '&#x9F;',
  '&#150;',
  '&#xD800;',
  '&#x110000;',
  '&#65',
  '&#;',
  '\t',
  '\r',
  '\f',
  '\u00a0',
];

// HTML_SCAN_RUNS raises the number of fragments for a longer local search.
const RUNS = Number(process.env.HTML_SCAN_RUNS ?? 3000);

function textOf(html: string): string {
  return new DOMParser().parseFromString(html, 'text/html').body.textContent ?? '';
}

const norm = (s: string): string => s.replace(/\s+/g, ' ').trim();

describe('readHtmlText agrees with DOMParser', () => {
  // HTML ends a comment at `<!-->` / `<!--->` (abrupt-closing-of-empty-comment)
  // and at `--!>`. A reader that only looks for the next `-->` drops real
  // show-notes text up to some later `-->`, or to the end.
  it.each([
    [
      'Intro<!-->Sponsor: Acme. Use code PODR<!-- end -->Outro',
      'IntroSponsor: Acme. Use code PODROutro',
    ],
    ['Part one<!--->Part two<!-- x -->', 'Part onePart two'],
    ['Notes<!--x--!>Guest: Ada<!-- y -->', 'NotesGuest: Ada'],
  ])('keeps text after an abruptly closed comment: %s', (html: string, expected: string) => {
    expect(textOf(html)).toBe(expected);
    expect(toPlainText(html)).toBe(expected);
  });

  // A table moves stray text out in front of it (foster parenting), and a
  // frameset discards the text after it. Both are tree rules a scan can't
  // follow, so the reader must refuse and let DOMParser decide.
  it.each([
    ['a<table>b<tr><td>c</td></tr>d</table>e', 'abdce'],
    ['<frameset>Guest list', ''],
  ])('leaves %s to the parser', (html: string, expected: string) => {
    expect(readHtmlText(html)).toBeNull();
    expect(norm(textOf(html))).toBe(expected);
    expect(toPlainText(html)).toBe(expected);
  });

  // `<pre>` and `<listing>` drop one newline right after the start tag
  it('drops the newline after <pre> as the parser does', () => {
    expect(textOf('a<pre>\nb</pre>')).toBe('ab');
    expect(toPlainText('a<pre>\nb</pre>')).toBe('ab');
  });

  // HTML5 end tags must start with an ASCII letter; `</` followed by a digit
  // or hyphen enters the bogus comment state, which ends at the first `>`
  // regardless of quotes.
  it.each([
    ['</1 title="a>b">hello', 'b">hello'],
    ['</- title="a>b">hello', 'b">hello'],
    ["</3 x='>y'>z", "y'>z"],
  ])('leaves bogus end-tag comments to the parser: %s', (html: string, expected: string) => {
    expect(readHtmlText(html)).toBeNull();
    expect(textOf(html)).toBe(expected);
    expect(toPlainText(html)).toBe(expected);
  });

  it(`agrees with DOMParser on ${RUNS} seeded fragments`, () => {
    const rand = mulberry32(0x5eed);
    const failures: Array<{ html: string; scan: string; dom: string }> = [];

    for (let i = 0; i < RUNS; i++) {
      const n = 1 + Math.floor(rand() * 8);
      let html = '';
      for (let j = 0; j < n; j++) {
        html += PIECES[Math.floor(rand() * PIECES.length)];
      }
      const scan = readHtmlText(html);
      if (scan === null) continue;
      const dom = textOf(html);
      if (norm(scan) !== norm(dom)) {
        failures.push({ html, scan: norm(scan), dom: norm(dom) });
      }
    }

    // Shortest first, so a regression reports its simplest reproductions
    failures.sort((x, y) => x.html.length - y.html.length);
    expect(failures.slice(0, 20)).toEqual([]);
  });
});
