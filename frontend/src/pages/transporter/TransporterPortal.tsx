import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ClipboardCheck,
  Gauge,
  IndianRupee,
  Package,
  Plus,
  Repeat,
  Route as RouteIcon,
  Truck,
  UserCheck,
  XCircle,
} from 'lucide-react';
import { chakraApi, formatInr } from '../../api/client';
import type { BusinessCargoItem, DashboardPayload, TripItem, VehicleItem } from '../../types/chakra';
import { KpiCard } from '../../components/KpiCard';
import { StatusBadge } from '../../components/StatusBadge';
import { ConfirmDialog } from '../../components/ConfirmDialog';

interface TransporterPortalProps {
  section: 'overview' | 'vehicles' | 'loads' | 'trips' | 'return-cargo' | 'earnings' | 'profile';
  dashboard: DashboardPayload;
  onRefresh: () => Promise<void>;
  notify: (kind: 'success' | 'info' | 'warning' | 'error', title: string, detail?: string) => void;
}

export const TransporterPortal: React.FC<TransporterPortalProps> = ({
  section,
  dashboard,
  onRefresh,
  notify,
}) => {
  const [transporters, setTransporters] = useState<any[]>([]);
  const [activeTransporter, setActiveTransporter] = useState('Murugan Logistics');
  const [portalError, setPortalError] = useState('');
  const [loadsData, setLoadsData] = useState<{
    available_load_groups: any[];
    return_cargo_marketplace: BusinessCargoItem[];
  }>({ available_load_groups: [], return_cargo_marketplace: [] });
  const [allTrips, setAllTrips] = useState<TripItem[]>([]);

  const [newVehicle, setNewVehicle] = useState({
    registration: '',
    vehicle_type: 'Mini truck',
    capacity_kg: '1000',
    current_location: 'Village A',
    rate_per_km: '18',
  });
  const [editingVehicle, setEditingVehicle] = useState<VehicleItem | null>(null);
  const [rejectTripId, setRejectTripId] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    Promise.all([
      chakraApi.listTransporters(),
      chakraApi.getTransporterLoads(),
      chakraApi.listTrips(true),
    ])
      .then(([tr, ld, trips]) => {
        setTransporters(Array.isArray(tr) ? tr : []);
        setLoadsData(ld || { available_load_groups: [], return_cargo_marketplace: [] });
        setAllTrips(Array.isArray(trips) ? trips : []);
        setPortalError('');
      })
      .catch((err: any) => setPortalError(err?.message || 'Unable to load transporter marketplace data.'));
  }, [dashboard]);

  const myVehicles = useMemo(
    () =>
      dashboard.vehicles.filter(
        (v) => v.transporter_name.toLowerCase() === activeTransporter.toLowerCase(),
      ),
    [dashboard.vehicles, activeTransporter],
  );

  const myTrips = useMemo(
    () =>
      allTrips.filter(
        (t) =>
          t.transporter_name.toLowerCase() === activeTransporter.toLowerCase() &&
          t.status !== 'cancelled',
      ),
    [allTrips, activeTransporter],
  );

  const liveTrips = myTrips.filter((t) => !t.is_historical);
  const completedTrips = myTrips.filter((t) => t.status === 'completed');
  const activeProfile = transporters.find(
    (t) => t.name.toLowerCase() === activeTransporter.toLowerCase(),
  );

  const handleAddVehicle = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await chakraApi.createVehicle({
        transporter_name: activeTransporter,
        registration: newVehicle.registration,
        vehicle_type: newVehicle.vehicle_type,
        capacity_kg: Number(newVehicle.capacity_kg),
        current_location: newVehicle.current_location,
        rate_per_km: Number(newVehicle.rate_per_km),
      });
      setNewVehicle({ ...newVehicle, registration: '' });
      await onRefresh();
      notify('success', 'Vehicle Registered', `${newVehicle.registration.toUpperCase()} added to your fleet.`);
    } catch (err: any) {
      notify('error', 'Failed to add vehicle', err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleSaveVehicleEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingVehicle) return;
    setBusy(true);
    try {
      await chakraApi.updateVehicle(editingVehicle.id, {
        vehicle_type: editingVehicle.vehicle_type,
        capacity_kg: Number(editingVehicle.capacity_kg),
        current_location: editingVehicle.current_location,
        rate_per_km: Number(editingVehicle.rate_per_km),
        is_available: editingVehicle.is_available,
      });
      setEditingVehicle(null);
      await onRefresh();
      notify('success', 'Vehicle Details Saved');
    } catch (err: any) {
      notify('error', 'Update failed', err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleAcceptLoad = async (shipmentIds: number[]) => {
    const freeVeh = myVehicles.find((v) => v.is_available && !v.is_busy);
    if (!freeVeh) {
      notify('warning', 'No Idle Vehicle Available', `Ensure ${activeTransporter} has an available idle vehicle.`);
      return;
    }
    setBusy(true);
    try {
      const res = await chakraApi.acceptLoadGroup(freeVeh.id, shipmentIds);
      await onRefresh();
      notify('success', `Accepted Load Group (${res.trip_code})`, `Dispatched onto ${freeVeh.registration}.`);
    } catch (err: any) {
      notify('error', 'Could not accept load', err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleAcceptTrip = async (tripId: number) => {
    setBusy(true);
    try {
      await chakraApi.acceptTrip(tripId);
      await onRefresh();
      notify('success', 'Trip Accepted', 'Farmer and business notifications sent.');
    } catch (err: any) {
      notify('error', 'Action failed', err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmReject = async () => {
    if (!rejectTripId) return;
    setBusy(true);
    try {
      const res = await chakraApi.rejectTrip(rejectTripId);
      setRejectTripId(null);
      await onRefresh();
      const rec = res.recovery;
      notify(
        rec.recovered ? 'warning' : 'error',
        rec.recovered ? `Trip Rejected & Reassigned to ${rec.replacement_vehicle}` : 'Trip Rejected — Recovery Failed',
        rec.recovered ? `${rec.reassigned_shipments} loads protected.` : rec.failure_reason,
      );
    } catch (err: any) {
      notify('error', 'Rejection failed', err.message);
    } finally {
      setBusy(false);
    }
  };

  const renderVehiclesSection = () => (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
      <div className="xl:col-span-7 bg-white border border-[#E2E8E2] rounded-lg shadow-card overflow-hidden">
        <div className="px-4 py-3 border-b border-[#E2E8E2] flex items-center justify-between">
          <h2 className="text-sm font-semibold text-[#26332D]">Fleet Vehicles ({myVehicles.length})</h2>
          <span className="text-xs text-[#647067]">{activeTransporter}</span>
        </div>
        <div className="divide-y divide-[#EEF2EE]">
          {myVehicles.map((v) => (
            <div key={v.id} className="p-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-bold text-[#103D2B]">{v.registration}</span>
                  <StatusBadge status={v.is_busy ? 'assigned' : v.is_available ? 'available' : 'unavailable'} />
                </div>
                <p className="text-xs text-[#647067] mt-0.5">
                  {v.vehicle_type} · Capacity {v.capacity_kg} kg · Location: {v.current_location} · ₹{v.rate_per_km}/km
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setEditingVehicle({ ...v })}
                  className="px-2.5 py-1.5 rounded border border-[#E2E8E2] text-xs font-medium hover:bg-[#F5F7F4]"
                >
                  Edit Details
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await chakraApi.updateVehicle(v.id, { is_available: !v.is_available });
                    await onRefresh();
                  }}
                  className="px-2.5 py-1.5 rounded bg-[#DDF2DF] text-[#103D2B] text-xs font-semibold hover:bg-[#CBE9CE]"
                >
                  {v.is_available ? 'Pause' : 'Set Available'}
                </button>
              </div>
            </div>
          ))}
        </div>

        {editingVehicle && (
          <form onSubmit={handleSaveVehicleEdit} className="p-4 bg-[#F5F7F4] border-t border-[#E2E8E2] space-y-3">
            <h3 className="text-xs font-bold uppercase text-[#103D2B]">
              Editing {editingVehicle.registration}
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div>
                <label className="block text-[11px] font-medium mb-1">Type</label>
                <select
                  className="chakra-input text-xs"
                  value={editingVehicle.vehicle_type}
                  onChange={(e) => setEditingVehicle({ ...editingVehicle, vehicle_type: e.target.value })}
                >
                  <option>Mini truck</option>
                  <option>Tempo</option>
                  <option>Pickup van</option>
                  <option>Tractor-trailer</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium mb-1">Capacity (kg)</label>
                <input
                  type="number"
                  className="chakra-input text-xs"
                  value={editingVehicle.capacity_kg}
                  onChange={(e) =>
                    setEditingVehicle({ ...editingVehicle, capacity_kg: Number(e.target.value) })
                  }
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium mb-1">Location</label>
                <select
                  className="chakra-input text-xs"
                  value={editingVehicle.current_location}
                  onChange={(e) =>
                    setEditingVehicle({ ...editingVehicle, current_location: e.target.value })
                  }
                >
                  {dashboard.locations.map((loc) => (
                    <option key={loc.id} value={loc.name}>
                      {loc.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium mb-1">Rate (₹/km)</label>
                <input
                  type="number"
                  className="chakra-input text-xs"
                  value={editingVehicle.rate_per_km}
                  onChange={(e) =>
                    setEditingVehicle({ ...editingVehicle, rate_per_km: Number(e.target.value) })
                  }
                />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingVehicle(null)}
                className="px-3 py-1.5 rounded border border-[#E2E8E2] bg-white text-xs"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-3 py-1.5 rounded bg-[#176B40] text-white text-xs font-semibold"
              >
                Save Changes
              </button>
            </div>
          </form>
        )}
      </div>

      <form
        onSubmit={handleAddVehicle}
        className="xl:col-span-5 bg-white border border-[#E2E8E2] rounded-lg shadow-card p-4 space-y-3"
      >
        <h3 className="text-sm font-semibold text-[#26332D] flex items-center gap-2">
          <Plus className="w-4 h-4 text-[#176B40]" />
          <span>Add New Vehicle</span>
        </h3>
        <div>
          <label htmlFor="tr-reg" className="block text-xs font-medium mb-1">
            Registration Number
          </label>
          <input
            id="tr-reg"
            className="chakra-input"
            placeholder="TN 37 KL 5590"
            required
            value={newVehicle.registration}
            onChange={(e) => setNewVehicle({ ...newVehicle, registration: e.target.value })}
          />
        </div>
        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <label htmlFor="tr-type" className="block text-xs font-medium mb-1">
              Vehicle Type
            </label>
            <select
              id="tr-type"
              className="chakra-input"
              value={newVehicle.vehicle_type}
              onChange={(e) => setNewVehicle({ ...newVehicle, vehicle_type: e.target.value })}
            >
              <option>Mini truck</option>
              <option>Tempo</option>
              <option>Pickup van</option>
              <option>Tractor-trailer</option>
            </select>
          </div>
          <div>
            <label htmlFor="tr-cap" className="block text-xs font-medium mb-1">
              Capacity (kg)
            </label>
            <input
              id="tr-cap"
              type="number"
              min="100"
              max="20000"
              className="chakra-input"
              required
              value={newVehicle.capacity_kg}
              onChange={(e) => setNewVehicle({ ...newVehicle, capacity_kg: e.target.value })}
            />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <label htmlFor="tr-loc" className="block text-xs font-medium mb-1">
              Current Location
            </label>
            <select
              id="tr-loc"
              className="chakra-input"
              value={newVehicle.current_location}
              onChange={(e) => setNewVehicle({ ...newVehicle, current_location: e.target.value })}
            >
              {dashboard.locations.map((l) => (
                <option key={l.id} value={l.name}>
                  {l.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="tr-rate" className="block text-xs font-medium mb-1">
              Rate (₹/km)
            </label>
            <input
              id="tr-rate"
              type="number"
              min="5"
              max="100"
              className="chakra-input"
              required
              value={newVehicle.rate_per_km}
              onChange={(e) => setNewVehicle({ ...newVehicle, rate_per_km: e.target.value })}
            />
          </div>
        </div>
        <button
          type="submit"
          disabled={busy}
          className="w-full py-2.5 rounded-lg bg-[#176B40] hover:bg-[#125633] text-white text-sm font-semibold"
        >
          Register Vehicle
        </button>
      </form>
    </div>
  );

  const renderLoadsMarketplace = () => (
    <div className="bg-white border border-[#E2E8E2] rounded-lg shadow-card p-4 space-y-3">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-sm font-semibold text-[#26332D] flex items-center gap-2">
            <Package className="w-4 h-4 text-[#176B40]" />
            <span>Available Compatible Load Groups</span>
          </h2>
          <p className="text-xs text-[#647067]">
            Pre-clustered farmer shipments ready for single-vehicle dispatch
          </p>
        </div>
      </div>
      {loadsData.available_load_groups.length === 0 ? (
        <p className="text-sm text-[#647067] py-4">
          All pending farmer shipments are currently assigned to active trips.
        </p>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {loadsData.available_load_groups.map((grp) => (
            <div key={grp.group_id} className="rounded-lg border border-[#E2E8E2] bg-[#F5F7F4] p-3.5 space-y-2 text-xs">
              <div className="flex justify-between items-center">
                <span className="font-bold text-sm text-[#103D2B]">
                  {grp.total_cargo_kg} kg ({grp.crops.join(', ')})
                </span>
                <span className="font-bold text-[#176B40] text-sm tabular-nums">
                  Est. {formatInr(grp.estimated_earnings)}
                </span>
              </div>
              <p className="text-[#26332D]">
                Pickups: <strong>{grp.pickup_locations.join(' → ')}</strong> → {grp.destination_mandi}
              </p>
              <p className="text-[#647067]">
                Distance: {grp.distance_km} km · Date: {grp.pickup_date} · {grp.shipment_count} farmer loads
              </p>
              <button
                type="button"
                disabled={busy}
                onClick={() => handleAcceptLoad(grp.shipment_ids)}
                className="w-full py-2 rounded-md bg-[#176B40] hover:bg-[#125633] text-white font-semibold"
              >
                Accept Load Group
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );

  const renderAssignedTrips = () => (
    <div className="bg-white border border-[#E2E8E2] rounded-lg shadow-card p-4 space-y-3">
      <h2 className="text-sm font-semibold text-[#26332D] flex items-center gap-2">
        <ClipboardCheck className="w-4 h-4 text-[#176B40]" />
        <span>Assigned Round Trips ({liveTrips.length})</span>
      </h2>
      {liveTrips.length === 0 ? (
        <p className="text-sm text-[#647067] py-4">
          No active trips assigned to {activeTransporter}. Run CHAKRA Optimisation or accept a load group.
        </p>
      ) : (
        <div className="space-y-3">
          {liveTrips.map((t) => (
            <div key={t.id} className="rounded-lg border border-[#E2E8E2] p-4 space-y-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="text-sm font-bold text-[#103D2B]">
                    {t.vehicle_registration} · {t.trip_code}
                  </span>
                  <p className="text-[#647067]">
                    {t.trip_date} · {t.outbound_utilisation_pct}% outbound util · {t.empty_km_avoided} empty km avoided
                  </p>
                </div>
                <StatusBadge status={t.status} />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                <div className="p-2.5 rounded bg-[#F5F7F4] border border-[#E2E8E2]">
                  <p className="text-[#647067]">Outbound ({t.outbound_kg} kg)</p>
                  <p className="font-semibold text-[#26332D] mt-0.5">{t.outbound_route.join(' → ')}</p>
                  <p className="text-[#176B40] font-semibold mt-0.5">{formatInr(t.outbound_charge)}</p>
                </div>
                <div className="p-2.5 rounded bg-[#F5F7F4] border border-[#E2E8E2]">
                  <p className="text-[#647067]">Return Cargo ({t.return_kg} kg)</p>
                  <p className="font-semibold text-[#26332D] mt-0.5">
                    {t.return_route.length > 0 ? t.return_route.join(' → ') : 'No return cargo matched'}
                  </p>
                  <p className="text-[#176B40] font-semibold mt-0.5">{formatInr(t.return_charge)}</p>
                </div>
                <div className="p-2.5 rounded bg-[#DDF2DF]/60 border border-[#BBE2C0]">
                  <p className="text-[#103D2B] font-medium">Total Trip Earnings</p>
                  <p className="text-base font-bold text-[#103D2B] mt-0.5 tabular-nums">
                    {formatInr(t.transporter_gross_earnings)}
                  </p>
                  <p className="text-[11px] text-[#26332D]">Net after fee: {formatInr(t.transporter_net_earnings)}</p>
                </div>
              </div>

              {t.status !== 'completed' && (
                <div className="flex flex-wrap gap-2 pt-1">
                  {t.status === 'assigned' && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleAcceptTrip(t.id)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#176B40] hover:bg-[#125633] text-white font-semibold"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Accept Trip</span>
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={busy}
                    onClick={async () => {
                      await chakraApi.completeTrip(t.id);
                      await onRefresh();
                      notify('success', `Trip ${t.trip_code} Marked Completed`);
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#176B40] text-[#176B40] hover:bg-[#DDF2DF]/40 font-semibold"
                  >
                    <span>Mark Completed</span>
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setRejectTripId(t.id)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#DC5555] text-[#DC5555] hover:bg-[#FDECEC] font-semibold"
                  >
                    <XCircle className="w-3.5 h-3.5" />
                    <span>Reject (Trigger Recovery)</span>
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );

  const renderReturnMarketplace = () => (
    <div className="bg-white border border-[#E2E8E2] rounded-lg shadow-card p-4 space-y-3">
      <h2 className="text-sm font-semibold text-[#26332D] flex items-center gap-2">
        <Repeat className="w-4 h-4 text-[#176B40]" />
        <span>Return Cargo Marketplace</span>
      </h2>
      {loadsData.return_cargo_marketplace.length === 0 ? (
        <p className="text-sm text-[#647067] py-4">
          All current rural business return loads are matched to returning vehicles.
        </p>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {loadsData.return_cargo_marketplace.map((rc) => (
            <div key={rc.id} className="rounded-lg border border-[#E2E8E2] bg-[#F5F7F4] p-3.5 text-xs space-y-1.5">
              <div className="flex justify-between font-bold text-[#103D2B] text-sm">
                <span>
                  {rc.cargo_type} · {rc.quantity_kg} kg
                </span>
                <span className="text-[#176B40] tabular-nums">
                  Est. +{formatInr(rc.estimated_return_earnings)}
                </span>
              </div>
              <p className="text-[#26332D]">
                {rc.pickup_location} → {rc.delivery_location} ({rc.distance_km} km)
              </p>
              <p className="text-[#647067]">Business: {rc.business_name} · Required: {rc.required_date}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );

  return (
    <div className="space-y-5">
      {portalError && (
        <div className="rounded-lg bg-[#FDECEC] border border-[#F5BDBD] px-4 py-2.5 text-xs text-[#7F1D1D]">
          {portalError}
        </div>
      )}
      <div className="bg-white border border-[#E2E8E2] rounded-lg p-4 shadow-card flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-[#DDF2DF] text-[#103D2B] flex items-center justify-center">
            <Truck className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-[#26332D]">{activeTransporter}</h2>
            <p className="text-xs text-[#647067]">
              Two-way freight earnings &amp; zero empty-return coordination
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <label htmlFor="active-transporter-sel" className="text-xs font-medium text-[#647067]">
            Switch Transporter:
          </label>
          <select
            id="active-transporter-sel"
            value={activeTransporter}
            onChange={(e) => setActiveTransporter(e.target.value)}
            className="border border-[#CBD5CC] rounded-lg px-2.5 py-1.5 text-xs font-semibold bg-white"
          >
            {transporters.map((t) => (
              <option key={t.id} value={t.name}>
                {t.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
        <KpiCard
          title="Total Earnings"
          value={formatInr(activeProfile?.total_earnings ?? 0)}
          subtitle={`Live active: ${formatInr(activeProfile?.live_earnings ?? 0)}`}
          icon={IndianRupee}
          highlight
        />
        <KpiCard
          title="Completed Trips"
          value={String(completedTrips.length)}
          subtitle="Settled round trips"
          icon={CheckCircle2}
        />
        <KpiCard
          title="Active Trips"
          value={String(liveTrips.length)}
          subtitle={`${myVehicles.length} registered vehicles`}
          icon={Truck}
          highlight={liveTrips.length > 0}
        />
        <KpiCard
          title="Vehicle Utilisation"
          value={`${activeProfile?.avg_utilisation_pct ?? 0}%`}
          subtitle="Outbound load average"
          icon={Gauge}
        />
        <KpiCard
          title="Empty Km Avoided"
          value={`${activeProfile?.empty_km_avoided ?? 0} km`}
          subtitle="Converted into paid return legs"
          icon={RouteIcon}
          highlight
        />
      </div>

      {section === 'overview' && (
        <>
          {renderAssignedTrips()}
          {renderLoadsMarketplace()}
          {renderReturnMarketplace()}
          {renderVehiclesSection()}
        </>
      )}
      {section === 'vehicles' && renderVehiclesSection()}
      {section === 'loads' && renderLoadsMarketplace()}
      {section === 'trips' && renderAssignedTrips()}
      {section === 'return-cargo' && renderReturnMarketplace()}
      {section === 'earnings' && (
        <div className="bg-white border border-[#E2E8E2] rounded-lg shadow-card overflow-hidden">
          <div className="px-4 py-3 border-b border-[#E2E8E2]">
            <h2 className="text-sm font-semibold text-[#26332D]">Trip Earnings Ledger</h2>
          </div>
          <div tabIndex={0} role="region" aria-label="Earnings table" className="chakra-table-region">
            <table className="w-full text-sm text-left border-collapse">
              <thead className="bg-[#F5F7F4] text-xs uppercase text-[#647067] border-b border-[#E2E8E2]">
                <tr>
                  <th scope="col" className="py-2.5 px-4">Trip</th>
                  <th scope="col" className="py-2.5 px-3">Vehicle</th>
                  <th scope="col" className="py-2.5 px-3">Date</th>
                  <th scope="col" className="py-2.5 px-3 text-right">Outbound</th>
                  <th scope="col" className="py-2.5 px-3 text-right">Return</th>
                  <th scope="col" className="py-2.5 px-3 text-right">Gross</th>
                  <th scope="col" className="py-2.5 px-3 text-right">Net Payout</th>
                  <th scope="col" className="py-2.5 px-4">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF2EE]">
                {myTrips.map((t) => (
                  <tr key={t.id}>
                    <td className="py-2.5 px-4 font-semibold text-[#103D2B]">{t.trip_code}</td>
                    <td className="py-2.5 px-3">{t.vehicle_registration}</td>
                    <td className="py-2.5 px-3 text-xs tabular-nums">{t.trip_date}</td>
                    <td className="py-2.5 px-3 text-right tabular-nums">{formatInr(t.outbound_charge)}</td>
                    <td className="py-2.5 px-3 text-right tabular-nums">{formatInr(t.return_charge)}</td>
                    <td className="py-2.5 px-3 text-right tabular-nums font-semibold">
                      {formatInr(t.transporter_gross_earnings)}
                    </td>
                    <td className="py-2.5 px-3 text-right tabular-nums font-bold text-[#176B40]">
                      {formatInr(t.transporter_net_earnings)}
                    </td>
                    <td className="py-2.5 px-4">
                      <StatusBadge status={t.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
      {section === 'profile' && (
        <div className="max-w-lg bg-white border border-[#E2E8E2] rounded-lg shadow-card p-5 space-y-3">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-full bg-[#103D2B] text-white flex items-center justify-center">
              <UserCheck className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-[#26332D]">{activeTransporter}</h2>
              <p className="text-xs text-[#647067]">{activeProfile?.organization || 'Fleet Partner'}</p>
            </div>
          </div>
          <dl className="grid grid-cols-2 gap-3 text-xs pt-2 border-t border-[#EEF2EE]">
            <div>
              <dt className="text-[#647067]">Base Hub</dt>
              <dd className="font-semibold text-[#26332D] mt-0.5">{activeProfile?.location_name || 'Village A'}</dd>
            </div>
            <div>
              <dt className="text-[#647067]">Contact</dt>
              <dd className="font-semibold text-[#26332D] mt-0.5">{activeProfile?.phone || '+91 98422 42001'}</dd>
            </div>
            <div>
              <dt className="text-[#647067]">Registered Vehicles</dt>
              <dd className="font-semibold text-[#176B40] mt-0.5">{myVehicles.length}</dd>
            </div>
            <div>
              <dt className="text-[#647067]">Empty Km Avoided</dt>
              <dd className="font-semibold text-[#176B40] mt-0.5">{activeProfile?.empty_km_avoided ?? 0} km</dd>
            </div>
          </dl>
        </div>
      )}

      <ConfirmDialog
        open={rejectTripId !== null}
        title="Reject Assigned Trip?"
        description="Rejecting this trip marks the vehicle unavailable and immediately triggers CHAKRA cancellation recovery to reassign farmer and return business loads."
        confirmLabel="Reject & Trigger Recovery"
        cancelLabel="Keep Trip"
        busy={busy}
        onConfirm={handleConfirmReject}
        onCancel={() => setRejectTripId(null)}
      />
    </div>
  );
};
