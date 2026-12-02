import { useState, useMemo, useEffect, lazy, Suspense } from 'react';
import { useApp } from '@/context/AppContext';
import PageHeader from '@/components/PageHeader';
import { Search, Trash2, Download, Plus, ScanBarcode, AlertTriangle, Package, Pencil, Upload, X, Box, BarChart2, Printer } from 'lucide-react';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { toast } from 'sonner';
import { SearchableSelect } from '@/components/ui/searchable-select';
import { ItemNameTypeaheadInput } from '@/components/ItemNameTypeaheadInput';

const BarcodeScanner = lazy(() => import('@/components/BarcodeScanner'));

type StockFilter = 'all' | 'in_stock' | 'low_stock' | 'out_of_stock';

function createItemCodeAllocator(storeItems: { item_code?: string }[]) {
  const usedCodes = new Set<string>();
  let nextNum = storeItems.length;
  for (const it of storeItems) {
    const c = (it.item_code || '').trim();
    if (c) {
      usedCodes.add(c);
      const m = /^#(\d+)$/.exec(c);
      if (m && Number(m[1]) > nextNum) nextNum = Number(m[1]);
    }
  }
  nextNum += 1;

  return {
    usedCodes,
    allocate(explicitCode?: string): string {
      const candidate = (explicitCode || '').trim();
      if (candidate && !usedCodes.has(candidate)) {
        usedCodes.add(candidate);
        return candidate;
      }
      let code = '';
      do {
        code = `#${String(nextNum).padStart(3, '0')}`;
        nextNum++;
      } while (usedCodes.has(code));
      usedCodes.add(code);
      return code;
    },
  };
}

function getStockStatus(item: { type: string; quantity: number; low_stock_threshold: number }) {
  if (item.type !== 'product') return 'service';
  if (item.quantity === 0) return 'out_of_stock';
  if (item.quantity <= item.low_stock_threshold) return 'low_stock';
  return 'in_stock';
}

function StockBadge({ status }: { status: string }) {
  if (status === 'out_of_stock') {
    return (
      <span className="inline-flex items-center px-2.5 py-1 rounded-full text-[10px] font-bold  capitalize tracking-wider bg-destructive/10 text-destructive border border-destructive/20">
        Out of Stock
      </span>
    );
  }
  if (status === 'low_stock') {
    return (
      <span className="inline-flex items-center px-2.5 py-1 rounded-full text-[10px] font-bold  capitalize tracking-wider bg-warning/10 text-warning border border-warning/20">
        Low Stock
      </span>
    );
  }
  return (
    <span className="inline-flex items-center px-2.5 py-1 rounded-full text-[10px] font-bold  capitalize tracking-wider bg-success/10 text-success border border-success/20">
      In Stock
    </span>
  );
}

