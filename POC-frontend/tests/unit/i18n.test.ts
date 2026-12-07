import { describe, expect, it } from 'vitest';
import en from '../../messages/en.json';
import ar from '../../messages/ar.json';
import { dirOf, resolveLocale } from 'i18n/locale';
import { formatDate, formatLocale } from 'lib/dates';

// data-model.md §10 — catalogue parity, resolution order, direction and digits.
type Tree = { [k: string]: string | Tree };

function flatten(tree: Tree, prefix = ''): Record<string, string> {
  return Object.entries(tree).reduce<Record<string, string>>((acc, [k, v]) => {
    const key = prefix ? `${prefix}.${k}` : k;
    if (typeof v === 'string') acc[key] = v;
    else Object.assign(acc, flatten(v, key));
    return acc;
  }, {});
}
// ICU argument names, e.g. "{count, plural, …}" → count; "{name}" → name.
const args = (msg: string) =>
  [...msg.matchAll(/\{\s*([A-Za-z_][A-Za-z0-9_]*)\s*(?:[,}])/g)].map((m) => m[1]).filter((v, i, a) => a.indexOf(v) === i).sort();

describe('message catalogues', () => {
  const fe = flatten(en as Tree);
  const fa = flatten(ar as Tree);

  it('have identical keys', () => {
    expect(Object.keys(fa).sort()).toEqual(Object.keys(fe).sort());
  });

  it('have no empty values', () => {
    expect(Object.entries(fe).filter(([, v]) => !v.trim())).toEqual([]);
    expect(Object.entries(fa).filter(([, v]) => !v.trim())).toEqual([]);
  });

  it('use the same ICU arguments in both languages', () => {
    const mismatched = Object.keys(fe).filter((k) => JSON.stringify(args(fe[k])) !== JSON.stringify(args(fa[k] ?? '')));
    expect(mismatched).toEqual([]);
  });

  it('translate every enum value', () => {
    const e = (en as unknown as { enums: Record<string, Record<string, string>> }).enums;
    expect(Object.keys(e.role).sort()).toEqual(['Admin', 'Member', 'ProjectManager', 'TeamLeader']);
    expect(Object.keys(e.taskStatus)).toEqual(['New', 'ToDo', 'Active', 'Resolved', 'Closed']);
    expect(Object.keys(e.projectStatus)).toHaveLength(6);
    expect(Object.keys(e.priority)).toHaveLength(4);
  });

  it('keep Arabic text Arabic (no untranslated copies of the English value)', () => {
    const copied = Object.keys(fe).filter((k) => /[A-Za-z]{3,}/.test(fe[k]) && fa[k] === fe[k]);
    expect(copied).toEqual([]);
  });
});

describe('resolveLocale', () => {
  it('prefers the cookie', () => {
    expect(resolveLocale('ar', 'en-US,en;q=0.9')).toBe('ar');
    expect(resolveLocale('en', 'ar-EG,ar;q=0.9')).toBe('en');
  });

  it('ignores an unsupported cookie value and falls back to Accept-Language', () => {
    expect(resolveLocale('fr', 'ar-EG,ar;q=0.9')).toBe('ar');
  });

  it('uses the first supported Accept-Language entry by quality', () => {
    expect(resolveLocale(undefined, 'ar-EG,ar;q=0.9')).toBe('ar');
    expect(resolveLocale(undefined, 'fr-FR,fr;q=0.9,ar;q=0.8,en;q=0.7')).toBe('ar');
    expect(resolveLocale(undefined, 'fr;q=0.9,en;q=0.95,ar;q=0.5')).toBe('en');
    expect(resolveLocale(undefined, 'fr')).toBe('en');
  });

  it('defaults to English', () => {
    expect(resolveLocale(undefined, null)).toBe('en');
    expect(resolveLocale(undefined, '')).toBe('en');
  });
});

describe('direction and digits', () => {
  it('maps locale to direction', () => {
    expect(dirOf('ar')).toBe('rtl');
    expect(dirOf('en')).toBe('ltr');
  });

  it('formats Arabic numbers and dates with Western digits', () => {
    expect(new Intl.NumberFormat(formatLocale('ar')).format(1234)).not.toMatch(/[٠-٩]/);
    expect(formatDate('2026-12-05', 'ar')).not.toMatch(/[٠-٩]/);
  });
});
