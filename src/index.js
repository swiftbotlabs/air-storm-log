// Air and Storm Log: air quality for a place or monitor on any day, and storm warnings in force at any moment.
import { TERMS } from "./terms.js";
import { makeWorker } from "./kit.js";
import { readAir, readStorm } from "./core.js";
import { stormRisk } from "./risk.js";
import { MINER_YAML } from "./yaml.js";
import { MINER_YAML as V3 } from "./yaml_v3.js";
import { MINER_YAML as V2 } from "./yaml_v2.js";
import { MINER_YAML as V1 } from "./yaml_v1.js"; // first text, kept as it was at its own address
export { Budget } from "./budget.js"; // the daily limit on model calls
export default makeWorker({
  terms: TERMS,
  version: "1.5.0", title: "Air and Storm Log", color: "#28608c", yaml: V1, files: { "/miner-v2.yaml": V2, "/miner-v3.yaml": V3, "/miner-v4.yaml": MINER_YAML, "/miner-v5.yaml": MINER_YAML }, shape: (r, route) => (route.read === readStorm ? stormRisk(r.record) : {}),
  lead: "How clean the air was at a monitor or city on a given day, and which storm warnings were in force at a given minute.",
  routes: {
    "/v1/air": { label: "Air quality", read: readAir, system: "You answer questions about air quality on the US AQI scale: 0-50 Good, 51-100 Moderate, 101-150 Unhealthy for Sensitive Groups, 151-200 Unhealthy, 201-300 Very Unhealthy, 301+ Hazardous. The overall AQI is the highest single pollutant index, never a sum or a mean. Sensitive groups (asthma, children, older people) should cut back above 100, everyone above 150. Name the main pollutant when asked for the overall value. If the source is a model, do not call it a monitor reading." },
    "/v1/storm": { label: "Storm warnings", read: readStorm, system: "You answer questions about storm warnings. A warning means the hazard is occurring or imminent; a watch means conditions are favourable. An expired warning is not in force. If a different warning type is in force than the one named, say so and name the real one with its end time. Give times in UTC as in the record. Include hail and wind limits only when hazards are asked for. If no official warning feed was read for the country, say the answer is a forecast." },
  },
  examples: [["/v1/air", "Was the air in Fresno, California unhealthy for people with asthma on 14 August 2026?"], ["/v1/air", "What is the air quality in Delhi now?"], ["/v1/storm", "Is there a tornado warning for Oklahoma City, Oklahoma right now?"]],
});
