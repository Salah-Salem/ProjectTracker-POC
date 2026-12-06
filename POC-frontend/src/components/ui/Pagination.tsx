'use client';

import { useTranslations } from 'next-intl';
import { Paginator, type PaginatorTemplateOptions } from 'primereact/paginator';
import { MdChevronLeft, MdChevronRight } from 'react-icons/md';
import { cx } from 'lib/cx';
import { Button } from './Button';

export type PaginationProps = {
  /** 1-based page number. */
  page: number;
  pageSize: number;
  total: number;
  onChange: (page: number) => void;
  className?: string;
};

/**
 * Shared server-side pager built on PrimeReact's `Paginator` (unstyled, styled with the app's
 * Tailwind tokens so it follows dark mode and RTL). Hidden when everything fits on one page.
 */
export function Pagination({ page, pageSize, total, onChange, className }: PaginationProps) {
  const t = useTranslations('common');
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  if (totalPages <= 1) return null;

  const template: PaginatorTemplateOptions = {
    layout: 'CurrentPageReport PrevPageLink PageLinks NextPageLink',
    CurrentPageReport: (o) => (
      <span className="me-auto text-gray-600 dark:text-gray-400">{t('pageOf', { page: o.currentPage, totalPages: o.totalPages })}</span>
    ),
    PrevPageLink: (o) => (
      <Button variant="secondary" size="sm" disabled={o.disabled} onClick={o.onClick}>
        <MdChevronLeft aria-hidden="true" className="h-4 w-4 rtl:-scale-x-100" />
        {t('previous')}
      </Button>
    ),
    PageLinks: (o) => {
      const current = o.page === o.currentPage;
      return (
        <button
          type="button"
          onClick={o.onClick}
          aria-current={current ? 'page' : undefined}
          aria-label={t('goToPage', { page: o.page + 1 })}
          className={cx(
            'hidden h-8 min-w-8 items-center justify-center rounded-lg px-2 text-sm font-medium tabular-nums transition sm:inline-flex',
            current
              ? 'bg-brand-500 text-white dark:bg-brand-400'
              : 'text-navy-700 hover:bg-gray-100 dark:text-white dark:hover:bg-navy-700',
          )}
        >
          {o.page + 1}
        </button>
      );
    },
    NextPageLink: (o) => (
      <Button variant="secondary" size="sm" disabled={o.disabled} onClick={o.onClick}>
        {t('next')}
        <MdChevronRight aria-hidden="true" className="h-4 w-4 rtl:-scale-x-100" />
      </Button>
    ),
  };

  return (
    <nav aria-label={t('pagination')} className={cx('pt-4 text-sm', className)}>
      <Paginator
        unstyled
        first={(page - 1) * pageSize}
        rows={pageSize}
        totalRecords={total}
        pageLinkSize={5}
        template={template}
        onPageChange={(e) => onChange(e.page + 1)}
        pt={{ root: { className: 'flex flex-wrap items-center justify-end gap-2' }, pages: { className: 'flex items-center gap-1' } }}
      />
    </nav>
  );
}
