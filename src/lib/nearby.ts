import { validPoint } from './prayer';
import type { GeoPoint } from './prayer';

export const placeCategories = ['shops', 'hospital', 'fire', 'police', 'pharmacy', 'mosque'] as const;
export type PlaceCategory = typeof placeCategories[number];
export type NearbyPlace = GeoPoint & { id: string; name: string; category: PlaceCategory; distance: number; address: string };
export const NEARBY_RADIUS = 3000;
export const OVERPASS_ENDPOINT = 'https://overpass-api.de/api/interpreter';
export const PHOTON_ENDPOINT = 'https://photon.komoot.io/api/';

export function approximatePoint(point: GeoPoint): GeoPoint {
  if (!validPoint(point)) throw new Error('LOCATION_UNAVAILABLE');
  return { latitude: Math.round(point.latitude * 1000) / 1000, longitude: Math.round(point.longitude * 1000) / 1000 };
}

export function distanceMeters(a: GeoPoint, b: GeoPoint): number {
  const rad = (v: number) => v * Math.PI / 180;
  const dLat = rad(b.latitude - a.latitude), dLon = rad(b.longitude - a.longitude);
  const term = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.latitude)) * Math.cos(rad(b.latitude)) * Math.sin(dLon / 2) ** 2;
  return 6371000 * 2 * Math.atan2(Math.sqrt(term), Math.sqrt(Math.max(0, 1 - term)));
}

export function boundingBox(point: GeoPoint, radiusMeters = NEARBY_RADIUS) {
  const p = approximatePoint(point);
  const latDelta = radiusMeters / 111320;
  const lonDelta = radiusMeters / Math.max(1, 111320 * Math.cos(p.latitude * Math.PI / 180));
  return {
    south: Number((p.latitude - latDelta).toFixed(4)),
    west: Number((p.longitude - lonDelta).toFixed(4)),
    north: Number((p.latitude + latDelta).toFixed(4)),
    east: Number((p.longitude + lonDelta).toFixed(4)),
  };
}

export function nearbyQuery(point: GeoPoint): string {
  const p = approximatePoint(point);
  const around = `(around:${NEARBY_RADIUS},${p.latitude},${p.longitude})`;
  return `[out:json][timeout:12][maxsize:8388608];(nwr${around}["shop"~"^(supermarket|convenience|mall)$"];nwr${around}["amenity"~"^(marketplace|hospital|clinic|fire_station|police|pharmacy)$"];nwr${around}["amenity"="place_of_worship"]["religion"="muslim"];);out center tags;`;
}

export function parseNearby(payload: unknown, origin: GeoPoint, language: 'en' | 'bn'): NearbyPlace[] {
  if (!payload || typeof payload !== 'object' || !Array.isArray((payload as { elements?: unknown }).elements)) throw new Error('NEARBY_UNAVAILABLE');
  const seen = new Set<string>(); const places: NearbyPlace[] = [];
  for (const raw of (payload as { elements: unknown[] }).elements) {
    if (!raw || typeof raw !== 'object') continue;
    const row = raw as { id?: number; type?: string; lat?: number; lon?: number; center?: { lat?: number; lon?: number }; tags?: Record<string, unknown> };
    const point = { latitude: row.lat ?? row.center?.lat ?? NaN, longitude: row.lon ?? row.center?.lon ?? NaN };
    if (!validPoint(point) || !Number.isFinite(row.id) || !['node', 'way', 'relation'].includes(row.type || '')) continue;
    const tags = row.tags || {};
    const text = (key: string) => typeof tags[key] === 'string' ? String(tags[key]).slice(0, 200) : '';
    let category: PlaceCategory | undefined;
    if (['supermarket', 'convenience', 'mall'].includes(text('shop')) || text('amenity') === 'marketplace') category = 'shops';
    else if (['hospital', 'clinic'].includes(text('amenity'))) category = 'hospital';
    else if (text('amenity') === 'fire_station') category = 'fire';
    else if (text('amenity') === 'police') category = 'police';
    else if (text('amenity') === 'pharmacy') category = 'pharmacy';
    else if (text('amenity') === 'place_of_worship' && text('religion') === 'muslim') category = 'mosque';
    if (!category) continue;
    const id = `${row.type}/${row.id}`;
    if (seen.has(id)) continue; seen.add(id);
    const distance = distanceMeters(origin, point);
    if (distance <= NEARBY_RADIUS * 1.35) {
      places.push({ id, ...point, category, name: text(`name:${language}`) || text('name') || '', distance, address: [text('addr:street'), text('addr:suburb'), text('addr:city')].filter(Boolean).join(', ') });
    }
  }
  return places.sort((a, b) => a.distance - b.distance);
}

type PhotonFeature = {
  geometry?: { coordinates?: [number, number] };
  properties?: {
    osm_id?: number;
    osm_type?: string;
    osm_key?: string;
    osm_value?: string;
    name?: string;
    street?: string;
    district?: string;
    city?: string;
  };
};

