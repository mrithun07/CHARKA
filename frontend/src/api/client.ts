import type {
  AnalyticsPayload,
  BusinessCargoItem,
  DashboardPayload,
  LocationItem,
  ShipmentItem,
  TripItem,
  VehicleItem,
} from '../types/chakra';

function resolveApiBase(): string {
  const raw = (import.meta.env.VITE_API_BASE_URL || '').trim().replace(/\/+$/, '');
  if (!raw) return '/api';
  return raw.endsWith('/api') ? raw : `${raw}/api`;
}

export const API_BASE = resolveApiBase();

function assertDashboardPayload(data: unknown): DashboardPayload {
  if (!data || typeof data !== 'object') {
    throw new Error('Dashboard API returned an invalid non-object payload.');
  }
  const d = data as Partial<DashboardPayload>;
  if (
    !d.kpis ||
    !Array.isArray(d.pooling_rows) ||
    !d.pooling_totals ||
    !d.savings_comparison ||
    !d.map_data ||
    !Array.isArray(d.map_data.markers) ||
    !d.notifications ||
    !Array.isArray(d.notifications.items) ||
    !Array.isArray(d.vehicles) ||
    !Array.isArray(d.locations)
  ) {
    throw new Error(
      `Dashboard response from ${API_BASE}/dashboard is missing required fields. Verify your backend service is up and updated.`,
    );
  }
  return d as DashboardPayload;
}

function assertAnalyticsPayload(data: unknown): AnalyticsPayload {
  if (!data || typeof data !== 'object') {
    throw new Error('Analytics API returned an invalid payload.');
  }
  const a = data as Partial<AnalyticsPayload>;
  if (!a.summary || !Array.isArray(a.monthly_series) || !Array.isArray(a.vehicle_utilisation)) {
    throw new Error(`Analytics response from ${API_BASE}/analytics is missing required chart data.`);
  }
  return a as AnalyticsPayload;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      headers: { 'Content-Type': 'application/json', ...(init?.headers || {}) },
      ...init,
    });
  } catch (networkErr: any) {
    throw new Error(
      `Network error reaching ${API_BASE}${path}: ${networkErr?.message || 'Backend unreachable (check server & CORS)'}`,
    );
  }

  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  const rawText = await res.text();
  const trimmed = rawText.trim();

  let parsed: any = undefined;
  let jsonValid = false;
  if (trimmed.length > 0 && !trimmed.startsWith('<')) {
    try {
      parsed = JSON.parse(trimmed);
      jsonValid = true;
    } catch {
      jsonValid = false;
    }
  }

  if (!res.ok) {
    const detail =
      jsonValid && typeof parsed?.detail === 'string'
        ? parsed.detail
        : `Request to ${path} failed (HTTP ${res.status}${res.statusText ? ` ${res.statusText}` : ''})`;
    throw new Error(detail);
  }

  if (!jsonValid || contentType.includes('text/html') || trimmed.startsWith('<')) {
    throw new Error(
      `Expected JSON from ${API_BASE}${path}, but received ${contentType || 'non-JSON/HTML'}. ` +
        'Check that VITE_API_BASE_URL is configured with your Render backend URL.',
    );
  }

  return parsed as T;
}

export const formatInr = (value: number | undefined | null): string =>
  `₹${Math.round(value || 0).toLocaleString('en-IN')}`;

