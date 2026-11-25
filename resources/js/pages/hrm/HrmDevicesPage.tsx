import React, { useState, useEffect, useCallback } from 'react';
import { Head, router } from '@inertiajs/react';
import {
  Cpu, Plus, Edit2, Trash2, RefreshCw, X, Copy, Upload, KeyRound, Activity,
  Wifi, Fingerprint, ExternalLink, Terminal, UploadCloud, Download
} from 'lucide-react';
import { toast } from 'sonner';
import PageHeader from '@/components/PageHeader';
import { useApp } from '@/context/AppContext';
import axios from 'axios';

interface BiometricDevice {
  id: string;
  device_name: string;
  serial_number: string | null;
  brand_or_model: string | null;
  location: string | null;
  connection_type: 'push_api' | 'webhook' | 'sync_import';
  api_token_or_key: string;
  push_url?: string | null;
  ip_address: string | null;
  port: number | null;
  is_active?: boolean;
  status?: 'online' | 'offline' | 'inactive';
  last_seen_at: string | null;
  last_sync_at: string | null;
  synced_users_count?: number;
  pending_users_count?: number;
  failed_users_count?: number;
}

interface UserSyncLog {
  id: string;
  action: 'upsert' | 'delete';
  status: 'pending' | 'synced' | 'failed';
  attempts: number;
  response_message: string | null;
  updated_at: string;
  synced_at: string | null;
  employee?: { id: string; employee_code: string; full_name: string; biometric_user_id: string | null };
  device?: { id: string; device_name: string; brand_or_model: string | null };
}

interface EmployeeSummary {
  id: string;
  employee_code: string;
  full_name: string;
  biometric_user_id: string | null;
}

interface RecentPunch {
  id: string;
  biometric_user_id: string;
  punch_time: string;
  punch_type: string;
  verify_mode: string | null;
  employee?: { id: string; full_name: string; employee_code: string };
  device?: { id: string; device_name: string };
}

