import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  BedDouble,
  Bell,
  Bot,
  CalendarDays,
  CreditCard,
  FileBarChart2,
  FlaskConical,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Pill,
  QrCode,
  Search,
  Settings,
  Siren,
  Stethoscope,
  Sun,
  Users,
  X,
} from 'lucide-react';
import { useApp, type NavViewId } from '../../context/AppContext';
import { apiRequest } from '../../lib/api';
import type { UserRole } from '../../shared/types';
import { QrScannerModal } from '../patients/QrScannerModal';

interface NavItem {
  id: NavViewId;
  label: string;
  icon: React.FC<{ className?: string }>;
  roles: UserRole[];
}

const NAV_ITEMS: NavItem[] = [
  {
    id: 'dashboard',
    label: 'Dashboard',
    icon: LayoutDashboard,
    roles: ['admin', 'doctor', 'receptionist', 'pharmacist', 'patient'],
  },
  {
    id: 'patients',
    label: 'Patients',
    icon: Users,
    roles: ['admin', 'doctor', 'receptionist', 'patient'],
  },
  {
    id: 'doctors',
    label: 'Doctors',
    icon: Stethoscope,
    roles: ['admin', 'doctor', 'receptionist', 'pharmacist', 'patient'],
  },
  {
    id: 'appointments',
    label: 'Appointments',
    icon: CalendarDays,
    roles: ['admin', 'doctor', 'receptionist', 'patient'],
  },
  {
    id: 'beds',
    label: 'Beds & Wards',
    icon: BedDouble,
    roles: ['admin', 'doctor', 'receptionist'],
  },
  {
    id: 'pharmacy',
    label: 'Pharmacy',
    icon: Pill,
    roles: ['admin', 'pharmacist', 'doctor'],
  },
  {
    id: 'billing',
    label: 'Billing & Invoices',
    icon: CreditCard,
    roles: ['admin', 'receptionist', 'patient'],
  },
  {
    id: 'laboratory',
    label: 'Laboratory',
    icon: FlaskConical,
    roles: ['admin', 'doctor', 'receptionist', 'patient'],
  },
  {
    id: 'emergency',
    label: 'Emergency',
    icon: Siren,
    roles: ['admin', 'doctor', 'receptionist'],
  },
  {
    id: 'reports',
    label: 'Reports',
    icon: FileBarChart2,
    roles: ['admin', 'doctor', 'receptionist', 'pharmacist'],
  },
  {
    id: 'ai-assistant',
    label: 'AI Assistant',
    icon: Bot,
    roles: ['admin', 'doctor', 'receptionist', 'pharmacist', 'patient'],
  },
  {
    id: 'activity-logs',
    label: 'Activity Logs',
    icon: History,
    roles: ['admin'],
  },
  {
    id: 'settings',
    label: 'Profile & Settings',
    icon: Settings,
    roles: ['admin', 'doctor', 'receptionist', 'pharmacist', 'patient'],
  },
];

interface SearchResult {
  type: string;
  id: string;
  title: string;
  subtitle: string;
  view: NavViewId;
}

