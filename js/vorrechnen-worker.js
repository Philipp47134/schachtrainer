// Hintergrund-Worker: rechnet einen Auftrag nach dem anderen (siehe js/vorrechnen.js)
import { job } from "./vorrechnen.js";
onmessage = e => {
  try { postMessage({ id: e.data.id, out: job(e.data) }); }
  catch (err) { postMessage({ id: e.data.id, err: String(err && err.message || err) }); }
};
postMessage({ up: true });
