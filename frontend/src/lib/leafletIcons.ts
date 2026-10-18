import L from 'leaflet';
import marker2x from 'leaflet/dist/images/marker-icon-2x.png';
import marker from 'leaflet/dist/images/marker-icon.png';
import markerShadow from 'leaflet/dist/images/marker-shadow.png';

/**
 * Leaflet's default marker icon references image paths that bundlers rewrite, so the
 * built-in `L.Icon.Default` ends up pointing at broken URLs unless we re-point it at the
 * bundled assets ourselves. Importing this module once (from the map component) fixes
 * every marker rendered afterwards.
 */
let patched = false;
export function ensureDefaultMarkerIcon(): void {
  if (patched) return;
  patched = true;
  L.Icon.Default.mergeOptions({
    iconRetinaUrl: marker2x,
    iconUrl: marker,
    shadowUrl: markerShadow,
  });
}
