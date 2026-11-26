export type UserRole =
  | 'admin'
  | 'doctor'
  | 'receptionist'
  | 'pharmacist'
  | 'patient';

export interface RoleDefinition {
  id: UserRole;
  label: string;
  description: string;
  permissions: string[];
}

export interface UserAccount {
  id: string;
  email: string;
  passwordHash: string;
  fullName: string;
  role: UserRole;
  phone: string;
  avatarUrl?: string;
  linkedDoctorId?: string;
  linkedPatientId?: string;
  isActive: boolean;
  createdAt: string;
}

export type SafeUser = Omit<UserAccount, 'passwordHash'>;

export interface Department {
  id: string;
  code: string;
  name: string;
  floor: string;
  phoneExtension: string;
  headDoctorId?: string;
  description: string;
  services: string[];
}

export type DoctorAvailabilityStatus =
  | 'Available'
  | 'In Consultation'
  | 'In Surgery'
  | 'On Leave'
  | 'Off Duty';

export interface Doctor {
  id: string;
  userId?: string;
  doctorCode: string;
  fullName: string;
  email: string;
  phone: string;
  departmentId: string;
  specialization: string;
  qualifications: string;
  experienceYears: number;
  consultationFee: number;
  workingDays: string[];
  workingHours: string;
  availabilityStatus: DoctorAvailabilityStatus;
  avatarUrl?: string;
  bio: string;
}

export interface PatientDocument {
  id: string;
  title: string;
  category: 'Lab External' | 'Imaging' | 'Consent Form' | 'Discharge Summary' | 'Insurance' | 'Other';
  fileName: string;
  fileSizeKb: number;
  uploadedAt: string;
  uploadedBy: string;
  notes?: string;
}

export interface Patient {
  id: string;
  userId?: string;
  patientCode: string;
  fullName: string;
  dateOfBirth: string;
  gender: 'Female' | 'Male' | 'Other';
  bloodGroup: 'A+' | 'A-' | 'B+' | 'B-' | 'AB+' | 'AB-' | 'O+' | 'O-';
  phone: string;
  email: string;
  address: string;
  emergencyContactName: string;
  emergencyContactPhone: string;
  allergies: string[];
  medicalHistory: string[];
  documents: PatientDocument[];
  qrToken: string;
  primaryDoctorId?: string;
  createdAt: string;
}

export interface MedicalRecord {
  id: string;
  patientId: string;
  doctorId: string;
  visitDate: string;
  chiefComplaint: string;
  clinicalSummary: string;
  vitalSigns: {
    bloodPressure: string;
    heartRateBpm: number;
    temperatureC: number;
    spo2Percent: number;
  };
  notes: string;
  followUpDate?: string;
  createdAt: string;
}

export interface PrescriptionItem {
  medicineId: string;
  medicineName: string;
  dosage: string;
  frequency: string;
  durationDays: number;
  quantity: number;
  instructions?: string;
}

export type PrescriptionStatus = 'Pending' | 'Dispensed' | 'Cancelled';

export interface Prescription {
  id: string;
  prescriptionCode: string;
  patientId: string;
  doctorId: string;
  medicalRecordId?: string;
  status: PrescriptionStatus;
  items: PrescriptionItem[];
  notes: string;
  createdAt: string;
  dispensedAt?: string;
  dispensedBy?: string;
}

export type MedicineCategory =
  | 'Analgesic'
  | 'Antibiotic'
  | 'Cardiovascular'
  | 'Respiratory'
  | 'Endocrine'
  | 'Gastrointestinal'
  | 'Emergency & IV'
  | 'Vitamin & Supplement';

export interface Medicine {
  id: string;
  name: string;
  genericName: string;
  category: MedicineCategory;
  batchNumber: string;
  quantity: number;
  minStockThreshold: number;
  unit: string;
  unitPrice: number;
  expiryDate: string;
  supplierName: string;
  supplierContact: string;
  updatedAt: string;
}

export type InventoryTransactionType = 'stock_in' | 'stock_out' | 'expired_writeoff';

export interface InventoryTransaction {
  id: string;
  medicineId: string;
  medicineName: string;
  type: InventoryTransactionType;
  quantityChange: number;
  previousQuantity: number;
  newQuantity: number;
  referenceNote: string;
  performedBy: string;
  createdAt: string;
}

export type WardCategory =
  | 'ICU'
  | 'General'
  | 'Private'
  | 'Emergency'
  | 'Maternity'
  | 'Pediatrics';

export interface Room {
  id: string;
  roomNumber: string;
  wardCategory: WardCategory;
  floor: string;
  dailyRate: number;
}

export type BedStatus = 'Available' | 'Occupied' | 'Maintenance';

export interface Bed {
  id: string;
  bedNumber: string;
  roomId: string;
  status: BedStatus;
  currentPatientId?: string;
  currentAdmissionId?: string;
}

export interface Admission {
  id: string;
  admissionCode: string;
  patientId: string;
  bedId: string;
  roomId: string;
  attendingDoctorId: string;
  admittedAt: string;
  dischargedAt?: string;
  status: 'Admitted' | 'Discharged';
  reason: string;
  notes: string;
}

