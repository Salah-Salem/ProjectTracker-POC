'use client';

import type { ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { Column } from 'primereact/column';
import { DataTable as PrimeDataTable, type DataTablePassThroughOptions } from 'primereact/datatable';
import { MdArrowDownward, MdArrowUpward, MdUnfoldMore } from 'react-icons/md';
import { cx } from 'lib/cx';
import { Pagination, type PaginationProps } from './Pagination';

export type DataTableColumn<T> = {
  /** Unique id; also the sort field sent to `onSort` when `sortable`. */
  id: string;
  header: ReactNode;
  cell: (row: T) => ReactNode;
  align?: 'start' | 'end';
  sortable?: boolean;
  /** Keeps the header for screen readers only (e.g. an actions column). */
  srOnlyHeader?: boolean;
  /** Extra classes for this column's header and body cells (widths, wrapping…). */
  className?: string;
};

export type DataTableSort = { field: string; order: 'asc' | 'desc' };

export type DataTableProps<T> = {
  rows: T[];
  columns: DataTableColumn<T>[];
  /** Property (or dotted path, e.g. `user.id`) that uniquely identifies a row. */
  dataKey: string;
  /** Accessible name of the table. */
  label: string;
  /** Server-side paging; omit for an unpaged table. */
  pagination?: Omit<PaginationProps, 'className'>;
  /** Server-side sort: click cycles ascending → descending → none. */
  sort?: DataTableSort | null;
  onSort?: (sort: DataTableSort | null) => void;
  /** Extra attributes for each `<tr>`, e.g. `data-*` hooks. */
  rowAttributes?: (row: T) => Record<string, string | undefined>;
  rowClassName?: (row: T) => string | undefined;
  /** Compact rows without side padding, for tables inside a padded card. */
  dense?: boolean;
  /** Message for an empty page (lists usually show an `EmptyState` before rendering the table). */
  emptyMessage?: ReactNode;
};

const ALIGN = { start: 'text-start', end: 'text-end' } as const;

type SortDir = 'ascending' | 'descending' | 'none';

/** Click cycles ascending → descending → none. */
const nextSort = (field: string, dir: SortDir): DataTableSort | null =>
  dir === 'none' ? { field, order: 'asc' } : dir === 'ascending' ? { field, order: 'desc' } : null;

function SortButton({ column, dir, onClick }: { column: ReactNode; dir: SortDir; onClick: () => void }) {
  const t = useTranslations('common');
  const Icon = dir === 'ascending' ? MdArrowUpward : dir === 'descending' ? MdArrowDownward : MdUnfoldMore;
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={typeof column === 'string' ? t('sortBy', { column }) : undefined}
      className="inline-flex items-center gap-1 uppercase hover:text-navy-700 dark:hover:text-white"
    >
      {column}
      <Icon aria-hidden="true" className="h-4 w-4" />
    </button>
  );
}

/**
 * Shared data table built on PrimeReact's `DataTable` in unstyled mode: every element is styled
 * with the app's Tailwind tokens (dark mode, RTL), sorting and paging are server-side (the parent
 * owns the state, usually in the URL), and paging uses the shared `Pagination`.
 */
export function DataTable<T extends object>({
  rows,
  columns,
  dataKey,
  label,
  pagination,
  sort,
  onSort,
  rowAttributes,
  rowClassName,
  dense = false,
  emptyMessage,
}: DataTableProps<T>) {
  const x = dense ? 'px-2 first:ps-0 last:pe-0' : 'px-5';

  const pt: DataTablePassThroughOptions = {
    root: { className: 'w-full' },
    wrapper: { className: 'overflow-x-auto' },
    table: { className: 'w-full border-collapse text-sm', 'aria-label': label } as DataTablePassThroughOptions['table'],
    thead: {
      className: cx(
        'border-b border-gray-100 text-xs text-gray-600 dark:border-navy-700 dark:text-gray-400',
        !dense && 'font-semibold uppercase tracking-wide',
      ),
    },
    bodyRow: ({ context }: { context: { index: number } }) => {
      const row = rows[context.index];
      return {
        ...(row && rowAttributes ? rowAttributes(row) : {}),
        className: cx(
          'border-b border-gray-100 last:border-b-0 dark:border-navy-700',
          !dense && 'relative hover:bg-lightPrimary dark:hover:bg-navy-700/40',
        ),
      };
    },
    emptyMessage: { className: 'text-center text-gray-600 dark:text-gray-400' },
  };

  return (
    <>
      <PrimeDataTable
        unstyled
        value={rows}
        dataKey={dataKey}
        rowClassName={rowClassName ? (row: T) => rowClassName(row) ?? '' : undefined}
        emptyMessage={emptyMessage}
        pt={pt}
      >
        {columns.map((c) => {
          const sortable = !!c.sortable && !!onSort;
          const dir = sort?.field === c.id ? (sort.order === 'asc' ? 'ascending' : 'descending') : 'none';
          return (
            <Column
              key={c.id}
              field={c.id}
              columnKey={c.id}
              body={(row: T) => c.cell(row)}
              header={
                sortable ? (
                  <SortButton column={c.header} dir={dir} onClick={() => onSort(nextSort(c.id, dir))} />
                ) : c.srOnlyHeader ? (
                  <span className="sr-only">{c.header}</span>
                ) : (
                  c.header
                )
              }
              pt={{
                headerCell: {
                  className: cx(x, dense ? 'py-2 font-medium' : 'py-3', ALIGN[c.align ?? 'start'], c.className),
                  ...(sortable ? { 'aria-sort': dir } : {}),
                },
                bodyCell: { className: cx(x, dense ? 'py-2' : 'py-4', 'align-middle', ALIGN[c.align ?? 'start'], c.className) },
              }}
            />
          );
        })}
      </PrimeDataTable>
      {pagination && <Pagination {...pagination} className={dense ? undefined : 'px-5 pb-4'} />}
    </>
  );
}
