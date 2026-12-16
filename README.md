# Living Toronto

**A living 3D Toronto that runs on the city's real open data.** TTC buses and streetcars move where they really are,
planes line up on Pearson's runways, bikes come and go from Bike Share Toronto docks, and the city lights up when the sun
goes down over the lake.

Built on [Living Boston](https://github.com/RealMithrandir/living-boston) by [Philip Anderson](https://pja.fyi/).
Part of [Living World](https://world.pja.fyi/), a globe of cities people have built from it.

<!-- VIDEO: drag living-toronto.mp4 onto this line when editing on GitHub, and GitHub will host it here -->

## What it shows

- **The city:** about 450,000 buildings from Overture Maps and OpenStreetMap, from Pearson to the Beaches, on terrain from
  open elevation data, with streets, rail, piers, bridges, trees and street lamps.
- **The TTC, live:** around 1,700 buses and streetcars at their real positions every few seconds, each on its own route
  line, with how full it is. Streetcars are told apart from buses using the TTC's own schedule.
- **110 subway and LRT stations:** every station on Lines 1, 2, 4, 5 and 6, coloured by line. Interchanges such as
  Bloor-Yonge, Kennedy and Eglinton carry each line's colour.
- **Bike Share Toronto:** about 1,080 docks, with bikes, e-bikes and free spaces at each.
- **The sky and the lake:** aircraft around Pearson and Billy Bishop, ships on Lake Ontario, live weather, sun and moon.
- **A city that notices things:** a rules engine reads across sources and writes plain notes, each marked as observed or
  inferred, for example *"1,746 TTC buses and streetcars in service, 205 of them streetcars; 30 report standing room only"*,
  *"Pearson is landing on runway 23, judging by tracks"* or *"15 docks around Metro Hall Plaza are full."*

Every item shows where it came from, how old it is, and whether it is observed, estimated or simulated.

## What I added for Toronto

| | |
|---|---|
| [`cities/toronto/city.json`](cities/toronto/city.json) | The place: bounds from Pearson to Scarborough, metric units, Pearson's runways, the TTC feed |
| [`adapters/transit/ttc-stations.ts`](cities/toronto/adapters/transit/ttc-stations.ts) and [`tools/make-stations.mjs`](cities/toronto/tools/make-stations.mjs) | Turns the TTC schedule's 244 platforms into 110 stations: platforms named per direction ("Avenue Station Eastbound Platform") are merged, and lines are found from 300 MB of stop times |
| [`adapters/transit/bikeshare-toronto.ts`](cities/toronto/adapters/transit/bikeshare-toronto.ts) | Bike Share Toronto's GBFS 3.0 feed, which names and counts things differently from older feeds |
| [`rules.ts`](cities/toronto/rules.ts) | What the city notices: empty and full dock clusters, TTC crowding, Pearson's runway direction |
| [`registry/sources.json`](cities/toronto/registry/sources.json) | A record for each source: who publishes it, terms, update rate, what was tested |
| Engine fix in [`gtfs-rt.ts`](server/src/adapters/transit/gtfs-rt.ts) | The TTC's schedule is 50 MB, over the engine's 30 MB download limit, so every vehicle fell back to "bus" with no colour. Raising the limit for transit schedules fixed it for any large agency |

## Run it

Needs Node 22.12 or newer, git and [uv](https://docs.astral.sh/uv/). On Windows, use WSL.

```sh
git clone https://github.com/Sharmat1508/living-toronto && cd living-toronto
npm install
echo "CITY=toronto" >> .env
npm run bake          # builds the map from open data: about 30 minutes the first time, 4 GB of memory
npm run dev           # http://localhost:5173
```

To rebuild the station list after the TTC changes its network:

```sh
curl -o /tmp/ttc.zip http://opendata.toronto.ca/toronto.transit.commission/ttc-routes-and-schedules/OpenData_TTC_Schedules.zip
unzip -o /tmp/ttc.zip routes.txt trips.txt stops.txt stop_times.txt -d /tmp/ttc
node cities/toronto/tools/make-stations.mjs /tmp/ttc
```

Drag to pan, right-drag to turn and tilt, scroll to zoom. Click anything; double-click a vehicle to ride along.
`/` search · `L` layers · `T` time · `H` hide the interface · `?` about.

## Data

TTC (vehicle positions and schedules), City of Toronto Open Data, Bike Share Toronto, OpenStreetMap contributors,
Overture Maps, adsb.fi and adsb.lol, Open-Meteo, and the other sources listed in
[`cities/toronto/registry/sources.json`](cities/toronto/registry/sources.json) and [`registry/`](registry/). Each keeps its
own licence; map data © OpenStreetMap contributors.

Not affiliated with or endorsed by the TTC, the City of Toronto or any data provider. Not for navigation, safety or travel
decisions.

## Known limits

- Building heights are recorded where OpenStreetMap or Overture has them and estimated from the kind of building
  elsewhere. The City of Toronto's 3D massing model would make them exact. It is next on the list.
- The CN Tower is not drawn yet.
- Subway trains are not in the TTC's live feed, so the subway shows its lines and stations but no moving trains.
- Building records (age, use, value) are Boston's only so far.

## Next

City of Toronto 3D buildings and street trees · the CN Tower · the future skyline: approved and rising towers from the City's
development applications · a public site.

Code is [MIT](LICENSE), from Living Boston. Questions and ideas: open an issue.
