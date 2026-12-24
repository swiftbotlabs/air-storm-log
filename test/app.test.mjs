// Offline tests: every outside read is replayed from test/fixtures.json, which was recorded from the live sources.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import worker from "../src/index.js";
import { numbersOk, flaw } from "../src/kit.js";
const at = (f) => JSON.parse(fs.readFileSync(new URL(f, import.meta.url), "utf8")), { cases, changed, now, bundled } = at("./cases.json"), FX = at("./fixtures.json");
if (now) { const R = Date, t = R.parse(now); globalThis.Date = class extends R { constructor(...a) { super(...(a.length ? a : [t])); } static now() { return t; } }; }
const key = (u, o) => (o?.body ? `${u} ${o.body}` : String(u));
const replay = (edit = (x) => x) => async (u, o) => { const x = FX[key(u, o)]; if (!x) throw new Error(`no fixture for ${u}`); return new Response(edit(x.body), { status: x.status }); };
console.log = () => {};
const OPEN = { idFromName: (x) => x, get: () => ({ fetch: async () => Response.json({ ok: true }) }) }; // a budget that never runs out
async function ask(route, query, { fetch: f = replay(), env = {} } = {}) { const real = globalThis.fetch; globalThis.fetch = f; try { return await (await worker.fetch(new Request(`https://x${route}?${new URLSearchParams({ query })}`), env)).json(); } finally { globalThis.fetch = real; } }
for (const c of cases) test(c.query.slice(0, 90), async () => { const d = await ask(c.route, c.query); assert.equal(d.status, c.status || "ok"); for (const m of c.must) assert.match(d.answer, new RegExp(m, "i")); });
// a changed source record must change the answer, so the tests above cannot pass by accident
for (const c of changed) test(`changed record: ${c.query.slice(0, 70)}`, async () => { const d = await ask(c.route, c.query, { fetch: replay((b) => b.replaceAll(c.from, c.to)) }); for (const m of c.must) assert.match(d.answer, new RegExp(m, "i")); });
test("when a source is down the answer says so and gives no figure", { skip: bundled && "the lists are bundled with the Worker" }, async () => { const d = await ask(cases[0].route, cases[0].query, { fetch: async () => { throw new Error("down"); } }); assert.notEqual(d.status, "ok"); assert.ok(d.confidence <= 0.8); });
test("a model's wording is kept only when its figures are in the record", async () => {
  const good = await ask(cases[0].route, cases[0].query), say = (answer) => ({ BUDGET: OPEN, AI: { run: async () => ({ response: JSON.stringify({ answer }) }) } });
  const ok = await ask(cases[0].route, cases[0].query, { env: say(`${good.answer} That is what the record shows.`) }); assert.match(ok.answer, /the record shows\.$/); assert.equal(ok.details.method, "record, worded by a model"); assert.equal(ok.details.record_answer, good.answer);
  const kept = await ask(cases[0].route, cases[0].query, { env: { BUDGET: OPEN, AI: { run: async () => ({ response: '{"keep": true}' }) } } }); assert.equal(kept.answer, good.answer); assert.equal(kept.details.method, "record");
  const bad = await ask(cases[0].route, cases[0].query, { env: say("The figure is 987654321.5.") }); assert.equal(bad.answer, good.answer); assert.match(bad.details.note, /discarded/);
});
test("number guard", () => { assert.ok(numbersOk("about 1,234.6", "1234.56")); assert.ok(!numbersOk("1,300", "1234.56")); assert.ok(!numbersOk("0xabc0000000000000000000000000000000000000", "0xabd0000000000000000000000000000000000000")); });
test("a wording that contradicts the record or calls it incomplete is refused", () => { const r = { answer: "No. It moved 5 USDT.", record: { amount: "5" } }; assert.equal(flaw("No, it moved 5 USDT.", r, ""), null); assert.match(flaw("Yes, 5 USDT arrived.", r, ""), /contradicted/); assert.match(flaw("The provided record does not contain that transaction.", r, ""), /incomplete/); });
test("serves its miner file, health and page", async () => { for (const [p, m] of [["/miner.yaml", /^version:/], ["/health", /"ok":true/], ["/", /<h1>/]]) { const r = await worker.fetch(new Request(`https://x${p}`), {}); assert.equal(r.status, 200); assert.match(await r.text(), m); } });
test("miner file carries the shapes a registration needs, and every mapped field is declared", async () => { const y = await (await worker.fetch(new Request("https://x.dev/miner.yaml"), {}, {})).text(); for (const k of ["input_schema:", "output_schema:", "intent_mapping:"]) assert.equal(y.split("\n").filter((l) => l === k).length, 1, k); const out = y.split("\noutput_schema:\n")[1].split("\nintent_mapping:\n"); for (const m of out[1].split("semantics:")[0].matchAll(/^ {8}path: (\S+)$/gm)) assert.match(out[0], new RegExp(`^    ${m[1]}:$`, "m"), m[1]); });

