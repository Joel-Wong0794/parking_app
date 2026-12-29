import L from 'leaflet';
import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import type { LatLng } from '../../shared/domain/geo';
import { STATUS_LABEL } from '../../shared/domain/status';
import { carparkName } from '../format';
import { CrosshairIcon } from '../icons';
import type { ResultRow } from '../results/useCarparkResults';
import type { GeoFix } from '../search/useGeolocation';
import { canSearchArea, coversView, type Coverage, type MapArea } from './area';
import { gridCluster } from './cluster';
import './map.css';
import styles from './MapView.module.css';

/** What the app can ask of the map directly. */
export type MapApi = {
  /** Centres on a point at street level and returns the visible area, small enough to search. */
  centreOn: (point: LatLng) => MapArea;
};

type Props = {
  destination: LatLng | null;
  origin: GeoFix | null;
  /** Main results first (best first), then unavailable ones. */
  rows: ResultRow[];
  selectedId: string | null;
  hoveredId: string | null;
  /** What the current results cover. The area button appears when the view goes beyond it. */
  coverage: Coverage | null;
  /** False while hidden behind the list on phones; Leaflet must re-measure when shown. */
  active: boolean;
  onSelect: (id: string) => void;
  onSearchArea: (area: MapArea) => void;
  onLocate?: () => void;
  /** Suggested carparks: always shown as pins, never merged into a cluster. */
  pickIds: ReadonlySet<string>;
  /** Floats over the lower part of the map on phones. */
  overlay?: ReactNode;
  /** Shares a row with the recentre button, above the overlay. */
  overlayControls?: ReactNode;
  /** A tap on the map itself, not on a pin or button. */
  onMapClick?: () => void;
  apiRef?: RefObject<MapApi | null>;
};

const toArea = (bounds: L.LatLngBounds): MapArea => ({
  south: bounds.getSouth(),
  west: bounds.getWest(),
  north: bounds.getNorth(),
  east: bounds.getEast(),
});

const SINGAPORE_CENTER: L.LatLngTuple = [1.3521, 103.8198];
const MAX_BOUNDS = L.latLngBounds([1.13, 103.55], [1.5, 104.15]);
const ATTRIBUTION =
  '<img src="https://www.onemap.gov.sg/web-assets/images/logo/om_logo.png" style="height:20px;width:20px;" alt=""/>&nbsp;<a href="https://www.onemap.gov.sg/" target="_blank" rel="noopener noreferrer">OneMap</a>&nbsp;&copy;&nbsp;contributors&nbsp;&#124;&nbsp;<a href="https://www.sla.gov.sg/" target="_blank" rel="noopener noreferrer">Singapore Land Authority</a>&nbsp;&#124;&nbsp;Rates:&nbsp;<a href="https://www.ura.gov.sg/maps/api/" target="_blank" rel="noopener noreferrer">URA</a>&nbsp;&#124;&nbsp;<a href="https://onemotoring.lta.gov.sg/content/onemotoring/home/owning/ongoing-car-costs/parking/parking_rates.1.html" target="_blank" rel="noopener noreferrer">LTA OneMotoring</a>';
const CLUSTER_WHEN_MORE_THAN = 40;
const CLUSTER_CELL_PX = 60;
const NO_CLUSTER_FROM_ZOOM = 17;
/** Street level: on a phone about 900 m across. */
const LOCATE_ZOOM = 16;
const ACCURACY_CAP_M = 500;
const ORIGIN_BLUE = '#0b5fff';

/** Space kept between the edge of the visible map and the pins that matter. */
const EDGE_PX = 48;
/** The least map height worth fitting pins into. */
const MIN_FIT_PX = 80;

/** Height of the map above whatever floats over its lower part. */
const visibleHeight = (map: L.Map, bottom: HTMLElement | null, hasOverlay: boolean): number =>
  hasOverlay && bottom ? bottom.offsetTop : map.getSize().y;

