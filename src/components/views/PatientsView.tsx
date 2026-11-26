import React, { useCallback, useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import {
  Copy,
  Download,
  FileText,
  FlaskConical,
  Pencil,
  Pill,
  Plus,
  QrCode,
  Search,
  Trash2,
  Upload,
  UserCheck,
} from 'lucide-react';
import type {
  Bill,
  LaboratoryReport,
  MedicalRecord,
  Medicine,
  Patient,
  Prescription,
} from '../../shared/types';
import { apiRequest } from '../../lib/api';
import { downloadInvoicePdf } from '../../lib/pdf';
import { useApp } from '../../context/AppContext';
import {
  EmptyState,
  Modal,
  PaginationBar,
  StatusLabel,
  TableSkeleton,
} from '../ui/Common';

const PAGE_SIZE = 6;

export const PatientsView: React.FC = () => {
  const {
    user,
    doctors,
    selectedPatientId,
    setSelectedPatientId,
    pushToast,
    requestConfirm,
  } = useApp();

  const [patients, setPatients] = useState<Patient[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [bloodFilter, setBloodFilter] = useState('ALL');
  const [page, setPage] = useState(1);

  // Profile Tabs
  const [activeTab, setActiveTab] = useState<
    'overview' | 'visits' | 'prescriptions' | 'labs' | 'billing' | 'documents'
  >('overview');
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [records, setRecords] = useState<MedicalRecord[]>([]);
  const [prescriptions, setPrescriptions] = useState<Prescription[]>([]);
  const [labReports, setLabReports] = useState<LaboratoryReport[]>([]);
  const [bills, setBills] = useState<Bill[]>([]);
  const [medicines, setMedicines] = useState<Medicine[]>([]);

  // Modals
  const [formOpen, setFormOpen] = useState(false);
  const [editingPatient, setEditingPatient] = useState<Patient | null>(null);
  const [visitModalOpen, setVisitModalOpen] = useState(false);
  const [docModalOpen, setDocModalOpen] = useState(false);
  const [rxModalOpen, setRxModalOpen] = useState(false);

  const loadPatients = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ patients: Patient[] }>('/api/patients');
      setPatients(res.patients);
      if (user?.role === 'patient' && res.patients.length > 0) {
        setSelectedPatientId(res.patients[0].id);
      }
    } catch (err) {
      pushToast('Failed to load patients', 'error', (err as Error).message);
    } finally {
      setLoading(false);
    }
  }, [pushToast, setSelectedPatientId, user?.role]);

  useEffect(() => {
    void loadPatients();
  }, [loadPatients]);

  const activePatient = useMemo(
    () => patients.find((p) => p.id === selectedPatientId) || null,
    [patients, selectedPatientId]
  );

  // Load selected patient's clinical, lab, prescription, billing data & QR code
  useEffect(() => {
    if (!activePatient) {
      setQrDataUrl('');
      return;
    }

    const qrPayload = `medicore://patient/verify/${activePatient.qrToken}`;
    QRCode.toDataURL(qrPayload, {
      width: 220,
      margin: 2,
      color: { dark: '#0f172a', light: '#ffffff' },
    })
      .then(setQrDataUrl)
      .catch(() => setQrDataUrl(''));

    Promise.all([
      apiRequest<{ medicalRecords: MedicalRecord[] }>(
        `/api/medical-records?patientId=${activePatient.id}`
      ).catch(() => ({ medicalRecords: [] })),
      apiRequest<{ prescriptions: Prescription[] }>('/api/prescriptions').catch(() => ({
        prescriptions: [],
      })),
      apiRequest<{ reports: LaboratoryReport[] }>('/api/lab').catch(() => ({ reports: [] })),
      apiRequest<{ bills: Bill[] }>('/api/bills').catch(() => ({ bills: [] })),
      user?.role === 'admin' || user?.role === 'doctor'
        ? apiRequest<{ medicines: Medicine[] }>('/api/medicines').catch(() => ({ medicines: [] }))
        : Promise.resolve({ medicines: [] }),
    ]).then(([recRes, rxRes, labRes, billRes, medRes]) => {
      setRecords(recRes.medicalRecords);
      setPrescriptions(rxRes.prescriptions.filter((r) => r.patientId === activePatient.id));
      setLabReports(labRes.reports.filter((r) => r.patientId === activePatient.id));
      setBills(billRes.bills.filter((b) => b.patientId === activePatient.id));
      setMedicines(medRes.medicines);
    });
  }, [activePatient, user?.role]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return patients.filter((p) => {
      const matchesSearch =
        !q ||
        p.fullName.toLowerCase().includes(q) ||
        p.patientCode.toLowerCase().includes(q) ||
        p.email.toLowerCase().includes(q) ||
        p.phone.toLowerCase().includes(q);
      const matchesBlood = bloodFilter === 'ALL' || p.bloodGroup === bloodFilter;
      return matchesSearch && matchesBlood;
    });
  }, [patients, search, bloodFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const paginated = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  useEffect(() => {
    setPage(1);
  }, [search, bloodFilter]);

  const canRegister = user?.role === 'admin' || user?.role === 'receptionist';
  const canEditClinical =
    user?.role === 'admin' || user?.role === 'doctor' || user?.role === 'receptionist';
  const canDelete = user?.role === 'admin';

  const handleDelete = (patient: Patient) => {
    requestConfirm({
      title: 'Delete Patient Record',
      message: `Are you sure you want to permanently remove ${patient.fullName} (${patient.patientCode}) from the active registry?`,
      confirmLabel: 'Delete Record',
      tone: 'danger',
      onConfirm: async () => {
        await apiRequest(`/api/patients/${patient.id}`, { method: 'DELETE' });
        pushToast('Patient deleted', 'success', `${patient.fullName} removed.`);
        if (selectedPatientId === patient.id) setSelectedPatientId(null);
        await loadPatients();
      },
    });
  };

  if (loading) return <TableSkeleton rows={6} cols={5} />;

  return (
    <div className="space-y-6">
      {/* Top Action Bar */}
      {user?.role !== 'patient' && (
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative w-72">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search name, ID, email, phone..."
                className="w-full rounded-lg border border-slate-200 bg-white py-2 pr-3 pl-9 text-xs dark:border-slate-700 dark:bg-slate-900"
              />
            </div>
            <select
              value={bloodFilter}
              onChange={(e) => setBloodFilter(e.target.value)}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
            >
              <option value="ALL">All Blood Groups</option>
              {['O+', 'O-', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-'].map((b) => (
                <option key={b} value={b}>
                  Blood Group: {b}
                </option>
              ))}
            </select>
          </div>

          {canRegister && (
            <button
              type="button"
              onClick={() => {
                setEditingPatient(null);
                setFormOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-teal-600 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-700"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Register Patient</span>
            </button>
          )}
        </div>
      )}

      {/* Registry Table (hidden for patient role who sees own profile directly) */}
      {user?.role !== 'patient' && (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          {filtered.length === 0 ? (
            <div className="p-6">
              <EmptyState
                title="No matching patients found"
                description="Try clearing your search or blood group filter, or register a new patient."
                actionLabel={canRegister ? 'Register Patient' : undefined}
                onAction={
                  canRegister
                    ? () => {
                        setEditingPatient(null);
                        setFormOpen(true);
                      }
                    : undefined
                }
              />
            </div>
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead className="border-b border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400">
                    <tr>
                      <th className="px-4 py-3 font-medium">Patient ID</th>
                      <th className="px-4 py-3 font-medium">Full Name</th>
                      <th className="px-4 py-3 font-medium">Demographics</th>
                      <th className="px-4 py-3 font-medium">Contact</th>
                      <th className="px-4 py-3 font-medium">Allergies</th>
                      <th className="px-4 py-3 text-right font-medium">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {paginated.map((p) => {
                      const isSelected = p.id === selectedPatientId;
                      return (
                        <tr
                          key={p.id}
                          onClick={() => setSelectedPatientId(p.id)}
                          className={`cursor-pointer transition-colors ${
                            isSelected
                              ? 'bg-teal-50/50 dark:bg-teal-950/25'
                              : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                          }`}
                        >
                          <td className="px-4 py-3 font-mono font-semibold text-teal-700 dark:text-teal-400 tabular-nums">
                            {p.patientCode}
                          </td>
                          <td className="px-4 py-3 font-semibold text-slate-900 dark:text-slate-100">
                            {p.fullName}
                          </td>
                          <td className="px-4 py-3 text-slate-600 dark:text-slate-300 tabular-nums">
                            {p.gender} · {p.bloodGroup} · DOB {p.dateOfBirth}
                          </td>
                          <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                            <div>{p.phone}</div>
                            <div className="text-[11px] text-slate-400">{p.email}</div>
                          </td>
                          <td className="px-4 py-3">
                            {p.allergies.length > 0 ? (
                              <StatusLabel
                                label={p.allergies.join(', ')}
                                tone="warning"
                              />
                            ) : (
                              <span className="text-slate-400">None reported</span>
                            )}
                          </td>
                          <td
                            className="px-4 py-3 text-right"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => setSelectedPatientId(p.id)}
                                className="rounded-md border border-slate-200 px-2.5 py-1 text-[11px] font-medium hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
                              >
                                Profile
                              </button>
                              {canEditClinical && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingPatient(p);
                                    setFormOpen(true);
                                  }}
                                  aria-label={`Edit ${p.fullName}`}
                                  className="rounded-md border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                </button>
                              )}
                              {canDelete && (
                                <button
                                  type="button"
                                  onClick={() => handleDelete(p)}
                                  aria-label={`Delete ${p.fullName}`}
                                  className="rounded-md border border-red-200 p-1.5 text-red-600 hover:bg-red-50 dark:border-red-900/40 dark:text-red-400 dark:hover:bg-red-950/30"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <PaginationBar
                page={page}
                totalPages={totalPages}
                totalItems={filtered.length}
                onPageChange={setPage}
              />
            </>
          )}
        </div>
      )}

      {/* Selected Patient Detailed Tabbed Profile */}
      {activePatient && (
        <div className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 px-6 py-4 dark:border-slate-800">
            <div>
              <div className="flex items-center gap-2.5">
                <span className="font-mono text-xs font-semibold text-teal-700 dark:text-teal-400">
                  {activePatient.patientCode}
                </span>
                <span className="text-slate-300 dark:text-slate-700">·</span>
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  Blood Group {activePatient.bloodGroup}
                </span>
              </div>
              <h3 className="mt-0.5 text-lg font-bold text-slate-900 dark:text-slate-100">
                {activePatient.fullName}
              </h3>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {(user?.role === 'admin' || user?.role === 'doctor') && (
                <>
                  <button
                    type="button"
                    onClick={() => setVisitModalOpen(true)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-teal-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-700"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Record Visit
                  </button>
                  <button
                    type="button"
                    onClick={() => setRxModalOpen(true)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
                  >
                    <Pill className="h-3.5 w-3.5 text-teal-600" />
                    Prescribe
                  </button>
                </>
              )}
              {canEditClinical && (
                <button
                  type="button"
                  onClick={() => setDocModalOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
                >
                  <Upload className="h-3.5 w-3.5" />
                  Attach Document
                </button>
              )}
            </div>
          </div>

          {/* Tabs */}
          <div className="flex gap-1 overflow-x-auto border-b border-slate-200 px-6 pt-2 dark:border-slate-800">
            {(
              [
                ['overview', 'Overview & QR ID'],
                ['visits', `Clinical Visits (${records.length})`],
                ['prescriptions', `Prescriptions (${prescriptions.length})`],
                ['labs', `Lab Reports (${labReports.length})`],
                ['billing', `Billing (${bills.length})`],
                ['documents', `Documents (${activePatient.documents.length})`],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setActiveTab(id)}
                className={`border-b-2 px-3 py-2.5 text-xs font-medium whitespace-nowrap transition-colors ${
                  activeTab === id
                    ? 'border-teal-600 text-teal-700 dark:border-teal-400 dark:text-teal-400'
                    : 'border-transparent text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="p-6">
            {activeTab === 'overview' && (
              <div className="grid gap-6 lg:grid-cols-12">
                <div className="grid gap-4 sm:grid-cols-2 lg:col-span-8">
                  <InfoRow label="Date of Birth" value={activePatient.dateOfBirth} />
                  <InfoRow label="Gender" value={activePatient.gender} />
                  <InfoRow label="Phone" value={activePatient.phone} />
                  <InfoRow label="Email" value={activePatient.email} />
                  <InfoRow label="Home Address" value={activePatient.address || 'Not provided'} />
                  <InfoRow
                    label="Primary Physician"
                    value={
                      doctors.find((d) => d.id === activePatient.primaryDoctorId)?.fullName ||
                      'Unassigned'
                    }
                  />
                  <InfoRow
                    label="Emergency Contact"
                    value={`${activePatient.emergencyContactName} · ${activePatient.emergencyContactPhone}`}
                  />
                  <InfoRow
                    label="Allergies"
                    value={
                      activePatient.allergies.length > 0
                        ? activePatient.allergies.join(', ')
                        : 'No known drug allergies'
                    }
                  />
                  <div className="sm:col-span-2">
                    <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      Medical History
                    </p>
                    <p className="mt-1 text-xs leading-relaxed text-slate-800 dark:text-slate-200">
                      {activePatient.medicalHistory.length > 0
                        ? activePatient.medicalHistory.join(' · ')
                        : 'No prior chronic conditions recorded.'}
                    </p>
                  </div>
                </div>

                {/* QR Patient Identification Card */}
                <div className="flex flex-col items-center justify-between rounded-xl border border-slate-200 bg-slate-50 p-5 text-center dark:border-slate-800 dark:bg-slate-950 lg:col-span-4">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100">
                    <QrCode className="h-4 w-4 text-teal-600" />
                    <span>QR Patient Identification</span>
                  </div>
                  {qrDataUrl ? (
                    <img
                      src={qrDataUrl}
                      alt={`QR ID for ${activePatient.fullName}`}
                      className="my-3 h-40 w-40 rounded-lg border border-slate-200 bg-white p-1.5"
                    />
                  ) : (
                    <div className="my-3 flex h-40 w-40 items-center justify-center rounded-lg border border-dashed border-slate-300 text-xs text-slate-400">
                      Generating QR...
                    </div>
                  )}
                  <p className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                    Token: {activePatient.qrToken}
                  </p>
                  <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                    Opaque token only — zero private health data embedded.
                  </p>
                  <div className="mt-3 flex w-full gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard.writeText(activePatient.qrToken);
                        pushToast('QR Token copied', 'success', 'Paste in QR Verify to test lookup.');
                      }}
                      className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-medium hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:hover:bg-slate-800"
                    >
                      <Copy className="h-3 w-3" />
                      Copy Token
                    </button>
                    {qrDataUrl && (
                      <a
                        href={qrDataUrl}
                        download={`${activePatient.patientCode}-QR.png`}
                        className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1.5 text-[11px] font-medium text-white hover:bg-slate-800 dark:bg-teal-600"
                      >
                        <Download className="h-3 w-3" />
                        Save PNG
                      </a>
                    )}
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'visits' && (
              <div className="space-y-3">
                {records.length === 0 ? (
                  <EmptyState
                    title="No clinical visit records yet"
                    description="Physician visit summaries, vital signs, and follow-up plans will appear here."
                  />
                ) : (
                  records.map((rec) => {
                    const doc = doctors.find((d) => d.id === rec.doctorId);
                    return (
                      <div
                        key={rec.id}
                        className="rounded-xl border border-slate-200 p-4 dark:border-slate-800"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                            {rec.chiefComplaint}
                          </span>
                          <span className="font-mono text-xs text-slate-500 tabular-nums">
                            {rec.visitDate} · {doc?.fullName ?? 'Physician'}
                          </span>
                        </div>
                        <p className="mt-2 text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                          {rec.clinicalSummary}
                        </p>
                        <div className="mt-3 flex flex-wrap gap-4 border-t border-slate-100 pt-2.5 font-mono text-[11px] text-slate-500 dark:border-slate-800 dark:text-slate-400 tabular-nums">
                          <span>BP: {rec.vitalSigns.bloodPressure}</span>
                          <span>HR: {rec.vitalSigns.heartRateBpm} bpm</span>
                          <span>Temp: {rec.vitalSigns.temperatureC} °C</span>
                          <span>SpO2: {rec.vitalSigns.spo2Percent}%</span>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            )}

            {activeTab === 'prescriptions' && (
              <div className="space-y-3">
                {prescriptions.length === 0 ? (
                  <EmptyState
                    title="No prescriptions recorded"
                    description="Prescribed medications and pharmacy dispensing history appear here."
                  />
                ) : (
                  prescriptions.map((rx) => (
                    <div
                      key={rx.id}
                      className="rounded-xl border border-slate-200 p-4 dark:border-slate-800"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">
                          {rx.prescriptionCode}
                        </span>
                        <StatusLabel
                          label={rx.status}
                          tone={
                            rx.status === 'Dispensed'
                              ? 'success'
                              : rx.status === 'Cancelled'
                                ? 'danger'
                                : 'warning'
                          }
                        />
                      </div>
                      <ul className="mt-2 space-y-1 text-xs text-slate-700 dark:text-slate-300">
                        {rx.items.map((item, idx) => (
                          <li key={idx}>
                            <span className="font-medium">{item.medicineName}</span> — {item.dosage},{' '}
                            {item.frequency} ({item.durationDays} days · Qty {item.quantity})
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))
                )}
              </div>
            )}

            {activeTab === 'labs' && (
              <div className="space-y-3">
                {labReports.length === 0 ? (
                  <EmptyState
                    title="No laboratory orders found"
                    description="Diagnostic orders and completed test findings appear here."
                  />
                ) : (
                  labReports.map((rep) => (
                    <div
                      key={rep.id}
                      className="rounded-xl border border-slate-200 p-4 dark:border-slate-800"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <FlaskConical className="h-4 w-4 text-teal-600" />
                          <span className="font-mono text-xs font-semibold">{rep.reportCode}</span>
                          <span className="text-xs text-slate-500">{rep.orderedDate}</span>
                        </div>
                        <StatusLabel
                          label={rep.sampleStatus}
                          tone={rep.sampleStatus === 'Completed' ? 'success' : 'info'}
                        />
                      </div>
                      <p className="mt-2 text-xs text-slate-700 dark:text-slate-300">
                        {rep.reportSummary}
                      </p>
                      {rep.findings && (
                        <p className="mt-1 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                          {rep.findings}
                        </p>
                      )}
                    </div>
                  ))
                )}
              </div>
            )}

            {activeTab === 'billing' && (
              <div className="space-y-3">
                {bills.length === 0 ? (
                  <EmptyState
                    title="No invoices issued"
                    description="Consultation, room, lab, and pharmacy invoices will appear here."
                  />
                ) : (
                  bills.map((b) => (
                    <div
                      key={b.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 p-4 dark:border-slate-800"
                    >
                      <div>
                        <p className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">
                          {b.invoiceNumber}
                        </p>
                        <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
                          Total ${b.totalAmount.toFixed(2)} · Paid ${b.paidAmount.toFixed(2)}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <StatusLabel
                          label={b.status}
                          tone={
                            b.status === 'Paid'
                              ? 'success'
                              : b.status === 'Partial'
                                ? 'warning'
                                : 'danger'
                          }
                        />
                        <button
                          type="button"
                          onClick={() => downloadInvoicePdf(b, activePatient, [])}
                          className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
                        >
                          Download PDF
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}

            {activeTab === 'documents' && (
              <div className="space-y-3">
                {activePatient.documents.length === 0 ? (
                  <EmptyState
                    title="No medical documents uploaded"
                    description="Upload imaging summaries, external lab PDFs, or signed consent records."
                    actionLabel={canEditClinical ? 'Attach Document' : undefined}
                    onAction={canEditClinical ? () => setDocModalOpen(true) : undefined}
                  />
                ) : (
                  activePatient.documents.map((doc) => (
                    <div
                      key={doc.id}
                      className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 p-4 dark:border-slate-800"
                    >
                      <div className="flex items-start gap-3">
                        <FileText className="mt-0.5 h-4 w-4 text-teal-600" />
                        <div>
                          <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                            {doc.title}
                          </p>
                          <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                            {doc.category} · {doc.fileName} · {doc.fileSizeKb} KB · Uploaded by{' '}
                            {doc.uploadedBy}
                          </p>
                          {doc.notes && (
                            <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                              {doc.notes}
                            </p>
                          )}
                        </div>
                      </div>
                      <span className="font-mono text-[11px] text-slate-400">
                        {doc.uploadedAt.slice(0, 10)}
                      </span>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Register / Edit Patient Modal */}
      <PatientFormModal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        patient={editingPatient}
        doctors={doctors}
        onSaved={async (saved) => {
          setFormOpen(false);
          await loadPatients();
          setSelectedPatientId(saved.id);
        }}
      />

      {/* Add Clinical Visit Modal */}
      {activePatient && (
        <AddVisitModal
          open={visitModalOpen}
          onClose={() => setVisitModalOpen(false)}
          patient={activePatient}
          onCreated={async () => {
            setVisitModalOpen(false);
            const res = await apiRequest<{ medicalRecords: MedicalRecord[] }>(
              `/api/medical-records?patientId=${activePatient.id}`
            );
            setRecords(res.medicalRecords);
          }}
        />
      )}

      {/* Attach Document Modal */}
      {activePatient && (
        <AttachDocumentModal
          open={docModalOpen}
          onClose={() => setDocModalOpen(false)}
          patient={activePatient}
          onUploaded={async () => {
            setDocModalOpen(false);
            await loadPatients();
          }}
        />
      )}

      {/* Create Prescription Modal */}
      {activePatient && (
        <CreatePrescriptionModal
          open={rxModalOpen}
          onClose={() => setRxModalOpen(false)}
          patient={activePatient}
          medicines={medicines}
          onCreated={async () => {
            setRxModalOpen(false);
            const res = await apiRequest<{ prescriptions: Prescription[] }>('/api/prescriptions');
            setPrescriptions(res.prescriptions.filter((r) => r.patientId === activePatient.id));
          }}
        />
      )}
    </div>
  );
};

const InfoRow: React.FC<{ label: string; value: string }> = ({ label, value }) => (
  <div>
    <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">{label}</p>
    <p className="mt-0.5 text-xs font-medium text-slate-900 dark:text-slate-100">{value}</p>
  </div>
);

const PatientFormModal: React.FC<{
  open: boolean;
  onClose: () => void;
  patient: Patient | null;
  doctors: { id: string; fullName: string }[];
  onSaved: (p: Patient) => Promise<void>;
}> = ({ open, onClose, patient, doctors, onSaved }) => {
  const { pushToast } = useApp();
  const [fullName, setFullName] = useState('');
  const [dateOfBirth, setDateOfBirth] = useState('1990-01-01');
  const [gender, setGender] = useState<Patient['gender']>('Female');
  const [bloodGroup, setBloodGroup] = useState<Patient['bloodGroup']>('O+');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [address, setAddress] = useState('');
  const [emergencyContactName, setEmergencyContactName] = useState('');
  const [emergencyContactPhone, setEmergencyContactPhone] = useState('');
  const [allergiesText, setAllergiesText] = useState('');
  const [historyText, setHistoryText] = useState('');
  const [primaryDoctorId, setPrimaryDoctorId] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (patient) {
      setFullName(patient.fullName);
      setDateOfBirth(patient.dateOfBirth);
      setGender(patient.gender);
      setBloodGroup(patient.bloodGroup);
      setPhone(patient.phone);
      setEmail(patient.email);
      setAddress(patient.address);
      setEmergencyContactName(patient.emergencyContactName);
      setEmergencyContactPhone(patient.emergencyContactPhone);
      setAllergiesText(patient.allergies.join(', '));
      setHistoryText(patient.medicalHistory.join(', '));
      setPrimaryDoctorId(patient.primaryDoctorId || '');
    } else {
      setFullName('');
      setDateOfBirth('1990-01-01');
      setGender('Female');
      setBloodGroup('O+');
      setPhone('');
      setEmail('');
      setAddress('');
      setEmergencyContactName('');
      setEmergencyContactPhone('');
      setAllergiesText('');
      setHistoryText('');
      setPrimaryDoctorId(doctors[0]?.id || '');
    }
  }, [patient, open, doctors]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    const payload = {
      fullName,
      dateOfBirth,
      gender,
      bloodGroup,
      phone,
      email,
      address,
      emergencyContactName,
      emergencyContactPhone,
      allergies: allergiesText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      medicalHistory: historyText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      primaryDoctorId: primaryDoctorId || undefined,
    };

    try {
      const res = patient
        ? await apiRequest<{ patient: Patient }>(`/api/patients/${patient.id}`, {
            method: 'PATCH',
            body: JSON.stringify(payload),
          })
        : await apiRequest<{ patient: Patient }>('/api/patients', {
            method: 'POST',
            body: JSON.stringify(payload),
          });
      pushToast(
        patient ? 'Patient updated' : 'Patient registered',
        'success',
        `${res.patient.fullName} (${res.patient.patientCode})`
      );
      await onSaved(res.patient);
    } catch (err) {
      pushToast('Save failed', 'error', (err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={patient ? `Edit Patient · ${patient.patientCode}` : 'Register New Patient'}
      maxWidth="max-w-2xl"
    >
      <form onSubmit={handleSubmit} className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="mb-1 block text-xs font-medium">Full Name *</label>
          <input
            required
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium">Date of Birth *</label>
          <input
            type="date"
            required
            value={dateOfBirth}
            onChange={(e) => setDateOfBirth(e.target.value)}
            className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium">Gender</label>
          <select
            value={gender}
            onChange={(e) => setGender(e.target.value as any)}
            className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
          >
            <option value="Female">Female</option>
            <option value="Male">Male</option>
            <option value="Other">Other</option>
          </select>
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium">Blood Group</label>
          <select
            value={bloodGroup}
            onChange={(e) => setBloodGroup(e.target.value as any)}
            className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
          >
            {['O+', 'O-', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-'].map((b) => (
              <option key={b} value={b}>
                {b}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium">Phone *</label>
          <input
            required
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium">Email *</label>
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
          />
        </div>
        <div className="sm:col-span-2">
          <label className="mb-1 block text-xs font-medium">Address</label>
          <input
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium">Emergency Contact Name</label>
          <input
            value={emergencyContactName}
            onChange={(e) => setEmergencyContactName(e.target.value)}
            className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium">Emergency Contact Phone</label>
          <input
            value={emergencyContactPhone}
            onChange={(e) => setEmergencyContactPhone(e.target.value)}
            className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium">Allergies (comma separated)</label>
          <input
            value={allergiesText}
            onChange={(e) => setAllergiesText(e.target.value)}
            placeholder="Penicillin, Latex"
            className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium">Primary Physician</label>
          <select
            value={primaryDoctorId}
            onChange={(e) => setPrimaryDoctorId(e.target.value)}
            className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
          >
            <option value="">Unassigned</option>
            {doctors.map((d) => (
              <option key={d.id} value={d.id}>
                {d.fullName}
              </option>
            ))}
          </select>
        </div>
        <div className="sm:col-span-2">
          <label className="mb-1 block text-xs font-medium">
            Medical History (comma separated)
          </label>
          <input
            value={historyText}
            onChange={(e) => setHistoryText(e.target.value)}
            placeholder="Hypertension, Asthma"
            className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
          />
        </div>
        <div className="flex justify-end gap-2 pt-2 sm:col-span-2">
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
            className="inline-flex items-center gap-1.5 rounded-lg bg-teal-600 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-700 disabled:opacity-60"
          >
            <UserCheck className="h-3.5 w-3.5" />
            <span>{saving ? 'Saving...' : patient ? 'Save Changes' : 'Register Patient'}</span>
          </button>
        </div>
      </form>
    </Modal>
  );
};

const AddVisitModal: React.FC<{
  open: boolean;
  onClose: () => void;
  patient: Patient;
  onCreated: () => Promise<void>;
}> = ({ open, onClose, patient, onCreated }) => {
  const { pushToast } = useApp();
  const [chiefComplaint, setChiefComplaint] = useState('');
  const [clinicalSummary, setClinicalSummary] = useState('');
  const [bp, setBp] = useState('120/80 mmHg');
  const [hr, setHr] = useState(72);
  const [temp, setTemp] = useState(36.6);
  const [spo2, setSpo2] = useState(98);
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiRequest('/api/medical-records', {
        method: 'POST',
        body: JSON.stringify({
          patientId: patient.id,
          chiefComplaint,
          clinicalSummary,
          vitalSigns: {
            bloodPressure: bp,
            heartRateBpm: hr,
            temperatureC: temp,
            spo2Percent: spo2,
          },
        }),
      });
      pushToast('Clinical visit recorded', 'success');
      setChiefComplaint('');
      setClinicalSummary('');
      await onCreated();
    } catch (err) {
      pushToast('Unable to save visit', 'error', (err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title={`Record Visit · ${patient.fullName}`}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="mb-1 block text-xs font-medium">Chief Complaint *</label>
          <input
            required
            value={chiefComplaint}
            onChange={(e) => setChiefComplaint(e.target.value)}
            placeholder="Reason for visit"
            className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
          />
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div>
            <label className="mb-1 block text-[11px] font-medium">BP</label>
            <input
              value={bp}
              onChange={(e) => setBp(e.target.value)}
              className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-medium">Heart Rate</label>
            <input
              type="number"
              value={hr}
              onChange={(e) => setHr(Number(e.target.value))}
              className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-medium">Temp (°C)</label>
            <input
              type="number"
              step="0.1"
              value={temp}
              onChange={(e) => setTemp(Number(e.target.value))}
              className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-medium">SpO2 (%)</label>
            <input
              type="number"
              value={spo2}
              onChange={(e) => setSpo2(Number(e.target.value))}
              className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium">Clinical Summary & Assessment *</label>
          <textarea
            required
            rows={4}
            value={clinicalSummary}
            onChange={(e) => setClinicalSummary(e.target.value)}
            placeholder="Clinical findings, patient instructions, follow-up plan..."
            className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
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
            {saving ? 'Saving...' : 'Save Clinical Note'}
          </button>
        </div>
      </form>
    </Modal>
  );
};

const AttachDocumentModal: React.FC<{
  open: boolean;
  onClose: () => void;
  patient: Patient;
  onUploaded: () => Promise<void>;
}> = ({ open, onClose, patient, onUploaded }) => {
  const { pushToast } = useApp();
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('Imaging');
  const [fileName, setFileName] = useState('');
  const [fileSizeKb, setFileSizeKb] = useState(240);
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const handleFilePick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (f) {
      setFileName(f.name);
      setFileSizeKb(Math.max(1, Math.round(f.size / 1024)));
      if (!title) setTitle(f.name.replace(/\.[^/.]+$/, ''));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiRequest(`/api/patients/${patient.id}/documents`, {
        method: 'POST',
        body: JSON.stringify({ title, category, fileName, fileSizeKb, notes }),
      });
      pushToast('Document attached', 'success');
      setTitle('');
      setFileName('');
      setNotes('');
      await onUploaded();
    } catch (err) {
      pushToast('Upload failed', 'error', (err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title={`Attach Medical Document · ${patient.fullName}`}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="mb-1 block text-xs font-medium">Select File</label>
          <input
            type="file"
            onChange={handleFilePick}
            className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs dark:border-slate-700"
          />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium">Document Title *</label>
            <input
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Chest X-Ray Summary"
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Category</label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
            >
              <option value="Imaging">Imaging</option>
              <option value="Lab External">Lab External</option>
              <option value="Consent Form">Consent Form</option>
              <option value="Discharge Summary">Discharge Summary</option>
              <option value="Insurance">Insurance</option>
              <option value="Other">Other</option>
            </select>
          </div>
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium">File Name *</label>
          <input
            required
            value={fileName}
            onChange={(e) => setFileName(e.target.value)}
            placeholder="scan_summary.pdf"
            className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium">Clinical Notes</label>
          <input
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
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
            {saving ? 'Saving...' : 'Attach Document'}
          </button>
        </div>
      </form>
    </Modal>
  );
};

const CreatePrescriptionModal: React.FC<{
  open: boolean;
  onClose: () => void;
  patient: Patient;
  medicines: Medicine[];
  onCreated: () => Promise<void>;
}> = ({ open, onClose, patient, medicines, onCreated }) => {
  const { pushToast } = useApp();
  const [medicineId, setMedicineId] = useState('');
  const [dosage, setDosage] = useState('1 tablet');
  const [frequency, setFrequency] = useState('Once daily');
  const [durationDays, setDurationDays] = useState(14);
  const [quantity, setQuantity] = useState(14);
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (medicines.length > 0 && !medicineId) {
      setMedicineId(medicines[0].id);
    }
  }, [medicines, medicineId]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const med = medicines.find((m) => m.id === medicineId);
    if (!med) return;
    setSaving(true);
    try {
      await apiRequest('/api/prescriptions', {
        method: 'POST',
        body: JSON.stringify({
          patientId: patient.id,
          notes,
          items: [
            {
              medicineId: med.id,
              medicineName: med.name,
              dosage,
              frequency,
              durationDays,
              quantity,
            },
          ],
        }),
      });
      pushToast('Prescription queued for pharmacy', 'success');
      await onCreated();
    } catch (err) {
      pushToast('Failed to prescribe', 'error', (err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title={`Create Prescription · ${patient.fullName}`}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="mb-1 block text-xs font-medium">Medication *</label>
          <select
            required
            value={medicineId}
            onChange={(e) => setMedicineId(e.target.value)}
            className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
          >
            {medicines.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name} ({m.quantity} {m.unit} in stock)
              </option>
            ))}
          </select>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-medium">Dosage</label>
            <input
              required
              value={dosage}
              onChange={(e) => setDosage(e.target.value)}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Days</label>
            <input
              type="number"
              min={1}
              value={durationDays}
              onChange={(e) => setDurationDays(Number(e.target.value))}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Qty</label>
            <input
              type="number"
              min={1}
              value={quantity}
              onChange={(e) => setQuantity(Number(e.target.value))}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium">Frequency</label>
          <input
            required
            value={frequency}
            onChange={(e) => setFrequency(e.target.value)}
            className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium">Dispensary Instructions</label>
          <input
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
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
            {saving ? 'Submitting...' : 'Submit Prescription'}
          </button>
        </div>
      </form>
    </Modal>
  );
};
