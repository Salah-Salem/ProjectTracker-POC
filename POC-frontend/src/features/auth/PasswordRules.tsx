'use client';

import { useTranslations } from 'next-intl';
import { MdCheckCircle, MdRadioButtonUnchecked } from 'react-icons/md';
import { PASSWORD_RULES } from './schemas';

/** research R6: the password rules as a live checklist (guidance; the service decides). */
export function PasswordRules({ id, value }: { id: string; value: string }) {
  const t = useTranslations('auth.passwordRules');
  return (
    <div id={id} className="flex flex-col gap-1">
      <p className="text-xs text-gray-600 dark:text-gray-400">{t('intro')}</p>
      <ul className="flex flex-col gap-1">
        {PASSWORD_RULES.map((rule) => {
          const met = rule.test(value);
          return (
            <li key={rule.key} className={met ? 'flex items-center gap-1.5 text-xs text-green-700 dark:text-green-400' : 'flex items-center gap-1.5 text-xs text-gray-600 dark:text-gray-400'}>
              {met ? <MdCheckCircle aria-hidden="true" className="h-4 w-4" /> : <MdRadioButtonUnchecked aria-hidden="true" className="h-4 w-4" />}
              <span>{t(rule.key)}</span>
              <span className="sr-only">{met ? t('met') : t('notMet')}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
