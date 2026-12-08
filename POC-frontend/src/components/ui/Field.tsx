'use client';

import { useId, useState, type InputHTMLAttributes, type ReactNode, type Ref, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import { useTranslations } from 'next-intl';
import { MdVisibility, MdVisibilityOff } from 'react-icons/md';
import { cx } from 'lib/cx';
import { useMessage, type MessageValues } from './useMessage';

/** A message key (with optional values), as produced by zod schemas and lib/forms. */
export type FieldErrorLike = { message?: string } | string | undefined | null;

const controlClass = (invalid: boolean) =>
  cx(
    'w-full rounded-xl border bg-white px-3 py-2.5 text-sm text-navy-700 outline-none transition placeholder:text-gray-400',
    'focus:border-brand-500 dark:bg-navy-900 dark:text-white dark:placeholder:text-gray-500',
    invalid ? 'border-red-500 dark:border-red-400' : 'border-gray-200 dark:border-navy-600',
  );

type FieldProps = {
  label: ReactNode;
  error?: FieldErrorLike;
  errorValues?: MessageValues;
  hint?: ReactNode;
  optional?: boolean;
  className?: string;
  children: (ids: { id: string; describedBy: string | undefined; invalid: boolean }) => ReactNode;
};

/** Label + control + translated error/hint, wired with aria attributes. */
export function Field({ label, error, errorValues, hint, optional, className, children }: FieldProps) {
  const id = useId();
  const tr = useMessage();
  const t = useTranslations('common');
  const key = typeof error === 'string' ? error : error?.message;
  const invalid = !!key;
  const errorId = `${id}-error`;
  const hintId = `${id}-hint`;
  const describedBy = [invalid ? errorId : null, hint ? hintId : null].filter(Boolean).join(' ') || undefined;
  return (
    <div className={cx('flex flex-col gap-1.5', className)}>
      <label htmlFor={id} className="text-sm font-medium text-navy-700 dark:text-white">
        {label}
        {optional && <span className="ms-1 text-xs font-normal text-gray-500">({t('optional')})</span>}
      </label>
      {children({ id, describedBy, invalid })}
      {hint && !invalid && (
        <p id={hintId} className="text-xs text-gray-600 dark:text-gray-400">
          {hint}
        </p>
      )}
      {invalid && (
        <p id={errorId} role="alert" className="text-xs font-medium text-red-600 dark:text-red-400">
          {tr(key, errorValues)}
        </p>
      )}
    </div>
  );
}

type Ctl = { invalid?: boolean };

export function Input({ invalid = false, className, ref, ...rest }: InputHTMLAttributes<HTMLInputElement> & Ctl & { ref?: Ref<HTMLInputElement> }) {
  return <input ref={ref} aria-invalid={invalid || undefined} className={cx(controlClass(invalid), className)} {...rest} />;
}

/**
 * Password input with an eye button that shows or hides the value. The button sits at the inline end, so it
 * flips side in right-to-left languages, and it never submits the form.
 */
export function PasswordInput({
  invalid = false,
  className,
  ref,
  ...rest
}: Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> & Ctl & { ref?: Ref<HTMLInputElement> }) {
  const t = useTranslations('common');
  const [visible, setVisible] = useState(false);
  return (
    <div className="relative">
      <input
        ref={ref}
        type={visible ? 'text' : 'password'}
        aria-invalid={invalid || undefined}
        className={cx(controlClass(invalid), 'pe-11', className)}
        {...rest}
      />
      <button
        type="button"
        onClick={() => setVisible((v) => !v)}
        disabled={rest.disabled}
        aria-label={visible ? t('hidePassword') : t('showPassword')}
        aria-pressed={visible}
        title={visible ? t('hidePassword') : t('showPassword')}
        className="absolute inset-y-0 end-0 flex w-10 items-center justify-center rounded-e-xl text-gray-500 outline-none hover:text-navy-700 focus-visible:ring-2 focus-visible:ring-brand-500 disabled:opacity-50 dark:text-gray-400 dark:hover:text-white"
      >
        {visible ? <MdVisibilityOff aria-hidden="true" className="h-5 w-5" /> : <MdVisibility aria-hidden="true" className="h-5 w-5" />}
      </button>
    </div>
  );
}

export function Select({ invalid = false, className, ref, ...rest }: SelectHTMLAttributes<HTMLSelectElement> & Ctl & { ref?: Ref<HTMLSelectElement> }) {
  return <select ref={ref} aria-invalid={invalid || undefined} className={cx(controlClass(invalid), className)} {...rest} />;
}

export function Textarea({ invalid = false, className, ref, ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement> & Ctl & { ref?: Ref<HTMLTextAreaElement> }) {
  return <textarea ref={ref} aria-invalid={invalid || undefined} className={cx(controlClass(invalid), 'min-h-24', className)} {...rest} />;
}

/** Form-level error shown at the top of a form (data-model.md §5). */
export function FormError({ messageKey, detail }: { messageKey?: string | null; detail?: string }) {
  const tr = useMessage();
  if (!messageKey) return null;
  return (
    <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-900 dark:bg-red-950 dark:text-red-200">
      <p>{tr(messageKey)}</p>
      {detail && (
        <p className="mt-1 text-xs opacity-80" lang="en" dir="ltr">
          <bdi>{detail}</bdi>
        </p>
      )}
    </div>
  );
}
