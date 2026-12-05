import React, { useEffect, useState } from 'react';
import {
  BarChart,
  Bar,
  CartesianGrid,
  Legend,
  LineChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  BarChart3,
  CheckCircle2,
  IndianRupee,
  Package,
  Plus,
  Repeat,
  Settings as SettingsIcon,
  Truck,
  Users as UsersIcon,
} from 'lucide-react';
import { chakraApi, formatInr } from '../../api/client';
import type { AnalyticsPayload, BusinessCargoItem, DashboardPayload, ShipmentItem } from '../../types/chakra';
import { KpiCard } from '../../components/KpiCard';
import { StatusBadge } from '../../components/StatusBadge';

export const AdminShipmentsPage: React.FC<{
  dashboard: DashboardPayload;
  onRefresh: () => Promise<void>;
}> = ({ dashboard }) => {
  const [showHistorical, setShowHistorical] = useState(false);
  const [rows, setRows] = useState<ShipmentItem[]>(dashboard.pooling_rows);

  useEffect(() => {
    if (!showHistorical) {
      setRows(dashboard.pooling_rows);
    } else {
      chakraApi
        .listShipments(undefined, true)
        .then(setRows)
        .catch(() => setRows(dashboard.pooling_rows));
    }
  }, [showHistorical, dashboard.pooling_rows]);

  return (
    <div className="space-y-4">
      <div className="bg-white border border-[#E2E8E2] rounded-lg p-4 shadow-card flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-[#26332D] flex items-center gap-2">
            <Package className="w-4 h-4 text-[#176B40]" />
            <span>Farmer Shipments Ledger</span>
          </h2>
          <p className="text-xs text-[#647067] mt-0.5">
            All agricultural produce bookings, pooling allocations, and savings status
          </p>
        </div>
        <label className="inline-flex items-center gap-2 text-xs font-medium text-[#26332D] cursor-pointer">
          <input
            type="checkbox"
            checked={showHistorical}
            onChange={(e) => setShowHistorical(e.target.checked)}
            className="accent-[#176B40] w-4 h-4 rounded"
          />
          <span>Include historical completed trips (Jul–Nov)</span>
        </label>
      </div>

      <div className="bg-white border border-[#E2E8E2] rounded-lg shadow-card overflow-hidden">
        <div tabIndex={0} role="region" aria-label="Shipments table" className="chakra-table-region">
          <table className="w-full text-sm text-left border-collapse">
            <thead className="bg-[#F5F7F4] text-xs uppercase text-[#647067] border-b border-[#E2E8E2]">
              <tr>
                <th scope="col" className="py-2.5 px-4">Farmer</th>
                <th scope="col" className="py-2.5 px-3">Crop</th>
                <th scope="col" className="py-2.5 px-3">Route</th>
                <th scope="col" className="py-2.5 px-3">Pickup Date</th>
                <th scope="col" className="py-2.5 px-3 text-right">Qty</th>
                <th scope="col" className="py-2.5 px-3">Trip / Vehicle</th>
                <th scope="col" className="py-2.5 px-3 text-right">CHAKRA Cost</th>
                <th scope="col" className="py-2.5 px-3 text-right">Savings</th>
                <th scope="col" className="py-2.5 px-4">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EEF2EE]">
              {rows.map((s) => (
                <tr key={s.id} className="hover:bg-[#F5F7F4]/60">
                  <td className="py-2.5 px-4 font-medium text-[#26332D]">{s.farmer_name}</td>
                  <td className="py-2.5 px-3">{s.crop_type}</td>
                  <td className="py-2.5 px-3 text-xs text-[#647067]">
                    {s.pickup_location} → {s.destination_mandi}
                  </td>
                  <td className="py-2.5 px-3 text-xs tabular-nums">{s.pickup_date}</td>
                  <td className="py-2.5 px-3 text-right tabular-nums font-medium">{s.quantity_kg} kg</td>
                  <td className="py-2.5 px-3 text-xs">
                    {s.vehicle_registration ? (
                      <span className="font-medium text-[#103D2B]">
                        {s.vehicle_registration} ({s.trip_code})
                      </span>
                    ) : (
                      <span className="text-[#647067]">Awaiting pooling</span>
                    )}
                  </td>
                  <td className="py-2.5 px-3 text-right tabular-nums font-semibold text-[#176B40]">
                    {s.chakra_cost > 0 ? formatInr(s.chakra_cost) : '—'}
                  </td>
                  <td className="py-2.5 px-3 text-right tabular-nums text-[#258A4B]">
                    {s.savings_amount > 0 ? formatInr(s.savings_amount) : '—'}
                  </td>
                  <td className="py-2.5 px-4">
                    <StatusBadge status={s.status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

export const AdminVehiclesPage: React.FC<{
  dashboard: DashboardPayload;
  onRefresh: () => Promise<void>;
  notify: (kind: 'success' | 'error', title: string, detail?: string) => void;
}> = ({ dashboard, onRefresh, notify }) => {
  const [form, setForm] = useState({
    transporter_name: 'Murugan Logistics',
    registration: '',
    vehicle_type: 'Mini truck',
    capacity_kg: '1000',
    current_location: 'Village A',
    rate_per_km: '18',
  });
  const [saving, setSaving] = useState(false);

  const toggleAvailability = async (id: number, current: boolean) => {
    try {
      await chakraApi.updateVehicle(id, { is_available: !current });
      await onRefresh();
      notify('success', 'Vehicle Availability Updated');
    } catch (err: any) {
      notify('error', 'Failed to update vehicle', err.message);
    }
  };

  const handleAddVehicle = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await chakraApi.createVehicle({
        transporter_name: form.transporter_name,
        registration: form.registration,
        vehicle_type: form.vehicle_type,
        capacity_kg: Number(form.capacity_kg),
        current_location: form.current_location,
        rate_per_km: Number(form.rate_per_km),
      });
      setForm({ ...form, registration: '' });
      await onRefresh();
      notify('success', 'Vehicle Added', `${form.registration.toUpperCase()} added to fleet.`);
    } catch (err: any) {
      notify('error', 'Could not add vehicle', err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
      <div className="xl:col-span-8 bg-white border border-[#E2E8E2] rounded-lg shadow-card overflow-hidden">
        <div className="px-4 py-3 border-b border-[#E2E8E2] flex items-center justify-between">
          <h2 className="text-sm font-semibold text-[#26332D] flex items-center gap-2">
            <Truck className="w-4 h-4 text-[#176B40]" />
            <span>Registered Rural Fleet</span>
          </h2>
          <span className="text-xs text-[#647067]">{dashboard.vehicles.length} vehicles</span>
        </div>
        <div tabIndex={0} role="region" aria-label="Fleet vehicles table" className="chakra-table-region">
          <table className="w-full text-sm text-left border-collapse">
            <thead className="bg-[#F5F7F4] text-xs uppercase text-[#647067] border-b border-[#E2E8E2]">
              <tr>
                <th scope="col" className="py-2.5 px-4">Registration</th>
                <th scope="col" className="py-2.5 px-3">Type</th>
                <th scope="col" className="py-2.5 px-3">Transporter</th>
                <th scope="col" className="py-2.5 px-3 text-right">Capacity</th>
                <th scope="col" className="py-2.5 px-3">Location</th>
                <th scope="col" className="py-2.5 px-3 text-right">Rate</th>
                <th scope="col" className="py-2.5 px-3">Status</th>
                <th scope="col" className="py-2.5 px-4">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EEF2EE]">
              {dashboard.vehicles.map((v) => (
                <tr key={v.id} className="hover:bg-[#F5F7F4]/60">
                  <td className="py-2.5 px-4 font-semibold text-[#103D2B] whitespace-nowrap">{v.registration}</td>
                  <td className="py-2.5 px-3 whitespace-nowrap">{v.vehicle_type}</td>
                  <td className="py-2.5 px-3 text-xs text-[#647067]">{v.transporter_name}</td>
                  <td className="py-2.5 px-3 text-right tabular-nums">{v.capacity_kg} kg</td>
                  <td className="py-2.5 px-3 text-xs">{v.current_location}</td>
                  <td className="py-2.5 px-3 text-right tabular-nums">₹{v.rate_per_km}/km</td>
                  <td className="py-2.5 px-3">
                    <StatusBadge status={v.is_busy ? 'assigned' : v.is_available ? 'available' : 'unavailable'} />
                  </td>
                  <td className="py-2.5 px-4">
                    <button
                      type="button"
                      onClick={() => toggleAvailability(v.id, v.is_available)}
                      className="text-xs font-semibold text-[#176B40] hover:underline"
                    >
                      {v.is_available ? 'Mark Unavailable' : 'Restore Available'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <form
        onSubmit={handleAddVehicle}
        className="xl:col-span-4 bg-white border border-[#E2E8E2] rounded-lg shadow-card p-4 space-y-3"
      >
        <h3 className="text-sm font-semibold text-[#26332D] flex items-center gap-2">
          <Plus className="w-4 h-4 text-[#176B40]" />
          <span>Register Fleet Vehicle</span>
        </h3>
        <div>
          <label htmlFor="adm-v-owner" className="block text-xs font-medium text-[#26332D] mb-1">
            Transporter Name
          </label>
          <input
            id="adm-v-owner"
            className="chakra-input"
            required
            value={form.transporter_name}
            onChange={(e) => setForm({ ...form, transporter_name: e.target.value })}
          />
        </div>
        <div>
          <label htmlFor="adm-v-reg" className="block text-xs font-medium text-[#26332D] mb-1">
            Registration Number
          </label>
          <input
            id="adm-v-reg"
            className="chakra-input"
            placeholder="TN 37 XY 2040"
            required
            value={form.registration}
            onChange={(e) => setForm({ ...form, registration: e.target.value })}
          />
        </div>
        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <label htmlFor="adm-v-type" className="block text-xs font-medium text-[#26332D] mb-1">
              Vehicle Type
            </label>
            <select
              id="adm-v-type"
              className="chakra-input"
              value={form.vehicle_type}
              onChange={(e) => setForm({ ...form, vehicle_type: e.target.value })}
            >
              <option>Mini truck</option>
              <option>Tempo</option>
              <option>Pickup van</option>
              <option>Tractor-trailer</option>
            </select>
          </div>
          <div>
            <label htmlFor="adm-v-cap" className="block text-xs font-medium text-[#26332D] mb-1">
              Capacity (kg)
            </label>
            <input
              id="adm-v-cap"
              type="number"
              min="100"
              max="20000"
              className="chakra-input"
              required
              value={form.capacity_kg}
              onChange={(e) => setForm({ ...form, capacity_kg: e.target.value })}
            />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <label htmlFor="adm-v-loc" className="block text-xs font-medium text-[#26332D] mb-1">
              Stationed Location
            </label>
            <select
              id="adm-v-loc"
              className="chakra-input"
              value={form.current_location}
              onChange={(e) => setForm({ ...form, current_location: e.target.value })}
            >
              {dashboard.locations.map((loc) => (
                <option key={loc.id} value={loc.name}>
                  {loc.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="adm-v-rate" className="block text-xs font-medium text-[#26332D] mb-1">
              Rate (₹/km)
            </label>
            <input
              id="adm-v-rate"
              type="number"
              min="5"
              max="100"
              className="chakra-input"
              required
              value={form.rate_per_km}
              onChange={(e) => setForm({ ...form, rate_per_km: e.target.value })}
            />
          </div>
        </div>
        <button
          type="submit"
          disabled={saving}
          className="w-full py-2.5 px-4 rounded-lg bg-[#176B40] hover:bg-[#125633] text-white text-sm font-semibold disabled:opacity-50"
        >
          {saving ? 'Adding…' : 'Add Vehicle'}
        </button>
      </form>
    </div>
  );
};

export const AdminReturnCargoPage: React.FC = () => {
  const [cargos, setCargos] = useState<BusinessCargoItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = () => {
    setLoading(true);
    setError('');
    chakraApi
      .listBusinessCargo()
      .then((rows) => setCargos(Array.isArray(rows) ? rows : []))
      .catch((err: any) => setError(err?.message || 'Failed to load return cargo requests.'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, []);

  return (
    <div className="bg-white border border-[#E2E8E2] rounded-lg shadow-card overflow-hidden">
      <div className="px-4 py-3 border-b border-[#E2E8E2] flex items-center justify-between">
        <div>
          <h2 className="text-sm font-semibold text-[#26332D] flex items-center gap-2">
            <Repeat className="w-4 h-4 text-[#176B40]" />
            <span>Return Cargo Backhaul Requests</span>
          </h2>
          <p className="text-xs text-[#647067] mt-0.5">
            Rural business inbound supply orders paired with returning mandi vehicles
          </p>
        </div>
        <span className="text-xs text-[#647067]">{cargos.length} active requests</span>
      </div>
      {error ? (
        <div className="p-5 flex items-center justify-between gap-3 bg-[#FDECEC] text-xs text-[#7F1D1D]">
          <span>{error}</span>
          <button type="button" onClick={load} className="px-3 py-1 rounded bg-white border border-[#F5BDBD] font-semibold">
            Retry
          </button>
        </div>
      ) : loading ? (
        <div className="p-6 text-sm text-[#647067]">Loading return cargo requests…</div>
      ) : cargos.length === 0 ? (
        <div className="p-6 text-sm text-[#647067]">No return cargo requests currently queued.</div>
      ) : (
      <div tabIndex={0} role="region" aria-label="Return cargo table" className="chakra-table-region">
        <table className="w-full text-sm text-left border-collapse">
          <thead className="bg-[#F5F7F4] text-xs uppercase text-[#647067] border-b border-[#E2E8E2]">
            <tr>
              <th scope="col" className="py-2.5 px-4">Business</th>
              <th scope="col" className="py-2.5 px-3">Cargo</th>
              <th scope="col" className="py-2.5 px-3 text-right">Weight</th>
              <th scope="col" className="py-2.5 px-3">Route</th>
              <th scope="col" className="py-2.5 px-3">Vehicle</th>
              <th scope="col" className="py-2.5 px-3 text-right">Backhaul Charge</th>
              <th scope="col" className="py-2.5 px-3 text-right">Savings</th>
              <th scope="col" className="py-2.5 px-4">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#EEF2EE]">
            {cargos.map((c) => (
              <tr key={c.id} className="hover:bg-[#F5F7F4]/60">
                <td className="py-2.5 px-4 font-medium text-[#26332D]">{c.business_name}</td>
                <td className="py-2.5 px-3">{c.cargo_type}</td>
                <td className="py-2.5 px-3 text-right tabular-nums">{c.quantity_kg} kg</td>
                <td className="py-2.5 px-3 text-xs text-[#647067]">
                  {c.pickup_location} → {c.delivery_location}
                </td>
                <td className="py-2.5 px-3 text-xs font-medium text-[#103D2B]">
                  {c.vehicle_registration || 'Pending match'}
                </td>
                <td className="py-2.5 px-3 text-right tabular-nums font-semibold text-[#176B40]">
                  {c.chakra_charge > 0 ? formatInr(c.chakra_charge) : '—'}
                </td>
                <td className="py-2.5 px-3 text-right tabular-nums text-[#258A4B]">
                  {c.savings_amount > 0 ? formatInr(c.savings_amount) : '—'}
                </td>
                <td className="py-2.5 px-4">
                  <StatusBadge status={c.status} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      )}
    </div>
  );
};

export const AdminAnalyticsPage: React.FC = () => {
  const [analytics, setAnalytics] = useState<AnalyticsPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadAnalytics = () => {
    setLoading(true);
    setError('');
    chakraApi
      .getAnalytics()
      .then(setAnalytics)
      .catch((err: any) => setError(err?.message || 'Failed to load analytics data.'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadAnalytics();
  }, []);

  if (loading) {
    return <div className="p-6 text-sm text-[#647067]">Loading analytics from database…</div>;
  }

  if (error || !analytics) {
    return (
      <div className="bg-white border border-[#DC5555] rounded-lg p-5 shadow-card space-y-2.5 max-w-lg">
        <p className="text-sm font-semibold text-[#DC5555]">Analytics Unavailable</p>
        <p className="text-xs text-[#26332D]">{error || 'Unable to retrieve analytics metrics.'}</p>
        <button
          type="button"
          onClick={loadAnalytics}
          className="px-3.5 py-1.5 rounded-lg bg-[#176B40] text-white text-xs font-semibold"
        >
          Retry
        </button>
      </div>
    );
  }

  const { summary, monthly_series, vehicle_utilisation } = analytics;

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <KpiCard
          title="Cumulative Farmer Savings"
          value={formatInr(summary.total_farmer_savings)}
          subtitle={`${summary.pooled_shipments_count} pooled shipments in DB`}
          icon={IndianRupee}
          highlight
        />
        <KpiCard
          title="Transporter Earnings"
          value={formatInr(summary.total_transporter_earnings)}
          subtitle={`${summary.completed_trips_count} completed · ${summary.total_valid_trips} total trips`}
          icon={Truck}
          highlight
        />
        <KpiCard
          title="Total Cargo Transported"
          value={`${summary.total_cargo_kg.toLocaleString('en-IN')} kg`}
          subtitle={`Out ${summary.avg_outbound_utilisation_pct}% · Ret ${summary.avg_return_utilisation_pct}% avg util`}
          icon={Package}
        />
        <KpiCard
          title="Empty Km Avoided"
          value={`${summary.empty_km_avoided} km`}
          subtitle={`Avg round-trip util ${summary.avg_vehicle_utilisation_pct}%`}
          icon={Repeat}
          highlight
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <section className="bg-white border border-[#E2E8E2] rounded-lg p-4 shadow-card">
          <h3 className="text-sm font-semibold text-[#26332D] mb-1">
            Monthly Cargo Transported (Outbound vs Return)
          </h3>
          <p className="text-xs text-[#647067] mb-3">Computed directly from persisted Trip records</p>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={monthly_series}>
                <CartesianGrid stroke="#E2E8E2" strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="month" fontSize={11} stroke="#647067" />
                <YAxis fontSize={11} stroke="#647067" />
                <Tooltip />
                <Legend />
                <Bar dataKey="outbound_cargo_kg" name="Outbound (kg)" fill="#176B40" radius={[4, 4, 0, 0]} />
                <Bar dataKey="return_cargo_kg" name="Return (kg)" fill="#86B027" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="bg-white border border-[#E2E8E2] rounded-lg p-4 shadow-card">
          <h3 className="text-sm font-semibold text-[#26332D] mb-1">Monthly Farmer Savings (₹)</h3>
          <p className="text-xs text-[#647067] mb-3">Traditional solo booking estimate minus pooled CHAKRA cost</p>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={monthly_series}>
                <CartesianGrid stroke="#E2E8E2" strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="month" fontSize={11} stroke="#647067" />
                <YAxis fontSize={11} stroke="#647067" />
                <Tooltip formatter={(val: number) => formatInr(val)} />
                <Bar dataKey="farmer_savings" name="Farmer Savings (₹)" fill="#258A4B" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="bg-white border border-[#E2E8E2] rounded-lg p-4 shadow-card">
          <h3 className="text-sm font-semibold text-[#26332D] mb-1">
            Vehicle Utilisation (%) — Outbound vs Return
          </h3>
          <p className="text-xs text-[#647067] mb-3">Average load factor per fleet vehicle</p>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={vehicle_utilisation}>
                <CartesianGrid stroke="#E2E8E2" strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="registration" fontSize={11} stroke="#647067" />
                <YAxis domain={[0, 100]} fontSize={11} stroke="#647067" />
                <Tooltip formatter={(val: number) => `${val}%`} />
                <Legend />
                <Bar dataKey="outbound_utilisation_pct" name="Outbound %" fill="#103D2B" radius={[4, 4, 0, 0]} />
                <Bar dataKey="return_utilisation_pct" name="Return %" fill="#E9A23B" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="bg-white border border-[#E2E8E2] rounded-lg p-4 shadow-card">
          <h3 className="text-sm font-semibold text-[#26332D] mb-1">Monthly Transporter Earnings (₹)</h3>
          <p className="text-xs text-[#647067] mb-3">Combined two-way freight revenue across active &amp; completed trips</p>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={monthly_series}>
                <CartesianGrid stroke="#E2E8E2" strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="month" fontSize={11} stroke="#647067" />
                <YAxis fontSize={11} stroke="#647067" />
                <Tooltip formatter={(val: number) => formatInr(val)} />
                <Legend />
                <Line
                  type="monotone"
                  dataKey="transporter_earnings"
                  name="Earnings (₹)"
                  stroke="#176B40"
                  strokeWidth={2.5}
                  dot={{ r: 4, fill: '#176B40' }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>

      <p className="text-xs text-[#647067] flex items-center gap-1.5">
        <BarChart3 className="w-3.5 h-3.5 text-[#176B40]" />
        <span>{analytics.disclaimer}</span>
      </p>
    </div>
  );
};

export const AdminUsersPage: React.FC = () => {
  const [farmers, setFarmers] = useState<any[]>([]);
  const [transporters, setTransporters] = useState<any[]>([]);
  const [businesses, setBusinesses] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadUsers = () => {
    setLoading(true);
    setError('');
    Promise.all([chakraApi.listFarmers(), chakraApi.listTransporters(), chakraApi.listBusinesses()])
      .then(([f, t, b]) => {
        setFarmers(Array.isArray(f) ? f : []);
        setTransporters(Array.isArray(t) ? t : []);
        setBusinesses(Array.isArray(b) ? b : []);
      })
      .catch((err: any) => setError(err?.message || 'Failed to load user directory.'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadUsers();
  }, []);

  if (loading) return <div className="p-6 text-sm text-[#647067]">Loading participants…</div>;
  if (error) {
    return (
      <div className="bg-white border border-[#DC5555] rounded-lg p-5 shadow-card space-y-2.5 max-w-lg">
        <p className="text-sm font-semibold text-[#DC5555]">Directory Unavailable</p>
        <p className="text-xs text-[#26332D]">{error}</p>
        <button
          type="button"
          onClick={loadUsers}
          className="px-3.5 py-1.5 rounded-lg bg-[#176B40] text-white text-xs font-semibold"
        >
          Retry
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <section className="bg-white border border-[#E2E8E2] rounded-lg p-4 shadow-card">
          <h3 className="text-sm font-semibold text-[#26332D] flex items-center gap-2 mb-3">
            <UsersIcon className="w-4 h-4 text-[#176B40]" />
            <span>Farmers ({farmers.length})</span>
          </h3>
          <div className="space-y-2.5 text-xs">
            {farmers.map((f) => (
              <div key={f.id} className="p-2.5 rounded-lg bg-[#F5F7F4] border border-[#E2E8E2]">
                <div className="flex justify-between font-semibold text-[#26332D]">
                  <span>{f.name}</span>
                  <span className="text-[#176B40] tabular-nums">Saved {formatInr(f.total_savings)}</span>
                </div>
                <p className="text-[#647067] mt-0.5">
                  {f.location_name} · {f.organization}
                </p>
              </div>
            ))}
          </div>
        </section>

        <section className="bg-white border border-[#E2E8E2] rounded-lg p-4 shadow-card">
          <h3 className="text-sm font-semibold text-[#26332D] flex items-center gap-2 mb-3">
            <Truck className="w-4 h-4 text-[#176B40]" />
            <span>Transporters ({transporters.length})</span>
          </h3>
          <div className="space-y-2.5 text-xs">
            {transporters.map((t) => (
              <div key={t.id} className="p-2.5 rounded-lg bg-[#F5F7F4] border border-[#E2E8E2]">
                <div className="flex justify-between font-semibold text-[#26332D]">
                  <span>{t.name}</span>
                  <span className="text-[#176B40] tabular-nums">{formatInr(t.total_earnings)}</span>
                </div>
                <p className="text-[#647067] mt-0.5">
                  Vehicles: {t.vehicles.join(', ')} · {t.empty_km_avoided} km avoided
                </p>
              </div>
            ))}
          </div>
        </section>

        <section className="bg-white border border-[#E2E8E2] rounded-lg p-4 shadow-card">
          <h3 className="text-sm font-semibold text-[#26332D] flex items-center gap-2 mb-3">
            <Repeat className="w-4 h-4 text-[#176B40]" />
            <span>Rural Businesses ({businesses.length})</span>
          </h3>
          <div className="space-y-2.5 text-xs">
            {businesses.map((b) => (
              <div key={b.id} className="p-2.5 rounded-lg bg-[#F5F7F4] border border-[#E2E8E2]">
                <div className="flex justify-between font-semibold text-[#26332D]">
                  <span>{b.name}</span>
                  <span className="text-[#176B40]">{b.location_name}</span>
                </div>
                <p className="text-[#647067] mt-0.5">{b.organization}</p>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
};

export const AdminSettingsPage: React.FC<{
  notify: (kind: 'success' | 'error', title: string, detail?: string) => void;
}> = ({ notify }) => {
  const [cfg, setCfg] = useState<Record<string, any> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const loadConfig = () => {
    setLoading(true);
    setError('');
    chakraApi
      .getPricingSettings()
      .then(setCfg)
      .catch((err: any) => setError(err?.message || 'Failed to load pricing configuration.'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadConfig();
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cfg) return;
    setSaving(true);
    try {
      await chakraApi.updatePricingSettings({
        base_dispatch_fee: Number(cfg.base_dispatch_fee),
        default_per_km_rate: Number(cfg.default_per_km_rate),
        platform_fee_pct: Number(cfg.platform_fee_pct),
        traditional_base_fee: Number(cfg.traditional_base_fee),
        traditional_per_km_rate: Number(cfg.traditional_per_km_rate),
        return_per_km_factor: Number(cfg.return_per_km_factor),
        return_per_kg_fee: Number(cfg.return_per_kg_fee),
      });
      notify('success', 'Pricing Rules Updated', 'Future optimisations will apply the new formula parameters.');
    } catch (err: any) {
      notify('error', 'Failed to update settings', err.message);
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <div className="p-6 text-sm text-[#647067]">Loading pricing configuration…</div>;
  if (error || !cfg) {
    return (
      <div className="bg-white border border-[#DC5555] rounded-lg p-5 shadow-card space-y-2.5 max-w-lg">
        <p className="text-sm font-semibold text-[#DC5555]">Settings Unavailable</p>
        <p className="text-xs text-[#26332D]">{error || 'Unable to load pricing settings.'}</p>
        <button
          type="button"
          onClick={loadConfig}
          className="px-3.5 py-1.5 rounded-lg bg-[#176B40] text-white text-xs font-semibold"
        >
          Retry
        </button>
      </div>
    );
  }

  return (
    <div className="max-w-2xl bg-white border border-[#E2E8E2] rounded-lg shadow-card p-5 space-y-4">
      <div>
        <h2 className="text-base font-semibold text-[#26332D] flex items-center gap-2">
          <SettingsIcon className="w-4 h-4 text-[#176B40]" />
          <span>Configurable Pricing &amp; Coordination Rules</span>
        </h2>
        <p className="text-xs text-[#647067] mt-1">{cfg.disclaimer}</p>
      </div>

      <form onSubmit={handleSave} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label htmlFor="cfg-base" className="block text-xs font-medium text-[#26332D] mb-1">
            Base Dispatch Fee (₹)
          </label>
          <input
            id="cfg-base"
            type="number"
            step="1"
            className="chakra-input"
            value={cfg.base_dispatch_fee}
            onChange={(e) => setCfg({ ...cfg, base_dispatch_fee: e.target.value })}
          />
        </div>
        <div>
          <label htmlFor="cfg-rate" className="block text-xs font-medium text-[#26332D] mb-1">
            Default Per-Km Rate (₹)
          </label>
          <input
            id="cfg-rate"
            type="number"
            step="0.5"
            className="chakra-input"
            value={cfg.default_per_km_rate}
            onChange={(e) => setCfg({ ...cfg, default_per_km_rate: e.target.value })}
          />
        </div>
        <div>
          <label htmlFor="cfg-pf" className="block text-xs font-medium text-[#26332D] mb-1">
            Platform Coordination Fee (decimal, e.g. 0.08 = 8%)
          </label>
          <input
            id="cfg-pf"
            type="number"
            step="0.01"
            className="chakra-input"
            value={cfg.platform_fee_pct}
            onChange={(e) => setCfg({ ...cfg, platform_fee_pct: e.target.value })}
          />
        </div>
        <div>
          <label htmlFor="cfg-trad-base" className="block text-xs font-medium text-[#26332D] mb-1">
            Traditional Solo Base Fee (₹)
          </label>
          <input
            id="cfg-trad-base"
            type="number"
            step="1"
            className="chakra-input"
            value={cfg.traditional_base_fee}
            onChange={(e) => setCfg({ ...cfg, traditional_base_fee: e.target.value })}
          />
        </div>
        <div>
          <label htmlFor="cfg-trad-km" className="block text-xs font-medium text-[#26332D] mb-1">
            Traditional Solo Per-Km (₹)
          </label>
          <input
            id="cfg-trad-km"
            type="number"
            step="0.5"
            className="chakra-input"
            value={cfg.traditional_per_km_rate}
            onChange={(e) => setCfg({ ...cfg, traditional_per_km_rate: e.target.value })}
          />
        </div>
        <div>
          <label htmlFor="cfg-ret-factor" className="block text-xs font-medium text-[#26332D] mb-1">
            Return Backhaul Rate Factor
          </label>
          <input
            id="cfg-ret-factor"
            type="number"
            step="0.05"
            className="chakra-input"
            value={cfg.return_per_km_factor}
            onChange={(e) => setCfg({ ...cfg, return_per_km_factor: e.target.value })}
          />
        </div>
        <div className="sm:col-span-2 flex items-center justify-between pt-2 border-t border-[#EEF2EE]">
          <span className="text-xs text-[#647067] inline-flex items-center gap-1">
            <CheckCircle2 className="w-3.5 h-3.5 text-[#258A4B]" />
            Farmer share = Outbound trip cost × (Farmer kg / Total pooled kg)
          </span>
          <button
            type="submit"
            disabled={saving}
            className="px-4 py-2 rounded-lg bg-[#176B40] hover:bg-[#125633] text-white text-sm font-semibold disabled:opacity-50"
          >
            {saving ? 'Saving…' : 'Save Pricing Config'}
          </button>
        </div>
      </form>
    </div>
  );
};