/** The part of the map the user can see. */
const visibleArea = (map: L.Map, height: number): MapArea =>
  toArea(
    L.latLngBounds(
      map.containerPointToLatLng([0, 0]),
      map.containerPointToLatLng([map.getSize().x, Math.max(height, MIN_FIT_PX)]),
    ),
  );

const tileUrl = (dark: boolean) =>
  `https://www.onemap.gov.sg/maps/tiles/${dark ? 'Night' : 'Default'}/{z}/{x}/{y}.png`;

// Pin HTML only ever contains numbers and fixed status keys, never user or provider text.
const pinIcon = (row: ResultRow, highlighted: boolean) => {
  // Malls and developments get a shopping-bag handle on top, so they stand apart from HDB and URA.
  const mall = row.source === 'lta' && row.agency === 'LTA';
  return L.divIcon({
    className: 'pw-pin-anchor',
    html: `<span class="pw-pin" data-status="${row.status}"${mall ? ' data-mall' : ''}${highlighted ? ' data-selected' : ''}>${row.lots ? row.lots.available : '–'}</span>`,
    // The handle adds 7px above the pin; the anchor stays at the pin's centre.
    iconSize: mall ? [44, 33] : [44, 26],
    iconAnchor: mall ? [22, 20] : [22, 13],
  });
};

const clusterIcon = (count: number) =>
  L.divIcon({
    className: 'pw-pin-anchor',
    html: `<span class="pw-cluster">${count}</span>`,
    iconSize: [36, 36],
  });

const destinationIcon = L.divIcon({
  className: 'pw-pin-anchor',
  html: '<span class="pw-destination"></span>',
  iconSize: [24, 24],
  iconAnchor: [12, 24],
});

