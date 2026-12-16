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
        title: `${r.road}: ${closed ? (both ? 'closed' : 'closed one way') : 'lanes restricted'}${r.fromRoad && r.toRoad && r.fromRoad !== r.toRoad ? ` between ${r.fromRoad} and ${r.toRoad}` : ''}`,
        detail: plain(String(r.description ?? '').replace(/^Toronto-TMC:\s*/, ''), 500) || undefined, lat, lon, place: r.name,
        t: Number(r.lastUpdated) || now, start, end, severity: closed && (both || r.currImpact === 'High') ? (r.roadClass && /Arterial|Expressway/.test(r.roadClass) ? 2 : 1) : 1,
        basis: r.planned ? 'scheduled' : 'observed', url: r.URL || MAP, expires: end,
        props: { road: r.road, district: r.district, roadClass: r.roadClass, hours: r.scheduleEveryday ?? r.workPeriod, impact: r.currImpact, contractor: r.contractor || undefined, ...(p ? { path: p } : {}) },
      });
    }
    ctx.setEvents(ev);
  },
});
