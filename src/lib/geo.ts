import type { BBox, PolygonGeometry } from './types.ts';

const EARTH_KM = 6371;
const rad = (deg: number) => (deg * Math.PI) / 180;

export function distanceMeters(aLat: number, aLon: number, bLat: number, bLon: number): number {
  const dLat = rad(bLat - aLat);
  const dLon = rad(bLon - aLon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(aLat)) * Math.cos(rad(bLat)) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_KM * 1000 * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function bboxAreaKm2([w, s, e, n]: BBox): number {
  const height = rad(n - s) * EARTH_KM;
  const width = rad(e - w) * EARTH_KM * Math.cos(rad((s + n) / 2));
  return Math.abs(height * width);
}

/** Квадрат со стороной 2*radius вокруг точки: для адресов и улиц без границ. */
export function bboxAround(lat: number, lon: number, radiusMeters: number): BBox {
  const dLat = radiusMeters / 111_320;
  const dLon = radiusMeters / (111_320 * Math.max(0.1, Math.cos(rad(lat))));
  return [lon - dLon, lat - dLat, lon + dLon, lat + dLat];
}

function inRing(lon: number, lat: number, ring: number[][]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** Точка внутри Polygon или MultiPolygon с учётом дыр. */
export function inGeometry(lon: number, lat: number, geometry: PolygonGeometry): boolean {
  const polygons = (geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates) as number[][][][];
  return polygons.some(
    ([outer, ...holes]) => inRing(lon, lat, outer) && !holes.some((hole) => inRing(lon, lat, hole)),
  );
}

/** Делит прямоугольник на равные части площадью не больше maxKm2. */
export function splitBBox(bbox: BBox, maxKm2: number): BBox[] {
  const parts = Math.max(1, Math.ceil(bboxAreaKm2(bbox) / maxKm2));
  const [w, s, e, n] = bbox;
  const wide = (e - w) * Math.cos(rad((s + n) / 2)) >= n - s;
  const cols = wide ? Math.ceil(Math.sqrt(parts * 1.5)) : Math.max(1, Math.floor(Math.sqrt(parts)));
  const rows = Math.ceil(parts / cols);
  const tiles: BBox[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      tiles.push([
        w + ((e - w) * c) / cols,
        s + ((n - s) * r) / rows,
        w + ((e - w) * (c + 1)) / cols,
        s + ((n - s) * (r + 1)) / rows,
      ]);
    }
  }
  return tiles;
}
