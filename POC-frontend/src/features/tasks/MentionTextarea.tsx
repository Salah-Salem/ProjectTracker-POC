'use client';

import { useId, useRef, useState, type KeyboardEvent } from 'react';
import { useTranslations } from 'next-intl';
import { cx } from 'lib/cx';
import { matchPeople, mentionName, mentionQueryAt, type MentionPerson } from 'lib/mentions';
import { Textarea } from 'components/ui';

type Props = {
  id: string;
  describedBy?: string;
  invalid?: boolean;
  value: string;
  onChange: (value: string) => void;
  onBlur?: () => void;
  people: MentionPerson[];
  /** Names picked from the list → user ids; read on submit to turn `@Name` back into mentions. */
  mentions: Map<string, string>;
  autoFocus?: boolean;
};

/** A textarea where typing `@` suggests project members to mention (combobox pattern). */
export function MentionTextarea({ id, describedBy, invalid, value, onChange, onBlur, people, mentions, autoFocus }: Props) {
  const t = useTranslations('tasks.comments');
  const listId = useId();
  const ref = useRef<HTMLTextAreaElement>(null);
  const [query, setQuery] = useState<{ start: number; query: string } | null>(null);
  const [active, setActive] = useState(0);
  const matches = query ? matchPeople(people, query.query) : [];
  const open = matches.length > 0;

  const track = (el: HTMLTextAreaElement) => {
    const next = el.selectionStart === el.selectionEnd ? mentionQueryAt(el.value, el.selectionStart) : null;
    setQuery((prev) => (prev?.start === next?.start && prev?.query === next?.query ? prev : next));
    if (next?.query !== query?.query) setActive(0);
  };

  const pick = (person: MentionPerson) => {
    const el = ref.current;
    if (!el || !query) return;
    const name = mentionName(person.displayName);
    mentions.set(name, person.id);
    const caret = el.selectionStart;
    const insert = `@${name} `;
    const next = value.slice(0, query.start) + insert + value.slice(caret);
    onChange(next);
    setQuery(null);
    const at = query.start + insert.length;
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(at, at);
    });
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (!open) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const step = e.key === 'ArrowDown' ? 1 : -1;
      setActive((i) => (i + step + matches.length) % matches.length);
    } else if (e.key === 'Enter' || e.key === 'Tab') {
      e.preventDefault();
      pick(matches[Math.min(active, matches.length - 1)]);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      setQuery(null);
    }
  };

  const optionId = (i: number) => `${listId}-opt-${i}`;

  return (
    <div className="relative">
      <Textarea
        ref={ref}
        id={id}
        aria-describedby={describedBy}
        invalid={invalid}
        value={value}
        autoFocus={autoFocus}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-activedescendant={open ? optionId(Math.min(active, matches.length - 1)) : undefined}
        placeholder={t('mentionHint')}
        onChange={(e) => {
          onChange(e.target.value);
          track(e.target);
        }}
        onKeyDown={onKeyDown}
        onKeyUp={(e) => {
          if (!['ArrowDown', 'ArrowUp', 'Enter', 'Tab', 'Escape'].includes(e.key) || !open) track(e.currentTarget);
        }}
        onClick={(e) => track(e.currentTarget)}
        onBlur={() => {
          setQuery(null);
          onBlur?.();
        }}
      />
      {open && (
        <ul
          id={listId}
          role="listbox"
          aria-label={t('mentionList')}
          className="absolute inset-x-0 top-full z-20 mt-1 max-h-60 overflow-auto rounded-xl border border-gray-200 bg-white py-1 shadow-lg dark:border-navy-600 dark:bg-navy-800"
        >
          {matches.map((p, i) => (
            <li
              key={p.id}
              id={optionId(i)}
              role="option"
              aria-selected={i === active}
              // Keep focus in the textarea so the caret position survives the click.
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => pick(p)}
              onMouseEnter={() => setActive(i)}
              className={cx(
                'cursor-pointer px-3 py-1.5 text-sm text-navy-700 dark:text-white',
                i === active && 'bg-brand-50 text-brand-600 dark:bg-navy-700',
              )}
            >
              <bdi>{p.displayName}</bdi>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
