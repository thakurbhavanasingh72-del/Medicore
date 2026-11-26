import React, { useCallback, useEffect, useState } from 'react';
import { Download, FileSpreadsheet } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { apiRequest } from '../../lib/api';
import { downloadOperationalReportPdf, type OperationalReportPayload } from '../../lib/pdf';
import { useApp } from '../../context/AppContext';
import { TableSkeleton } from '../ui/Common';

export const ReportsView: React.FC = () => {
  const { pushToast } = useApp();
  const [from, setFrom] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() - 60);
    return d.toISOString().slice(0, 10);
  });
  const [to, setTo] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 14);
    return d.toISOString().slice(0, 10);
  });
  const [report, setReport] = useState<OperationalReportPayload | null>(null);
  const [loading, setLoading] = useState(true);

  const loadReport = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<OperationalReportPayload>(
        `/api/reports?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`
      );
      setReport(res);
    } catch (err) {
      pushToast('Failed to load report', 'error', (err as Error).message);
    } finally {
      setLoading(false);
    }
  }, [from, to, pushToast]);

  useEffect(() => {
    void loadReport();
  }, [loadReport]);

  const exportCsv = () => {
    if (!report) return;
    const rows = [
      ['Metric', 'Value'],
      ['Reporting Window', `${report.dateRange.from} to ${report.dateRange.to}`],
      ['New Registrations', String(report.registrationsCount)],
      ['Total Appointments', String(report.appointments.total)],
      ['Completed Appointments', String(report.appointments.completed)],
      ['Total Billed ($)', report.revenue.totalBilled.toFixed(2)],
      ['Total Collected ($)', report.revenue.totalCollected.toFixed(2)],
      ['Bed Occupancy (%)', String(report.bedOccupancy.occupancyRatePercent)],
      ['Pharmacy Valuation ($)', report.pharmacy.inventoryValuation.toFixed(2)],
      ['Lab Orders', String(report.laboratory.totalOrders)],
    ];
    const csv = rows.map((r) => r.map((c) => `"${c}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `MediCore_Report_${from}_${to}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  if (loading && !report) return <TableSkeleton rows={5} cols={4} />;
  if (!report) return null;

  return (
    <div className="space-y-6">
      {/* Filter & Export Controls */}
      <div className="flex flex-wrap items-end justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <label className="mb-1 block text-[11px] font-medium text-slate-500">From Date</label>
            <input
              type="date"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
              className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-medium text-slate-500">To Date</label>
            <input
              type="date"
              value={to}
              onChange={(e) => setTo(e.target.value)}
              className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
          <button
            type="button"
            onClick={() => void loadReport()}
            className="rounded-lg bg-slate-900 px-4 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-slate-700"
          >
            Apply Range
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={exportCsv}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
          >
            <FileSpreadsheet className="h-3.5 w-3.5 text-teal-600" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={() => downloadOperationalReportPdf(report)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-teal-600 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-700"
          >
            <Download className="h-3.5 w-3.5" />
            Export PDF Report
          </button>
        </div>
      </div>

      {/* Summary Metric Grid */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        <Metric title="Registrations" value={String(report.registrationsCount)} sub="New patients" />
        <Metric
          title="Appointments"
          value={String(report.appointments.total)}
          sub={`${report.appointments.completed} completed`}
        />
        <Metric
          title="Collected Revenue"
          value={`$${report.revenue.totalCollected.toFixed(0)}`}
          sub={`of $${report.revenue.totalBilled.toFixed(0)} billed`}
        />
        <Metric
          title="Bed Occupancy"
          value={`${report.bedOccupancy.occupancyRatePercent}%`}
          sub={`${report.bedOccupancy.occupiedBeds}/${report.bedOccupancy.totalBeds} beds`}
        />
        <Metric
          title="Pharmacy Valuation"
          value={`$${report.pharmacy.inventoryValuation.toFixed(0)}`}
          sub={`${report.pharmacy.lowStockCount} low stock`}
        />
        <Metric
          title="Lab Activity"
          value={String(report.laboratory.totalOrders)}
          sub={`${report.laboratory.completed} completed`}
        />
      </div>

      {/* Charts */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <h3 className="mb-4 text-sm font-semibold">Department Performance</h3>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={report.departmentPerformance}>
                <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.2} />
                <XAxis dataKey="department" tick={{ fontSize: 11 }} stroke="#64748b" />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} stroke="#64748b" />
                <Tooltip contentStyle={{ borderRadius: '8px', fontSize: '12px' }} />
                <Bar dataKey="appointments" name="Total Appointments" fill="#0d9488" />
                <Bar dataKey="completed" name="Completed" fill="#0f172a" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <h3 className="mb-4 text-sm font-semibold">Revenue Breakdown by Category</h3>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={report.revenue.breakdown}>
                <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.2} />
                <XAxis dataKey="category" tick={{ fontSize: 11 }} stroke="#64748b" />
                <YAxis tick={{ fontSize: 11 }} stroke="#64748b" />
                <Tooltip
                  formatter={(v) => `$${Number(v ?? 0).toFixed(2)}`}
                  contentStyle={{ borderRadius: '8px', fontSize: '12px' }}
                />
                <Bar dataKey="amount" name="Amount ($)" fill="#0284c7" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  );
};

const Metric: React.FC<{ title: string; value: string; sub: string }> = ({ title, value, sub }) => (
  <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
    <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{title}</p>
    <p className="mt-2 font-mono text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
      {value}
    </p>
    <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">{sub}</p>
  </div>
);
