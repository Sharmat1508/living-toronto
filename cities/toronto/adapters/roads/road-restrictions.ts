import { defineAdapter, plain } from '../../../../server/src/core/adapter.ts';
import { inBounds, type CityEvent } from '../../../../shared/model.ts';

/**
 * City of Toronto road restrictions (Transportation Services, refreshed continuously). About 1,600 are in force on a
 * weekday, most of them a lane for a few hours, so only what changes a trip is kept: full road closures, and construction
 * the City rates as high impact right now. Each keeps the City's own line so the closed stretch is drawn on the street.
 */
const URL_ = 'https://secure.toronto.ca/opendata/cart/road_restrictions/v3?format=json';
const MAP = 'https://www.toronto.ca/services-payments/streets-parking-transportation/road-restrictions-closures/restrictions-map/';

function path(s: unknown): [number, number][] | undefined {
  if (typeof s !== 'string' || !s.trim()) return undefined;
  try { const a = JSON.parse(s.trim().startsWith('[[') ? s : `[${s}]`) as [number, number][]; return a.length > 1 ? a.map(([x, y]) => [y, x]) : undefined; } catch { return undefined; }
}

/** Quiet streets stay on the map without crowding City activity: only arterials and expressways are notable. */
function rank(cls: string, closed: boolean, both: boolean): 0 | 1 | 2 {
  const big = /Expressway|Major Arterial/i.test(cls), mid = /Minor Arterial|Collector/i.test(cls);
  if (closed) return big && both ? 2 : big || (mid && both) ? 1 : 0;
  return /^Expressway$/i.test(cls) ? 1 : 0; // work zones are everywhere on arterials; only an expressway one is news
}
/** "Sussex Ave 18 m West of Spadina Ave to Sussex Mews" reads better than the City's cut-down from/to fields. */
const where = (s: unknown) => String(s ?? '').replace(/\s+/g, ' ').trim() || undefined;

export default defineAdapter({
  id: 'road-restrictions',
  intervalMs: 5 * 60e3,
  staleAfterMs: 60 * 60e3,
  async poll(ctx) {
    const d = await ctx.json<any>(URL_, { maxBytes: 60e6 }), now = Date.now(), ev: CityEvent[] = [];
    for (const r of d.Closure ?? []) {
      const start = Number(r.startTime) || undefined, end = Number(r.endTime) || undefined;
      if (r.expired || (start && start > now) || (end && end < now)) continue;
      const closed = r.type === 'ROAD_CLOSED', high = r.currImpact === 'High';
      if (!closed && !high) continue;
      const lat = Number(r.latitude), lon = Number(r.longitude); if (!lat || !inBounds(lat, lon)) continue;
      const both = r.directionsAffected === 'BOTH_DIRECTIONS', p = path(r.geoPolyline);
      ev.push({
        id: 'road-restrictions:' + r.id, kind: closed ? 'road-closure' : 'construction', source: 'road-restrictions',
        title: `${r.road} ${closed ? (both ? 'closed' : 'closed one way') : 'narrowed for work'}`,
        detail: plain(String(r.description ?? '').replace(/^Toronto-TMC:\s*/, ''), 500) || undefined, lat, lon, place: where(r.name),
        t: Number(r.lastUpdated) || now, start, end, severity: rank(String(r.roadClass ?? ''), closed, both),
        basis: r.planned ? 'scheduled' : 'observed', url: r.URL || MAP, expires: end,
        props: { road: r.road, district: r.district, roadClass: r.roadClass, hours: r.scheduleEveryday ?? r.workPeriod, impact: r.currImpact, contractor: r.contractor || undefined, ...(p ? { path: p } : {}) },
      });
    }
    ctx.setEvents(ev);
  },
});
