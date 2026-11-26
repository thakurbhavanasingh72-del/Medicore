import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { createClient } from '@supabase/supabase-js';
import type {
  ActivityLog,
  AppNotification,
  DashboardSummary,
  DatabaseSchema,
  NotificationCategory,
  SafeUser,
  UserAccount,
  UserRole,
} from '../src/shared/types.ts';
import { createSeedDatabase } from './seed.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_FILE = path.join(DATA_DIR, 'medicore-db.json');

export function isSupabaseConfigured(): boolean {
  return Boolean(
    process.env.SUPABASE_URL?.trim() && process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()
  );
}

export function getOptionalSupabaseAdminClient() {
  if (!isSupabaseConfigured()) return null;
  return createClient(
    process.env.SUPABASE_URL!.trim(),
    process.env.SUPABASE_SERVICE_ROLE_KEY!.trim(),
    { auth: { persistSession: false, autoRefreshToken: false } }
  );
}

class MediCoreStore {
  private data: DatabaseSchema;

  constructor() {
    this.data = this.loadOrSeed();
  }

  private loadOrSeed(): DatabaseSchema {
    try {
      if (fs.existsSync(DB_FILE)) {
        const raw = fs.readFileSync(DB_FILE, 'utf8');
        const parsed = JSON.parse(raw) as DatabaseSchema;
        if (parsed && Array.isArray(parsed.users) && Array.isArray(parsed.patients)) {
          return parsed;
        }
      }
    } catch (err) {
      console.error('Failed to read existing store file, re-seeding:', err);
    }
    const seeded = createSeedDatabase();
    this.persist(seeded);
    return seeded;
  }

