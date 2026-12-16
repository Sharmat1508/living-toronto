import { readFileSync } from 'node:fs';
import { defineAdapter, plain } from '../../../../server/src/core/adapter.ts';
import { pb } from '../../../../server/src/adapters/transit/_gtfs.ts';
import type { CityEvent } from '../../../../shared/model.ts';

/**
 * TTC service alerts (GTFS-realtime Alerts from gtfsrt.ttc.ca): closures, reduced service, detours and delays, with the
 * TTC's own wording. A subway alert is placed at the stations it names when stations.json knows them; others are line-wide.
 */
type Msg = Map<number, (number | Buffer)[]>;
const sub = (m: Msg | undefined, n: number): Msg[] => (m?.get(n) ?? []).filter(Buffer.isBuffer).map((b) => pb(b as Buffer));
const num = (m: Msg | undefined, n: number) => { const v = m?.get(n)?.[0]; return typeof v === 'number' ? v : undefined; };
const str = (m: Msg | undefined, n: number) => { const v = m?.get(n)?.[0]; return Buffer.isBuffer(v) ? v.toString('utf8') : undefined; };
/** TranslatedString → English text */
const tr = (m: Msg | undefined) => { const ts = sub(m, 1); return str(ts.find((t) => (str(t, 2) ?? 'en').startsWith('en')) ?? ts[0], 1); };

const CAUSE = ['', 'Unknown cause', 'Other cause', 'Technical problem', 'Strike', 'Demonstration', 'Accident', 'Holiday', 'Weather', 'Maintenance', 'Construction', 'Police activity', 'Medical emergency'];
const EFFECT = ['', 'No service', 'Reduced service', 'Significant delays', 'Detour', 'Additional service', 'Modified service', 'Other effect', 'Unknown effect', 'Stop moved', 'No effect', 'Accessibility issue'];

interface Stations { lines: Record<string, { name: string; color: string }>; stations: { id: string; name: string; lat: number; lon: number; lines: string[]; stops?: string[] }[] }
let st: Stations | undefined;
const stations = () => (st ??= JSON.parse(readFileSync(new URL('../../stations.json', import.meta.url), 'utf8')) as Stations);

export default defineAdapter({
  id: 'ttc-alerts',
  intervalMs: 60e3,
  staleAfterMs: 10 * 60e3,
  async poll(ctx) {
    const feed = pb(await ctx.buffer('https://gtfsrt.ttc.ca/alerts/all?format=binary')), now = Date.now();
    const S = stations(), byStop = new Map<string, Stations['stations'][number]>();
    for (const s of S.stations) for (const id of s.stops ?? [s.id]) byStop.set(id, s);
    const ev: CityEvent[] = [];
    for (const e of sub(feed, 2)) {
      const a = sub(e, 5)[0]; if (!a) continue;
      const periods = sub(a, 1).map((p) => [(num(p, 1) ?? 0) * 1e3, (num(p, 2) ?? 0) * 1e3 || Infinity]);
      const cur = periods.find(([s, x]) => s <= now && now < x), next = periods.filter(([s]) => s > now).sort((x, y) => x[0] - y[0])[0];
      if (periods.length && !cur && !(next && next[0] - now < 12 * 3600e3)) continue; // past, or not until tomorrow
      const header = plain(tr(sub(a, 10)[0]) ?? '', 300); if (!header) continue;
      const desc = plain(tr(sub(a, 11)[0]) ?? '', 700), url = tr(sub(a, 8)[0]);
      const ents = sub(a, 5), routes = [...new Set(ents.map((x) => str(x, 2)).filter(Boolean) as string[])];
      const at = [...new Map(ents.map((x) => byStop.get(str(x, 5) ?? '')).filter(Boolean).map((s) => [s!.id, s!])).values()];
      const effect = num(a, 7) ?? 0, cause = num(a, 6) ?? 0, line = routes.map((r) => S.lines[r]).find(Boolean);
      const severity: 0 | 1 | 2 | 3 = !cur ? 0 : effect === 1 ? 2 : effect === 2 || effect === 3 ? (line ? 2 : 1) : effect === 4 || effect === 6 || effect === 9 ? 1 : 0;
      const [start, end] = cur ?? next ?? [undefined, undefined];
      ev.push({
        id: 'ttc-alerts:' + (str(e, 1) ?? header.slice(0, 40)), kind: 'transit-alert', source: 'ttc-alerts',
        title: header.replace(/\s*Thank you for your patience\.?$/i, ''), detail: desc || undefined,
        ...(at.length ? { lat: at.reduce((s, x) => s + x.lat, 0) / at.length, lon: at.reduce((s, x) => s + x.lon, 0) / at.length, place: at.map((x) => x.name).slice(0, 3).join(', ') } : {}),
        t: start && start <= now ? start : now, start, end: end === Infinity ? undefined : end, severity, basis: cur ? 'observed' : 'scheduled',
        url: url || 'https://www.ttc.ca/service-advisories', expires: end === Infinity ? now + 3600e3 : end,
        props: { routes, line: line?.name, color: line?.color, effect: EFFECT[effect] || undefined, cause: CAUSE[cause] || undefined, stations: at.length || undefined },
      });
    }
    ctx.setEvents(ev);
  },
});
