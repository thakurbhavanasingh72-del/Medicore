import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowDownUp, Check, Pill, Plus, Search } from 'lucide-react';
import type {
  InventoryTransaction,
  Medicine,
  MedicineCategory,
  Patient,
  Prescription,
} from '../../shared/types';
import { apiRequest } from '../../lib/api';
import { useApp } from '../../context/AppContext';
import { Modal, StatusLabel, TableSkeleton } from '../ui/Common';

export const PharmacyView: React.FC = () => {
  const { user, pushToast, refreshNotifications } = useApp();
  const [medicines, setMedicines] = useState<Medicine[]>([]);
  const [transactions, setTransactions] = useState<InventoryTransaction[]>([]);
  const [prescriptions, setPrescriptions] = useState<Prescription[]>([]);
  const [patients, setPatients] = useState<Patient[]>([]);
  const [loading, setLoading] = useState(true);

  const [tab, setTab] = useState<'inventory' | 'prescriptions' | 'ledger'>('inventory');
  const [search, setSearch] = useState('');
  const [alertFilter, setAlertFilter] = useState<'ALL' | 'LOW' | 'EXPIRED'>('ALL');

  const [addModalOpen, setAddModalOpen] = useState(false);
  const [txTarget, setTxTarget] = useState<Medicine | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [medRes, rxRes, patRes] = await Promise.all([
        apiRequest<{ medicines: Medicine[]; transactions: InventoryTransaction[] }>(
          '/api/medicines'
        ),
        apiRequest<{ prescriptions: Prescription[] }>('/api/prescriptions'),
        apiRequest<{ patients: Patient[] }>('/api/patients'),
      ]);
      setMedicines(medRes.medicines);
      setTransactions(medRes.transactions);
      setPrescriptions(rxRes.prescriptions);
      setPatients(patRes.patients);
    } catch (err) {
      pushToast('Failed to load pharmacy data', 'error', (err as Error).message);
    } finally {
      setLoading(false);
    }
  }, [pushToast]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const today = new Date().toISOString().slice(0, 10);

  const getMedStatus = (m: Medicine) => {
    if (m.expiryDate < today) return { label: 'Expired', tone: 'danger' as const };
    if (m.quantity === 0) return { label: 'Out of Stock', tone: 'danger' as const };
    if (m.quantity <= m.minStockThreshold) return { label: 'Low Stock', tone: 'warning' as const };
    const daysToExpiry = Math.ceil(
      (new Date(m.expiryDate).getTime() - Date.now()) / (1000 * 60 * 60 * 24)
    );
    if (daysToExpiry <= 30) return { label: `Expiring (${daysToExpiry}d)`, tone: 'warning' as const };
    return { label: 'In Stock', tone: 'success' as const };
  };

  const filteredMedicines = useMemo(() => {
    const q = search.trim().toLowerCase();
    return medicines.filter((m) => {
      const matchSearch =
        !q ||
        m.name.toLowerCase().includes(q) ||
        m.genericName.toLowerCase().includes(q) ||
        m.batchNumber.toLowerCase().includes(q) ||
        m.supplierName.toLowerCase().includes(q);
      if (!matchSearch) return false;
      if (alertFilter === 'LOW') return m.quantity <= m.minStockThreshold;
      if (alertFilter === 'EXPIRED') return m.expiryDate < today;
      return true;
    });
  }, [medicines, search, alertFilter, today]);

  const canManageStock = user?.role === 'admin' || user?.role === 'pharmacist';

  const handleDispense = async (rx: Prescription) => {
    try {
      await apiRequest(`/api/prescriptions/${rx.id}/dispense`, { method: 'POST' });
      pushToast('Prescription dispensed', 'success', `${rx.prescriptionCode} inventory updated.`);
      await Promise.all([loadAll(), refreshNotifications()]);
    } catch (err) {
      pushToast('Dispense blocked', 'error', (err as Error).message);
    }
  };

  if (loading) return <TableSkeleton rows={6} cols={6} />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2 rounded-lg bg-slate-200/70 p-1 dark:bg-slate-900">
          <button
            type="button"
            onClick={() => setTab('inventory')}
            className={`rounded-md px-3 py-1.5 text-xs font-medium ${
              tab === 'inventory'
                ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Medicine Inventory ({medicines.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('prescriptions')}
            className={`rounded-md px-3 py-1.5 text-xs font-medium ${
              tab === 'prescriptions'
                ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Prescriptions Queue ({prescriptions.filter((p) => p.status === 'Pending').length})
          </button>
          <button
            type="button"
            onClick={() => setTab('ledger')}
            className={`rounded-md px-3 py-1.5 text-xs font-medium ${
              tab === 'ledger'
                ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Stock Transactions ({transactions.length})
          </button>
        </div>

        {canManageStock && (
          <button
            type="button"
            onClick={() => setAddModalOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-teal-600 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-700"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Add Medicine Batch</span>
          </button>
        )}
      </div>

      {tab === 'inventory' && (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative w-72">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search medicine, batch, supplier..."
                className="w-full rounded-lg border border-slate-200 bg-white py-2 pr-3 pl-9 text-xs dark:border-slate-700 dark:bg-slate-900"
              />
            </div>
            <div className="flex gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-900">
              {(
                [
                  ['ALL', 'All Stock'],
                  ['LOW', 'Low Stock'],
                  ['EXPIRED', 'Expired'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setAlertFilter(id)}
                  className={`rounded-md px-3 py-1 text-xs font-medium ${
                    alertFilter === id
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400">
                  <tr>
                    <th className="px-4 py-3 font-medium">Medicine & Category</th>
                    <th className="px-4 py-3 font-medium">Batch #</th>
                    <th className="px-4 py-3 text-right font-medium">Stock</th>
                    <th className="px-4 py-3 text-right font-medium">Unit Price</th>
                    <th className="px-4 py-3 font-medium">Expiry & Supplier</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    {canManageStock && <th className="px-4 py-3 text-right font-medium">Action</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredMedicines.map((m) => {
                    const status = getMedStatus(m);
                    return (
                      <tr key={m.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="px-4 py-3">
                          <p className="font-semibold text-slate-900 dark:text-slate-100">
                            {m.name}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            {m.genericName} · {m.category}
                          </p>
                        </td>
                        <td className="px-4 py-3 font-mono text-[11px]">{m.batchNumber}</td>
                        <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums">
                          {m.quantity} {m.unit}
                          <div className="text-[10px] font-normal text-slate-400">
                            Min {m.minStockThreshold}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums">
                          ${m.unitPrice.toFixed(2)}
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-mono text-[11px] tabular-nums">{m.expiryDate}</div>
                          <div className="text-[11px] text-slate-500">{m.supplierName}</div>
                        </td>
                        <td className="px-4 py-3">
                          <StatusLabel label={status.label} tone={status.tone} />
                        </td>
                        {canManageStock && (
                          <td className="px-4 py-3 text-right">
                            <button
                              type="button"
                              onClick={() => setTxTarget(m)}
                              className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-[11px] font-medium hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
                            >
                              <ArrowDownUp className="h-3 w-3 text-teal-600" />
                              Adjust Stock
                            </button>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {tab === 'prescriptions' && (
        <div className="space-y-3">
          {prescriptions.map((rx) => {
            const patient = patients.find((p) => p.id === rx.patientId);
            return (
              <div
                key={rx.id}
                className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2.5">
                    <Pill className="h-4 w-4 text-teal-600" />
                    <span className="font-mono text-xs font-bold">{rx.prescriptionCode}</span>
                    <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                      {patient?.fullName ?? 'Patient'}
                    </span>
                    <StatusLabel
                      label={rx.status}
                      tone={
                        rx.status === 'Dispensed'
                          ? 'success'
                          : rx.status === 'Pending'
                            ? 'warning'
                            : 'danger'
                      }
                    />
                  </div>
                  <div className="text-xs text-slate-600 dark:text-slate-300">
                    {rx.items.map((item, i) => (
                      <span key={i} className="mr-3">
                        {item.medicineName} (Qty {item.quantity} · {item.frequency})
                      </span>
                    ))}
                  </div>
                  {rx.dispensedBy && (
                    <p className="text-[11px] text-slate-400">
                      Dispensed by {rx.dispensedBy} on {rx.dispensedAt?.slice(0, 10)}
                    </p>
                  )}
                </div>

                {canManageStock && rx.status === 'Pending' && (
                  <button
                    type="button"
                    onClick={() => void handleDispense(rx)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-teal-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-teal-700"
                  >
                    <Check className="h-3.5 w-3.5" />
                    Verify & Dispense
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}

      {tab === 'ledger' && (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-3 font-medium">Timestamp</th>
                  <th className="px-4 py-3 font-medium">Medicine</th>
                  <th className="px-4 py-3 font-medium">Type</th>
                  <th className="px-4 py-3 text-right font-medium">Change</th>
                  <th className="px-4 py-3 text-right font-medium">Balance</th>
                  <th className="px-4 py-3 font-medium">Reference & Staff</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {transactions.map((tx) => (
                  <tr key={tx.id}>
                    <td className="px-4 py-3 font-mono text-[11px] text-slate-500 tabular-nums">
                      {tx.createdAt.slice(0, 16).replace('T', ' ')}
                    </td>
                    <td className="px-4 py-3 font-semibold">{tx.medicineName}</td>
                    <td className="px-4 py-3">
                      <StatusLabel
                        label={tx.type.replace('_', ' ')}
                        tone={tx.type === 'stock_in' ? 'success' : 'warning'}
                      />
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums">
                      {tx.quantityChange > 0 ? `+${tx.quantityChange}` : tx.quantityChange}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums">
                      {tx.newQuantity}
                    </td>
                    <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                      {tx.referenceNote} · {tx.performedBy}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Add Medicine Modal */}
      <AddMedicineModal
        open={addModalOpen}
        onClose={() => setAddModalOpen(false)}
        onCreated={async () => {
          setAddModalOpen(false);
          await loadAll();
        }}
      />

      {/* Stock Transaction Modal */}
      {txTarget && (
        <StockTransactionModal
          medicine={txTarget}
          onClose={() => setTxTarget(null)}
          onSaved={async () => {
            setTxTarget(null);
            await Promise.all([loadAll(), refreshNotifications()]);
          }}
        />
      )}
    </div>
  );
};

const AddMedicineModal: React.FC<{
  open: boolean;
  onClose: () => void;
  onCreated: () => Promise<void>;
}> = ({ open, onClose, onCreated }) => {
  const { pushToast } = useApp();
  const [name, setName] = useState('');
  const [genericName, setGenericName] = useState('');
  const [category, setCategory] = useState<MedicineCategory>('Cardiovascular');
  const [batchNumber, setBatchNumber] = useState('');
  const [quantity, setQuantity] = useState(100);
  const [minStockThreshold, setMinStockThreshold] = useState(30);
  const [unit, setUnit] = useState('Tablets');
  const [unitPrice, setUnitPrice] = useState(1.5);
  const [expiryDate, setExpiryDate] = useState('2027-06-30');
  const [supplierName, setSupplierName] = useState('Pacific Pharma Distribution');
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiRequest('/api/medicines', {
        method: 'POST',
        body: JSON.stringify({
          name,
          genericName,
          category,
          batchNumber,
          quantity,
          minStockThreshold,
          unit,
          unitPrice,
          expiryDate,
          supplierName,
        }),
      });
      pushToast('Medicine added to inventory', 'success', `${name} (${batchNumber})`);
      setName('');
      setGenericName('');
      setBatchNumber('');
      await onCreated();
    } catch (err) {
      pushToast('Unable to add medicine', 'error', (err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title="Add Medicine Batch" maxWidth="max-w-xl">
      <form onSubmit={handleSubmit} className="grid gap-3.5 sm:grid-cols-2">
        <div>
          <label className="mb-1 block text-xs font-medium">Brand / Display Name *</label>
          <input
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Azithromycin 250mg"
            className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium">Generic Name</label>
          <input
            value={genericName}
            onChange={(e) => setGenericName(e.target.value)}
            className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium">Category</label>
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value as MedicineCategory)}
            className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
          >
            {[
              'Analgesic',
              'Antibiotic',
              'Cardiovascular',
              'Respiratory',
              'Endocrine',
              'Gastrointestinal',
              'Emergency & IV',
              'Vitamin & Supplement',
            ].map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium">Batch Number *</label>
          <input
            required
            value={batchNumber}
            onChange={(e) => setBatchNumber(e.target.value)}
            placeholder="BATCH-AZ-2026"
            className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium">Initial Quantity</label>
          <input
            type="number"
            min={0}
            value={quantity}
            onChange={(e) => setQuantity(Number(e.target.value))}
            className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium">Low-Stock Threshold</label>
          <input
            type="number"
            min={0}
            value={minStockThreshold}
            onChange={(e) => setMinStockThreshold(Number(e.target.value))}
            className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium">Unit</label>
          <input
            value={unit}
            onChange={(e) => setUnit(e.target.value)}
            className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium">Unit Price ($)</label>
          <input
            type="number"
            step="0.01"
            min={0}
            value={unitPrice}
            onChange={(e) => setUnitPrice(Number(e.target.value))}
            className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium">Expiry Date *</label>
          <input
            type="date"
            required
            value={expiryDate}
            onChange={(e) => setExpiryDate(e.target.value)}
            className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium">Supplier</label>
          <input
            value={supplierName}
            onChange={(e) => setSupplierName(e.target.value)}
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
            {saving ? 'Adding...' : 'Save Medicine'}
          </button>
        </div>
      </form>
    </Modal>
  );
};

const StockTransactionModal: React.FC<{
  medicine: Medicine;
  onClose: () => void;
  onSaved: () => Promise<void>;
}> = ({ medicine, onClose, onSaved }) => {
  const { pushToast } = useApp();
  const [type, setType] = useState<'stock_in' | 'stock_out' | 'expired_writeoff'>('stock_in');
  const [quantity, setQuantity] = useState(25);
  const [referenceNote, setReferenceNote] = useState('');
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiRequest(`/api/medicines/${medicine.id}/transaction`, {
        method: 'POST',
        body: JSON.stringify({ type, quantity, referenceNote }),
      });
      pushToast('Stock updated', 'success', `${medicine.name} ledger recorded.`);
      await onSaved();
    } catch (err) {
      pushToast('Adjustment failed', 'error', (err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open={true} onClose={onClose} title={`Adjust Stock · ${medicine.name}`} maxWidth="max-w-md">
      <form onSubmit={handleSubmit} className="space-y-4">
        <p className="text-xs text-slate-500">
          Current stock: <span className="font-mono font-semibold">{medicine.quantity}</span>{' '}
          {medicine.unit} (Batch {medicine.batchNumber})
        </p>
        <div>
          <label className="mb-1 block text-xs font-medium">Transaction Type</label>
          <select
            value={type}
            onChange={(e) => setType(e.target.value as any)}
            className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
          >
            <option value="stock_in">Stock In (Restock)</option>
            <option value="stock_out">Stock Out (Ward Issue)</option>
            <option value="expired_writeoff">Expired Batch Write-off</option>
          </select>
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium">Quantity *</label>
          <input
            type="number"
            min={1}
            required
            value={quantity}
            onChange={(e) => setQuantity(Number(e.target.value))}
            className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium">Reference / PO Note *</label>
          <input
            required
            value={referenceNote}
            onChange={(e) => setReferenceNote(e.target.value)}
            placeholder="e.g. PO-2026-912 or Ward 3 replenishment"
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
            {saving ? 'Recording...' : 'Record Transaction'}
          </button>
        </div>
      </form>
    </Modal>
  );
};
