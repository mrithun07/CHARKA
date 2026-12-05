import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  IndianRupee,
  MapPin,
  Package,
  PlusCircle,
  Search,
  Sprout,
  Truck,
  UserCheck,
} from 'lucide-react';
import { chakraApi, formatInr } from '../../api/client';
import type { DashboardPayload, ShipmentItem } from '../../types/chakra';
import { KpiCard } from '../../components/KpiCard';
import { StatusBadge } from '../../components/StatusBadge';
import { RoundTripMap } from '../../components/RoundTripMap';

interface FarmerPortalProps {
  section: 'overview' | 'book' | 'shipments' | 'track' | 'savings' | 'profile';
  dashboard: DashboardPayload;
  onRefresh: () => Promise<void>;
  notify: (kind: 'success' | 'info' | 'warning' | 'error', title: string, detail?: string) => void;
}

const CROPS = ['Tomatoes', 'Onions', 'Potatoes', 'Bananas', 'Grapes', 'Wheat', 'Rice', 'Millets'];
const TIMES = [
  '05:30 AM - 07:00 AM',
  '06:00 AM - 08:00 AM',
  '08:00 AM - 10:00 AM',
  '04:00 PM - 06:00 PM',
];

export const FarmerPortal: React.FC<FarmerPortalProps> = ({
  section,
  dashboard,
  onRefresh,
  notify,
}) => {
  const [farmers, setFarmers] = useState<any[]>([]);
  const [activeFarmer, setActiveFarmer] = useState('Ravi');
  const [portalError, setPortalError] = useState('');

  const villages = useMemo(
    () => dashboard.locations.filter((l) => l.kind === 'village'),
    [dashboard.locations],
  );
  const mandis = useMemo(
    () => dashboard.locations.filter((l) => l.kind === 'mandi'),
    [dashboard.locations],
  );

  const [form, setForm] = useState({
    farmer_name: 'Ravi',
    village: 'Village A',
    crop_type: 'Tomatoes',
    quantity_kg: '180',
    pickup_date: '2026-12-05',
    destination_mandi: 'Mandi',
    preferred_time: TIMES[1],
  });

  const [previewEst, setPreviewEst] = useState<any>(null);
  const [submitting, setSubmitting] = useState(false);
  const [matchResult, setMatchResult] = useState<{
    shipment: ShipmentItem;
    estimated_cost: Record<string, any>;
    compatible_shipments: any[];
    available_shared_trips: any[];
  } | null>(null);
  const [confirmingTripId, setConfirmingTripId] = useState<number | 'queue' | null>(null);

  useEffect(() => {
    chakraApi
      .listFarmers()
      .then((list) => {
        setFarmers(Array.isArray(list) ? list : []);
        setPortalError('');
      })
      .catch((err: any) => setPortalError(err?.message || 'Unable to sync farmer profiles.'));
  }, [dashboard]);

  useEffect(() => {
    setForm((f) => ({ ...f, farmer_name: activeFarmer }));
  }, [activeFarmer]);

  useEffect(() => {
    const qty = Number(form.quantity_kg);
    if (!form.village || !form.destination_mandi || !qty || qty <= 0) {
      setPreviewEst(null);
      return;
    }
    chakraApi
      .estimateShipment(form.village, form.destination_mandi, qty)
      .then(setPreviewEst)
      .catch(() => setPreviewEst(null));
  }, [form.village, form.destination_mandi, form.quantity_kg]);

  const myShipments = useMemo(
    () =>
      dashboard.pooling_rows.filter(
        (s) => s.farmer_name.toLowerCase() === activeFarmer.trim().toLowerCase(),
      ),
    [dashboard.pooling_rows, activeFarmer],
  );

  const activeCount = myShipments.filter((s) =>
    ['assigned', 'accepted', 'in_transit'].includes(s.status),
  ).length;
  const pendingCount = myShipments.filter((s) =>
    ['pending', 'recovery_failed'].includes(s.status),
  ).length;
  const myTotalSavings = myShipments.reduce((acc, s) => acc + (s.savings_amount || 0), 0);
  const myProfile = farmers.find((f) => f.name.toLowerCase() === activeFarmer.toLowerCase());

  const handleFindSharedTrip = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await chakraApi.createShipment({
        farmer_name: form.farmer_name.trim(),
        village: form.village,
        crop_type: form.crop_type,
        quantity_kg: Number(form.quantity_kg),
        pickup_date: form.pickup_date,
        destination_mandi: form.destination_mandi,
        preferred_time: form.preferred_time,
      });
      setActiveFarmer(res.shipment.farmer_name);
      setMatchResult(res);
      await onRefresh();
      notify(
        'success',
        'Shipment Saved & Compatible Trips Found',
        `${res.compatible_shipments.length} peer load(s) and ${res.available_shared_trips.length} shared trip(s) matched.`,
      );
    } catch (err: any) {
      notify('error', 'Booking failed', err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmBooking = async (shipmentId: number, tripId: number | null) => {
    setConfirmingTripId(tripId === null ? 'queue' : tripId);
    try {
      const res = await chakraApi.confirmShipment(shipmentId, tripId);
      await onRefresh();
      setMatchResult(null);
      notify(
        'success',
        tripId ? `Joined Shared Trip ${res.trip_code}` : 'Confirmed in Pooling Queue',
        tripId
          ? 'Route and proportional freight charges updated across all pooled farmers.'
          : res.message,
      );
    } catch (err: any) {
      notify('error', 'Confirmation failed', err.message);
    } finally {
      setConfirmingTripId(null);
    }
  };

  const renderBookingForm = () => (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      <form
        onSubmit={handleFindSharedTrip}
        className="lg:col-span-6 bg-white border border-[#E2E8E2] rounded-lg shadow-card p-5 space-y-4"
      >
        <div>
          <h2 className="text-base font-semibold text-[#26332D] flex items-center gap-2">
            <PlusCircle className="w-4 h-4 text-[#176B40]" />
            <span>Book Produce Shipment</span>
          </h2>
          <p className="text-xs text-[#647067] mt-0.5">
            Pool your harvest with neighbouring farmers and pay only your proportional share
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div>
            <label htmlFor="f-name" className="block text-xs font-medium text-[#26332D] mb-1">
              Farmer Name <span className="text-[#DC5555]">*</span>
            </label>
            <input
              id="f-name"
              list="farmer-names-list"
              className="chakra-input"
              required
              value={form.farmer_name}
              onChange={(e) => setForm({ ...form, farmer_name: e.target.value })}
            />
            <datalist id="farmer-names-list">
              {farmers.map((f) => (
                <option key={f.id} value={f.name} />
              ))}
            </datalist>
          </div>

          <div>
            <label htmlFor="f-village" className="block text-xs font-medium text-[#26332D] mb-1">
              Pickup Village <span className="text-[#DC5555]">*</span>
            </label>
            <select
              id="f-village"
              className="chakra-input"
              value={form.village}
              onChange={(e) => setForm({ ...form, village: e.target.value })}
            >
              {villages.map((v) => (
                <option key={v.id} value={v.name}>
                  {v.name} ({v.region_label.split(',')[0]})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="f-crop" className="block text-xs font-medium text-[#26332D] mb-1">
              Crop Type <span className="text-[#DC5555]">*</span>
            </label>
            <select
              id="f-crop"
              className="chakra-input"
              value={form.crop_type}
              onChange={(e) => setForm({ ...form, crop_type: e.target.value })}
            >
              {CROPS.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="f-qty" className="block text-xs font-medium text-[#26332D] mb-1">
              Quantity (kg) <span className="text-[#DC5555]">*</span>
            </label>
            <input
              id="f-qty"
              type="number"
              min="10"
              max="5000"
              className="chakra-input"
              required
              value={form.quantity_kg}
              onChange={(e) => setForm({ ...form, quantity_kg: e.target.value })}
            />
          </div>

          <div>
            <label htmlFor="f-date" className="block text-xs font-medium text-[#26332D] mb-1">
              Pickup Date <span className="text-[#DC5555]">*</span>
            </label>
            <input
              id="f-date"
              type="date"
              className="chakra-input"
              required
              value={form.pickup_date}
              onChange={(e) => setForm({ ...form, pickup_date: e.target.value })}
            />
          </div>

          <div>
            <label htmlFor="f-mandi" className="block text-xs font-medium text-[#26332D] mb-1">
              Destination Mandi <span className="text-[#DC5555]">*</span>
            </label>
            <select
              id="f-mandi"
              className="chakra-input"
              value={form.destination_mandi}
              onChange={(e) => setForm({ ...form, destination_mandi: e.target.value })}
            >
              {mandis.map((m) => (
                <option key={m.id} value={m.name}>
                  {m.name} ({m.region_label.split(',')[0]})
                </option>
              ))}
            </select>
          </div>

          <div className="sm:col-span-2">
            <label htmlFor="f-time" className="block text-xs font-medium text-[#26332D] mb-1">
              Preferred Pickup Window
            </label>
            <select
              id="f-time"
              className="chakra-input"
              value={form.preferred_time}
              onChange={(e) => setForm({ ...form, preferred_time: e.target.value })}
            >
              {TIMES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>
        </div>

        {previewEst && (
          <div className="rounded-lg bg-[#F5F7F4] border border-[#E2E8E2] p-3 text-xs space-y-1">
            <div className="flex justify-between font-semibold text-[#26332D]">
              <span>Estimated Pooled Cost ({previewEst.direct_km} km)</span>
              <span className="text-[#176B40] text-sm tabular-nums">
                {formatInr(previewEst.estimated_pooled_cost)}
              </span>
            </div>
            <p className="text-[#647067]">
              Vs solo vehicle estimate {formatInr(previewEst.estimated_traditional_cost)} — projected savings{' '}
              <strong className="text-[#258A4B]">{formatInr(previewEst.estimated_savings)}</strong>
            </p>
            <p className="text-[11px] text-[#647067]">{previewEst.formula}</p>
          </div>
        )}

        <button
          type="submit"
          disabled={submitting}
          className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-[#176B40] hover:bg-[#125633] text-white text-sm font-semibold disabled:opacity-50"
        >
          <Search className="w-4 h-4" />
          <span>{submitting ? 'Searching Shared Trips…' : 'FIND SHARED TRIP'}</span>
        </button>
      </form>

      {/* Matched Results & Booking Confirmation */}
      <div className="lg:col-span-6 space-y-4">
        {matchResult ? (
          <div className="bg-white border border-[#258A4B] rounded-lg shadow-card p-5 space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-[#103D2B]">
                  Shared Trip Matches for {matchResult.shipment.quantity_kg} kg {matchResult.shipment.crop_type}
                </h3>
                <p className="text-xs text-[#647067] mt-0.5">
                  Shipment #{matchResult.shipment.id} saved · Est. Pooled Cost{' '}
                  <strong className="text-[#176B40]">
                    {formatInr(matchResult.estimated_cost.estimated_pooled_cost)}
                  </strong>
                </p>
              </div>
              <StatusBadge status={matchResult.shipment.status} />
            </div>

            {matchResult.available_shared_trips.length > 0 ? (
              <div className="space-y-2.5">
                <p className="text-xs font-semibold uppercase tracking-wider text-[#647067]">
                  Available Active Trips with Spare Capacity
                </p>
                {matchResult.available_shared_trips.map((trip) => (
                  <div
                    key={trip.trip_id}
                    className="rounded-lg border border-[#E2E8E2] bg-[#F5F7F4] p-3 text-xs space-y-2"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-[#103D2B]">
                        {trip.vehicle_registration} ({trip.trip_code})
                      </span>
                      <span className="font-semibold text-[#176B40] tabular-nums">
                        {formatInr(trip.projected_farmer_cost)} (Save {formatInr(trip.projected_savings)})
                      </span>
                    </div>
                    <p className="text-[#647067]">
                      Transporter: {trip.transporter_name} · Spare: {trip.spare_capacity_kg} kg · New util:{' '}
                      <strong>{trip.projected_utilisation_pct}%</strong>
                    </p>
                    <button
                      type="button"
                      disabled={confirmingTripId !== null}
                      onClick={() => handleConfirmBooking(matchResult.shipment.id, trip.trip_id)}
                      className="w-full py-2 px-3 rounded-md bg-[#176B40] hover:bg-[#125633] text-white font-semibold"
                    >
                      {confirmingTripId === trip.trip_id
                        ? 'Confirming…'
                        : `Confirm & Join ${trip.vehicle_registration}`}
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <div className="rounded-lg bg-[#FDF4E3] border border-[#F4DAA5] p-3 text-xs text-[#26332D]">
                No currently active trip has spare capacity on this date, but{' '}
                <strong>{matchResult.compatible_shipments.length}</strong> compatible farmer shipment(s) are ready to
                pool together!
              </div>
            )}

            {matchResult.compatible_shipments.length > 0 && (
              <div>
                <p className="text-xs font-semibold text-[#26332D] mb-1.5">
                  Compatible Neighbouring Farmer Loads
                </p>
                <div className="space-y-1">
                  {matchResult.compatible_shipments.map((p) => (
                    <div
                      key={p.id}
                      className="flex justify-between text-xs px-2.5 py-1.5 rounded bg-[#F5F7F4] border border-[#E2E8E2]"
                    >
                      <span>
                        <strong>{p.farmer_name}</strong> ({p.pickup_location}) · {p.crop_type}
                      </span>
                      <span className="tabular-nums font-medium">{p.quantity_kg} kg</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <button
              type="button"
              disabled={confirmingTripId !== null}
              onClick={() => handleConfirmBooking(matchResult.shipment.id, null)}
              className="w-full py-2 px-3 rounded-lg border border-[#176B40] text-[#176B40] hover:bg-[#DDF2DF]/50 text-xs font-semibold"
            >
              Confirm Booking in Pooling Queue (Assign Next Optimal Vehicle)
            </button>
          </div>
        ) : (
          <div className="bg-white border border-[#E2E8E2] rounded-lg shadow-card p-5 space-y-3">
            <h3 className="text-sm font-semibold text-[#26332D]">How Transparent Farmer Pricing Works</h3>
            <p className="text-xs text-[#647067] leading-relaxed">
              CHAKRA splits the total outbound vehicle trip cost strictly in proportion to each farmer&apos;s cargo weight:
            </p>
            <div className="p-3 rounded-lg bg-[#F5F7F4] border border-[#E2E8E2] text-xs font-mono text-[#103D2B]">
              Farmer Cost = Outbound Trip Charge × (Farmer kg / Total Pooled kg)
            </div>
            <ul className="text-xs text-[#647067] space-y-1.5 list-disc pl-4">
              <li>Zero hidden commissions or middleman markups.</li>
              <li>Combine loads with neighbouring villages within 35 km heading to the same mandi.</li>
              <li>If a vehicle cancels, CHAKRA automatically reassigns your harvest at no extra coordination work.</li>
            </ul>
          </div>
        )}
      </div>
    </div>
  );

  const renderMyShipments = () => (
    <div className="bg-white border border-[#E2E8E2] rounded-lg shadow-card overflow-hidden">
      <div className="px-4 py-3 border-b border-[#E2E8E2] flex items-center justify-between">
        <h2 className="text-sm font-semibold text-[#26332D] flex items-center gap-2">
          <Package className="w-4 h-4 text-[#176B40]" />
          <span>Shipments for {activeFarmer}</span>
        </h2>
        <span className="text-xs text-[#647067]">{myShipments.length} record(s)</span>
      </div>
      <div tabIndex={0} role="region" aria-label="Farmer shipments table" className="chakra-table-region">
        <table className="w-full text-sm text-left border-collapse">
          <thead className="bg-[#F5F7F4] text-xs uppercase text-[#647067] border-b border-[#E2E8E2]">
            <tr>
              <th scope="col" className="py-2.5 px-4">Produce</th>
              <th scope="col" className="py-2.5 px-3 text-right">Qty</th>
              <th scope="col" className="py-2.5 px-3">Route</th>
              <th scope="col" className="py-2.5 px-3">Shared Pool &amp; Vehicle</th>
              <th scope="col" className="py-2.5 px-3 text-right">Load Share</th>
              <th scope="col" className="py-2.5 px-3 text-right">CHAKRA Cost</th>
              <th scope="col" className="py-2.5 px-3 text-right">Saved</th>
              <th scope="col" className="py-2.5 px-4">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#EEF2EE]">
            {myShipments.length === 0 ? (
              <tr>
                <td colSpan={8} className="py-8 text-center text-sm text-[#647067]">
                  No bookings found for {activeFarmer}. Book a shipment above to see pooled trips.
                </td>
              </tr>
            ) : (
              myShipments.map((s) => (
                <tr key={s.id} className="hover:bg-[#F5F7F4]/60">
                  <td className="py-2.5 px-4 font-medium text-[#26332D]">{s.crop_type}</td>
                  <td className="py-2.5 px-3 text-right tabular-nums">{s.quantity_kg} kg</td>
                  <td className="py-2.5 px-3 text-xs text-[#647067]">
                    {s.pickup_location} → {s.destination_mandi}
                  </td>
                  <td className="py-2.5 px-3 text-xs">
                    {s.vehicle_registration ? (
                      <span>
                        <strong>{s.vehicle_registration}</strong> · {s.transporter_name}
                      </span>
                    ) : (
                      <span className="text-[#647067]">Pending vehicle assignment</span>
                    )}
                  </td>
                  <td className="py-2.5 px-3 text-right tabular-nums">
                    {s.share_pct > 0 ? `${s.share_pct}%` : '—'}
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
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );

  return (
    <div className="space-y-5">
      {portalError && (
        <div className="rounded-lg bg-[#FDECEC] border border-[#F5BDBD] px-4 py-2.5 text-xs text-[#7F1D1D]">
          {portalError}
        </div>
      )}
      {/* Farmer Switcher & Welcome Banner */}
      <div className="bg-white border border-[#E2E8E2] rounded-lg p-4 shadow-card flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-[#DDF2DF] text-[#103D2B] flex items-center justify-center shrink-0">
            <Sprout className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-[#26332D]">Welcome, {activeFarmer}</h2>
            <p className="text-xs text-[#647067]">
              {myProfile?.organization || 'Farmer Portal'} · Transparent shared mandi freight
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <label htmlFor="active-farmer-select" className="text-xs font-medium text-[#647067]">
            Switch Farmer:
          </label>
          <select
            id="active-farmer-select"
            value={activeFarmer}
            onChange={(e) => setActiveFarmer(e.target.value)}
            className="border border-[#CBD5CC] rounded-lg px-2.5 py-1.5 text-xs font-semibold text-[#26332D] bg-white"
          >
            {Array.from(new Set([...farmers.map((f) => f.name), ...dashboard.pooling_rows.map((r) => r.farmer_name)])).map(
              (name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ),
            )}
          </select>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <KpiCard
          title="My Shipments"
          value={String(myShipments.length)}
          subtitle={`${myShipments.reduce((a, b) => a + b.quantity_kg, 0)} kg total booked`}
          icon={Package}
        />
        <KpiCard
          title="Total Savings"
          value={formatInr(myTotalSavings)}
          subtitle="Vs individual vehicle hire"
          icon={IndianRupee}
          highlight={myTotalSavings > 0}
        />
        <KpiCard
          title="Active Shipments"
          value={String(activeCount)}
          subtitle={dashboard.active_trip ? `Trip ${dashboard.active_trip.trip_code}` : 'None dispatched'}
          icon={Truck}
          highlight={activeCount > 0}
        />
        <KpiCard
          title="Pending Bookings"
          value={String(pendingCount)}
          subtitle="Waiting for vehicle pooling"
          icon={Clock}
        />
      </div>

      {section === 'overview' && (
        <>
          {renderBookingForm()}
          {renderMyShipments()}
          <RoundTripMap mapData={dashboard.map_data} heightClass="h-[360px]" />
        </>
      )}

      {section === 'book' && renderBookingForm()}

      {section === 'shipments' && renderMyShipments()}

      {section === 'track' && (
        <div className="space-y-4">
          <div className="bg-white border border-[#E2E8E2] rounded-lg p-4 shadow-card flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-[#26332D] flex items-center gap-2">
                <MapPin className="w-4 h-4 text-[#176B40]" />
                <span>Live Route &amp; Transporter Tracking</span>
              </h2>
              <p className="text-xs text-[#647067] mt-0.5">
                {dashboard.active_trip
                  ? `Vehicle ${dashboard.active_trip.vehicle_registration} (${dashboard.active_trip.transporter_name}) · Est. delivery same day ${myShipments[0]?.preferred_time || '06:00 AM - 08:00 AM'}`
                  : 'Waiting for admin or transporter dispatch'}
              </p>
            </div>
            {dashboard.active_trip && <StatusBadge status={dashboard.active_trip.status} />}
          </div>
          <RoundTripMap mapData={dashboard.map_data} heightClass="h-[440px]" />
        </div>
      )}

      {section === 'savings' && (
        <div className="bg-white border border-[#E2E8E2] rounded-lg shadow-card p-5 space-y-4">
          <h2 className="text-base font-semibold text-[#26332D]">Transparent Cost Breakdown</h2>
          {myShipments.map((s) => (
            <div key={s.id} className="rounded-lg border border-[#E2E8E2] bg-[#F5F7F4] p-4 space-y-2 text-xs">
              <div className="flex flex-wrap justify-between gap-2">
                <span className="font-bold text-sm text-[#103D2B]">
                  {s.crop_type} · {s.quantity_kg} kg ({s.pickup_location} → {s.destination_mandi})
                </span>
                <StatusBadge status={s.status} />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                <div className="bg-white p-2.5 rounded border border-[#E2E8E2]">
                  <p className="text-[#647067]">Estimated Traditional Solo</p>
                  <p className="text-sm font-bold text-[#26332D] mt-0.5 tabular-nums">
                    {formatInr(s.traditional_cost)}
                  </p>
                </div>
                <div className="bg-white p-2.5 rounded border border-[#E2E8E2]">
                  <p className="text-[#647067]">CHAKRA Shared Cost ({s.share_pct}% load)</p>
                  <p className="text-sm font-bold text-[#176B40] mt-0.5 tabular-nums">
                    {s.chakra_cost > 0 ? formatInr(s.chakra_cost) : 'Pending pooling'}
                  </p>
                </div>
                <div className="bg-[#DDF2DF]/60 p-2.5 rounded border border-[#BBE2C0]">
                  <p className="text-[#103D2B]">Your Net Savings</p>
                  <p className="text-sm font-bold text-[#103D2B] mt-0.5 tabular-nums">
                    {s.savings_amount > 0 ? formatInr(s.savings_amount) : '—'}
                  </p>
                </div>
              </div>
              {dashboard.active_trip && s.trip_id === dashboard.active_trip.id && (
                <p className="text-[#647067] pt-1">
                  Formula: Total Outbound Trip Cost ({formatInr(dashboard.active_trip.outbound_charge)}) × (
                  {s.quantity_kg} kg / {dashboard.active_trip.outbound_kg} kg) ={' '}
                  <strong>{formatInr(s.chakra_cost)}</strong>
                </p>
              )}
            </div>
          ))}
        </div>
      )}

      {section === 'profile' && (
        <div className="max-w-lg bg-white border border-[#E2E8E2] rounded-lg shadow-card p-5 space-y-3">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-full bg-[#103D2B] text-white flex items-center justify-center">
              <UserCheck className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-[#26332D]">{activeFarmer}</h2>
              <p className="text-xs text-[#647067]">{myProfile?.organization || 'Registered CHAKRA Farmer'}</p>
            </div>
          </div>
          <dl className="grid grid-cols-2 gap-3 text-xs pt-2 border-t border-[#EEF2EE]">
            <div>
              <dt className="text-[#647067]">Home Village</dt>
              <dd className="font-semibold text-[#26332D] mt-0.5">{myProfile?.location_name || 'Village A'}</dd>
            </div>
            <div>
              <dt className="text-[#647067]">Phone</dt>
              <dd className="font-semibold text-[#26332D] mt-0.5">{myProfile?.phone || '+91 98422 31001'}</dd>
            </div>
            <div>
              <dt className="text-[#647067]">Lifetime Pooled Shipments</dt>
              <dd className="font-semibold text-[#176B40] mt-0.5">{myProfile?.total_shipments ?? myShipments.length}</dd>
            </div>
            <div>
              <dt className="text-[#647067]">Lifetime Savings</dt>
              <dd className="font-semibold text-[#176B40] mt-0.5">
                {formatInr(myProfile?.total_savings ?? myTotalSavings)}
              </dd>
            </div>
          </dl>
          <p className="text-xs text-[#647067] inline-flex items-center gap-1.5 pt-2">
            <CheckCircle2 className="w-3.5 h-3.5 text-[#258A4B]" />
            Verified FPO member profile
          </p>
        </div>
      )}
    </div>
  );
};
