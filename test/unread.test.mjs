// A source that did not answer is never reported as "no record": the reply says that part could not be read.
import test from "node:test";
import assert from "node:assert/strict";
import { flaw } from "../src/kit.js";
import worker from "../src/index.js";
console.log = () => {};
async function ask(route, query, routes) {
  const real = globalThis.fetch, st = globalThis.setTimeout; globalThis.setTimeout = (f, ms, ...a) => st(f, ms > 0 && ms <= 11000 ? Math.ceil(ms / 1000) : ms, ...a);
  globalThis.fetch = async (u) => { u = decodeURIComponent(String(u)); for (const [re, body, status = 200] of routes) if (re.test(u)) return new Response(typeof body === "string" ? body : JSON.stringify(body), { status }); return new Response("busy", { status: 500 }); };
  try { return await (await worker.fetch(new Request(`https://x${route}?${new URLSearchParams({ query })}`), {}, { waitUntil() {} })).json(); } finally { globalThis.fetch = real; globalThis.setTimeout = st; }
}
const place = (n, lat, cc, admin1, country) => [new RegExp(`geocoding.*name=${n}`), { results: [{ name: n, latitude: lat, longitude: -96, country_code: cc, admin1, country, population: 1e5, feature_code: "PPL" }] }];
const WACO = place("Waco", 31.5, "US", "Texas", "United States"), LYON = place("Lyon", 45.7, "FR", "Rhone", "France"), NOWHERE = [/geocoding/, { generationtime_ms: 0.1 }];
const now = (v) => ({ current: { time: "2026-12-24T06:00", us_aqi: v, us_aqi_pm2_5: v, pm2_5: 7 } });
const failed = (r) => { assert.equal(r.status, "error"); assert.doesNotMatch(r.answer, /\bNo\b (?!figure)[^.]*(warning|alert|air quality)/); };
test("alert replies without a list are a failed read, not a quiet sky", async () => {
  assert.match((await ask("/v1/storm", "Any alerts in Waco, Texas right now?", [WACO, [/weather\.gov/, { features: [] }]])).answer, /^No National Weather Service alert is active/);
  failed(await ask("/v1/storm", "Any alerts in Waco, Texas right now?", [WACO, [/weather\.gov/, {}]]));
  failed(await ask("/v1/storm", "Any tornado warnings in Texas?", [[/weather\.gov/, {}]]));
});
test("a warning archive reply without its list is a failed read, not a day without warnings", async () => {
  const Q = "Was a tornado warning in force in Waco, Texas on 4 May 2025 at 20:00 UTC?";
  assert.match((await ask("/v1/storm", Q, [WACO, [/mesonet/, { sbws: [] }]])).answer, /^No tornado, severe thunderstorm or flash flood warning covers/);
  failed(await ask("/v1/storm", Q, [WACO, [/mesonet/, {}]]));
});
test("a forecast with empty hours is not a forecast without storms", async () => {
  const h = (c) => ({ hourly: { time: Array(48).fill("2026-12-24T06:00"), weather_code: Array(48).fill(c), wind_gusts_10m: Array(48).fill(20) } });
  assert.match((await ask("/v1/storm", "Is a thunderstorm coming to Lyon, France?", [LYON, [/v1\/forecast/, h(1)]])).answer, /No thunderstorm is forecast/);
  failed(await ask("/v1/storm", "Is a thunderstorm coming to Lyon, France?", [LYON, [/v1\/forecast/, h(null)]]));
});
test("a current index that is missing is not Good air", async () => { failed(await ask("/v1/air", "Is the air in Lyon, France unhealthy now?", [LYON, [/air-quality/, now(null)]])); });
test("a daily file without its lines is a failed read; a station is never swapped for a model of another town", async () => {
  const Q = "What was the AQI at the Waco station on 1 May 2025?", model = [/air-quality/, { hourly: { time: Array(24).fill("2025-05-01T00:00"), us_aqi: Array(24).fill(70), us_aqi_pm2_5: Array(24).fill(70) } }];
  failed(await ask("/v1/air", Q, [[/airnowtech/, "{}"], WACO, model]));
  const r = await ask("/v1/air", Q, [[/airnowtech/, "", 404], WACO, model]); assert.match(r.answer, /no daily monitor file/); assert.doesNotMatch(r.answer, /70/);
});
test("a place search that sent no list is not an unknown place", async () => {
  assert.equal((await ask("/v1/air", "What is the AQI in Waco, Texas now?", [NOWHERE])).status, "bad_input");
  assert.equal((await ask("/v1/air", "What is the AQI in Waco, Texas now?", [[/geocoding/, {}]])).status, "error");
});
test("two places, one of them unknown: the reply says that they are not compared", async () => {
  const r = await ask("/v1/air", "Is the air worse in Lyon or Quennevald now?", [LYON, NOWHERE, [/air-quality/, now(41)]]);
  assert.match(r.answer, /41/); assert.match(r.answer, /Quennevald, so the two are not compared/);
});
test("a day with a few modelled hours says how many", async () => {
  const some = Array.from({ length: 24 }, (_, i) => (i < 4 ? 30 : null)), r = await ask("/v1/air", "What was the AQI in Lyon, France on 3 March 2014?", [LYON, [/air-quality/, { hourly: { time: Array(24).fill("2014-03-03T00:00"), us_aqi: some, us_aqi_pm2_5: some, pm2_5: some, pm10: some } }]]);
  assert.match(r.answer, /Only 4 of the day's 24 hours have a figure/);
});
test("a model's wording that drops the unread part is not used", () => {
  const r = { status: "ok", record: { a: "yes" }, answer: "A is there. B could not be read just now." };
  assert.match(flaw("A is there.", r, "Are A and B there?") || "", /source was not read/);
  assert.equal(flaw("A is there; B could not be read.", r, "Are A and B there?"), null);
});
test("a longer name that begins with the one asked for is another place", async () => {
  const G = (name, country, population) => ({ name, country, population, country_code: "XX", latitude: 1, longitude: 1, timezone: "UTC", feature_code: "PPLA" }), Z = { current: { us_aqi: 40, us_aqi_pm2_5: 40, pm2_5: 7 } };
  const d = await ask("/v1/air", "What is the air quality in Porto now?", [[/geocoding/, { results: [G("Porto", "Portugal", 252687), G("Porto Alegre", "Brazil", 1488252)] }], [/air-quality/, Z]]); assert.match(d.answer, /in Porto, Portugal is 40/);
});