async function fetchPhotonFallback(origin: GeoPoint, signal: AbortSignal): Promise<NearbyPlace[]> {
  const p = approximatePoint(origin);
  const box = boundingBox(p, NEARBY_RADIUS * 1.25);
  const bboxParam = `${box.west},${box.south},${box.east},${box.north}`;
  const specs: Array<{ category: PlaceCategory; query: string; tags: string[] }> = [
    { category: 'shops', query: 'market', tags: ['shop:supermarket', 'shop:mall', 'shop:convenience', 'amenity:marketplace'] },
    { category: 'hospital', query: 'hospital', tags: ['amenity:hospital', 'amenity:clinic'] },
    { category: 'fire', query: 'fire', tags: ['amenity:fire_station'] },
    { category: 'police', query: 'police', tags: ['amenity:police'] },
    { category: 'pharmacy', query: 'pharmacy', tags: ['amenity:pharmacy'] },
    { category: 'mosque', query: 'masjid', tags: ['amenity:place_of_worship'] },
  ];

  const seen = new Set<string>();
  const places: NearbyPlace[] = [];

  // Fetch in two small batches of 3 to avoid connection throttling while keeping latency under ~2s.
  for (let i = 0; i < specs.length; i += 3) {
    const batch = specs.slice(i, i + 3);
    const batchResults = await Promise.all(
      batch.map(async spec => {
        const tagParams = spec.tags.map(t => `osm_tag=${encodeURIComponent(t)}`).join('&');
        const url = `${PHOTON_ENDPOINT}?q=${encodeURIComponent(spec.query)}&lat=${p.latitude}&lon=${p.longitude}&bbox=${bboxParam}&${tagParams}&limit=15`;
        const response = await fetch(url, { signal, credentials: 'omit' });
        if (!response.ok) throw new Error('NEARBY_UNAVAILABLE');
        const data = (await response.json()) as { features?: PhotonFeature[] };
        return { category: spec.category, features: data.features || [] };
      })
    );

    for (const { category, features } of batchResults) {
      for (const feat of features) {
        const coords = feat.geometry?.coordinates;
        const props = feat.properties;
        if (!coords || coords.length < 2 || !props) continue;
        const point = { latitude: Number(coords[1]), longitude: Number(coords[0]) };
        if (!validPoint(point)) continue;
        const distance = distanceMeters(origin, point);
        if (distance > NEARBY_RADIUS * 1.5) continue;
        const id = `${(props.osm_type || 'N').toLowerCase()}/${props.osm_id || `${point.latitude},${point.longitude}`}`;
        if (seen.has(id)) continue;
        seen.add(id);
        const address = [props.street, props.district, props.city]
          .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
          .join(', ');
        places.push({
          id,
          ...point,
          category,
          name: (props.name || '').slice(0, 200),
          distance,
          address: address.slice(0, 200),
        });
      }
    }
  }

  return places.sort((a, b) => a.distance - b.distance);
}

export async function fetchNearby(point: GeoPoint, signal: AbortSignal, language: 'en' | 'bn'): Promise<NearbyPlace[]> {
  // First attempt Overpass with a fast timeout (6s), and automatically fall back to Photon OpenStreetMap if Overpass is busy or unreachable.
  const overpassAbort = new AbortController();
  const onParentAbort = () => overpassAbort.abort(signal.reason);
  signal.addEventListener('abort', onParentAbort, { once: true });
  const fastTimeout = setTimeout(() => overpassAbort.abort('overpass_slow'), 6500);

  try {
    const response = await fetch(OVERPASS_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
      body: new URLSearchParams({ data: nearbyQuery(point) }),
      signal: overpassAbort.signal,
      credentials: 'omit',
    });
    if (!response.ok) throw new Error(response.status === 429 ? 'NEARBY_BUSY' : 'NEARBY_UNAVAILABLE');
    const payload = await response.json();
    if (payload.remark && (!Array.isArray(payload.elements) || payload.elements.length === 0)) {
      throw new Error('NEARBY_BUSY');
    }
    return parseNearby(payload, point, language);
  } catch (overpassError) {
    if (signal.aborted) throw overpassError;
    try {
      return await fetchPhotonFallback(point, signal);
    } catch {
      throw overpassError instanceof Error && overpassError.message === 'NEARBY_BUSY'
        ? overpassError
        : new Error('NEARBY_BUSY');
    }
  } finally {
    clearTimeout(fastTimeout);
    signal.removeEventListener('abort', onParentAbort);
  }
}

export function placeMapUrl(place: GeoPoint): string {
  if (!validPoint(place)) throw new Error('LOCATION_UNAVAILABLE');
  return `https://www.openstreetmap.org/?mlat=${place.latitude}&mlon=${place.longitude}#map=17/${place.latitude}/${place.longitude}`;
}
