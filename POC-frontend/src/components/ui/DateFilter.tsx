'use client';

import { useState, type InputHTMLAttributes } from 'react';
import { Input } from './Field';

const YMD = /^\d{4}-\d{2}-\d{2}$/;

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type'> & {
  value: string;
  /** Called with a complete YYYY-MM-DD date, or null when the field is cleared. */
  onCommit: (value: string | null) => void;
};

/**
 * A date filter bound to the URL. Typing keeps a local draft; only a complete date (or clearing
 * the field on blur) is committed, so partial input never rewrites the address.
 */
export function DateFilter({ value, onCommit, onBlur, ...rest }: Props) {
  const [draft, setDraft] = useState(value);
  const [synced, setSynced] = useState(value);
  if (value !== synced) {
    // The URL changed elsewhere (e.g. "Clear filters"): adopt it.
    setSynced(value);
    setDraft(value);
  }
  return (
    <Input
      type="date"
      value={draft}
      onChange={(e) => {
        setDraft(e.target.value);
        if (YMD.test(e.target.value) && e.target.value !== value) onCommit(e.target.value);
      }}
      onBlur={(e) => {
        if (!draft && value) onCommit(null);
        onBlur?.(e);
      }}
      {...rest}
    />
  );
}
