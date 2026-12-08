import { env } from '../config/env';

export interface Point { latitude: number; longitude: number }
export interface Travel { distanceKm: number; driveMinutes: number; estimated: boolean }
export interface RoutingProvider { travel(from: Point, to: Point): Promise<Travel> }

const ROAD_FACTOR = 1.3; // roads are longer than the straight line
const AVERAGE_KMH = 45;

/** Great-circle distance in km (haversine). */
export function straightLineKm(a: Point, b: Point): number {
  const rad = (d: number) => (d * Math.PI) / 180;
  const h = Math.sin(rad(b.latitude - a.latitude) / 2) ** 2
    + Math.cos(rad(a.latitude)) * Math.cos(rad(b.latitude)) * Math.sin(rad(b.longitude - a.longitude) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}

/** Used when there is no key or the map service fails. Always flagged as an estimate. */
export function approximate(from: Point, to: Point): Travel {
  const distanceKm = Math.round(straightLineKm(from, to) * ROAD_FACTOR * 10) / 10;
  return { distanceKm, driveMinutes: Math.round((distanceKm / AVERAGE_KMH) * 60), estimated: true };
}

/** Road distance and time from OpenRouteService. Results are cached: warehouses and the service centre do not move. */
export class OpenRouteService implements RoutingProvider {
  private readonly cache = new Map<string, Travel>();

  constructor(private readonly apiKey = env.ORS_API_KEY, private readonly baseUrl = env.ORS_BASE_URL, private readonly request: typeof fetch = fetch) {}

  async travel(from: Point, to: Point): Promise<Travel> {
    if (!this.apiKey) return approximate(from, to);
    const key = [from.latitude, from.longitude, to.latitude, to.longitude].join(',');
    const cached = this.cache.get(key);
    if (cached) return cached;
    try {
      const response = await this.request(`${this.baseUrl}/v2/directions/driving-car`, {
        method: 'POST', signal: AbortSignal.timeout(8000),
        headers: { Authorization: this.apiKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({ coordinates: [[from.longitude, from.latitude], [to.longitude, to.latitude]] }),
      });
      const summary = ((await response.json()) as { routes?: { summary?: { distance?: number; duration?: number } }[] }).routes?.[0]?.summary;
      if (!response.ok || summary?.distance === undefined || summary.duration === undefined) throw new Error(`status ${response.status}`);
      const result = { distanceKm: Math.round(summary.distance / 100) / 10, driveMinutes: Math.round(summary.duration / 60), estimated: false };
      this.cache.set(key, result);
      return result;
    } catch (error) {
      console.warn(`Map service unavailable, using an estimate: ${(error as Error).message}`);
      return approximate(from, to);
    }
  }
}