test("readings in the question: the index comes from the EPA table, no lookup", async () => {
  const { aqiOf, givenAir } = await import("../src/given.js"), A = (x) => givenAir(x)?.answer;
  assert.deepEqual([aqiOf("PM2.5 (24-hour)", 9.0), aqiOf("PM2.5 (24-hour)", 35.4), aqiOf("PM2.5 (24-hour)", 55.4), aqiOf("PM10 (24-hour)", 154), aqiOf("ozone (8-hour)", 70), aqiOf("ozone (8-hour)", 300)], [50, 100, 150, 100, 100, null]);
  assert.equal(A("Overall US AQI for Anytown, given ozone (8-hour) 62 ppb, PM2.5 (24-hour) 131.0 µg/m³? Name the pollutant that sets it."), "AQI 206, Very Unhealthy, driven by PM2.5 (24-hour).");
  assert.equal(A("Ozone is 0.093 ppm and PM10 is 50 micrograms per cubic metre. What is the AQI?"), "AQI 169, Unhealthy, driven by ozone (8-hour).");
  assert.match(A("PM2.5 is 38 and ozone AQI is 91; the school wants to hold sports day outside. The PM2.5 value is in micrograms per cubic metre. Which pollutant drives the AQI?"), /^AQI 107, Unhealthy for Sensitive Groups, driven by PM2.5/);
  assert.equal(givenAir("What is the AQI in Paris, France right now?"), null);
  assert.equal(givenAir("What was the PM2.5 AQI at the Harbour Street station on 3 May 2026?"), null);
});
test("an alert quoted in the question is judged by its own clock", async () => {
  const { givenAlert } = await import("../src/given.js"), A = (x) => givenAlert(x)?.answer;
  assert.equal(A("Tornado Warning, Boise, Idaho, issued 5:02 PM, expires 5:41 PM. It is 5:22 PM. Is it still active, and how long does it have left?"), "Yes, still active for 19 more minutes, until 5:41 PM.");
  assert.equal(A("Severe Thunderstorm Warning in effect for Boise from 9:20 AM to 10:05 AM. A street market starts at 11:00 AM. Is the alert still active then?"), "No: it expires at 10:05 AM, 55 minutes before the start.");
  assert.equal(A("A warning runs from 11:40 PM to 12:30 AM. Is it active at 12:10 AM?"), "Yes, still active for 20 more minutes, until 12:30 AM.");
  assert.equal(A("Which storm warnings covered Boise on 4 May 2026 at 02:00 UTC, and until when?"), undefined);
  assert.equal(A("A tornado watch is in force until 9 PM, and a tornado warning for our county expired at 6:40 PM. It is 7 PM. Can we resume the outdoor concert?"), undefined);
  assert.equal(A("Is there a tornado warning for Miami, Florida right now?"), undefined);
});
test("the threat an alert names, and what to do", async () => {
  const { givenAlert } = await import("../src/given.js");
  assert.equal(givenAlert("Severe Thunderstorm Warning for Boise, Idaho until 4:10 PM (hail up to 1.5 inches; wind up to 70 mph). What is the main threat, and what should an open-air theatre there do?").answer, "The main threat is hail up to 1.5 inches and wind up to 70 mph. For an open-air theatre: stop, and go into a solid building, away from windows; clear tents and cranes until the warning ends at 4:10 PM.");
});
