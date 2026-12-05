'use client';

import { useTranslations } from 'next-intl';
import { MdCheckCircle, MdClose, MdError, MdInfo } from 'react-icons/md';
import { useToastStore } from 'stores/StoreProvider';
import { cx } from 'lib/cx';
import { useMessage } from './useMessage';

const ICONS = { success: MdCheckCircle, error: MdError, info: MdInfo };
const TONES = {
  success: 'border-green-200 dark:border-green-900',
  error: 'border-red-200 dark:border-red-900',
  info: 'border-gray-200 dark:border-navy-600',
};

/** Renders toast-store items; message keys are translated at render time. */
export function Toaster() {
  const items = useToastStore((s) => s.items);
  const dismiss = useToastStore((s) => s.dismiss);
  const t = useTranslations('common');
  const tr = useMessage();
  return (
    <div aria-live="polite" className="pointer-events-none fixed bottom-4 end-4 start-4 z-[60] flex flex-col items-end gap-2 sm:start-auto sm:w-96">
      {items.map((toast) => {
        const Icon = ICONS[toast.kind];
        return (
          <div
            key={toast.id}
            role={toast.kind === 'error' ? 'alert' : 'status'}
            className={cx('pointer-events-auto flex w-full items-start gap-3 rounded-xl border bg-white p-3 shadow-lg dark:bg-navy-800', TONES[toast.kind])}
          >
            <Icon aria-hidden="true" className={cx('mt-0.5 h-5 w-5 shrink-0', toast.kind === 'error' ? 'text-red-600' : toast.kind === 'success' ? 'text-green-600' : 'text-brand-500')} />
            <div className="flex-1 text-sm text-navy-700 dark:text-white">
              <p>{tr(toast.messageKey, toast.values)}</p>
              {toast.detail && (
                <p className="mt-1 text-xs text-gray-600 dark:text-gray-400" lang="en" dir="ltr">
                  <bdi>{toast.detail}</bdi>
                </p>
              )}
            </div>
            <button type="button" onClick={() => dismiss(toast.id)} aria-label={t('dismiss')} className="rounded p-0.5 text-gray-500 hover:bg-gray-100 dark:hover:bg-navy-700">
              <MdClose aria-hidden="true" className="h-4 w-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
}

/** `const toast = useToast(); toast.success('common.saved')`. */
export function useToast() {
  const push = useToastStore((s) => s.push);
  return {
    success: (messageKey: string, values?: Record<string, string | number>) => push({ kind: 'success', messageKey, values }),
    info: (messageKey: string, values?: Record<string, string | number>) => push({ kind: 'info', messageKey, values }),
    error: (messageKey: string, detail?: string, values?: Record<string, string | number>) => push({ kind: 'error', messageKey, detail, values }),
  };
}
