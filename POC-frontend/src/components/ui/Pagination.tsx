'use client';

import { useTranslations } from 'next-intl';
import { MdChevronLeft, MdChevronRight } from 'react-icons/md';
import { Button } from './Button';

export function Pagination({ page, pageSize, total, onChange }: { page: number; pageSize: number; total: number; onChange: (page: number) => void }) {
  const t = useTranslations('common');
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  if (totalPages <= 1) return null;
  return (
    <nav aria-label={t('pagination')} className="flex items-center justify-between gap-3 pt-4 text-sm">
      <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => onChange(page - 1)}>
        <MdChevronLeft aria-hidden="true" className="h-4 w-4 rtl:-scale-x-100" />
        {t('previous')}
      </Button>
      <span className="text-gray-600 dark:text-gray-400">{t('pageOf', { page, totalPages })}</span>
      <Button variant="secondary" size="sm" disabled={page >= totalPages} onClick={() => onChange(page + 1)}>
        {t('next')}
        <MdChevronRight aria-hidden="true" className="h-4 w-4 rtl:-scale-x-100" />
      </Button>
    </nav>
  );
}