export default function HrmDevicesPage() {
  const { currentStore } = useApp();
  const storeId = currentStore?.id || '';

  const [loading, setLoading] = useState(true);
  const [devices, setDevices] = useState<BiometricDevice[]>([]);
  const [employees, setEmployees] = useState<EmployeeSummary[]>([]);
  const [recentPunches, setRecentPunches] = useState<RecentPunch[]>([]);
  const [recentUserSyncs, setRecentUserSyncs] = useState<UserSyncLog[]>([]);
  const [pushingDeviceId, setPushingDeviceId] = useState<string | null>(null);

  // Device Modal
  const [showDeviceModal, setShowDeviceModal] = useState(false);
  const [editingDevice, setEditingDevice] = useState<BiometricDevice | null>(null);
  const [saving, setSaving] = useState(false);
  const [deviceForm, setDeviceForm] = useState({
    device_name: '',
    serial_number: '',
    brand_or_model: 'ZKTeco',
    location: 'Main Entrance',
    connection_type: 'push_api' as 'push_api' | 'webhook' | 'sync_import',
    push_url: '',
    ip_address: '',
    port: '4370',
    is_active: true,
  });

  // Batch Import Modal
  const [showBatchModal, setShowBatchModal] = useState(false);
  const [batchDeviceId, setBatchDeviceId] = useState('');
  const [rawLogsText, setRawLogsText] = useState('');

  const fetchData = useCallback(async () => {
    if (!storeId) return;
    setLoading(true);
    try {
      const res = await axios.get(`/api/hrm/overview?store_id=${storeId}`);
      setDevices(res.data.devices || []);
      setEmployees(res.data.employees || []);
      setRecentPunches(res.data.recent_punches || []);
      setRecentUserSyncs(res.data.recent_user_syncs || []);
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Failed to load biometric devices.');
    } finally {
      setLoading(false);
    }
  }, [storeId]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const isDeviceOnline = (dev: BiometricDevice) =>
    dev.is_active !== false && dev.status !== 'inactive' && dev.status !== 'offline';

  const openDeviceModal = (device?: BiometricDevice) => {
    if (device) {
      setEditingDevice(device);
      setDeviceForm({
        device_name: device.device_name,
        serial_number: device.serial_number || '',
        brand_or_model: device.brand_or_model || 'ZKTeco',
        location: device.location || '',
        connection_type: device.connection_type,
        push_url: device.push_url || '',
        ip_address: device.ip_address || '',
        port: device.port ? String(device.port) : '4370',
        is_active: isDeviceOnline(device),
      });
    } else {
      setEditingDevice(null);
      setDeviceForm({
        device_name: '',
        serial_number: '',
        brand_or_model: 'ZKTeco',
        location: 'Main Entrance',
        connection_type: 'push_api',
        push_url: '',
        ip_address: '',
        port: '4370',
        is_active: true,
      });
    }
    setShowDeviceModal(true);
  };

  const handleSaveDevice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!storeId) return;
    setSaving(true);
    try {
      const payload = {
        store_id: storeId,
        ...deviceForm,
        status: deviceForm.is_active ? 'online' : 'inactive',
        port: deviceForm.port ? Number(deviceForm.port) : null,
      };
      if (editingDevice) {
        await axios.put(`/api/hrm/devices/${editingDevice.id}`, payload);
        toast.success('Biometric device updated.');
      } else {
        await axios.post('/api/hrm/devices', payload);
        toast.success('Biometric device registered with API token.');
      }
      setShowDeviceModal(false);
      fetchData();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Failed to save biometric device.');
    } finally {
      setSaving(false);
    }
  };

  const handleRegenerateToken = async (device: BiometricDevice) => {
    if (!confirm(`Regenerate API token for "${device.device_name}"? You will need to update the token on your connector.`)) return;
    try {
      await axios.put(`/api/hrm/devices/${device.id}`, {
        store_id: storeId,
        device_name: device.device_name,
        regenerate_token: true,
      });
      toast.success('New API token generated.');
      fetchData();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Failed to regenerate token.');
    }
  };

  const handleDeleteDevice = async (device: BiometricDevice) => {
    if (!confirm(`Delete biometric device "${device.device_name}"?`)) return;
    try {
      await axios.delete(`/api/hrm/devices/${device.id}?store_id=${storeId}`);
      toast.success('Biometric device removed.');
      fetchData();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Failed to delete device.');
    }
  };

  const handlePushAllEmployees = async (device: BiometricDevice) => {
    if (!storeId) return;
    setPushingDeviceId(device.id);
    try {
      const res = await axios.post(`/api/hrm/devices/${device.id}/push-employees`, {
        store_id: storeId,
        mode: 'all',
      });
      toast.success(res.data.message || `Uploaded employees to ${device.device_name}`);
      fetchData();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Failed to upload employees to device.');
    } finally {
      setPushingDeviceId(null);
    }
  };

  const handleExportUsers = (device: BiometricDevice) => {
    if (!storeId) return;
    window.open(`/api/hrm/devices/${device.id}/export-users?store_id=${encodeURIComponent(storeId)}`, '_blank');
  };

  const handleTestLivePush = async (device: BiometricDevice) => {
    const firstEmp = employees[0];
    if (!firstEmp) {
      toast.error('Please add at least one employee first to test a biometric push.');
      return;
    }
    try {
      const nowStr = new Date().toISOString().slice(0, 19).replace('T', ' ');
      const res = await axios.post('/api/biometric/v1/push', {
        api_token: device.api_token_or_key,
        user_id: firstEmp.biometric_user_id || firstEmp.employee_code,
        timestamp: nowStr,
        punch_type: 'auto',
        verify_mode: 'fingerprint',
      });
      toast.success(`Test push verified! Matched ${firstEmp.full_name} (${res.data.processed ?? 1} log processed).`);
      fetchData();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Live push test failed.');
    }
  };

  const handleBatchImport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!storeId || !rawLogsText.trim()) return;
    setSaving(true);
    try {
      const res = await axios.post('/api/hrm/attendance/batch-import', {
        store_id: storeId,
        device_id: batchDeviceId || null,
        raw_attlog: rawLogsText,
      });
      const stats = res.data.result || res.data;
      toast.success(`Imported ${stats.processed ?? 0} punches (${stats.created ?? 0} new, ${stats.duplicates_skipped ?? 0} duplicates skipped).`);
      setShowBatchModal(false);
      setRawLogsText('');
      fetchData();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Failed to import logs.');
    } finally {
      setSaving(false);
    }
  };

  const copyToClipboard = (text: string, label: string) => {
    navigator.clipboard.writeText(text);
    toast.success(`${label} copied to clipboard!`);
  };

  const pushEndpointUrl = `${window.location.origin}/api/biometric/v1/push`;

  return (
    <div className="min-h-screen bg-[#F8F9FA] dark:bg-background pb-16">
      <Head title="Biometric Devices — HRM" />

      <PageHeader
        title="Universal Biometric Devices"
        rightAction={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={fetchData}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs sm:text-sm font-bold rounded-xl bg-card border border-border text-foreground hover:bg-muted shadow-sm transition"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
            <button
              type="button"
              onClick={() => setShowBatchModal(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs sm:text-sm font-bold rounded-xl bg-card border border-border text-foreground hover:bg-muted shadow-sm transition"
            >
              <Upload className="w-3.5 h-3.5 text-primary" />
              <span>Import ATTLOG / CSV</span>
            </button>
            <button
              type="button"
              onClick={() => openDeviceModal()}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs sm:text-sm font-bold rounded-xl bg-primary text-primary-foreground shadow-md hover:opacity-95 transition"
            >
              <Plus className="w-4 h-4" />
              <span>Register Device</span>
            </button>
          </div>
        }
      />

      <div className="w-full max-w-7xl mx-auto px-4 sm:px-6 md:px-8 space-y-6">
        {/* Universal Endpoint Banner */}
        <div className="bg-card border border-border rounded-2xl p-5 shadow-sm flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-2 text-xs font-black uppercase tracking-wider text-primary">
              <Terminal className="w-4 h-4" />
              Universal Push / Webhook Endpoint
            </div>
            <p className="text-xs text-muted-foreground">
              Point any biometric terminal (ZKTeco ADMS/ICLOCK, Hikvision ISAPI, Suprema, or Webhook) to this endpoint using the device's <code className="font-mono font-bold text-foreground">X-Device-Token</code> header or <code className="font-mono font-bold text-foreground">api_token</code> field.
            </p>
          </div>
          <div className="flex items-center gap-2 bg-muted/60 border border-border px-3.5 py-2 rounded-xl">
            <code className="text-xs font-mono font-bold text-foreground select-all">{pushEndpointUrl}</code>
            <button
              type="button"
              onClick={() => copyToClipboard(pushEndpointUrl, 'Push URL')}
              className="p-1.5 rounded-lg bg-card border border-border hover:bg-muted text-foreground transition"
              title="Copy Endpoint URL"
            >
              <Copy className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Registered Devices Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {devices.length === 0 ? (
            <div className="lg:col-span-2 bg-card rounded-2xl p-10 text-center border border-border shadow-sm">
              <Cpu className="w-10 h-10 text-muted-foreground/40 mx-auto mb-2" />
              <h3 className="text-sm font-black text-foreground">No Biometric Terminals Registered</h3>
              <p className="text-xs text-muted-foreground mt-1 max-w-md mx-auto">
                Register your fingerprint, face recognition, or RFID device to generate a secure token for real-time attendance sync.
              </p>
              <button
                type="button"
                onClick={() => openDeviceModal()}
                className="mt-4 inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-bold rounded-xl bg-primary text-primary-foreground shadow-md hover:opacity-95"
              >
                <Plus className="w-3.5 h-3.5" />
                Register First Device
              </button>
            </div>
          ) : (
            devices.map(dev => {
              const active = isDeviceOnline(dev);
              return (
                <div
                  key={dev.id}
                  className="bg-card rounded-2xl p-5 border border-border shadow-sm flex flex-col justify-between gap-4"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-3">
                        <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${
                          active
                            ? 'bg-emerald-500/10 text-emerald-600'
                            : 'bg-muted text-muted-foreground'
                        }`}>
                          <Wifi className="w-5 h-5" />
                        </div>
                        <div>
                          <div className="flex items-center gap-2">
                            <h3 className="text-sm font-black text-foreground">{dev.device_name}</h3>
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              active
                                ? 'bg-emerald-500/10 text-emerald-600'
                                : 'bg-muted text-muted-foreground'
                            }`}>
                              {active ? 'Online' : 'Inactive'}
                            </span>
                          </div>
                          <p className="text-xs text-muted-foreground">
                            {dev.brand_or_model || 'Generic'} • SN: <span className="font-mono">{dev.serial_number || 'N/A'}</span> • {dev.location || 'Main'}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openDeviceModal(dev)}
                          className="p-2 rounded-lg text-muted-foreground hover:text-primary hover:bg-muted"
                          title="Edit Device"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteDevice(dev)}
                          className="p-2 rounded-lg text-rose-500 hover:bg-rose-500/10"
                          title="Delete Device"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* API Token Box */}
                    <div className="mt-4 bg-muted/30 rounded-xl p-3 border border-border space-y-2">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-bold text-muted-foreground flex items-center gap-1">
                          <KeyRound className="w-3.5 h-3.5 text-primary" /> Device API Token
                        </span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => copyToClipboard(dev.api_token_or_key, 'API Token')}
                            className="text-primary hover:underline font-bold inline-flex items-center gap-1"
                          >
                            <Copy className="w-3 h-3" /> Copy Token
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRegenerateToken(dev)}
                            className="text-muted-foreground hover:text-foreground hover:underline font-bold"
                          >
                            Rotate
                          </button>
                        </div>
                      </div>
                      <div className="font-mono text-xs text-foreground truncate bg-background px-2.5 py-1.5 rounded-lg border border-border">
                        {dev.api_token_or_key}
                      </div>
                      {dev.push_url && (
                        <p className="text-[11px] text-muted-foreground truncate">
                          Push URL: <span className="font-mono text-foreground">{dev.push_url}</span>
                        </p>
                      )}
                    </div>

                    {/* Employee Sync Counters */}
                    <div className="mt-3 grid grid-cols-3 gap-2 text-center">
                      <div className="rounded-xl bg-emerald-500/10 px-2 py-1.5">
                        <p className="text-[10px] font-bold uppercase text-emerald-600">Synced</p>
                        <p className="text-sm font-black text-emerald-600 tabular-nums">{dev.synced_users_count ?? 0}</p>
                      </div>
                      <div className="rounded-xl bg-amber-500/10 px-2 py-1.5">
                        <p className="text-[10px] font-bold uppercase text-amber-600">Pending</p>
                        <p className="text-sm font-black text-amber-600 tabular-nums">{dev.pending_users_count ?? 0}</p>
                      </div>
                      <div className="rounded-xl bg-rose-500/10 px-2 py-1.5">
                        <p className="text-[10px] font-bold uppercase text-rose-600">Failed</p>
                        <p className="text-sm font-black text-rose-600 tabular-nums">{dev.failed_users_count ?? 0}</p>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-border text-xs">
                    <div className="text-muted-foreground">
                      Last Seen: <span className="font-bold text-foreground">
                        {dev.last_seen_at ? new Date(dev.last_seen_at).toLocaleString() : 'No punches yet'}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleExportUsers(dev)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-bold bg-card border border-border hover:bg-muted text-foreground transition"
                        title="Download USB-ready Users CSV"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Export Users</span>
                      </button>
                      <button
                        type="button"
                        disabled={pushingDeviceId === dev.id}
                        onClick={() => handlePushAllEmployees(dev)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-bold bg-primary text-primary-foreground hover:opacity-95 disabled:opacity-50 transition"
                      >
                        <UploadCloud className="w-3.5 h-3.5" />
                        <span>{pushingDeviceId === dev.id ? 'Uploading...' : 'Upload All Employees'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleTestLivePush(dev)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-bold bg-primary/10 hover:bg-primary/20 text-primary transition"
                      >
                        <Activity className="w-3.5 h-3.5" />
                        <span>Test Push</span>
                      </button>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Recent Employee Provisioning Sync Log */}
        <div className="bg-card rounded-2xl border border-border shadow-sm overflow-hidden">
          <div className="p-4 border-b border-border bg-muted/30 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <UploadCloud className="w-4 h-4 text-primary" />
              <h3 className="text-sm font-black text-foreground">Employee Provisioning &amp; Biometric Sync Log</h3>
            </div>
            <span className="text-xs font-bold text-muted-foreground">Latest {recentUserSyncs.length} sync entries</span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-muted/20 text-xs uppercase tracking-wider text-muted-foreground border-b border-border font-bold">
                  <th className="py-3 px-5">Employee</th>
                  <th className="py-3 px-4">PIN</th>
                  <th className="py-3 px-4">Device</th>
                  <th className="py-3 px-4">Action</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Attempts</th>
                  <th className="py-3 px-5">Response / Updated</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/70 text-xs">
                {recentUserSyncs.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-muted-foreground font-bold">
                      No employee biometric syncs queued yet. Click "Upload All Employees" on a device or add/edit an employee.
                    </td>
                  </tr>
                ) : (
                  recentUserSyncs.map(sync => (
                    <tr key={sync.id} className="hover:bg-muted/30">
                      <td className="py-3 px-5 font-bold text-foreground">
                        {sync.employee ? (
                          <button
                            type="button"
                            onClick={() => router.visit(`/hrm/employees/${sync.employee!.id}`)}
                            className="hover:text-primary inline-flex items-center gap-1"
                          >
                            {sync.employee.full_name} ({sync.employee.employee_code})
                            <ExternalLink className="w-3 h-3 opacity-60" />
                          </button>
                        ) : 'Employee'}
                      </td>
                      <td className="py-3 px-4 font-mono font-bold text-primary">
                        {sync.employee?.biometric_user_id || sync.employee?.employee_code || '—'}
                      </td>
                      <td className="py-3 px-4 text-foreground font-semibold">
                        {sync.device?.device_name || 'Device'}
                      </td>
                      <td className="py-3 px-4 uppercase font-bold text-muted-foreground">
                        {sync.action}
                      </td>
                      <td className="py-3 px-4">
                        <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase ${
                          sync.status === 'synced'
                            ? 'bg-emerald-500/10 text-emerald-600'
                            : sync.status === 'failed'
                              ? 'bg-rose-500/10 text-rose-600'
                              : 'bg-amber-500/15 text-amber-600'
                        }`}>
                          {sync.status}
                        </span>
                      </td>
                      <td className="py-3 px-4 font-mono font-bold text-foreground">{sync.attempts}</td>
                      <td className="py-3 px-5 text-muted-foreground max-w-xs truncate">
                        {sync.response_message || new Date(sync.updated_at).toLocaleString()}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Recent Biometric Punch Stream */}
        <div className="bg-card rounded-2xl border border-border shadow-sm overflow-hidden">
          <div className="p-4 border-b border-border bg-muted/30 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Fingerprint className="w-4 h-4 text-primary" />
              <h3 className="text-sm font-black text-foreground">Recent Biometric Punch Stream</h3>
            </div>
            <span className="text-xs font-bold text-muted-foreground">Latest {recentPunches.length} raw punches</span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-muted/20 text-xs uppercase tracking-wider text-muted-foreground border-b border-border font-bold">
                  <th className="py-3 px-5">Timestamp</th>
                  <th className="py-3 px-4">Biometric ID</th>
                  <th className="py-3 px-4">Matched Employee</th>
                  <th className="py-3 px-4">Device</th>
                  <th className="py-3 px-4">Verify Mode</th>
                  <th className="py-3 px-5">Punch Type</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/70 text-xs">
                {recentPunches.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-muted-foreground font-bold">
                      No raw biometric punches received yet. Click "Test Live Push" on a device or import ATTLOG lines.
                    </td>
                  </tr>
                ) : (
                  recentPunches.map(p => (
                    <tr key={p.id} className="hover:bg-muted/30">
                      <td className="py-3 px-5 font-mono font-bold text-foreground">
                        {new Date(p.punch_time).toLocaleString()}
                      </td>
                      <td className="py-3 px-4 font-mono font-black text-primary">
                        {p.biometric_user_id}
                      </td>
                      <td className="py-3 px-4">
                        {p.employee ? (
                          <button
                            type="button"
                            onClick={() => router.visit(`/hrm/employees/${p.employee!.id}`)}
                            className="font-bold text-foreground hover:text-primary inline-flex items-center gap-1"
                          >
                            {p.employee.full_name} ({p.employee.employee_code})
                            <ExternalLink className="w-3 h-3 opacity-60" />
                          </button>
                        ) : (
                          <span className="text-amber-600 font-bold">Unmatched ID</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-muted-foreground font-semibold">
                        {p.device?.device_name || 'Manual / Batch'}
                      </td>
                      <td className="py-3 px-4 capitalize text-muted-foreground">{p.verify_mode || 'fingerprint'}</td>
                      <td className="py-3 px-5">
                        <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase ${
                          p.punch_type === 'out'
                            ? 'bg-amber-500/15 text-amber-600'
                            : 'bg-emerald-500/10 text-emerald-600'
                        }`}>
                          {p.punch_type}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Register/Edit Device Modal */}
      {showDeviceModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-card rounded-2xl max-w-md w-full p-6 border border-border shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-border">
              <h3 className="text-lg font-black text-foreground">
                {editingDevice ? 'Edit Biometric Device' : 'Register Biometric Device'}
              </h3>
              <button type="button" onClick={() => setShowDeviceModal(false)} className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground hover:text-foreground">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveDevice} className="space-y-4 mt-4">
              <div>
                <label className="block text-xs font-bold text-muted-foreground mb-1">Device Name *</label>
                <input
                  type="text"
                  required
                  value={deviceForm.device_name}
                  onChange={e => setDeviceForm({ ...deviceForm, device_name: e.target.value })}
                  placeholder="Front Desk Fingerprint Terminal"
                  className="w-full px-3.5 py-2.5 text-sm font-bold rounded-xl border border-border bg-background text-foreground"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-muted-foreground mb-1">Brand / Protocol</label>
                  <select
                    value={deviceForm.brand_or_model}
                    onChange={e => setDeviceForm({ ...deviceForm, brand_or_model: e.target.value })}
                    className="w-full px-3.5 py-2.5 text-sm font-bold rounded-xl border border-border bg-background text-foreground"
                  >
                    <option value="ZKTeco">ZKTeco (ADMS / ICLOCK)</option>
                    <option value="Hikvision">Hikvision (ISAPI)</option>
                    <option value="Suprema">Suprema BioStar</option>
                    <option value="Anviz">Anviz</option>
                    <option value="Generic Webhook">Generic JSON Webhook</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-muted-foreground mb-1">Serial Number (SN)</label>
                  <input
                    type="text"
                    value={deviceForm.serial_number}
                    onChange={e => setDeviceForm({ ...deviceForm, serial_number: e.target.value })}
                    placeholder="ZK-8849201"
                    className="w-full px-3.5 py-2.5 text-sm font-mono font-bold rounded-xl border border-border bg-background text-foreground"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-muted-foreground mb-1">Location</label>
                  <input
                    type="text"
                    value={deviceForm.location}
                    onChange={e => setDeviceForm({ ...deviceForm, location: e.target.value })}
                    placeholder="Main Entrance"
                    className="w-full px-3.5 py-2.5 text-sm font-bold rounded-xl border border-border bg-background text-foreground"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-muted-foreground mb-1">Connection Type</label>
                  <select
                    value={deviceForm.connection_type}
                    onChange={e => setDeviceForm({ ...deviceForm, connection_type: e.target.value as any })}
                    className="w-full px-3.5 py-2.5 text-sm font-bold rounded-xl border border-border bg-background text-foreground"
                  >
                    <option value="push_api">Cloud Push API</option>
                    <option value="webhook">JSON Webhook</option>
                    <option value="sync_import">USB / ATTLOG Import</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-muted-foreground mb-1">
                  Device Push URL / Webhook Endpoint (Optional)
                </label>
                <input
                  type="url"
                  value={deviceForm.push_url}
                  onChange={e => setDeviceForm({ ...deviceForm, push_url: e.target.value })}
                  placeholder="https://terminal-bridge.example.com/api/users/sync"
                  className="w-full px-3.5 py-2.5 text-xs font-mono rounded-xl border border-border bg-background text-foreground"
                />
                <p className="text-[11px] text-muted-foreground mt-1">
                  Leave blank for ZKTeco ADMS polling (<code className="font-mono">/api/iclock/getrequest</code>) or offline USB export.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-muted-foreground mb-1">Local IP (Optional)</label>
                  <input
                    type="text"
                    value={deviceForm.ip_address}
                    onChange={e => setDeviceForm({ ...deviceForm, ip_address: e.target.value })}
                    placeholder="192.168.1.201"
                    className="w-full px-3.5 py-2.5 text-sm font-mono rounded-xl border border-border bg-background text-foreground"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-muted-foreground mb-1">Port</label>
                  <input
                    type="number"
                    value={deviceForm.port}
                    onChange={e => setDeviceForm({ ...deviceForm, port: e.target.value })}
                    placeholder="4370"
                    className="w-full px-3.5 py-2.5 text-sm font-mono rounded-xl border border-border bg-background text-foreground"
                  />
                </div>
              </div>

              <label className="flex items-center gap-2 text-xs font-bold text-foreground pt-1">
                <input
                  type="checkbox"
                  checked={deviceForm.is_active}
                  onChange={e => setDeviceForm({ ...deviceForm, is_active: e.target.checked })}
                  className="rounded border-border text-primary focus:ring-primary"
                />
                Device is active and allowed to push attendance punches
              </label>

              <div className="flex justify-end gap-2 pt-3 border-t border-border">
                <button
                  type="button"
                  onClick={() => setShowDeviceModal(false)}
                  className="px-4 py-2.5 text-sm font-bold rounded-xl border border-border text-foreground hover:bg-muted"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2.5 text-sm font-bold rounded-xl bg-primary text-primary-foreground shadow-md hover:opacity-95 disabled:opacity-50"
                >
                  {saving ? 'Saving...' : editingDevice ? 'Update Device' : 'Register Device'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Batch Import ATTLOG / CSV Modal */}
      {showBatchModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-card rounded-2xl max-w-lg w-full p-6 border border-border shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-border">
              <h3 className="text-lg font-black text-foreground">Batch Import Biometric Logs (ATTLOG / CSV)</h3>
              <button type="button" onClick={() => setShowBatchModal(false)} className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground hover:text-foreground">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleBatchImport} className="space-y-4 mt-4">
              <div>
                <label className="block text-xs font-bold text-muted-foreground mb-1">Source Device (Optional)</label>
                <select
                  value={batchDeviceId}
                  onChange={e => setBatchDeviceId(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm font-bold rounded-xl border border-border bg-background text-foreground"
                >
                  <option value="">General / USB Export</option>
                  {devices.map(d => (
                    <option key={d.id} value={d.id}>{d.device_name}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-muted-foreground mb-1">
                  Paste ATTLOG / CSV Lines (Format: <code className="text-primary font-mono">USER_ID, YYYY-MM-DD HH:MM:SS, [TYPE]</code>)
                </label>
                <textarea
                  rows={6}
                  required
                  value={rawLogsText}
                  onChange={e => setRawLogsText(e.target.value)}
                  placeholder={`101, 2026-11-24 07:52:10, check_in\n101, 2026-11-24 17:04:22, check_out`}
                  className="w-full px-3.5 py-2.5 text-xs font-mono rounded-xl border border-border bg-background text-foreground"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-border">
                <button
                  type="button"
                  onClick={() => setShowBatchModal(false)}
                  className="px-4 py-2.5 text-sm font-bold rounded-xl border border-border text-foreground hover:bg-muted"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2.5 text-sm font-bold rounded-xl bg-primary text-primary-foreground shadow-md hover:opacity-95 disabled:opacity-50"
                >
                  {saving ? 'Importing...' : 'Process & Sync Punches'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
