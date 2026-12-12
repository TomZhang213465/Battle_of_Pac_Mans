/** Menus for game modes, settings, help, and per-map best scores. */

function createMenus({ getSettings, onSaveSettings, onStart, onContinue, onReturnHome, onRestart }) {
  const overlay = document.querySelector("#overlay");
  const views = [...document.querySelectorAll(".menu-view")];
  const form = document.querySelector("#settings-form");
  const saveButton = document.querySelector("#save-settings");
  const errorMessage = document.querySelector("#settings-error");
  const inputs = [...form.querySelectorAll("input[type='number']")];

  function show(name) {
    views.forEach((view) => view.classList.toggle("hidden", view.dataset.view !== name));
    overlay.classList.remove("hidden");
  }
  function validateForm() {
    const values = Object.fromEntries(inputs.map((input) => [input.name, input.value]));
    const result = validateSettings(values);
    for (const input of inputs) {
      const invalid = Boolean(result.errors[input.name]);
      input.classList.toggle("invalid", invalid);
      input.setAttribute("aria-invalid", String(invalid));
    }
    saveButton.disabled = !result.valid;
    errorMessage.textContent = result.valid ? "" : "请检查输入范围和格式，全部有效后才能保存。";
    return result;
  }
  function fillForm(settings) {
    for (const input of inputs) input.value = settings[input.name];
    document.querySelector("#network-mode").value = settings.networkMode || "single";
    document.querySelector("#player-nickname").value = settings.nickname || "";
    validateForm();
  }
  function showScores() {
    const target = document.querySelector("#score-table-wrap");
    const records = Object.entries(loadBestScores())
      .map(([key, record]) => {
        const [size, mode] = key.split(":");
        return { size: Number(size), mode, score: Number(record.score) };
      })
      .sort((a, b) => a.size - b.size || (a.mode === "classic" ? -1 : 1));
    target.replaceChildren();
    if (!records.length) {
      const empty = document.createElement("p");
      empty.className = "empty-record";
      empty.textContent = "还没有历史纪录，开始一局来留下分数吧。";
      target.append(empty);
    } else {
      const table = document.createElement("table");
      table.className = "score-table";
      const head = document.createElement("thead");
      head.innerHTML = "<tr><th>地图边长</th><th>模式</th><th>最高分</th></tr>";
      table.append(head);
      const body = document.createElement("tbody");
      for (const record of records) {
        const row = document.createElement("tr");
        const values = [
          `${record.size} × ${record.size}`,
          record.mode === "fun" ? "趣味版" : "经典版",
          record.score.toLocaleString("zh-CN", { maximumFractionDigits: 1 }),
        ];
        for (const value of values) {
          const cell = document.createElement("td");
          cell.textContent = value;
          row.append(cell);
        }
        body.append(row);
      }
      table.append(body);
      target.append(table);
    }
    show("scores");
  }
  for (const input of inputs) {
    const rule = SETTING_RULES[input.name]; input.min = rule.min; input.max = rule.max; input.step = rule.integer ? "1" : "any";
    input.addEventListener("input", validateForm);
  }
  const networkMode = document.querySelector("#network-mode");
  networkMode.addEventListener("change", () => fillForm(loadSettingsForMode(networkMode.value)));
  document.querySelector("#default-settings").addEventListener("click", () => fillForm({ ...defaultSettingsForPlayers(settingsPlayerCount(networkMode.value)), networkMode: networkMode.value, nickname: document.querySelector("#player-nickname").value }));
  document.querySelector("#classic-button").addEventListener("click", () => onStart("classic"));
  document.querySelector("#fun-button").addEventListener("click", () => onStart("fun"));
  document.querySelector("#open-settings").addEventListener("click", () => { fillForm(getSettings()); show("settings"); });
  document.querySelector("#open-help").addEventListener("click", () => {
    show("help");
    document.querySelector("#help-content").textContent = HELP_TEXT;
  });
  document.querySelector("#open-scores").addEventListener("click", showScores);
  document.querySelector("#clear-scores").addEventListener("click", () => {
    if (!Object.keys(loadBestScores()).length) return;
    if (window.confirm("确定删除全部历史最高分吗？此操作无法撤销。")) {
      clearBestScores();
      showScores();
    }
  });
  document.querySelector("#settings-back").addEventListener("click", () => show("home"));
  document.querySelector("#help-back").addEventListener("click", () => show("home"));
  document.querySelector("#scores-back").addEventListener("click", () => show("home"));
  document.querySelector("#continue-button").addEventListener("click", onContinue);
  document.querySelector("#home-button").addEventListener("click", onReturnHome);
  document.querySelector("#play-again").addEventListener("click", onRestart);
  document.querySelector("#gameover-home").addEventListener("click", onReturnHome);

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    if (!validateForm().valid) return;
    const values = Object.fromEntries(inputs.map((input) => [input.name, Number(input.value)]));
    values.networkMode = document.querySelector("#network-mode").value;
    values.nickname = document.querySelector("#player-nickname").value.trim() || `玩家${String(Math.floor(100000 + Math.random() * 900000))}`;
    saveSettings(values); onSaveSettings(values); show("home");
  });

  return {
    showHome: () => show("home"), showPause: () => show("pause"), hide: () => overlay.classList.add("hidden"),
    showGameOver: (score, length, mapSize, mode) => {
      const modeName = mode === "fun" ? "趣味版" : "经典版";
      document.querySelector("#final-result").textContent = `${modeName} · 地图 ${mapSize} × ${mapSize} · 队伍长度 ${length} · 得分 ${Number(score).toLocaleString("zh-CN", { maximumFractionDigits: 1 })}`;
      show("gameover");
    },
  };
}



