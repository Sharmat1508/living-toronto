import { defineAdapter, ts, plain } from '../../../../server/src/core/adapter.ts';
import { inBounds, type CityEvent, type Entity } from '../../../../shared/model.ts';

/**
 * Environment and Climate Change Canada, through its free OGC API (api.weather.gc.ca, no key):
 *  - weather alerts for the zones over Toronto: warnings, watches, advisories and special weather statements;
 *  - the Air Quality Health Index measured at Toronto's stations every hour.
 * These stand in for the US National Weather Service feeds, which do not cover Canada.
 */
const API = 'https://api.weather.gc.ca/collections';
const BBOX = '-79.70,43.55,-79.10,43.88';
const TZ = 'America/Toronto';
const clock = (t: number) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ, weekday: 'short', hour: 'numeric', minute: '2-digit' }).format(t);
const sentence = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

const alerts = defineAdapter({
  id: 'eccc-alerts',
  intervalMs: 2 * 60e3,
  staleAfterMs: 15 * 60e3,
  async poll(ctx) {
    const d = await ctx.json<any>(`${API}/weather-alerts/items?f=json&lang=en&limit=200&bbox=${BBOX}`);
    const ev: CityEvent[] = [], seen = new Set<string>(), now = Date.now();
    for (const f of d.features ?? []) {
      const p = f.properties ?? {}; if (p.status_en === 'ended') continue;
      const end = ts(p.event_end_datetime) ?? ts(p.expiration_datetime); if (end && end < now) continue;
      const name: string = p.alert_name_en ?? p.alert_short_name_en ?? 'weather alert', key = `${name}|${end}`;
      if (seen.has(key)) continue; seen.add(key); // the same alert is repeated once per forecast zone
      const colour = String(p.risk_colour_en ?? '').toLowerCase(), type = String(p.alert_type ?? '');
      const severity: 0 | 1 | 2 | 3 = colour === 'red' ? 3 : colour === 'orange' || type === 'warning' ? 2 : type === 'watch' || type === 'advisory' || colour === 'yellow' ? 1 : 0;
      const ring: [number, number][] | undefined = f.geometry?.type === 'Polygon' ? f.geometry.coordinates[0].map(([x, y]: number[]) => [y, x])
        : f.geometry?.type === 'MultiPolygon' ? f.geometry.coordinates[0][0].map(([x, y]: number[]) => [y, x]) : undefined;
      const c = ring?.reduce((s, q) => [s[0] + q[0] / ring.length, s[1] + q[1] / ring.length], [0, 0]);
      ev.push({
        id: 'eccc-alerts:' + (p.feature_id ?? key), kind: /air quality|smoke/i.test(name) ? 'air-quality' : 'weather-alert', source: 'eccc-alerts',
        title: sentence(name) + (end ? ` until ${clock(end)}` : ''), detail: plain([p.impact_en, p.alert_text_en].filter(Boolean).join(' '), 700),
        ...(c && inBounds(c[0], c[1], 0.3) ? { lat: c[0], lon: c[1] } : {}), place: p.feature_name_en, t: ts(p.publication_datetime) ?? now,
        start: ts(p.validity_datetime), end, severity, basis: 'observed', url: 'https://weather.gc.ca/warnings/index_e.html?prov=on', expires: end,
        props: { event: name, type, colour: colour || undefined, confidence: p.confidence_en ?? undefined, status: p.status_en, ...(ring ? { polygon: ring } : {}) },
      });
    }
    ctx.setEvents(ev);
  },
});

const RISK = (v: number) => (v >= 10.5 ? 'very high' : v >= 6.5 ? 'high' : v >= 3.5 ? 'moderate' : 'low');
const aqhi = defineAdapter({
  id: 'eccc-aqhi',
  intervalMs: 15 * 60e3,
  staleAfterMs: 3 * 3600e3,
  async poll(ctx) {
    const d = await ctx.json<any>(`${API}/aqhi-observations-realtime/items?f=json&limit=50&latest=true&bbox=${BBOX}`);
    const out: Entity[] = [], ev: CityEvent[] = [];
    for (const f of d.features ?? []) {
      const p = f.properties ?? {}, [lon, lat] = f.geometry?.coordinates ?? [], v = Number(p.aqhi);
      if (p.latest === false || !Number.isFinite(v) || lat == null || !inBounds(lat, lon, 0.1)) continue;
      const t = ts(p.observation_datetime) ?? Date.now(), label = `Air quality: ${p.location_name_en}`;
      out.push({ id: 'eccc-aqhi:' + p.location_id, kind: 'sensor', source: 'eccc-aqhi', label, lat, lon, t, basis: 'observed', expires: t + 3 * 3600e3,
        props: { aqhi: Math.round(v * 10) / 10, risk: RISK(v), station: p.location_name_en, note: p.special_notes_en || undefined } });
      if (v >= 6.5) ev.push({ id: 'eccc-aqhi:high:' + p.location_id, kind: 'air-quality', source: 'eccc-aqhi', title: `Air quality is ${RISK(v)} risk at ${p.location_name_en} (AQHI ${Math.round(v)})`,
        lat, lon, place: p.location_name_en, t, severity: v >= 10.5 ? 3 : 2, basis: 'observed', url: 'https://weather.gc.ca/airquality/pages/onaq-001_e.html', expires: t + 2 * 3600e3, props: { aqhi: v } });
    }
    if (!out.length) throw new Error('no AQHI stations over Toronto');
    ctx.setEntities(out); ctx.setEvents(ev);
  },
});

export default [alerts, aqhi];
