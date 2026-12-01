import proj4 from 'proj4';

// SVY21 (EPSG:3414), Singapore's local grid used by the HDB dataset.
const SVY21 =
  '+proj=tmerc +lat_0=1.366666666666667 +lon_0=103.8333333333333 +k=1 +x_0=28001.642 +y_0=38744.572 +ellps=WGS84 +units=m +no_defs';

const toWgs84 = proj4(SVY21, 'WGS84');

/** Converts SVY21 easting/northing (metres) to WGS84 latitude/longitude. */
export function svy21ToLatLng(x: number, y: number): { lat: number; lng: number } {
  const [lng, lat] = toWgs84.forward([x, y]) as [number, number];
  return { lat, lng };
}
