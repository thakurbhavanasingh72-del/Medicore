# MediCore – Smart Hospital Management System

MediCore is a full-stack healthcare operations and clinical workflow platform built with React, TypeScript, Tailwind CSS, Express.js, Recharts, jsPDF, QR Code patient verification, Google Gemini AI (`@google/genai`), and a normalized 20-table PostgreSQL / Supabase schema.

## Core Modules

- **Role-Based Access Control (RBAC)**: Supports **Administrator**, **Doctor**, **Receptionist**, **Pharmacist**, and **Patient** accounts with server-side Bearer session verification (`scrypt` password hashing + HMAC-SHA256 signed tokens).
- **Analytics & Role Dashboards**: Real-time KPIs, Recharts appointment trends, department performance, ward occupancy, and revenue distribution.
- **Patient Management & QR Identification**: Full CRUD, allergies, emergency contacts, clinical visit history, document attachments, and zero-PHI scannable QR identification badges (`medicore://patient/verify/<token>`).
- **Doctor Management**: Physician directory, specialties, consultation fees, availability status updates, and doctor-wise schedules.
- **Appointments**: Calendar and table views with server-enforced conflict detection to prevent double booking, rescheduling, and status tracking (`Scheduled`, `Confirmed`, `Completed`, `Cancelled`, `No-show`).
- **Beds & Wards Management**: Visual ward bed map (`ICU`, `General`, `Private`, `Emergency`, `Maternity`, `Pediatrics`), admission/discharge workflows, maintenance status, and allocation history.
- **Pharmacy & Inventory**: Batch and expiry monitoring, low-stock/expired alerts, stock-in/stock-out audit ledger, and prescription dispensing.
- **Billing & PDF Invoices**: Itemized consultation, lab, room, and pharmacy charges with discount/tax calculation, simulated payment tracking, and `jsPDF` invoice download.
- **Laboratory Management**: Test catalogue, sample collection/processing progression, and report findings entry.
- **Emergency Coordination**: Administrative triage intake, priority levels (`Critical`, `High`, `Moderate`), medical team assignment, and timestamped activity timeline.
- **AI Hospital Assistant**: Server-side Gemini (`gemini-4-hydrogen`) assistant for health education, department/service guidance, medical terminology, non-PII schedule slot lookup, and operational summaries (with non-diagnostic safeguards and disclaimers).
- **Reports & Activity Logs**: Date-filtered operational analytics with PDF/CSV export and full administrator audit logs.

## Demo Mode Credentials

All pre-seeded records use fictional sample data. You can sign in using the **1-Click Demo Mode** panel on the login screen or enter these credentials manually:

| Role | Email | Password |
| :--- | :--- | :--- |
| **Administrator** | `admin@medicore.hospital` | `MediCore!Admin26` |
| **Doctor** | `elizabeth.chen@medicore.hospital` | `MediCore!Doc26` |
| **Receptionist** | `maya.lin@medicore.hospital` | `MediCore!Desk26` |
| **Pharmacist** | `david.osei@medicore.hospital` | `MediCore!Pharm26` |
| **Patient** | `claire.bennett@patient.example` | `MediCore!Patient26` |

## Simulated Features Disclosure

- **Payments**: Card, Insurance, Bank Transfer, and Counter payments recorded in the Billing module are simulated payment records (`simulated: true`) unless a live payment gateway is integrated.
- **Emergency Module**: Serves strictly as an internal administrative coordination log and is not a replacement for public emergency dispatch services (e.g., 911).
- **Database Persistence**: When `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are not configured, MediCore persists all 20 relational collections locally in `data/medicore-db.json` via atomic writes so the full application works immediately out of the box.

## Database Setup (Supabase PostgreSQL)

1. Create a Supabase project.
2. Open the Supabase SQL Editor and execute `/supabase/schema.sql` to provision all 20 tables, foreign keys, unique double-booking index, performance indexes, and Row-Level Security (RLS) policies.
3. Configure environment variables in `.env` (see `.env.example`):

```env
GEMINI_API_KEY="your-gemini-api-key"
SESSION_SECRET="your-32-char-random-secret"
SUPABASE_URL="https://your-project.supabase.co"
SUPABASE_ANON_KEY="your-anon-key"
SUPABASE_SERVICE_ROLE_KEY="your-service-role-key"
```

## Local Development

```bash
npm install
npm run dev
```

The Express + Vite full-stack server runs on `http://localhost:3000`.
