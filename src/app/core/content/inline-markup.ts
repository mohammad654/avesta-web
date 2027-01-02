/**
 * Tiny inline markup for copy strings, so templates never hold copy:
 *   `code`            → <code>
 *   [label](href)     → link
 *   {lang:ckb|text}   → <span lang="ckb" dir="rtl">
 *   [PLACEHOLDER]     → placeholder tag
 * and, on a right-to-left page, every Latin name, address, number or price → <bdi>
 */
export type InlineToken =
  | { type: 'text'; text: string }
  | { type: 'code'; text: string }
  | { type: 'link'; text: string; href: string }
  | { type: 'lang'; text: string; lang: string; dir: 'rtl' | 'ltr' }
  | { type: 'ph'; text: string }
  | { type: 'bdi'; text: string; lead?: string };

// Central Kurdish (`ckb`) is the Arabic-script variety; the `ku` macrolanguage is Latin script
// in most voice tables, so a Sorani phrase is tagged `ckb` and reads right to left (go-live F82).
const RTL_LANGS = new Set(['ar', 'ckb', 'ku', 'fa', 'he']);
const TOKEN = /`([^`]+)`|\[([^\]]+)\]\(([^)]+)\)|\{lang:([a-z-]+)\|([^}]+)\}|(\[[A-Z0-9_]+\])/g;

export function parseInline(source: string): InlineToken[] {
  const tokens: InlineToken[] = [];
  let last = 0;
  for (const match of source.matchAll(TOKEN)) {
    const index = match.index ?? 0;
    if (index > last) tokens.push({ type: 'text', text: source.slice(last, index) });
    const [whole, code, label, href, lang, langText, ph] = match;
    if (code !== undefined) tokens.push({ type: 'code', text: code });
    else if (label !== undefined && href !== undefined)
      tokens.push({ type: 'link', text: label, href });
    else if (lang !== undefined && langText !== undefined) {
      tokens.push({ type: 'lang', text: langText, lang, dir: RTL_LANGS.has(lang) ? 'rtl' : 'ltr' });
    } else if (ph !== undefined) tokens.push({ type: 'ph', text: ph });
    last = index + whole.length;
  }
  if (last < source.length) tokens.push({ type: 'text', text: source.slice(last) });
  return tokens;
}

// A run of Latin words and digits, with the signs that belong to it: `+31 6 123`, `€1,500`,
// `C/C++`, `info@example.com`. Without isolation the bidi algorithm moves a leading `+` or a
// trailing `++` to the other end of the run. Brackets join a run only as a pair: one half inside
// the isolate and the other in the Arabic around it would turn one of them the wrong way.
const LATIN =
  /((?:\+|€ ?)?[A-Za-z0-9](?:(?:[A-Za-z0-9@._/+#&':,€-]| (?=[A-Za-z0-9€(+&])|\([^()\u0600-\u06FF]*\))*(?:[A-Za-z0-9+#%]|\([^()\u0600-\u06FF]*\)))?)/;

/**
 * Puts the Latin runs of an Arabic string into `bdi` tokens. A string with no Arabic in it has
 * nothing to be isolated from and is left whole.
 */
export function isolateLatin(tokens: readonly InlineToken[]): InlineToken[] {
  if (!tokens.some((token) => /\p{Script=Arabic}/u.test(token.text))) return [...tokens];
  return tokens.flatMap((token) =>
    token.type !== 'text'
      ? [token]
      : token.text
          .split(LATIN)
          .map((text, i): InlineToken => ({ type: i % 2 ? 'bdi' : 'text', text }))
          .filter((part) => part.text !== ''),
  );
}

/**
 * Moves the text before each Latin run onto the run, so the template builds one view for the
 * pair and not two. An Arabic page has many runs, and the extra views cost it about 150 ms of
 * blocking time on a phone. The DOM a reader gets is the same.
 */
export function foldLead(tokens: readonly InlineToken[]): InlineToken[] {
  const folded: InlineToken[] = [];
  for (const token of tokens) {
    const previous = folded.at(-1);
    if (token.type === 'bdi' && previous?.type === 'text') {
      folded[folded.length - 1] = { ...token, lead: previous.text };
    } else folded.push(token);
  }
  return folded;
}

/** Plain text for meta tags and JSON-LD: markup removed, placeholders kept. */
export function toPlainText(source: string): string {
  return parseInline(source)
    .map((t) => t.text)
    .join('');
}
