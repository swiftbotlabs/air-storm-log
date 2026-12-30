// Storm risk from 0 to 1 by a fixed rule of ours, not an official figure. It takes the strongest of what the record holds:
// alerts in force (tornado, hurricane or extreme wind warning 1, any other warning 0.8, watch 0.5, advisory 0.3, statement or outlook 0.2, none 0)
// and the grade of the forecast (High 0.8, Moderate 0.5, Low 0.1).
const byName = (e) => (/emergency|^(tornado|hurricane|typhoon|extreme wind|storm surge) warning/i.test(e) ? 1 : /warning$/i.test(e) ? 0.8 : /watch$/i.test(e) ? 0.5 : /advisory$/i.test(e) ? 0.3 : 0.2);
const GRADE = { High: 0.8, Moderate: 0.5, Low: 0.1 };
export function stormRisk(rec) {
  if (!rec || rec.in_the_future) return {};
  const lists = [rec.active_alerts, rec.storm_warnings_in_force, rec.other_products_in_force].filter(Array.isArray), P = lists.flat().map((x) => byName(String(x.event || x.warning || x.product || "")));
  if (rec.grade in GRADE) P.push(GRADE[rec.grade]); else if (Number.isFinite(rec.max_gust_kmh)) P.push(rec.max_gust_kmh >= 93 ? 0.8 : rec.max_gust_kmh >= 62 || rec.thunderstorm_in_next_36h ? 0.5 : 0.1);
  if (!P.length && !lists.length) return {};
  const v = Math.max(0, ...P); return { risk_score: v, risk_level: v >= 1 ? "SEVERE" : v >= 0.8 ? "HIGH" : v >= 0.5 ? "MODERATE" : "LOW" };
}
