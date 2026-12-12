/** Saved game settings and validation limits. */
const DEFAULT_SETTINGS = Object.freeze({
  initialSpeed: 5,
  acceleration: 0.5,
  rockInterval: 14,
  initialRocks: 0,
  mapSize: 25,
  networkMode: "single",
  nickname: "",


});

const SETTING_RULES = Object.freeze({
  initialSpeed: { min: 1, max: 20, integer: false },
  acceleration: { min: 0, max: 5, integer: false },
  rockInterval: { min: 2, max: 120, integer: true },
  initialRocks: { min: 0, max: 50, integer: true },
  mapSize: { min: 10, max: 50, integer: true },


});

function validateSettings(values) {
  const errors = {};
  for (const [name, rule] of Object.entries(SETTING_RULES)) {
    const raw = values[name];
    const value = Number(raw);
    if (raw === "" || raw === null || raw === undefined || !Number.isFinite(value) || value < rule.min || value > rule.max || (rule.integer && !Number.isInteger(value))) {
      errors[name] = `请输入 ${rule.min}–${rule.max}${rule.integer ? " 的整数" : " 之间的数字"}`;
    }
  }
  return { valid: Object.keys(errors).length === 0, errors };
}

function makeDefaultNickname() {
  return `玩家${String(Math.floor(100000 + Math.random() * 900000))}`;
}

function loadSettings() {
  try {
    const saved = JSON.parse(localStorage.getItem("pacman-game-settings") || localStorage.getItem("snake-game-settings"));
    const candidate = { ...loadSettingsForMode(saved?.networkMode || "single"), ...saved };
    if (!candidate.nickname || !candidate.nickname.trim()) candidate.nickname = makeDefaultNickname();
    if (validateSettings(candidate).valid) return candidate;
  } catch {
  }
  return { ...DEFAULT_SETTINGS, nickname: makeDefaultNickname() };
}

function saveSettings(values) {
  try {
    const key = `pacman-game-settings-${settingsPlayerCount(values.networkMode)}`;
    localStorage.setItem(key, JSON.stringify(values));
    localStorage.setItem("pacman-game-settings", JSON.stringify(values));
  }
  catch { /* Settings remain active for the current browser session. */ }
}

function settingsPlayerCount(mode) {
  const match = String(mode || "single").match(/[234]/);
  return match ? Number(match[0]) : 1;
}

function defaultSettingsForPlayers(count) {
  const n = Math.max(1, Math.min(4, Number(count) || 1));
  return { ...DEFAULT_SETTINGS, initialSpeed: 5, acceleration: 0, rockInterval: 10, initialRocks: 5 + 5 * n, mapSize: 10 + 10 * n };
}

function loadSettingsForMode(mode) {
  const count = settingsPlayerCount(mode);
  try {
    const saved = JSON.parse(localStorage.getItem(`pacman-game-settings-${count}`) || "null");
    return { ...defaultSettingsForPlayers(count), ...saved, networkMode: mode };
  } catch { return { ...defaultSettingsForPlayers(count), networkMode: mode }; }
}





