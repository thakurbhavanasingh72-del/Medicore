import React, { useEffect, useMemo, useState } from 'react';
import { CalendarDays, Clock, DollarSign, Pencil, Plus, Search, Stethoscope } from 'lucide-react';
import type { Appointment, Doctor, DoctorAvailabilityStatus } from '../../shared/types';
import { apiRequest } from '../../lib/api';
import { useApp } from '../../context/AppContext';
import { Modal, StatusLabel } from '../ui/Common';

export const DoctorsView: React.FC = () => {
  const { user, doctors, departments, refreshDirectory, pushToast } = useApp();
  const [search, setSearch] = useState('');
  const [deptFilter, setDeptFilter] = useState('ALL');
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [selectedDocForSchedule, setSelectedDocForSchedule] = useState<Doctor | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editingDoc, setEditingDoc] = useState<Doctor | null>(null);

  useEffect(() => {
    if (user?.role !== 'pharmacist') {
      apiRequest<{ appointments: Appointment[] }>('/api/appointments')
        .then((res) => setAppointments(res.appointments))
        .catch(() => {});
    }
  }, [user?.role]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return doctors.filter((d) => {
      const matchSearch =
        !q ||
        d.fullName.toLowerCase().includes(q) ||
        d.specialization.toLowerCase().includes(q) ||
        d.doctorCode.toLowerCase().includes(q);
      const matchDept = deptFilter === 'ALL' || d.departmentId === deptFilter;
      return matchSearch && matchDept;
    });
  }, [doctors, search, deptFilter]);

  const handleStatusChange = async (doc: Doctor, status: DoctorAvailabilityStatus) => {
    try {
      await apiRequest(`/api/doctors/${doc.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ availabilityStatus: status }),
      });
      await refreshDirectory();
      pushToast('Availability updated', 'success', `${doc.fullName}: ${status}`);
    } catch (err) {
      pushToast('Update failed', 'error', (err as Error).message);
    }
  };

  const statusTone = (status: DoctorAvailabilityStatus) => {
    if (status === 'Available') return 'success';
    if (status === 'In Consultation') return 'info';
    if (status === 'In Surgery') return 'warning';
    return 'neutral';
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative w-72">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search doctors or specialties..."
              className="w-full rounded-lg border border-slate-200 bg-white py-2 pr-3 pl-9 text-xs dark:border-slate-700 dark:bg-slate-900"
            />
          </div>
          <select
            value={deptFilter}
            onChange={(e) => setDeptFilter(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
          >
            <option value="ALL">All Departments</option>
            {departments.map((dept) => (
              <option key={dept.id} value={dept.id}>
                {dept.name}
              </option>
            ))}
          </select>
        </div>

        {user?.role === 'admin' && (
          <button
            type="button"
            onClick={() => {
              setEditingDoc(null);
              setFormOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-teal-600 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-700"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Add Physician</span>
          </button>
        )}
      </div>

      <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
        {filtered.map((doc) => {
          const dept = departments.find((d) => d.id === doc.departmentId);
          const docApptCount = appointments.filter((a) => a.doctorId === doc.id).length;
          const canUpdateOwnStatus =
            user?.role === 'admin' ||
            (user?.role === 'doctor' && user.linkedDoctorId === doc.id);

          return (
            <div
              key={doc.id}
              className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
            >
              <div>
                <div className="flex items-start gap-4">
                  <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-slate-100 dark:border-slate-700 dark:bg-slate-800">
                    {doc.avatarUrl ? (
                      <img
                        src={doc.avatarUrl}
                        alt={doc.fullName}
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <Stethoscope className="h-6 w-6 text-teal-600" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] text-teal-700 dark:text-teal-400">
                        {doc.doctorCode} · {dept?.name}
                      </span>
                      <StatusLabel
                        label={doc.availabilityStatus}
                        tone={statusTone(doc.availabilityStatus)}
                      />
                    </div>
                    <h3 className="mt-1 truncate text-sm font-bold text-slate-900 dark:text-slate-100">
                      {doc.fullName}
                    </h3>
                    <p className="text-xs text-slate-600 dark:text-slate-300">
                      {doc.specialization}
                    </p>
                  </div>
                </div>

                <p className="mt-3 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                  {doc.bio || doc.qualifications}
                </p>

                <div className="mt-4 grid grid-cols-2 gap-3 border-t border-slate-100 pt-3 text-xs dark:border-slate-800">
                  <div className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                    <Clock className="h-3.5 w-3.5 text-slate-400" />
                    <span>{doc.workingHours}</span>
                  </div>
                  <div className="flex items-center gap-1.5 font-mono text-slate-800 dark:text-slate-200 tabular-nums">
                    <DollarSign className="h-3.5 w-3.5 text-teal-600" />
                    <span>${doc.consultationFee} consult</span>
                  </div>
                </div>
                <p className="mt-2 text-[11px] text-slate-500 dark:text-slate-400">
                  {doc.qualifications} · {doc.experienceYears} yrs exp · Days:{' '}
                  {doc.workingDays.join(', ')}
                </p>
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                {canUpdateOwnStatus ? (
                  <select
                    value={doc.availabilityStatus}
                    onChange={(e) =>
                      void handleStatusChange(doc, e.target.value as DoctorAvailabilityStatus)
                    }
                    className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] font-medium dark:border-slate-700 dark:bg-slate-950"
                  >
                    <option value="Available">Available</option>
                    <option value="In Consultation">In Consultation</option>
                    <option value="In Surgery">In Surgery</option>
                    <option value="On Leave">On Leave</option>
                    <option value="Off Duty">Off Duty</option>
                  </select>
                ) : (
                  <span className="text-[11px] text-slate-400">{doc.email}</span>
                )}

                <div className="flex items-center gap-1.5">
                  {user?.role !== 'pharmacist' && (
                    <button
                      type="button"
                      onClick={() => setSelectedDocForSchedule(doc)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-[11px] font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
                    >
                      <CalendarDays className="h-3 w-3 text-teal-600" />
                      Schedule ({docApptCount})
                    </button>
                  )}
                  {user?.role === 'admin' && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingDoc(doc);
                        setFormOpen(true);
                      }}
                      className="rounded-lg border border-slate-200 p-1.5 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
                      aria-label={`Edit ${doc.fullName}`}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Doctor Schedule Modal */}
      <Modal
        open={Boolean(selectedDocForSchedule)}
        onClose={() => setSelectedDocForSchedule(null)}
        title={`Appointments · ${selectedDocForSchedule?.fullName || ''}`}
      >
        {selectedDocForSchedule && (
          <div className="space-y-2.5">
            {appointments.filter((a) => a.doctorId === selectedDocForSchedule.id).length === 0 ? (
              <p className="text-xs text-slate-500">No appointments assigned to this physician.</p>
            ) : (
              appointments
                .filter((a) => a.doctorId === selectedDocForSchedule.id)
                .map((a) => (
                  <div
                    key={a.id}
                    className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 p-3 text-xs dark:border-slate-800"
                  >
                    <div>
                      <p className="font-mono font-semibold">{a.appointmentCode}</p>
                      <p className="text-slate-500">
                        {a.date} at {a.timeSlot} · {a.reason}
                      </p>
                    </div>
                    <StatusLabel
                      label={a.status}
                      tone={
                        a.status === 'Confirmed' || a.status === 'Completed'
                          ? 'success'
                          : a.status === 'Cancelled'
                            ? 'danger'
                            : 'info'
                      }
                    />
                  </div>
                ))
            )}
          </div>
        )}
      </Modal>

      {/* Add/Edit Doctor Modal */}
      <DoctorFormModal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        doctor={editingDoc}
        departments={departments}
        onSaved={async () => {
          setFormOpen(false);
          await refreshDirectory();
        }}
      />
    </div>
  );
};

const DoctorFormModal: React.FC<{
  open: boolean;
  onClose: () => void;
  doctor: Doctor | null;
  departments: { id: string; name: string }[];
  onSaved: () => Promise<void>;
}> = ({ open, onClose, doctor, departments, onSaved }) => {
  const { pushToast } = useApp();
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('+1 (555) 201-4190');
  const [departmentId, setDepartmentId] = useState('');
  const [specialization, setSpecialization] = useState('');
  const [qualifications, setQualifications] = useState('MD');
  const [experienceYears, setExperienceYears] = useState(8);
  const [consultationFee, setConsultationFee] = useState(160);
  const [workingHours, setWorkingHours] = useState('09:00 - 17:00');
  const [bio, setBio] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (doctor) {
      setFullName(doctor.fullName);
      setEmail(doctor.email);
      setPhone(doctor.phone);
      setDepartmentId(doctor.departmentId);
      setSpecialization(doctor.specialization);
      setQualifications(doctor.qualifications);
      setExperienceYears(doctor.experienceYears);
      setConsultationFee(doctor.consultationFee);
      setWorkingHours(doctor.workingHours);
      setBio(doctor.bio);
    } else {
      setFullName('');
      setEmail('');
      setPhone('+1 (555) 201-4190');
      setDepartmentId(departments[0]?.id || '');
      setSpecialization('');
      setQualifications('MD');
      setExperienceYears(8);
      setConsultationFee(160);
      setWorkingHours('09:00 - 17:00');
      setBio('');
    }
  }, [doctor, departments, open]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        fullName,
        email,
        phone,
        departmentId,
        specialization,
        qualifications,
        experienceYears,
        consultationFee,
        workingHours,
        bio,
      };
      if (doctor) {
        await apiRequest(`/api/doctors/${doctor.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        pushToast('Physician updated', 'success');
      } else {
        await apiRequest('/api/doctors', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        pushToast('Physician added', 'success');
      }
      await onSaved();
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
      title={doctor ? `Edit ${doctor.fullName}` : 'Add New Physician'}
      maxWidth="max-w-xl"
    >
      <form onSubmit={handleSubmit} className="grid gap-3.5 sm:grid-cols-2">
        <div>
          <label className="mb-1 block text-xs font-medium">Full Name *</label>
          <input
            required
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            placeholder="Dr. Jordan Patel, MD"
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
          <label className="mb-1 block text-xs font-medium">Specialization *</label>
          <input
            required
            value={specialization}
            onChange={(e) => setSpecialization(e.target.value)}
            className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium">Qualifications</label>
          <input
            value={qualifications}
            onChange={(e) => setQualifications(e.target.value)}
            className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium">Working Hours</label>
          <input
            value={workingHours}
            onChange={(e) => setWorkingHours(e.target.value)}
            className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium">Experience (Years)</label>
          <input
            type="number"
            min={0}
            value={experienceYears}
            onChange={(e) => setExperienceYears(Number(e.target.value))}
            className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium">Consultation Fee ($)</label>
          <input
            type="number"
            min={0}
            value={consultationFee}
            onChange={(e) => setConsultationFee(Number(e.target.value))}
            className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
          />
        </div>
        <div className="sm:col-span-2">
          <label className="mb-1 block text-xs font-medium">Biography</label>
          <textarea
            rows={2}
            value={bio}
            onChange={(e) => setBio(e.target.value)}
            className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
          />
        </div>
        <div className="flex justify-end gap-2 sm:col-span-2">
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
            {saving ? 'Saving...' : doctor ? 'Save Physician' : 'Add Physician'}
          </button>
        </div>
      </form>
    </Modal>
  );
};