export default function InventoryPage() {
  const { items, categories, addItem, addItemsBulk, addCategory, updateItem, deleteItem, currentStore, formatCurrency } = useApp();
  const isGroceryMode = currentStore?.business_type === 'grocery_bulk';
  const [tab, setTab] = useState<'product' | 'service'>('product');
  const [search, setSearch] = useState('');
  const [stockFilter, setStockFilter] = useState<StockFilter>('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [showForm, setShowForm] = useState(false);
  const [editingItem, setEditingItem] = useState<string | null>(null);
  const [showScanner, setShowScanner] = useState(false);
  const [showLabelModal, setShowLabelModal] = useState(false);
  const [selectedLabelIds, setSelectedLabelIds] = useState<Record<string, boolean>>({});
  const defaultFormState = {
    name: '',
    category: '',
    sub_category_id: '',
    barcode: '',
    cost_price: '',
    sell_price: '',
    retail_price: '',
    wholesale_price: '',
    allow_decimal_qty: false,
    base_unit: isGroceryMode ? 'KG' : 'Piece',
    wholesale_unit: '',
    conversion_factor: '1',
    bulk_pricing_tiers: [] as { min_qty: string; price: string; unit_type: 'retail' | 'wholesale' }[],
    quantity: '',
    low_stock_threshold: '5',
    image_path: '',
  };
  const [form, setForm] = useState(defaultFormState);
  const [deleteTarget, setDeleteTarget] = useState<any>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [visibleCount, setVisibleCount] = useState<number>(50);

  useEffect(() => {
    setVisibleCount(50);
  }, [tab, search, stockFilter, categoryFilter, currentStore?.id]);

  const storeItems = useMemo(
    () => items.filter(i => i.store_id === currentStore?.id && i.type === tab && i.is_active),
    [items, currentStore?.id, tab]
  );

  const storeCategories = useMemo(
    () => categories.filter(c => c.store_id === currentStore?.id),
    [categories, currentStore?.id]
  );

  const storeCategoriesById = useMemo(() => {
    const map = new Map<string, typeof storeCategories[0]>();
    for (const c of storeCategories) map.set(c.id, c);
    return map;
  }, [storeCategories]);

  const allCategoryNames = useMemo(() => {
    const existingItemCategories = storeItems.map(i => i.category).filter(Boolean);
    return Array.from(new Set([...storeCategories.filter(c => !c.parent_id).map(c => c.name), ...existingItemCategories]));
  }, [storeItems, storeCategories]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return storeItems.filter(i => {
      if (q) {
        const matches =
          (i.name || '').toLowerCase().includes(q) ||
          (i.category || '').toLowerCase().includes(q) ||
          (i.barcode || '').includes(search.trim());
        if (!matches) return false;
      }
      if (categoryFilter !== 'all' && i.category !== categoryFilter) {
        return false;
      }
      if (tab === 'product' && stockFilter !== 'all' && getStockStatus(i) !== stockFilter) {
        return false;
      }
      return true;
    });
  }, [storeItems, search, categoryFilter, tab, stockFilter]);

  const { lowStockItems, outOfStockItems, inStockItems } = useMemo(() => {
    const low: typeof storeItems = [];
    const out: typeof storeItems = [];
    const inS: typeof storeItems = [];
    for (const i of storeItems) {
      const st = getStockStatus(i);
      if (st === 'low_stock') low.push(i);
      else if (st === 'out_of_stock') out.push(i);
      else if (st === 'in_stock') inS.push(i);
    }
    return { lowStockItems: low, outOfStockItems: out, inStockItems: inS };
  }, [storeItems]);

  const openEdit = (item: any) => {
    setEditingItem(item.id);
    const rPrice = item.retail_price ?? item.sell_price ?? '';
    setForm({
      name: item.name,
      category: item.category || '',
      sub_category_id: item.sub_category_id || '',
      barcode: item.barcode || '',
      cost_price: String(item.cost_price),
      sell_price: String(rPrice),
      retail_price: String(rPrice),
      wholesale_price: item.wholesale_price !== null && item.wholesale_price !== undefined ? String(item.wholesale_price) : '',
      allow_decimal_qty: Boolean(item.allow_decimal_qty),
      base_unit: item.base_unit || (isGroceryMode ? 'KG' : 'Piece'),
      wholesale_unit: item.wholesale_unit || '',
      conversion_factor: item.conversion_factor ? String(item.conversion_factor) : '1',
      bulk_pricing_tiers: Array.isArray(item.bulk_pricing_tiers)
        ? item.bulk_pricing_tiers.map((t: any) => ({
            min_qty: String(t.min_qty ?? ''),
            price: String(t.price ?? ''),
            unit_type: t.unit_type === 'wholesale' ? 'wholesale' : 'retail',
          }))
        : [],
      quantity: String(item.quantity),
      low_stock_threshold: String(item.low_stock_threshold),
      image_path: item.image_path || '',
    });
    setShowForm(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    if (!currentStore?.id) {
      toast.error('No active store selected. Please select a store or reload the page first.');
      return;
    }
    const trimmedName = form.name.trim();
    if (!trimmedName) {
      toast.error('Item name is required.');
      return;
    }
    const parsedCostPrice = form.cost_price === '' ? 0 : Number(form.cost_price);
    const parsedSellRaw = form.sell_price || form.retail_price || '0';
    const parsedRetailPrice = Number(parsedSellRaw);
    const parsedThreshold = form.low_stock_threshold === '' ? 5 : Number(form.low_stock_threshold);
    if (!Number.isFinite(parsedCostPrice) || !Number.isFinite(parsedRetailPrice) || !Number.isFinite(parsedThreshold)) {
      toast.error('Please enter valid numeric values for prices and stock thresholds.');
      return;
    }
    setIsSubmitting(true);
    try {
      const parsedWholesalePrice = form.wholesale_unit.trim() && form.wholesale_price !== ''
        ? Number(form.wholesale_price)
        : null;
      const parsedConversionFactor = form.wholesale_unit.trim() && Number(form.conversion_factor) > 0
        ? Number(form.conversion_factor)
        : 1;
      const parsedBulkTiers = (form.bulk_pricing_tiers || [])
        .map(t => ({
          min_qty: Number(t.min_qty),
          price: Number(t.price),
          unit_type: t.unit_type === 'wholesale' && form.wholesale_unit.trim() ? 'wholesale' as const : 'retail' as const,
        }))
        .filter(t => Number.isFinite(t.min_qty) && t.min_qty > 0 && Number.isFinite(t.price) && t.price >= 0)
        .sort((a, b) => a.min_qty - b.min_qty);

      const rawQty = Number(form.quantity || 0);
      if (tab === 'product' && !Number.isFinite(rawQty)) {
        toast.error('Please enter a valid quantity.');
        return;
      }
      const parsedQty = tab === 'product'
        ? (isGroceryMode && form.allow_decimal_qty ? Number((parseFloat(form.quantity || '0') || 0).toFixed(3)) : Math.round(rawQty))
        : 0;

      if (editingItem) {
        await updateItem(editingItem, {
          name: trimmedName,
          category: form.category.trim(),
          sub_category_id: form.sub_category_id || null,
          barcode: form.barcode,
          cost_price: parsedCostPrice,
          sell_price: parsedRetailPrice,
          retail_price: parsedRetailPrice,
          ...(tab === 'product' ? {
            allow_decimal_qty: isGroceryMode ? Boolean(form.allow_decimal_qty) : false,
            base_unit: form.base_unit.trim() || 'Piece',
            wholesale_unit: form.wholesale_unit.trim() || null,
            conversion_factor: parsedConversionFactor,
            wholesale_price: parsedWholesalePrice,
            bulk_pricing_tiers: parsedBulkTiers.length > 0 ? parsedBulkTiers : null,
          } : {}),
          quantity: parsedQty,
          low_stock_threshold: parsedThreshold,
          image_path: form.image_path,
        });
        toast.success('Item updated successfully');
        setEditingItem(null);
      } else {
        const allocator = createItemCodeAllocator(items.filter(i => i.store_id === currentStore.id));

        await addItem({
          store_id: currentStore.id,
          item_code: allocator.allocate(),
          name: trimmedName,
          category: form.category.trim(),
          sub_category_id: form.sub_category_id || null,
          type: tab,
          barcode: form.barcode,
          cost_price: parsedCostPrice,
          sell_price: parsedRetailPrice,
          retail_price: parsedRetailPrice,
          allow_decimal_qty: isGroceryMode && tab === 'product' ? Boolean(form.allow_decimal_qty) : false,
          base_unit: tab === 'product' ? (form.base_unit.trim() || 'Piece') : 'Piece',
          wholesale_unit: tab === 'product' ? (form.wholesale_unit.trim() || null) : null,
          conversion_factor: tab === 'product' ? parsedConversionFactor : 1,
          wholesale_price: tab === 'product' ? parsedWholesalePrice : null,
          bulk_pricing_tiers: tab === 'product' && parsedBulkTiers.length > 0 ? parsedBulkTiers : null,
          quantity: parsedQty,
          low_stock_threshold: parsedThreshold,
          is_active: true,
          image_path: form.image_path,
        });
        toast.success('Item added successfully');
      }
      setForm(defaultFormState);
      setShowForm(false);
      setEditingItem(null);
    } catch (err: any) {
      toast.error(err.message || 'Failed to save item');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDownloadExcel = async () => {
    if (storeItems.length === 0) {
      toast.error('No items to export');
      return;
    }
    const XLSX = await import('xlsx');
    const dataToExport = storeItems.map(item => ({
      Type: item.type,
      Name: item.name,
      Category: item.category || '',
      SubCategory: item.sub_category_id ? (storeCategoriesById.get(item.sub_category_id)?.name || item.sub_category?.name || '') : (item.sub_category?.name || ''),
      Barcode: item.barcode || '',
      CostPrice: item.cost_price,
      SellPrice: item.sell_price,
      Quantity: item.quantity || 0,
      LowStockThreshold: item.low_stock_threshold || 5,
    }));

    const ws = XLSX.utils.json_to_sheet(dataToExport);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Inventory");
    XLSX.writeFile(wb, `inventory_${currentStore?.store_name || 'export'}.xlsx`);
  };

  const handleUploadExcel = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!currentStore?.id) {
      toast.error('Please select a store before importing items');
      e.target.value = '';
      return;
    }

    const inputEl = e.target;
    const XLSX = await import('xlsx');
    const reader = new FileReader();

    const getCellValue = (normalizedRow: Record<string, any>, aliases: string[]): any => {
      for (const alias of aliases) {
        if (normalizedRow[alias] !== undefined && normalizedRow[alias] !== null) {
          return normalizedRow[alias];
        }
      }
      return '';
    };

    reader.onload = async (evt) => {
      const toastId = toast.loading('Importing inventory...');
      try {
        const buffer = evt.target?.result;
        const wb = buffer instanceof ArrayBuffer
          ? XLSX.read(new Uint8Array(buffer), { type: 'array' })
          : XLSX.read(buffer, { type: 'binary' });
        const wsname = wb.SheetNames.find(n => n.toLowerCase() === 'template') || wb.SheetNames[0];
        const ws = wb.Sheets[wsname];
        const data = XLSX.utils.sheet_to_json(ws) as Record<string, any>[];

        if (!data || data.length === 0) {
          toast.error('No valid data found in file', { id: toastId });
          inputEl.value = '';
          return;
        }

        const isOffline = typeof navigator !== 'undefined' && !navigator.onLine;
        const parentCache = new Map<string, any>();
        const subCache = new Map<string, any>();
        for (const c of storeCategories) {
          const key = (c.name || '').trim().toLowerCase();
          if (!key) continue;
          if (!c.parent_id) {
            if (!parentCache.has(key)) parentCache.set(key, c);
          } else {
            const comp = `${c.parent_id}|${key}`;
            if (!subCache.has(comp)) subCache.set(comp, c);
          }
        }

        const storeItems = items.filter(i => i.store_id === currentStore.id);
        const allocator = createItemCodeAllocator(storeItems);
        const existingByBarcode = new Map<string, any>();
        const existingByName = new Map<string, any>();
        for (const existing of storeItems) {
          const bKey = String(existing.barcode || '').trim().toLowerCase();
          if (bKey && !existingByBarcode.has(bKey)) existingByBarcode.set(bKey, existing);
          const tKey = existing.type === 'service' ? 'service' : 'product';
          const nKey = `${tKey}|${String(existing.name || '').trim().toLowerCase()}`;
          if (nKey !== `${tKey}|` && !existingByName.has(nKey)) existingByName.set(nKey, existing);
        }

        const offlineUpdates = new Map<string, Record<string, any>>();
        const queuedNewByBarcode = new Map<string, any>();
        const queuedNewByName = new Map<string, any>();

        const newItems: any[] = [];
        for (const row of data) {
          const normalizedRow: Record<string, any> = {};
          for (const [k, v] of Object.entries(row)) {
            const normKey = k.toLowerCase().replace(/[\s_-]+/g, '');
            normalizedRow[normKey] = v;
          }

          const name = String(getCellValue(normalizedRow, ['name', 'productname', 'itemname']) || '').trim();
          if (!name) continue;

          const rawType = String(getCellValue(normalizedRow, ['type']) || 'product').trim().toLowerCase();
          const itemType = rawType === 'service' ? 'service' : 'product';
          const categoryName = String(getCellValue(normalizedRow, ['category', 'categoryname']) || '').trim();
          const subCategoryName = String(getCellValue(normalizedRow, ['subcategory', 'subcategoryname']) || '').trim();
          const explicitCode = String(getCellValue(normalizedRow, ['itemcode', 'productcode', 'code', 'sku']) || '').trim();
          const barcode = String(getCellValue(normalizedRow, ['barcode']) ?? '').trim();
          const costPrice = Number(getCellValue(normalizedRow, ['costprice', 'cost']) || 0) || 0;
          const sellPrice = Number(getCellValue(normalizedRow, ['sellprice', 'retailprice', 'price']) || 0) || 0;
          const quantity = Math.max(0, Number(getCellValue(normalizedRow, ['quantity', 'qty', 'stock']) || 0) || 0);
          const rawLowStock = getCellValue(normalizedRow, ['lowstockthreshold', 'lowstockalert', 'reorderlevel']);
          const lowStockThreshold = rawLowStock !== '' && rawLowStock !== null && rawLowStock !== undefined && !isNaN(Number(rawLowStock))
            ? Number(rawLowStock)
            : 5;

          if (isOffline) {
            let parentCat: any = null;
            if (categoryName) {
              const pKey = categoryName.toLowerCase();
              parentCat = parentCache.get(pKey);
              if (!parentCat) {
                parentCat = await addCategory({ store_id: currentStore.id, name: categoryName, description: '', parent_id: null });
                if (parentCat) parentCache.set(pKey, parentCat);
              }
            } else if (subCategoryName) {
              parentCat = parentCache.get('general');
              if (!parentCat) {
                parentCat = await addCategory({ store_id: currentStore.id, name: 'General', description: '', parent_id: null });
                if (parentCat) parentCache.set('general', parentCat);
              }
            }

            let subCat: any = null;
            if (subCategoryName && parentCat?.id) {
              const sKey = `${parentCat.id}|${subCategoryName.toLowerCase()}`;
              subCat = subCache.get(sKey);
              if (!subCat) {
                subCat = await addCategory({ store_id: currentStore.id, name: subCategoryName, description: '', parent_id: parentCat.id });
                if (subCat) subCache.set(sKey, subCat);
              }
            }

            const bKey = barcode.toLowerCase();
            const nKey = `${itemType}|${name.toLowerCase()}`;
            const existingMatch = (bKey ? existingByBarcode.get(bKey) : null) || existingByName.get(nKey);
            if (existingMatch) {
              const prevPatch = offlineUpdates.get(existingMatch.id);
              const baseQty = prevPatch ? Number(prevPatch.quantity) : Number(existingMatch.quantity || 0);
              const nextPatch: Record<string, any> = {
                ...(prevPatch || {}),
                quantity: baseQty + quantity,
              };
              if (parentCat?.name) nextPatch.category = parentCat.name;
              if (subCat?.id) {
                nextPatch.sub_category_id = subCat.id;
                nextPatch.sub_category = subCat;
              }
              const curBarcode = prevPatch?.barcode ?? existingMatch.barcode ?? '';
              if (!curBarcode && barcode) {
                nextPatch.barcode = barcode;
                existingByBarcode.set(bKey, existingMatch);
              }
              offlineUpdates.set(existingMatch.id, nextPatch);
              continue;
            }

            const batchMatch = (bKey ? queuedNewByBarcode.get(bKey) : null) || queuedNewByName.get(nKey);
            if (batchMatch) {
              batchMatch.quantity = Number(batchMatch.quantity || 0) + quantity;
              if (parentCat?.name) batchMatch.category = parentCat.name;
              if (subCat?.id) {
                batchMatch.sub_category_id = subCat.id;
                batchMatch.sub_category = subCat;
              }
              if (!batchMatch.barcode && barcode) {
                batchMatch.barcode = barcode;
                queuedNewByBarcode.set(bKey, batchMatch);
              }
              continue;
            }

            const itemCode = allocator.allocate(explicitCode);
            const queuedItem = {
              store_id: currentStore.id,
              item_code: itemCode,
              type: itemType,
              name,
              category: parentCat?.name || categoryName,
              sub_category_id: subCat?.id || null,
              sub_category: subCat || null,
              barcode,
              cost_price: costPrice,
              sell_price: sellPrice,
              retail_price: sellPrice,
              quantity,
              low_stock_threshold: lowStockThreshold,
              is_active: true,
            };
            newItems.push(queuedItem);
            if (bKey && !queuedNewByBarcode.has(bKey)) queuedNewByBarcode.set(bKey, queuedItem);
            if (!queuedNewByName.has(nKey)) queuedNewByName.set(nKey, queuedItem);
          } else {
            newItems.push({
              store_id: currentStore.id,
              ...(explicitCode ? { item_code: explicitCode } : {}),
              type: itemType,
              name,
              category: categoryName,
              sub_category_name: subCategoryName,
              barcode,
              cost_price: costPrice,
              sell_price: sellPrice,
              retail_price: sellPrice,
              quantity,
              low_stock_threshold: lowStockThreshold,
              is_active: true,
            });
          }
        }

        if (newItems.length === 0 && offlineUpdates.size === 0) {
          toast.error('No valid items found to import', { id: toastId });
          inputEl.value = '';
          return;
        }

        for (const [id, patch] of offlineUpdates.entries()) {
          await updateItem(id, patch);
        }
        if (newItems.length > 0) {
          await addItemsBulk(newItems);
        }
        const totalProcessed = isOffline ? (newItems.length + offlineUpdates.size) : newItems.length;
        toast.success(`Successfully imported ${totalProcessed} items`, { id: toastId });
      } catch (err: any) {
        console.error(err);
        toast.error('Failed to import file: ' + (err?.message || 'Unknown error'), { id: toastId });
      }
      inputEl.value = '';
    };
    reader.readAsArrayBuffer(file);
  };

  const handleDownloadSample = async () => {
    const XLSX = await import('xlsx');
    const sampleData = [{
      Type: 'product',
      Name: 'Sample Product Name',
      Category: 'Electronics',
      SubCategory: 'Phones',
      Barcode: '1234567890',
      CostPrice: 50,
      SellPrice: 100,
      Quantity: 20,
      LowStockThreshold: 5,
    }, {
      Type: 'service',
      Name: 'Repair Service',
      Category: 'Services',
      SubCategory: '',
      Barcode: '',
      CostPrice: 0,
      SellPrice: 30,
      Quantity: 0,
      LowStockThreshold: 0,
    }];
    const ws = XLSX.utils.json_to_sheet(sampleData);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Template");
    XLSX.writeFile(wb, `inventory_import_template.xlsx`);
  };

  return (
    <div className="min-h-screen bg-[#F8F9FA] dark:bg-background pb-12">
      <PageHeader
        title="Inventory Management"
        rightAction={
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                const init: Record<string, boolean> = {};
                filtered.filter(i => i.type === 'product').slice(0, 24).forEach(i => { init[i.id] = true; });
                setSelectedLabelIds(init);
                setShowLabelModal(true);
              }}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-card border border-border text-xs font-bold text-foreground hover:bg-muted transition-colors shadow-sm"
            >
              <Printer size={15} />
              <span className="hidden sm:inline">Shelf Labels</span>
            </button>
            <button onClick={handleDownloadExcel} className="p-2 text-muted-foreground hover:text-foreground transition-colors hidden sm:block capitalize">
              <Download size={20} />
            </button>
          </div>
        }
      />

      <div className="p-6 md:px-8 space-y-8 max-w-7xl mx-auto w-full">

        {/* Stock Summary Cards */}
        {tab === 'product' && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-6">
            <button
              onClick={() => setStockFilter(stockFilter === 'in_stock' ? 'all' : 'in_stock')}
              className={`rounded-2xl p-6 text-left transition-all border shadow-sm ${stockFilter === 'in_stock' ? 'border-primary bg-primary/5 ring-1 ring-primary/20' : 'border-border bg-card hover:border-primary/50'
                }`}
            >
              <div className="flex justify-between items-start mb-4">
                <div className={`p-2.5 rounded-xl ${stockFilter === 'in_stock' ? 'bg-primary/20 text-primary' : 'bg-muted text-muted-foreground'}`}>
                  <Box size={20} />
                </div>
              </div>
              <p className="text-sm font-semibold text-muted-foreground mb-1">In Stock</p>
              <p className="text-3xl font-bold text-foreground">{inStockItems.length}</p>
            </button>
            <button
              onClick={() => setStockFilter(stockFilter === 'low_stock' ? 'all' : 'low_stock')}
              className={`rounded-2xl p-6 text-left transition-all border shadow-sm ${stockFilter === 'low_stock' ? 'border-warning bg-warning/5 ring-1 ring-warning/20' : 'border-border bg-card hover:border-warning/50'
                }`}
            >
              <div className="flex justify-between items-start mb-4">
                <div className={`p-2.5 rounded-xl ${stockFilter === 'low_stock' ? 'bg-warning/20 text-warning' : 'bg-warning/10 text-warning'}`}>
                  <BarChart2 size={20} />
                </div>
              </div>
              <p className="text-sm font-semibold text-muted-foreground mb-1">Low Stock</p>
              <p className="text-3xl font-bold text-warning">{lowStockItems.length}</p>
            </button>
            <button
              onClick={() => setStockFilter(stockFilter === 'out_of_stock' ? 'all' : 'out_of_stock')}
              className={`rounded-2xl p-6 text-left transition-all border shadow-sm ${stockFilter === 'out_of_stock' ? 'border-destructive bg-destructive/5 ring-1 ring-destructive/20' : 'border-border bg-card hover:border-destructive/50'
                }`}
            >
              <div className="flex justify-between items-start mb-4">
                <div className={`p-2.5 rounded-xl ${stockFilter === 'out_of_stock' ? 'bg-destructive/20 text-destructive' : 'bg-destructive/10 text-destructive'}`}>
                  <AlertTriangle size={20} />
                </div>
              </div>
              <p className="text-sm font-semibold text-muted-foreground mb-1">Out of Stock</p>
              <p className="text-3xl font-bold text-destructive">{outOfStockItems.length}</p>
            </button>
          </div>
        )}

        {tab === 'product' && (lowStockItems.length > 0 || outOfStockItems.length > 0) && stockFilter === 'all' && (
          <div className="bg-destructive/10 border border-destructive/20 rounded-xl px-5 py-4 flex items-center gap-3">
            <AlertTriangle size={20} className="text-destructive shrink-0" />
            <p className="text-sm font-semibold text-destructive flex-1">
              Action Required: {outOfStockItems.length > 0 && `${outOfStockItems.length} items are out of stock`}
              {outOfStockItems.length > 0 && lowStockItems.length > 0 && ' and '}
              {lowStockItems.length > 0 && `${lowStockItems.length} items are running low`}
            </p>
            <button
              onClick={() => setStockFilter('low_stock')}
              className="text-sm font-bold text-destructive hover:underline shrink-0"
            >
              Review Now
            </button>
          </div>
        )}

        <div className="bg-card rounded-2xl border border-border shadow-sm overflow-hidden flex flex-col">
          {/* Controls Bar */}
          <div className="p-4 border-b border-border bg-muted/20 flex flex-col md:flex-row gap-4 justify-between items-start md:items-center">

            <div className="flex bg-muted/50 p-1 rounded-xl">
              <button onClick={() => { setTab('product'); setStockFilter('all'); }}
                className={`px-5 py-2 rounded-lg text-sm font-bold transition-colors ${tab === 'product' ? 'bg-background shadow-sm text-foreground' : 'text-muted-foreground hover:text-foreground'}`}>
                Products
              </button>
              <button onClick={() => { setTab('service'); setStockFilter('all'); }}
                className={`px-5 py-2 rounded-lg text-sm font-bold transition-colors ${tab === 'service' ? 'bg-background shadow-sm text-foreground' : 'text-muted-foreground hover:text-foreground'}`}>
                Services
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-3 w-full md:w-auto">
              <div className="relative flex-1 md:w-64">
                <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search inventory..."
                  className="w-full pl-9 pr-3 h-11 rounded-xl border border-input bg-background text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all shadow-sm" />
              </div>

              <div className="hidden sm:block w-48">
                <SearchableSelect
                  value={categoryFilter}
                  onChange={setCategoryFilter}
                  options={[
                    { value: 'all', label: 'All Categories' },
                    ...allCategoryNames.map(c => ({ value: c, label: c }))
                  ]}
                  placeholder="All Categories"
                  searchPlaceholder="Filter category..."
                  triggerClassName="h-11 rounded-xl font-medium"
                />
              </div>

              {(stockFilter !== 'all' || categoryFilter !== 'all') && (
                <button
                  onClick={() => { setStockFilter('all'); setCategoryFilter('all'); }}
                  className="h-11 px-4 rounded-xl border border-input bg-muted text-foreground text-sm font-bold hover:bg-accent transition-colors flex items-center shadow-sm"
                >
                  Clear
                </button>
              )}

              <button onClick={handleDownloadSample} className="hidden lg:flex h-11 items-center gap-2 px-4 rounded-xl bg-background text-foreground hover:bg-accent border border-input text-sm font-bold cursor-pointer transition-colors shadow-sm capitalize">
                <Download size={16} /> Sample
              </button>
              <label className="hidden lg:flex h-11 items-center gap-2 px-4 rounded-xl bg-background text-foreground hover:bg-accent border border-input text-sm font-bold cursor-pointer transition-colors shadow-sm capitalize">
                <Upload size={16} /> Import Excel
                <input type="file" accept=".xlsx,.xls,.csv" className="hidden" onChange={handleUploadExcel} />
              </label>

              <button onClick={() => setShowForm(true)} className="h-11 flex items-center gap-2 px-5 rounded-xl bg-primary text-primary-foreground text-sm font-bold shadow-sm hover:opacity-90 transition-opacity ml-auto md:ml-0">
                <Plus size={18} /> <span className="hidden sm:inline">Add Item</span>
              </button>
            </div>
          </div>

          {/* Table */}
          {filtered.length === 0 ? (
            <div className="p-16 text-center flex flex-col items-center">
              <div className="w-20 h-20 rounded-full bg-muted/50 flex items-center justify-center mb-6">
                <Package size={32} className="text-muted-foreground/50" />
              </div>
              <p className="text-foreground font-semibold text-lg">
                {stockFilter !== 'all' ? `No ${stockFilter.replace('_', ' ')} items found.` : `No ${tab}s found.`}
              </p>
              <p className="text-sm text-muted-foreground mt-2 max-w-sm">
                Try clearing your filters or add a new item to get started.
              </p>
              {stockFilter !== 'all' && (
                <button onClick={() => setStockFilter('all')} className="mt-4 px-4 py-2 bg-muted text-foreground font-bold rounded-lg text-sm hover:bg-accent transition-colors">
                  Clear filters
                </button>
              )}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse min-w-[900px]">
                <thead>
                  <tr className="border-b border-border/50 bg-muted/10">
                    <th className="px-6 py-4 text-[11px] font-bold text-muted-foreground  capitalize tracking-widest whitespace-nowrap">Code</th>
                    <th className="px-6 py-4 text-[11px] font-bold text-muted-foreground  capitalize tracking-widest whitespace-nowrap">Product Name</th>
                    <th className="px-6 py-4 text-[11px] font-bold text-muted-foreground  capitalize tracking-widest whitespace-nowrap">Category</th>
                    <th className="px-6 py-4 text-[11px] font-bold text-muted-foreground  capitalize tracking-widest whitespace-nowrap">Sub-Category</th>
                    <th className="px-6 py-4 text-[11px] font-bold text-muted-foreground  capitalize tracking-widest whitespace-nowrap text-right">Cost Price</th>
                    <th className="px-6 py-4 text-[11px] font-bold text-muted-foreground  capitalize tracking-widest whitespace-nowrap text-right">Sell Price</th>
                    {tab === 'product' && (
                      <>
                        <th className="px-6 py-4 text-[11px] font-bold text-muted-foreground  capitalize tracking-widest whitespace-nowrap text-right">Qty</th>
                        <th className="px-6 py-4 text-[11px] font-bold text-muted-foreground  capitalize tracking-widest whitespace-nowrap text-center">Status</th>
                      </>
                    )}
                    <th className="px-6 py-4 text-[11px] font-bold text-muted-foreground  capitalize tracking-widest whitespace-nowrap text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/50">
                  {filtered.slice(0, visibleCount).map(item => {
                    const status = getStockStatus(item);
                    return (
                      <tr
                        key={item.id}
                        className="hover:bg-muted/30 transition-colors group"
                      >
                        <td className="px-6 py-4 text-sm text-muted-foreground font-mono">{item.item_code}</td>
                        <td className="px-6 py-4 text-sm font-semibold text-foreground flex items-center gap-3">
                          {item.image_path ? (
                            <img src={item.image_path} alt={item.name} loading="lazy" decoding="async" className="w-8 h-8 rounded-md object-cover bg-muted" />
                          ) : (
                            <div className="w-8 h-8 rounded-md bg-muted/50 flex items-center justify-center">
                              <Package size={14} className="text-muted-foreground/50" />
                            </div>
                          )}
                          {item.name}
                        </td>
                        <td className="px-6 py-4 text-sm text-muted-foreground">{item.category || '—'}</td>
                        <td className="px-6 py-4 text-sm text-muted-foreground">
                          {item.sub_category_id
                            ? (storeCategoriesById.get(item.sub_category_id)?.name || item.sub_category?.name || '—')
                            : (item.sub_category?.name || '—')}
                        </td>
                        <td className="px-6 py-4 text-sm text-muted-foreground text-right">{formatCurrency(item.cost_price)}</td>
                        <td className="px-6 py-4 text-sm font-bold text-foreground text-right">
                          <div>{formatCurrency(item.retail_price ?? item.sell_price)}{isGroceryMode && item.base_unit ? <span className="text-[11px] font-medium text-muted-foreground"> / {item.base_unit}</span> : null}</div>
                          {isGroceryMode && item.wholesale_unit && item.wholesale_price ? (
                            <div className="text-[11px] font-semibold text-primary">
                              {formatCurrency(item.wholesale_price)} / {item.wholesale_unit} ({item.conversion_factor || 1} {item.base_unit || 'unit'})
                            </div>
                          ) : null}
                        </td>
                        {tab === 'product' && (
                          <>
                            <td className={`px-6 py-4 text-sm font-bold text-right ${status === 'out_of_stock' ? 'text-destructive' :
                              status === 'low_stock' ? 'text-warning' :
                                'text-foreground'
                              }`}>
                              <div>
                                {Number(item.quantity).toLocaleString(undefined, { maximumFractionDigits: 3 })}
                                {isGroceryMode && item.base_unit ? <span className="text-xs font-medium text-muted-foreground ml-1">{item.base_unit}</span> : null}
                              </div>
                              {isGroceryMode && item.wholesale_unit && Number(item.conversion_factor) > 1 && Number(item.quantity) > 0 && (
                                <div className="text-[10px] font-medium text-muted-foreground">
                                  ≈ {(Number(item.quantity) / Number(item.conversion_factor)).toFixed(2)} {item.wholesale_unit}(s)
                                </div>
                              )}
                            </td>
                            <td className="px-6 py-4 text-center">
                              <StockBadge status={status} />
                            </td>
                          </>
                        )}
                        <td className="px-6 py-4 text-right">
                          <div className="flex items-center justify-end gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                            <button onClick={() => openEdit(item)} className="p-2 rounded-lg bg-background border border-border text-muted-foreground hover:bg-accent hover:text-foreground transition-colors shadow-sm"><Pencil size={14} /></button>
                            <button onClick={() => setDeleteTarget(item)} className="p-2 rounded-lg bg-background border border-border text-muted-foreground hover:bg-destructive/10 hover:text-destructive hover:border-destructive/20 transition-colors shadow-sm"><Trash2 size={14} /></button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {filtered.length > visibleCount && (
                <div className="p-4 border-t border-border/50 bg-muted/10 flex items-center justify-between">
                  <span className="text-xs font-medium text-muted-foreground">
                    Showing {visibleCount} of {filtered.length} items
                  </span>
                  <button
                    type="button"
                    onClick={() => setVisibleCount(prev => prev + 50)}
                    className="px-4 py-2 rounded-xl bg-primary/10 text-primary hover:bg-primary/20 text-xs font-bold transition-colors"
                  >
                    Load More Items (+50)
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Add Form Modal */}
      {showForm && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-200">
          <div className="w-full max-w-lg bg-card rounded-2xl sm:rounded-3xl border border-border shadow-2xl overflow-hidden animate-in zoom-in-95 duration-200">
            <div className="px-6 py-5 border-b border-border bg-muted/10 flex justify-between items-center">
              <h3 className="text-lg font-bold text-foreground capitalize">{editingItem ? 'Edit' : 'Add'} {tab === 'product' ? 'Product' : 'Service'}</h3>
              <button onClick={() => { setShowForm(false); setEditingItem(null); }} className="w-8 h-8 rounded-full flex items-center justify-center bg-background border border-border text-muted-foreground hover:text-foreground hover:bg-accent transition-colors"><X size={16} /></button>
            </div>
            <div className="p-6 max-h-[75vh] overflow-y-auto">
              <form onSubmit={handleSubmit} className="space-y-5">
                <div>
                  <label className="block text-xs font-bold text-muted-foreground  capitalize tracking-wider mb-2">Item Name <span className="text-destructive">*</span></label>
                  <ItemNameTypeaheadInput
                    value={form.name}
                    onChange={val => setForm(f => ({ ...f, name: val }))}
                    items={storeItems}
                    categories={storeCategories}
                    excludeItemId={editingItem}
                    disabled={tab !== 'product' || Boolean(editingItem)}
                    placeholder="e.g. Wireless Mouse"
                    required
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-muted-foreground  capitalize tracking-wider mb-2">Product Image (Max 350KB)</label>
                  <input type="file" accept="image/png, image/jpeg, image/jpg, image/webp, image/svg+xml"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      if (file.size > 350000) {
                        toast.error('Image size must not exceed 350KB.');
                        e.target.value = '';
                        return;
                      }

                      const toastId = toast.loading('Uploading image...');
                      try {
                        const formData = new FormData();
                        formData.append('image', file);
                        formData.append('folder', 'product-images');
                        const csrfToken = document.cookie.split('; ').find(row => row.startsWith('XSRF-TOKEN='))?.split('=')[1] || '';

                        const response = await fetch('/api/upload-image', {
                          method: 'POST',
                          headers: { 'X-XSRF-TOKEN': decodeURIComponent(csrfToken), 'Accept': 'application/json' },
                          body: formData
                        });

                        if (!response.ok) {
                          const errData = await response.json().catch(() => ({}));
                          throw new Error(errData.message || 'Upload failed');
                        }
                        const { url } = await response.json();
                        setForm(f => ({ ...f, image_path: url }));
                        toast.success('Image uploaded', { id: toastId });
                      } catch (err: any) {
                        toast.error(err?.message || 'Upload failed', { id: toastId });
                      }
                    }}
                    className="w-full px-4 py-2 h-11 rounded-xl border border-input bg-background text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary shadow-sm transition-all file:mr-4 file:py-1 file:px-3 file:rounded-md file:border-0 file:text-sm file:font-semibold file:bg-primary/10 file:text-primary hover:file:bg-primary/20" />
                  {form.image_path && (
                    <div className="mt-2 relative inline-block">
                      <img src={form.image_path} alt="Preview" className="w-16 h-16 object-cover rounded-md border border-border" />
                      <button type="button" onClick={() => setForm(f => ({ ...f, image_path: '' }))} className="absolute -top-2 -right-2 bg-destructive text-destructive-foreground rounded-full p-1"><X size={12} /></button>
                    </div>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-bold text-muted-foreground  capitalize tracking-wider mb-2">Category</label>
                  <SearchableSelect
                    value={form.category}
                    onChange={val => setForm(f => ({ ...f, category: val, sub_category_id: '' }))}
                    options={allCategoryNames}
                    placeholder="Select Category (Optional)"
                    searchPlaceholder="Search category..."
                    clearLabel="No Category"
                    allowClear
                  />
                </div>

                {/* Sub-Category dynamic rendering */}
                {(() => {
                  const selectedCatObj = storeCategories.find(c => c.name === form.category && !c.parent_id);
                  if (!selectedCatObj) return null;
                  const availableSubcategories = storeCategories.filter(c => c.parent_id === selectedCatObj.id);
                  if (availableSubcategories.length === 0) return null;

                  return (
                    <div>
                      <label className="block text-xs font-bold text-muted-foreground  capitalize tracking-wider mb-2">Sub-Category</label>
                      <SearchableSelect
                        value={form.sub_category_id}
                        onChange={val => setForm(f => ({ ...f, sub_category_id: val }))}
                        options={availableSubcategories.map(sub => ({ value: sub.id, label: sub.name }))}
                        placeholder="Select Sub-Category (Optional)"
                        searchPlaceholder="Search sub-category..."
                        clearLabel="No Sub-Category"
                        allowClear
                      />
                    </div>
                  );
                })()}

                <div>
                  <label className="block text-xs font-bold text-muted-foreground  capitalize tracking-wider mb-2">Barcode</label>
                  <div className="relative flex gap-2">
                    <input value={form.barcode} onChange={e => setForm(f => ({ ...f, barcode: e.target.value }))} placeholder="Optional barcode"
                      className="flex-1 px-4 py-2 h-11 rounded-xl border border-input bg-background text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary shadow-sm transition-all" />
                    <button type="button" onClick={() => setShowScanner(true)}
                      className="w-11 h-11 rounded-xl border border-border bg-background shadow-sm flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-accent transition-colors">
                      <ScanBarcode size={18} />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-muted-foreground  capitalize tracking-wider mb-2">
                      Cost Price {isGroceryMode && tab === 'product' && form.base_unit ? `(per ${form.base_unit})` : ''} <span className="text-destructive">*</span>
                    </label>
                    <input type="number" step="0.01" value={form.cost_price} onChange={e => setForm(f => ({ ...f, cost_price: e.target.value }))} placeholder="0.00"
                      className="w-full px-4 py-2 h-11 rounded-xl border border-input bg-background text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary shadow-sm transition-all" required />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-muted-foreground  capitalize tracking-wider mb-2">
                      {isGroceryMode && tab === 'product' ? `Retail Price (per ${form.base_unit || 'Base Unit'})` : 'Sell Price'} <span className="text-destructive">*</span>
                    </label>
                    <input type="number" step="0.01" value={form.sell_price} onChange={e => setForm(f => ({ ...f, sell_price: e.target.value, retail_price: e.target.value }))} placeholder="0.00"
                      className="w-full px-4 py-2 h-11 rounded-xl border border-input bg-background text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary shadow-sm transition-all" required />
                  </div>
                </div>

                {tab === 'product' && (
                  <div className="p-4 rounded-2xl border border-primary/20 bg-primary/5 space-y-4">
                    <div className="flex items-center justify-between">
                      <div>
                        <span className="text-xs font-bold text-foreground block">Retail &amp; Wholesale Unit Configuration</span>
                        <span className="text-[11px] text-muted-foreground">Track stock in Base Units and optionally sell in Wholesale Units</span>
                      </div>
                      {isGroceryMode && (
                        <label className="flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={form.allow_decimal_qty}
                            onChange={e => setForm(f => ({ ...f, allow_decimal_qty: e.target.checked }))}
                            className="w-4 h-4 rounded border-input text-primary focus:ring-primary"
                          />
                          <span className="text-xs font-bold text-foreground">Allow Decimal Qty (0.2, 0.5)</span>
                        </label>
                      )}
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-bold text-muted-foreground capitalize tracking-wider mb-1">Base Unit (Stock Unit) *</label>
                        <select
                          value={form.base_unit}
                          onChange={e => setForm(f => ({ ...f, base_unit: e.target.value }))}
                          className="w-full px-3 h-10 rounded-xl border border-input bg-background text-xs font-semibold text-foreground focus:outline-none focus:ring-2 focus:ring-primary/20"
                        >
                          <option value="KG">KG (Kilogram)</option>
                          <option value="Liter">Liter (L)</option>
                          <option value="Piece">Piece (Pcs)</option>
                          <option value="Gram">Gram (g)</option>
                          <option value="ML">Milliliter (mL)</option>
                          <option value="Packet">Packet</option>
                          <option value="Meter">Meter (m)</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-muted-foreground capitalize tracking-wider mb-1">Wholesale Unit (Optional)</label>
                        <input
                          value={form.wholesale_unit}
                          onChange={e => setForm(f => ({ ...f, wholesale_unit: e.target.value }))}
                          placeholder="e.g. Can, Bag, Carton, Box"
                          className="w-full px-3 h-10 rounded-xl border border-input bg-background text-xs font-semibold text-foreground focus:outline-none focus:ring-2 focus:ring-primary/20"
                        />
                      </div>
                    </div>

                    {form.wholesale_unit.trim() !== '' && (
                      <div className="grid grid-cols-2 gap-3 pt-2 border-t border-border/50">
                        <div>
                          <label className="block text-[11px] font-bold text-muted-foreground capitalize tracking-wider mb-1">
                            Conversion Factor ({form.base_unit}s per {form.wholesale_unit})
                          </label>
                          <input
                            type="number"
                            step="0.001"
                            min="0.001"
                            value={form.conversion_factor}
                            onChange={e => setForm(f => ({ ...f, conversion_factor: e.target.value }))}
                            placeholder="e.g. 20"
                            className="w-full px-3 h-10 rounded-xl border border-input bg-background text-xs font-semibold text-foreground focus:outline-none focus:ring-2 focus:ring-primary/20"
                          />
                          <span className="text-[10px] text-primary font-semibold mt-1 block">
                            1 {form.wholesale_unit} = {form.conversion_factor || 1} {form.base_unit}
                          </span>
                        </div>
                        <div>
                          <label className="block text-[11px] font-bold text-muted-foreground capitalize tracking-wider mb-1">
                            Wholesale Price (per {form.wholesale_unit})
                          </label>
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            value={form.wholesale_price}
                            onChange={e => setForm(f => ({ ...f, wholesale_price: e.target.value }))}
                            placeholder={form.sell_price && form.conversion_factor ? String((Number(form.sell_price) * Number(form.conversion_factor)).toFixed(2)) : '0.00'}
                            className="w-full px-3 h-10 rounded-xl border border-input bg-background text-xs font-semibold text-foreground focus:outline-none focus:ring-2 focus:ring-primary/20"
                          />
                        </div>
                      </div>
                    )}

                    {/* Bulk Quantity Pricing Tiers */}
                    <div className="pt-3 border-t border-border/50 space-y-2">
                      <div className="flex items-center justify-between">
                        <div>
                          <span className="text-[11px] font-bold text-foreground block">Bulk Quantity Pricing Tiers (Optional)</span>
                          <span className="text-[10px] text-muted-foreground">Auto-discount when cart qty reaches threshold (protected by cost guard)</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setForm(f => ({
                            ...f,
                            bulk_pricing_tiers: [...(f.bulk_pricing_tiers || []), { min_qty: '5', price: '', unit_type: 'retail' }]
                          }))}
                          className="px-2.5 py-1 rounded-lg bg-primary/10 text-primary text-[11px] font-bold hover:bg-primary/20 transition-colors"
                        >
                          + Add Tier
                        </button>
                      </div>

                      {(form.bulk_pricing_tiers || []).map((tier, tIdx) => {
                        const factor = tier.unit_type === 'wholesale' && form.wholesale_unit.trim()
                          ? Math.max(0.001, Number(form.conversion_factor) || 1)
                          : 1;
                        const minCost = (Number(form.cost_price) || 0) * factor;
                        const belowCost = tier.price !== '' && Number(tier.price) < minCost;
                        return (
                          <div key={tIdx} className="grid grid-cols-12 gap-2 items-center bg-background/80 p-2 rounded-xl border border-border/60">
                            <div className="col-span-3">
                              <input
                                type="number"
                                min="1"
                                step="any"
                                value={tier.min_qty}
                                onChange={e => setForm(f => ({
                                  ...f,
                                  bulk_pricing_tiers: f.bulk_pricing_tiers.map((x, idx) => idx === tIdx ? { ...x, min_qty: e.target.value } : x)
                                }))}
                                placeholder="Min Qty"
                                className="w-full px-2 h-8 rounded-lg border border-input bg-background text-xs font-semibold"
                              />
                            </div>
                            <div className="col-span-4">
                              <select
                                value={tier.unit_type}
                                onChange={e => setForm(f => ({
                                  ...f,
                                  bulk_pricing_tiers: f.bulk_pricing_tiers.map((x, idx) => idx === tIdx ? { ...x, unit_type: e.target.value === 'wholesale' ? 'wholesale' : 'retail' } : x)
                                }))}
                                className="w-full px-2 h-8 rounded-lg border border-input bg-background text-xs font-semibold"
                              >
                                <option value="retail">Retail ({form.base_unit || 'Piece'})</option>
                                {form.wholesale_unit.trim() && (
                                  <option value="wholesale">Wholesale ({form.wholesale_unit})</option>
                                )}
                              </select>
                            </div>
                            <div className="col-span-4">
                              <input
                                type="number"
                                step="0.01"
                                min="0"
                                value={tier.price}
                                onChange={e => setForm(f => ({
                                  ...f,
                                  bulk_pricing_tiers: f.bulk_pricing_tiers.map((x, idx) => idx === tIdx ? { ...x, price: e.target.value } : x)
                                }))}
                                placeholder={`Tier Price${minCost > 0 ? ` (≥${minCost.toFixed(2)})` : ''}`}
                                className={`w-full px-2 h-8 rounded-lg border bg-background text-xs font-semibold ${belowCost ? 'border-destructive text-destructive' : 'border-input'}`}
                              />
                            </div>
                            <div className="col-span-1 flex justify-end">
                              <button
                                type="button"
                                onClick={() => setForm(f => ({
                                  ...f,
                                  bulk_pricing_tiers: f.bulk_pricing_tiers.filter((_, idx) => idx !== tIdx)
                                }))}
                                className="p-1 text-destructive hover:bg-destructive/10 rounded-lg"
                                title="Remove tier"
                              >
                                <X size={14} />
                              </button>
                            </div>
                            {belowCost && (
                              <div className="col-span-12 text-[10px] font-semibold text-destructive">
                                Warning: Tier price is below unit cost ({formatCurrency(minCost)}). Checkout will block unless overridden.
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {tab === 'product' && (
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-muted-foreground  capitalize tracking-wider mb-2">
                        {isGroceryMode ? `Stock Quantity (in ${form.base_unit || 'Base Unit'})` : 'Initial Quantity'} <span className="text-destructive">*</span>
                      </label>
                      <input
                        type="number"
                        step={isGroceryMode && form.allow_decimal_qty ? "0.001" : "1"}
                        value={form.quantity}
                        onChange={e => setForm(f => ({ ...f, quantity: e.target.value }))}
                        placeholder="0"
                        className="w-full px-4 py-2 h-11 rounded-xl border border-input bg-background text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary shadow-sm transition-all"
                        required
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-muted-foreground  capitalize tracking-wider mb-2">
                        Low Stock Alert {isGroceryMode && form.base_unit ? `(${form.base_unit})` : ''}
                      </label>
                      <input
                        type="number"
                        step={isGroceryMode && form.allow_decimal_qty ? "0.001" : "1"}
                        value={form.low_stock_threshold}
                        onChange={e => setForm(f => ({ ...f, low_stock_threshold: e.target.value }))}
                        placeholder="5"
                        className="w-full px-4 py-2 h-11 rounded-xl border border-input bg-background text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary shadow-sm transition-all"
                      />
                    </div>
                  </div>
                )}

                <div className="flex gap-3 pt-6 border-t border-border mt-6">
                  <button type="button" onClick={() => { setShowForm(false); setEditingItem(null); setForm(defaultFormState); }} className="flex-1 py-3 rounded-xl bg-muted text-foreground text-sm font-bold hover:bg-accent transition-colors">Cancel</button>
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="flex-1 py-3 rounded-xl bg-primary text-primary-foreground text-sm font-bold hover:opacity-90 transition-opacity shadow-sm capitalize disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
                  >
                    {isSubmitting ? (
                      <>
                        <div className="w-4 h-4 border-2 border-primary-foreground/30 border-t-primary-foreground rounded-full animate-spin" />
                        <span>Processing...</span>
                      </>
                    ) : (
                      editingItem ? 'Save Changes' : 'Add Item'
                    )}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {showScanner && (
        <Suspense fallback={<div className="p-8 text-center text-sm text-muted-foreground">Loading scanner...</div>}>
          <BarcodeScanner
            onScan={(code) => {
              setForm(f => ({ ...f, barcode: code }));
              setShowScanner(false);
            }}
            onClose={() => setShowScanner(false)}
          />
        </Suspense>
      )}

      {/* Shelf Price & Barcode Label Generator Modal */}
      {showLabelModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-2xl bg-card rounded-2xl border border-border shadow-2xl overflow-hidden flex flex-col max-h-[85vh]">
            <div className="flex items-center justify-between px-6 py-4 border-b border-border bg-muted/10">
              <div>
                <h3 className="text-lg font-bold text-foreground">Barcode &amp; Shelf Price Tag Generator</h3>
                <p className="text-xs text-muted-foreground">Select items to print clean shelf labels with Retail &amp; Wholesale prices.</p>
              </div>
              <button type="button" onClick={() => setShowLabelModal(false)} className="w-8 h-8 rounded-full bg-background border border-border flex items-center justify-center text-muted-foreground hover:text-foreground">
                <X size={16} />
              </button>
            </div>
            <div className="p-4 overflow-y-auto space-y-2 flex-1">
              {filtered.filter(i => i.type === 'product').map(it => (
                <label key={it.id} className="flex items-center justify-between p-2.5 rounded-xl border border-border/60 hover:bg-muted/30 cursor-pointer text-xs">
                  <div className="flex items-center gap-2.5">
                    <input
                      type="checkbox"
                      checked={Boolean(selectedLabelIds[it.id])}
                      onChange={e => setSelectedLabelIds(prev => ({ ...prev, [it.id]: e.target.checked }))}
                      className="rounded border-input"
                    />
                    <div>
                      <span className="font-bold text-foreground block">{it.name}</span>
                      <span className="text-[11px] font-mono text-muted-foreground">{it.barcode || it.item_code || 'No SKU'}</span>
                    </div>
                  </div>
                  <div className="text-right">
                    <span className="font-bold text-foreground block">{formatCurrency(it.retail_price ?? it.sell_price)} / {it.base_unit || 'Piece'}</span>
                    {it.wholesale_unit && it.wholesale_price ? (
                      <span className="text-[10px] font-bold text-primary">{formatCurrency(it.wholesale_price)} / {it.wholesale_unit}</span>
                    ) : null}
                  </div>
                </label>
              ))}
            </div>
            <div className="px-6 py-4 border-t border-border bg-muted/10 flex justify-end gap-2">
              <button type="button" onClick={() => setShowLabelModal(false)} className="px-4 py-2 rounded-xl bg-muted text-foreground text-xs font-bold">
                Close
              </button>
              <button
                type="button"
                onClick={() => {
                  const chosen = filtered.filter(i => i.type === 'product' && selectedLabelIds[i.id]);
                  if (chosen.length === 0) {
                    toast.error('Select at least one item to print labels');
                    return;
                  }
                  const labelsHtml = chosen.map(it => `
                    <div class="label-card">
                      <div class="store">${currentStore?.store_name || (currentStore as any)?.name || ''}</div>
                      <div class="name">${it.name}</div>
                      <div class="code">${it.barcode || it.item_code || ''}</div>
                      <div class="price">${formatCurrency(it.retail_price ?? it.sell_price)} <span>/ ${it.base_unit || 'Piece'}</span></div>
                      ${it.wholesale_unit && it.wholesale_price ? `<div class="ws">Wholesale: ${formatCurrency(it.wholesale_price)} / ${it.wholesale_unit}</div>` : ''}
                    </div>`).join('');
                  const win = window.open('', '_blank', 'width=900,height=700');
                  if (!win) return toast.error('Allow popups to print shelf labels');
                  win.document.open();
                  win.document.write(`<!doctype html><html><head><title>Shelf Labels</title>
                    <style>
                      body { font-family: system-ui, sans-serif; padding: 16px; margin: 0; }
                      .grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; }
                      .label-card { border: 1px dashed #374151; padding: 10px; border-radius: 6px; break-inside: avoid; }
                      .store { font-size: 9px; text-transform: uppercase; color: #6b7280; font-weight: 700; }
                      .name { font-size: 13px; font-weight: 800; margin: 3px 0; color: #111827; }
                      .code { font-family: monospace; font-size: 11px; letter-spacing: 0.08em; color: #374151; margin-bottom: 6px; }
                      .price { font-size: 17px; font-weight: 900; color: #111827; }
                      .price span { font-size: 11px; font-weight: 600; color: #4b5563; }
                      .ws { font-size: 10px; font-weight: 700; color: #1d4ed8; margin-top: 3px; }
                      @media print { body { padding: 6px; } }
                    </style>
                  </head><body><div class="grid">${labelsHtml}</div><div style="margin-top:16px;text-align:center;font-size:10px;color:#6b7280;">Powered by Maaldhis</div><script>window.onload=function(){window.print();};</script></body></html>`);
                  win.document.close();
                }}
                className="px-5 py-2 rounded-xl bg-primary text-primary-foreground text-xs font-bold flex items-center gap-1.5 shadow-sm"
              >
                <Printer size={14} /> Print Labels
              </button>
            </div>
          </div>
        </div>
      )}

      <AlertDialog open={!!deleteTarget} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <AlertDialogContent className="rounded-2xl">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-xl">Delete Item</AlertDialogTitle>
            <AlertDialogDescription className="text-base">
              Are you sure you want to delete <span className="font-semibold text-foreground">"{deleteTarget?.name}"</span>? This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="mt-6">
            <AlertDialogCancel className="rounded-xl h-11 font-bold">Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => { deleteItem(deleteTarget?.id); setDeleteTarget(null); }} className="bg-destructive text-destructive-foreground rounded-xl h-11 font-bold">Yes, Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
