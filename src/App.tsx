/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
import React from 'react';
import { AppProvider, useApp } from './context/AppContext';
import { LoginScreen } from './components/auth/LoginScreen';
import { AppShell } from './components/layout/AppShell';
import { ConfirmDialog, ToastViewport } from './components/ui/Common';
import { DashboardView } from './components/views/DashboardView';
import { PatientsView } from './components/views/PatientsView';
import { DoctorsView } from './components/views/DoctorsView';
import { AppointmentsView } from './components/views/AppointmentsView';
import { BedsView } from './components/views/BedsView';
import { PharmacyView } from './components/views/PharmacyView';
import { BillingView } from './components/views/BillingView';
import { LaboratoryView } from './components/views/LaboratoryView';
import { EmergencyView } from './components/views/EmergencyView';
import { ReportsView } from './components/views/ReportsView';
import { AiAssistantView } from './components/views/AiAssistantView';
import { ActivityLogsView } from './components/views/ActivityLogsView';
import { SettingsView } from './components/views/SettingsView';

const MediCoreWorkspace: React.FC = () => {
  const { user, activeView } = useApp();

  if (!user) {
    return (
      <>
        <LoginScreen />
        <ToastViewport />
      </>
    );
  }

  const renderView = () => {
    switch (activeView) {
      case 'dashboard':
        return <DashboardView />;
      case 'patients':
        return <PatientsView />;
      case 'doctors':
        return <DoctorsView />;
      case 'appointments':
        return <AppointmentsView />;
      case 'beds':
        return <BedsView />;
      case 'pharmacy':
        return <PharmacyView />;
      case 'billing':
        return <BillingView />;
      case 'laboratory':
        return <LaboratoryView />;
      case 'emergency':
        return <EmergencyView />;
      case 'reports':
        return <ReportsView />;
      case 'ai-assistant':
        return <AiAssistantView />;
      case 'activity-logs':
        return <ActivityLogsView />;
      case 'settings':
        return <SettingsView />;
      default:
        return <DashboardView />;
    }
  };

  return (
    <>
      <AppShell>{renderView()}</AppShell>
      <ConfirmDialog />
      <ToastViewport />
    </>
  );
};

export default function App() {
  return (
    <AppProvider>
      <MediCoreWorkspace />
    </AppProvider>
  );
}
