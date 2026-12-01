import { distanceMeters, type LatLng } from '../../shared/domain/geo';
import { MAX_RADIUS } from '../../shared/search-options';

/** The visible map rectangle, as plain numbers so it can live in React state and query keys. */
export type MapArea = { south: number; west: number; north: number; east: number };

/** What the current results cover: a circle around the destination, or a searched map area. */
export type Coverage = { center: LatLng; radius: number } | { area: MapArea };

// The API takes a centre and radius, and the centre is rounded to about 11 m before it is sent.
// A small margin keeps the corners of the area inside the circle the server searches.
const ROUNDING_MARGIN_M = 20;

export const areaCenter = (area: MapArea): LatLng => ({
  lat: (area.south + area.north) / 2,
  lng: (area.west + area.east) / 2,
});

/** Radius of the smallest circle around the area's centre that contains the whole area. */
export const areaRadius = (area: MapArea): number =>
  Math.ceil(distanceMeters(areaCenter(area), { lat: area.north, lng: area.east })) + ROUNDING_MARGIN_M;

/** False when the area is too big to search in one request; the user must zoom in. */
export const canSearchArea = (area: MapArea): boolean => areaRadius(area) <= MAX_RADIUS;

export const isInArea = (point: LatLng, area: MapArea): boolean =>
  point.lat >= area.south && point.lat <= area.north && point.lng >= area.west && point.lng <= area.east;

const corners = (area: MapArea): LatLng[] => [
  { lat: area.south, lng: area.west },
  { lat: area.south, lng: area.east },
  { lat: area.north, lng: area.west },
  { lat: area.north, lng: area.east },
];

/** True when everything visible in `view` is already covered by the current results. */
export function coversView(coverage: Coverage, view: MapArea): boolean {
  if ('area' in coverage) return corners(view).every((corner) => isInArea(corner, coverage.area));
  return corners(view).every((corner) => distanceMeters(coverage.center, corner) <= coverage.radius);
}