/** OneMap base map with status pins. Supplementary: everything shown here is also in the list. */
export function MapView({
  destination,
  origin,
  rows,
  selectedId,
  hoveredId,
  coverage,
  active,
  onSelect,
  onSearchArea,
  onLocate,
  pickIds,
  overlay,
  overlayControls,
  onMapClick,
  apiRef,
}: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const pinsRef = useRef<L.LayerGroup | null>(null);
  const placesRef = useRef<L.LayerGroup | null>(null);
  const fittedFor = useRef<string | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const mapClickRef = useRef(onMapClick);
  mapClickRef.current = onMapClick;
  const hasOverlay = Boolean(overlay);
  const hasOverlayRef = useRef(hasOverlay);
  hasOverlayRef.current = hasOverlay;
  /** True while the map moves itself to show the selected pin, which is not the user looking elsewhere. */
  const movingItself = useRef(false);
  const [zoom, setZoom] = useState(12);
  /** The selected pin the map last moved to, so new figures alone never move it again. */
  const shownPin = useRef<string | null>(null);
  const [view, setView] = useState<MapArea | null>(null);
  /** False after the map moved itself: only the user looking elsewhere offers a search of that area. */
  const [movedByUser, setMovedByUser] = useState(true);

  // Create the map once.
  useEffect(() => {
    const map = L.map(containerRef.current!, {
      center: SINGAPORE_CENTER,
      zoom: 12,
      minZoom: 11,
      maxZoom: 19,
      maxBounds: MAX_BOUNDS,
      maxBoundsViscosity: 1,
    });
    map.attributionControl.setPrefix(false);
    const darkScheme = window.matchMedia('(prefers-color-scheme: dark)');
    const tiles = L.tileLayer(tileUrl(darkScheme.matches), {
      minZoom: 11,
      maxZoom: 19,
      detectRetina: true,
      attribution: ATTRIBUTION,
    }).addTo(map);
    const onSchemeChange = () => tiles.setUrl(tileUrl(darkScheme.matches));
    darkScheme.addEventListener('change', onSchemeChange);
    pinsRef.current = L.layerGroup().addTo(map);
    placesRef.current = L.layerGroup().addTo(map);
    map.on('click', () => mapClickRef.current?.());
    map.on('zoomend', () => setZoom(map.getZoom()));
    map.on('moveend', () => {
      setMovedByUser(!movingItself.current);
      movingItself.current = false;
      setView(visibleArea(map, visibleHeight(map, bottomRef.current, hasOverlayRef.current)));
    });
    // The first view is set before these listeners exist; phones now open on the map, so read it here.
    setView(toArea(map.getBounds()));
    mapRef.current = map;
    if (apiRef)
      apiRef.current = {
        centreOn: (point) => {
          map.setView([point.lat, point.lng], LOCATE_ZOOM, { animate: false });
          // A very large screen can show more than one search covers: zoom in until it fits.
          while (!canSearchArea(toArea(map.getBounds())) && map.getZoom() < map.getMaxZoom()) {
            map.setZoom(map.getZoom() + 1, { animate: false });
          }
          return toArea(map.getBounds());
        },
      };
    return () => {
      if (apiRef) apiRef.current = null;
      darkScheme.removeEventListener('change', onSchemeChange);
      map.remove();
      mapRef.current = null;
    };
  }, [apiRef]);

  // Carpark pins, clustered when crowded.
  useEffect(() => {
    const map = mapRef.current;
    const layer = pinsRef.current;
    if (!map || !layer) return;
    layer.clearLayers();

    const addPin = (row: ResultRow) => {
      const highlighted = row.id === selectedId || row.id === hoveredId;
      const lots =
        row.status === 'no-live-count'
          ? ''
          : row.lots
            ? `, ${row.lots.available} lots free`
            : ', lots unavailable';
      L.marker([row.lat, row.lng], {
        icon: pinIcon(row, highlighted),
        title: `${carparkName(row)}: ${STATUS_LABEL[row.status]}${lots}`,
        zIndexOffset: highlighted ? 1000 : 0,
        riseOnHover: true,
      })
        .on('click', () => onSelect(row.id))
        .addTo(layer);
    };

    if (rows.length <= CLUSTER_WHEN_MORE_THAN || zoom >= NO_CLUSTER_FROM_ZOOM) {
      rows.forEach(addPin);
      return;
    }
    rows.filter((row) => pickIds.has(row.id)).forEach(addPin);
    const others = rows.filter((row) => !pickIds.has(row.id));
    const points = others.map((row) => ({ ...map.project([row.lat, row.lng], zoom), item: row }));
    for (const cluster of gridCluster(points, CLUSTER_CELL_PX)) {
      if (cluster.items.length === 1 || cluster.items.some((row) => row.id === selectedId)) {
        cluster.items.forEach(addPin);
        continue;
      }
      const bounds = L.latLngBounds(cluster.items.map((row) => [row.lat, row.lng] as L.LatLngTuple));
      L.marker(map.unproject([cluster.x, cluster.y], zoom), {
        icon: clusterIcon(cluster.items.length),
        title: `${cluster.items.length} carparks. Select to zoom in.`,
      })
        .on('click', () => map.fitBounds(bounds, { padding: [48, 48] }))
        .addTo(layer);
    }
  }, [rows, selectedId, hoveredId, pickIds, zoom, onSelect]);

  // Origin (blue dot with accuracy circle) and destination (dark pin). Both can show at once.
  useEffect(() => {
    const layer = placesRef.current;
    if (!layer) return;
    layer.clearLayers();
    if (origin) {
      const at: L.LatLngTuple = [origin.lat, origin.lng];
      const radius = Math.min(origin.accuracy, ACCURACY_CAP_M);
      L.circle(at, {
        radius,
        stroke: false,
        fillColor: ORIGIN_BLUE,
        fillOpacity: 0.12,
        interactive: false,
      }).addTo(layer);
      L.circleMarker(at, {
        radius: 7,
        color: '#ffffff',
        weight: 2,
        fillColor: ORIGIN_BLUE,
        fillOpacity: 1,
        interactive: false,
      }).addTo(layer);
    }
    if (destination) {
      L.marker([destination.lat, destination.lng], {
        icon: destinationIcon,
        title: 'Destination',
        interactive: false,
        keyboard: false,
      }).addTo(layer);
    }
  }, [origin, destination]);

  // Re-measure when shown (phones hide the map behind the list).
  useEffect(() => {
    if (active) mapRef.current?.invalidateSize();
  }, [active]);

  // Fit the destination plus the top results once per search, when the map is visible.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !destination || !active) return;
    const key = `${destination.lat},${destination.lng}`;
    if (fittedFor.current === key) return;
    // The user framed this area themselves (including the first search from the map): leave it as it is.
    if (coverage && 'area' in coverage) {
      fittedFor.current = key;
      return;
    }
    if (rows.length === 0) {
      map.setView([destination.lat, destination.lng], 16);
      return;
    }
    fittedFor.current = key;
    const points: L.LatLngTuple[] = [
      [destination.lat, destination.lng],
      ...rows.slice(0, hasOverlay ? pickIds.size : 5).map((r): L.LatLngTuple => [r.lat, r.lng]),
    ];
    // On the smallest phones little map is left uncovered: then fit as if at least MIN_FIT_PX were.
    const height = Math.max(visibleHeight(map, bottomRef.current, hasOverlay), 2 * EDGE_PX + MIN_FIT_PX);
    map.fitBounds(L.latLngBounds(points), {
      paddingTopLeft: [EDGE_PX, EDGE_PX],
      paddingBottomRight: [EDGE_PX, EDGE_PX + Math.max(0, map.getSize().y - height)],
      maxZoom: 17,
      animate: false,
    });
  }, [destination, rows, active, coverage, hasOverlay, pickIds]);

  // Bring the selected carpark into view, above anything floating over the bottom of the map: once when it is
  // selected or the map appears, not at every refresh, so the user can look around.
  useEffect(() => {
    const map = mapRef.current;
    const row = rows.find((r) => r.id === selectedId);
    if (!map || !row || !active) {
      shownPin.current = null;
      return;
    }
    const pin = `${row.id} ${hasOverlay}`;
    if (shownPin.current === pin) return;
    shownPin.current = pin;
    const size = map.getSize();
    const height = visibleHeight(map, bottomRef.current, hasOverlay);
    const point = map.latLngToContainerPoint([row.lat, row.lng]);
    // With little map left uncovered, a smaller margin still leaves room for the pin.
    const marginY = Math.min(EDGE_PX, height / 4);
    const inView =
      point.x > EDGE_PX && point.x < size.x - EDGE_PX && point.y > marginY && point.y < height - marginY;
    if (inView) return;
    movingItself.current = true;
    const offset = L.point(point.x - size.x / 2, point.y - height / 2);
    map.panBy(offset);
    // Stopping an earlier move ends that one first, which clears the flag. Leaflet jumps instead of gliding
    // when the pin is more than a screen away, and that move has already ended here.
    movingItself.current = size.contains(offset);
  }, [selectedId, rows, active, hasOverlay]);

  // With no results yet (first launch), nothing is covered, so any view can be searched.
  const showAreaButton =
    active && view !== null && (coverage === null || (movedByUser && !coversView(coverage, view)));
  const areaSearchable = view !== null && canSearchArea(view);

  return (
    <div className={styles.wrap}>
      <div ref={containerRef} className={styles.map} role="region" aria-label="Map of nearby carparks" />
      {showAreaButton && (
        <button
          type="button"
          className={`btn ${styles.searchArea}`}
          disabled={!areaSearchable}
          onClick={() => onSearchArea(view)}
        >
          {areaSearchable ? 'Show carparks in this area' : 'Zoom in to show carparks here'}
        </button>
      )}
      <div ref={bottomRef} className={styles.bottom}>
        <div className={styles.controls}>
          {overlayControls}
          {onLocate && (
            <button
              type="button"
              className={`btn btn-icon ${styles.recentre}`}
              onClick={onLocate}
              aria-label="Recentre on me"
            >
              <CrosshairIcon />
            </button>
          )}
        </div>
        {overlay}
      </div>
    </div>
  );
}
