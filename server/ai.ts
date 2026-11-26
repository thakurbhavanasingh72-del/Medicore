import { GoogleGenAI } from '@google/genai';
import type { SafeUser } from '../src/shared/types.ts';

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

export interface AssistantContext {
  departments: Array<{ name: string; floor: string; description: string; services: string[] }>;
  doctorDirectory: Array<{
    fullName: string;
    departmentName: string;
    specialization: string;
    workingDays: string[];
    workingHours: string;
    availabilityStatus: string;
    consultationFee: number;
  }>;
  operationalMetrics?: {
    totalPatients: number;
    todaysAppointments: number;
    availableBeds: number;
    totalBeds: number;
    lowStockCount: number;
    pendingLabReportsCount: number;
    activeEmergenciesCount: number;
    pendingPaymentsCount: number;
  };
  nonPiiScheduleSlots?: Array<{
    doctorName: string;
    departmentName: string;
    date: string;
    bookedSlots: string[];
    workingHours: string;
  }>;
}

export async function runHospitalAssistant(
  user: SafeUser,
  prompt: string,
  history: Array<{ role: 'user' | 'assistant'; content: string }>,
  context: AssistantContext
): Promise<string> {
  if (!process.env.GEMINI_API_KEY) {
    throw new Error(
      'GEMINI_API_KEY is not configured. Please add it in Settings > Secrets to enable the AI Hospital Assistant.'
    );
  }

  const roleGuidance: Record<SafeUser['role'], string> = {
    admin:
      'The user is a Hospital Administrator. You may summarize the anonymized operational metrics provided in the context, explain hospital departments/services, explain medical terminology, and help navigate MediCore modules.',
    doctor:
      'The user is a Physician. You may explain general medical terminology, hospital departments, lab catalogue test types, and MediCore navigation. Never diagnose a specific patient or prescribe medications.',
    receptionist:
      'The user is a Front-Desk Receptionist. You may help them find doctor availability and open appointment slots using the non-PII schedule slots provided, explain hospital departments/services, and assist with MediCore navigation.',
    pharmacist:
      'The user is a Hospital Pharmacist. You may explain general pharmaceutical terminology, inventory workflows, and MediCore navigation. Never prescribe or recommend dosages for specific individuals.',
    patient:
      'The user is a Patient. You may answer general health education questions, explain common medical terms in plain language, describe hospital departments/services, and help navigate the MediCore Patient Portal.',
  };

  const systemInstruction = `You are the MediCore Hospital Assistant inside MediCore – Smart Hospital Management System.

STRICT CLINICAL & PRIVACY RULES:
1. NEVER diagnose diseases, interpret personal symptoms into a diagnosis, or prescribe or recommend medications/dosages for any person.
2. Always remind users when health topics arise that your answers are informational only and not a substitute for professional medical advice.
3. NEVER request or fabricate patient-identifiable information (names, DOBs, phone numbers, emails, or clinical histories). Only reference the non-PII hospital service, doctor schedule, and aggregate operational context explicitly supplied below.
4. Keep responses concise, structured, calm, and practical.

ACTIVE USER ROLE CONTEXT:
- Role: ${user.role}
- Guidance: ${roleGuidance[user.role]}

HOSPITAL DEPARTMENTS & SERVICES (Non-PII):
${JSON.stringify(context.departments, null, 2)}

DOCTOR AVAILABILITY DIRECTORY (Non-PII):
${JSON.stringify(context.doctorDirectory, null, 2)}

${
  context.operationalMetrics
    ? `ANONYMIZED OPERATIONAL METRICS (Admin Summary Only):\n${JSON.stringify(context.operationalMetrics, null, 2)}`
    : ''
}

${
  context.nonPiiScheduleSlots
    ? `NON-PII DOCTOR SCHEDULE AVAILABILITY:\n${JSON.stringify(context.nonPiiScheduleSlots, null, 2)}`
    : ''
}

MEDICORE MODULES GUIDE:
- Dashboard: Role-specific overview and analytics
- Patients: Patient registry, clinical history, documents, and QR Patient ID cards
- Doctors: Physician profiles, specializations, fees, and availability status
- Appointments: Calendar and table views with conflict-free slot booking
- Beds & Wards: Real-time ward bed status, admissions, and discharges
- Pharmacy: Medicine stock, batch/expiry monitoring, stock-in/out, prescription dispensing
- Billing: Invoices, itemized charges, simulated payment tracking, and PDF download
- Laboratory: Test catalogue, sample progression, and completed lab reports
- Emergency: Administrative triage & team coordination log
- Reports: Date-filtered analytics with PDF & CSV exports`;

  const conversationTurns = history
    .slice(-8)
    .map((m) => `${m.role === 'user' ? 'User' : 'Assistant'}: ${m.content}`)
    .join('\n\n');

  const fullPrompt = conversationTurns
    ? `${conversationTurns}\n\nUser: ${prompt}`
    : prompt;

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: fullPrompt,
    config: {
      systemInstruction,
    },
  });

  return (
    response.text?.trim() ||
    'I could not generate a response right now. Please try rephrasing your question.'
  );
}
