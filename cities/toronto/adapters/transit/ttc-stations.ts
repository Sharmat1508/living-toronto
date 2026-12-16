import { readFileSync, statSync } from 'node:fs';
import { defineAdapter } from '../../../../server/src/core/adapter.ts';
import { inBounds, type Entity } from '../../../../shared/model.ts';

/**
 * TTC subway and LRT stations, coloured by the lines that call there. The list is built once from the TTC schedule by
 * cities/toronto/tools/make-stations.mjs (the schedule has platforms, not stations, and is too large to read here),
 * so this feed only reads stations.json and hands the stations over. Interchanges carry every line's colour.
 */
interface Line { id: string; short: string; name: string; color: string; type: 'subway' | 'lightrail' }
interface Station { id: string; name: string; lat: number; lon: number; lines: string[]; accessible?: boolean }
const FILE = new URL('../../stations.json', import.meta.url);

export default defineAdapter({
  id: 'ttc-stations',
  intervalMs: 6 * 3600e3,
  async poll(ctx) {
    const d = JSON.parse(readFileSync(FILE, 'utf8')) as { lines: Record<string, Line>; stations: Station[] };
    const t = Math.round(statSync(FILE).mtimeMs), out: Entity[] = [];
    for (const s of d.stations) {
      if (!inBounds(s.lat, s.lon)) continue;
      const ls = s.lines.map((id) => d.lines[id]).filter(Boolean);
      out.push({
        id: 'ttc-stations:' + s.id, kind: 'station', source: 'ttc-stations', label: s.name, lat: s.lat, lon: s.lon, t, basis: 'observed',
        props: {
          lines: ls.map((l) => l.id), names: ls.map((l) => l.name), colors: ls.map((l) => l.color), color: ls[0]?.color,
          modes: [...new Set(ls.map((l) => l.type))], accessible: s.accessible,
        },
      });
    }
    if (!out.length) throw new Error('no stations in stations.json: run cities/toronto/tools/make-stations.mjs');
    ctx.setEntities(out);
  },
});