export const chakraApi = {
  getDashboard: async () => assertDashboardPayload(await request<DashboardPayload>('/dashboard')),
  runOptimisation: async () => {
    const res = await request<{
      status: string;
      steps: any[];
      summary: Record<string, any>;
      dashboard: DashboardPayload;
    }>('/optimisation/run', { method: 'POST' });
    return { ...res, dashboard: assertDashboardPayload(res.dashboard) };
  },
  resetDemo: async () => {
    const res = await request<{ status: string; message: string; dashboard: DashboardPayload }>(
      '/optimisation/reset',
      { method: 'POST' },
    );
    return { ...res, dashboard: assertDashboardPayload(res.dashboard) };
  },
  simulateCancellation: async (payload: { trip_id?: number; vehicle_id?: number; reason?: string }) => {
    const res = await request<{ recovery: Record<string, any>; dashboard: DashboardPayload }>(
      '/cancellation/simulate',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
    );
    return { ...res, dashboard: assertDashboardPayload(res.dashboard) };
  },
  markNotificationsRead: () => request<{ status: string }>('/notifications/read-all', { method: 'POST' }),

  // Shipments (Farmer Portal & Admin)
  listShipments: (farmerName?: string, includeHistorical = false) => {
    const params = new URLSearchParams();
    if (farmerName) params.set('farmer_name', farmerName);
    if (includeHistorical) params.set('include_historical', 'true');
    const qs = params.toString();
    return request<ShipmentItem[]>(qs ? `/shipments?${qs}` : '/shipments');
  },
  estimateShipment: (pickup_location: string, destination_mandi: string, quantity_kg: number) =>
    request<{
      direct_km: number;
      estimated_traditional_cost: number;
      estimated_pooled_cost: number;
      estimated_savings: number;
      formula: string;
      disclaimer: string;
    }>(
      `/shipments/estimate?pickup_location=${encodeURIComponent(pickup_location)}&destination_mandi=${encodeURIComponent(destination_mandi)}&quantity_kg=${quantity_kg}`,
    ),
  createShipment: (body: {
    farmer_name: string;
    village: string;
    crop_type: string;
    quantity_kg: number;
    pickup_date: string;
    destination_mandi: string;
    preferred_time: string;
  }) =>
    request<{
      shipment: ShipmentItem;
      estimated_cost: Record<string, any>;
      compatible_shipments: any[];
      available_shared_trips: any[];
    }>('/shipments', { method: 'POST', body: JSON.stringify(body) }),
  confirmShipment: (shipmentId: number, tripId: number | null) =>
    request<{ status: string; trip_code?: string; message?: string }>(`/shipments/${shipmentId}/confirm`, {
      method: 'POST',
      body: JSON.stringify({ trip_id: tripId }),
    }),

  // Vehicles & Transporter Portal
  listVehicles: (transporterName?: string) =>
    request<VehicleItem[]>(
      transporterName ? `/vehicles?transporter_name=${encodeURIComponent(transporterName)}` : '/vehicles',
    ),
  createVehicle: (body: {
    transporter_name: string;
    registration: string;
    vehicle_type: string;
    capacity_kg: number;
    current_location: string;
    rate_per_km: number;
  }) => request<VehicleItem>('/vehicles', { method: 'POST', body: JSON.stringify(body) }),
  updateVehicle: (id: number, body: Partial<VehicleItem>) =>
    request<VehicleItem>(`/vehicles/${id}`, { method: 'PUT', body: JSON.stringify(body) }),
  listTrips: (includeHistorical = false) =>
    request<TripItem[]>(`/trips?include_historical=${includeHistorical}`),
  getTransporterLoads: () =>
    request<{ available_load_groups: any[]; return_cargo_marketplace: BusinessCargoItem[] }>('/transporter/loads'),
  acceptLoadGroup: (vehicle_id: number, shipment_ids: number[]) =>
    request<{ status: string; trip_id: number; trip_code: string }>('/transporter/loads/accept', {
      method: 'POST',
      body: JSON.stringify({ vehicle_id, shipment_ids }),
    }),
  acceptTrip: (tripId: number) => request<{ status: string }>(`/trips/${tripId}/accept`, { method: 'POST' }),
  rejectTrip: (tripId: number) =>
    request<{ status: string; recovery: Record<string, any> }>(`/trips/${tripId}/reject`, { method: 'POST' }),
  completeTrip: (tripId: number) => request<{ status: string }>(`/trips/${tripId}/complete`, { method: 'POST' }),

  // Business Portal
  listBusinessCargo: (businessName?: string) =>
    request<BusinessCargoItem[]>(
      businessName ? `/business/cargo?business_name=${encodeURIComponent(businessName)}` : '/business/cargo',
    ),
  getReturningVehicles: (pickup: string, delivery: string, kg: number, date: string) =>
    request<any[]>(
      `/business/returning-vehicles?pickup_location=${encodeURIComponent(pickup)}&delivery_location=${encodeURIComponent(delivery)}&quantity_kg=${kg}&required_date=${encodeURIComponent(date)}`,
    ),
  createBusinessCargo: (body: {
    business_name: string;
    cargo_type: string;
    quantity_kg: number;
    pickup_location: string;
    delivery_location: string;
    required_date: string;
  }) =>
    request<{
      cargo: BusinessCargoItem;
      estimated_cost: Record<string, any>;
      available_returning_vehicles: any[];
    }>('/business/cargo', { method: 'POST', body: JSON.stringify(body) }),
  bookReturnVehicle: (cargoId: number, tripId: number) =>
    request<{ status: string; cargo: BusinessCargoItem }>(`/business/cargo/${cargoId}/book`, {
      method: 'POST',
      body: JSON.stringify({ trip_id: tripId }),
    }),

  // Analytics, Users, Locations & Settings
  getAnalytics: async () => assertAnalyticsPayload(await request<AnalyticsPayload>('/analytics')),
  listFarmers: () => request<any[]>('/farmers'),
  listTransporters: () => request<any[]>('/transporters'),
  listBusinesses: () => request<any[]>('/businesses'),
  listUsers: () => request<any[]>('/users'),
  listLocations: () => request<LocationItem[]>('/locations'),
  getPricingSettings: () => request<Record<string, any>>('/settings/pricing'),
  updatePricingSettings: (body: Record<string, number>) =>
    request<{ status: string; config: Record<string, number> }>('/settings/pricing', {
      method: 'PUT',
      body: JSON.stringify(body),
    }),
};
