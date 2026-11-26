import React, { useCallback, useEffect, useState } from 'react';
import { FlaskConical, Plus } from 'lucide-react';
import type { LaboratoryReport, LaboratoryTest, LabSampleStatus, Patient } from '../../shared/types';
import { apiRequest } from '../../lib/api';
import { useApp } from '../../context/AppContext';
import { Modal, StatusLabel, TableSkeleton } from '../ui/Common';

export const LaboratoryView: React.FC = () => {
  const { user, doctors, pushToast } = useApp();
  const [tests, setTests] = useState<LaboratoryTest[]>([]);
  const [reports, setReports] = useState<LaboratoryReport[]>([]);
  const [patients, setPatients] = useState<Patient[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<'orders' | 'catalogue'>('orders');
  const [orderOpen, setOrderOpen] = useState(false);
  const [editReport, setEditReport] = useState<LaboratoryReport | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [labRes, patRes] = await Promise.all([
        apiRequest<{ tests: LaboratoryTest[]; reports: LaboratoryReport[] }>('/api/lab'),
        apiRequest<{ patients: Patient[] }>('/api/patients'),
      ]);
      setTests(labRes.tests);
      setReports(labRes.reports);
      setPatients(patRes.patients);
    } catch (err) {
      pushToast('Failed to load laboratory data', 'error', (err as Error).message);
    } finally {
      setLoading(false);
    }
  }, [pushToast]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const canManage = user?.role !== 'patient';

  if (loading) return <TableSkeleton rows={5} cols={5} />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex rounded-lg bg-slate-200/70 p-1 dark:bg-slate-900">
          <button
            type="button"
            onClick={() => setTab('orders')}
            className={`rounded-md px-3 py-1.5 text-xs font-medium ${
              tab === 'orders'
                ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Lab Orders & Reports ({reports.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('catalogue')}
            className={`rounded-md px-3 py-1.5 text-xs font-medium ${
              tab === 'catalogue'
                ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Test Catalogue ({tests.length})
          </button>
        </div>

        {canManage && (
          <button
            type="button"
            onClick={() => setOrderOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-teal-600 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-700"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Book Lab Test</span>
          </button>
        )}
      </div>

      {tab === 'orders' ? (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-3 font-medium">Report #</th>
                  <th className="px-4 py-3 font-medium">Patient</th>
                  <th className="px-4 py-3 font-medium">Test & Ordered</th>
                  <th className="px-4 py-3 font-medium">Sample Status</th>
                  <th className="px-4 py-3 font-medium">Summary & Findings</th>
                  {canManage && <th className="px-4 py-3 text-right font-medium">Action</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {reports.map((rep) => {
                  const pat = patients.find((p) => p.id === rep.patientId);
                  const test = tests.find((t) => t.id === rep.testId);
                  const doc = doctors.find((d) => d.id === rep.doctorId);
                  return (
                    <tr key={rep.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="px-4 py-3 font-mono font-semibold text-teal-700 dark:text-teal-400">
                        {rep.reportCode}
                      </td>
                      <td className="px-4 py-3 font-semibold">{pat?.fullName ?? 'Patient'}</td>
                      <td className="px-4 py-3">
                        <div className="font-medium">{test?.name}</div>
                        <div className="text-[11px] text-slate-500">
                          {rep.orderedDate} · {doc?.fullName}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <StatusLabel
                          label={rep.sampleStatus}
                          tone={
                            rep.sampleStatus === 'Completed'
                              ? 'success'
                              : rep.sampleStatus === 'In Processing'
                                ? 'info'
                                : 'warning'
                          }
                        />
                      </td>
                      <td className="max-w-xs px-4 py-3 text-[11px] text-slate-600 dark:text-slate-300">
                        <p>{rep.reportSummary}</p>
                        {rep.findings && (
                          <p className="mt-0.5 font-mono text-[10px] text-slate-400">
                            {rep.findings}
                          </p>
                        )}
                      </td>
                      {canManage && (
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            onClick={() => setEditReport(rep)}
                            className="rounded-md border border-slate-200 px-2.5 py-1 text-[11px] font-medium hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
                          >
                            Update Report
                          </button>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {tests.map((t) => (
            <div
              key={t.id}
              className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-xs font-semibold text-teal-700 dark:text-teal-400">
                  {t.code} · {t.category}
                </span>
                <span className="font-mono text-sm font-bold tabular-nums">${t.price}</span>
              </div>
              <h3 className="mt-2 flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                <FlaskConical className="h-4 w-4 text-teal-600" />
                {t.name}
              </h3>
              <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">{t.description}</p>
              <p className="mt-3 border-t border-slate-100 pt-2.5 text-[11px] text-slate-500 dark:border-slate-800">
                Sample: {t.sampleType} · Turnaround: {t.turnaroundHours} hrs
              </p>
            </div>
          ))}
        </div>
      )}

      <BookLabModal
        open={orderOpen}
        onClose={() => setOrderOpen(false)}
        patients={patients}
        tests={tests}
        onCreated={async () => {
          setOrderOpen(false);
          await loadAll();
        }}
      />

      {editReport && (
        <UpdateReportModal
          report={editReport}
          onClose={() => setEditReport(null)}
          onSaved={async () => {
            setEditReport(null);
            await loadAll();
          }}
        />
      )}
    </div>
  );
};

const BookLabModal: React.FC<{
  open: boolean;
  onClose: () => void;
  patients: Patient[];
  tests: LaboratoryTest[];
  onCreated: () => Promise<void>;
}> = ({ open, onClose, patients, tests, onCreated }) => {
  const { doctors, pushToast } = useApp();
  const [patientId, setPatientId] = useState('');
  const [testId, setTestId] = useState('');
  const [doctorId, setDoctorId] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (patients.length > 0 && !patientId) setPatientId(patients[0].id);
    if (tests.length > 0 && !testId) setTestId(tests[0].id);
    if (doctors.length > 0 && !doctorId) setDoctorId(doctors[0].id);
  }, [patients, tests, doctors, patientId, testId, doctorId]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiRequest('/api/lab/reports', {
        method: 'POST',
        body: JSON.stringify({ patientId, testId, doctorId }),
      });
      pushToast('Lab test ordered', 'success');
      await onCreated();
    } catch (err) {
      pushToast('Order failed', 'error', (err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title="Book Laboratory Test" maxWidth="max-w-md">
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="mb-1 block text-xs font-medium">Patient *</label>
          <select
            required
            value={patientId}
            onChange={(e) => setPatientId(e.target.value)}
            className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
          >
            {patients.map((p) => (
              <option key={p.id} value={p.id}>
                {p.fullName} ({p.patientCode})
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium">Test from Catalogue *</label>
          <select
            required
            value={testId}
            onChange={(e) => setTestId(e.target.value)}
            className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
          >
            {tests.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name} (${t.price})
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium">Ordering Physician</label>
          <select
            value={doctorId}
            onChange={(e) => setDoctorId(e.target.value)}
            className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
          >
            {doctors.map((d) => (
              <option key={d.id} value={d.id}>
                {d.fullName}
              </option>
            ))}
          </select>
        </div>
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium dark:border-slate-700"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="rounded-lg bg-teal-600 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-700"
          >
            {saving ? 'Booking...' : 'Order Test'}
          </button>
        </div>
      </form>
    </Modal>
  );
};

const UpdateReportModal: React.FC<{
  report: LaboratoryReport;
  onClose: () => void;
  onSaved: () => Promise<void>;
}> = ({ report, onClose, onSaved }) => {
  const { pushToast } = useApp();
  const [sampleStatus, setSampleStatus] = useState<LabSampleStatus>(report.sampleStatus);
  const [reportSummary, setReportSummary] = useState(report.reportSummary);
  const [findings, setFindings] = useState(report.findings);
  const [attachmentName, setAttachmentName] = useState(report.attachmentName || '');
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiRequest(`/api/lab/reports/${report.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ sampleStatus, reportSummary, findings, attachmentName }),
      });
      pushToast('Lab report updated', 'success', `${report.reportCode}: ${sampleStatus}`);
      await onSaved();
    } catch (err) {
      pushToast('Update failed', 'error', (err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open={true} onClose={onClose} title={`Update Lab Report · ${report.reportCode}`}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="mb-1 block text-xs font-medium">Sample & Processing Status</label>
          <select
            value={sampleStatus}
            onChange={(e) => setSampleStatus(e.target.value as LabSampleStatus)}
            className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
          >
            <option value="Pending Collection">Pending Collection</option>
            <option value="Collected">Collected</option>
            <option value="In Processing">In Processing</option>
            <option value="Completed">Completed</option>
          </select>
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium">Findings / Measurements</label>
          <textarea
            rows={2}
            value={findings}
            onChange={(e) => setFindings(e.target.value)}
            placeholder="Quantitative lab measurements..."
            className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium">Report Summary</label>
          <textarea
            rows={2}
            value={reportSummary}
            onChange={(e) => setReportSummary(e.target.value)}
            className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium">Report File Reference</label>
          <input
            value={attachmentName}
            onChange={(e) => setAttachmentName(e.target.value)}
            placeholder="e.g. lab_report_503.pdf"
            className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
          />
        </div>
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium dark:border-slate-700"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="rounded-lg bg-teal-600 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-700"
          >
            {saving ? 'Saving...' : 'Save Report'}
          </button>
        </div>
      </form>
    </Modal>
  );
};
