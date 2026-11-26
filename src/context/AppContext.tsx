import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { AppNotification, Department, Doctor, SafeUser } from '../shared/types';
import { apiRequest, setAuthToken } from '../lib/api';

export type NavViewId =
  | 'dashboard'
  | 'patients'
  | 'doctors'
  | 'appointments'
  | 'beds'
  | 'pharmacy'
  | 'billing'
  | 'laboratory'
  | 'emergency'
  | 'reports'
  | 'ai-assistant'
  | 'activity-logs'
  | 'settings';

export interface ToastItem {
  id: string;
  title: string;
  message?: string;
  variant: 'success' | 'error' | 'info';
}

export interface ClientNotification extends AppNotification {
  read: boolean;
}

interface ConfirmOptions {
  title: string;
  message: string;
  confirmLabel?: string;
  tone?: 'danger' | 'primary';
  onConfirm: () => Promise<void> | void;
}

interface AppContextValue {
  user: SafeUser | null;
  theme: 'light' | 'dark';
  toggleTheme: () => void;
  activeView: NavViewId;
  setActiveView: (view: NavViewId) => void;
  selectedPatientId: string | null;
  setSelectedPatientId: (id: string | null) => void;
  openPatientProfile: (patientId: string) => void;
  departments: Department[];
  doctors: Doctor[];
  refreshDirectory: () => Promise<void>;
  notifications: ClientNotification[];
  unreadCount: number;
  refreshNotifications: () => Promise<void>;
  markNotificationRead: (id: string) => Promise<void>;
  markAllNotificationsRead: () => Promise<void>;
  toasts: ToastItem[];
  pushToast: (title: string, variant?: ToastItem['variant'], message?: string) => void;
  dismissToast: (id: string) => void;
  loginSuccess: (token: string, user: SafeUser) => void;
  updateCurrentUser: (user: SafeUser) => void;
  logout: () => void;
  confirmState: ConfirmOptions | null;
  requestConfirm: (options: ConfirmOptions) => void;
  closeConfirm: () => void;
  qrModalOpen: boolean;
  setQrModalOpen: (open: boolean) => void;
}

const AppContext = createContext<AppContextValue | undefined>(undefined);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<SafeUser | null>(null);
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [activeView, setActiveView] = useState<NavViewId>('dashboard');
  const [selectedPatientId, setSelectedPatientId] = useState<string | null>(null);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [notifications, setNotifications] = useState<ClientNotification[]>([]);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [confirmState, setConfirmState] = useState<ConfirmOptions | null>(null);
  const [qrModalOpen, setQrModalOpen] = useState(false);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
  }, [theme]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'light' ? 'dark' : 'light'));
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const pushToast = useCallback(
    (title: string, variant: ToastItem['variant'] = 'info', message?: string) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev, { id, title, variant, message }]);
      setTimeout(() => dismissToast(id), 4500);
    },
    [dismissToast]
  );

  const refreshDirectory = useCallback(async () => {
    try {
      const [deptRes, docRes] = await Promise.all([
        apiRequest<{ departments: Department[] }>('/api/departments'),
        apiRequest<{ doctors: Doctor[] }>('/api/doctors'),
      ]);
      setDepartments(deptRes.departments);
      setDoctors(docRes.doctors);
    } catch {
      // Handled by caller views
    }
  }, []);

  const refreshNotifications = useCallback(async () => {
    try {
      const res = await apiRequest<{ notifications: ClientNotification[] }>('/api/notifications');
      setNotifications(res.notifications);
    } catch {
      // Ignore silent background notification poll failure
    }
  }, []);

  const markNotificationRead = useCallback(async (id: string) => {
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)));
    await apiRequest(`/api/notifications/${id}/read`, { method: 'POST' });
  }, []);

  const markAllNotificationsRead = useCallback(async () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
    await apiRequest('/api/notifications/read-all', { method: 'POST' });
  }, []);

  const loginSuccess = useCallback(
    (token: string, nextUser: SafeUser) => {
      setAuthToken(token);
      setUser(nextUser);
      setActiveView('dashboard');
      setSelectedPatientId(nextUser.linkedPatientId || null);
    },
    []
  );

  const updateCurrentUser = useCallback((nextUser: SafeUser) => {
    setUser(nextUser);
  }, []);

  const logout = useCallback(() => {
    setAuthToken(null);
    setUser(null);
    setDepartments([]);
    setDoctors([]);
    setNotifications([]);
    setSelectedPatientId(null);
    setActiveView('dashboard');
  }, []);

  useEffect(() => {
    if (user) {
      void refreshDirectory();
      void refreshNotifications();
    }
  }, [user, refreshDirectory, refreshNotifications]);

  const openPatientProfile = useCallback((patientId: string) => {
    setSelectedPatientId(patientId);
    setActiveView('patients');
  }, []);

  const requestConfirm = useCallback((options: ConfirmOptions) => {
    setConfirmState(options);
  }, []);

  const closeConfirm = useCallback(() => {
    setConfirmState(null);
  }, []);

  const unreadCount = notifications.filter((n) => !n.read).length;

  return (
    <AppContext.Provider
      value={{
        user,
        theme,
        toggleTheme,
        activeView,
        setActiveView,
        selectedPatientId,
        setSelectedPatientId,
        openPatientProfile,
        departments,
        doctors,
        refreshDirectory,
        notifications,
        unreadCount,
        refreshNotifications,
        markNotificationRead,
        markAllNotificationsRead,
        toasts,
        pushToast,
        dismissToast,
        loginSuccess,
        updateCurrentUser,
        logout,
        confirmState,
        requestConfirm,
        closeConfirm,
        qrModalOpen,
        setQrModalOpen,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
