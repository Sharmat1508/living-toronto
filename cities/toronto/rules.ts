import type { Entity } from '../../shared/model.ts';
import { distM } from '../../server/src/core/adapter.ts';
import type { Rule } from '../../server/src/intel/engine.ts';

/**
 * What Living Toronto notices across its sources, shown under "City activity". Each note says whether it is a plain
 * observation or an inference, and which entities it rests on. Written for the sources Toronto has: TTC vehicles,
 * Bike Share Toronto docks and aircraft around Pearson.
 */
const PEARSON = { lat: 43.6777, lon: -79.6248 }, DOWNTOWN = { lat: 43.6487, lon: -79.3817 };
const MIN = 60e3;

/** Densest group within r metres. */
function knot<T extends { lat: number; lon: number }>(list: T[], r: number): T[] {
  let best: T[] = [];
  for (const a of list) { const g = list.filter((b) => distM(a.lat, a.lon, b.lat, b.lon) < r); if (g.length > best.length) best = g; }
  return best;
}
const mid = (l: { lat: number; lon: number }[]) => ({ lat: l.reduce((s, e) => s + e.lat, 0) / l.length, lon: l.reduce((s, e) => s + e.lon, 0) / l.length });
/** "Bay St / Wellesley St W" → "Bay St" */
const street = (e: Entity) => e.label.split(/ \/ | at | - /)[0].trim();

export const RULES: Rule[] = [
  { id: 'bikes', run(c) {
    const b = c.entities('bikeshare'); if (b.length < 100) return;
    const n = b.reduce((s, e) => s + (Number(e.props.bikes) || 0), 0), base = c.baseline('bikesDocked', n);
    const empty = knot(b.filter((e) => !(Number(e.props.bikes) > 0) && Number(e.props.capacity) > 6), 700);
    if (empty.length >= 6) c.emit({ id: 'bikes-empty', kind: 'streets', text: `${empty.length} Bike Share Toronto docks are empty around ${street(empty[0])}.`, certainty: 'observed', ...mid(empty), weight: 0.4, evidence: empty });
    const full = knot(b.filter((e) => !(Number(e.props.docks) > 0) && Number(e.props.capacity) > 6), 700);
    if (full.length >= 5) c.emit({ id: 'bikes-full', kind: 'streets', text: `${full.length} docks around ${street(full[0])} are full, with no space to return a bike.`, certainty: 'observed', ...mid(full), weight: 0.38, evidence: full });
    if (base.n > 200 && n < base.mean - 3 * base.sd) c.emit({ id: 'bikes-out', kind: 'streets', text: `About ${Math.round((base.mean - n) / 10) * 10} more Bike Share Toronto bikes than usual are out on the streets.`, certainty: 'inferred', weight: 0.45, sources: ['bikeshare-toronto'], ...DOWNTOWN });
  } },
  { id: 'pearson', run(c) {
    const air = c.entities('aircraft').filter((a) => distM(a.lat, a.lon, PEARSON.lat, PEARSON.lon) < 60000), r = c.env<any>('runways');
    if (r?.arrivals?.length) c.emit({ id: 'rwy:' + r.arrivals.join('/') + '>' + (r.departures ?? []).join('/'), kind: 'air', text: `Pearson is landing on runway ${r.arrivals.join(' and ')}${r.departures?.length ? ` and departing ${r.departures.join(' and ')}` : ''}, judging by tracks.`, certainty: 'inferred', ...PEARSON, weight: 0.42, evidence: air.slice(0, 3) });
    const b = c.baseline('air', air.length);
    if (b.n > 240 && air.length > b.mean + 2.4 * b.sd && air.length > 25) c.emit({ id: 'airbusy', kind: 'air', text: `${air.length} aircraft within 60 km of Pearson, busier than usual for the past hours.`, certainty: 'observed', ...PEARSON, weight: 0.5, evidence: air.slice(0, 3) });
  } },
  { id: 'ttc', run(c) {
    const tr = c.entities('subway', 'lightrail', 'bus').filter((e) => e.source === 'transit-ttc' && c.now - e.t < 4 * MIN); if (tr.length < 300) return;
    const cars = tr.filter((e) => e.kind === 'lightrail').length, full = tr.filter((e) => /standing|full|crushed/i.test(String(e.props.occupancy ?? '')));
    c.emit({ id: 'ttc-now', kind: 'transit', text: `${tr.length} TTC buses and streetcars in service, ${cars} of them streetcars${full.length ? `; ${full.length} report standing room only` : ''}.`, certainty: 'observed', ...DOWNTOWN, weight: full.length >= 25 ? 0.5 : 0.32, evidence: (full.length ? full : tr).slice(0, 2) });
    const crowd = knot(full, 900);
    if (crowd.length >= 6) c.emit({ id: 'ttc-crowd', kind: 'transit', text: `${crowd.length} crowded TTC vehicles within 900 m of each other near ${crowd[0].props.routeName ? `route ${crowd[0].props.routeName}` : 'downtown'}.`, certainty: 'observed', ...mid(crowd), weight: 0.46, evidence: crowd.slice(0, 4) });
  } },
];
