import { useState, useEffect, useMemo } from 'react';
import { router } from '@inertiajs/react';
import { useApp } from '@/context/AppContext';
import { api } from '@/api';
import PageHeader from '@/components/PageHeader';
import {
  Layers, Plus, Search, Filter, ShieldAlert, CheckCircle2, Clock, AlertTriangle,
  RefreshCw, Ban, Check, ArrowRight, Package, Calendar, Download
} from 'lucide-react';
import {
  PharmacyMedicine, PharmacyUnit, PharmacyBatch,
  calculateDaysUntilExpiry, getExpiryBadge, formatMultiUnitStock
} from '@/lib/pharmacy';
import { downloadCsv } from '@/lib/csv-export';
import { toast } from 'sonner';

export default function BatchesPage() {
  const { currentStore, formatCurrency, user } = useApp();
  const navigate = (url: string) => router.visit(url);
  const canManageBatches = !['dispensary_tech', 'dispenser', 'cashier', 'billing_clerk'].includes(user?.role || '');

  const [batches, setBatches] = useState<PharmacyBatch[]>([]);
  const [medicines, setMedicines] = useState<PharmacyMedicine[]>([]);
  const [units, setUnits] = useState<PharmacyUnit[]>([]);
  const [loading, setLoading] = useState(true);

  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'expiring30' | 'expiring60' | 'expiring90' | 'quarantined' | 'expired'>('all');

  // Receive Batch Modal State
  const [showReceiveModal, setShowReceiveModal] = useState(false);
  const [selectedMedicineId, setSelectedMedicineId] = useState('');
  const [batchNumber, setBatchNumber] = useState('');
  const [expiryDate, setExpiryDate] = useState('');
  const [manufacturingDate, setManufacturingDate] = useState('');
  const [selectedUnitId, setSelectedUnitId] = useState('');
  const [inputQuantity, setInputQuantity] = useState('10');
  const [unitCost, setUnitCost] = useState('0');
  const [supplierName, setSupplierName] = useState('');
  const [batchNotes, setBatchNotes] = useState('');

  const loadData = async () => {
    if (!currentStore?.id) return;
    setLoading(true);
    try {
      const [batchRes, medRes, unitRes] = await Promise.all([
        api.from('pharmacy_batches').select('*').eq('store_id', currentStore.id).order('expiry_date', { ascending: true }),
        api.from('pharmacy_medicines').select('*').eq('store_id', currentStore.id).order('brand_name', { ascending: true }),
        api.from('pharmacy_units').select('*').eq('store_id', currentStore.id),
      ]);

      if (batchRes.data) setBatches(batchRes.data);
      if (medRes.data) setMedicines(medRes.data);
      if (unitRes.data) setUnits(unitRes.data);
    } catch (err) {
      console.error('[BatchesPage] Error loading data:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [currentStore?.id]);

  const openReceiveModal = () => {
    if (medicines.length > 0) {
      setSelectedMedicineId(medicines[0].id);
      const medUnits = units.filter(u => u.medicine_id === medicines[0].id);
      if (medUnits.length > 0) {
        setSelectedUnitId(medUnits[0].id);
      }
    }
    setBatchNumber(`LOT-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`);
    const futureDate = new Date();
    futureDate.setFullYear(futureDate.getFullYear() + 2);
    setExpiryDate(futureDate.toISOString().split('T')[0]);
    setManufacturingDate(new Date().toISOString().split('T')[0]);
    setInputQuantity('10');
    setUnitCost('0');
    setSupplierName('');
    setBatchNotes('');
    setShowReceiveModal(true);
  };

  // When medicine changes in modal, auto-update available packaging units
  const availableUnits = useMemo(() => {
    return units.filter(u => u.medicine_id === selectedMedicineId);
  }, [selectedMedicineId, units]);

  useEffect(() => {
    if (availableUnits.length > 0 && (!selectedUnitId || !availableUnits.some(u => u.id === selectedUnitId))) {
      setSelectedUnitId(availableUnits[0].id);
    }
  }, [availableUnits]);

  const handleReceiveBatch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentStore?.id || !selectedMedicineId) return;
    if (!batchNumber.trim() || !expiryDate) {
      toast.error('Batch number and expiry date are required.');
      return;
    }

    const medUnit = units.find(u => u.id === selectedUnitId);
    const multiplier = medUnit ? medUnit.multiplier_to_base : 1;
    const qty = parseFloat(inputQuantity) || 0;
    const baseQuantity = qty * multiplier;
    const costPerBaseUnit = baseQuantity > 0 ? (parseFloat(unitCost) * qty) / baseQuantity : 0;

    try {
      const payload = {
        store_id: currentStore.id,
        medicine_id: selectedMedicineId,
        batch_number: batchNumber.trim(),
        expiry_date: expiryDate,
        manufacturing_date: manufacturingDate || null,
        initial_quantity_base: baseQuantity,
        current_stock_base: baseQuantity,
        cost_per_base_unit: costPerBaseUnit,
        supplier_name: supplierName.trim() || null,
        status: 'active',
        notes: batchNotes.trim() || null,
      };

      const { error } = await api.from('pharmacy_batches').insert(payload);
      if (error) throw error;

      toast.success(`Received ${qty} ${medUnit?.unit_name || 'Units'} (${baseQuantity} base units) for batch ${batchNumber}!`);
      setShowReceiveModal(false);
      loadData();
    } catch (err: any) {
      toast.error('Failed to receive batch: ' + (err.message || 'Error'));
    }
  };

  const handleToggleQuarantine = async (batch: PharmacyBatch) => {
    const isQuarantined = batch.status === 'quarantined';
    const newStatus = isQuarantined ? 'active' : 'quarantined';

    try {
      const { error } = await api.from('pharmacy_batches').update({ status: newStatus }).eq('id', batch.id);
      if (error) throw error;
      toast.success(newStatus === 'quarantined' ? `Batch ${batch.batch_number} is now quarantined.` : `Batch ${batch.batch_number} restored to active.`);
      setBatches(prev => prev.map(b => b.id === batch.id ? { ...b, status: newStatus } : b));
    } catch (err: any) {
      toast.error('Failed to update batch: ' + (err.message || 'Error'));
    }
  };

  const filteredBatches = useMemo(() => {
    return batches.filter(b => {
      const med = medicines.find(m => m.id === b.medicine_id);
      const matchesSearch =
        b.batch_number.toLowerCase().includes(searchTerm.toLowerCase()) ||
        (med && med.brand_name.toLowerCase().includes(searchTerm.toLowerCase())) ||
        (med && med.generic_name.toLowerCase().includes(searchTerm.toLowerCase()));

      const days = calculateDaysUntilExpiry(b.expiry_date);
      let matchesStatus = true;

      if (statusFilter === 'active') matchesStatus = b.status === 'active';
      else if (statusFilter === 'quarantined') matchesStatus = b.status === 'quarantined';
      else if (statusFilter === 'expired') matchesStatus = days <= 0 || b.status === 'expired';
      else if (statusFilter === 'expiring30') matchesStatus = days > 0 && days <= 30 && b.status === 'active';
      else if (statusFilter === 'expiring60') matchesStatus = days > 0 && days <= 60 && b.status === 'active';
      else if (statusFilter === 'expiring90') matchesStatus = days > 0 && days <= 90 && b.status === 'active';

      return matchesSearch && matchesStatus;
    });
  }, [batches, medicines, searchTerm, statusFilter]);

  return (
    <div className="min-h-screen bg-background pb-16">
      <PageHeader
        title="FEFO Batch & Expiry Management"
        rightAction={
          canManageBatches ? (
            <div className="flex items-center gap-2">
              <button
                onClick={openReceiveModal}
                className="flex items-center gap-2 bg-emerald-600 text-white px-4 py-2 rounded-xl text-sm font-bold shadow-sm hover:bg-emerald-700 transition-colors"
              >
                <Plus size={16} />
                <span>Receive New Batch</span>
              </button>
            </div>
          ) : undefined
        }
      />

      <div className="p-6 md:px-8 max-w-7xl mx-auto space-y-6 mt-4">
        {/* Filter & Search Bar */}
        <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
          <div className="relative flex-1 max-w-md">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground" size={16} />
            <input
              type="text"
              placeholder="Search batch #, drug brand or generic name..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-10 pr-4 h-11 rounded-xl border border-input bg-card text-sm text-foreground focus:outline-none focus:ring-1 focus:ring-primary shadow-sm"
            />
          </div>

          <div className="flex items-center gap-2 overflow-x-auto pb-1 sm:pb-0">
            {(['all', 'active', 'expiring30', 'expiring60', 'expiring90', 'quarantined', 'expired'] as const).map(f => (
              <button
                key={f}
                onClick={() => setStatusFilter(f)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold capitalize transition-all shrink-0 ${
                  statusFilter === f
                    ? 'bg-primary text-primary-foreground shadow-sm'
                    : 'bg-card border border-border text-muted-foreground hover:text-foreground'
                }`}
              >
                {f === 'expiring30' ? 'Expiring <=30d' : f === 'expiring60' ? 'Expiring <=60d' : f === 'expiring90' ? 'Expiring <=90d' : f}
              </button>
            ))}

            <button
              type="button"
              onClick={() => {
                downloadCsv(
                  `pharmacy-batches-${new Date().toISOString().split('T')[0]}.csv`,
                  ['Medicine', 'Batch Number', 'Expiry Date', 'Days Left', 'Stock (Base)', 'Cost/Base', 'Status'],
                  filteredBatches.map(b => {
                    const med = medicines.find(m => m.id === b.medicine_id);
                    return [
                      med?.brand_name || 'Medicine',
                      b.batch_number,
                      b.expiry_date,
                      calculateDaysUntilExpiry(b.expiry_date),
                      b.current_stock_base,
                      b.cost_per_base_unit,
                      b.status,
                    ];
                  })
                );
              }}
              className="px-3 h-9 rounded-xl bg-card border border-border text-foreground text-xs font-bold flex items-center gap-1.5 hover:bg-muted shrink-0"
            >
              <Download size={13} /> Export CSV
            </button>

            <button
              onClick={loadData}
              className="p-2.5 h-9 w-9 rounded-xl bg-card border border-border text-muted-foreground hover:text-foreground flex items-center justify-center shadow-sm shrink-0"
              title="Refresh"
            >
              <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
            </button>
          </div>
        </div>

        {/* Batches Table (Sorted FEFO by Expiry Date) */}
        <div className="bg-card border border-border rounded-2xl overflow-hidden shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-muted/40 text-muted-foreground text-xs uppercase font-bold border-b border-border">
                <tr>
                  <th className="py-3 px-4">FEFO Priority</th>
                  <th className="py-3 px-4">Batch / Lot #</th>
                  <th className="py-3 px-4">Medicine Name</th>
                  <th className="py-3 px-4">Expiry Date</th>
                  <th className="py-3 px-4">Current Stock</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {filteredBatches.map((batch, index) => {
                  const med = medicines.find(m => m.id === batch.medicine_id);
                  const medUnits = units.filter(u => u.medicine_id === batch.medicine_id);
                  const badge = getExpiryBadge(batch.expiry_date, batch.status);
                  const isDepleted = batch.current_stock_base <= 0;

                  return (
                    <tr
                      key={batch.id}
                      className={`hover:bg-muted/20 transition-colors ${batch.status === 'quarantined' ? 'bg-amber-500/5' : ''}`}
                    >
                      <td className="py-3.5 px-4">
                        <span className="font-mono text-xs font-black text-muted-foreground px-2 py-0.5 rounded bg-muted">
                          #{index + 1}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 font-mono font-bold text-foreground">
                        {batch.batch_number}
                        {batch.supplier_name && (
                          <p className="font-sans text-[11px] text-muted-foreground font-normal truncate">
                            via {batch.supplier_name}
                          </p>
                        )}
                      </td>
                      <td className="py-3.5 px-4">
                        <p className="font-bold text-foreground">{med?.brand_name || 'Medicine'}</p>
                        <p className="text-xs text-muted-foreground italic">{med?.generic_name || 'Generic'}</p>
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="flex flex-col items-start gap-1">
                          <span className="font-mono text-xs font-semibold text-foreground">{batch.expiry_date}</span>
                          <span className={`px-2 py-0.5 rounded-full text-[10px] ${badge.className}`}>
                            {badge.label}
                          </span>
                        </div>
                      </td>
                      <td className="py-3.5 px-4">
                        <p className={`font-bold ${isDepleted ? 'text-muted-foreground line-through' : 'text-foreground'}`}>
                          {formatMultiUnitStock(batch.current_stock_base, medUnits)}
                        </p>
                        <p className="text-[10px] text-muted-foreground font-mono">
                          {batch.current_stock_base} base units remaining
                        </p>
                      </td>
                      <td className="py-3.5 px-4">
                        {batch.status === 'quarantined' ? (
                          <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-amber-500/20 text-amber-500 border border-amber-500/40">
                            Quarantined
                          </span>
                        ) : isDepleted ? (
                          <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-muted text-muted-foreground">
                            Depleted
                          </span>
                        ) : badge.isExpired ? (
                          <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-rose-500/20 text-rose-500 border border-rose-500/40">
                            Expired
                          </span>
                        ) : (
                          <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30">
                            Active (FEFO)
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        {canManageBatches ? (
                          <button
                            onClick={() => handleToggleQuarantine(batch)}
                            className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors ${
                              batch.status === 'quarantined'
                                ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30 hover:bg-emerald-500/25'
                                : 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/30 hover:bg-amber-500/20'
                            }`}
                          >
                            {batch.status === 'quarantined' ? 'Release Quarantine' : 'Quarantine'}
                          </button>
                        ) : (
                          <span className="text-[11px] font-medium text-muted-foreground">Inspection only</span>
                        )}
                      </td>
                    </tr>
                  );
                })}

                {filteredBatches.length === 0 && (
                  <tr>
                    <td colSpan={7} className="py-12 text-center text-muted-foreground">
                      <Layers size={32} className="mx-auto mb-2 opacity-40" />
                      <p className="font-bold text-sm">No batches found</p>
                      <p className="text-xs mt-1">Receive inventory to log your first batch lot.</p>
                      {canManageBatches && (
                        <button
                          onClick={openReceiveModal}
                          className="mt-4 px-4 py-2 rounded-xl text-xs font-bold bg-emerald-600 text-white hover:bg-emerald-700 transition-colors shadow-sm inline-flex items-center gap-1.5"
                        >
                          <Plus size={14} />
                          <span>Receive New Batch</span>
                        </button>
                      )}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Receive Batch Modal */}
      {showReceiveModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto animate-in fade-in duration-200">
          <div className="bg-card border border-border rounded-3xl max-w-lg w-full p-6 shadow-2xl space-y-6 animate-in zoom-in-95 duration-200">
            <div className="flex items-center justify-between border-b border-border pb-4">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
                  <Layers size={20} />
                </div>
                <div>
                  <h3 className="font-black text-lg text-foreground">Receive Batch / Stock In</h3>
                  <p className="text-xs text-muted-foreground">FEFO Expiry Date & Multi-Unit Receiving</p>
                </div>
              </div>
              <button
                onClick={() => setShowReceiveModal(false)}
                className="p-1.5 rounded-xl hover:bg-muted text-muted-foreground"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleReceiveBatch} className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-foreground">
                  Select Medicine <span className="text-destructive">*</span>
                </label>
                <select
                  required
                  value={selectedMedicineId}
                  onChange={(e) => setSelectedMedicineId(e.target.value)}
                  className="w-full px-3.5 h-11 rounded-xl border border-input bg-background text-sm font-bold text-foreground focus:outline-none focus:ring-1 focus:ring-primary shadow-sm"
                >
                  {medicines.map(m => (
                    <option key={m.id} value={m.id}>
                      {m.brand_name} ({m.generic_name}) {m.strength ? `- ${m.strength}` : ''}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-foreground">
                    Batch / Lot # <span className="text-destructive">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={batchNumber}
                    onChange={(e) => setBatchNumber(e.target.value)}
                    className="w-full px-3.5 h-11 rounded-xl border border-input bg-background text-sm font-mono font-bold text-foreground shadow-sm focus:outline-none"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-foreground">
                    Expiry Date <span className="text-destructive">*</span>
                  </label>
                  <input
                    type="date"
                    required
                    value={expiryDate}
                    onChange={(e) => setExpiryDate(e.target.value)}
                    className="w-full px-3.5 h-11 rounded-xl border border-input bg-background text-sm font-bold text-foreground shadow-sm focus:outline-none"
                  />
                </div>
              </div>

              {/* Multi-Unit Quantity Intake */}
              <div className="p-3.5 rounded-2xl border border-border bg-muted/20 space-y-3">
                <label className="text-xs font-black text-foreground block">
                  Intake Packaging & Quantity
                </label>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-[10px] font-bold text-muted-foreground uppercase">Packaging Unit</label>
                    <select
                      value={selectedUnitId}
                      onChange={(e) => setSelectedUnitId(e.target.value)}
                      className="w-full px-3 h-10 rounded-xl border border-input bg-background text-xs font-bold text-foreground"
                    >
                      {availableUnits.map(u => (
                        <option key={u.id} value={u.id}>
                          {u.unit_name} ({u.multiplier_to_base} base units)
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label className="text-[10px] font-bold text-muted-foreground uppercase">Quantity</label>
                    <input
                      type="number"
                      min="1"
                      required
                      value={inputQuantity}
                      onChange={(e) => setInputQuantity(e.target.value)}
                      className="w-full px-3 h-10 rounded-xl border border-input bg-background text-sm font-bold text-foreground"
                    />
                  </div>
                </div>

                {(() => {
                  const selU = availableUnits.find(u => u.id === selectedUnitId);
                  const multiplier = selU?.multiplier_to_base || 1;
                  const totalBase = (parseFloat(inputQuantity) || 0) * multiplier;
                  return (
                    <p className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                      = Total {totalBase} Base Units will be added to FEFO inventory.
                    </p>
                  );
                })()}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-muted-foreground">Unit Cost Price</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    placeholder="0.00"
                    value={unitCost}
                    onChange={(e) => setUnitCost(e.target.value)}
                    className="w-full px-3.5 h-11 rounded-xl border border-input bg-background text-sm text-foreground shadow-sm focus:outline-none"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-muted-foreground">Supplier / Distributor</label>
                  <input
                    type="text"
                    placeholder="e.g. Medisell Pharma"
                    value={supplierName}
                    onChange={(e) => setSupplierName(e.target.value)}
                    className="w-full px-3.5 h-11 rounded-xl border border-input bg-background text-sm text-foreground shadow-sm focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-border">
                <button
                  type="button"
                  onClick={() => setShowReceiveModal(false)}
                  className="px-5 py-2.5 rounded-xl text-sm font-bold bg-muted text-foreground hover:bg-muted/80"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-6 py-2.5 rounded-xl text-sm font-bold bg-emerald-600 text-white hover:bg-emerald-700 shadow-md"
                >
                  Receive Stock
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

