import { MapContainer, Marker, TileLayer } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import { ensureDefaultMarkerIcon } from '../../lib/leafletIcons';

ensureDefaultMarkerIcon();

export interface VenueMapProps {
  latitude: number;
  longitude: number;
  label: string;
  className?: string;
}

/** A single-marker map for one venue's location — the detail page's "where" section. */
export function VenueMap({ latitude, longitude, label, className }: VenueMapProps) {
  return (
    <MapContainer
      center={[latitude, longitude]}
      zoom={14}
      scrollWheelZoom={false}
      className={className ?? 'h-64 w-full rounded-lg'}
      aria-label={`Map showing the location of ${label}`}
    >
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      />
      <Marker position={[latitude, longitude]} />
    </MapContainer>
  );
}
