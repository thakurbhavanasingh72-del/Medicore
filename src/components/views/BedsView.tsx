import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { BedDouble, CheckCircle2, LogOut, Plus, Wrench } from 'lucide-react';
import type { Admission, Bed, Patient, Room } from '../../shared/types';
import { apiRequest } from '../../lib/api';
import { useApp } from '../../context/AppContext';
import { Modal, StatusLabel, TableSkeleton } from '../ui/Common';

export const BedsView: React.FC = () => {
  const { user, doctors, pushToast, requestConfirm, refreshNotifications } = useApp();
  const [rooms, setRooms] = useState<Room[]>([]);
  const [beds, setBeds] = useState<Bed[]>([]);
  const [admissions, setAdmissions] = useState<Admission[]>([]);
  const [patients, setPatients] = useState<Patient[]>([]);
  const [wardFilter, setWardFilter] = useState('ALL');
  const [loading, setLoading] = useState(true);
  const [admitModalBed, setAdmitModalBed] = useState<Bed | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [overview, patRes] = await Promise.all([
        apiRequest<{ rooms: Room[]; beds: Bed[]; admissions: Admission[] }>('/api/beds/overview'),
        apiRequest<{ patients: Patient[] }>('/api/patients'),
      ]);
      setRooms(overview.rooms);
      setBeds(overview.beds);
      setAdmissions(overview.admissions);
      setPatients(patRes.patients);
    } catch (err) {
      pushToast('Failed to load bed inventory', 'error', (err as Error).message);
    } finally {
      setLoading(false);
    }
  }, [pushToast]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const counts = useMemo(() => {
    return {
      total: beds.length,
      available: beds.filter((b) => b.status === 'Available').length,
      occupied: beds.filter((b) => b.status === 'Occupied').length,
      maintenance: beds.filter((b) => b.status === 'Maintenance').length,
    };
  }, [beds]);

  const filteredBeds = useMemo(() => {
    return beds.filter((b) => {
      if (wardFilter === 'ALL') return true;
      const room = rooms.find((r) => r.id === b.roomId);
      return room?.wardCategory === wardFilter;
    });
  }, [beds, rooms, wardFilter]);

  const handleToggleMaintenance = async (bed: Bed) => {
    const nextStatus = bed.status === 'Maintenance' ? 'Available' : 'Maintenance';
    try {
      await apiRequest(`/api/beds/${bed.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      });
      pushToast(`Bed ${bed.bedNumber}`, 'success', `Marked ${nextStatus}.`);
      await Promise.all([loadData(), refreshNotifications()]);
    } catch (err) {
      pushToast('Update failed', 'error', (err as Error).message);
    }
  };

  const handleDischarge = (admission: Admission, bedNumber: string) => {
    const patient = patients.find((p) => p.id === admission.patientId);
    requestConfirm({
      title: 'Discharge Patient',
      message: `Discharge ${patient?.fullName ?? 'Patient'} from bed ${bedNumber}? This immediately releases the bed for incoming admissions.`,
      confirmLabel: 'Confirm Discharge',
      tone: 'primary',
      onConfirm: async () => {
        await apiRequest(`/api/admissions/${admission.id}/discharge`, { method: 'POST' });
        pushToast('Patient discharged', 'success', `Bed ${bedNumber} is now available.`);
        await Promise.all([loadData(), refreshNotifications()]);
      },
    });
  };

  if (loading) return <TableSkeleton rows={5} cols={5} />;

  return (
    <div className="space-y-6">
      {/* Summary Strip */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatBox label="Total Hospital Beds" value={counts.total} tone="neutral" />
        <StatBox label="Available Beds" value={counts.available} tone="success" />
        <StatBox label="Occupied Beds" value={counts.occupied} tone="info" />
        <StatBox label="Under Maintenance" value={counts.maintenance} tone="warning" />
      </div>

      {/* Ward Filter Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap gap-1 rounded-lg bg-slate-200/70 p-1 dark:bg-slate-900">
          {['ALL', 'ICU', 'General', 'Private', 'Emergency', 'Maternity', 'Pediatrics'].map(
            (ward) => (
              <button
                key={ward}
                type="button"
                onClick={() => setWardFilter(ward)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                  wardFilter === ward
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                {ward === 'ALL' ? 'All Wards' : ward}
              </button>
            )
          )}
        </div>
      </div>

      {/* Visual Bed Grid */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {filteredBeds.map((bed) => {
          const room = rooms.find((r) => r.id === bed.roomId);
          const occupant = bed.currentPatientId
            ? patients.find((p) => p.id === bed.currentPatientId)
            : null;
          const activeAdm = bed.currentAdmissionId
            ? admissions.find((a) => a.id === bed.currentAdmissionId)
            : null;

          const tone =
            bed.status === 'Available'
              ? 'success'
              : bed.status === 'Occupied'
                ? 'info'
                : 'warning';

          return (
            <div
              key={bed.id}
              className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <BedDouble className="h-4 w-4 text-teal-600" />
                    <span className="font-mono text-xs font-bold text-slate-900 dark:text-slate-100">
                      {bed.bedNumber}
                    </span>
                  </div>
                  <StatusLabel label={bed.status} tone={tone} />
                </div>

                <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                  Room {room?.roomNumber} · {room?.wardCategory} · {room?.floor} ·{' '}
                  <span className="font-mono tabular-nums">${room?.dailyRate}/day</span>
                </p>

                {occupant ? (
                  <div className="mt-3 rounded-lg bg-slate-50 p-3 dark:bg-slate-950">
                    <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                      {occupant.fullName}
                    </p>
                    <p className="mt-0.5 font-mono text-[11px] text-slate-500">
                      {occupant.patientCode} · {activeAdm?.admissionCode}
                    </p>
                    <p className="mt-1 line-clamp-2 text-[11px] text-slate-600 dark:text-slate-400">
                      {activeAdm?.reason}
                    </p>
                  </div>
                ) : (
                  <p className="mt-3 text-xs text-slate-400">
                    {bed.status === 'Available'
                      ? 'Sanitized and ready for admission.'
                      : 'Scheduled equipment or room maintenance.'}
                  </p>
                )}
              </div>

              <div className="mt-4 flex flex-wrap gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                {bed.status === 'Available' && (
                  <button
                    type="button"
                    onClick={() => setAdmitModalBed(bed)}
                    className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg bg-teal-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-700"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Admit
                  </button>
                )}
                {bed.status === 'Occupied' && activeAdm && (
                  <button
                    type="button"
                    onClick={() => handleDischarge(activeAdm, bed.bedNumber)}
                    className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-slate-700"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    Discharge
                  </button>
                )}
                {(user?.role === 'admin' || user?.role === 'receptionist') &&
                  bed.status !== 'Occupied' && (
                    <button
                      type="button"
                      onClick={() => void handleToggleMaintenance(bed)}
                      className="inline-flex items-center justify-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
                    >
                      {bed.status === 'Maintenance' ? (
                        <>
                          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                          Ready
                        </>
                      ) : (
                        <>
                          <Wrench className="h-3.5 w-3.5 text-amber-600" />
                          Maint.
                        </>
                      )}
                    </button>
                  )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Bed Allocation History */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Bed Allocation & Admission History
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400">
              <tr>
                <th className="px-4 py-3 font-medium">Admission</th>
                <th className="px-4 py-3 font-medium">Patient</th>
                <th className="px-4 py-3 font-medium">Bed & Ward</th>
                <th className="px-4 py-3 font-medium">Attending</th>
                <th className="px-4 py-3 font-medium">Admitted / Discharged</th>
                <th className="px-4 py-3 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {admissions.map((adm) => {
                const pat = patients.find((p) => p.id === adm.patientId);
                const bed = beds.find((b) => b.id === adm.bedId);
                const room = rooms.find((r) => r.id === adm.roomId);
                const doc = doctors.find((d) => d.id === adm.attendingDoctorId);
                return (
                  <tr key={adm.id}>
                    <td className="px-4 py-3 font-mono font-semibold">{adm.admissionCode}</td>
                    <td className="px-4 py-3 font-medium">{pat?.fullName ?? 'Patient'}</td>
                    <td className="px-4 py-3">
                      {bed?.bedNumber} · {room?.wardCategory}
                    </td>
                    <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                      {doc?.fullName ?? 'Physician'}
                    </td>
                    <td className="px-4 py-3 font-mono text-[11px] text-slate-500 tabular-nums">
                      {adm.admittedAt.slice(0, 10)}
                      {adm.dischargedAt ? ` -> ${adm.dischargedAt.slice(0, 10)}` : ''}
                    </td>
                    <td className="px-4 py-3">
                      <StatusLabel
                        label={adm.status}
                        tone={adm.status === 'Admitted' ? 'info' : 'success'}
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Admit Patient Modal */}
      {admitModalBed && (
        <AdmitPatientModal
          bed={admitModalBed}
          patients={patients}
          doctors={doctors}
          onClose={() => setAdmitModalBed(null)}
          onAdmitted={async () => {
            setAdmitModalBed(null);
            await Promise.all([loadData(), refreshNotifications()]);
          }}
        />
      )}
    </div>
  );
};

const StatBox: React.FC<{
  label: string;
  value: number;
  tone: 'neutral' | 'success' | 'info' | 'warning';
}> = ({ label, value, tone }) => {
  const accent =
    tone === 'success'
      ? 'text-emerald-600 dark:text-emerald-400'
      : tone === 'info'
        ? 'text-teal-600 dark:text-teal-400'
        : tone === 'warning'
          ? 'text-amber-600 dark:text-amber-400'
          : 'text-slate-900 dark:text-slate-100';

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
      <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{label}</p>
      <p className={`mt-2 font-mono text-2xl font-bold tabular-nums ${accent}`}>{value}</p>
    </div>
  );
};

const AdmitPatientModal: React.FC<{
  bed: Bed;
  patients: Patient[];
  doctors: { id: string; fullName: string }[];
  onClose: () => void;
  onAdmitted: () => Promise<void>;
}> = ({ bed, patients, doctors, onClose, onAdmitted }) => {
  const { pushToast } = useApp();
  const [patientId, setPatientId] = useState(patients[0]?.id || '');
  const [attendingDoctorId, setAttendingDoctorId] = useState(doctors[0]?.id || '');
  const [reason, setReason] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiRequest('/api/admissions', {
        method: 'POST',
        body: JSON.stringify({
          patientId,
          bedId: bed.id,
          attendingDoctorId,
          reason,
          notes,
        }),
      });
      pushToast('Patient admitted', 'success', `Assigned to bed ${bed.bedNumber}.`);
      await onAdmitted();
    } catch (err) {
      pushToast('Admission failed', 'error', (err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open={true} onClose={onClose} title={`Admit Patient · Bed ${bed.bedNumber}`}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="mb-1 block text-xs font-medium">Select Patient *</label>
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
          <label className="mb-1 block text-xs font-medium">Attending Physician *</label>
          <select
            required
            value={attendingDoctorId}
            onChange={(e) => setAttendingDoctorId(e.target.value)}
            className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
          >
            {doctors.map((d) => (
              <option key={d.id} value={d.id}>
                {d.fullName}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium">Admission Reason *</label>
          <input
            required
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="e.g. Post-operative monitoring"
            className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium">Ward Notes</label>
          <textarea
            rows={2}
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
            {saving ? 'Admitting...' : 'Confirm Admission'}
          </button>
        </div>
      </form>
    </Modal>
  );
};
