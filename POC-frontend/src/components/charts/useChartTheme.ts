'use client';

import { useEffect, useState } from 'react';
import { useLocale } from 'next-intl';
import { dirOf, type Locale } from 'i18n/locale';
import { CHROME, SERIES } from './palette';

const isDarkNow = () => typeof document !== 'undefined' && document.documentElement.classList.contains('dark');

/** The selected (not inverted) light or dark chart palette, following the `dark` class on <html>. */
export function useChartTheme() {
  const [dark, setDark] = useState(isDarkNow);
  const rtl = dirOf(useLocale() as Locale) === 'rtl';
  useEffect(() => {
    const observer = new MutationObserver(() => setDark(isDarkNow()));
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => observer.disconnect();
  }, []);
  const mode = dark ? 'dark' : 'light';
  return { mode, rtl, series: SERIES[mode], chrome: CHROME[mode] } as const;
}
