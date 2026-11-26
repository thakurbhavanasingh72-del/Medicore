import crypto from 'crypto';
import express from 'express';
import type {
  Appointment,
  AppointmentStatus,
  Bill,
  BillLineItem,
  Doctor,
  EmergencyPriority,
  EmergencyStatus,
  LabSampleStatus,
  Medicine,
  Patient,
  PrescriptionItem,
  UserAccount,
  UserRole,
} from '../src/shared/types.ts';
import { runHospitalAssistant } from './ai.ts';
import {
  createAuthMiddleware,
  hashPassword,
  signSessionToken,
  verifyPassword,
  type AuthenticatedRequest,
} from './auth.ts';
import { db, isSupabaseConfigured } from './db.ts';

const STANDARD_SLOTS = [
  '09:00',
  '09:30',
  '10:00',
  '10:30',
  '11:00',
  '11:30',
  '13:30',
  '14:00',
  '14:30',
  '15:00',
  '15:30',
  '16:00',
];

const DEMO_ACCOUNT_META: Array<{
  role: UserRole;
  email: string;
  label: string;
  name: string;
  summary: string;
}> = [
  {
    role: 'admin',
    email: 'admin@medicore.hospital',
    label: 'Administrator',
    name: 'Marcus Vance, MHA',
    summary: 'Full hospital analytics, staff, beds, billing, pharmacy & audit logs',
  },
  {
    role: 'doctor',
    email: 'elizabeth.chen@medicore.hospital',
    label: 'Doctor',
    name: 'Dr. Elizabeth Chen, MD',
    summary: 'Clinical schedule, patient charts, prescriptions & lab orders',
  },
  {
    role: 'receptionist',
    email: 'maya.lin@medicore.hospital',
    label: 'Receptionist',
    name: 'Maya Lin',
    summary: 'Patient intake, appointments, QR verification, billing & emergency desk',
  },
  {
    role: 'pharmacist',
    email: 'david.osei@medicore.hospital',
    label: 'Pharmacist',
    name: 'David Osei, PharmD',
    summary: 'Medicine stock, batch & expiry tracking, prescription dispensing',
  },
  {
    role: 'patient',
    email: 'claire.bennett@patient.example',
    label: 'Patient',
    name: 'Claire Bennett',
    summary: 'Personal appointments, medical records, lab results, bills & QR ID',
  },
];

function nextCode(prefix: string, count: number): string {
  const year = new Date().getFullYear();
  return `${prefix}-${year}-${String(count + 101).padStart(4, '0')}`;
}

