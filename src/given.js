// Questions that bring their own readings or their own alert text: worked out here, by the published rules, without a lookup.
import { category } from "./core.js";
// US EPA breakpoints (PM2.5 as revised in May 2024): [AQI low, AQI high, concentration low, concentration high]
const STEPS = [[0, 50], [51, 100], [101, 150], [151, 200], [201, 300], [301, 500]];
const TABLE = {
  "PM2.5 (24-hour)": { unit: "µg/m³", dp: 1, at: [[0, 9], [9.1, 35.4], [35.5, 55.4], [55.5, 125.4], [125.5, 225.4], [225.5, 325.4]] },
  "PM10 (24-hour)": { unit: "µg/m³", dp: 0, at: [[0, 54], [55, 154], [155, 254], [255, 354], [355, 424], [425, 604]] },
  "ozone (8-hour)": { unit: "ppb", dp: 0, at: [[0, 54], [55, 70], [71, 85], [86, 105], [106, 200]] },
  "NO2 (1-hour)": { unit: "ppb", dp: 0, at: [[0, 53], [54, 100], [101, 360], [361, 649], [650, 1249], [1250, 2049]] },
  "SO2 (1-hour)": { unit: "ppb", dp: 0, at: [[0, 35], [36, 75], [76, 185], [186, 304]] },
  "CO (8-hour)": { unit: "ppm", dp: 1, at: [[0, 4.4], [4.5, 9.4], [9.5, 12.4], [12.5, 15.4], [15.5, 30.4], [30.5, 50.4]] },
};
export function aqiOf(pollutant, value) {
  const T = TABLE[pollutant]; if (!T || !(value >= 0)) return null; const k = 10 ** T.dp, c = Math.floor(value * k + 1e-6) / k, i = T.at.findIndex(([, hi]) => c <= hi); if (i < 0) return null;
  const [lo, hi] = T.at[i], [a, b] = STEPS[i]; return Math.round(((b - a) / (hi - lo)) * (c - lo) + a);
}
const NAMES = [["PM2.5 (24-hour)", "PM ?2[.,]?5|fine particles?|fine particulate matter"], ["PM10 (24-hour)", "PM ?10"], ["ozone (8-hour)", "ozone|O3"], ["NO2 (1-hour)", "NO2|nitrogen dioxide"], ["SO2 (1-hour)", "SO2|sulph?fur dioxide|sulfur dioxide"], ["CO (8-hour)", "CO|carbon monoxide"]];
const UNIT = "(?:µg|μg|ug|mcg|micrograms?)(?: ?\\/ ?m(?:³|3|\\^3)| per cubic met(?:er|re))|ppb|ppm|parts per billion|parts per million";
export function givenAir(text) {
  if (!/\b(AQI|air quality index|US index|highest index|that index|EPA(?:['’]s)?(?: current)? (?:table|breakpoints)|category|which pollutant|pollutant (?:that )?(?:sets|drives|is)|main pollutant)\b/i.test(text) || /\b(guideline|WHO|European|CAQI|DAQI|UK index|China|India)\b/.test(text)) return null;
  const L = [];
  for (const [p, re] of NAMES) {
    const m = text.match(new RegExp(`\\b(?:${re})(?![\\w])(?: ?\\([^)]{0,20}\\))?(?!\\s*AQI)(?:,?\\s+(?:level|reading|average|concentration|value|daily|24-hour|24 hour|8-hour|8 hour|1-hour|1 hour|mean|maximum|highest))*\\s*(?:is|was|of|at|averaged|averages|measured|reads?|=|:|,)?\\s*(?:at |of )?(\\d+(?:\\.\\d+)?)(?![- ]?hour)\\s*(${UNIT})?(?![\\w.]*\\d)`, "i")), n = m || text.match(new RegExp(`(\\d+(?:\\.\\d+)?)\\s*(${UNIT}) (?:of |for )?(?:${re})(?![\\w])`, "i"));
    const own = text.match(new RegExp(`\\b(?:${re})(?: ?\\([^)]{0,20}\\))? (?:AQI|index)\\s*(?:is|was|of|at|=|:)?\\s*(\\d{1,3})\\b`, "i"));
    if (own) { L.push({ pollutant: p, aqi: +own[1], given: "AQI" }); continue; }
    if (!n) continue; let v = +n[1]; const u = String(n[2] || "").toLowerCase(), T = TABLE[p]; if (!u && T.unit !== "µg/m³") continue;
    if (T.unit === "ppb" && /ppm|million/.test(u)) v *= 1000; else if (T.unit === "ppm" && /ppb|billion/.test(u)) v /= 1000; else if (T.unit === "µg/m³" ? /pp|parts/.test(u) : /g/.test(u.replace(/^parts.*/, "")) && u) return null; // a gas in µg/m³ needs a temperature: left to the model
    const a = aqiOf(p, v); if (a === null) return null; L.push({ pollutant: p, value: v, unit: T.unit, aqi: a });
  }
  if (!L.length) return null; const S = [...L].sort((x, y) => y.aqi - x.aqi), top = S[0], rest = S.slice(1), tie = rest[0]?.aqi === top.aqi;
  return { status: "ok", final: !/\b(should|can we|can i|safe|outdoors?|outside|cancel|advice|advise)\b/i.test(text.replace(/should [^?]{2,60}? publish|what single[^?]*should/i, "")), own: true, source: "US EPA AQI breakpoints, applied to the readings in the question", fields: { aqi: top.aqi, category: category(top.aqi), main_pollutant: top.pollutant }, record: { readings: S.map((x) => ({ ...x, category: category(x.aqi) })), rule: "the overall AQI is the highest of the pollutants' own values" },
    answer: `AQI ${top.aqi}, ${category(top.aqi)}, driven by ${top.pollutant}${tie ? ` and ${rest[0].pollutant} alike` : ""}.` };
}
const CLOCK = "(\\d{1,2})(?:[:.](\\d{2}))? ?([ap])\\.?m\\b\\.?|(\\d{1,2}):(\\d{2})(?: ?(?:UTC|GMT|Z|hours|local))?", mins = (m, i = 1) => (m[i + 2] ? (+m[i] % 12) * 60 + +(m[i + 1] || 0) + (m[i + 2].toLowerCase() === "p" ? 720 : 0) : +m[i + 3] * 60 + +m[i + 4]);
const show = (s) => s.trim().replace(/\s+/g, " ").replace(/\.$/, "");
// "Tornado Warning, issued 8:14 PM, expires 8:43 PM. Is it still active at 8:24 PM?": the clock decides
export function givenAlert(text) {
  if (!/\b(warning|watch|advisory|alert)\b/i.test(text)) return null; const R = (re) => new RegExp(re.replace("CLOCK", CLOCK), "gi");
  const ends = [...text.matchAll(R(`\\b(?:expires?|expired|until|ends?|ended|through|till)(?: at| is)? (?:CLOCK)`)), ...text.matchAll(new RegExp(`(?:${CLOCK})(?: today)? ?(?:to|-|–|until) ?(?:${CLOCK})`, "gi"))].map((m) => (m.length > 6 ? { t: mins(m, 6), from: mins(m, 1), raw: m[0].replace(/^.*(?:to|-|–|until) ?/i, ""), i: m.index, n: m[0].length } : { t: mins(m), raw: m[0].replace(/^\D+/, ""), i: m.index, n: m[0].length }));
  const uniq = [...new Set(ends.map((e) => e.t))]; if (uniq.length !== 1) return null; const e = ends.find((x) => x.from !== undefined) || ends[0];
  const iss = text.match(new RegExp(`\\b(?:issued|from|since|began|starting)(?: at)? (?:${CLOCK})`, "i")), from = e.from ?? (iss ? mins(iss) : null);
  const threat = [...new Set([...text.matchAll(/\b(?:hail|winds?|gusts?)(?: of)? up to [\d.]+ ?(?:inch(?:es)?|mph|km\/h|cm|knots)|tornado (?:possible|observed|radar[- ]indicated|reported|confirmed)/gi)].map((m) => m[0]))];
  if (threat.length && /\bwarning\b/i.test(text) && /\bmain threat\b|\bwhat should\b/i.test(text)) { const tor = /\btornado warning\b/i.test(text), who = (text.match(/\bwhat should (.{2,60}?)(?: there)? do\b/i) || [])[1], E = show(ends[0].raw);
    return { status: "ok", final: true, own: true, source: "the alert text in the question; National Weather Service safety rules", fields: { active: true }, record: { alert_ends: E, threat }, answer: `${tor ? `A tornado is the main threat (the warning names ${threat.join("; ")})` : `The main threat is ${threat.join(" and ")}`}. ${who ? `For ${who}: stop, and` : "Stop outdoor work and"} go into a solid building, ${tor ? "to a basement or an inside room on the lowest floor" : "away from windows"}; clear tents and cranes until the warning ends at ${E}.` }; }
  let rest = text; for (const x of ends) rest = rest.slice(0, x.i) + " ".repeat(x.n) + rest.slice(x.i + x.n); if (iss) rest = rest.replace(iss[0], " ".repeat(iss[0].length));
  const T = [...rest.matchAll(new RegExp(CLOCK, "gi"))].map((m) => ({ t: mins(m), raw: m[0], before: rest.slice(Math.max(0, m.index - 60), m.index), after: rest.slice(m.index + m[0].length, m.index + m[0].length + 90) })); if (!T.length || T.length > 2) return null;
  const isStart = (x) => /\b(starts?|begins?|starting|due|kick-?off|scheduled)\b[^.?]{0,30}$/i.test(x.before) || /^,? (?:when|as) [^.?]{2,80}\b(?:starts?|begins?|kicks? off|is due)\b/i.test(x.after), start = T.find(isStart), at = start || T.at(-1); if (T.length === 2 && !start) return null;
  let end = e.t, x = at.t; if (from !== null && end < from) end += 1440; if (from !== null && x < from && from - x > 720) x += 1440; if (from === null && end - x < -720) end += 1440;
  const d = end - x, u = (k) => `${k} minute${k === 1 ? "" : "s"}`, E = show(e.raw), early = from !== null && x < from;
  const answer = early ? `No: it takes effect only ${u(from - x)} after ${show(at.raw)}, and runs until ${E}.` : start ? (d > 0 ? `Yes: it expires at ${E}, ${u(d)} after the start.` : `No: it expires at ${E}, ${d ? `${u(-d)} before the start` : "just as it starts"}.`) : d > 0 ? `Yes, still active for ${d} more minute${d === 1 ? "" : "s"}, until ${E}.` : `No, it expired at ${E}, ${d ? `${u(-d)} earlier` : "that very minute"}.`;
  return { status: "ok", final: !/\b(advice|advise|what should|safe|resume)\b/i.test(text), own: true, source: "the alert text in the question", fields: { active: d > 0 && !early, minutes_left: Math.max(0, d) }, record: { alert_ends: E, asked_for: show(at.raw), minutes_between: d }, answer };
}
