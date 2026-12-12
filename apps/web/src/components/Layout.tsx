import { useEffect, useMemo, useState } from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  ActivityIcon,
  AlertCircleIcon,
  AlertTriangle,
  BriefcaseIcon,
  CalendarClockIcon,
  CalendarDaysIcon,
  ChartBarIcon,
  CheckCircle2Icon,
  ClockIcon,
  FileTextIcon,
  LayoutDashboardIcon,
  LogOut,
  Menu,
  Moon,
  PlusCircleIcon,
  Send,
  SendIcon,
  SettingsIcon,
  ShieldAlertIcon,
  SlidersIcon,
  SparklesIcon,
  Sun,
  X,
  XCircleIcon,
} from 'lucide-react';
import { api } from '../lib/api.ts';
import { useAuth } from './AuthProvider.tsx';
import {
  MultiLevelCollapsibleMenu,
  type NavItem,
} from './ui/multi-level-collapsible-menu.tsx';

const DEFAULT_OPEN_IDS = new Set([
  'dashboard-group',
  'content-studio',
  'posts-history',
  'publishing-queue',
]);

export function Layout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [darkMode, setDarkMode] = useState(
    () => localStorage.getItem('postpilot_theme') !== 'light',
  );

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    localStorage.setItem('postpilot_theme', darkMode ? 'dark' : 'light');
  }, [darkMode]);

  const { data: mockSettings } = useQuery({
    queryKey: ['mock-settings'],
    queryFn: () => api.getMockSettings(),
    refetchInterval: 10000,
  });

  const { data: stats } = useQuery({
    queryKey: ['dashboard-stats'],
    queryFn: () => api.getDashboardStats(),
    refetchInterval: 10000,
  });

  const navItems: NavItem[] = useMemo(
    () => [
      {
        id: 'dashboard-group',
        name: 'Dashboard',
        icon: <LayoutDashboardIcon />,
        items: [
          {
            id: 'overview',
            name: 'Overview',
            icon: <ChartBarIcon />,
            to: '/',
          },
          {
            id: 'analytics',
            name: 'Analytics & KPIs',
            icon: <ActivityIcon />,
            to: '/#analytics',
          },
        ],
      },
      {
        id: 'content-studio',
        name: 'Content Studio',
        icon: <SparklesIcon />,
        items: [
          {
            id: 'create-post',
            name: 'Create Post',
            icon: <PlusCircleIcon />,
            to: '/create',
          },
          {
            id: 'posts-history',
            name: 'Posts & History',
            icon: <FileTextIcon />,
            items: [
              {
                id: 'posts-all',
                name: 'All Posts',
                icon: <FileTextIcon />,
                to: '/posts',
                badge: stats?.kpis.totalPosts,
              },
              {
                id: 'posts-draft',
                name: 'Drafts',
                icon: <ClockIcon />,
                to: '/posts?status=DRAFT',
              },
              {
                id: 'posts-pending',
                name: 'Pending Approval',
                icon: <ShieldAlertIcon />,
                to: '/posts?status=PENDING_APPROVAL',
                badge: stats?.kpis.pendingApproval || undefined,
              },
              {
                id: 'posts-approved',
                name: 'Approved',
                icon: <CheckCircle2Icon />,
                to: '/posts?status=APPROVED',
              },
              {
                id: 'posts-rejected',
                name: 'Rejected',
                icon: <XCircleIcon />,
                to: '/posts?status=REJECTED',
              },
            ],
          },
        ],
      },
      {
        id: 'publishing-queue',
        name: 'Publishing Queue',
        icon: <SendIcon />,
        items: [
          {
            id: 'jobs-all',
            name: 'All Jobs',
            icon: <ActivityIcon />,
            to: '/jobs',
          },
          {
            id: 'content-calendar',
            name: 'Content Calendar',
            icon: <CalendarDaysIcon />,
            to: '/calendar',
          },
          {
            id: 'jobs-scheduled',
            name: 'Scheduled',
            icon: <CalendarClockIcon />,
            to: '/jobs?status=SCHEDULED',
            badge: stats?.kpis.scheduledPosts || undefined,
          },
          {
            id: 'jobs-published',
            name: 'Published',
            icon: <CheckCircle2Icon />,
            to: '/jobs?status=PUBLISHED',
            badge: stats?.kpis.publishedPosts || undefined,
          },
          {
            id: 'jobs-failed',
            name: 'Failed Jobs',
            icon: <AlertCircleIcon />,
            to: '/jobs?status=FAILED',
            badge: stats?.kpis.failedJobs || undefined,
          },
        ],
      },
      {
        id: 'settings-group',
        name: 'Settings',
        icon: <SettingsIcon />,
        items: [
          {
            id: 'settings-brands',
            name: 'Brand Profiles',
            icon: <BriefcaseIcon />,
            to: '/settings',
          },
          {
            id: 'settings-mock',
            name: 'Mock Provider',
            icon: <SlidersIcon />,
            to: '/settings#mock',
          },
        ],
      },
    ],
    [stats],
  );

  const selectedId = useMemo(() => {
    const params = new URLSearchParams(location.search);
    const status = params.get('status');

    if (location.pathname === '/') {
      return location.hash === '#analytics' ? 'analytics' : 'overview';
    }
    if (location.pathname === '/create') return 'create-post';
    if (location.pathname.startsWith('/posts')) {
      if (status === 'DRAFT') return 'posts-draft';
      if (status === 'PENDING_APPROVAL') return 'posts-pending';
      if (status === 'APPROVED') return 'posts-approved';
      if (status === 'REJECTED') return 'posts-rejected';
      return 'posts-all';
    }
    if (location.pathname === '/calendar') return 'content-calendar';
    if (location.pathname.startsWith('/jobs')) {
      if (status === 'SCHEDULED') return 'jobs-scheduled';
      if (status === 'PUBLISHED') return 'jobs-published';
      if (status === 'FAILED') return 'jobs-failed';
      return 'jobs-all';
    }
    if (location.pathname === '/settings') {
      return location.hash === '#mock' ? 'settings-mock' : 'settings-brands';
    }
    return null;
  }, [location.pathname, location.search, location.hash]);

  const handleSelectNav = (item: NavItem) => {
    if (item.to) {
      navigate(item.to);
      setSidebarOpen(false);
    }
  };

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  return (
    <div
      className={`flex min-h-screen ${
        darkMode
          ? 'bg-transparent text-slate-100'
          : 'bg-slate-50/75 text-slate-900 backdrop-blur-[2px]'
      }`}
    >
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-slate-900/50 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      <aside
        className={`neu-sidebar fixed inset-y-0 left-0 z-40 flex h-screen w-64 shrink-0 flex-col transition-transform lg:sticky lg:top-0 lg:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex h-16 items-center justify-between px-4">
          <Link to="/" className="neu-focus flex items-center gap-3 rounded-xl">
            <span
              className="neu-raised-sm flex h-9 w-9 items-center justify-center rounded-[14px]"
              style={{ color: 'var(--neu-accent)' }}
            >
              <Send className="h-4 w-4" />
            </span>
            <span
              className="text-base font-bold tracking-tight"
              style={{ color: 'var(--neu-text)' }}
            >
              PostPilot
            </span>
          </Link>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="neu-btn flex h-9 w-9 items-center justify-center rounded-[12px] lg:hidden"
            aria-label="Close navigation"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <nav
          className="neu-scroll flex-1 overflow-y-auto px-3 pb-4 pt-1"
          aria-label="Primary navigation"
        >
          <MultiLevelCollapsibleMenu
            items={navItems}
            selectedId={selectedId}
            defaultOpenIds={DEFAULT_OPEN_IDS}
            onSelect={handleSelectNav}
          />
        </nav>

        <div className="px-3 pb-3 pt-2">
          <div className="neu-pressed mb-2.5 rounded-[12px] px-3 py-2">
            <p
              className="truncate text-xs font-semibold"
              style={{ color: 'var(--neu-text)' }}
            >
              {user?.name}
            </p>
            <p
              className="truncate text-xs"
              style={{ color: 'var(--neu-muted)' }}
            >
              {user?.email}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setDarkMode((v) => !v)}
              className="neu-btn flex h-9 flex-1 items-center justify-center gap-1.5 px-2.5 text-xs font-medium"
            >
              {darkMode ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
              {darkMode ? 'Light' : 'Dark'}
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="neu-btn flex h-9 flex-1 items-center justify-center gap-1.5 px-2.5 text-xs font-medium"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign out
            </button>
          </div>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {(!mockSettings || mockSettings.provider === 'mock') && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
              <span className="font-semibold">MOCK PROVIDER ACTIVE</span>
              <span className="text-amber-800 dark:text-amber-300">
                MOCK – no real post is made to Facebook or Instagram.
                {mockSettings?.forceFail
                  ? ' Force Fail is currently ENABLED.'
                  : mockSettings
                    ? ` Simulated failure rate: ${Math.round(mockSettings.failureRate * 100)}%.`
                    : ''}
              </span>
            </div>
            <Link
              to="/settings"
              className="font-medium underline underline-offset-2 hover:text-amber-700 dark:hover:text-amber-100"
            >
              Configure in Settings
            </Link>
          </div>
        )}

        <header className="flex h-14 items-center justify-between px-4 lg:hidden">
          <button
            type="button"
            onClick={() => setSidebarOpen(true)}
            className="neu-btn flex h-9 w-9 items-center justify-center rounded-[12px]"
            aria-label="Open navigation"
          >
            <Menu className="h-4 w-4" />
          </button>
          <span className="text-sm font-semibold">PostPilot</span>
          <div className="w-9" />
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 p-4 sm:p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