export type AppointmentStatus =
  | 'Scheduled'
  | 'Confirmed'
  | 'Completed'
  | 'Cancelled'
  | 'No-show';

export interface Appointment {
  id: string;
  appointmentCode: string;
  patientId: string;
  doctorId: string;
  departmentId: string;
  date: string; // YYYY-MM-DD
  timeSlot: string; // HH:MM
  reason: string;
  status: AppointmentStatus;
  notes: string;
  createdAt: string;
}

export interface BillLineItem {
  description: string;
  category: 'Consultation' | 'Laboratory' | 'Room' | 'Pharmacy' | 'Procedure';
  amount: number;
}

export type BillStatus = 'Pending' | 'Partial' | 'Paid';

export interface Bill {
  id: string;
  invoiceNumber: string;
  patientId: string;
  appointmentId?: string;
  consultationCharges: number;
  labCharges: number;
  roomCharges: number;
  pharmacyCharges: number;
  discountPercent: number;
  taxPercent: number;
  subtotal: number;
  totalAmount: number;
  paidAmount: number;
  status: BillStatus;
  lineItems: BillLineItem[];
  notes?: string;
  createdAt: string;
}

export interface Payment {
  id: string;
  billId: string;
  patientId: string;
  amount: number;
  method: 'Card' | 'Cash' | 'Insurance' | 'Bank Transfer';
  referenceCode: string;
  simulated: true;
  paidAt: string;
  recordedBy: string;
}

export interface LaboratoryTest {
  id: string;
  code: string;
  name: string;
  category: 'Hematology' | 'Biochemistry' | 'Microbiology' | 'Radiology' | 'Cardiology';
  price: number;
  turnaroundHours: number;
  sampleType: string;
  description: string;
}

export type LabSampleStatus =
  | 'Pending Collection'
  | 'Collected'
  | 'In Processing'
  | 'Completed';

export interface LaboratoryReport {
  id: string;
  reportCode: string;
  patientId: string;
  doctorId: string;
  testId: string;
  orderedDate: string;
  sampleStatus: LabSampleStatus;
  findings: string;
  reportSummary: string;
  attachmentName?: string;
  completedAt?: string;
}

export type EmergencyPriority = 'Critical' | 'High' | 'Moderate';
export type EmergencyStatus = 'Active' | 'In Treatment' | 'Stabilized' | 'Closed';

export interface EmergencyHistoryEntry {
  timestamp: string;
  actor: string;
  note: string;
  status: EmergencyStatus;
}

export interface EmergencyRequest {
  id: string;
  requestCode: string;
  patientName: string;
  patientId?: string;
  contactPhone: string;
  priority: EmergencyPriority;
  status: EmergencyStatus;
  assignedDepartmentId: string;
  assignedTeam: string;
  triageNotes: string;
  createdAt: string;
  history: EmergencyHistoryEntry[];
}

export type NotificationCategory =
  | 'appointment'
  | 'pharmacy'
  | 'billing'
  | 'bed'
  | 'emergency'
  | 'lab';

export interface AppNotification {
  id: string;
  targetRoles: UserRole[];
  targetUserId?: string;
  title: string;
  message: string;
  category: NotificationCategory;
  isReadBy: string[];
  actionView?: string;
  createdAt: string;
}

export interface ActivityLog {
  id: string;
  userId: string;
  actorName: string;
  actorRole: UserRole;
  action: string;
  entityType: string;
  entityId: string;
  details: string;
  createdAt: string;
}

export interface DatabaseSchema {
  roles: RoleDefinition[];
  users: UserAccount[];
  departments: Department[];
  doctors: Doctor[];
  patients: Patient[];
  medicalRecords: MedicalRecord[];
  prescriptions: Prescription[];
  medicines: Medicine[];
  inventoryTransactions: InventoryTransaction[];
  rooms: Room[];
  beds: Bed[];
  admissions: Admission[];
  appointments: Appointment[];
  bills: Bill[];
  payments: Payment[];
  laboratoryTests: LaboratoryTest[];
  laboratoryReports: LaboratoryReport[];
  emergencyRequests: EmergencyRequest[];
  notifications: AppNotification[];
  activityLogs: ActivityLog[];
}

export interface AuthResponse {
  token: string;
  user: SafeUser;
}

export interface DashboardSummary {
  totalPatients: number;
  totalDoctors: number;
  todaysAppointments: number;
  availableBeds: number;
  totalBeds: number;
  occupiedBeds: number;
  maintenanceBeds: number;
  monthlyRevenue: number;
  pendingPaymentsTotal: number;
  pendingPaymentsCount: number;
  lowStockCount: number;
  expiredMedicinesCount: number;
  activeEmergenciesCount: number;
  pendingLabReportsCount: number;
  appointmentTrends: Array<{ date: string; scheduled: number; completed: number; cancelled: number }>;
  departmentStats: Array<{ name: string; appointments: number; revenue: number; doctors: number }>;
  admissionStats: Array<{ ward: string; occupied: number; available: number; maintenance: number }>;
  revenueBreakdown: Array<{ category: string; amount: number }>;
}
