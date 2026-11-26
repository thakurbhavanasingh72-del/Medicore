import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  List,
  Plus,
  Search,
} from 'lucide-react';
import type { Appointment, AppointmentStatus, Patient } from '../../shared/types';
import { apiRequest } from '../../lib/api';
import { useApp } from '../../context/AppContext';
import {
  EmptyState,
  Modal,
  PaginationBar,
  StatusLabel,
  TableSkeleton,
} from '../ui/Common';

const PAGE_SIZE = 7;

export const AppointmentsView: React.FC = () => {
  const { user, doctors, departments, pushToast, requestConfirm, refreshNotifications } = useApp();
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [patients, setPatients] = useState<Patient[]>([]);
  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = useState<'table' | 'calendar'>('table');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [page, setPage] = useState(1);

  // Calendar Month State
  const [calendarMonth, setCalendarMonth] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });

  // Modals
  const [bookOpen, setBookOpen] = useState(false);
  const [rescheduleTarget, setRescheduleTarget] = useState<Appointment | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [aptRes, patRes] = await Promise.all([
        apiRequest<{ appointments: Appointment[] }>('/api/appointments'),
        apiRequest<{ patients: Patient[] }>('/api/patients'),
      ]);
      setAppointments(aptRes.appointments);
      setPatients(patRes.patients);
    } catch (err) {
      pushToast('Unable to load appointments', 'error', (err as Error).message);
    } finally {
      setLoading(false);
    }
  }, [pushToast]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return appointments.filter((a) => {
      const p = patients.find((x) => x.id === a.patientId);
      const d = doctors.find((x) => x.id === a.doctorId);
      const matchSearch =
        !q ||
        a.appointmentCode.toLowerCase().includes(q) ||
        a.reason.toLowerCase().includes(q) ||
        (p && p.fullName.toLowerCase().includes(q)) ||
        (d && d.fullName.toLowerCase().includes(q));
      const matchStatus = statusFilter === 'ALL' || a.status === statusFilter;
      return matchSearch && matchStatus;
    });
  }, [appointments, patients, doctors, search, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const paginated = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const updateStatus = async (apt: Appointment, status: AppointmentStatus) => {
    const perform = async () => {
      await apiRequest(`/api/appointments/${apt.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      pushToast('Appointment updated', 'success', `${apt.appointmentCode} marked ${status}.`);
      await Promise.all([loadAll(), refreshNotifications()]);
    };

    if (status === 'Cancelled') {
      requestConfirm({
        title: 'Cancel Appointment',
        message: `Cancel ${apt.appointmentCode} scheduled for ${apt.date} at ${apt.timeSlot}? This frees the time slot immediately.`,
        confirmLabel: 'Cancel Appointment',
        tone: 'danger',
        onConfirm: perform,
      });
    } else {
      await perform();
    }
  };

  const statusTone = (status: AppointmentStatus) => {
    if (status === 'Completed' || status === 'Confirmed') return 'success';
    if (status === 'Scheduled') return 'info';
    if (status === 'No-show') return 'warning';
    return 'danger';
  };

  // Build Calendar days
  const calendarDays = useMemo(() => {
    const year = calendarMonth.getFullYear();
    const month = calendarMonth.getMonth();
    const firstDayIdx = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const cells: Array<{ dateStr: string | null; dayNum: number | null }> = [];
    for (let i = 0; i < firstDayIdx; i++) cells.push({ dateStr: null, dayNum: null });
    for (let d = 1; d <= daysInMonth; d++) {
      const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      cells.push({ dateStr, dayNum: d });
    }
    return cells;
  }, [calendarMonth]);

  if (loading) return <TableSkeleton rows={6} cols={6} />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative w-64">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search patient, doctor, ID..."
              className="w-full rounded-lg border border-slate-200 bg-white py-2 pr-3 pl-9 text-xs dark:border-slate-700 dark:bg-slate-900"
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
          >
            <option value="ALL">All Statuses</option>
            <option value="Scheduled">Scheduled</option>
            <option value="Confirmed">Confirmed</option>
            <option value="Completed">Completed</option>
            <option value="Cancelled">Cancelled</option>
            <option value="No-show">No-show</option>
          </select>

          <div className="flex rounded-lg bg-slate-200/70 p-1 dark:bg-slate-900">
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1 text-xs font-medium ${
                viewMode === 'table'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <List className="h-3.5 w-3.5" />
              Table
            </button>
            <button
              type="button"
              onClick={() => setViewMode('calendar')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1 text-xs font-medium ${
                viewMode === 'calendar'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <Calendar className="h-3.5 w-3.5" />
              Calendar
            </button>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setBookOpen(true)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-teal-600 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-700"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>Book Appointment</span>
        </button>
      </div>

      {viewMode === 'table' ? (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          {filtered.length === 0 ? (
            <div className="p-6">
              <EmptyState
                title="No appointments match your filter"
                description="Schedule a new visit or adjust your status filter."
                actionLabel="Book Appointment"
                onAction={() => setBookOpen(true)}
              />
            </div>
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead className="border-b border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400">
                    <tr>
                      <th className="px-4 py-3 font-medium">Code</th>
                      <th className="px-4 py-3 font-medium">Patient</th>
                      <th className="px-4 py-3 font-medium">Doctor & Dept</th>
                      <th className="px-4 py-3 font-medium">Date & Slot</th>
                      <th className="px-4 py-3 font-medium">Status</th>
                      <th className="px-4 py-3 text-right font-medium">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {paginated.map((apt) => {
                      const pat = patients.find((p) => p.id === apt.patientId);
                      const doc = doctors.find((d) => d.id === apt.doctorId);
                      const dept = departments.find((d) => d.id === apt.departmentId);
                      const canManageStaff = user?.role !== 'patient';

                      return (
                        <tr
                          key={apt.id}
                          className="hover:bg-slate-50 dark:hover:bg-slate-800/40"
                        >
                          <td className="px-4 py-3 font-mono font-semibold text-teal-700 dark:text-teal-400">
                            {apt.appointmentCode}
                          </td>
                          <td className="px-4 py-3">
                            <p className="font-semibold text-slate-900 dark:text-slate-100">
                              {pat?.fullName ?? 'Patient'}
                            </p>
                            <p className="text-[11px] text-slate-500">{apt.reason}</p>
                          </td>
                          <td className="px-4 py-3">
                            <p className="font-medium text-slate-800 dark:text-slate-200">
                              {doc?.fullName ?? 'Physician'}
                            </p>
                            <p className="text-[11px] text-slate-500">{dept?.name}</p>
                          </td>
                          <td className="px-4 py-3 font-mono tabular-nums">
                            {apt.date} · {apt.timeSlot}
                          </td>
                          <td className="px-4 py-3">
                            <StatusLabel label={apt.status} tone={statusTone(apt.status)} />
                          </td>
                          <td className="px-4 py-3 text-right">
                            <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                              {apt.status !== 'Cancelled' && apt.status !== 'Completed' && (
                                <button
                                  type="button"
                                  onClick={() => setRescheduleTarget(apt)}
                                  className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2 py-1 text-[11px] font-medium hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
                                >
                                  <CalendarClock className="h-3 w-3" />
                                  Reschedule
                                </button>
                              )}
                              {canManageStaff && apt.status === 'Scheduled' && (
                                <button
                                  type="button"
                                  onClick={() => void updateStatus(apt, 'Confirmed')}
                                  className="rounded-md bg-teal-600 px-2 py-1 text-[11px] font-medium text-white hover:bg-teal-700"
                                >
                                  Confirm
                                </button>
                              )}
                              {canManageStaff &&
                                (apt.status === 'Scheduled' || apt.status === 'Confirmed') && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => void updateStatus(apt, 'Completed')}
                                      className="rounded-md bg-slate-900 px-2 py-1 text-[11px] font-medium text-white hover:bg-slate-800 dark:bg-slate-700"
                                    >
                                      Complete
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => void updateStatus(apt, 'No-show')}
                                      className="rounded-md border border-amber-300 px-2 py-1 text-[11px] font-medium text-amber-700 hover:bg-amber-50 dark:border-amber-800 dark:text-amber-400"
                                    >
                                      No-show
                                    </button>
                                  </>
                                )}
                              {apt.status !== 'Cancelled' && apt.status !== 'Completed' && (
                                <button
                                  type="button"
                                  onClick={() => void updateStatus(apt, 'Cancelled')}
                                  className="rounded-md border border-red-200 px-2 py-1 text-[11px] font-medium text-red-600 hover:bg-red-50 dark:border-red-900/50 dark:text-red-400"
                                >
                                  Cancel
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
      ) : (
        /* Calendar Grid View */
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-4 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {calendarMonth.toLocaleString('en-US', { month: 'long', year: 'numeric' })}
            </h3>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() =>
                  setCalendarMonth(
                    new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() - 1, 1)
                  )
                }
                className="rounded-lg border border-slate-200 p-1.5 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() =>
                  setCalendarMonth(
                    new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() + 1, 1)
                  )
                }
                className="rounded-lg border border-slate-200 p-1.5 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>
          <div className="grid grid-cols-7 gap-px overflow-hidden rounded-lg border border-slate-200 bg-slate-200 dark:border-slate-800 dark:bg-slate-800">
            {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
              <div
                key={d}
                className="bg-slate-50 px-2 py-2 text-center text-[11px] font-semibold text-slate-500 dark:bg-slate-950 dark:text-slate-400"
              >
                {d}
              </div>
            ))}
            {calendarDays.map((cell, idx) => {
              const dayAppts = cell.dateStr
                ? filtered.filter((a) => a.date === cell.dateStr)
                : [];
              return (
                <div
                  key={idx}
                  className="min-h-24 bg-white p-2 dark:bg-slate-900"
                >
                  {cell.dayNum && (
                    <>
                      <p className="font-mono text-[11px] font-semibold text-slate-500 tabular-nums">
                        {cell.dayNum}
                      </p>
                      <div className="mt-1 space-y-1">
                        {dayAppts.slice(0, 3).map((a) => {
                          const pat = patients.find((p) => p.id === a.patientId);
                          return (
                            <div
                              key={a.id}
                              className={`truncate rounded px-1.5 py-0.5 text-[10px] font-medium ${
                                a.status === 'Cancelled'
                                  ? 'bg-red-500/10 text-red-700 line-through dark:text-red-400'
                                  : 'bg-teal-500/10 text-teal-800 dark:text-teal-300'
                              }`}
                            >
                              {a.timeSlot} {pat?.fullName.split(' ')[0] ?? ''}
                            </div>
                          );
                        })}
                        {dayAppts.length > 3 && (
                          <p className="text-[10px] text-slate-400">
                            +{dayAppts.length - 3} more
                          </p>
                        )}
                      </div>
                    </>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Book Appointment Modal */}
      <BookAppointmentModal
        open={bookOpen}
        onClose={() => setBookOpen(false)}
        patients={patients}
        onBooked={async () => {
          setBookOpen(false);
          await Promise.all([loadAll(), refreshNotifications()]);
        }}
      />

      {/* Reschedule Appointment Modal */}
      <RescheduleModal
        appointment={rescheduleTarget}
        onClose={() => setRescheduleTarget(null)}
        onRescheduled={async () => {
          setRescheduleTarget(null);
          await loadAll();
        }}
      />
    </div>
  );
};

const BookAppointmentModal: React.FC<{
  open: boolean;
  onClose: () => void;
  patients: Patient[];
  onBooked: () => Promise<void>;
}> = ({ open, onClose, patients, onBooked }) => {
  const { user, departments, doctors, pushToast } = useApp();
  const [patientId, setPatientId] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [doctorId, setDoctorId] = useState('');
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [timeSlot, setTimeSlot] = useState('');
  const [reason, setReason] = useState('');
  const [slots, setSlots] = useState<Array<{ time: string; available: boolean }>>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      if (user?.role === 'patient' && user.linkedPatientId) {
        setPatientId(user.linkedPatientId);
      } else if (patients.length > 0 && !patientId) {
        setPatientId(patients[0].id);
      }
      if (departments.length > 0 && !departmentId) {
        setDepartmentId(departments[0].id);
      }
    }
  }, [open, user, patients, departments, patientId, departmentId]);

  const deptDoctors = useMemo(
    () => doctors.filter((d) => !departmentId || d.departmentId === departmentId),
    [doctors, departmentId]
  );

  useEffect(() => {
    if (deptDoctors.length > 0 && !deptDoctors.some((d) => d.id === doctorId)) {
      setDoctorId(deptDoctors[0].id);
    }
  }, [deptDoctors, doctorId]);

  useEffect(() => {
    if (!doctorId || !date || !open) return;
    apiRequest<{ slots: Array<{ time: string; available: boolean }> }>(
      `/api/appointments/slots?doctorId=${doctorId}&date=${date}`
    )
      .then((res) => {
        setSlots(res.slots);
        const firstAvailable = res.slots.find((s) => s.available);
        setTimeSlot(firstAvailable?.time || '');
      })
      .catch(() => {});
  }, [doctorId, date, open]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!timeSlot) {
      pushToast('Select a time slot', 'error', 'All slots may be booked on this date.');
      return;
    }
    setSaving(true);
    try {
      await apiRequest('/api/appointments', {
        method: 'POST',
        body: JSON.stringify({ patientId, doctorId, date, timeSlot, reason }),
      });
      pushToast('Appointment booked', 'success', `Reserved ${date} at ${timeSlot}.`);
      setReason('');
      await onBooked();
    } catch (err) {
      pushToast('Booking failed', 'error', (err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Book Appointment"
      subtitle="Live slot availability prevents double booking."
      maxWidth="max-w-xl"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {user?.role !== 'patient' && (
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
        )}

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium">Department *</label>
            <select
              required
              value={departmentId}
              onChange={(e) => setDepartmentId(e.target.value)}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
            >
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Physician *</label>
            <select
              required
              value={doctorId}
              onChange={(e) => setDoctorId(e.target.value)}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
            >
              {deptDoctors.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.fullName} (${d.consultationFee})
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium">Appointment Date *</label>
          <input
            type="date"
            required
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
          />
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-medium">
            Available Time Slots (Booked slots are disabled)
          </label>
          <div className="grid grid-cols-4 gap-2">
            {slots.map((s) => (
              <button
                key={s.time}
                type="button"
                disabled={!s.available}
                onClick={() => setTimeSlot(s.time)}
                className={`rounded-lg border px-2 py-2 font-mono text-xs transition-colors ${
                  !s.available
                    ? 'cursor-not-allowed border-slate-100 bg-slate-100 text-slate-400 line-through dark:border-slate-800 dark:bg-slate-950 dark:text-slate-600'
                    : timeSlot === s.time
                      ? 'border-teal-600 bg-teal-600 font-semibold text-white'
                      : 'border-slate-200 hover:border-teal-600 dark:border-slate-700'
                }`}
              >
                {s.time}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium">Reason for Visit *</label>
          <input
            required
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="e.g. Annual checkup, cardiac follow-up..."
            className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
          />
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium dark:border-slate-700"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving || !timeSlot}
            className="rounded-lg bg-teal-600 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-700 disabled:opacity-50"
          >
            {saving ? 'Booking...' : 'Confirm Booking'}
          </button>
        </div>
      </form>
    </Modal>
  );
};

const RescheduleModal: React.FC<{
  appointment: Appointment | null;
  onClose: () => void;
  onRescheduled: () => Promise<void>;
}> = ({ appointment, onClose, onRescheduled }) => {
  const { pushToast } = useApp();
  const [date, setDate] = useState('');
  const [timeSlot, setTimeSlot] = useState('');
  const [slots, setSlots] = useState<Array<{ time: string; available: boolean }>>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (appointment) {
      setDate(appointment.date);
      setTimeSlot(appointment.timeSlot);
    }
  }, [appointment]);

  useEffect(() => {
    if (!appointment || !date) return;
    apiRequest<{ slots: Array<{ time: string; available: boolean }> }>(
      `/api/appointments/slots?doctorId=${appointment.doctorId}&date=${date}`
    )
      .then((res) => setSlots(res.slots))
      .catch(() => {});
  }, [appointment, date]);

  if (!appointment) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiRequest(`/api/appointments/${appointment.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ date, timeSlot }),
      });
      pushToast('Appointment rescheduled', 'success', `Moved to ${date} at ${timeSlot}.`);
      await onRescheduled();
    } catch (err) {
      pushToast('Reschedule failed', 'error', (err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={true}
      onClose={onClose}
      title={`Reschedule · ${appointment.appointmentCode}`}
      maxWidth="max-w-md"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="mb-1 block text-xs font-medium">New Date</label>
          <input
            type="date"
            required
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
          />
        </div>
        <div>
          <label className="mb-1.5 block text-xs font-medium">Select Open Slot</label>
          <div className="grid grid-cols-4 gap-2">
            {slots.map((s) => (
              <button
                key={s.time}
                type="button"
                disabled={!s.available}
                onClick={() => setTimeSlot(s.time)}
                className={`rounded-lg border px-2 py-2 font-mono text-xs ${
                  !s.available
                    ? 'cursor-not-allowed border-slate-100 bg-slate-100 text-slate-400 line-through dark:border-slate-800 dark:bg-slate-950'
                    : timeSlot === s.time
                      ? 'border-teal-600 bg-teal-600 font-semibold text-white'
                      : 'border-slate-200 hover:border-teal-600 dark:border-slate-700'
                }`}
              >
                {s.time}
              </button>
            ))}
          </div>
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
            {saving ? 'Updating...' : 'Save New Slot'}
          </button>
        </div>
      </form>
    </Modal>
  );
};
