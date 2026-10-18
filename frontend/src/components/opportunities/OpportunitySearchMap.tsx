import { useEffect, useRef, useState } from 'react';
import { MapContainer, Marker, Popup, TileLayer, useMap, useMapEvents } from 'react-leaflet';
import MarkerClusterGroup from 'react-leaflet-cluster';
import { Link } from 'react-router-dom';
import 'leaflet/dist/leaflet.css';
import 'leaflet.markercluster/dist/MarkerCluster.css';
import 'leaflet.markercluster/dist/MarkerCluster.Default.css';
import type { OpportunityMapPinResponse } from '../../api/search';
import { ensureDefaultMarkerIcon } from '../../lib/leafletIcons';
import { formatCost } from '../../lib/format';
import { Button } from '../ui/Button';

ensureDefaultMarkerIcon();

const UK_CENTRE: [number, number] = [54.5, -3];
const DEFAULT_ZOOM = 6;

export interface OpportunitySearchMapProps {
  pins: OpportunityMapPinResponse[];
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  onSearchThisArea: (bbox: string) => void;
  className?: string;
}

/** Notifies the parent once the user pans/zooms, so a "Search this area" affordance can appear. */
function MapEvents({ onMoved }: { onMoved: () => void }) {
  useMapEvents({
    moveend: onMoved,
    zoomend: onMoved,
  });
  return null;
}

/** Recentres the map when the pin set changes because of a new search (not a manual pan). */
function FitBoundsOnPins({ pins }: { pins: OpportunityMapPinResponse[] }) {
  const map = useMap();
  const pinKey = pins.map((pin) => pin.id).join(',');

  useEffect(() => {
    if (pins.length === 0) return;
    const bounds = pins.map((pin) => [pin.latitude, pin.longitude] as [number, number]);
    if (bounds.length === 1) {
      map.setView(bounds[0], 12);
    } else {
      map.fitBounds(bounds, { padding: [32, 32] });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pinKey]);

  return null;
}

export function OpportunitySearchMap({
  pins,
  selectedId,
  onSelect,
  onSearchThisArea,
  className,
}: OpportunitySearchMapProps) {
  const [showSearchArea, setShowSearchArea] = useState(false);
  const mapRef = useRef<L.Map | null>(null);

  return (
    <div className={className} style={{ position: 'relative' }}>
      {showSearchArea && (
        <div className="absolute left-1/2 top-3 z-[1000] -translate-x-1/2">
          <Button
            size="sm"
            onClick={() => {
              const map = mapRef.current;
              if (!map) return;
              const bounds = map.getBounds();
              onSearchThisArea(
                `${bounds.getWest()},${bounds.getSouth()},${bounds.getEast()},${bounds.getNorth()}`,
              );
              setShowSearchArea(false);
            }}
          >
            Search this area
          </Button>
        </div>
      )}
      <MapContainer
        center={UK_CENTRE}
        zoom={DEFAULT_ZOOM}
        className="h-full w-full rounded-lg"
        ref={mapRef}
        aria-label="Map of opportunity locations"
      >
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        <FitBoundsOnPins pins={pins} />
        <MapEvents onMoved={() => setShowSearchArea(true)} />
        {/*
          Clustered so a national search does not render hundreds of overlapping pins.
          `chunkedLoading` keeps the main thread responsive while a large set is indexed.
          Every pin remains reachable without the map: the list view renders the same
          results, which is why the split view exists.
        */}
        <MarkerClusterGroup chunkedLoading maxClusterRadius={60} showCoverageOnHover={false}>
          {pins.map((pin) => (
            <Marker
              key={pin.id}
              position={[pin.latitude, pin.longitude]}
              eventHandlers={{
                click: () => onSelect(pin.id),
                popupclose: () => onSelect(null),
              }}
            >
              {selectedId === pin.id && (
                <Popup eventHandlers={{ remove: () => onSelect(null) }} autoPan>
                  <div className="min-w-[10rem] text-sm">
                    <p className="font-medium text-ink">
                      <Link to={`/opportunities/${pin.id}`} className="hover:underline">
                        {pin.title}
                      </Link>
                    </p>
                    <p className="text-ink-muted">{pin.organisationName}</p>
                    <p className="text-ink-subtle">
                      {pin.nextDate ? `Next date ${pin.nextDate}` : 'No upcoming dates'} &middot;{' '}
                      {formatCost(pin.costType, null)}
                    </p>
                  </div>
                </Popup>
              )}
            </Marker>
          ))}
        </MarkerClusterGroup>
      </MapContainer>
    </div>
  );
}
