import type { ReactNode } from 'react';
import { AppShell } from 'components/shell/AppShell';
import { UserMenu } from 'components/shell/UserMenu';

export default function AppLayout({ children }: { children: ReactNode }) {
  return <AppShell userMenu={<UserMenu />}>{children}</AppShell>;
}
