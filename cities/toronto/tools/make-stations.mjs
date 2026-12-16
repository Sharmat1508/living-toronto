// Builds cities/toronto/stations.json: every TTC subway and LRT station, with the lines that call there.
//
// The TTC schedule has no parent stations, only platforms ("Union Station - Northbound Platform Towards Finch"),
// and says which line stops where only in stop_times.txt (about 300 MB). So this runs once, here, not in the server:
//
//   curl -o /tmp/ttc.zip http://opendata.toronto.ca/toronto.transit.commission/ttc-routes-and-schedules/OpenData_TTC_Schedules.zip
//   unzip -o /tmp/ttc.zip routes.txt trips.txt stops.txt stop_times.txt -d /tmp/ttc
//   node cities/toronto/tools/make-stations.mjs /tmp/ttc
//
// Run it again when the TTC opens a line or a station.
// Platforms become one station when their names match after the platform words are dropped and they are close together.
import { createReadStream, readFileSync, writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { join } from 'node:path';

const dir = process.argv[2] ?? '/tmp/ttc';
const out = new URL('../stations.json', import.meta.url);
/** Rapid transit only: the subway lines and the LRT lines. Streetcars stop at every corner; those stay off. */
const LINES = new Set(['1', '2', '3', '4', '5', '6']);
/** Platforms of one station with the same name are merged when this close (metres). */
const MERGE_M = 600;

function parseCsv(text) {
  const rows = []; let row = [], f = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(f); f = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(f); rows.push(row); row = []; f = ''; }
    else f += c;
  }
  if (f || row.length) { row.push(f); rows.push(row); }
  const [head, ...body] = rows.filter((r) => r.length > 1 || r[0]);
  const h = head.map((x) => x.replace(/^﻿/, '').trim());
  return body.map((r) => Object.fromEntries(h.map((k, j) => [k, (r[j] ?? '').trim()])));
}
const read = (name) => parseCsv(readFileSync(join(dir, name), 'utf8'));
const dist = (a, b) => { const k = Math.PI / 180, x = (b.lon - a.lon) * k * Math.cos(((a.lat + b.lat) / 2) * k), y = (b.lat - a.lat) * k; return Math.hypot(x, y) * 6371e3; };

// 1. Lines
const lines = {};
for (const r of read('routes.txt')) {
  if (!LINES.has(r.route_short_name) || lines[r.route_id]) continue;
  const name = (r.route_long_name || `Line ${r.route_short_name}`).replace(/[()]/g, '').replace(/\s+-\s+/g, '–').replace(/\s+/g, ' ').trim();
  lines[r.route_id] = { id: r.route_id, short: r.route_short_name, name, color: /^[0-9a-f]{6}$/i.test(r.route_color) ? '#' + r.route_color.toUpperCase() : '#777777', type: +r.route_type === 1 ? 'subway' : 'lightrail' };
}
if (!Object.keys(lines).length) throw new Error('no subway or LRT lines in routes.txt');

// 2. Trips on those lines
const tripLine = new Map();
for (const r of read('trips.txt')) if (lines[r.route_id]) tripLine.set(r.trip_id, r.route_id);

// 3. Which lines call at which stop (streamed: the file is large)
const stopLines = new Map();
{
  const rl = createInterface({ input: createReadStream(join(dir, 'stop_times.txt')), crlfDelay: Infinity });
  let ti = -1, si = -1;
  for await (const line of rl) {
    const c = line.split(',');
    if (ti < 0) { const h = c.map((x) => x.replace(/^﻿/, '').replace(/"/g, '').trim()); ti = h.indexOf('trip_id'); si = h.indexOf('stop_id'); continue; }
    const l = tripLine.get(c[ti]?.replace(/"/g, '')); if (!l) continue;
    const s = c[si].replace(/"/g, ''); (stopLines.get(s) ?? stopLines.set(s, new Set()).get(s)).add(l);
  }
}

// 4. Platforms → stations
const groups = [];
for (const s of read('stops.txt')) {
  const ls = stopLines.get(s.stop_id); if (!ls) continue;
  const lat = +s.stop_lat, lon = +s.stop_lon; if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
  // "Union Station - Northbound Platform Towards Finch", "Avenue Station Eastbound Platform", "Kennedy Station LRT Platform"
  const base = s.stop_name.split(' - ')[0].replace(/\s+(?:(?:north|south|east|west)bound\s+)?(?:lrt\s+|subway\s+)?platform\b.*$/i, '').trim(), p = { lat, lon };
  let g = groups.find((x) => x.name === base && dist(x.first, p) < MERGE_M);
  if (!g) groups.push(g = { name: base, first: p, pts: [], lines: new Set(), wheel: [], ids: [] });
  g.pts.push(p); g.ids.push(s.stop_id); g.wheel.push(s.wheelchair_boarding);
  for (const l of ls) g.lines.add(l);
}

const order = (a, b) => (+lines[a].short || 99) - (+lines[b].short || 99);
const stations = groups.map((g) => {
  const lat = g.pts.reduce((a, p) => a + p.lat, 0) / g.pts.length, lon = g.pts.reduce((a, p) => a + p.lon, 0) / g.pts.length;
  const accessible = g.wheel.includes('1') ? true : g.wheel.length && g.wheel.every((w) => w === '2') ? false : undefined;
  const stops = [...new Set(g.ids)].sort();
  return { id: stops[0], name: g.name, lat: +lat.toFixed(6), lon: +lon.toFixed(6), lines: [...g.lines].sort(order), accessible, stops };
}).sort((a, b) => order(a.lines[0], b.lines[0]) || a.name.localeCompare(b.name));

writeFileSync(out, JSON.stringify({ generated: new Date().toISOString().slice(0, 10), source: 'TTC Routes and Schedules (City of Toronto Open Data)', lines, stations }, null, 1) + '\n');
const per = Object.values(lines).map((l) => `${l.name}: ${stations.filter((s) => s.lines.includes(l.id)).length}`).join(', ');
console.log(`${stations.length} stations written to cities/toronto/stations.json (${per})`);
