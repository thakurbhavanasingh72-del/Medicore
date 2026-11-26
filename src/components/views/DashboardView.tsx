import React, { useEffect, useState } from 'react';
import {
  ArrowUpRight,
  BedDouble,
  CalendarDays,
  CreditCard,
  DollarSign,
  FlaskConical,
  Pill,
  Plus,
  Siren,
  Stethoscope,
  Users,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type {
  ActivityLog,
  Appointment,
  Bill,
  DashboardSummary,
  LaboratoryReport,
  Patient,
} from '../../shared/types';
import { apiRequest } from '../../lib/api';
import { useApp } from '../../context/AppContext';
import { StatusLabel, TableSkeleton } from '../ui/Common';
import { downloadInvoicePdf } from '../../lib/pdf';

interface StaffDashboardResponse {
  role: string;
  summary: DashboardSummary;
  recentActivities: ActivityLog[];
}

interface PatientDashboardResponse {
  role: 'patient';
  summary: {
    upcomingAppointments: number;
    completedVisits: number;
    pendingBillsTotal: number;
    completedLabReports: number;
    activePrescriptions: number;
  };
  patient?: Patient;
  upcomingAppointments: Appointment[];
  recentBills: Bill[];
  recentReports: LaboratoryReport[];
}

const CHART_COLORS = ['#0d9488', '#0f172a', '#0284c7', '#d97706'];

export const DashboardView: React.FC = () => {
  const { user, setActiveView, doctors, departments, notifications, pushToast } = useApp();
  const [loading, setLoading] = useState(true);
  const [staffData, setStaffData] = useState<StaffDashboardResponse | null>(null);
  const [patientData, setPatientData] = useState<PatientDashboardResponse | null>(null);

  useEffect(() => {
    setLoading(true);
    apiRequest<StaffDashboardResponse | PatientDashboardResponse>('/api/dashboard')
      .then((res) => {
        if (res.role === 'patient') {
          setPatientData(res as PatientDashboardResponse);
        } else {
          setStaffData(res as StaffDashboardResponse);
        }
      })
      .catch((err) => {
        pushToast('Unable to load dashboard', 'error', err.message);
      })
      .finally(() => setLoading(false));
  }, [pushToast]);

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
          {Array.from({ length: 6 }).map((_, i) => (
            <div
              key={i}
              className="h-28 animate-pulse rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
            />
          ))}
        </div>
        <TableSkeleton rows={5} cols={4} />
      </div>
    );
  }

  // Patient Portal Dashboard
  if (user?.role === 'patient' && patientData) {
    const s = patientData.summary;
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <div>
            <p className="text-xs font-medium text-teal-600 dark:text-teal-400">
              Patient Health Portal
            </p>
            <h2 className="mt-1 text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
              Welcome back, {user.fullName}
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Patient ID: <span className="font-mono">{patientData.patient?.patientCode}</span> ·
              Blood Group: {patientData.patient?.bloodGroup}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => setActiveView('appointments')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-teal-600 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-700"
            >
              <Plus className="h-3.5 w-3.5" />
              Book Appointment
            </button>
            <button
              type="button"
              onClick={() => setActiveView('patients')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              View QR ID & Profile
            </button>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <KpiCard
            title="Upcoming Appointments"
            value={String(s.upcomingAppointments)}
            detail="Scheduled & Confirmed"
            icon={CalendarDays}
          />
          <KpiCard
            title="Completed Visits"
            value={String(s.completedVisits)}
            detail="Recorded consultations"
            icon={Stethoscope}
          />
          <KpiCard
            title="Pending Balance"
            value={`$${s.pendingBillsTotal.toFixed(2)}`}
            detail="Invoices due"
            icon={CreditCard}
          />
          <KpiCard
            title="Lab Reports Ready"
            value={String(s.completedLabReports)}
            detail="Completed diagnostics"
            icon={FlaskConical}
          />
        </div>

        <div className="grid gap-6 lg:grid-cols-2">
          <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Your Appointments
              </h3>
              <button
                type="button"
                onClick={() => setActiveView('appointments')}
                className="text-xs font-medium text-teal-600 hover:text-teal-700 dark:text-teal-400"
              >
                Manage All
              </button>
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {patientData.upcomingAppointments.map((apt) => {
                const doc = doctors.find((d) => d.id === apt.doctorId);
                return (
                  <div key={apt.id} className="flex items-center justify-between gap-3 py-3">
                    <div>
                      <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                        {doc?.fullName ?? 'Assigned Physician'}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                        {apt.date} at {apt.timeSlot} · {apt.reason}
                      </p>
                    </div>
                    <StatusLabel
                      label={apt.status}
                      tone={
                        apt.status === 'Confirmed' || apt.status === 'Completed'
                          ? 'success'
                          : apt.status === 'Cancelled'
                            ? 'danger'
                            : 'info'
                      }
                    />
                  </div>
                );
              })}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Recent Invoices
              </h3>
              <button
                type="button"
                onClick={() => setActiveView('billing')}
                className="text-xs font-medium text-teal-600 hover:text-teal-700 dark:text-teal-400"
              >
                View Billing
              </button>
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {patientData.recentBills.map((bill) => (
                <div key={bill.id} className="flex items-center justify-between gap-3 py-3">
                  <div>
                    <p className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">
                      {bill.invoiceNumber}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      Total: ${bill.totalAmount.toFixed(2)} · Paid: ${bill.paidAmount.toFixed(2)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <StatusLabel
                      label={bill.status}
                      tone={
                        bill.status === 'Paid'
                          ? 'success'
                          : bill.status === 'Partial'
                            ? 'warning'
                            : 'danger'
                      }
                    />
                    <button
                      type="button"
                      onClick={() => downloadInvoicePdf(bill, patientData.patient, [])}
                      className="rounded-md border border-slate-200 px-2.5 py-1 text-[11px] font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
                    >
                      PDF
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Staff / Admin Dashboard
  if (!staffData) return null;
  const s = staffData.summary;

  return (
    <div className="space-y-6">
      {/* Header + Quick Actions */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Hospital Command Overview
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Real-time operational metrics across {departments.length} departments ·{' '}
            {s.activeEmergenciesCount} active emergency intake(s) · {s.pendingLabReportsCount}{' '}
            pending lab order(s)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(user?.role === 'admin' || user?.role === 'receptionist') && (
            <button
              type="button"
              onClick={() => setActiveView('patients')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-teal-600 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-teal-700"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Register Patient</span>
            </button>
          )}
          {user?.role !== 'pharmacist' && (
            <button
              type="button"
              onClick={() => setActiveView('appointments')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <CalendarDays className="h-3.5 w-3.5 text-teal-600" />
              <span>Book Appointment</span>
            </button>
          )}
          {(user?.role === 'admin' || user?.role === 'pharmacist') && (
            <button
              type="button"
              onClick={() => setActiveView('pharmacy')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <Pill className="h-3.5 w-3.5 text-amber-600" />
              <span>Pharmacy Alerts ({s.lowStockCount + s.expiredMedicinesCount})</span>
            </button>
          )}
          {user?.role !== 'pharmacist' && (
            <button
              type="button"
              onClick={() => setActiveView('emergency')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <Siren className="h-3.5 w-3.5 text-red-600" />
              <span>Emergency Desk</span>
            </button>
          )}
        </div>
      </div>

      {/* 6 Primary KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        <KpiCard
          title="Registered Patients"
          value={String(s.totalPatients)}
          detail="Active patient profiles"
          icon={Users}
          onClick={() => setActiveView('patients')}
        />
        <KpiCard
          title="Total Doctors"
          value={String(s.totalDoctors)}
          detail={`Across ${departments.length} departments`}
          icon={Stethoscope}
          onClick={() => setActiveView('doctors')}
        />
        <KpiCard
          title="Today's Appointments"
          value={String(s.todaysAppointments)}
          detail="Confirmed & scheduled"
          icon={CalendarDays}
          onClick={() => setActiveView('appointments')}
        />
        <KpiCard
          title="Available Beds"
          value={`${s.availableBeds}/${s.totalBeds}`}
          detail={`${s.occupiedBeds} occupied · ${s.maintenanceBeds} maint.`}
          icon={BedDouble}
          onClick={() => setActiveView('beds')}
        />
        <KpiCard
          title="Monthly Revenue"
          value={`$${s.monthlyRevenue.toLocaleString()}`}
          detail="Collected this month"
          icon={DollarSign}
          onClick={() => user?.role !== 'pharmacist' && setActiveView('billing')}
        />
        <KpiCard
          title="Pending Payments"
          value={`$${s.pendingPaymentsTotal.toLocaleString()}`}
          detail={`${s.pendingPaymentsCount} open invoices`}
          icon={CreditCard}
          onClick={() => user?.role !== 'pharmacist' && setActiveView('billing')}
        />
      </div>

      {/* Interactive Analytics Charts */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 lg:col-span-7">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Appointment Trends (7-Day Window)
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Scheduled, completed, and cancelled visits per day
              </p>
            </div>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={s.appointmentTrends}>
                <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.2} />
                <XAxis dataKey="date" tick={{ fontSize: 11 }} stroke="#64748b" />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} stroke="#64748b" />
                <Tooltip
                  contentStyle={{
                    borderRadius: '8px',
                    border: '1px solid #cbd5e1',
                    fontSize: '12px',
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="scheduled"
                  name="Scheduled"
                  stroke="#0d9488"
                  fill="#0d9488"
                  fillOpacity={0.18}
                  strokeWidth={2}
                />
                <Area
                  type="monotone"
                  dataKey="completed"
                  name="Completed"
                  stroke="#0284c7"
                  fill="#0284c7"
                  fillOpacity={0.14}
                  strokeWidth={2}
                />
                <Area
                  type="monotone"
                  dataKey="cancelled"
                  name="Cancelled"
                  stroke="#dc2626"
                  fill="#dc2626"
                  fillOpacity={0.1}
                  strokeWidth={2}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 lg:col-span-5">
          <div className="mb-4">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Revenue Distribution by Service
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Billed breakdown across hospital departments
            </p>
          </div>
          <div className="grid items-center gap-4 sm:grid-cols-2">
            <div className="h-52 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={s.revenueBreakdown}
                    dataKey="amount"
                    nameKey="category"
                    innerRadius={45}
                    outerRadius={75}
                    paddingAngle={3}
                  >
                    {s.revenueBreakdown.map((_, idx) => (
                      <Cell key={idx} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip
                    formatter={(val) => `$${Number(val ?? 0).toFixed(2)}`}
                    contentStyle={{ borderRadius: '8px', fontSize: '12px' }}
                  />
                </PieChart>
              </ResponsiveContainer>
            </div>
            <div className="space-y-2.5">
              {s.revenueBreakdown.map((item, idx) => (
                <div key={item.category} className="flex items-center justify-between text-xs">
                  <div className="flex items-center gap-2">
                    <span
                      className="h-2.5 w-2.5 rounded-xs"
                      style={{ backgroundColor: CHART_COLORS[idx % CHART_COLORS.length] }}
                    />
                    <span className="text-slate-600 dark:text-slate-300">{item.category}</span>
                  </div>
                  <span className="font-mono font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                    ${item.amount.toFixed(0)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 lg:col-span-6">
          <div className="mb-4">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Department-wise Appointments & Consult Revenue
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Active workload distribution across clinical units
            </p>
          </div>
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={s.departmentStats}>
                <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.2} />
                <XAxis dataKey="name" tick={{ fontSize: 11 }} stroke="#64748b" />
                <YAxis tick={{ fontSize: 11 }} stroke="#64748b" />
                <Tooltip contentStyle={{ borderRadius: '8px', fontSize: '12px' }} />
                <Bar dataKey="appointments" name="Appointments" fill="#0d9488" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 lg:col-span-6">
          <div className="mb-4">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Ward Bed Occupancy Statistics
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Available vs Occupied vs Maintenance beds per ward
            </p>
          </div>
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={s.admissionStats}>
                <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.2} />
                <XAxis dataKey="ward" tick={{ fontSize: 11 }} stroke="#64748b" />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} stroke="#64748b" />
                <Tooltip contentStyle={{ borderRadius: '8px', fontSize: '12px' }} />
                <Bar dataKey="occupied" stackId="a" name="Occupied" fill="#0f172a" />
                <Bar dataKey="available" stackId="a" name="Available" fill="#0d9488" />
                <Bar dataKey="maintenance" stackId="a" name="Maintenance" fill="#d97706" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Recent Activities & Notifications */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 lg:col-span-7">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Recent Hospital Activities
            </h3>
            {user?.role === 'admin' && (
              <button
                type="button"
                onClick={() => setActiveView('activity-logs')}
                className="text-xs font-medium text-teal-600 hover:text-teal-700 dark:text-teal-400"
              >
                Full Audit Log
              </button>
            )}
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {staffData.recentActivities.map((act) => (
              <div key={act.id} className="flex items-start justify-between gap-3 py-2.5">
                <div className="min-w-0">
                  <p className="text-xs font-medium text-slate-900 dark:text-slate-100">
                    {act.details}
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                    {act.actorName} · {act.actorRole} ·{' '}
                    <span className="font-mono">{act.entityId}</span>
                  </p>
                </div>
                <span className="shrink-0 font-mono text-[11px] text-slate-400 tabular-nums">
                  {act.createdAt.slice(5, 16).replace('T', ' ')}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 lg:col-span-5">
          <h3 className="mb-3 text-sm font-semibold text-slate-900 dark:text-slate-100">
            Operational Alerts
          </h3>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {notifications.slice(0, 5).map((n) => (
              <div key={n.id} className="py-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    {n.title}
                  </span>
                  <StatusLabel
                    label={n.category}
                    tone={
                      n.category === 'emergency'
                        ? 'danger'
                        : n.category === 'pharmacy'
                          ? 'warning'
                          : 'info'
                    }
                  />
                </div>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">{n.message}</p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

const KpiCard: React.FC<{
  title: string;
  value: string;
  detail: string;
  icon: React.FC<{ className?: string }>;
  onClick?: () => void;
}> = ({ title, value, detail, icon: Icon, onClick }) => (
  <button
    type="button"
    onClick={onClick}
    disabled={!onClick}
    className="group flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 text-left transition-colors hover:border-teal-600/50 disabled:cursor-default dark:border-slate-800 dark:bg-slate-900 dark:hover:border-teal-500/50"
  >
    <div className="flex w-full items-center justify-between gap-2">
      <span className="text-xs font-medium text-slate-500 dark:text-slate-400">{title}</span>
      <Icon className="h-4 w-4 text-teal-600 dark:text-teal-400" />
    </div>
    <div className="mt-3 flex items-baseline justify-between gap-2">
      <span className="font-mono text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100 tabular-nums">
        {value}
      </span>
      {onClick && (
        <ArrowUpRight className="h-3.5 w-3.5 text-slate-300 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-teal-600 dark:text-slate-700" />
      )}
    </div>
    <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">{detail}</p>
  </button>
);
