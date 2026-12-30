// Alerts for a named part of a state ("Eastern Currituck, North Carolina"), and the outlook for the days ahead.
import { getJson } from "./kit.js";
import { ZONES } from "./zones.js";
import { STATES } from "./where.js";
const flat = (s) => ` ${String(s).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim()} `;
const cap = (s) => s.replace(/\b[a-z]/g, (c) => c.toUpperCase());
// the state a question names, in full or as ", NC"; the longest name wins ("West Virginia" is not Virginia)
export function stateOf(text) {
  // "Kansas City, MO" is in Missouri: the letters after the comma decide, and a town's own name is not a state
  const c = [...String(text).matchAll(/[\p{Ll}.],\s*([A-Z]{2})\b/gu)].map((x) => x[1]).find((x) => Object.values(STATES).includes(x)); if (c) return { code: c, name: cap(Object.keys(STATES).find((s) => STATES[s] === c)) };
  const t = flat(text).replace(/ (kansas|oklahoma|iowa|texas|michigan|nevada|virginia|colorado|missouri|california|delaware|oregon|idaho) (city|beach|springs|falls)(?= )/g, " "), k = Object.keys(STATES).filter((s) => t.includes(` ${s} `)).sort((a, b) => b.length - a.length)[0];
  if (k) return { code: STATES[k], name: cap(k) };
  return null;
}
export function zoneOfText(text) {
  const st = stateOf(text); if (!st || !ZONES[st.code]) return null;
  const t = flat(text); let best = null;
  for (const e of ZONES[st.code].split("|")) { const [n, ids] = e.split("="); if (t.includes(flat(n)) && (!best || n.length > best.zone.length)) best = { zone: n, ids: ids.split(",").map((i) => `${st.code}Z${i}`) }; }
  return best ? { ...best, state: st.name, code: st.code } : null;
}
// "High Surf Advisory", "Winter Storm Warning": the product named in the question
const KIND = "Warning|Watch|Advisory|Statement|Outlook|Emergency", PRODUCT = new RegExp(`\\b((?:(?:High|Heavy|Extreme|Excessive|Dense|Severe|Special|Tropical|Winter|Ice|Snow|Lake|Effect|Flash|Coastal|Lakeshore|River|Small|Craft|Rip|Current|Surf|Wind|Chill|Cold|Heat|Red|Flag|Fire|Weather|Storm|Surge|Thunderstorm|Tornado|Flood|Hurricane|Blizzard|Freeze|Frost|Fog|Smoke|Dust|Blowing|Hydrologic|Marine|Gale|Beach|Hazards|Hazardous|Air|Quality|Freezing|Rain|Brisk|Avalanche|Tsunami|Ashfall)[- ]?)+)(${KIND})(?:s|es)?\\b`, "i");
export const product = (text) => { const m = String(text).match(PRODUCT); return m ? cap(`${m[1].trim()} ${m[2]}`.toLowerCase()) : null; };
export const noProduct = (text) => { const p = String(text).match(PRODUCT); return p ? String(text).replace(p[0], p[0].toLowerCase()) : String(text); };
export async function zoneAlerts(f, z, text, { alerts, ut }) {
  const F = alerts(await getJson(f, `https://api.weather.gov/alerts/active?area=${z.code}`, { headers: { accept: "application/geo+json" } })), zn = flat(z.zone), want = product(text), nm = `${z.zone}, ${z.state}`;
  // a flash flood or tornado warning is issued by county: one for the county this zone is part of is told too
  const A = F.map((x) => { const p = x.properties, own = (p.geocode?.UGC || []).some((u) => z.ids.includes(u)), county = own ? null : (p.areaDesc || "").split(";").map((s) => s.trim()).find((s) => s.endsWith(`, ${z.code}`) && zn.endsWith(flat(s.replace(/, [A-Z]{2}$/, "")))); return own || county ? { event: p.event, severity: p.severity, until: p.ends || p.expires, for: own ? z.zone : `${county.replace(/, [A-Z]{2}$/, "")} County` } : null; }).filter(Boolean);
  const U = [...new Map(A.map((x) => [x.event, x])).values()], hit = want ? U.filter((x) => x.event.toLowerCase() === want.toLowerCase()) : U, one = (x) => `${x.event} until ${ut(new Date(x.until))}${x.for === z.zone ? "" : ` (${x.for})`}`, rest = U.filter((x) => !hit.includes(x));
  return { status: "ok", source: "National Weather Service active alerts", fields: { place: nm, alerts: A.length, active: hit.length > 0 }, record: { place: nm, zones: z.ids, checked_at: new Date().toISOString(), asked_for: want, active_alerts: A.slice(0, 10) },
    answer: hit.length ? `Yes: ${hit.slice(0, 4).map(one).join("; ")} for ${nm}.` : want ? `No ${want} is active for ${nm} right now${rest.length ? `. Other alerts there: ${rest.slice(0, 3).map(one).join("; ")}` : ""}.` : `No National Weather Service alert is active for ${nm} right now.` };
}
// "over the next 168 hours", "in the next 7 days", "this week": the days ahead, from 2 to 14
export function daysAhead(text) {
  const N = { two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, ten: 10 }, m = String(text).match(/\b(?:next|coming|following)\s+(\d{1,3}|two|three|four|five|six|seven|ten)[\s-]*(hours?|hrs?|h|days?)\b/i) || String(text).match(/\b(\d{1,3})[\s-]*(hours?|h|days?)\s+(?:ahead|outlook|forecast|window)\b/i);
  if (m) { const n = N[m[1].toLowerCase()] || +m[1], d = /^h/i.test(m[2]) ? n / 24 : n; return d > 1.5 && d <= 14 ? { days: Math.ceil(d), said: `${m[1].toLowerCase()} ${/^h/i.test(m[2]) ? "hours" : "days"}`, hours: Math.round(d * 24) } : null; }
  return /\b(?:this|the coming|the next) week\b/i.test(text) ? { days: 7, said: "7 days", hours: 168 } : null;
}
// The grade is a plain rule on forecast figures, printed in the record; it is not an official risk category.
export const RULE = "High: a gust of 93 km/h or more, or 100 mm of rain in a day. Moderate: a gust of 62 km/h or more, 50 mm in a day, or a thunderstorm. Low: none of these.";
export async function outlook(f, place, a) {
  const j = await getJson(f, `https://api.open-meteo.com/v1/forecast?latitude=${place.lat}&longitude=${place.lon}&timezone=auto&forecast_days=${Math.min(16, a.days + 1)}&hourly=weather_code,wind_gusts_10m,precipitation`), h = j.hourly, from = Math.max(0, (h?.time || []).findIndex((t) => Date.parse(`${t}Z`) - (j.utc_offset_seconds || 0) * 1000 >= Date.now() - 36e5)), S = (k) => (h?.[k] || []).slice(from, from + a.hours);
  const g = S("wind_gusts_10m"), r = S("precipitation"), c = S("weather_code"), T = S("time"); if (![g, r, c].every((x) => x.length === a.hours && x.every(Number.isFinite))) throw new Error("the forecast came with hours missing");
  const gust = Math.max(...g), rain = r.reduce((n, x) => n + x, 0), byDay = {}; T.forEach((t, i) => { byDay[t.slice(0, 10)] = (byDay[t.slice(0, 10)] || 0) + r[i]; }); const wet = Math.max(...Object.values(byDay)), storm = c.findIndex((x) => x >= 95), grade = gust >= 93 || wet >= 100 ? "High" : gust >= 62 || wet >= 50 || storm >= 0 ? "Moderate" : "Low", at = T[g.indexOf(gust)];
  return { grade, gust, rain: Math.round(rain * 10) / 10, wettest_day_mm: Math.round(wet * 10) / 10, storm: storm >= 0 ? T[storm] : null, at, said: `${grade} storm risk for ${place.name} over the next ${a.said}: highest gust ${gust} km/h (${at.replace("T", " ")} local), ${Math.round(rain * 10) / 10} mm of rain in total, ${storm >= 0 ? `thunderstorms possible from ${T[storm].replace("T", " ")}` : "no thunderstorm forecast"}` };
}
