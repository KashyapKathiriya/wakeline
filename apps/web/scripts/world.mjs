// Draws the world as a grid of dots, each tagged with its country. Run once; the output is committed.
//   pnpm --filter @wakeline/web world
import { writeFileSync } from "node:fs";
import { geoBounds, geoCentroid, geoContains } from "d3-geo";
import iso from "i18n-iso-countries";
import { feature } from "topojson-client";
import world from "world-atlas/countries-50m.json" with { type: "json" };

const STEP = 2.2, TOP = 78, BOTTOM = -56;
const countries = feature(world, world.objects.countries).features
  .filter((f) => f.id !== "010")
  .map((f) => ({ f, code: iso.numericToAlpha2(f.id) ?? "", box: geoBounds(f) }));
const inBox = ([[w, s], [e, n]], lon, lat) => lat >= s && lat <= n && (w <= e ? lon >= w && lon <= e : lon >= w || lon <= e);
const at = (lon, lat) => [Math.round((lon + 180) * 10) / 10, Math.round((TOP - lat) * 10) / 10];

const dots = [];
for (let lat = TOP - 2; lat > BOTTOM; lat -= STEP) {
  for (let lon = -179; lon < 180; lon += STEP) {
    const hit = countries.find((c) => inBox(c.box, lon, lat) && geoContains(c.f, [lon, lat]));
    if (hit) dots.push([...at(lon, lat), hit.code]);
  }
}
// Where to mark each country. The largest piece, so that France is not placed in the Atlantic.
const centres = {};
for (const { f, code } of countries) {
  if (!code) continue;
  const parts = f.geometry.type === "MultiPolygon" ? f.geometry.coordinates.map((c) => ({ type: "Polygon", coordinates: c })) : [f.geometry];
  const biggest = parts.sort((a, b) => b.coordinates[0].length - a.coordinates[0].length)[0];
  centres[code] = at(...geoCentroid(biggest));
}
centres.US = at(-98, 39);
writeFileSync(new URL("../src/geo/world.json", import.meta.url), JSON.stringify({ width: 360, height: TOP - BOTTOM, step: STEP, dots, centres }));
console.log(dots.length, "dots,", Object.keys(centres).length, "countries");
