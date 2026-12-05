import type { IconType } from 'react-icons';
import { MdAssignment, MdAssignmentInd, MdDashboard, MdFolder, MdManageAccounts, MdSchedule } from 'react-icons/md';
import type { Role } from 'lib/api/types';

export type NavKey = 'dashboard' | 'projects' | 'myTasks' | 'availableTasks' | 'myTime' | 'users';
export type NavItem = { key: NavKey; href: string; icon: IconType; roles?: readonly Role[] };

// contracts/ui-routes.md "App routes". `roles` limits an entry to those roles (the page and the
// API still check access themselves).
export const NAV_ITEMS: NavItem[] = [
  { key: 'dashboard', href: '/dashboard', icon: MdDashboard },
  { key: 'projects', href: '/projects', icon: MdFolder },
  { key: 'myTasks', href: '/my/tasks', icon: MdAssignmentInd },
  { key: 'availableTasks', href: '/my/available', icon: MdAssignment },
  { key: 'myTime', href: '/my/time', icon: MdSchedule },
  { key: 'users', href: '/admin/users', icon: MdManageAccounts, roles: ['Admin'] },
];

export const isActive = (pathname: string, href: string) => pathname === href || pathname.startsWith(`${href}/`);
