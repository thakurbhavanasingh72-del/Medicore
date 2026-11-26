import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { CreditCard, Download, Info, Plus, Search } from 'lucide-react';
import type { Bill, Patient, Payment } from '../../shared/types';
import { apiRequest } from '../../lib/api';
import { downloadInvoicePdf } from '../../lib/pdf';
import { useApp } from '../../context/AppContext';
import { Modal, StatusLabel, TableSkeleton } from '../ui/Common';

export const BillingView: React.FC = () => {
  const { user, pushToast, refreshNotifications } = useApp();
  const [bills, setBills] = useState<Bill[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [patients, setPatients] = useState<Patient[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [createOpen, setCreateOpen] = useState(false);
  const [payBill, setPayBill] = useState<Bill | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [billRes, patRes] = await Promise.all([
        apiRequest<{ bills: Bill[]; payments: Payment[] }>('/api/bills'),
        apiRequest<{ patients: Patient[] }>('/api/patients'),
      ]);
      setBills(billRes.bills);
      setPayments(billRes.payments);
      setPatients(patRes.patients);
    } catch (err) {
      pushToast('Failed to load billing records', 'error', (err as Error).message);
    } finally {
      setLoading(false);
    }
  }, [pushToast]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return bills.filter((b) => {
      const pat = patients.find((p) => p.id === b.patientId);
      const matchSearch =
        !q ||
        b.invoiceNumber.toLowerCase().includes(q) ||
        (pat && pat.fullName.toLowerCase().includes(q));
      const matchStatus = statusFilter === 'ALL' || b.status === statusFilter;
      return matchSearch && matchStatus;
    });
  }, [bills, patients, search, statusFilter]);

  const canCreateInvoice = user?.role === 'admin' || user?.role === 'receptionist';

  if (loading) return <TableSkeleton rows={5} cols={6} />;

  return (
    <div className="space-y-6">
      <div className="flex items-start gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-teal-600 dark:text-teal-400" />
        <span>
          <strong>Simulated Payment Environment:</strong> Recorded card, insurance, cash, and bank
          settlements are simulated demonstration payment records unless a live merchant gateway is
          integrated. All invoices export as full itemized PDFs.
        </span>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative w-64">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search invoice # or patient..."
              className="w-full rounded-lg border border-slate-200 bg-white py-2 pr-3 pl-9 text-xs dark:border-slate-700 dark:bg-slate-900"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
          >
            <option value="ALL">All Invoices</option>
            <option value="Pending">Pending</option>
            <option value="Partial">Partial</option>
            <option value="Paid">Paid</option>
          </select>
        </div>

        {canCreateInvoice && (
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-teal-600 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-700"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Generate Invoice</span>
          </button>
        )}
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400">
              <tr>
                <th className="px-4 py-3 font-medium">Invoice #</th>
                <th className="px-4 py-3 font-medium">Patient</th>
                <th className="px-4 py-3 font-medium">Charges Breakdown</th>
                <th className="px-4 py-3 text-right font-medium">Total</th>
                <th className="px-4 py-3 text-right font-medium">Balance</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filtered.map((bill) => {
                const pat = patients.find((p) => p.id === bill.patientId);
                const billPayments = payments.filter((p) => p.billId === bill.id);
                const balance = Math.max(0, bill.totalAmount - bill.paidAmount);
                return (
                  <tr key={bill.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-3 font-mono font-semibold text-teal-700 dark:text-teal-400">
                      {bill.invoiceNumber}
                      <div className="text-[10px] font-normal text-slate-400">
                        {bill.createdAt.slice(0, 10)}
                      </div>
                    </td>
                    <td className="px-4 py-3 font-semibold">{pat?.fullName ?? 'Patient'}</td>
                    <td className="px-4 py-3 text-[11px] text-slate-600 dark:text-slate-300 tabular-nums">
                      Consult ${bill.consultationCharges} · Lab ${bill.labCharges} · Room $
                      {bill.roomCharges} · Pharm ${bill.pharmacyCharges}
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums">
                      ${bill.totalAmount.toFixed(2)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums">
                      ${balance.toFixed(2)}
                    </td>
                    <td className="px-4 py-3">
                      <StatusLabel
                        label={bill.status}
                        tone={
                          bill.status === 'Paid'
                            ? 'success'
                            : bill.status === 'Partial'
                              ? 'warning'
                              : 'danger'
                        }
                      />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        {bill.status !== 'Paid' && (
                          <button
                            type="button"
                            onClick={() => setPayBill(bill)}
                            className="inline-flex items-center gap-1 rounded-md bg-teal-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-teal-700"
                          >
                            <CreditCard className="h-3 w-3" />
                            Pay
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => downloadInvoicePdf(bill, pat, billPayments)}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-[11px] font-medium hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
                        >
                          <Download className="h-3 w-3" />
                          PDF
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Payment History Ledger */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
          <h3 className="text-sm font-semibold">Simulated Payment History</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400">
              <tr>
                <th className="px-4 py-3 font-medium">Reference</th>
                <th className="px-4 py-3 font-medium">Patient</th>
                <th className="px-4 py-3 font-medium">Method</th>
                <th className="px-4 py-3 text-right font-medium">Amount</th>
                <th className="px-4 py-3 font-medium">Date & Recorded By</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {payments.map((p) => {
                const pat = patients.find((x) => x.id === p.patientId);
                return (
                  <tr key={p.id}>
                    <td className="px-4 py-3 font-mono font-semibold">{p.referenceCode}</td>
                    <td className="px-4 py-3">{pat?.fullName ?? 'Patient'}</td>
                    <td className="px-4 py-3">{p.method} (Simulated)</td>
                    <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums">
                      ${p.amount.toFixed(2)}
                    </td>
                    <td className="px-4 py-3 text-slate-500 tabular-nums">
                      {p.paidAt.slice(0, 10)} · {p.recordedBy}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      <CreateInvoiceModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        patients={patients}
        onCreated={async () => {
          setCreateOpen(false);
          await Promise.all([loadAll(), refreshNotifications()]);
        }}
      />

      {payBill && (
        <RecordPaymentModal
          bill={payBill}
          onClose={() => setPayBill(null)}
          onPaid={async () => {
            setPayBill(null);
            await loadAll();
          }}
        />
      )}
    </div>
  );
};

const CreateInvoiceModal: React.FC<{
  open: boolean;
  onClose: () => void;
  patients: Patient[];
  onCreated: () => Promise<void>;
}> = ({ open, onClose, patients, onCreated }) => {
  const { pushToast } = useApp();
  const [patientId, setPatientId] = useState('');
  const [consult, setConsult] = useState(180);
  const [lab, setLab] = useState(0);
  const [room, setRoom] = useState(0);
  const [pharmacy, setPharmacy] = useState(0);
  const [discount, setDiscount] = useState(0);
  const [tax, setTax] = useState(6);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (patients.length > 0 && !patientId) setPatientId(patients[0].id);
  }, [patients, patientId]);

  const subtotal = consult + lab + room + pharmacy;
  const total = subtotal * (1 - discount / 100) * (1 + tax / 100);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiRequest('/api/bills', {
        method: 'POST',
        body: JSON.stringify({
          patientId,
          consultationCharges: consult,
          labCharges: lab,
          roomCharges: room,
          pharmacyCharges: pharmacy,
          discountPercent: discount,
          taxPercent: tax,
        }),
      });
      pushToast('Invoice created', 'success');
      await onCreated();
    } catch (err) {
      pushToast('Creation failed', 'error', (err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title="Generate Patient Invoice" maxWidth="max-w-lg">
      <form onSubmit={handleSubmit} className="space-y-4">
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

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="mb-1 block text-xs font-medium">Consultation ($)</label>
            <input
              type="number"
              min={0}
              step="0.01"
              value={consult}
              onChange={(e) => setConsult(Number(e.target.value))}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Laboratory ($)</label>
            <input
              type="number"
              min={0}
              step="0.01"
              value={lab}
              onChange={(e) => setLab(Number(e.target.value))}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Room & Ward ($)</label>
            <input
              type="number"
              min={0}
              step="0.01"
              value={room}
              onChange={(e) => setRoom(Number(e.target.value))}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Pharmacy ($)</label>
            <input
              type="number"
              min={0}
              step="0.01"
              value={pharmacy}
              onChange={(e) => setPharmacy(Number(e.target.value))}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Discount (%)</label>
            <input
              type="number"
              min={0}
              max={100}
              value={discount}
              onChange={(e) => setDiscount(Number(e.target.value))}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Tax (%)</label>
            <input
              type="number"
              min={0}
              max={50}
              value={tax}
              onChange={(e) => setTax(Number(e.target.value))}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
        </div>

        <div className="flex items-center justify-between rounded-lg bg-slate-50 px-4 py-3 text-xs dark:bg-slate-950">
          <span className="font-medium text-slate-600 dark:text-slate-300">
            Computed Total (Subtotal ${subtotal.toFixed(2)})
          </span>
          <span className="font-mono text-base font-bold text-teal-700 dark:text-teal-400 tabular-nums">
            ${total.toFixed(2)}
          </span>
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
            disabled={saving || subtotal <= 0}
            className="rounded-lg bg-teal-600 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-700 disabled:opacity-50"
          >
            {saving ? 'Issuing...' : 'Issue Invoice'}
          </button>
        </div>
      </form>
    </Modal>
  );
};

const RecordPaymentModal: React.FC<{
  bill: Bill;
  onClose: () => void;
  onPaid: () => Promise<void>;
}> = ({ bill, onClose, onPaid }) => {
  const { pushToast } = useApp();
  const remaining = Math.round((bill.totalAmount - bill.paidAmount) * 100) / 100;
  const [amount, setAmount] = useState(remaining);
  const [method, setMethod] = useState<'Card' | 'Cash' | 'Insurance' | 'Bank Transfer'>('Card');
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiRequest(`/api/bills/${bill.id}/payments`, {
        method: 'POST',
        body: JSON.stringify({ amount, method }),
      });
      pushToast('Simulated payment recorded', 'success', `${bill.invoiceNumber}: $${amount.toFixed(2)}`);
      await onPaid();
    } catch (err) {
      pushToast('Payment failed', 'error', (err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={true}
      onClose={onClose}
      title={`Record Payment · ${bill.invoiceNumber}`}
      subtitle="Simulated payment record for demonstration purposes."
      maxWidth="max-w-md"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="rounded-lg bg-slate-50 p-3 text-xs dark:bg-slate-950">
          Balance remaining: <span className="font-mono font-bold">${remaining.toFixed(2)}</span>
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium">Payment Amount ($)</label>
          <input
            type="number"
            step="0.01"
            min={0.01}
            max={remaining}
            required
            value={amount}
            onChange={(e) => setAmount(Number(e.target.value))}
            className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium">Payment Method</label>
          <select
            value={method}
            onChange={(e) => setMethod(e.target.value as any)}
            className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
          >
            <option value="Card">Card (Simulated)</option>
            <option value="Insurance">Insurance (Simulated)</option>
            <option value="Bank Transfer">Bank Transfer (Simulated)</option>
            <option value="Cash">Cash Counter</option>
          </select>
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
            {saving ? 'Recording...' : 'Confirm Simulated Payment'}
          </button>
        </div>
      </form>
    </Modal>
  );
};
