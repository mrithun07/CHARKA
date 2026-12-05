import React, { useEffect } from 'react';
import { CircleMarker, MapContainer, Polyline, Popup, TileLayer, Tooltip, useMap } from 'react-leaflet';
import L from 'leaflet';
import { Navigation, Route as RouteIcon } from 'lucide-react';
import type { DashboardPayload } from '../types/chakra';

function FitRouteBounds({ mapData }: { mapData: DashboardPayload['map_data'] }) {
  const map = useMap();
  useEffect(() => {
    const coords: [number, number][] = [];
    mapData.markers.forEach((m) => coords.push([m.lat, m.lng]));
    mapData.outbound_polyline.forEach((p) => coords.push(p));
    mapData.return_polyline.forEach((p) => coords.push(p));
    if (coords.length >= 2) {
      const bounds = L.latLngBounds(coords);
      map.fitBounds(bounds, { padding: [36, 36], maxZoom: 12 });
    }
  }, [map, mapData]);
  return null;
}

const MARKER_COLORS = {
  village: { stroke: '#103D2B', fill: '#258A4B', label: 'Farmer Village' },
  mandi: { stroke: '#103D2B', fill: '#176B40', label: 'Mandi Market' },
  business: { stroke: '#9A630E', fill: '#E9A23B', label: 'Rural Business' },
};

