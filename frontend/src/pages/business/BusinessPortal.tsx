import React, { useEffect, useMemo, useState } from 'react';
import {
  Building2,
  ClipboardCheck,
  IndianRupee,
  MapPin,
  Package,
  PlusCircle,
  Truck,
} from 'lucide-react';
import { chakraApi, formatInr } from '../../api/client';
import type { BusinessCargoItem, DashboardPayload } from '../../types/chakra';
import { KpiCard } from '../../components/KpiCard';
import { StatusBadge } from '../../components/StatusBadge';
import { RoundTripMap } from '../../components/RoundTripMap';

interface BusinessPortalProps {
  section: 'overview' | 'book' | 'vehicles' | 'bookings' | 'track' | 'billing';
  dashboard: DashboardPayload;
  onRefresh: () => Promise<void>;
  notify: (kind: 'success' | 'info' | 'warning' | 'error', title: string, detail?: string) => void;
}

const CARGO_TYPES = ['Fertiliser', 'Seeds', 'Pesticide', 'Animal Feed', 'Farm Tools'];

export const BusinessPortal: React.FC<BusinessPortalProps> = ({
  section,
  dashboard,
  onRefresh,
  notify,
}) => {
  const [businesses, setBusinesses] = useState<any[]>([]);
  const [activeBusiness, setActiveBusiness] = useState('GreenGrow Agro');
  const [portalError, setPortalError] = useState('');
  const [cargos, setCargos] = useState<BusinessCargoItem[]>([]);
  const [returningVehicles, setReturningVehicles] = useState<any[]>([]);
  const [createdResult, setCreatedResult] = useState<{
    cargo: BusinessCargoItem;
    estimated_cost: Record<string, any>;
    available_returning_vehicles: any[];
  } | null>(null);

  const [form, setForm] = useState({
    business_name: 'GreenGrow Agro',
    cargo_type: 'Fertiliser',
    quantity_kg: '300',
    pickup_location: 'Mandi',
    delivery_location: 'Rural Business',
    required_date: '2026-12-05',
  });
  const [busy, setBusy] = useState(false);

  const loadBusinessData = async () => {
    try {
      const [bList, cList, rVeh] = await Promise.all([
        chakraApi.listBusinesses(),
        chakraApi.listBusinessCargo(),
        chakraApi.getReturningVehicles(
          form.pickup_location,
          form.delivery_location,
          Number(form.quantity_kg) || 300,
          form.required_date,
        ),
      ]);
      setBusinesses(Array.isArray(bList) ? bList : []);
      setCargos(Array.isArray(cList) ? cList : []);
      setReturningVehicles(Array.isArray(rVeh) ? rVeh : []);
      setPortalError('');
    } catch (err: any) {
      setPortalError(err?.message || 'Unable to load business cargo and returning vehicle data.');
    }
  };

  useEffect(() => {
    loadBusinessData();
  }, [dashboard, form.pickup_location, form.delivery_location, form.quantity_kg, form.required_date]);

  useEffect(() => {
    setForm((f) => ({ ...f, business_name: activeBusiness }));
  }, [activeBusiness]);

  const myCargos = useMemo(
    () => cargos.filter((c) => c.business_name.toLowerCase() === activeBusiness.toLowerCase()),
    [cargos, activeBusiness],
  );
  const totalSavings = myCargos.reduce((a, c) => a + (c.savings_amount || 0), 0);
  const totalSpend = myCargos.reduce((a, c) => a + (c.chakra_charge || 0), 0);

  const handleCreateRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await chakraApi.createBusinessCargo({
        business_name: form.business_name.trim(),
        cargo_type: form.cargo_type,
        quantity_kg: Number(form.quantity_kg),
        pickup_location: form.pickup_location,
        delivery_location: form.delivery_location,
        required_date: form.required_date,
      });
      setActiveBusiness(res.cargo.business_name);
      setCreatedResult(res);
      await onRefresh();
      await loadBusinessData();
      notify(
        'success',
        'Return Cargo Request Created',
        `${res.available_returning_vehicles.length} returning vehicle(s) available for booking.`,
      );
    } catch (err: any) {
      notify('error', 'Failed to create cargo request', err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleBookVehicle = async (cargoId: number, tripId: number) => {
    setBusy(true);
    try {
      const res = await chakraApi.bookReturnVehicle(cargoId, tripId);
      setCreatedResult(null);
      await onRefresh();
      await loadBusinessData();
      notify(
        'success',
        'Return Vehicle Booked',
        `Assigned ${res.cargo.vehicle_registration} at ${formatInr(res.cargo.chakra_charge)}.`,
      );
    } catch (err: any) {
      notify('error', 'Booking failed', err.message);
    } finally {
      setBusy(false);
    }
  };

  const renderRequestForm = () => (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      <form
        onSubmit={handleCreateRequest}
        className="lg:col-span-6 bg-white border border-[#E2E8E2] rounded-lg shadow-card p-5 space-y-4"
      >
        <div>
          <h2 className="text-base font-semibold text-[#26332D] flex items-center gap-2">
            <PlusCircle className="w-4 h-4 text-[#176B40]" />
            <span>Create Return Cargo Request</span>
          </h2>
          <p className="text-xs text-[#647067] mt-0.5">
            Book vehicles returning from mandis at discounted backhaul rates
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div>
            <label htmlFor="b-name" className="block text-xs font-medium mb-1">
              Business Name
            </label>
            <input
              id="b-name"
              className="chakra-input"
              required
              value={form.business_name}
              onChange={(e) => setForm({ ...form, business_name: e.target.value })}
            />
          </div>
          <div>
            <label htmlFor="b-type" className="block text-xs font-medium mb-1">
              Cargo Type
            </label>
            <select
              id="b-type"
              className="chakra-input"
              value={form.cargo_type}
              onChange={(e) => setForm({ ...form, cargo_type: e.target.value })}
            >
              {CARGO_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="b-qty" className="block text-xs font-medium mb-1">
              Quantity (kg)
            </label>
            <input
              id="b-qty"
              type="number"
              min="20"
              max="5000"
              className="chakra-input"
              required
              value={form.quantity_kg}
              onChange={(e) => setForm({ ...form, quantity_kg: e.target.value })}
            />
          </div>
          <div>
            <label htmlFor="b-date" className="block text-xs font-medium mb-1">
              Required Date
            </label>
            <input
              id="b-date"
              type="date"
              className="chakra-input"
              required
              value={form.required_date}
              onChange={(e) => setForm({ ...form, required_date: e.target.value })}
            />
          </div>
          <div>
            <label htmlFor="b-pick" className="block text-xs font-medium mb-1">
              Pickup Location (Mandi / Hub)
            </label>
            <select
              id="b-pick"
              className="chakra-input"
              value={form.pickup_location}
              onChange={(e) => setForm({ ...form, pickup_location: e.target.value })}
            >
              {dashboard.locations.map((l) => (
                <option key={l.id} value={l.name}>
                  {l.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="b-deliv" className="block text-xs font-medium mb-1">
              Delivery Location
            </label>
            <select
              id="b-deliv"
              className="chakra-input"
              value={form.delivery_location}
              onChange={(e) => setForm({ ...form, delivery_location: e.target.value })}
            >
              {dashboard.locations.map((l) => (
                <option key={l.id} value={l.name}>
                  {l.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <button
          type="submit"
          disabled={busy}
          className="w-full py-2.5 px-4 rounded-lg bg-[#176B40] hover:bg-[#125633] text-white text-sm font-semibold disabled:opacity-50"
        >
          {busy ? 'Creating Request…' : 'Create Return Cargo Request & Find Vehicles'}
        </button>
      </form>

      <div className="lg:col-span-6 bg-white border border-[#E2E8E2] rounded-lg shadow-card p-5 space-y-3">
        <h3 className="text-sm font-semibold text-[#26332D] flex items-center gap-2">
          <Truck className="w-4 h-4 text-[#176B40]" />
          <span>
            Available Returning Vehicles (
            {createdResult ? createdResult.available_returning_vehicles.length : returningVehicles.length})
          </span>
        </h3>

        {createdResult && (
          <div className="p-3 rounded-lg bg-[#DDF2DF]/60 border border-[#BBE2C0] text-xs">
            <p className="font-semibold text-[#103D2B]">
              Request #{createdResult.cargo.id} created: {createdResult.cargo.quantity_kg} kg{' '}
              {createdResult.cargo.cargo_type}
            </p>
            <p className="text-[#26332D] mt-0.5">
              Est. Backhaul Charge: <strong>{formatInr(createdResult.estimated_cost.estimated_chakra_charge)}</strong>{' '}
              vs Standalone {formatInr(createdResult.estimated_cost.traditional_estimate)}
            </p>
          </div>
        )}

        {(createdResult ? createdResult.available_returning_vehicles : returningVehicles).length === 0 ? (
          <p className="text-xs text-[#647067] py-4">
            No active vehicles returning on this corridor right now. Run CHAKRA Optimisation on the Admin Command Centre
            or wait for outbound mandi dispatches.
          </p>
        ) : (
          <div className="space-y-2.5">
            {(createdResult ? createdResult.available_returning_vehicles : returningVehicles).map((rv) => {
              const bookTargetCargo = createdResult?.cargo || myCargos.find((c) => c.status === 'pending');
              return (
                <div
                  key={rv.trip_id}
                  className="rounded-lg border border-[#E2E8E2] bg-[#F5F7F4] p-3 text-xs space-y-1.5"
                >
                  <div className="flex justify-between font-bold text-[#103D2B]">
                    <span>
                      {rv.vehicle_registration} ({rv.vehicle_type})
                    </span>
                    <span className="text-[#176B40] tabular-nums">
                      {formatInr(rv.estimated_chakra_charge)} (Save {formatInr(rv.estimated_savings)})
                    </span>
                  </div>
                  <p className="text-[#26332D]">
                    Transporter: {rv.transporter_name} · Arriving at {rv.arriving_at} · Spare return capacity:{' '}
                    <strong>{rv.spare_return_kg} kg</strong>
                  </p>
                  {bookTargetCargo && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleBookVehicle(bookTargetCargo.id, rv.trip_id)}
                      className="w-full py-2 rounded-md bg-[#176B40] hover:bg-[#125633] text-white font-semibold mt-1"
                    >
                      Book {rv.vehicle_registration} for {bookTargetCargo.cargo_type} ({bookTargetCargo.quantity_kg} kg)
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );

  const renderBookingsTable = () => (
    <div className="bg-white border border-[#E2E8E2] rounded-lg shadow-card overflow-hidden">
      <div className="px-4 py-3 border-b border-[#E2E8E2] flex items-center justify-between">
        <h2 className="text-sm font-semibold text-[#26332D] flex items-center gap-2">
          <ClipboardCheck className="w-4 h-4 text-[#176B40]" />
          <span>Return Cargo Bookings ({myCargos.length})</span>
        </h2>
      </div>
      <div tabIndex={0} role="region" aria-label="Business bookings table" className="chakra-table-region">
        <table className="w-full text-sm text-left border-collapse">
          <thead className="bg-[#F5F7F4] text-xs uppercase text-[#647067] border-b border-[#E2E8E2]">
            <tr>
              <th scope="col" className="py-2.5 px-4">Cargo</th>
              <th scope="col" className="py-2.5 px-3 text-right">Weight</th>
              <th scope="col" className="py-2.5 px-3">Route</th>
              <th scope="col" className="py-2.5 px-3">Date</th>
              <th scope="col" className="py-2.5 px-3">Vehicle</th>
              <th scope="col" className="py-2.5 px-3 text-right">CHAKRA Cost</th>
              <th scope="col" className="py-2.5 px-3 text-right">Savings</th>
              <th scope="col" className="py-2.5 px-4">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#EEF2EE]">
            {myCargos.map((c) => (
              <tr key={c.id} className="hover:bg-[#F5F7F4]/60">
                <td className="py-2.5 px-4 font-medium text-[#26332D]">{c.cargo_type}</td>
                <td className="py-2.5 px-3 text-right tabular-nums">{c.quantity_kg} kg</td>
                <td className="py-2.5 px-3 text-xs text-[#647067]">
                  {c.pickup_location} → {c.delivery_location}
                </td>
                <td className="py-2.5 px-3 text-xs tabular-nums">{c.required_date}</td>
                <td className="py-2.5 px-3 text-xs font-medium text-[#103D2B]">
                  {c.vehicle_registration ? `${c.vehicle_registration} (${c.trip_code})` : 'Pending vehicle'}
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
            <Building2 className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-[#26332D]">{activeBusiness}</h2>
            <p className="text-xs text-[#647067]">
              Rural Business Portal · Affordable inbound supply delivery on returning vehicles
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <label htmlFor="active-biz-sel" className="text-xs font-medium text-[#647067]">
            Switch Business:
          </label>
          <select
            id="active-biz-sel"
            value={activeBusiness}
            onChange={(e) => setActiveBusiness(e.target.value)}
            className="border border-[#CBD5CC] rounded-lg px-2.5 py-1.5 text-xs font-semibold bg-white"
          >
            {Array.from(new Set([...businesses.map((b) => b.name), ...cargos.map((c) => c.business_name)])).map(
              (name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ),
            )}
          </select>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <KpiCard
          title="Cargo Requests"
          value={String(myCargos.length)}
          subtitle={`${myCargos.reduce((a, c) => a + c.quantity_kg, 0)} kg inbound freight`}
          icon={Package}
        />
        <KpiCard
          title="Returning Vehicles Ready"
          value={String(returningVehicles.length)}
          subtitle="Active mandi-to-village slots"
          icon={Truck}
          highlight={returningVehicles.length > 0}
        />
        <KpiCard
          title="Backhaul Spend"
          value={formatInr(totalSpend)}
          subtitle="Calculated return leg freight"
          icon={IndianRupee}
        />
        <KpiCard
          title="Estimated Savings"
          value={formatInr(totalSavings)}
          subtitle="Vs standalone inbound truck"
          icon={IndianRupee}
          highlight={totalSavings > 0}
        />
      </div>

      {section === 'overview' && (
        <>
          {renderRequestForm()}
          {renderBookingsTable()}
          <RoundTripMap mapData={dashboard.map_data} heightClass="h-[360px]" />
        </>
      )}
      {section === 'book' && renderRequestForm()}
      {section === 'vehicles' && (
        <div className="bg-white border border-[#E2E8E2] rounded-lg shadow-card p-5 space-y-3">
          <h2 className="text-sm font-semibold text-[#26332D]">Available Returning Vehicles</h2>
          {returningVehicles.length === 0 ? (
            <p className="text-xs text-[#647067]">
              No active returning trips right now. Run CHAKRA Optimisation from Admin Command Centre to dispatch
              vehicles.
            </p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {returningVehicles.map((rv) => (
                <div key={rv.trip_id} className="rounded-lg border border-[#E2E8E2] bg-[#F5F7F4] p-4 text-xs space-y-1.5">
                  <div className="flex justify-between font-bold text-[#103D2B] text-sm">
                    <span>{rv.vehicle_registration}</span>
                    <span className="text-[#176B40]">{formatInr(rv.estimated_chakra_charge)}</span>
                  </div>
                  <p>
                    {rv.vehicle_type} · {rv.transporter_name} · Spare Return Capacity:{' '}
                    <strong>{rv.spare_return_kg} kg</strong>
                  </p>
                  <p className="text-[#647067]">
                    Route: {rv.arriving_at} → {rv.home_location} ({rv.estimated_return_km} km)
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
      {section === 'bookings' && renderBookingsTable()}
      {section === 'track' && (
        <div className="space-y-4">
          <div className="bg-white border border-[#E2E8E2] rounded-lg p-4 shadow-card flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-[#26332D] flex items-center gap-2">
                <MapPin className="w-4 h-4 text-[#176B40]" />
                <span>Track Inbound Return Delivery</span>
              </h2>
              <p className="text-xs text-[#647067] mt-0.5">
                Dashed yellow-green line shows your returning cargo route from Mandi to {form.delivery_location}
              </p>
            </div>
          </div>
          <RoundTripMap mapData={dashboard.map_data} heightClass="h-[440px]" />
        </div>
      )}
      {section === 'billing' && (
        <div className="bg-white border border-[#E2E8E2] rounded-lg shadow-card p-5 space-y-4">
          <h2 className="text-base font-semibold text-[#26332D]">Return Freight Billing Summary</h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="p-3.5 rounded-lg bg-[#F5F7F4] border border-[#E2E8E2]">
              <p className="text-xs text-[#647067]">Standalone Carrier Estimate</p>
              <p className="text-lg font-bold text-[#26332D] mt-1 tabular-nums">
                {formatInr(myCargos.reduce((a, c) => a + c.traditional_estimate, 0))}
              </p>
            </div>
            <div className="p-3.5 rounded-lg bg-[#F5F7F4] border border-[#E2E8E2]">
              <p className="text-xs text-[#647067]">CHAKRA Backhaul Charge</p>
              <p className="text-lg font-bold text-[#176B40] mt-1 tabular-nums">{formatInr(totalSpend)}</p>
            </div>
            <div className="p-3.5 rounded-lg bg-[#DDF2DF]/60 border border-[#BBE2C0]">
              <p className="text-xs text-[#103D2B] font-medium">Total Business Savings</p>
              <p className="text-lg font-bold text-[#103D2B] mt-1 tabular-nums">{formatInr(totalSavings)}</p>
            </div>
          </div>
          <p className="text-xs text-[#647067]">{dashboard.pricing_disclaimer}</p>
        </div>
      )}
    </div>
  );
};
