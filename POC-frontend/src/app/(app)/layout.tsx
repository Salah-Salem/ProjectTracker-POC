import type { ReactNode } from 'react';
import { AppShell } from 'components/shell/AppShell';
import { UserMenu } from 'components/shell/UserMenu';
import { NotificationBell } from 'features/notifications/NotificationBell';

export default function AppLayout({ children }: { children: ReactNode }) {
  return (
    <AppShell
      userMenu={
        <>
          <NotificationBell />
          <UserMenu />
        </>
      }
    >
      {children}
    </AppShell>
  );
}
