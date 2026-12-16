import { defineAdapter, ts } from '../../../../server/src/core/adapter.ts';
import { inBounds, type Entity } from '../../../../shared/model.ts';

/**
 * Bike Share Toronto docks (GBFS 3.0, run by PBSC). Version 3 names things differently from the 1.1 feeds Boston reads:
 * names are lists by language, counts are "vehicles", times are ISO strings, and e-bikes are counted per vehicle type.
 */
const BASE = 'https://toronto.publicbikesystem.net/customer/gbfs/v3.0';
type Info = [id: string, name: string, lat: number, lon: number, capacity: number];
let info: Info[] | undefined, infoAt = 0, electric = new Set<string>();

const text = (v: unknown): string => {
  if (typeof v === 'string') return v;
  if (Array.isArray(v)) return String((v.find((x: any) => x?.language === 'en') ?? v[0])?.text ?? '');
  return '';
};

export default defineAdapter({
  id: 'bikeshare-toronto',
  intervalMs: 60e3,
  async poll(ctx) {
    if (!info || Date.now() - infoAt > 6 * 3600e3) {
      const [d, vt] = await Promise.all([
        ctx.json<any>(`${BASE}/station_information`),
        ctx.json<any>(`${BASE}/vehicle_types`).catch(() => undefined),
      ]);
      info = d.data.stations
        .filter((s: any) => !s.is_virtual_station)
        .map((s: any): Info => [String(s.station_id), text(s.name).replace(/\s+/g, ' ').trim(), +s.lat, +s.lon, +s.capacity || 0]);
      electric = new Set((vt?.data?.vehicle_types ?? []).filter((v: any) => /electric/.test(v.propulsion_type) && v.form_factor === 'bicycle').map((v: any) => String(v.vehicle_type_id)));
      infoAt = Date.now();
    }
    const s = await ctx.json<any>(`${BASE}/station_status`), feed = ts(s.last_updated) ?? Date.now();
    const by = new Map<string, any>(s.data.stations.map((x: any) => [String(x.station_id), x]));
    const out: Entity[] = [];
    for (const [id, name, lat, lon, capacity] of info!) {
      const x = by.get(id); if (!x || x.is_installed === false || !lat || !inBounds(lat, lon)) continue;
      const bikes = x.num_vehicles_available ?? x.num_bikes_available ?? 0;
      const ebikes = (x.vehicle_types_available ?? []).reduce((n: number, v: any) => n + (electric.has(String(v.vehicle_type_id)) ? +v.count || 0 : 0), 0);
      const t = ts(x.last_reported) ?? feed, off = !x.is_renting && !x.is_returning;
      out.push({
        id: 'bikeshare-toronto:' + id, kind: 'bikeshare', source: 'bikeshare-toronto', label: name, lat, lon, t, basis: 'observed', expires: Date.now() + 15 * 60e3,
        props: { bikes, ebikes, docks: x.num_docks_available, capacity, status: off ? 'Out of service' : !x.is_renting ? 'Returns only' : !x.is_returning ? 'Rentals only' : undefined, url: 'https://bikesharetoronto.com/' },
      });
    }
    if (!out.length) throw new Error('no Bike Share Toronto stations in feed');
    ctx.setEntities(out);
  },
});
