import { describe, expect, it } from 'vitest';
import { matchPeople, mentionName, mentionQueryAt, parseMentions, toEditorText, toStoredContent } from 'lib/mentions';

describe('mentions', () => {
  it('splits stored content into text and mentions', () => {
    expect(parseMentions('Hi @[Ann Lee](u1), see @[Bo](u2).')).toEqual([
      { kind: 'text', text: 'Hi ' },
      { kind: 'mention', name: 'Ann Lee', id: 'u1' },
      { kind: 'text', text: ', see ' },
      { kind: 'mention', name: 'Bo', id: 'u2' },
      { kind: 'text', text: '.' },
    ]);
    expect(parseMentions('no mentions @here')).toEqual([{ kind: 'text', text: 'no mentions @here' }]);
  });

  it('round-trips between stored content and editor text', () => {
    const stored = 'Hi @[Ann Lee](u1) and @[Ann](u2)';
    const { text, mentions } = toEditorText(stored);
    expect(text).toBe('Hi @Ann Lee and @Ann');
    expect(toStoredContent(text, mentions)).toBe(stored);
  });

  it('only converts intact names that do not run into more letters', () => {
    const mentions = new Map([['Ann', 'u2']]);
    expect(toStoredContent('@Annie and @Ann, and @Ann', mentions)).toBe('@Annie and @[Ann](u2), and @[Ann](u2)');
    expect(toStoredContent('@An', mentions)).toBe('@An');
  });

  it('finds the @query being typed at the caret', () => {
    expect(mentionQueryAt('Hello @an', 9)).toEqual({ start: 6, query: 'an' });
    expect(mentionQueryAt('@', 1)).toEqual({ start: 0, query: '' });
    expect(mentionQueryAt('mail me@x', 9)).toBeNull();
    expect(mentionQueryAt('@ann done', 9)).toBeNull();
  });

  it('ranks name-start matches first and strips markup characters from names', () => {
    const people = [
      { id: '1', displayName: 'Mona Member' },
      { id: '2', displayName: 'Omar Other' },
      { id: '3', displayName: 'Ramona Moe' },
    ];
    expect(matchPeople(people, 'mo').map((p) => p.id)).toEqual(['1', '3']);
    expect(matchPeople(people, 'mon').map((p) => p.id)).toEqual(['1', '3']);
    expect(mentionName('Ann [Ops] (x)')).toBe('Ann Ops x');
  });
});
