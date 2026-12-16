import { defineAdapter, ts } from '../../../../server/src/core/adapter.ts';
import type { Entity } from '../../../../shared/model.ts';

/**
 * Lake Ontario's level at the Toronto Harbour gauge (Fisheries and Oceans Canada, station 13320, readings every 3 minutes).
 * Lake Ontario has no tide to speak of, so this is not a tide: what moves it is the season, the wind piling water against the
 * shore, and seiches. Levels are metres above chart datum, which is 74.2 m above sea level (IGLD 1985).
 */
const IWLS = 'https://api-iwls.dfo-mpo.gc.ca/api/v1';
const DATUM_M = 74.2;
let station: { id: string; lat: number; lon: number } | undefined;

export default defineAdapter({
  id: 'lake-level',
  intervalMs: 6 * 60e3,
  staleAfterMs: 2 * 3600e3,
  async poll(ctx) {
    if (!station) { const s = await ctx.json<any[]>(`${IWLS}/stations?code=13320`); station = { id: s[0].id, lat: s[0].latitude, lon: s[0].longitude }; }
    const st = station;
    const iso = (t: number) => new Date(t).toISOString().slice(0, 19) + 'Z', now = Date.now();
    const d = await ctx.json<any[]>(`${IWLS}/stations/${st.id}/data?time-series-code=wlo&from=${iso(now - 6 * 3600e3)}&to=${iso(now)}`);
    const pts = d.map((x) => ({ t: ts(x.eventDate)!, v: Number(x.value) })).filter((x) => x.t && Number.isFinite(x.v)).sort((a, b) => a.t - b.t);
    const last = pts.at(-1); if (!last) throw new Error('no Toronto Harbour readings in the last 6 hours');
    const hourAgo = pts.find((x) => x.t >= last.t - 3600e3) ?? pts[0];
    const change = Math.round((last.v - hourAgo.v) * 100);
    const e: Entity = {
      id: 'lake-level:13320', kind: 'gauge', source: 'lake-level', label: 'Lake Ontario at Toronto Harbour', lat: st.lat, lon: st.lon, t: last.t, basis: 'observed',
      expires: last.t + 3600e3,
      props: { levelM: +(DATUM_M + last.v).toFixed(2), aboveDatumM: +last.v.toFixed(3), changeCmPerHour: change, trend: change > 1 ? 'rising' : change < -1 ? 'falling' : 'steady', readings: pts.length },
    };
    ctx.setEntities([e]);
  },
});