export function createApiRouter() {
  const router = express.Router();
  const { requireAuth, requireRoles } = createAuthMiddleware((id) => db.getUserById(id));

  // Health / Capability Check (non-sensitive)
  router.get('/health', (_req, res) => {
    res.json({
      status: 'ok',
      supabaseConfigured: isSupabaseConfigured(),
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
    });
  });

  // Public Demo Account Directory (no passwords exposed)
  router.get('/auth/demo-accounts', (_req, res) => {
    res.json({ accounts: DEMO_ACCOUNT_META });
  });

  // Standard Email + Password Login
  router.post('/auth/login', (req, res) => {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!email || !password) {
      res.status(400).json({ error: 'Email and password are required.' });
      return;
    }

    const account = db.getUserAccountByEmail(email);
    if (!account || !account.isActive || !verifyPassword(password, account.passwordHash)) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    const safeUser = db.stripPassword(account);
    const token = signSessionToken(safeUser);
    res.json({ token, user: safeUser });
  });

  // 1-Click Demo Mode Sign-In (strictly scoped to pre-seeded demo role accounts)
  router.post('/auth/demo-login', (req, res) => {
    const role = typeof req.body?.role === 'string' ? (req.body.role as UserRole) : null;
    const demo = DEMO_ACCOUNT_META.find((d) => d.role === role);
    if (!demo) {
      res.status(400).json({ error: 'Unsupported demo role selected.' });
      return;
    }
    const account = db.getUserAccountByEmail(demo.email);
    if (!account) {
      res.status(404).json({ error: 'Demo account unavailable.' });
      return;
    }
    const safeUser = db.stripPassword(account);
    const token = signSessionToken(safeUser);
    res.json({ token, user: safeUser });
  });

  // Patient Self-Registration
  router.post('/auth/register', (req, res) => {
    const fullName = typeof req.body?.fullName === 'string' ? req.body.fullName.trim() : '';
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const phone = typeof req.body?.phone === 'string' ? req.body.phone.trim() : '';
    const dateOfBirth =
      typeof req.body?.dateOfBirth === 'string' && req.body.dateOfBirth
        ? req.body.dateOfBirth
        : '1990-01-01';
    const gender =
      req.body?.gender === 'Male' || req.body?.gender === 'Female' || req.body?.gender === 'Other'
        ? req.body.gender
        : 'Other';
    const bloodGroup =
      typeof req.body?.bloodGroup === 'string' ? req.body.bloodGroup : 'O+';

    if (!fullName || fullName.length < 2) {
      res.status(400).json({ error: 'Full name must be at least 2 characters.' });
      return;
    }
    if (!email || !email.includes('@')) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }
    if (password.length < 8) {
      res.status(400).json({ error: 'Password must be at least 8 characters.' });
      return;
    }
    if (db.getUserAccountByEmail(email)) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }

    const store = db.snapshot();
    const userId = db.newId('usr');
    const patientId = db.newId('pat');
    const patientCode = nextCode('MC', store.patients.length);
    const qrToken = 'mc-qr-' + crypto.randomBytes(8).toString('hex');

    const newPatient: Patient = {
      id: patientId,
      userId,
      patientCode,
      fullName,
      dateOfBirth,
      gender,
      bloodGroup: bloodGroup as Patient['bloodGroup'],
      phone: phone || 'Not provided',
      email,
      address: typeof req.body?.address === 'string' ? req.body.address.trim() : 'Not provided',
      emergencyContactName:
        typeof req.body?.emergencyContactName === 'string'
          ? req.body.emergencyContactName.trim()
          : 'Not provided',
      emergencyContactPhone:
        typeof req.body?.emergencyContactPhone === 'string'
          ? req.body.emergencyContactPhone.trim()
          : 'Not provided',
      allergies: [],
      medicalHistory: [],
      documents: [],
      qrToken,
      createdAt: new Date().toISOString(),
    };

    const newUser: UserAccount = {
      id: userId,
      email,
      passwordHash: hashPassword(password),
      fullName,
      role: 'patient',
      phone: phone || '',
      linkedPatientId: patientId,
      isActive: true,
      createdAt: new Date().toISOString(),
    };

    store.patients.unshift(newPatient);
    store.users.push(newUser);
    const safeUser = db.stripPassword(newUser);
    db.logActivity({
      user: safeUser,
      action: 'PATIENT_REGISTERED',
      entityType: 'Patient',
      entityId: patientCode,
      details: `New patient self-registration: ${fullName} (${patientCode}).`,
    });
    db.pushNotification({
      targetRoles: ['admin', 'receptionist'],
      title: 'New Patient Registered',
      message: `${fullName} (${patientCode}) completed portal registration.`,
      category: 'appointment',
      actionView: 'patients',
    });
    db.save();

    const token = signSessionToken(safeUser);
    res.status(201).json({ token, user: safeUser });
  });

  // Current User Profile
  router.get('/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
    res.json({ user: req.authUser });
  });

  router.patch('/auth/profile', requireAuth, (req: AuthenticatedRequest, res) => {
    const store = db.snapshot();
    const account = store.users.find((u) => u.id === req.authUser!.id);
    if (!account) {
      res.status(404).json({ error: 'Account not found.' });
      return;
    }

    if (typeof req.body?.fullName === 'string' && req.body.fullName.trim().length >= 2) {
      account.fullName = req.body.fullName.trim();
    }
    if (typeof req.body?.phone === 'string') {
      account.phone = req.body.phone.trim();
    }
    if (typeof req.body?.newPassword === 'string' && req.body.newPassword.length > 0) {
      if (req.body.newPassword.length < 8) {
        res.status(400).json({ error: 'New password must be at least 8 characters.' });
        return;
      }
      if (
        typeof req.body?.currentPassword !== 'string' ||
        !verifyPassword(req.body.currentPassword, account.passwordHash)
      ) {
        res.status(400).json({ error: 'Current password is incorrect.' });
        return;
      }
      account.passwordHash = hashPassword(req.body.newPassword);
    }

    const safeUser = db.stripPassword(account);
    db.logActivity({
      user: safeUser,
      action: 'PROFILE_UPDATED',
      entityType: 'User',
      entityId: safeUser.id,
      details: 'Updated account profile settings.',
    });
    db.save();
    res.json({ user: safeUser });
  });

  // Dashboard Summary (role-aware)
  router.get('/dashboard', requireAuth, (req: AuthenticatedRequest, res) => {
    const user = req.authUser!;
    const store = db.snapshot();
    const summary = db.computeDashboardSummary();

    if (user.role === 'patient') {
      const patient = store.patients.find((p) => p.id === user.linkedPatientId);
      const myAppointments = store.appointments.filter((a) => a.patientId === user.linkedPatientId);
      const myBills = store.bills.filter((b) => b.patientId === user.linkedPatientId);
      const myReports = store.laboratoryReports.filter((r) => r.patientId === user.linkedPatientId);
      const myPrescriptions = store.prescriptions.filter((rx) => rx.patientId === user.linkedPatientId);

      res.json({
        role: user.role,
        summary: {
          upcomingAppointments: myAppointments.filter(
            (a) => a.status === 'Scheduled' || a.status === 'Confirmed'
          ).length,
          completedVisits: myAppointments.filter((a) => a.status === 'Completed').length,
          pendingBillsTotal: myBills
            .filter((b) => b.status !== 'Paid')
            .reduce((s, b) => s + Math.max(0, b.totalAmount - b.paidAmount), 0),
          completedLabReports: myReports.filter((r) => r.sampleStatus === 'Completed').length,
          activePrescriptions: myPrescriptions.filter((rx) => rx.status !== 'Cancelled').length,
        },
        patient,
        upcomingAppointments: myAppointments.slice(0, 5),
        recentBills: myBills.slice(0, 5),
        recentReports: myReports.slice(0, 5),
      });
      return;
    }

    res.json({
      role: user.role,
      summary,
      recentActivities:
        user.role === 'admin' ? store.activityLogs.slice(0, 10) : store.activityLogs.slice(0, 5),
    });
  });

  // Global Search (role-scoped)
  router.get('/search', requireAuth, (req: AuthenticatedRequest, res) => {
    const user = req.authUser!;
    const q = (typeof req.query.q === 'string' ? req.query.q : '').trim().toLowerCase();
    if (!q || q.length < 2) {
      res.json({ results: [] });
      return;
    }
    const store = db.snapshot();
    const results: Array<{
      type: 'patient' | 'doctor' | 'appointment' | 'medicine' | 'invoice';
      id: string;
      title: string;
      subtitle: string;
      view: string;
    }> = [];

    // Doctors (visible to all)
    for (const d of store.doctors) {
      if (
        d.fullName.toLowerCase().includes(q) ||
        d.specialization.toLowerCase().includes(q) ||
        d.doctorCode.toLowerCase().includes(q)
      ) {
        results.push({
          type: 'doctor',
          id: d.id,
          title: d.fullName,
          subtitle: `${d.specialization} · ${d.doctorCode}`,
          view: 'doctors',
        });
      }
    }

    // Patients (staff or self)
    const visiblePatients =
      user.role === 'patient'
        ? store.patients.filter((p) => p.id === user.linkedPatientId)
        : store.patients;

    for (const p of visiblePatients) {
      if (
        p.fullName.toLowerCase().includes(q) ||
        p.patientCode.toLowerCase().includes(q) ||
        p.email.toLowerCase().includes(q) ||
        p.phone.toLowerCase().includes(q)
      ) {
        results.push({
          type: 'patient',
          id: p.id,
          title: p.fullName,
          subtitle: `${p.patientCode} · ${p.bloodGroup}`,
          view: 'patients',
        });
      }
    }

    // Appointments (scoped)
    const visibleAppts =
      user.role === 'patient'
        ? store.appointments.filter((a) => a.patientId === user.linkedPatientId)
        : user.role === 'doctor'
          ? store.appointments.filter((a) => a.doctorId === user.linkedDoctorId)
          : store.appointments;

    for (const a of visibleAppts) {
      const p = store.patients.find((x) => x.id === a.patientId);
      if (
        a.appointmentCode.toLowerCase().includes(q) ||
        a.reason.toLowerCase().includes(q) ||
        (p && p.fullName.toLowerCase().includes(q))
      ) {
        results.push({
          type: 'appointment',
          id: a.id,
          title: `${a.appointmentCode} · ${p?.fullName ?? 'Patient'}`,
          subtitle: `${a.date} ${a.timeSlot} · ${a.status}`,
          view: 'appointments',
        });
      }
    }

    // Medicines (admin, pharmacist, doctor)
    if (user.role === 'admin' || user.role === 'pharmacist' || user.role === 'doctor') {
      for (const m of store.medicines) {
        if (
          m.name.toLowerCase().includes(q) ||
          m.genericName.toLowerCase().includes(q) ||
          m.batchNumber.toLowerCase().includes(q)
        ) {
          results.push({
            type: 'medicine',
            id: m.id,
            title: m.name,
            subtitle: `${m.batchNumber} · Qty: ${m.quantity} ${m.unit}`,
            view: 'pharmacy',
          });
        }
      }
    }

    // Invoices (admin, receptionist, or own patient)
    const visibleBills =
      user.role === 'patient'
        ? store.bills.filter((b) => b.patientId === user.linkedPatientId)
        : user.role === 'admin' || user.role === 'receptionist'
          ? store.bills
          : [];

    for (const b of visibleBills) {
      const p = store.patients.find((x) => x.id === b.patientId);
      if (
        b.invoiceNumber.toLowerCase().includes(q) ||
        (p && p.fullName.toLowerCase().includes(q))
      ) {
        results.push({
          type: 'invoice',
          id: b.id,
          title: `${b.invoiceNumber} · ${p?.fullName ?? 'Patient'}`,
          subtitle: `$${b.totalAmount.toFixed(2)} · ${b.status}`,
          view: 'billing',
        });
      }
    }

    res.json({ results: results.slice(0, 12) });
  });

  // Departments
  router.get('/departments', requireAuth, (_req, res) => {
    res.json({ departments: db.snapshot().departments });
  });

  // Doctors
  router.get('/doctors', requireAuth, (_req, res) => {
    res.json({ doctors: db.snapshot().doctors });
  });

  router.post(
    '/doctors',
    requireAuth,
    requireRoles('admin'),
    (req: AuthenticatedRequest, res) => {
      const store = db.snapshot();
      const fullName = typeof req.body?.fullName === 'string' ? req.body.fullName.trim() : '';
      const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
      const departmentId = typeof req.body?.departmentId === 'string' ? req.body.departmentId : '';
      const specialization =
        typeof req.body?.specialization === 'string' ? req.body.specialization.trim() : '';

      if (!fullName || !email || !departmentId || !specialization) {
        res.status(400).json({ error: 'Name, email, department, and specialization are required.' });
        return;
      }

      const newDoctor: Doctor = {
        id: db.newId('doc'),
        doctorCode: `DOC-${101 + store.doctors.length}`,
        fullName,
        email,
        phone: typeof req.body?.phone === 'string' ? req.body.phone.trim() : '+1 (555) 201-4900',
        departmentId,
        specialization,
        qualifications:
          typeof req.body?.qualifications === 'string' ? req.body.qualifications.trim() : 'MD',
        experienceYears: Number(req.body?.experienceYears) || 5,
        consultationFee: Number(req.body?.consultationFee) || 150,
        workingDays: Array.isArray(req.body?.workingDays)
          ? req.body.workingDays
          : ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'],
        workingHours:
          typeof req.body?.workingHours === 'string' ? req.body.workingHours : '09:00 - 17:00',
        availabilityStatus: req.body?.availabilityStatus || 'Available',
        bio: typeof req.body?.bio === 'string' ? req.body.bio.trim() : '',
      };

      store.doctors.push(newDoctor);
      db.logActivity({
        user: req.authUser!,
        action: 'DOCTOR_CREATED',
        entityType: 'Doctor',
        entityId: newDoctor.doctorCode,
        details: `Added ${newDoctor.fullName} (${newDoctor.specialization}).`,
      });
      db.save();
      res.status(201).json({ doctor: newDoctor });
    }
  );

  router.patch(
    '/doctors/:id',
    requireAuth,
    requireRoles('admin', 'doctor'),
    (req: AuthenticatedRequest, res) => {
      const store = db.snapshot();
      const doc = store.doctors.find((d) => d.id === req.params.id);
      if (!doc) {
        res.status(404).json({ error: 'Doctor not found.' });
        return;
      }
      if (req.authUser!.role === 'doctor' && req.authUser!.linkedDoctorId !== doc.id) {
        res.status(403).json({ error: 'Doctors can only update their own availability profile.' });
        return;
      }

      if (req.authUser!.role === 'admin') {
        if (typeof req.body?.fullName === 'string') doc.fullName = req.body.fullName.trim();
        if (typeof req.body?.phone === 'string') doc.phone = req.body.phone.trim();
        if (typeof req.body?.departmentId === 'string') doc.departmentId = req.body.departmentId;
        if (typeof req.body?.specialization === 'string')
          doc.specialization = req.body.specialization.trim();
        if (typeof req.body?.qualifications === 'string')
          doc.qualifications = req.body.qualifications.trim();
        if (req.body?.experienceYears !== undefined)
          doc.experienceYears = Math.max(0, Number(req.body.experienceYears) || 0);
        if (req.body?.consultationFee !== undefined)
          doc.consultationFee = Math.max(0, Number(req.body.consultationFee) || 0);
        if (Array.isArray(req.body?.workingDays)) doc.workingDays = req.body.workingDays;
        if (typeof req.body?.bio === 'string') doc.bio = req.body.bio.trim();
      }
      if (typeof req.body?.workingHours === 'string') doc.workingHours = req.body.workingHours;
      if (typeof req.body?.availabilityStatus === 'string') {
        doc.availabilityStatus = req.body.availabilityStatus;
      }

      db.logActivity({
        user: req.authUser!,
        action: 'DOCTOR_UPDATED',
        entityType: 'Doctor',
        entityId: doc.doctorCode,
        details: `Updated ${doc.fullName} (status: ${doc.availabilityStatus}).`,
      });
      db.save();
      res.json({ doctor: doc });
    }
  );

  // Patients (strict RBAC)
  router.get('/patients', requireAuth, (req: AuthenticatedRequest, res) => {
    const user = req.authUser!;
    const store = db.snapshot();
    if (user.role === 'patient') {
      const self = store.patients.filter((p) => p.id === user.linkedPatientId);
      res.json({ patients: self });
      return;
    }
    if (user.role === 'doctor') {
      const doctorPatientIds = new Set(
        store.appointments
          .filter((a) => a.doctorId === user.linkedDoctorId)
          .map((a) => a.patientId)
      );
      const assigned = store.patients.filter(
        (p) => p.primaryDoctorId === user.linkedDoctorId || doctorPatientIds.has(p.id)
      );
      res.json({ patients: assigned });
      return;
    }
    res.json({ patients: store.patients });
  });

  // QR Lookup (must be defined BEFORE /patients/:id)
  router.get('/patients/qr/:token', requireAuth, (req: AuthenticatedRequest, res) => {
    const user = req.authUser!;
    const store = db.snapshot();
    const patient = store.patients.find((p) => p.qrToken === req.params.token);
    if (!patient) {
      res.status(404).json({ error: 'No patient profile matches this QR identification code.' });
      return;
    }

    if (user.role === 'patient' && user.linkedPatientId !== patient.id) {
      res.status(403).json({ error: 'Access denied. You may only verify your own Patient QR ID.' });
      return;
    }

    if (user.role === 'doctor') {
      const hasRelation =
        patient.primaryDoctorId === user.linkedDoctorId ||
        store.appointments.some(
          (a) => a.patientId === patient.id && a.doctorId === user.linkedDoctorId
        );
      if (!hasRelation) {
        res.status(403).json({ error: 'Patient is not assigned to your clinical roster.' });
        return;
      }
    }

    db.logActivity({
      user,
      action: 'QR_VERIFIED',
      entityType: 'Patient',
      entityId: patient.patientCode,
      details: `Verified QR badge for ${patient.fullName} (${patient.patientCode}).`,
    });
    db.save();
    res.json({ patient });
  });

  router.get('/patients/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    const user = req.authUser!;
    const store = db.snapshot();
    const patient = store.patients.find((p) => p.id === req.params.id);
    if (!patient) {
      res.status(404).json({ error: 'Patient not found.' });
      return;
    }
    if (user.role === 'patient' && user.linkedPatientId !== patient.id) {
      res.status(403).json({ error: 'Unauthorized access to another patient record.' });
      return;
    }
    res.json({ patient });
  });

  router.post(
    '/patients',
    requireAuth,
    requireRoles('admin', 'receptionist'),
    (req: AuthenticatedRequest, res) => {
      const store = db.snapshot();
      const fullName = typeof req.body?.fullName === 'string' ? req.body.fullName.trim() : '';
      const dateOfBirth = typeof req.body?.dateOfBirth === 'string' ? req.body.dateOfBirth : '';
      const phone = typeof req.body?.phone === 'string' ? req.body.phone.trim() : '';
      const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';

      if (!fullName || !dateOfBirth || !phone || !email) {
        res.status(400).json({ error: 'Full name, date of birth, phone, and email are required.' });
        return;
      }

      const newPatient: Patient = {
        id: db.newId('pat'),
        patientCode: nextCode('MC', store.patients.length),
        fullName,
        dateOfBirth,
        gender: req.body?.gender || 'Female',
        bloodGroup: req.body?.bloodGroup || 'O+',
        phone,
        email,
        address: typeof req.body?.address === 'string' ? req.body.address.trim() : '',
        emergencyContactName:
          typeof req.body?.emergencyContactName === 'string'
            ? req.body.emergencyContactName.trim()
            : '',
        emergencyContactPhone:
          typeof req.body?.emergencyContactPhone === 'string'
            ? req.body.emergencyContactPhone.trim()
            : '',
        allergies: Array.isArray(req.body?.allergies) ? req.body.allergies : [],
        medicalHistory: Array.isArray(req.body?.medicalHistory) ? req.body.medicalHistory : [],
        documents: [],
        qrToken: 'mc-qr-' + crypto.randomBytes(8).toString('hex'),
        primaryDoctorId: req.body?.primaryDoctorId || undefined,
        createdAt: new Date().toISOString(),
      };

      store.patients.unshift(newPatient);
      db.logActivity({
        user: req.authUser!,
        action: 'PATIENT_CREATED',
        entityType: 'Patient',
        entityId: newPatient.patientCode,
        details: `Registered patient ${newPatient.fullName} (${newPatient.patientCode}).`,
      });
      db.pushNotification({
        targetRoles: ['admin', 'receptionist'],
        title: 'New Patient Record Created',
        message: `${newPatient.fullName} (${newPatient.patientCode}) registered.`,
        category: 'appointment',
        actionView: 'patients',
      });
      db.save();
      res.status(201).json({ patient: newPatient });
    }
  );

  router.patch('/patients/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    const user = req.authUser!;
    const store = db.snapshot();
    const patient = store.patients.find((p) => p.id === req.params.id);
    if (!patient) {
      res.status(404).json({ error: 'Patient not found.' });
      return;
    }

    if (user.role === 'pharmacist') {
      res.status(403).json({ error: 'Pharmacists cannot edit patient demographic records.' });
      return;
    }
    if (user.role === 'patient' && user.linkedPatientId !== patient.id) {
      res.status(403).json({ error: 'You may only update your own contact details.' });
      return;
    }

    const editableFields = [
      'phone',
      'email',
      'address',
      'emergencyContactName',
      'emergencyContactPhone',
    ] as const;
    for (const f of editableFields) {
      if (typeof req.body?.[f] === 'string') {
        patient[f] = req.body[f].trim();
      }
    }

    if (user.role === 'admin' || user.role === 'receptionist' || user.role === 'doctor') {
      if (typeof req.body?.fullName === 'string' && req.body.fullName.trim()) {
        patient.fullName = req.body.fullName.trim();
      }
      if (typeof req.body?.dateOfBirth === 'string' && req.body.dateOfBirth) {
        patient.dateOfBirth = req.body.dateOfBirth;
      }
      if (req.body?.gender) patient.gender = req.body.gender;
      if (req.body?.bloodGroup) patient.bloodGroup = req.body.bloodGroup;
      if (Array.isArray(req.body?.allergies)) patient.allergies = req.body.allergies;
      if (Array.isArray(req.body?.medicalHistory)) patient.medicalHistory = req.body.medicalHistory;
      if (req.body?.primaryDoctorId !== undefined) {
        patient.primaryDoctorId = req.body.primaryDoctorId || undefined;
      }
    }

    db.logActivity({
      user,
      action: 'PATIENT_UPDATED',
      entityType: 'Patient',
      entityId: patient.patientCode,
      details: `Updated profile for ${patient.fullName}.`,
    });
    db.save();
    res.json({ patient });
  });

  router.delete(
    '/patients/:id',
    requireAuth,
    requireRoles('admin'),
    (req: AuthenticatedRequest, res) => {
      const store = db.snapshot();
      const idx = store.patients.findIndex((p) => p.id === req.params.id);
      if (idx === -1) {
        res.status(404).json({ error: 'Patient not found.' });
        return;
      }
      const [removed] = store.patients.splice(idx, 1);
      db.logActivity({
        user: req.authUser!,
        action: 'PATIENT_DELETED',
        entityType: 'Patient',
        entityId: removed.patientCode,
        details: `Removed patient record ${removed.fullName}.`,
      });
      db.save();
      res.json({ deletedId: removed.id });
    }
  );

  router.post(
    '/patients/:id/documents',
    requireAuth,
    requireRoles('admin', 'doctor', 'receptionist'),
    (req: AuthenticatedRequest, res) => {
      const store = db.snapshot();
      const patient = store.patients.find((p) => p.id === req.params.id);
      if (!patient) {
        res.status(404).json({ error: 'Patient not found.' });
        return;
      }
      const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
      const fileName = typeof req.body?.fileName === 'string' ? req.body.fileName.trim() : '';
      if (!title || !fileName) {
        res.status(400).json({ error: 'Document title and file name are required.' });
        return;
      }

      const doc = {
        id: db.newId('pdoc'),
        title,
        category: req.body?.category || 'Other',
        fileName,
        fileSizeKb: Math.max(1, Number(req.body?.fileSizeKb) || 128),
        uploadedAt: new Date().toISOString(),
        uploadedBy: req.authUser!.fullName,
        notes: typeof req.body?.notes === 'string' ? req.body.notes.trim() : undefined,
      };
      patient.documents.unshift(doc);
      db.logActivity({
        user: req.authUser!,
        action: 'DOCUMENT_UPLOADED',
        entityType: 'Patient',
        entityId: patient.patientCode,
        details: `Attached document "${title}" (${fileName}).`,
      });
      db.save();
      res.status(201).json({ document: doc, patient });
    }
  );

  // Medical Records
  router.get('/medical-records', requireAuth, (req: AuthenticatedRequest, res) => {
    const user = req.authUser!;
    const store = db.snapshot();
    if (user.role === 'pharmacist') {
      res.status(403).json({ error: 'Medical records are restricted to clinical staff and the patient.' });
      return;
    }
    const patientId = typeof req.query.patientId === 'string' ? req.query.patientId : undefined;
    let records = store.medicalRecords;
    if (user.role === 'patient') {
      records = records.filter((r) => r.patientId === user.linkedPatientId);
    } else if (patientId) {
      records = records.filter((r) => r.patientId === patientId);
    }
    res.json({ medicalRecords: records });
  });

  router.post(
    '/medical-records',
    requireAuth,
    requireRoles('admin', 'doctor'),
    (req: AuthenticatedRequest, res) => {
      const store = db.snapshot();
      const patientId = typeof req.body?.patientId === 'string' ? req.body.patientId : '';
      const chiefComplaint =
        typeof req.body?.chiefComplaint === 'string' ? req.body.chiefComplaint.trim() : '';
      const clinicalSummary =
        typeof req.body?.clinicalSummary === 'string' ? req.body.clinicalSummary.trim() : '';

      if (!patientId || !chiefComplaint || !clinicalSummary) {
        res.status(400).json({ error: 'Patient, chief complaint, and clinical summary are required.' });
        return;
      }

      const doctorId =
        req.authUser!.linkedDoctorId ||
        (typeof req.body?.doctorId === 'string' ? req.body.doctorId : store.doctors[0]?.id || '');

      const record = {
        id: db.newId('rec'),
        patientId,
        doctorId,
        visitDate:
          typeof req.body?.visitDate === 'string' && req.body.visitDate
            ? req.body.visitDate
            : new Date().toISOString().slice(0, 10),
        chiefComplaint,
        clinicalSummary,
        vitalSigns: {
          bloodPressure: req.body?.vitalSigns?.bloodPressure || '120/80 mmHg',
          heartRateBpm: Number(req.body?.vitalSigns?.heartRateBpm) || 72,
          temperatureC: Number(req.body?.vitalSigns?.temperatureC) || 36.6,
          spo2Percent: Number(req.body?.vitalSigns?.spo2Percent) || 98,
        },
        notes: typeof req.body?.notes === 'string' ? req.body.notes.trim() : '',
        followUpDate: typeof req.body?.followUpDate === 'string' ? req.body.followUpDate : undefined,
        createdAt: new Date().toISOString(),
      };
      store.medicalRecords.unshift(record);
      db.logActivity({
        user: req.authUser!,
        action: 'CLINICAL_RECORD_ADDED',
        entityType: 'MedicalRecord',
        entityId: record.id,
        details: `Recorded clinical visit note (${chiefComplaint}).`,
      });
      db.save();
      res.status(201).json({ medicalRecord: record });
    }
  );

  // Appointments & Slot Availability
  router.get('/appointments', requireAuth, (req: AuthenticatedRequest, res) => {
    const user = req.authUser!;
    const store = db.snapshot();
    let list = store.appointments;
    if (user.role === 'patient') {
      list = list.filter((a) => a.patientId === user.linkedPatientId);
    } else if (user.role === 'doctor' && user.linkedDoctorId) {
      list = list.filter((a) => a.doctorId === user.linkedDoctorId);
    }
    res.json({ appointments: list });
  });

  router.get('/appointments/slots', requireAuth, (req, res) => {
    const doctorId = typeof req.query.doctorId === 'string' ? req.query.doctorId : '';
    const date = typeof req.query.date === 'string' ? req.query.date : '';
    if (!doctorId || !date) {
      res.status(400).json({ error: 'doctorId and date are required.' });
      return;
    }
    const store = db.snapshot();
    const booked = store.appointments
      .filter(
        (a) =>
          a.doctorId === doctorId &&
          a.date === date &&
          a.status !== 'Cancelled' &&
          a.status !== 'No-show'
      )
      .map((a) => a.timeSlot);

    const slots = STANDARD_SLOTS.map((time) => ({
      time,
      available: !booked.includes(time),
    }));
    res.json({ slots });
  });

  router.post(
    '/appointments',
    requireAuth,
    requireRoles('admin', 'receptionist', 'doctor', 'patient'),
    (req: AuthenticatedRequest, res) => {
      const user = req.authUser!;
      const store = db.snapshot();
      const patientId =
        user.role === 'patient'
          ? user.linkedPatientId || ''
          : typeof req.body?.patientId === 'string'
            ? req.body.patientId
            : '';
      const doctorId = typeof req.body?.doctorId === 'string' ? req.body.doctorId : '';
      const date = typeof req.body?.date === 'string' ? req.body.date : '';
      const timeSlot = typeof req.body?.timeSlot === 'string' ? req.body.timeSlot : '';
      const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim() : '';

      if (!patientId || !doctorId || !date || !timeSlot || !reason) {
        res.status(400).json({ error: 'Patient, doctor, date, time slot, and reason are required.' });
        return;
      }

      const doctor = store.doctors.find((d) => d.id === doctorId);
      const patient = store.patients.find((p) => p.id === patientId);
      if (!doctor || !patient) {
        res.status(404).json({ error: 'Selected doctor or patient was not found.' });
        return;
      }

      // Double booking check
      const conflict = store.appointments.find(
        (a) =>
          a.doctorId === doctorId &&
          a.date === date &&
          a.timeSlot === timeSlot &&
          a.status !== 'Cancelled' &&
          a.status !== 'No-show'
      );
      if (conflict) {
        res.status(409).json({
          error: `${doctor.fullName} is already booked on ${date} at ${timeSlot}. Please pick another slot.`,
        });
        return;
      }

      const appointment: Appointment = {
        id: db.newId('apt'),
        appointmentCode: nextCode('APT', store.appointments.length + 600),
        patientId,
        doctorId,
        departmentId: doctor.departmentId,
        date,
        timeSlot,
        reason,
        status: 'Scheduled',
        notes: typeof req.body?.notes === 'string' ? req.body.notes.trim() : '',
        createdAt: new Date().toISOString(),
      };

      store.appointments.unshift(appointment);
      db.logActivity({
        user,
        action: 'APPOINTMENT_BOOKED',
        entityType: 'Appointment',
        entityId: appointment.appointmentCode,
        details: `Booked ${patient.fullName} with ${doctor.fullName} on ${date} at ${timeSlot}.`,
      });
      db.pushNotification({
        targetRoles: ['admin', 'receptionist', 'doctor'],
        title: 'New Appointment Scheduled',
        message: `${patient.fullName} booked with ${doctor.fullName} on ${date} at ${timeSlot}.`,
        category: 'appointment',
        actionView: 'appointments',
      });
      db.save();
      res.status(201).json({ appointment });
    }
  );

  router.patch(
    '/appointments/:id',
    requireAuth,
    requireRoles('admin', 'receptionist', 'doctor', 'patient'),
    (req: AuthenticatedRequest, res) => {
      const user = req.authUser!;
      const store = db.snapshot();
      const apt = store.appointments.find((a) => a.id === req.params.id);
      if (!apt) {
        res.status(404).json({ error: 'Appointment not found.' });
        return;
      }
      if (user.role === 'patient' && apt.patientId !== user.linkedPatientId) {
        res.status(403).json({ error: 'You may only modify your own appointments.' });
        return;
      }

      const nextDate = typeof req.body?.date === 'string' ? req.body.date : apt.date;
      const nextSlot = typeof req.body?.timeSlot === 'string' ? req.body.timeSlot : apt.timeSlot;
      const nextStatus: AppointmentStatus = req.body?.status || apt.status;

      if (user.role === 'patient' && nextStatus !== apt.status && nextStatus !== 'Cancelled') {
        res.status(403).json({ error: 'Patients may reschedule or cancel appointments only.' });
        return;
      }

      if (
        (nextDate !== apt.date || nextSlot !== apt.timeSlot) &&
        nextStatus !== 'Cancelled' &&
        nextStatus !== 'No-show'
      ) {
        const conflict = store.appointments.find(
          (a) =>
            a.id !== apt.id &&
            a.doctorId === apt.doctorId &&
            a.date === nextDate &&
            a.timeSlot === nextSlot &&
            a.status !== 'Cancelled' &&
            a.status !== 'No-show'
        );
        if (conflict) {
          res.status(409).json({
            error: `Time slot ${nextSlot} on ${nextDate} is already reserved for this doctor.`,
          });
          return;
        }
      }

      const previousStatus = apt.status;
      apt.date = nextDate;
      apt.timeSlot = nextSlot;
      apt.status = nextStatus;
      if (typeof req.body?.notes === 'string') apt.notes = req.body.notes.trim();

      const patient = store.patients.find((p) => p.id === apt.patientId);
      db.logActivity({
        user,
        action: 'APPOINTMENT_UPDATED',
        entityType: 'Appointment',
        entityId: apt.appointmentCode,
        details: `Updated ${apt.appointmentCode} (${patient?.fullName ?? 'Patient'}): ${apt.date} ${apt.timeSlot} [${apt.status}].`,
      });
      if (previousStatus !== 'Cancelled' && apt.status === 'Cancelled') {
        db.pushNotification({
          targetRoles: ['admin', 'receptionist', 'doctor'],
          title: 'Appointment Cancelled',
          message: `${apt.appointmentCode} (${patient?.fullName ?? 'Patient'}) on ${apt.date} at ${apt.timeSlot} was cancelled.`,
          category: 'appointment',
          actionView: 'appointments',
        });
      }
      db.save();
      res.json({ appointment: apt });
    }
  );

  // Beds, Rooms & Admissions
  router.get(
    '/beds/overview',
    requireAuth,
    requireRoles('admin', 'doctor', 'receptionist'),
    (_req, res) => {
      const store = db.snapshot();
      res.json({
        rooms: store.rooms,
        beds: store.beds,
        admissions: store.admissions,
      });
    }
  );

  router.patch(
    '/beds/:id',
    requireAuth,
    requireRoles('admin', 'receptionist'),
    (req: AuthenticatedRequest, res) => {
      const store = db.snapshot();
      const bed = store.beds.find((b) => b.id === req.params.id);
      if (!bed) {
        res.status(404).json({ error: 'Bed not found.' });
        return;
      }
      if (bed.status === 'Occupied') {
        res.status(409).json({ error: 'Cannot change status of an occupied bed before discharging.' });
        return;
      }
      const nextStatus = req.body?.status;
      if (nextStatus !== 'Available' && nextStatus !== 'Maintenance') {
        res.status(400).json({ error: 'Status must be Available or Maintenance.' });
        return;
      }
      bed.status = nextStatus;
      db.logActivity({
        user: req.authUser!,
        action: 'BED_STATUS_CHANGED',
        entityType: 'Bed',
        entityId: bed.bedNumber,
        details: `Set bed ${bed.bedNumber} to ${nextStatus}.`,
      });
      db.pushNotification({
        targetRoles: ['admin', 'receptionist', 'doctor'],
        title: 'Bed Availability Updated',
        message: `Bed ${bed.bedNumber} is now marked ${nextStatus}.`,
        category: 'bed',
        actionView: 'beds',
      });
      db.save();
      res.json({ bed });
    }
  );

  router.post(
    '/admissions',
    requireAuth,
    requireRoles('admin', 'doctor', 'receptionist'),
    (req: AuthenticatedRequest, res) => {
      const store = db.snapshot();
      const patientId = typeof req.body?.patientId === 'string' ? req.body.patientId : '';
      const bedId = typeof req.body?.bedId === 'string' ? req.body.bedId : '';
      const attendingDoctorId =
        typeof req.body?.attendingDoctorId === 'string' ? req.body.attendingDoctorId : '';
      const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim() : '';

      if (!patientId || !bedId || !attendingDoctorId || !reason) {
        res.status(400).json({ error: 'Patient, bed, attending doctor, and admission reason are required.' });
        return;
      }

      const bed = store.beds.find((b) => b.id === bedId);
      const patient = store.patients.find((p) => p.id === patientId);
      if (!bed || !patient) {
        res.status(404).json({ error: 'Bed or patient not found.' });
        return;
      }
      if (bed.status !== 'Available') {
        res.status(409).json({ error: `Bed ${bed.bedNumber} is currently ${bed.status}.` });
        return;
      }

      const admissionId = db.newId('adm');
      const admission = {
        id: admissionId,
        admissionCode: nextCode('ADM', store.admissions.length),
        patientId,
        bedId,
        roomId: bed.roomId,
        attendingDoctorId,
        admittedAt: new Date().toISOString(),
        status: 'Admitted' as const,
        reason,
        notes: typeof req.body?.notes === 'string' ? req.body.notes.trim() : '',
      };

      bed.status = 'Occupied';
      bed.currentPatientId = patientId;
      bed.currentAdmissionId = admissionId;
      store.admissions.unshift(admission);

      db.logActivity({
        user: req.authUser!,
        action: 'PATIENT_ADMITTED',
        entityType: 'Admission',
        entityId: admission.admissionCode,
        details: `Admitted ${patient.fullName} to bed ${bed.bedNumber}.`,
      });
      db.pushNotification({
        targetRoles: ['admin', 'receptionist', 'doctor'],
        title: 'Patient Admitted to Ward',
        message: `${patient.fullName} assigned to bed ${bed.bedNumber}.`,
        category: 'bed',
        actionView: 'beds',
      });
      db.save();
      res.status(201).json({ admission, bed });
    }
  );

  router.post(
    '/admissions/:id/discharge',
    requireAuth,
    requireRoles('admin', 'doctor', 'receptionist'),
    (req: AuthenticatedRequest, res) => {
      const store = db.snapshot();
      const admission = store.admissions.find((a) => a.id === req.params.id);
      if (!admission) {
        res.status(404).json({ error: 'Admission record not found.' });
        return;
      }
      if (admission.status === 'Discharged') {
        res.status(409).json({ error: 'Patient is already discharged.' });
        return;
      }

      const bed = store.beds.find((b) => b.id === admission.bedId);
      const room = store.rooms.find((r) => r.id === admission.roomId);
      const patient = store.patients.find((p) => p.id === admission.patientId);

      admission.status = 'Discharged';
      admission.dischargedAt = new Date().toISOString();
      if (typeof req.body?.notes === 'string' && req.body.notes.trim()) {
        admission.notes = req.body.notes.trim();
      }

      if (bed) {
        bed.status = 'Available';
        delete bed.currentPatientId;
        delete bed.currentAdmissionId;
      }

      db.logActivity({
        user: req.authUser!,
        action: 'PATIENT_DISCHARGED',
        entityType: 'Admission',
        entityId: admission.admissionCode,
        details: `Discharged ${patient?.fullName ?? 'Patient'} from ${bed?.bedNumber ?? 'bed'} (${room?.wardCategory ?? ''}).`,
      });
      db.pushNotification({
        targetRoles: ['admin', 'receptionist'],
        title: 'Bed Released Upon Discharge',
        message: `Bed ${bed?.bedNumber ?? ''} is now available after patient discharge.`,
        category: 'bed',
        actionView: 'beds',
      });
      db.save();
      res.json({ admission, bed });
    }
  );

  // Pharmacy & Prescriptions
  router.get(
    '/medicines',
    requireAuth,
    requireRoles('admin', 'pharmacist', 'doctor'),
    (_req, res) => {
      const store = db.snapshot();
      res.json({
        medicines: store.medicines,
        transactions: store.inventoryTransactions,
      });
    }
  );

  router.post(
    '/medicines',
    requireAuth,
    requireRoles('admin', 'pharmacist'),
    (req: AuthenticatedRequest, res) => {
      const store = db.snapshot();
      const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
      const batchNumber =
        typeof req.body?.batchNumber === 'string' ? req.body.batchNumber.trim() : '';
      const expiryDate = typeof req.body?.expiryDate === 'string' ? req.body.expiryDate : '';
      if (!name || !batchNumber || !expiryDate) {
        res.status(400).json({ error: 'Medicine name, batch number, and expiry date are required.' });
        return;
      }

      const quantity = Math.max(0, Number(req.body?.quantity) || 0);
      const med: Medicine = {
        id: db.newId('med'),
        name,
        genericName:
          typeof req.body?.genericName === 'string' && req.body.genericName.trim()
            ? req.body.genericName.trim()
            : name,
        category: req.body?.category || 'Analgesic',
        batchNumber,
        quantity,
        minStockThreshold: Math.max(0, Number(req.body?.minStockThreshold) || 25),
        unit: typeof req.body?.unit === 'string' ? req.body.unit.trim() : 'Tablets',
        unitPrice: Math.max(0, Number(req.body?.unitPrice) || 1),
        expiryDate,
        supplierName:
          typeof req.body?.supplierName === 'string'
            ? req.body.supplierName.trim()
            : 'Direct Supplier',
        supplierContact:
          typeof req.body?.supplierContact === 'string' ? req.body.supplierContact.trim() : '',
        updatedAt: new Date().toISOString(),
      };

      store.medicines.unshift(med);
      if (quantity > 0) {
        store.inventoryTransactions.unshift({
          id: db.newId('inv'),
          medicineId: med.id,
          medicineName: med.name,
          type: 'stock_in',
          quantityChange: quantity,
          previousQuantity: 0,
          newQuantity: quantity,
          referenceNote: `Initial batch ${med.batchNumber}`,
          performedBy: req.authUser!.fullName,
          createdAt: new Date().toISOString(),
        });
      }
      db.logActivity({
        user: req.authUser!,
        action: 'MEDICINE_ADDED',
        entityType: 'Medicine',
        entityId: med.id,
        details: `Added ${med.name} (Batch ${med.batchNumber}, Qty ${med.quantity}).`,
      });
      db.save();
      res.status(201).json({ medicine: med });
    }
  );

  router.patch(
    '/medicines/:id',
    requireAuth,
    requireRoles('admin', 'pharmacist'),
    (req: AuthenticatedRequest, res) => {
      const store = db.snapshot();
      const med = store.medicines.find((m) => m.id === req.params.id);
      if (!med) {
        res.status(404).json({ error: 'Medicine not found.' });
        return;
      }
      if (typeof req.body?.name === 'string' && req.body.name.trim()) med.name = req.body.name.trim();
      if (typeof req.body?.batchNumber === 'string' && req.body.batchNumber.trim())
        med.batchNumber = req.body.batchNumber.trim();
      if (typeof req.body?.expiryDate === 'string' && req.body.expiryDate)
        med.expiryDate = req.body.expiryDate;
      if (req.body?.unitPrice !== undefined)
        med.unitPrice = Math.max(0, Number(req.body.unitPrice) || 0);
      if (req.body?.minStockThreshold !== undefined)
        med.minStockThreshold = Math.max(0, Number(req.body.minStockThreshold) || 0);
      if (typeof req.body?.supplierName === 'string')
        med.supplierName = req.body.supplierName.trim();
      med.updatedAt = new Date().toISOString();

      db.logActivity({
        user: req.authUser!,
        action: 'MEDICINE_UPDATED',
        entityType: 'Medicine',
        entityId: med.id,
        details: `Updated details for ${med.name}.`,
      });
      db.save();
      res.json({ medicine: med });
    }
  );

  router.post(
    '/medicines/:id/transaction',
    requireAuth,
    requireRoles('admin', 'pharmacist'),
    (req: AuthenticatedRequest, res) => {
      const store = db.snapshot();
      const med = store.medicines.find((m) => m.id === req.params.id);
      if (!med) {
        res.status(404).json({ error: 'Medicine not found.' });
        return;
      }
      const type = req.body?.type;
      const amount = Math.floor(Number(req.body?.quantity) || 0);
      const note = typeof req.body?.referenceNote === 'string' ? req.body.referenceNote.trim() : '';

      if (!['stock_in', 'stock_out', 'expired_writeoff'].includes(type) || amount <= 0) {
        res.status(400).json({ error: 'Valid transaction type and positive quantity are required.' });
        return;
      }

      const previousQuantity = med.quantity;
      const delta = type === 'stock_in' ? amount : -amount;
      const newQuantity = previousQuantity + delta;

      if (newQuantity < 0) {
        res.status(409).json({
          error: `Insufficient stock for ${med.name}. Current quantity: ${previousQuantity}.`,
        });
        return;
      }

      med.quantity = newQuantity;
      med.updatedAt = new Date().toISOString();

      const tx = {
        id: db.newId('inv'),
        medicineId: med.id,
        medicineName: med.name,
        type,
        quantityChange: delta,
        previousQuantity,
        newQuantity,
        referenceNote: note || (type === 'stock_in' ? 'Manual restock' : 'Manual stock adjustment'),
        performedBy: req.authUser!.fullName,
        createdAt: new Date().toISOString(),
      };
      store.inventoryTransactions.unshift(tx);

      if (newQuantity <= med.minStockThreshold) {
        db.pushNotification({
          targetRoles: ['admin', 'pharmacist'],
          title: 'Low Stock Alert',
          message: `${med.name} dropped to ${newQuantity} ${med.unit} (threshold: ${med.minStockThreshold}).`,
          category: 'pharmacy',
          actionView: 'pharmacy',
        });
      }

      db.logActivity({
        user: req.authUser!,
        action: 'INVENTORY_TRANSACTION',
        entityType: 'Medicine',
        entityId: med.id,
        details: `${type}: ${delta > 0 ? '+' : ''}${delta} ${med.unit} of ${med.name}.`,
      });
      db.save();
      res.status(201).json({ medicine: med, transaction: tx });
    }
  );

  // Prescriptions
  router.get('/prescriptions', requireAuth, (req: AuthenticatedRequest, res) => {
    const user = req.authUser!;
    const store = db.snapshot();
    if (user.role === 'receptionist') {
      res.status(403).json({ error: 'Prescriptions are restricted to clinical and pharmacy staff.' });
      return;
    }
    let list = store.prescriptions;
    if (user.role === 'patient') {
      list = list.filter((rx) => rx.patientId === user.linkedPatientId);
    }
    res.json({ prescriptions: list });
  });

  router.post(
    '/prescriptions',
    requireAuth,
    requireRoles('admin', 'doctor'),
    (req: AuthenticatedRequest, res) => {
      const store = db.snapshot();
      const patientId = typeof req.body?.patientId === 'string' ? req.body.patientId : '';
      const items = Array.isArray(req.body?.items) ? (req.body.items as PrescriptionItem[]) : [];
      if (!patientId || items.length === 0) {
        res.status(400).json({ error: 'Patient and at least one medication item are required.' });
        return;
      }

      const doctorId = req.authUser!.linkedDoctorId || req.body?.doctorId || store.doctors[0]?.id;
      const rx = {
        id: db.newId('rx'),
        prescriptionCode: nextCode('RX', store.prescriptions.length + 300),
        patientId,
        doctorId,
        status: 'Pending' as const,
        items,
        notes: typeof req.body?.notes === 'string' ? req.body.notes.trim() : '',
        createdAt: new Date().toISOString(),
      };
      store.prescriptions.unshift(rx);
      db.pushNotification({
        targetRoles: ['pharmacist', 'admin'],
        title: 'New Prescription Queued',
        message: `${rx.prescriptionCode} submitted for dispensary review.`,
        category: 'pharmacy',
        actionView: 'pharmacy',
      });
      db.logActivity({
        user: req.authUser!,
        action: 'PRESCRIPTION_CREATED',
        entityType: 'Prescription',
        entityId: rx.prescriptionCode,
        details: `Created prescription ${rx.prescriptionCode} (${items.length} item(s)).`,
      });
      db.save();
      res.status(201).json({ prescription: rx });
    }
  );

  router.post(
    '/prescriptions/:id/dispense',
    requireAuth,
    requireRoles('admin', 'pharmacist'),
    (req: AuthenticatedRequest, res) => {
      const store = db.snapshot();
      const rx = store.prescriptions.find((p) => p.id === req.params.id);
      if (!rx) {
        res.status(404).json({ error: 'Prescription not found.' });
        return;
      }
      if (rx.status !== 'Pending') {
        res.status(409).json({ error: `Prescription is already ${rx.status}.` });
        return;
      }

      const today = new Date().toISOString().slice(0, 10);
      for (const item of rx.items) {
        const med = store.medicines.find((m) => m.id === item.medicineId);
        if (!med) {
          res.status(404).json({ error: `Medicine ${item.medicineName} not found in inventory.` });
          return;
        }
        if (med.expiryDate < today) {
          res.status(409).json({
            error: `Cannot dispense ${med.name}: batch ${med.batchNumber} is expired (${med.expiryDate}).`,
          });
          return;
        }
        if (med.quantity < item.quantity) {
          res.status(409).json({
            error: `Insufficient stock for ${med.name}: needed ${item.quantity}, available ${med.quantity}.`,
          });
          return;
        }
      }

      for (const item of rx.items) {
        const med = store.medicines.find((m) => m.id === item.medicineId)!;
        const prev = med.quantity;
        med.quantity -= item.quantity;
        med.updatedAt = new Date().toISOString();
        store.inventoryTransactions.unshift({
          id: db.newId('inv'),
          medicineId: med.id,
          medicineName: med.name,
          type: 'stock_out',
          quantityChange: -item.quantity,
          previousQuantity: prev,
          newQuantity: med.quantity,
          referenceNote: `Dispensed ${rx.prescriptionCode}`,
          performedBy: req.authUser!.fullName,
          createdAt: new Date().toISOString(),
        });
      }

      rx.status = 'Dispensed';
      rx.dispensedAt = new Date().toISOString();
      rx.dispensedBy = req.authUser!.fullName;

      db.logActivity({
        user: req.authUser!,
        action: 'PRESCRIPTION_DISPENSED',
        entityType: 'Prescription',
        entityId: rx.prescriptionCode,
        details: `Dispensed ${rx.prescriptionCode} and updated pharmacy stock.`,
      });
      db.save();
      res.json({ prescription: rx });
    }
  );

  // Billing & Simulated Payments
  router.get('/bills', requireAuth, (req: AuthenticatedRequest, res) => {
    const user = req.authUser!;
    const store = db.snapshot();
    if (user.role === 'pharmacist') {
      res.status(403).json({ error: 'Billing is restricted to administrative, front-desk, and patient portals.' });
      return;
    }
    const bills =
      user.role === 'patient'
        ? store.bills.filter((b) => b.patientId === user.linkedPatientId)
        : store.bills;
    const payments =
      user.role === 'patient'
        ? store.payments.filter((p) => p.patientId === user.linkedPatientId)
        : store.payments;
    res.json({ bills, payments });
  });

  router.post(
    '/bills',
    requireAuth,
    requireRoles('admin', 'receptionist'),
    (req: AuthenticatedRequest, res) => {
      const store = db.snapshot();
      const patientId = typeof req.body?.patientId === 'string' ? req.body.patientId : '';
      const patient = store.patients.find((p) => p.id === patientId);
      if (!patient) {
        res.status(404).json({ error: 'Patient not found.' });
        return;
      }

      const consultationCharges = Math.max(0, Number(req.body?.consultationCharges) || 0);
      const labCharges = Math.max(0, Number(req.body?.labCharges) || 0);
      const roomCharges = Math.max(0, Number(req.body?.roomCharges) || 0);
      const pharmacyCharges = Math.max(0, Number(req.body?.pharmacyCharges) || 0);
      const discountPercent = Math.min(100, Math.max(0, Number(req.body?.discountPercent) || 0));
      const taxPercent = Math.min(50, Math.max(0, Number(req.body?.taxPercent) || 0));

      const subtotal =
        consultationCharges + labCharges + roomCharges + pharmacyCharges;
      if (subtotal <= 0) {
        res.status(400).json({ error: 'Invoice must have a positive charge amount.' });
        return;
      }

      const discounted = subtotal * (1 - discountPercent / 100);
      const totalAmount = Math.round(discounted * (1 + taxPercent / 100) * 100) / 100;

      const lineItems: BillLineItem[] = [];
      if (consultationCharges > 0) {
        lineItems.push({
          description: 'Physician Consultation Fee',
          category: 'Consultation',
          amount: consultationCharges,
        });
      }
      if (labCharges > 0) {
        lineItems.push({
          description: 'Diagnostic & Laboratory Services',
          category: 'Laboratory',
          amount: labCharges,
        });
      }
      if (roomCharges > 0) {
        lineItems.push({
          description: 'Inpatient Room & Nursing Care',
          category: 'Room',
          amount: roomCharges,
        });
      }
      if (pharmacyCharges > 0) {
        lineItems.push({
          description: 'Pharmacy Medications',
          category: 'Pharmacy',
          amount: pharmacyCharges,
        });
      }

      const bill: Bill = {
        id: db.newId('bill'),
        invoiceNumber: nextCode('INV', store.bills.length + 900),
        patientId,
        consultationCharges,
        labCharges,
        roomCharges,
        pharmacyCharges,
        discountPercent,
        taxPercent,
        subtotal: Math.round(subtotal * 100) / 100,
        totalAmount,
        paidAmount: 0,
        status: 'Pending',
        lineItems,
        notes: typeof req.body?.notes === 'string' ? req.body.notes.trim() : undefined,
        createdAt: new Date().toISOString(),
      };

      store.bills.unshift(bill);
      db.pushNotification({
        targetRoles: ['admin', 'receptionist', 'patient'],
        targetUserId: patient.userId,
        title: 'New Invoice Issued',
        message: `${bill.invoiceNumber} ($${bill.totalAmount.toFixed(2)}) generated for ${patient.fullName}.`,
        category: 'billing',
        actionView: 'billing',
      });
      db.logActivity({
        user: req.authUser!,
        action: 'INVOICE_CREATED',
        entityType: 'Bill',
        entityId: bill.invoiceNumber,
        details: `Generated invoice ${bill.invoiceNumber} ($${bill.totalAmount.toFixed(2)}) for ${patient.fullName}.`,
      });
      db.save();
      res.status(201).json({ bill });
    }
  );

  router.post(
    '/bills/:id/payments',
    requireAuth,
    requireRoles('admin', 'receptionist', 'patient'),
    (req: AuthenticatedRequest, res) => {
      const user = req.authUser!;
      const store = db.snapshot();
      const bill = store.bills.find((b) => b.id === req.params.id);
      if (!bill) {
        res.status(404).json({ error: 'Invoice not found.' });
        return;
      }
      if (user.role === 'patient' && bill.patientId !== user.linkedPatientId) {
        res.status(403).json({ error: 'You may only settle your own invoices.' });
        return;
      }

      const remaining = Math.round((bill.totalAmount - bill.paidAmount) * 100) / 100;
      const amount = Math.round((Number(req.body?.amount) || 0) * 100) / 100;
      if (amount <= 0 || amount > remaining + 0.01) {
        res.status(400).json({
          error: `Payment amount must be between $0.01 and remaining balance ($${remaining.toFixed(2)}).`,
        });
        return;
      }

      const method = req.body?.method || 'Card';
      const payment = {
        id: db.newId('pay'),
        billId: bill.id,
        patientId: bill.patientId,
        amount,
        method,
        referenceCode: `SIM-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
        simulated: true as const,
        paidAt: new Date().toISOString(),
        recordedBy: user.fullName,
      };

      store.payments.unshift(payment);
      bill.paidAmount = Math.round((bill.paidAmount + amount) * 100) / 100;
      bill.status = bill.paidAmount >= bill.totalAmount - 0.01 ? 'Paid' : 'Partial';
      if (bill.status === 'Paid') bill.paidAmount = bill.totalAmount;

      db.logActivity({
        user,
        action: 'PAYMENT_RECORDED',
        entityType: 'Bill',
        entityId: bill.invoiceNumber,
        details: `Simulated ${method} payment of $${amount.toFixed(2)} for ${bill.invoiceNumber}.`,
      });
      db.save();
      res.status(201).json({ bill, payment });
    }
  );

  // Laboratory
  router.get('/lab', requireAuth, (req: AuthenticatedRequest, res) => {
    const user = req.authUser!;
    const store = db.snapshot();
    const reports =
      user.role === 'patient'
        ? store.laboratoryReports.filter((r) => r.patientId === user.linkedPatientId)
        : store.laboratoryReports;
    res.json({ tests: store.laboratoryTests, reports });
  });

  router.post(
    '/lab/reports',
    requireAuth,
    requireRoles('admin', 'doctor', 'receptionist'),
    (req: AuthenticatedRequest, res) => {
      const store = db.snapshot();
      const patientId = typeof req.body?.patientId === 'string' ? req.body.patientId : '';
      const testId = typeof req.body?.testId === 'string' ? req.body.testId : '';
      const doctorId =
        req.authUser!.linkedDoctorId ||
        (typeof req.body?.doctorId === 'string' ? req.body.doctorId : store.doctors[0]?.id || '');

      if (!patientId || !testId) {
        res.status(400).json({ error: 'Patient and laboratory test are required.' });
        return;
      }

      const report = {
        id: db.newId('labr'),
        reportCode: nextCode('LAB', store.laboratoryReports.length + 400),
        patientId,
        doctorId,
        testId,
        orderedDate: new Date().toISOString().slice(0, 10),
        sampleStatus: 'Pending Collection' as LabSampleStatus,
        findings: '',
        reportSummary: 'Ordered and queued for sample collection.',
      };
      store.laboratoryReports.unshift(report);
      db.logActivity({
        user: req.authUser!,
        action: 'LAB_TEST_ORDERED',
        entityType: 'LaboratoryReport',
        entityId: report.reportCode,
        details: `Ordered laboratory test ${report.reportCode}.`,
      });
      db.save();
      res.status(201).json({ report });
    }
  );

  router.patch(
    '/lab/reports/:id',
    requireAuth,
    requireRoles('admin', 'doctor', 'receptionist'),
    (req: AuthenticatedRequest, res) => {
      const store = db.snapshot();
      const report = store.laboratoryReports.find((r) => r.id === req.params.id);
      if (!report) {
        res.status(404).json({ error: 'Lab report not found.' });
        return;
      }

      if (req.body?.sampleStatus) {
        report.sampleStatus = req.body.sampleStatus as LabSampleStatus;
        if (report.sampleStatus === 'Completed' && !report.completedAt) {
          report.completedAt = new Date().toISOString();
        }
      }
      if (typeof req.body?.findings === 'string') report.findings = req.body.findings.trim();
      if (typeof req.body?.reportSummary === 'string')
        report.reportSummary = req.body.reportSummary.trim();
      if (typeof req.body?.attachmentName === 'string')
        report.attachmentName = req.body.attachmentName.trim() || undefined;

      db.logActivity({
        user: req.authUser!,
        action: 'LAB_REPORT_UPDATED',
        entityType: 'LaboratoryReport',
        entityId: report.reportCode,
        details: `Updated ${report.reportCode} status to ${report.sampleStatus}.`,
      });
      db.save();
      res.json({ report });
    }
  );

  // Emergency Management
  router.get(
    '/emergencies',
    requireAuth,
    requireRoles('admin', 'doctor', 'receptionist'),
    (_req, res) => {
      res.json({ emergencies: db.snapshot().emergencyRequests });
    }
  );

  router.post(
    '/emergencies',
    requireAuth,
    requireRoles('admin', 'doctor', 'receptionist'),
    (req: AuthenticatedRequest, res) => {
      const store = db.snapshot();
      const patientName =
        typeof req.body?.patientName === 'string' ? req.body.patientName.trim() : '';
      const contactPhone =
        typeof req.body?.contactPhone === 'string' ? req.body.contactPhone.trim() : '';
      const priority = (req.body?.priority || 'High') as EmergencyPriority;
      const assignedDepartmentId =
        typeof req.body?.assignedDepartmentId === 'string'
          ? req.body.assignedDepartmentId
          : 'dept-emg';
      const assignedTeam =
        typeof req.body?.assignedTeam === 'string'
          ? req.body.assignedTeam.trim()
          : 'Acute Bay Rapid Response';
      const triageNotes =
        typeof req.body?.triageNotes === 'string' ? req.body.triageNotes.trim() : '';

      if (!patientName || !triageNotes) {
        res.status(400).json({ error: 'Patient name and triage notes are required.' });
        return;
      }

      const now = new Date().toISOString();
      const emergency = {
        id: db.newId('emg'),
        requestCode: nextCode('EMG', store.emergencyRequests.length + 80),
        patientName,
        patientId: typeof req.body?.patientId === 'string' ? req.body.patientId || undefined : undefined,
        contactPhone: contactPhone || 'Not provided',
        priority,
        status: 'Active' as EmergencyStatus,
        assignedDepartmentId,
        assignedTeam,
        triageNotes,
        createdAt: now,
        history: [
          {
            timestamp: now,
            actor: req.authUser!.fullName,
            note: triageNotes,
            status: 'Active' as EmergencyStatus,
          },
        ],
      };

      store.emergencyRequests.unshift(emergency);
      db.pushNotification({
        targetRoles: ['admin', 'doctor', 'receptionist'],
        title: `${priority} Priority Emergency Intake`,
        message: `${emergency.requestCode}: ${patientName} routed to ${assignedTeam}.`,
        category: 'emergency',
        actionView: 'emergency',
      });
      db.logActivity({
        user: req.authUser!,
        action: 'EMERGENCY_LOGGED',
        entityType: 'EmergencyRequest',
        entityId: emergency.requestCode,
        details: `Logged ${priority} priority intake for ${patientName}.`,
      });
      db.save();
      res.status(201).json({ emergency });
    }
  );

  router.patch(
    '/emergencies/:id',
    requireAuth,
    requireRoles('admin', 'doctor', 'receptionist'),
    (req: AuthenticatedRequest, res) => {
      const store = db.snapshot();
      const emg = store.emergencyRequests.find((e) => e.id === req.params.id);
      if (!emg) {
        res.status(404).json({ error: 'Emergency request not found.' });
        return;
      }
      const nextStatus = (req.body?.status || emg.status) as EmergencyStatus;
      const note =
        typeof req.body?.note === 'string' && req.body.note.trim()
          ? req.body.note.trim()
          : `Status updated to ${nextStatus}.`;

      if (typeof req.body?.assignedTeam === 'string' && req.body.assignedTeam.trim()) {
        emg.assignedTeam = req.body.assignedTeam.trim();
      }
      if (typeof req.body?.assignedDepartmentId === 'string') {
        emg.assignedDepartmentId = req.body.assignedDepartmentId;
      }
      emg.status = nextStatus;
      emg.history.push({
        timestamp: new Date().toISOString(),
        actor: req.authUser!.fullName,
        note,
        status: nextStatus,
      });

      db.logActivity({
        user: req.authUser!,
        action: 'EMERGENCY_UPDATED',
        entityType: 'EmergencyRequest',
        entityId: emg.requestCode,
        details: `Updated ${emg.requestCode} to ${nextStatus}.`,
      });
      db.save();
      res.json({ emergency: emg });
    }
  );

  // Notifications
  router.get('/notifications', requireAuth, (req: AuthenticatedRequest, res) => {
    const user = req.authUser!;
    const store = db.snapshot();
    const list = store.notifications.filter(
      (n) =>
        n.targetRoles.includes(user.role) &&
        (!n.targetUserId || n.targetUserId === user.id)
    );
    res.json({
      notifications: list.map((n) => ({
        ...n,
        read: n.isReadBy.includes(user.id),
      })),
    });
  });

  router.post('/notifications/:id/read', requireAuth, (req: AuthenticatedRequest, res) => {
    const user = req.authUser!;
    const notif = db.snapshot().notifications.find((n) => n.id === req.params.id);
    if (notif && !notif.isReadBy.includes(user.id)) {
      notif.isReadBy.push(user.id);
      db.save();
    }
    res.json({ ok: true });
  });

  router.post('/notifications/read-all', requireAuth, (req: AuthenticatedRequest, res) => {
    const user = req.authUser!;
    for (const n of db.snapshot().notifications) {
      if (n.targetRoles.includes(user.role) && !n.isReadBy.includes(user.id)) {
        n.isReadBy.push(user.id);
      }
    }
    db.save();
    res.json({ ok: true });
  });

  // Activity Logs (Admin)
  router.get(
    '/activity-logs',
    requireAuth,
    requireRoles('admin'),
    (_req, res) => {
      res.json({ logs: db.snapshot().activityLogs });
    }
  );

  // Reports & Analytics (Date-Filtered)
  router.get(
    '/reports',
    requireAuth,
    requireRoles('admin', 'doctor', 'receptionist', 'pharmacist'),
    (req, res) => {
      const store = db.snapshot();
      const from = typeof req.query.from === 'string' && req.query.from ? req.query.from : '2020-01-01';
      const to = typeof req.query.to === 'string' && req.query.to ? req.query.to : '2099-12-31';

      const filteredPatients = store.patients.filter((p) => {
        const d = p.createdAt.slice(0, 10);
        return d >= from && d <= to;
      });
      const filteredAppts = store.appointments.filter((a) => a.date >= from && a.date <= to);
      const filteredBills = store.bills.filter((b) => {
        const d = b.createdAt.slice(0, 10);
        return d >= from && d <= to;
      });
      const filteredLabs = store.laboratoryReports.filter(
        (r) => r.orderedDate >= from && r.orderedDate <= to
      );

      const summary = db.computeDashboardSummary();
      const totalBilled = filteredBills.reduce((s, b) => s + b.totalAmount, 0);
      const totalCollected = filteredBills.reduce((s, b) => s + b.paidAmount, 0);

      res.json({
        dateRange: { from, to },
        registrationsCount: filteredPatients.length,
        appointments: {
          total: filteredAppts.length,
          scheduled: filteredAppts.filter((a) => a.status === 'Scheduled').length,
          confirmed: filteredAppts.filter((a) => a.status === 'Confirmed').length,
          completed: filteredAppts.filter((a) => a.status === 'Completed').length,
          cancelled: filteredAppts.filter((a) => a.status === 'Cancelled').length,
          noShow: filteredAppts.filter((a) => a.status === 'No-show').length,
        },
        revenue: {
          totalBilled: Math.round(totalBilled * 100) / 100,
          totalCollected: Math.round(totalCollected * 100) / 100,
          outstanding: Math.round((totalBilled - totalCollected) * 100) / 100,
          breakdown: summary.revenueBreakdown,
        },
        departmentPerformance: store.departments.map((dept) => {
          const deptAppts = filteredAppts.filter((a) => a.departmentId === dept.id);
          return {
            department: dept.name,
            appointments: deptAppts.length,
            completed: deptAppts.filter((a) => a.status === 'Completed').length,
            doctors: store.doctors.filter((d) => d.departmentId === dept.id).length,
          };
        }),
        pharmacy: {
          totalSkus: store.medicines.length,
          totalUnits: store.medicines.reduce((s, m) => s + m.quantity, 0),
          inventoryValuation: Math.round(
            store.medicines.reduce((s, m) => s + m.quantity * m.unitPrice, 0) * 100
          ) / 100,
          lowStockCount: summary.lowStockCount,
          expiredCount: summary.expiredMedicinesCount,
        },
        bedOccupancy: {
          totalBeds: summary.totalBeds,
          occupiedBeds: summary.occupiedBeds,
          availableBeds: summary.availableBeds,
          maintenanceBeds: summary.maintenanceBeds,
          occupancyRatePercent: summary.totalBeds
            ? Math.round((summary.occupiedBeds / summary.totalBeds) * 100)
            : 0,
          byWard: summary.admissionStats,
        },
        laboratory: {
          totalOrders: filteredLabs.length,
          completed: filteredLabs.filter((r) => r.sampleStatus === 'Completed').length,
          pending: filteredLabs.filter((r) => r.sampleStatus !== 'Completed').length,
        },
      });
    }
  );

  // AI Hospital Assistant (Gemini via server-side only, strictly non-PII)
  router.post('/ai/assistant', requireAuth, async (req: AuthenticatedRequest, res) => {
    const user = req.authUser!;
    const prompt = typeof req.body?.prompt === 'string' ? req.body.prompt.trim() : '';
    const history = Array.isArray(req.body?.history) ? req.body.history : [];

    if (!prompt) {
      res.status(400).json({ error: 'Prompt cannot be empty.' });
      return;
    }

    const store = db.snapshot();
    const departments = store.departments.map((d) => ({
      name: d.name,
      floor: d.floor,
      description: d.description,
      services: d.services,
    }));

    const doctorDirectory = store.doctors.map((doc) => ({
      fullName: doc.fullName,
      departmentName:
        store.departments.find((d) => d.id === doc.departmentId)?.name || 'General',
      specialization: doc.specialization,
      workingDays: doc.workingDays,
      workingHours: doc.workingHours,
      availabilityStatus: doc.availabilityStatus,
      consultationFee: doc.consultationFee,
    }));

    const summary = db.computeDashboardSummary();
    const today = new Date().toISOString().slice(0, 10);

    const context = {
      departments,
      doctorDirectory,
      operationalMetrics:
        user.role === 'admin'
          ? {
              totalPatients: summary.totalPatients,
              todaysAppointments: summary.todaysAppointments,
              availableBeds: summary.availableBeds,
              totalBeds: summary.totalBeds,
              lowStockCount: summary.lowStockCount,
              pendingLabReportsCount: summary.pendingLabReportsCount,
              activeEmergenciesCount: summary.activeEmergenciesCount,
              pendingPaymentsCount: summary.pendingPaymentsCount,
            }
          : undefined,
      nonPiiScheduleSlots:
        user.role === 'receptionist' || user.role === 'admin'
          ? store.doctors.map((doc) => ({
              doctorName: doc.fullName,
              departmentName:
                store.departments.find((d) => d.id === doc.departmentId)?.name || 'General',
              date: today,
              bookedSlots: store.appointments
                .filter(
                  (a) =>
                    a.doctorId === doc.id &&
                    a.date === today &&
                    a.status !== 'Cancelled' &&
                    a.status !== 'No-show'
                )
                .map((a) => a.timeSlot),
              workingHours: doc.workingHours,
            }))
          : undefined,
    };

    try {
      const reply = await runHospitalAssistant(user, prompt, history, context);
      res.json({ reply });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Unable to reach AI Hospital Assistant.';
      res.status(502).json({ error: message });
    }
  });

  return router;
}