export const RoundTripMap: React.FC<{
  mapData: DashboardPayload['map_data'];
  heightClass?: string;
}> = ({ mapData, heightClass = 'h-[430px]' }) => {
  const hasRoute = mapData.outbound_polyline.length > 1;
  const hasReturn = mapData.return_polyline.length > 1;
  const totalKm = Math.round((mapData.outbound_km + mapData.return_km) * 10) / 10;

  return (
    <section className="bg-white border border-[#E2E8E2] rounded-lg shadow-card overflow-hidden flex flex-col">
      <div className="px-4 py-3 border-b border-[#E2E8E2] flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-[#26332D] flex items-center gap-2">
            <RouteIcon className="w-4 h-4 text-[#176B40]" />
            <span>Optimised Round-Trip Route</span>
          </h2>
          <p className="text-xs text-[#647067] mt-0.5">
            {hasRoute
              ? `Outbound: ${mapData.outbound_waypoints.join(' → ')}${
                  hasReturn ? `  |  Return: ${mapData.return_waypoints.join(' → ')}` : ''
                }`
              : 'Villages A, B, C, Mandi & Rural Business plotted — run optimisation to connect route'}
          </p>
        </div>

        <span
          className={`text-[11px] font-medium px-2.5 py-1 rounded-full border ${
            mapData.routing_source === 'osrm'
              ? 'bg-[#DDF2DF] text-[#103D2B] border-[#BBE2C0]'
              : 'bg-[#F5F7F4] text-[#647067] border-[#E2E8E2]'
          }`}
          title={mapData.routing_note}
        >
          {mapData.routing_source === 'osrm'
            ? 'OSRM Road Routing'
            : mapData.routing_source === 'awaiting_optimisation'
            ? 'Awaiting Optimisation'
            : 'Haversine × 1.3 Fallback'}
        </span>
      </div>

      <div className={`relative w-full ${heightClass}`}>
        <MapContainer
          center={[10.75, 77.06]}
          zoom={11}
          scrollWheelZoom={true}
          className="w-full h-full"
        >
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />
          <FitRouteBounds mapData={mapData} />

          {/* Outbound Route: Solid Green */}
          {hasRoute && (
            <Polyline
              positions={mapData.outbound_polyline}
              interactive={false}
              pathOptions={{ color: '#176B40', weight: 5, opacity: 0.92 }}
            />
          )}

          {/* Return Route: Dashed Yellow-Green */}
          {hasReturn && (
            <Polyline
              positions={mapData.return_polyline}
              interactive={false}
              pathOptions={{ color: '#86B027', weight: 4.5, opacity: 0.95, dashArray: '9 7' }}
            />
          )}

          {/* Location Markers */}
          {mapData.markers.map((m) => {
            const palette = MARKER_COLORS[m.kind] || MARKER_COLORS.village;
            return (
              <CircleMarker
                key={m.name}
                center={[m.lat, m.lng]}
                radius={m.kind === 'mandi' ? 11 : 9.5}
                interactive={true}
                pathOptions={{
                  color: palette.stroke,
                  weight: 2.5,
                  fillColor: palette.fill,
                  fillOpacity: 0.92,
                }}
              >
                <Tooltip direction="top" offset={[0, -11]} permanent interactive={false}>
                  <span className="text-[11px] font-semibold text-[#26332D] pointer-events-none">{m.name}</span>
                </Tooltip>
                <Popup>
                  <div className="min-w-[200px] text-xs space-y-1">
                    <div className="flex items-center justify-between gap-2 border-b border-[#E2E8E2] pb-1">
                      <span className="font-bold text-[#103D2B] text-sm">{m.name}</span>
                      <span className="px-1.5 py-0.5 rounded bg-[#DDF2DF] text-[#103D2B] text-[10px] font-semibold">
                        {palette.label}
                      </span>
                    </div>
                    <p className="text-[#647067]">{m.region_label}</p>
                    <p>
                      <span className="font-semibold text-[#26332D]">Participant:</span> {m.participant}
                    </p>
                    <p>
                      <span className="font-semibold text-[#26332D]">Shipment:</span> {m.shipment_info}
                    </p>
                    <p>
                      <span className="font-semibold text-[#26332D]">Cargo:</span>{' '}
                      <span className="font-semibold text-[#176B40]">{m.cargo_kg} kg</span>
                    </p>
                  </div>
                </Popup>
              </CircleMarker>
            );
          })}

          {/* Assigned Vehicle Marker */}
          {mapData.vehicle_marker && (
            <CircleMarker
              center={[mapData.vehicle_marker.lat, mapData.vehicle_marker.lng]}
              radius={7}
              pathOptions={{
                color: '#103D2B',
                weight: 3,
                fillColor: '#FFFFFF',
                fillOpacity: 1,
              }}
            >
              <Tooltip direction="right" offset={[6, 0]}>
                <span className="text-[11px] font-bold text-[#103D2B]">
                  {mapData.vehicle_marker.registration}
                </span>
              </Tooltip>
              <Popup>
                <div className="text-xs space-y-1 min-w-[180px]">
                  <p className="font-bold text-sm text-[#103D2B]">{mapData.vehicle_marker.registration}</p>
                  <p>
                    <span className="font-semibold">Vehicle:</span> {mapData.vehicle_marker.vehicle_type} (
                    {mapData.vehicle_marker.capacity_kg} kg)
                  </p>
                  <p>
                    <span className="font-semibold">Transporter:</span> {mapData.vehicle_marker.transporter}
                  </p>
                  <p>
                    <span className="font-semibold">Stationed / Active at:</span> {mapData.vehicle_marker.location}
                  </p>
                  <p>
                    <span className="font-semibold">Status:</span> {mapData.vehicle_marker.status}
                  </p>
                </div>
              </Popup>
            </CircleMarker>
          )}
        </MapContainer>
      </div>

      {/* Legend + Route Distance Strip */}
      <div className="px-4 py-2.5 bg-[#F5F7F4] border-t border-[#E2E8E2] flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-4 text-[#26332D]">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-5 h-1 bg-[#176B40] rounded inline-block" />
            <span>Outbound Route</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-5 h-0 border-t-[3px] border-dashed border-[#86B027] inline-block" />
            <span>Return Route</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#258A4B] border border-[#103D2B] inline-block" />
            <span>Villages</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#176B40] border border-[#103D2B] inline-block" />
            <span>Mandi</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#E9A23B] border border-[#9A630E] inline-block" />
            <span>Rural Business</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-white border-2 border-[#103D2B] inline-block" />
            <span>Vehicle</span>
          </span>
        </div>

        <div className="flex items-center gap-3 tabular-nums font-medium text-[#26332D]">
          <span className="inline-flex items-center gap-1">
            <Navigation className="w-3.5 h-3.5 text-[#176B40]" />
            Outbound: <strong>{mapData.outbound_km} km</strong>
          </span>
          <span>·</span>
          <span>
            Return: <strong>{mapData.return_km} km</strong>
          </span>
          <span>·</span>
          <span className="text-[#176B40] font-semibold">Total: {totalKm} km</span>
        </div>
      </div>
    </section>
  );
};
