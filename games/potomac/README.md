# POTOMAC QUEST

An open-world driving adventure on a real 3D map of Potomac, Rockville, Gaithersburg, Bethesda and Washington, DC. You drive one of two Tesla Model X SUVs (light grey and dark grey). The game has a working GPS, a 10-mission PG story, side jobs, a boat on the river and six original radio stations. Built with three.js r169 (vendored) and WebAudio. No pointer lock, no video, no external services at runtime.

## Map data and coverage
- **Roads, buildings, land use, water, public POIs:** © OpenStreetMap contributors, ODbL. Taken from the Geofabrik extracts for district-of-columbia, maryland and virginia and parsed with pyosmium (`tools/extract.py`, `tools/build.py`).
- **Elevation:** USGS 3DEP / SRTM, from the Mapzen/Tilezen terrarium tiles on AWS Open Data, z14, resampled to a 20 m grid (`tools/dem.py`).
- **Bounds:** 38.855–39.205 N, 77.320–76.985 W, about 29 × 38.9 km. Covers Gaithersburg (Kentlands, Lakelands, Rio, Olde Towne, the Montgomery Village edge), Rockville (Town Center, Rockville Pike, Twinbrook, King Farm, Fallsgrove, Shady Grove) and the I-270 corridor, Great Falls/Potomac to the west, then Bethesda, Cabin John, Glen Echo, Georgetown, downtown DC, the National Mall, the Capitol and Arlington.
- **Projection:** local metres centred on 39.018 N, 77.208 W (x east, z south). See `data/meta.json`.
- **Data contents:** 113,655 road ways and 209,453 graph edges, with names, lanes, one-ways, speed limits, signals, bridges and 2,671 turn restrictions. Also 434,093 buildings in 1,152 one-kilometre tiles that stream in as you drive, and 31.7k public places and 17k street entries for search. The data has no street addresses or house numbers; address-style and private house names are stripped at build time.

## Start
You start at Potomac Village (River Road and Falls Road), with both Model X SUVs parked at the curb. The game has no home or address feature.

## Look
River water is a custom shader with flowing waves, fresnel sky reflection, sun glint, shore foam and white water where the real river surface drops (Great Falls). Suburban houses get hip or gable roofs, shingles, brick, siding or stone walls, trimmed windows and shutters; offices get panels and storefronts; towers get glass curtain walls. Roads are densified to follow the terrain. Potomac's residential streets are heavily wooded, in late-autumn colours.

## Tests
```
python3 -m http.server 8231 &      # from the repo root
NODE_PATH=<dir with playwright> node games/potomac/tests/potomac.test.js
```
The test covers data loading, true-distance geography checks, GPS routes on named roads, both cars, a Potomac, a DC and a Rockville mission, the courier run, the boat, save/load, day/night, radio, rerouting, iPhone touch and the arcade listing.

## Code map
- `js/data.js`: world loader and road graph.
- `js/render.js`: streamed terrain, roads, buildings, trees, water, landmarks, sky.
- `js/modelx.js`: the Model X: one lofted shell at real dimensions (5.05 × 2.00 m, 2.27 m with mirrors, 1.68 m tall, 2.96 m wheelbase) cut into front doors, double-hinged falcon-wing doors, frunk and lamps; 20" (light grey) and 22" (dark grey) turbine-style wheels; clearcoat paint; landscape centre screen.
- `js/landmarks.js`: Great Falls Tavern, Lock 20 and Lock 7 with mitre gates, the Olmsted Island boardwalk, the Smithsonian Castle and the Kennedy Center.
- `js/models.js`: traffic, people, boat.
- `js/physics.js`: driving, walking, swimming, boating.
- `js/nav.js`: search, A* routing, guidance.
- `js/traffic.js`: traffic and signals.
- `js/story.js`: missions.
- `js/audio.js`: radio and sound effects.
- `js/map.js`: full map and minimap.
- `js/main.js`: game loop and HUD.
