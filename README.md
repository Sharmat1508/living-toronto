# Living Toronto

**A living 3D Toronto that runs on the city's real open data.** TTC buses and streetcars move where they really are,
planes line up on Pearson's runways, bikes come and go from Bike Share Toronto docks, Lake Ontario rises and falls at the
harbour gauge, and the city lights up when the sun goes down over the lake.

### 👉 Explore it live: [livingtoronto.dev](https://livingtoronto.dev)

Built on [Living Boston](https://github.com/RealMithrandir/living-boston) by [Philip Anderson](https://pja.fyi/).
Part of [Living World](https://world.pja.fyi/), a globe of cities people have built from it.

<!-- VIDEO: drag living-toronto.mp4 onto this line when editing on GitHub, and GitHub will host it here -->

## What it shows

- **The city:** about 450,000 buildings from Overture Maps and OpenStreetMap, from Pearson to Scarborough, on open
  elevation data, with streets, rail, piers, bridges, trees and street lamps. Real sun and moon, with dusk and night lighting.
- **The TTC, live:** around 1,500 buses and streetcars at their real positions, each on its own route line, with how full
  it is. Streetcars are told apart from buses using the TTC's own schedule.
- **110 subway and LRT stations** on Lines 1, 2, 4, 5 and 6, coloured by line. Interchanges such as Bloor-Yonge, Kennedy
  and Eglinton carry each line's colour.
- **TTC service alerts** in the TTC's own words (closures, reduced service, detours), pinned to the stations they affect.
- **Bike Share Toronto:** about 1,080 docks, with bikes, e-bikes and free spaces at each.
- **Weather:** live conditions, Environment Canada warnings and watches drawn over the city, and the Air Quality Health
  Index at Toronto's monitoring stations.
- **Streets:** City of Toronto road closures and high-impact work zones, drawn on the street itself.
- **The lake and the sky:** Lake Ontario's level at the Toronto Harbour gauge, ships on the lake, and aircraft around
  Pearson and Billy Bishop.
- **A city that notices things:** a rules engine reads across 16 live sources and writes plain notes, each marked as
  observed or inferred, for example:
  - *"1,746 TTC buses and streetcars in service, 205 of them streetcars; 30 report standing room only."*
  - *"Pearson is landing on runway 24L and departing 23, judging by tracks."* (inferred)
  - *"15 docks around Metro Hall Plaza are full, with no space to return a bike."*
  - *"Toronto Harbour rose 5 cm in the past hour, likely wind pushing the lake or a seiche."* (inferred)

Every item shows where it came from, how old it is, and whether it is observed, estimated, scheduled or simulated.

## What I built for Toronto

| | |
|---|---|
| [`cities/toronto/city.json`](cities/toronto/city.json) | The place: bounds from Pearson to Scarborough, metric units, Pearson's runways, the TTC live feed |
| [`ttc-stations.ts`](cities/toronto/adapters/transit/ttc-stations.ts) and [`make-stations.mjs`](cities/toronto/tools/make-stations.mjs) | Turns the TTC schedule's 244 platforms into 110 stations: platforms named per direction ("Avenue Station Eastbound Platform") are merged, and lines are found by streaming 300 MB of stop times |
| [`ttc-alerts.ts`](cities/toronto/adapters/transit/ttc-alerts.ts) | TTC service alerts, decoded from GTFS-realtime protobuf and placed at the affected stations |
| [`bikeshare-toronto.ts`](cities/toronto/adapters/transit/bikeshare-toronto.ts) | Bike Share Toronto's GBFS 3.0 feed, which names and counts things differently from older feeds |
| [`eccc.ts`](cities/toronto/adapters/env/eccc.ts) | Environment Canada weather alerts and Air Quality Health Index, standing in for the US weather feeds that do not cover Canada |
| [`road-restrictions.ts`](cities/toronto/adapters/roads/road-restrictions.ts) | City of Toronto road closures: all ~450 on the map, only arterial and expressway ones in City activity |
| [`lake-level.ts`](cities/toronto/adapters/env/lake-level.ts) | Lake Ontario at Toronto Harbour (Fisheries and Oceans Canada), Toronto's answer to a tide gauge |
| [`rules.ts`](cities/toronto/rules.ts) | What the city notices: empty and full dock clusters, TTC crowding, Pearson's runway direction, air quality, lake jumps, road closure clusters |
| [`registry/sources.json`](cities/toronto/registry/sources.json) | A record for each source: who publishes it, terms, update rate, and what was tested |

### Bugs found along the way

- **Every TTC vehicle showed up as a grey "bus".** The TTC's schedule is 50 MB, over the engine's 30 MB download limit,
  so the route lookup failed silently. Raising the limit for transit schedules
  ([`gtfs-rt.ts`](server/src/adapters/transit/gtfs-rt.ts)) fixed it for any large transit agency.
- **Packing a new city stopped without a word.** `tools/pack-city.sh` reads the previous `tiles.env` first, and a new city
  has none, so the script quit before writing it. Workaround: create an empty `cities/<city>/tiles.env` first.
- **Deploying from a local file still needed a download address.** `tools/get-city.sh` insists on `CITY_URL` even when given
  the file. Solved by publishing the baked map as a [release](https://github.com/Sharmat1508/living-toronto/releases).

## Run it

Needs Node 22.12 or newer and git. On Windows, use WSL.

```sh
git clone https://github.com/Sharmat1508/living-toronto && cd living-toronto
npm install
echo "CITY=toronto" >> .env
sh tools/get-city.sh   # downloads the baked map (83 MB) from this repository's release
npm run dev            # http://localhost:5173
```

To build the map yourself instead (about 30 minutes, 4 GB of memory, needs [uv](https://docs.astral.sh/uv/)): `npm run bake`.

To rebuild the station list after the TTC changes its network:

```sh
curl -o /tmp/ttc.zip http://opendata.toronto.ca/toronto.transit.commission/ttc-routes-and-schedules/OpenData_TTC_Schedules.zip
unzip -o /tmp/ttc.zip routes.txt trips.txt stops.txt stop_times.txt -d /tmp/ttc
node cities/toronto/tools/make-stations.mjs /tmp/ttc
```

Drag to pan, right-drag to turn and tilt, scroll to zoom. Click anything; double-click a vehicle to ride along.
`/` search · `L` layers · `T` time · `H` hide the interface · `?` about.

## How it's deployed

One DigitalOcean server in Toronto (1 vCPU, 1 GB), Docker, and Caddy for HTTPS, following Living Boston's
[deployment guide](docs/DEPLOY.md). The 3D drawing happens in each visitor's browser, so a small server is enough.

```sh
sh tools/pack-city.sh                           # package the baked map
sh deploy/push.sh root@SERVER_IP caddy          # send code and map, build, restart, check health
```

## Data

Toronto Transit Commission (live vehicles, service alerts, schedules), City of Toronto Open Data (road restrictions),
Bike Share Toronto, Environment and Climate Change Canada (weather alerts, Air Quality Health Index), Fisheries and Oceans
Canada (Toronto Harbour water level), OpenStreetMap contributors, Overture Maps, adsb.fi and adsb.lol, Open-Meteo, and the
other sources listed in [`cities/toronto/registry/sources.json`](cities/toronto/registry/sources.json) and
[`registry/`](registry/). Each keeps its own licence; map data © OpenStreetMap contributors.

Not affiliated with or endorsed by the TTC, the City of Toronto, the Government of Canada or any data provider. Not for
navigation, safety or travel decisions.

## Known limits

- Building heights are recorded where OpenStreetMap or Overture has them and estimated from the kind of building
  elsewhere. The City of Toronto's 3D massing model would make them exact.
- The CN Tower is not drawn yet.
- Subway trains are not in the TTC's live feed, so the subway shows its lines, stations and alerts but no moving trains.
- Building records (age, use, value) are Boston's only so far.

## Next

City of Toronto 3D buildings and street trees · the CN Tower · the future skyline from the City's development applications ·
the wider region (Mississauga, Vaughan, Markham) · sending the fixes above back to Living Boston.

Code is [MIT](LICENSE), from Living Boston. Questions and ideas: open an issue.