export const AppShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const {
    user,
    theme,
    toggleTheme,
    activeView,
    setActiveView,
    openPatientProfile,
    notifications,
    unreadCount,
    markNotificationRead,
    markAllNotificationsRead,
    logout,
    qrModalOpen,
    setQrModalOpen,
  } = useApp();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<SearchResult[]>([]);
  const [searchOpen, setSearchOpen] = useState(false);
  const searchRef = useRef<HTMLDivElement>(null);
  const notifRef = useRef<HTMLDivElement>(null);

  const visibleNav = NAV_ITEMS.filter((item) =>
    user ? item.roles.includes(user.role) : false
  );

  const activeItem = NAV_ITEMS.find((i) => i.id === activeView);

  useEffect(() => {
    const trimmed = searchQuery.trim();
    if (trimmed.length < 2) {
      setSearchResults([]);
      return;
    }
    const timer = setTimeout(() => {
      apiRequest<{ results: SearchResult[] }>(
        `/api/search?q=${encodeURIComponent(trimmed)}`
      )
        .then((res) => {
          setSearchResults(res.results);
          setSearchOpen(true);
        })
        .catch(() => {});
    }, 180);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  useEffect(() => {
    const onClickOutside = (e: MouseEvent) => {
      if (searchRef.current && !searchRef.current.contains(e.target as Node)) {
        setSearchOpen(false);
      }
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
    };
    document.addEventListener('mousedown', onClickOutside);
    return () => document.removeEventListener('mousedown', onClickOutside);
  }, []);

  const handleSelectNav = (id: NavViewId) => {
    setActiveView(id);
    setMobileMenuOpen(false);
  };

  const handleSearchPick = (r: SearchResult) => {
    setSearchOpen(false);
    setSearchQuery('');
    if (r.type === 'patient') {
      openPatientProfile(r.id);
    } else {
      setActiveView(r.view);
    }
  };

  const roleLabels: Record<UserRole, string> = {
    admin: 'Administrator',
    doctor: 'Physician',
    receptionist: 'Receptionist',
    pharmacist: 'Pharmacist',
    patient: 'Patient',
  };

  const sidebarContent = (
    <div className="flex h-full flex-col bg-slate-900 text-slate-100">
      <div className="flex h-16 items-center justify-between border-b border-slate-800 px-5">
        <button
          type="button"
          onClick={() => handleSelectNav('dashboard')}
          className="flex items-center gap-2.5 text-left"
        >
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-teal-600 text-white">
            <Activity className="h-4 w-4" />
          </div>
          <span className="text-base font-bold tracking-tight text-white whitespace-nowrap">
            MediCore
          </span>
        </button>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          aria-label="Close navigation menu"
          className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white lg:hidden"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
        {visibleNav.map((item) => {
          const Icon = item.icon;
          const isActive = activeView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleSelectNav(item.id)}
              className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors whitespace-nowrap ${
                isActive
                  ? 'bg-teal-600 text-white'
                  : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </nav>

      <div className="border-t border-slate-800 p-4">
        <div className="rounded-lg bg-slate-800/70 p-3">
          <p className="truncate text-xs font-semibold text-white">{user?.fullName}</p>
          <p className="mt-0.5 text-[11px] text-slate-400">
            {user ? roleLabels[user.role] : ''}
          </p>
        </div>
        <button
          type="button"
          onClick={logout}
          className="mt-2.5 flex w-full items-center justify-center gap-2 rounded-lg border border-slate-700 px-3 py-2 text-xs font-medium text-slate-300 transition-colors hover:bg-slate-800 hover:text-white"
        >
          <LogOut className="h-3.5 w-3.5" />
          <span>Sign Out</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      {/* Desktop Sidebar */}
      <aside className="hidden w-64 shrink-0 border-r border-slate-200 dark:border-slate-800 lg:block">
        <div className="sticky top-0 h-screen">{sidebarContent}</div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-950/60"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative z-10 w-64">{sidebarContent}</div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Header */}
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-slate-200 bg-white/95 px-4 backdrop-blur-xs dark:border-slate-800 dark:bg-slate-900/95 sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 lg:hidden"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="flex items-center gap-2 text-sm">
              <span className="hidden text-slate-400 sm:inline">MediCore</span>
              <span className="hidden text-slate-300 dark:text-slate-700 sm:inline">/</span>
              <h1 className="font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                {activeItem?.label || 'Dashboard'}
              </h1>
            </div>
          </div>

          {/* Global Search */}
          <div ref={searchRef} className="relative hidden max-w-md flex-1 md:block">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={searchQuery}
              onFocus={() => searchResults.length > 0 && setSearchOpen(true)}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search patients, doctors, medicines, invoices..."
              className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2 pr-3 pl-9 text-xs text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:bg-slate-900"
            />
            {searchOpen && (
              <div className="absolute top-full right-0 left-0 z-40 mt-1.5 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-lg dark:border-slate-700 dark:bg-slate-900">
                {searchResults.length === 0 ? (
                  <p className="px-4 py-3 text-xs text-slate-500">No matching records found.</p>
                ) : (
                  <div className="max-h-72 divide-y divide-slate-100 overflow-y-auto dark:divide-slate-800">
                    {searchResults.map((r) => (
                      <button
                        key={`${r.type}-${r.id}`}
                        type="button"
                        onClick={() => handleSearchPick(r)}
                        className="flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left transition-colors hover:bg-slate-50 dark:hover:bg-slate-800"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                            {r.title}
                          </p>
                          <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                            {r.subtitle}
                          </p>
                        </div>
                        <span className="shrink-0 font-mono text-[10px] uppercase text-teal-700 dark:text-teal-400">
                          {r.type}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Right Header Controls */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setQrModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              <QrCode className="h-3.5 w-3.5 text-teal-600 dark:text-teal-400" />
              <span className="hidden sm:inline">QR Verify</span>
            </button>

            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle color theme"
              className="rounded-lg border border-slate-200 p-2 text-slate-600 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              {theme === 'light' ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
            </button>

            {/* Notifications Dropdown */}
            <div ref={notifRef} className="relative">
              <button
                type="button"
                onClick={() => setNotifOpen((o) => !o)}
                aria-label="Notifications"
                className="relative rounded-lg border border-slate-200 p-2 text-slate-600 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                <Bell className="h-4 w-4" />
                {unreadCount > 0 && (
                  <span className="absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-teal-600 px-1 font-mono text-[10px] font-semibold text-white tabular-nums">
                    {unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute top-full right-0 z-40 mt-2 w-80 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl dark:border-slate-700 dark:bg-slate-900 sm:w-96">
                  <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3 dark:border-slate-800">
                    <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                      Notifications ({unreadCount} unread)
                    </span>
                    {unreadCount > 0 && (
                      <button
                        type="button"
                        onClick={() => void markAllNotificationsRead()}
                        className="text-xs font-medium text-teal-600 hover:text-teal-700 dark:text-teal-400"
                      >
                        Mark all read
                      </button>
                    )}
                  </div>
                  <div className="max-h-80 divide-y divide-slate-100 overflow-y-auto dark:divide-slate-800">
                    {notifications.length === 0 ? (
                      <p className="p-4 text-center text-xs text-slate-500">
                        No notifications right now.
                      </p>
                    ) : (
                      notifications.map((n) => (
                        <button
                          key={n.id}
                          type="button"
                          onClick={() => {
                            void markNotificationRead(n.id);
                            if (n.actionView) {
                              setActiveView(n.actionView as NavViewId);
                              setNotifOpen(false);
                            }
                          }}
                          className={`block w-full px-4 py-3 text-left transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/70 ${
                            !n.read ? 'bg-teal-50/40 dark:bg-teal-950/20' : ''
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                              {n.title}
                            </span>
                            <span className="font-mono text-[10px] text-slate-400">
                              {n.createdAt.slice(5, 10)}
                            </span>
                          </div>
                          <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                            {n.message}
                          </p>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Viewport Container */}
        <main className="mx-auto w-full max-w-[1440px] flex-1 p-4 sm:p-6">
          {children}
        </main>
      </div>

      <QrScannerModal open={qrModalOpen} onClose={() => setQrModalOpen(false)} />
    </div>
  );
};
