export type PortalKey = 'admin' | 'farmer' | 'transporter' | 'business';

export interface LocationItem {
  id: number;
  name: string;
  region_label: string;
  kind: 'village' | 'mandi' | 'business';
  lat: number;
  lng: number;
}

export interface ShipmentItem {
  id: number;
  farmer_id: number;
  farmer_name: string;
  farmer_org: string;
  crop_type: string;
  cargo_category: string;
  quantity_kg: number;
  pickup_location: string;
  destination_mandi: string;
  pickup_date: string;
  preferred_time: string;
  delivery_deadline: string;
  status: string;
  trip_id: number | null;
  trip_code: string | null;
  vehicle_registration: string | null;
  transporter_name: string | null;
  share_pct: number;
  chakra_cost: number;
  traditional_cost: number;
  savings_amount: number;
  is_historical: boolean;
}

export interface BusinessCargoItem {
  id: number;
  business_id: number;
  business_name: string;
  cargo_type: string;
  cargo_category: string;
  quantity_kg: number;
  pickup_location: string;
  delivery_location: string;
  required_date: string;
  status: string;
  trip_id: number | null;
  trip_code: string | null;
  vehicle_registration: string | null;
  transporter_name: string | null;
  chakra_charge: number;
  traditional_estimate: number;
  savings_amount: number;
  is_historical: boolean;
  distance_km?: number;
  estimated_return_earnings?: number;
}

export interface VehicleItem {
  id: number;
  registration: string;
  vehicle_type: string;
  capacity_kg: number;
  current_location: string;
  home_location: string;
  rate_per_km: number;
  is_available: boolean;
  is_busy: boolean;
  status_note: string;
  transporter_id: number;
  transporter_name: string;
  transporter_phone: string;
}

export interface TripItem {
  id: number;
  trip_code: string;
  trip_date: string;
  status: string;
  is_historical: boolean;
  vehicle_id: number;
  vehicle_registration: string;
  vehicle_type: string;
  vehicle_capacity_kg: number;
  vehicle_current_location: string;
  transporter_id: number | null;
  transporter_name: string;
  outbound_kg: number;
  outbound_km: number;
  outbound_utilisation_pct: number;
  outbound_charge: number;
  traditional_outbound_estimate: number;
  return_kg: number;
  return_km: number;
  return_utilisation_pct: number;
  return_charge: number;
  traditional_return_estimate: number;
  transporter_gross_earnings: number;
  platform_fee: number;
  transporter_net_earnings: number;
  empty_km_avoided: number;
  outbound_route: string[];
  return_route: string[];
  outbound_polyline: [number, number][];
  return_polyline: [number, number][];
  routing_source: string;
  routing_note: string;
  explanation: Record<string, any>;
  shipments: Array<{
    id: number;
    farmer_name: string;
    crop_type: string;
    quantity_kg: number;
    pickup_location: string;
    destination_mandi: string;
    share_pct: number;
    chakra_cost: number;
    traditional_cost: number;
    savings_amount: number;
    status: string;
  }>;
  return_cargos: Array<{
    id: number;
    business_name: string;
    cargo_type: string;
    quantity_kg: number;
    pickup_location: string;
    delivery_location: string;
    chakra_charge: number;
    traditional_estimate: number;
    savings_amount: number;
    status: string;
  }>;
}

export interface MapMarkerItem {
  name: string;
  region_label: string;
  kind: 'village' | 'mandi' | 'business';
  lat: number;
  lng: number;
  shipment_info: string;
  cargo_kg: number;
  participant: string;
}

export interface OptimisationStepItem {
  step: number;
  title: string;
  status: string;
  detail: string;
  metrics?: Record<string, any>;
}

export interface NotificationItem {
  id: number;
  target_role: string;
  severity: 'info' | 'success' | 'warning' | 'error';
  title: string;
  message: string;
  is_read: boolean;
  created_at: string | null;
}

export interface DashboardPayload {
  kpis: {
    pooled_cargo_kg: number;
    pending_cargo_kg: number;
    vehicle_utilisation_pct: number;
    return_cargo_kg: number;
    farmer_savings: number;
    traditional_total: number;
    chakra_total: number;
    savings_pct: number;
    transporter_earnings: number;
    empty_km_avoided: number;
    active_trips_count: number;
  };
  active_trip: TripItem | null;
  all_active_trips: TripItem[];
  pooling_rows: ShipmentItem[];
  pooling_totals: {
    total_kg: number;
    total_share_pct: number;
    total_chakra_cost: number;
    total_traditional_cost: number;
    total_savings: number;
  };
  vehicle_status: {
    vehicle_id: number;
    registration: string;
    vehicle_type: string;
    transporter: string;
    capacity_kg: number;
    assigned_cargo_kg: number;
    utilisation_pct: number;
    return_utilisation_pct: number;
    status: string;
    return_cargo: string;
    return_cargo_kg: number;
    outbound_route: string[];
    return_route: string[];
    outbound_km: number;
    return_km: number;
    transporter_gross_earnings: number;
    transporter_net_earnings: number;
  } | null;
  savings_comparison: {
    traditional_outbound_total: number;
    chakra_outbound_total: number;
    total_farmer_savings: number;
    savings_pct: number;
    business_return_traditional: number;
    business_return_chakra: number;
    business_return_savings: number;
    individual_farmers: Array<{
      farmer_name: string;
      crop_type: string;
      quantity_kg: number;
      traditional_cost: number;
      chakra_cost: number;
      savings_amount: number;
    }>;
  };
  map_data: {
    markers: MapMarkerItem[];
    outbound_waypoints: string[];
    return_waypoints: string[];
    outbound_polyline: [number, number][];
    return_polyline: [number, number][];
    outbound_km: number;
    return_km: number;
    routing_source: string;
    routing_note: string;
    vehicle_marker: {
      registration: string;
      vehicle_type: string;
      capacity_kg: number;
      transporter: string;
      status: string;
      location: string;
      lat: number;
      lng: number;
    } | null;
  };
  latest_optimisation: {
    id: number;
    run_type: string;
    status: string;
    steps: OptimisationStepItem[];
    summary: Record<string, any>;
    created_at: string | null;
  } | null;
  notifications: {
    unread_count: number;
    items: NotificationItem[];
  };
  vehicles: VehicleItem[];
  locations: LocationItem[];
  pricing_disclaimer: string;
}

export interface AnalyticsPayload {
  summary: {
    total_farmer_savings: number;
    total_transporter_earnings: number;
    total_cargo_kg: number;
    avg_vehicle_utilisation_pct: number;
    avg_outbound_utilisation_pct: number;
    avg_return_utilisation_pct: number;
    empty_km_avoided: number;
    pooled_shipments_count: number;
    completed_trips_count: number;
    total_valid_trips: number;
  };
  monthly_series: Array<{
    month_key: string;
    month: string;
    outbound_cargo_kg: number;
    return_cargo_kg: number;
    total_cargo_kg: number;
    farmer_savings: number;
    transporter_earnings: number;
    empty_km_avoided: number;
    vehicle_utilisation_pct: number;
    outbound_utilisation_pct: number;
    return_utilisation_pct: number;
    trips_count: number;
  }>;
  vehicle_utilisation: Array<{
    registration: string;
    outbound_utilisation_pct: number;
    return_utilisation_pct: number;
    earnings: number;
    trips: number;
  }>;
  disclaimer: string;
}
