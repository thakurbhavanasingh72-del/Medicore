import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, Clock, Plus, Siren } from 'lucide-react';
import type { EmergencyPriority, EmergencyRequest, EmergencyStatus, Patient } from '../../shared/types';
import { apiRequest } from '../../lib/api';
import { useApp } from '../../context/AppContext';
import { Modal, StatusLabel, TableSkeleton } from '../ui/Common';

export const EmergencyView: React.FC = () => {
  const { departments, pushToast, refreshNotifications } = useApp();
  const [emergencies, setEmergencies] = useState<EmergencyRequest[]>([]);
  const [patients, setPatients] = useState<Patient[]>([]);
  const [loading, setLoading] = useState(true);
  const [createOpen, setCreateOpen] = useState(false);
  const [updateTarget, setUpdateTarget] = useState<EmergencyRequest | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [emgRes, patRes] = await Promise.all([
        apiRequest<{ emergencies: EmergencyRequest[] }>('/api/emergencies'),
        apiRequest<{ patients: Patient[] }>('/api/patients'),
      ]);
      setEmergencies(emgRes.emergencies);
      setPatients(patRes.patients);
    } catch (err) {
      pushToast('Failed to load emergency log', 'error', (err as Error).message);
    } finally {
      setLoading(false);
    }
  }, [pushToast]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const priorityTone = (p: EmergencyPriority) =>
    p === 'Critical' ? 'danger' : p === 'High' ? 'warning' : 'info';

  const statusTone = (s: EmergencyStatus) =>
    s === 'Stabilized' || s === 'Closed' ? 'success' : s === 'In Treatment' ? 'info' : 'danger';

  if (loading) return <TableSkeleton rows={4} cols={5} />;

  return (
    <div className="space-y-6">
      {/* Mandatory Disclaimer */}
      <div className="flex items-start gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-900 dark:text-amber-300">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
        <span>
          <strong>Administrative Coordination Tool Only:</strong> This module tracks internal
          hospital triage routing and team assignments. It is not a medical dispatch system and must
          never be used as a substitute for public emergency services (such as 911 or local EMS).
        </span>
      </div>

      <div className="flex items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
            Emergency Coordination Log
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {emergencies.filter((e) => e.status === 'Active' || e.status === 'In Treatment').length}{' '}
            active emergency coordination request(s)
          </p>
        </div>

        <button
          type="button"
          onClick={() => setCreateOpen(true)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>Register Emergency Intake</span>
        </button>
      </div>

      <div className="space-y-4">
        {emergencies.map((emg) => {
          const dept = departments.find((d) => d.id === emg.assignedDepartmentId);
          return (
            <div
              key={emg.id}
              className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <Siren className="h-4 w-4 text-red-600" />
                    <span className="font-mono text-xs font-bold">{emg.requestCode}</span>
                    <span className="text-sm font-bold text-slate-900 dark:text-slate-100">
                      {emg.patientName}
                    </span>
                    <StatusLabel label={emg.priority} tone={priorityTone(emg.priority)} />
                    <StatusLabel label={emg.status} tone={statusTone(emg.status)} />
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300">
                    Department: <span className="font-medium">{dept?.name ?? 'Emergency'}</span> ·
                    Team: <span className="font-medium">{emg.assignedTeam}</span> · Contact:{' '}
                    {emg.contactPhone}
                  </p>
                  <p className="text-xs text-slate-700 dark:text-slate-200">{emg.triageNotes}</p>
                </div>

                {emg.status !== 'Closed' && (
                  <button
                    type="button"
                    onClick={() => setUpdateTarget(emg)}
                    className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
                  >
                    Update Status / Team
                  </button>
                )}
              </div>

              {/* Timestamp & Activity History */}
              <div className="mt-4 border-t border-slate-100 pt-3 dark:border-slate-800">
                <p className="mb-2 text-[11px] font-semibold text-slate-500">
                  Coordination Timeline
                </p>
                <div className="space-y-1.5">
                  {emg.history.map((h, idx) => (
                    <div
                      key={idx}
                      className="flex flex-wrap items-center gap-2 text-[11px] text-slate-600 dark:text-slate-400"
                    >
                      <Clock className="h-3 w-3 text-slate-400" />
                      <span className="font-mono tabular-nums">
                        {h.timestamp.slice(0, 16).replace('T', ' ')}
                      </span>
                      <span className="font-medium text-slate-800 dark:text-slate-200">
                        [{h.status}]
                      </span>
                      <span>{h.note}</span>
                      <span className="text-slate-400">by {h.actor}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <RegisterEmergencyModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        patients={patients}
        onCreated={async () => {
          setCreateOpen(false);
          await Promise.all([loadAll(), refreshNotifications()]);
        }}
      />

      {updateTarget && (
        <UpdateEmergencyModal
          emergency={updateTarget}
          onClose={() => setUpdateTarget(null)}
          onSaved={async () => {
            setUpdateTarget(null);
            await loadAll();
          }}
        />
      )}
    </div>
  );
};

const RegisterEmergencyModal: React.FC<{
  open: boolean;
  onClose: () => void;
  patients: Patient[];
  onCreated: () => Promise<void>;
}> = ({ open, onClose, patients, onCreated }) => {
  const { departments, pushToast } = useApp();
  const [patientId, setPatientId] = useState('');
  const [patientName, setPatientName] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [priority, setPriority] = useState<EmergencyPriority>('High');
  const [assignedDepartmentId, setAssignedDepartmentId] = useState('dept-emg');
  const [assignedTeam, setAssignedTeam] = useState('Acute Bay Rapid Response');
  const [triageNotes, setTriageNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const handlePatientSelect = (id: string) => {
    setPatientId(id);
    const p = patients.find((x) => x.id === id);
    if (p) {
      setPatientName(p.fullName);
      setContactPhone(p.emergencyContactPhone || p.phone);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiRequest('/api/emergencies', {
        method: 'POST',
        body: JSON.stringify({
          patientId: patientId || undefined,
          patientName,
          contactPhone,
          priority,
          assignedDepartmentId,
          assignedTeam,
          triageNotes,
        }),
      });
      pushToast('Emergency request logged', 'success');
      setPatientName('');
      setTriageNotes('');
      await onCreated();
    } catch (err) {
      pushToast('Failed to log emergency', 'error', (err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title="Register Emergency Coordination Request" maxWidth="max-w-lg">
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="mb-1 block text-xs font-medium">
            Link Existing Patient (Optional)
          </label>
          <select
            value={patientId}
            onChange={(e) => handlePatientSelect(e.target.value)}
            className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
          >
            <option value="">Walk-in / Unregistered</option>
            {patients.map((p) => (
              <option key={p.id} value={p.id}>
                {p.fullName} ({p.patientCode})
              </option>
            ))}
          </select>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium">Patient Name *</label>
            <input
              required
              value={patientName}
              onChange={(e) => setPatientName(e.target.value)}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Emergency Contact Phone</label>
            <input
              value={contactPhone}
              onChange={(e) => setContactPhone(e.target.value)}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Priority Level *</label>
            <select
              value={priority}
              onChange={(e) => setPriority(e.target.value as EmergencyPriority)}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
            >
              <option value="Critical">Critical</option>
              <option value="High">High</option>
              <option value="Moderate">Moderate</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Assigned Department *</label>
            <select
              value={assignedDepartmentId}
              onChange={(e) => setAssignedDepartmentId(e.target.value)}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
            >
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium">Assigned Medical Team *</label>
          <input
            required
            value={assignedTeam}
            onChange={(e) => setAssignedTeam(e.target.value)}
            className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium">Triage Intake Notes *</label>
          <textarea
            required
            rows={3}
            value={triageNotes}
            onChange={(e) => setTriageNotes(e.target.value)}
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
            className="rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700"
          >
            {saving ? 'Logging...' : 'Log Emergency Request'}
          </button>
        </div>
      </form>
    </Modal>
  );
};

const UpdateEmergencyModal: React.FC<{
  emergency: EmergencyRequest;
  onClose: () => void;
  onSaved: () => Promise<void>;
}> = ({ emergency, onClose, onSaved }) => {
  const { pushToast } = useApp();
  const [status, setStatus] = useState<EmergencyStatus>(emergency.status);
  const [assignedTeam, setAssignedTeam] = useState(emergency.assignedTeam);
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiRequest(`/api/emergencies/${emergency.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status, assignedTeam, note }),
      });
      pushToast('Emergency request updated', 'success');
      await onSaved();
    } catch (err) {
      pushToast('Update failed', 'error', (err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open={true} onClose={onClose} title={`Update · ${emergency.requestCode}`} maxWidth="max-w-md">
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="mb-1 block text-xs font-medium">Status</label>
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value as EmergencyStatus)}
            className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
          >
            <option value="Active">Active</option>
            <option value="In Treatment">In Treatment</option>
            <option value="Stabilized">Stabilized</option>
            <option value="Closed">Closed</option>
          </select>
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium">Assigned Team</label>
          <input
            value={assignedTeam}
            onChange={(e) => setAssignedTeam(e.target.value)}
            className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium">Timeline Update Note *</label>
          <textarea
            required
            rows={2}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Describe status transition or bay transfer..."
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
            {saving ? 'Updating...' : 'Save Update'}
          </button>
        </div>
      </form>
    </Modal>
  );
};
