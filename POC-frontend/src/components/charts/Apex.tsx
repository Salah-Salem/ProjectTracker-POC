'use client';

import dynamic from 'next/dynamic';
import { Skeleton } from 'components/ui';

/** ApexCharts touches `window` on import, so it loads in the browser only (research R9). */
export const ApexChart = dynamic(() => import('react-apexcharts'), { ssr: false, loading: () => <Skeleton className="h-64 w-full" /> });
