import React, { useState } from 'react';
import { QrCode, Search, ShieldCheck } from 'lucide-react';
import type { Patient } from '../../shared/types';
import { apiRequest } from '../../lib/api';
import { useApp } from '../../context/AppContext';
import { Modal } from '../ui/Common';

export const QrScannerModal: React.FC<{ open: boolean; onClose: () => void }> = ({
  open,
  onClose,
}) => {
  const { openPatientProfile, pushToast, user } = useApp();
  const [tokenInput, setTokenInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [verifiedPatient, setVerifiedPatient] = useState<Patient | null>(null);

  const extractToken = (raw: string) => {
    const trimmed = raw.trim();
    if (trimmed.includes('/verify/')) {
      return trimmed.split('/verify/').pop() || trimmed;
    }
    return trimmed;
  };

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    const token = extractToken(tokenInput);
    if (!token) {
      setError('Enter or scan a Patient QR token.');
      return;
    }
    setError('');
    setLoading(true);
    setVerifiedPatient(null);
    try {
      const res = await apiRequest<{ patient: Patient }>(
        `/api/patients/qr/${encodeURIComponent(token)}`
      );
      setVerifiedPatient(res.patient);
      pushToast('QR Identity Verified', 'success', `${res.patient.fullName} (${res.patient.patientCode})`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Verification failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleOpenProfile = () => {
    if (!verifiedPatient) return;
    openPatientProfile(verifiedPatient.id);
    onClose();
    setVerifiedPatient(null);
    setTokenInput('');
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="QR Patient Identification Lookup"
      subtitle="Verify an opaque QR patient token after role & permission verification."
      maxWidth="max-w-lg"
    >
      <div className="space-y-4">
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400">
          <div className="flex items-center gap-2 font-medium text-slate-800 dark:text-slate-200">
            <ShieldCheck className="h-4 w-4 text-teal-600 dark:text-teal-400" />
            <span>Zero-PHI QR Architecture</span>
          </div>
          <p className="mt-1 leading-relaxed">
            Patient QR codes store only an opaque identifier URI (`medicore://patient/verify/...`).
            No medical records or sensitive data are embedded inside the QR payload.
          </p>
        </div>

        <form onSubmit={handleVerify} className="space-y-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
              Scanned QR URI or Token
            </label>
            <div className="relative">
              <QrCode className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={tokenInput}
                onChange={(e) => setTokenInput(e.target.value)}
                placeholder="medicore://patient/verify/mc-qr-... or mc-qr-..."
                className="w-full rounded-lg border border-slate-200 bg-white py-2 pr-3 pl-9 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
          </div>

          {error && (
            <p className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-700 dark:text-red-400">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-teal-600 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-700 disabled:opacity-60"
          >
            <Search className="h-3.5 w-3.5" />
            <span>{loading ? 'Verifying authorization...' : 'Verify & Lookup Patient'}</span>
          </button>
        </form>

        {verifiedPatient && (
          <div className="rounded-xl border border-teal-500/30 bg-teal-50/40 p-4 dark:bg-teal-950/20">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="font-mono text-xs text-teal-700 dark:text-teal-400">
                  {verifiedPatient.patientCode}
                </p>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {verifiedPatient.fullName}
                </h3>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                  DOB: {verifiedPatient.dateOfBirth} · Blood: {verifiedPatient.bloodGroup} ·{' '}
                  {verifiedPatient.gender}
                </p>
              </div>
              {user?.role !== 'pharmacist' && (
                <button
                  type="button"
                  onClick={handleOpenProfile}
                  className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 dark:bg-teal-600 dark:hover:bg-teal-700"
                >
                  Open Profile
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
};
