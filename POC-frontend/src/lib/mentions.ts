/**
 * Comment mentions. Stored content carries `@[Display Name](userId)` (the server reads the ids to notify
 * the people mentioned); the editor shows the friendlier `@Display Name` and converts back on submit.
 */
const MARKUP = /@\[([^[\]\r\n]{1,200})\]\(([^()\s]{1,64})\)/g;

export type MentionPerson = { id: string; displayName: string };
export type Segment = { kind: 'text'; text: string } | { kind: 'mention'; name: string; id: string };

/** A display name made safe to embed in the markup. */
export const mentionName = (displayName: string) => displayName.replace(/[[\]()\r\n]/g, '').trim();

/** Splits stored content into plain text and mentions, for rendering. */
export function parseMentions(content: string): Segment[] {
  const out: Segment[] = [];
  let last = 0;
  for (const m of content.matchAll(MARKUP)) {
    if (m.index > last) out.push({ kind: 'text', text: content.slice(last, m.index) });
    out.push({ kind: 'mention', name: m[1], id: m[2] });
    last = m.index + m[0].length;
  }
  if (last < content.length) out.push({ kind: 'text', text: content.slice(last) });
  return out;
}

/** Stored content → editor text, plus the name → id map needed to convert it back. */
export function toEditorText(content: string): { text: string; mentions: Map<string, string> } {
  const mentions = new Map<string, string>();
  const text = content.replace(MARKUP, (_, name: string, id: string) => {
    mentions.set(name, id);
    return `@${name}`;
  });
  return { text, mentions };
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Editor text → stored content: every `@Name` picked from the list (and still intact) becomes markup. */
export function toStoredContent(text: string, mentions: ReadonlyMap<string, string>): string {
  if (mentions.size === 0) return text;
  // Longest names first so "@Ann Lee" wins over "@Ann"; a name must not run into further letters.
  const names = [...mentions.keys()].sort((a, b) => b.length - a.length).map(escapeRe);
  const re = new RegExp(`@(${names.join('|')})(?![\\p{L}\\p{N}_])`, 'gu');
  return text.replace(re, (_, name: string) => `@[${name}](${mentions.get(name)})`);
}

/** The `@query` being typed at the caret, if any. */
export function mentionQueryAt(text: string, caret: number): { start: number; query: string } | null {
  const m = /(?:^|[\s(])@([^\s@[\]()]{0,30})$/u.exec(text.slice(0, caret));
  if (!m) return null;
  return { start: caret - m[1].length - 1, query: m[1] };
}

/** People whose name matches the query (case-insensitive, any word start or anywhere), best first. */
export function matchPeople(people: MentionPerson[], query: string, limit = 6): MentionPerson[] {
  const q = query.toLocaleLowerCase();
  const scored = people
    .map((p) => {
      const name = p.displayName.toLocaleLowerCase();
      const score = name.startsWith(q) ? 0 : name.split(/\s+/).some((w) => w.startsWith(q)) ? 1 : name.includes(q) ? 2 : -1;
      return { p, score };
    })
    .filter((x) => x.score >= 0)
    .sort((a, b) => a.score - b.score || a.p.displayName.localeCompare(b.p.displayName));
  return scored.slice(0, limit).map((x) => x.p);
}