  private persist(nextData: DatabaseSchema = this.data): void {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const tmpFile = `${DB_FILE}.${process.pid}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(nextData, null, 2), 'utf8');
    fs.renameSync(tmpFile, DB_FILE);
  }

  public snapshot(): DatabaseSchema {
    return this.data;
  }

  public save(): void {
    this.persist(this.data);
  }

  public resetToSeed(): void {
    this.data = createSeedDatabase();
    this.persist(this.data);
  }

  public stripPassword(user: UserAccount): SafeUser {
    const { passwordHash: _ignored, ...safe } = user;
    return safe;
  }

  public getUserById(id: string): SafeUser | undefined {
    const found = this.data.users.find((u) => u.id === id);
    return found ? this.stripPassword(found) : undefined;
  }

  public getUserAccountByEmail(email: string): UserAccount | undefined {
    const normalized = email.trim().toLowerCase();
    return this.data.users.find((u) => u.email.toLowerCase() === normalized);
  }

  public newId(prefix: string): string {
    return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
  }

  public logActivity(params: {
    user: SafeUser;
    action: string;
    entityType: string;
    entityId: string;
    details: string;
  }): ActivityLog {
    const entry: ActivityLog = {
      id: this.newId('act'),
      userId: params.user.id,
      actorName: params.user.fullName,
      actorRole: params.user.role,
      action: params.action,
      entityType: params.entityType,
      entityId: params.entityId,
      details: params.details,
      createdAt: new Date().toISOString(),
    };
    this.data.activityLogs.unshift(entry);
    if (this.data.activityLogs.length > 500) {
      this.data.activityLogs = this.data.activityLogs.slice(0, 500);
    }
    return entry;
  }

  public pushNotification(params: {
    targetRoles: UserRole[];
    targetUserId?: string;
    title: string;
    message: string;
    category: NotificationCategory;
    actionView?: string;
  }): AppNotification {
    const notif: AppNotification = {
      id: this.newId('notif'),
      targetRoles: params.targetRoles,
      targetUserId: params.targetUserId,
      title: params.title,
      message: params.message,
      category: params.category,
      isReadBy: [],
      actionView: params.actionView,
      createdAt: new Date().toISOString(),
    };
    this.data.notifications.unshift(notif);
    if (this.data.notifications.length > 250) {
      this.data.notifications = this.data.notifications.slice(0, 250);
    }
    return notif;
  }

  public computeDashboardSummary(): DashboardSummary {
    const today = new Date().toISOString().slice(0, 10);
    const todaysAppointments = this.data.appointments.filter((a) => a.date === today).length;
    const availableBeds = this.data.beds.filter((b) => b.status === 'Available').length;
    const occupiedBeds = this.data.beds.filter((b) => b.status === 'Occupied').length;
    const maintenanceBeds = this.data.beds.filter((b) => b.status === 'Maintenance').length;

    const currentMonthPrefix = today.slice(0, 7);
    const monthlyRevenue = this.data.bills
      .filter((b) => b.createdAt.slice(0, 7) === currentMonthPrefix)
      .reduce((acc, b) => acc + b.paidAmount, 0);

    const pendingBills = this.data.bills.filter((b) => b.status !== 'Paid');
    const pendingPaymentsTotal = pendingBills.reduce(
      (acc, b) => acc + Math.max(0, b.totalAmount - b.paidAmount),
      0
    );

    const lowStockCount = this.data.medicines.filter(
      (m) => m.quantity <= m.minStockThreshold
    ).length;
    const expiredMedicinesCount = this.data.medicines.filter(
      (m) => m.expiryDate < today
    ).length;

    const activeEmergenciesCount = this.data.emergencyRequests.filter(
      (e) => e.status === 'Active' || e.status === 'In Treatment'
    ).length;

    const pendingLabReportsCount = this.data.laboratoryReports.filter(
      (r) => r.sampleStatus !== 'Completed'
    ).length;

    // 7-day appointment trends (-3 days to +3 days around today)
    const appointmentTrends = [];
    for (let offset = -3; offset <= 3; offset++) {
      const d = new Date();
      d.setDate(d.getDate() + offset);
      const iso = d.toISOString().slice(0, 10);
      const dayAppts = this.data.appointments.filter((a) => a.date === iso);
      appointmentTrends.push({
        date: iso.slice(5),
        scheduled: dayAppts.filter((a) => a.status === 'Scheduled' || a.status === 'Confirmed').length,
        completed: dayAppts.filter((a) => a.status === 'Completed').length,
        cancelled: dayAppts.filter((a) => a.status === 'Cancelled' || a.status === 'No-show').length,
      });
    }

    const departmentStats = this.data.departments.map((dept) => {
      const deptDoctors = this.data.doctors.filter((d) => d.departmentId === dept.id);
      const deptAppts = this.data.appointments.filter((a) => a.departmentId === dept.id);
      const revenue = deptAppts.reduce((sum, a) => {
        const doc = deptDoctors.find((d) => d.id === a.doctorId);
        return sum + (a.status !== 'Cancelled' ? doc?.consultationFee ?? 0 : 0);
      }, 0);
      return {
        name: dept.name,
        appointments: deptAppts.length,
        revenue,
        doctors: deptDoctors.length,
      };
    });

    const wardCategories = ['ICU', 'General', 'Private', 'Emergency', 'Maternity', 'Pediatrics'] as const;
    const admissionStats = wardCategories.map((ward) => {
      const wardRoomIds = new Set(
        this.data.rooms.filter((r) => r.wardCategory === ward).map((r) => r.id)
      );
      const wardBeds = this.data.beds.filter((b) => wardRoomIds.has(b.roomId));
      return {
        ward,
        occupied: wardBeds.filter((b) => b.status === 'Occupied').length,
        available: wardBeds.filter((b) => b.status === 'Available').length,
        maintenance: wardBeds.filter((b) => b.status === 'Maintenance').length,
      };
    });

    const revenueBreakdown = [
      {
        category: 'Consultations',
        amount: this.data.bills.reduce((s, b) => s + b.consultationCharges, 0),
      },
      {
        category: 'Laboratory',
        amount: this.data.bills.reduce((s, b) => s + b.labCharges, 0),
      },
      {
        category: 'Room & Ward',
        amount: this.data.bills.reduce((s, b) => s + b.roomCharges, 0),
      },
      {
        category: 'Pharmacy',
        amount: this.data.bills.reduce((s, b) => s + b.pharmacyCharges, 0),
      },
    ];

    return {
      totalPatients: this.data.patients.length,
      totalDoctors: this.data.doctors.length,
      todaysAppointments,
      availableBeds,
      totalBeds: this.data.beds.length,
      occupiedBeds,
      maintenanceBeds,
      monthlyRevenue: Math.round(monthlyRevenue * 100) / 100,
      pendingPaymentsTotal: Math.round(pendingPaymentsTotal * 100) / 100,
      pendingPaymentsCount: pendingBills.length,
      lowStockCount,
      expiredMedicinesCount,
      activeEmergenciesCount,
      pendingLabReportsCount,
      appointmentTrends,
      departmentStats,
      admissionStats,
      revenueBreakdown,
    };
  }
}

export const db = new MediCoreStore();
