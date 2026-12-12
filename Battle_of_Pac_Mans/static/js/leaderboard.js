/** Keep one best score for each map-size and game-mode pair. */
const STORAGE_KEY = "pacman-game-best-scores";

function normalizeRecords(saved) {
  const records = {};
  for (const [key, value] of Object.entries(saved || {})) {
    if (key.includes(":")) {
      records[key] = value;
      continue;
    }
    // Older records did not distinguish modes, so preserve them as classic scores.
    if (/^\d+$/.test(key)) {
      const mode = value?.mode === "fun" ? "fun" : "classic";
      records[`${key}:${mode}`] = { score: Number(value?.score ?? value), mode };
    }
  }
  return records;
}

function loadBestScores() {
  try { return normalizeRecords(JSON.parse(localStorage.getItem(STORAGE_KEY))); }
  catch { return {}; }
}

function recordBestScore(mapSize, score, mode) {
  const records = loadBestScores();
  const key = `${mapSize}:${mode}`;
  const previous = records[key];
  if (!previous || score > previous.score) {
    records[key] = { score, mode };
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(records)); }
    catch { /* Keep scores available for the current page session. */ }
  }
  return records;
}

function clearBestScores() {
  try { localStorage.removeItem(STORAGE_KEY); }
  catch { /* Storage may be disabled by the browser. */ }
}
