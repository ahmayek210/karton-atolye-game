(() => {
  "use strict";

  const STORAGE_KEY = "kartonAtolyeSaveV1";
  const THEME_MAP = {
    blue: ["#4f8fd8", "#2f69aa", "#e8f2ff"],
    green: ["#5a9873", "#3e7254", "#e7f3eb"],
    orange: ["#d3853f", "#a65f29", "#fff0df"],
    purple: ["#795ca8", "#58407f", "#f0eaff"]
  };
  const PHASES = ["Hazırlık", "Kesim", "Tutkal", "Montaj", "Bastır", "Bitti"];
  const STATE_PHASE = {
    LEVEL_INTRO: 0,
    CUTTING: 1,
    SHEET_COMPLETE: 1,
    GLUING: 2,
    PLACING: 3,
    PRESSING: 4,
    FINAL_REVEAL: 5,
    RESULT: 5
  };
  const ALLOWED_TRANSITIONS = {
    LEVEL_INTRO: ["CUTTING"],
    CUTTING: ["SHEET_COMPLETE"],
    SHEET_COMPLETE: ["CUTTING", "GLUING"],
    GLUING: ["PLACING"],
    PLACING: ["PRESSING"],
    PRESSING: ["PLACING", "FINAL_REVEAL"],
    FINAL_REVEAL: ["RESULT"],
    RESULT: []
  };

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  const clamp = (number, min, max) => Math.max(min, Math.min(max, number));
  const clone = value => JSON.parse(JSON.stringify(value));
  const esc = value => String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[char]);
  const touchPoint = (event, pointerId = null) => {
    const wanted = pointerId && String(pointerId).startsWith("touch-") ? Number(String(pointerId).slice(6)) : null;
    const lists = [event.changedTouches, event.touches];
    for (const list of lists) {
      if (!list) continue;
      for (const touch of list) {
        if (wanted !== null && touch.identifier !== wanted) continue;
        return {
          clientX: touch.clientX,
          clientY: touch.clientY,
          pointerId: `touch-${touch.identifier}`,
          preventDefault: () => event.preventDefault()
        };
      }
    }
    return null;
  };

  const defaultSave = {
    profile: { playerName: "", robotName: "Pico", theme: "blue", sound: true, setup: false },
    levels: {},
    version: 1
  };

  let save = loadSave();
  let currentPage = "";
  let game = null;
  let toastTimer = null;
  let audioCtx = null;
  let confirmAction = null;

  const els = {
    introScreen: $("#introScreen"),
    introBox: $("#introBox"),
    tapePull: $("#tapePull"),
    app: $("#app"),
    welcomePage: $("#welcomePage"),
    homePage: $("#homePage"),
    levelPage: $("#levelPage"),
    shelfPage: $("#shelfPage"),
    settingsPage: $("#settingsPage"),
    playerNameInput: $("#playerNameInput"),
    robotNameInput: $("#robotNameInput"),
    welcomeForm: $("#welcomeForm"),
    skipNameButton: $("#skipNameButton"),
    themePicker: $("#themePicker"),
    settingsThemePicker: $("#settingsThemePicker"),
    homeButton: $("#homeButton"),
    settingsButton: $("#settingsButton"),
    soundButton: $("#soundButton"),
    homeGreeting: $("#homeGreeting"),
    homeRobotText: $("#homeRobotText"),
    homeFace: $("#homeFace"),
    levelGrid: $("#levelGrid"),
    shelfCount: $("#shelfCount"),
    openShelfButton: $("#openShelfButton"),
    collectionRoom: $("#collectionRoom"),
    settingsPlayerName: $("#settingsPlayerName"),
    settingsRobotName: $("#settingsRobotName"),
    settingsSound: $("#settingsSound"),
    saveSettingsButton: $("#saveSettingsButton"),
    resetProgressButton: $("#resetProgressButton"),
    leaveLevelButton: $("#leaveLevelButton"),
    phaseStrip: $("#phaseStrip"),
    liveScore: $("#liveScore"),
    guideFace: $("#guideFace"),
    guideRobotName: $("#guideRobotName"),
    guideTitle: $("#guideTitle"),
    guideText: $("#guideText"),
    stageContent: $("#stageContent"),
    stageCard: $("#stageCard"),
    toast: $("#toast"),
    confirmModal: $("#confirmModal"),
    confirmCancel: $("#confirmCancel"),
    confirmAccept: $("#confirmAccept")
  };

  function loadSave() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return clone(defaultSave);
      const parsed = JSON.parse(raw);
      return {
        ...clone(defaultSave),
        ...parsed,
        profile: { ...defaultSave.profile, ...(parsed.profile || {}) },
        levels: { ...(parsed.levels || {}) }
      };
    } catch (error) {
      console.warn("Kayıt okunamadı", error);
      return clone(defaultSave);
    }
  }

  function writeSave() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(save));
    } catch (error) {
      console.warn("Kayıt yazılamadı", error);
    }
  }

  function profileName() {
    return save.profile.playerName.trim() || "Usta";
  }

  function robotName() {
    return save.profile.robotName.trim() || "Pico";
  }

  function face(type = "happy") {
    const faces = {
      happy: "(•‿•)",
      focus: "( •̀ᴗ•́ )",
      oops: "(⊙﹏⊙)",
      proud: "(⌐■‿■)",
      thinking: "(•_•?)",
      sleep: "(－_－)"
    };
    return faces[type] || faces.happy;
  }

  function applyTheme(theme) {
    const selectedTheme = theme in THEME_MAP ? theme : "blue";
    const colors = THEME_MAP[selectedTheme];
    document.documentElement.style.setProperty("--accent", colors[0]);
    document.documentElement.style.setProperty("--accent-dark", colors[1]);
    document.documentElement.style.setProperty("--accent-soft", colors[2]);
    save.profile.theme = selectedTheme;
    $$(".theme-dot").forEach(button => button.classList.toggle("selected", button.dataset.theme === selectedTheme));
  }

  function showToast(message) {
    clearTimeout(toastTimer);
    els.toast.textContent = message;
    els.toast.classList.add("show");
    toastTimer = setTimeout(() => els.toast.classList.remove("show"), 2400);
  }

  function setPage(id) {
    $$(".page").forEach(page => page.classList.toggle("active", page.id === id));
    currentPage = id;
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function updateSoundButton() {
    els.soundButton.textContent = save.profile.sound ? "◕" : "○";
    els.soundButton.setAttribute("aria-label", save.profile.sound ? "Sesi kapat" : "Sesi aç");
  }

  function ensureAudio() {
    if (!save.profile.sound) return null;
    if (!audioCtx) {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (AudioContextClass) audioCtx = new AudioContextClass();
    }
    if (audioCtx?.state === "suspended") audioCtx.resume();
    return audioCtx;
  }

  function tone(freq = 440, duration = 0.08, type = "sine", gain = 0.04) {
    const ctx = ensureAudio();
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const gainNode = ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    gainNode.gain.value = gain;
    osc.connect(gainNode);
    gainNode.connect(ctx.destination);
    const now = ctx.currentTime;
    gainNode.gain.setValueAtTime(gain, now);
    gainNode.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.start(now);
    osc.stop(now + duration);
  }

  function noise(duration = 0.07, gain = 0.025) {
    const ctx = ensureAudio();
    if (!ctx) return;
    const length = Math.floor(ctx.sampleRate * duration);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let index = 0; index < length; index += 1) data[index] = (Math.random() * 2 - 1) * (1 - index / length);
    const source = ctx.createBufferSource();
    const gainNode = ctx.createGain();
    source.buffer = buffer;
    gainNode.gain.value = gain;
    source.connect(gainNode);
    gainNode.connect(ctx.destination);
    source.start();
  }

  const sound = {
    tap: () => tone(420, 0.05, "sine", 0.03),
    good: () => {
      tone(620, 0.08, "sine", 0.04);
      setTimeout(() => tone(830, 0.11, "sine", 0.04), 70);
    },
    bad: () => tone(150, 0.12, "square", 0.025),
    cut: () => noise(0.055, 0.02),
    glue: () => tone(260, 0.04, "triangle", 0.018),
    snap: () => tone(520, 0.06, "triangle", 0.035),
    press: () => tone(210, 0.08, "triangle", 0.025),
    win: () => [523, 659, 784].forEach((freq, index) => setTimeout(() => tone(freq, 0.16, "sine", 0.045), index * 100))
  };

  function openIntro() {
    let dragging = false;
    let startX = 0;
    let pull = 0;
    const finish = () => {
      if (els.introBox.classList.contains("opening")) return;
      pull = 100;
      els.tapePull.style.setProperty("--pull", pull);
      els.introBox.classList.add("opening");
      sound.good();
      setTimeout(() => {
        els.introScreen.classList.remove("active");
        els.app.hidden = false;
        requestAnimationFrame(() => els.app.classList.add("visible"));
        save.profile.setup ? home() : setPage("welcomePage");
      }, 900);
    };

    els.tapePull.addEventListener("pointerdown", event => {
      dragging = true;
      startX = event.clientX - pull;
      els.tapePull.setPointerCapture(event.pointerId);
      ensureAudio();
    });
    els.tapePull.addEventListener("pointermove", event => {
      if (!dragging) return;
      const rect = els.tapePull.getBoundingClientRect();
      pull = clamp((event.clientX - startX) / rect.width * 100, 0, 100);
      els.tapePull.style.setProperty("--pull", pull);
      if (pull > 86) finish();
    });
    els.tapePull.addEventListener("pointerup", () => {
      dragging = false;
      if (pull < 86) {
        pull = 0;
        els.tapePull.style.setProperty("--pull", 0);
      }
    });
    els.tapePull.addEventListener("click", () => {
      if (!dragging) finish();
    });
  }

  function initProfileForm() {
    els.playerNameInput.value = save.profile.playerName;
    els.robotNameInput.value = save.profile.robotName || "Pico";
    applyTheme(save.profile.theme);
    els.themePicker.addEventListener("click", event => {
      const button = event.target.closest("[data-theme]");
      if (!button) return;
      applyTheme(button.dataset.theme);
      sound.tap();
    });
    els.welcomeForm.addEventListener("submit", event => {
      event.preventDefault();
      save.profile.playerName = els.playerNameInput.value.trim();
      save.profile.robotName = els.robotNameInput.value.trim() || "Pico";
      save.profile.setup = true;
      writeSave();
      sound.good();
      home();
    });
    els.skipNameButton.addEventListener("click", () => {
      save.profile.playerName = "";
      save.profile.robotName = els.robotNameInput.value.trim() || "Pico";
      save.profile.setup = true;
      writeSave();
      home();
    });
  }

  function renderHome() {
    const completed = Object.values(save.levels).filter(level => level.completed).length;
    els.homeGreeting.textContent = `${profileName()}, hangi kartonu hayata geçiriyoruz?`;
    els.homeRobotText.textContent = `Ben ${robotName()}. Çizgileri hazırladım; sen mümkünse çalışma masasını kesme.`;
    els.homeFace.textContent = face("happy");
    els.shelfCount.textContent = `${completed} / ${window.KARTON_LEVELS.length}`;
    els.levelGrid.innerHTML = window.KARTON_LEVELS.map(level => {
      const progress = save.levels[level.id] || {};
      const stars = progress.bestStars || 0;
      return `<button class="level-card" data-level="${level.id}" style="--scene-bg:${level.sceneBg};--scene-ground:${level.sceneGround}" type="button">
        <span class="level-tag">${esc(level.tag)}</span>
        <span class="level-art">${level.art}</span>
        <div><h3>${esc(level.name)}</h3>
        <div class="level-meta"><span>${esc(level.difficulty)}</span><span>${level.pieceCount} parça</span><span>${level.sheetCount} levha</span></div>
        <div class="level-stars" aria-label="${stars} yıldız">${[1, 2, 3].map(index => `<span class="${index <= stars ? "filled" : ""}">★</span>`).join("")}</div></div>
      </button>`;
    }).join("");
  }

  function renderShelf() {
    els.collectionRoom.innerHTML = window.KARTON_LEVELS.map(level => {
      const progress = save.levels[level.id] || {};
      return `<article class="shelf-slot ${progress.completed ? "" : "empty"}">${level.art}<strong>${progress.completed ? esc(level.name) : "Henüz yapılmadı"}</strong><small>${esc(level.name)}</small><div class="level-stars">${[1, 2, 3].map(index => `<span class="${index <= (progress.bestStars || 0) ? "filled" : ""}">★</span>`).join("")}</div></article>`;
    }).join("");
  }

  function openSettings() {
    els.settingsPlayerName.value = save.profile.playerName;
    els.settingsRobotName.value = save.profile.robotName;
    els.settingsSound.checked = save.profile.sound;
    applyTheme(save.profile.theme);
    setPage("settingsPage");
  }

  function initNavigation() {
    els.homeButton.addEventListener("click", home);
    els.settingsButton.addEventListener("click", openSettings);
    els.soundButton.addEventListener("click", () => {
      save.profile.sound = !save.profile.sound;
      writeSave();
      updateSoundButton();
      if (save.profile.sound) sound.good();
      else showToast("Ses efektleri kapatıldı.");
    });
    els.openShelfButton.addEventListener("click", () => {
      renderShelf();
      setPage("shelfPage");
    });
    $$("[data-go-home]").forEach(button => button.addEventListener("click", home));
    els.levelGrid.addEventListener("click", event => {
      const card = event.target.closest("[data-level]");
      if (!card) return;
      const level = window.KARTON_LEVELS.find(item => item.id === card.dataset.level);
      if (!level) return;
      startLevel(level.id);
    });
    els.leaveLevelButton.addEventListener("click", () => {
      if (game && game.phase > 0 && game.phase < 5) openConfirm("Bölümden çıkılsın mı?", "Bu denemedeki puan kaydedilmeyecek.", home, "Çık");
      else home();
    });
    els.settingsThemePicker.addEventListener("click", event => {
      const button = event.target.closest("[data-theme]");
      if (!button) return;
      applyTheme(button.dataset.theme);
      sound.tap();
    });
    els.saveSettingsButton.addEventListener("click", () => {
      save.profile.playerName = els.settingsPlayerName.value.trim();
      save.profile.robotName = els.settingsRobotName.value.trim() || "Pico";
      save.profile.sound = els.settingsSound.checked;
      save.profile.setup = true;
      writeSave();
      updateSoundButton();
      sound.good();
      showToast("Atölye ayarları kaydedildi.");
      home();
    });
    els.resetProgressButton.addEventListener("click", () => openConfirm("İlerleme sıfırlansın mı?", "Yıldızlar ve tamamlanan projeler silinecek.", () => {
      save.levels = {};
      writeSave();
      renderHome();
      renderShelf();
      showToast("Karton rafı boşaltıldı.");
    }, "Sıfırla"));
  }

  function openConfirm(title, text, action, acceptText = "Onayla") {
    $("#confirmTitle").textContent = title;
    $("#confirmText").textContent = text;
    els.confirmAccept.textContent = acceptText;
    confirmAction = action;
    els.confirmModal.hidden = false;
  }

  els.confirmCancel.addEventListener("click", () => {
    els.confirmModal.hidden = true;
    confirmAction = null;
  });
  els.confirmAccept.addEventListener("click", () => {
    els.confirmModal.hidden = true;
    const action = confirmAction;
    confirmAction = null;
    action?.();
  });

  function home() {
    cleanupGame();
    game = null;
    renderHome();
    setPage("homePage");
  }

  function cleanupGame() {
    if (game?.cleanup) {
      game.cleanup();
      game.cleanup = null;
    }
  }

  function startLevel(id) {
    const level = window.KARTON_LEVELS_BY_ID[id];
    if (!level) return;
    game = {
      id,
      level,
      state: null,
      phase: 0,
      tool: "scissors",
      cleanup: null,
      currentSheetIndex: 0,
      sheetCompleting: false,
      cut: {},
      glue: {},
      glueMarks: [],
      placed: {},
      pressed: {},
      attached: { [level.basePieceId]: true },
      compressed: {},
      scores: clone(level.scoring),
      saved: false
    };
    level.pieces.forEach(piece => {
      game.cut[piece.id] = { index: 0, ratio: 0, complete: false, errors: 0 };
    });
    level.assemblyOrder.forEach(idToGlue => {
      game.glue[idToGlue] = { cells: [], marks: 0, outside: 0, ready: false, coverage: 0 };
    });
    setPage("levelPage");
    transition("LEVEL_INTRO");
  }

  function transition(nextState, payload = {}) {
    if (!game) return;
    if (game.state && !ALLOWED_TRANSITIONS[game.state]?.includes(nextState) && nextState !== game.state) {
      console.warn(`Geçersiz durum geçişi: ${game.state} -> ${nextState}`);
      return;
    }
    cleanupGame();
    game.state = nextState;
    game.phase = STATE_PHASE[nextState] ?? 0;
    renderPhases();
    updateScore();
    window.scrollTo({ top: 0, behavior: "smooth" });

    if (nextState === "LEVEL_INTRO") renderBrief();
    if (nextState === "CUTTING") renderCutting(payload.sheetIndex ?? game.currentSheetIndex ?? 0);
    if (nextState === "GLUING") renderGlue();
    if (nextState === "PLACING") renderPlacement();
    if (nextState === "PRESSING") renderPressing(payload.pieceId);
    if (nextState === "FINAL_REVEAL") renderFinalReveal();
  }

  function renderPhases() {
    if (!game) return;
    els.phaseStrip.innerHTML = PHASES.map((phase, index) => `<span class="phase-dot ${index === game.phase ? "active" : index < game.phase ? "done" : ""}">${index + 1}. ${phase}</span>`).join("");
  }

  function totalScore() {
    if (!game) return 100;
    return Math.round(Object.values(game.scores).reduce((sum, value) => sum + value, 0));
  }

  function updateScore() {
    if (!game) return;
    els.liveScore.textContent = totalScore();
  }

  function deduct(category, amount, reason) {
    if (!game?.scores[category] && game?.scores[category] !== 0) return;
    game.scores[category] = clamp(game.scores[category] - amount, 0, game.level.scoring[category]);
    updateScore();
    if (reason) showToast(reason);
  }

  function setGuide(faceType, title, text) {
    els.guideFace.textContent = face(faceType);
    els.guideRobotName.textContent = robotName();
    els.guideTitle.textContent = title;
    els.guideText.textContent = text;
  }

  function levelPiece(id) {
    return game.level.pieceById[id];
  }

  function piecesOnSheet(sheetIndex) {
    const sheet = game.level.sheets[sheetIndex];
    return game.level.pieces.filter(piece => piece.sheetId === sheet.id);
  }

  function completedCuts() {
    return game.level.pieces.filter(piece => game.cut[piece.id].complete).length;
  }

  function activeGlueId() {
    return game.level.assemblyOrder.find(id => !game.glue[id].ready) || null;
  }

  function activeAssemblyId() {
    return game.level.assemblyOrder.find(id => !game.attached[id]) || null;
  }

  function renderBrief() {
    const level = game.level;
    setGuide("happy", "Proje masada", `${level.name} için aracı seçelim. Makas sakin, bıçak daha ince çalışır.`);
    els.stageContent.innerHTML = `
      <div class="stage-header"><div><span class="eyebrow">Proje ${esc(level.projectNumber)}</span><h2>${esc(level.name)}</h2><p>${esc(level.description)} ${level.sheetCount} karton levhada ${level.pieceCount} gerçek parçayı keseceğiz.</p></div><span class="stage-counter">${level.pieceCount} PARÇA</span></div>
      <div class="workbench project-workbench ${level.workshopClass}"><div class="project-brief">
        <div class="brief-card"><span class="eyebrow">Kesim aracın</span><h3>Hangisini kullanalım?</h3><p>İkisi de aynı SVG kesim yolunu takip eder. Makas toleranslı, bıçak daha hassastır.</p>
          <div class="tool-choice">
            <button class="tool-card selected" data-tool="scissors" type="button"><span class="tool-icon">✂</span><span><strong>Güvenli makas</strong><small>Daha geniş tolerans, sakin ilerleme.</small></span></button>
            <button class="tool-card" data-tool="cutter" type="button"><span class="tool-icon">▰</span><span><strong>Güvenli atölye bıçağı</strong><small>Daha ince iz, biraz daha hızlı.</small></span></button>
          </div>
          <div class="brief-list">
            <div class="brief-item"><span>1</span><div><strong>Başlangıç noktasından kes</strong><small>Basılı tutup çizgiyi gerçekten takip et.</small></div></div>
            <div class="brief-item"><span>2</span><div><strong>Tutkalı kontrollü sür</strong><small>Sadece basılıyken damlar.</small></div></div>
            <div class="brief-item"><span>3</span><div><strong>Parçayı bastır</strong><small>Halka dolunca parça sabitlenir.</small></div></div>
          </div>
          <div class="start-row"><button class="button primary" id="startCutButton" type="button">Kartonları getir</button></div>
        </div>
        <div class="project-preview ${level.workshopClass}">${window.KARTON_RENDERER.renderProjectSvg(level, { className: "preview-project-svg", title: level.name })}</div>
      </div></div>`;

    $$("[data-tool]", els.stageContent).forEach(button => {
      button.addEventListener("click", () => {
        game.tool = button.dataset.tool;
        $$("[data-tool]", els.stageContent).forEach(other => other.classList.toggle("selected", other === button));
        sound.tap();
        setGuide("focus", game.tool === "scissors" ? "Makas seçildi" : "Bıçak seçildi", game.tool === "scissors" ? "Telefon ekranında biraz daha rahat bir kesim izi verir." : "İnce çizgide ilerle; hızlı olman gerekmiyor.");
      });
    });
    $("#startCutButton").addEventListener("click", () => {
      sound.good();
      transition("CUTTING", { sheetIndex: 0 });
    });
  }

  function renderCutting(sheetIndex) {
    game.currentSheetIndex = sheetIndex;
    game.sheetCompleting = false;
    const sheet = game.level.sheets[sheetIndex];
    const pieces = piecesOnSheet(sheetIndex);
    const focusPiece = pieces.find(piece => !game.cut[piece.id].complete) || pieces[0];
    game.activeCutId = focusPiece?.id;
    if (game.showFullSheet === undefined) game.showFullSheet = false;
    const sheetDone = pieces.filter(piece => game.cut[piece.id].complete).length;
    setGuide("focus", `${sheet.name}`, "Parçadaki küçük başlangıç noktasına bas, sonra çizgiyi bırakmadan takip et. Dokunup çekmek kesimi tamamlamaz.");
    els.stageContent.innerHTML = `
      <div class="stage-header"><div><span class="eyebrow">Kesim masası</span><h2>Levha ${sheetIndex + 1} / ${game.level.sheets.length}</h2><p>Bu levhadaki parçalar bitmeden sonraki levhaya geçilmez. Kesim yalnızca basılıyken ve çizgi üzerinde ilerler.</p></div><span class="stage-counter" id="cutCounter">${sheetDone} / ${pieces.length} parça</span></div>
      <div class="workbench project-workbench cutting-workbench ${game.level.workshopClass}">
        <div class="cutting-layout">
          <div class="sheet-zone" id="sheetZone">
            <div class="sheet-progress-line"><strong>${esc(sheet.name)}</strong><span id="cutOverall">${completedCuts()} / ${game.level.pieceCount} toplam</span></div>
            <div class="active-cut-chip"><span id="activeCutName">${esc(focusPiece?.shortName || focusPiece?.name || "")}</span><button class="mini-button" id="toggleSheetViewButton" type="button">${game.showFullSheet ? "Parçaya odaklan" : "Tüm levha"}</button></div>
            <svg class="cut-svg ${game.showFullSheet ? "show-full-sheet" : "focus-piece"}" id="cutSvg" viewBox="${cutViewBox(sheetIndex, focusPiece)}" preserveAspectRatio="xMidYMid meet" aria-label="${esc(sheet.name)} kesim şablonu">
              <defs>
                <pattern id="cardboardFibers" width="38" height="38" patternUnits="userSpaceOnUse" patternTransform="rotate(9)">
                  <path d="M0 7 H38 M0 23 H38" stroke="rgba(255,255,255,.18)" stroke-width="1"/>
                  <path d="M8 0 V38 M27 0 V38" stroke="rgba(93,54,25,.12)" stroke-width="1"/>
                </pattern>
              </defs>
              <rect class="sheet-back" x="28" y="28" width="944" height="644" rx="26"/>
              ${pieces.map(piece => renderCutPiece(piece, focusPiece?.id)).join("")}
            </svg>
            <div class="cut-tool-ghost ${game.tool}" id="cutToolGhost" aria-hidden="true">${game.tool === "scissors" ? "✂" : "▰"}</div>
          </div>
          <aside class="cut-sidebar">
            <div class="tool-status"><strong>${game.tool === "scissors" ? "Güvenli makas" : "Güvenli atölye bıçağı"}</strong><p>Başlangıç noktasından ayrılmadan çizgi boyunca ilerle.</p><div class="tool-cursor">${game.tool === "scissors" ? "✂" : "▰"}</div></div>
            <div class="parts-bin cut-bin"><strong>Kesilen parçalar</strong><p>Parçalar gerçek siluetleriyle kutuya düşer.</p><div class="cut-piece-tray" id="cutPieceTray">${game.level.pieces.map(piece => renderTrayToken(piece, "cut", focusPiece?.id)).join("")}</div></div>
          </aside>
        </div>
        <div class="cut-tip"><span>⌁</span><span>Çizgiden çıkınca küçük bir çizik kalır; proje kilitlenmez, sadece kesim puanı azıcık düşer.</span></div>
      </div>`;

    $("#toggleSheetViewButton").addEventListener("click", () => {
      game.showFullSheet = !game.showFullSheet;
      renderCutting(sheetIndex);
    });
    const svg = $("#cutSvg");
    const ghost = $("#cutToolGhost");
    const engine = new window.KARTON_ENGINES.CuttingEngine({
      svg,
      pieces,
      state: game.cut,
      tool: game.tool,
      callbacks: {
        onStart: ({ piece }) => {
          ensureAudio();
          sound.cut();
          ghost.classList.add("active");
          setGuide("focus", `${piece.shortName} kesiliyor`, "İyi. Şimdi çizgiyi bırakmadan takip et.");
        },
        onToolMove: ({ x, y }) => moveCutGhost(ghost, x, y),
        onProgress: ({ piece, ratio }) => {
          if (Math.random() < 0.08) sound.cut();
          const token = $(`[data-tray-piece="${piece.id}"]`, els.stageContent);
          token?.style.setProperty("--piece-progress", `${Math.round(ratio * 100)}%`);
        },
        onMissStart: ({ piece }) => {
          sound.bad();
          showToast("Kesime küçük başlangıç noktasından başla.");
          setGuide("thinking", "Başlangıç noktası", `${piece.shortName} için küçük noktanın yanından başla; çizgi kendiliğinden ilerlemez.`);
        },
        onError: ({ piece, x, y }) => {
          game.cut[piece.id].errors += 1;
          addScratch(x, y, $("#sheetZone"));
          deduct("cutting", 0.8, "Çizgi biraz kaçtı. Küçük bir iz bıraktık.");
          sound.bad();
          navigator.vibrate?.(22);
          shake($("#sheetZone"));
          setGuide("oops", "Çizgiden çıktık", "Sorun yok. Kesim kaldığı yerden devam eder.");
        },
        onComplete: ({ piece, group }) => {
          game.cut[piece.id].complete = true;
          sound.good();
          animatePieceToTray(piece, group);
          updateCutCounters(pieces);
          setGuide("proud", "Parça ayrıldı", `${piece.name} kutuya düştü. Şekli bozulmadı, güzel haber.`);
          if (pieces.every(item => game.cut[item.id].complete)) {
            setTimeout(() => enterSheetComplete(sheetIndex), 620);
          } else {
            setTimeout(() => {
              if (!game || game.state !== "CUTTING" || game.currentSheetIndex !== sheetIndex) return;
              cleanupGame();
              renderCutting(sheetIndex);
            }, 520);
          }
        },
        onEnd: () => ghost.classList.remove("active")
      }
    });
    game.cleanup = () => engine.destroy();
  }

  function cutViewBox(sheetIndex, focusPiece) {
    if (game.showFullSheet || !focusPiece || window.matchMedia("(min-width: 761px)").matches) return window.KARTON_RENDERER.sheetViewBox;
    const t = focusPiece.sourceTransform || {};
    const scale = t.scale || 1;
    if (focusPiece.bounds.w * scale > 520 || focusPiece.bounds.h * scale > 390) return window.KARTON_RENDERER.sheetViewBox;
    const rotationPad = Math.max(focusPiece.bounds.w, focusPiece.bounds.h) * 0.16;
    const minX = (t.x || 0) + focusPiece.bounds.x * scale - 96 - rotationPad;
    const minY = (t.y || 0) + focusPiece.bounds.y * scale - 92 - rotationPad;
    const width = Math.min(1000, Math.max(310, focusPiece.bounds.w * scale + 192 + rotationPad * 2));
    const height = Math.min(700, Math.max(260, focusPiece.bounds.h * scale + 184 + rotationPad * 2));
    const x = clamp(minX, 0, Math.max(0, 1000 - width));
    const y = clamp(minY, 0, Math.max(0, 700 - height));
    return `${Math.round(x)} ${Math.round(y)} ${Math.round(width)} ${Math.round(height)}`;
  }

  function renderCutPiece(piece, focusId) {
    const state = game.cut[piece.id];
    return `<g class="cut-piece ${state.complete ? "is-cut" : ""} ${focusId === piece.id ? "is-focused" : "is-dimmed"}" data-sheet-piece="${piece.id}" transform="${window.KARTON_RENDERER.transformToString(piece.sourceTransform)}">
      <path class="cut-hole" d="${piece.path}"/>
      ${window.KARTON_RENDERER.renderPieceFace(game.level, piece, { className: "cut-template-face", strokeWidth: 3 })}
      <path class="cut-progress ${game.tool}" data-cut-progress="${piece.id}" d="${piece.path}"/>
      <path class="cut-hit" data-cut-hit="${piece.id}" d="${piece.path}"/>
      <circle class="cut-start-dot" cx="${piece.start.x}" cy="${piece.start.y}" r="10"/>
    </g>`;
  }

  function renderTrayToken(piece, mode, activeId = null) {
    const done = mode === "cut" ? game.cut[piece.id].complete : game.attached[piece.id];
    const active = piece.id === activeId;
    const base = piece.isBase;
    return `<button class="piece-token ${done ? "done" : ""} ${active ? "active" : ""} ${base ? "base" : ""}" data-tray-piece="${piece.id}" type="button" ${base && mode !== "cut" ? "disabled" : ""}>
      ${window.KARTON_RENDERER.renderPieceThumb(game.level, piece, { className: "token-shape", thickness: false })}
      <span>${esc(piece.shortName || piece.name)}</span>
    </button>`;
  }

  function moveCutGhost(ghost, clientX, clientY) {
    const zone = $("#sheetZone");
    if (!zone) return;
    const rect = zone.getBoundingClientRect();
    ghost.style.left = `${clientX - rect.left}px`;
    ghost.style.top = `${clientY - rect.top}px`;
    ghost.classList.toggle("snipping", Math.random() > 0.55);
  }

  function addScratch(clientX, clientY, container) {
    const rect = container.getBoundingClientRect();
    const scratch = document.createElement("span");
    scratch.className = "scratch";
    scratch.style.left = `${clientX - rect.left}px`;
    scratch.style.top = `${clientY - rect.top}px`;
    scratch.style.setProperty("--r", `${Math.random() * 80 - 40}deg`);
    container.appendChild(scratch);
  }

  function shake(element) {
    element.classList.remove("shake");
    void element.offsetWidth;
    element.classList.add("shake");
  }

  function animatePieceToTray(piece, sourceGroup) {
    const target = $(`[data-tray-piece="${piece.id}"]`, els.stageContent);
    if (!target) return;
    target.classList.add("done");
    const from = sourceGroup.getBoundingClientRect();
    const to = target.getBoundingClientRect();
    const float = document.createElement("div");
    float.className = "shape-float";
    float.innerHTML = window.KARTON_RENDERER.renderPieceThumb(game.level, piece, { thickness: true });
    float.style.left = `${from.left}px`;
    float.style.top = `${from.top}px`;
    float.style.width = `${from.width}px`;
    float.style.height = `${from.height}px`;
    document.body.appendChild(float);
    requestAnimationFrame(() => {
      float.style.left = `${to.left}px`;
      float.style.top = `${to.top}px`;
      float.style.width = `${to.width}px`;
      float.style.height = `${to.height}px`;
      float.classList.add("to-tray");
    });
    setTimeout(() => float.remove(), 720);
  }

  function updateCutCounters(sheetPieces) {
    const doneOnSheet = sheetPieces.filter(piece => game.cut[piece.id].complete).length;
    $("#cutCounter").textContent = `${doneOnSheet} / ${sheetPieces.length} parça`;
    $("#cutOverall").textContent = `${completedCuts()} / ${game.level.pieceCount} toplam`;
  }

  function enterSheetComplete(sheetIndex) {
    if (!game || game.sheetCompleting || game.state !== "CUTTING") return;
    cleanupGame();
    game.state = "SHEET_COMPLETE";
    game.phase = STATE_PHASE.SHEET_COMPLETE;
    game.sheetCompleting = true;
    renderPhases();
    const zone = $("#sheetZone");
    zone?.insertAdjacentHTML("beforeend", `<div class="sheet-complete-pop"><strong>Levha ${sheetIndex + 1} tamam</strong><span>${sheetIndex + 1 < game.level.sheets.length ? "Sıradaki levha masaya geliyor." : "Tüm parçalar kesildi."}</span></div>`);
    setGuide("proud", "Levha tamam", sheetIndex + 1 < game.level.sheets.length ? "Güzel kesim. Sıradaki kartonu otomatik getiriyorum." : "Kesim kutusu doldu. Tutkal masasına geçiyoruz.");
    sound.good();
    setTimeout(() => {
      if (!game || game.state !== "SHEET_COMPLETE") return;
      game.sheetCompleting = false;
      if (sheetIndex + 1 < game.level.sheets.length) transition("CUTTING", { sheetIndex: sheetIndex + 1 });
      else transition("GLUING");
    }, 1250);
  }

  function renderGlue() {
    const activeId = activeGlueId();
    const doneCount = game.level.assemblyOrder.filter(id => game.glue[id].ready).length;
    setGuide("focus", activeId ? "Tutkal alanı hazır" : "Tutkal tamam", activeId ? `${levelPiece(activeId).name} için taralı alanı kapla. Tutkal yalnızca şişe basılıyken akar.` : "Her bağlantı alanı hazır. Parçaları yerleştirebiliriz.");
    els.stageContent.innerHTML = `
      <div class="stage-header"><div><span class="eyebrow">Tutkal masası</span><h2>Bağlantı alanlarını hazırla</h2><p>Aktif alan gerçek parça siluetidir. Şişeyi basılı tutup alan içinde gezdir; dışarı taşarsa sadece küçük puan kaybı olur.</p></div><span class="stage-counter" id="glueCounter">${doneCount} / ${game.level.assemblyOrder.length}</span></div>
      <div class="workbench project-workbench glue-workbench ${game.level.workshopClass}">
        <div class="glue-layout">
          <div class="assembly-board glue-board" id="glueBoard">${renderGlueSvg(activeId)}</div>
          <aside class="glue-toolbox">
            <div class="active-piece-card">${activeId ? `${window.KARTON_RENDERER.renderPieceThumb(game.level, levelPiece(activeId), { thickness: false })}<div><strong>${esc(levelPiece(activeId).name)}</strong><span id="activeGluePct">${Math.round((game.glue[activeId].coverage || 0) * 100)}%</span></div>` : `<strong>Tüm alanlar hazır</strong><span>Montaja geçebilirsin.</span>`}</div>
            <div class="glue-bottle" id="glueBottle" ${activeId ? "" : "aria-disabled=\"true\""}><div><div class="bottle-shape"></div><div class="glue-meter"><span id="glueMeterFill" style="width:${doneCount / game.level.assemblyOrder.length * 100}%"></span></div></div></div>
            <div class="glue-zone-list">${game.level.assemblyOrder.map(id => renderGlueRow(id)).join("")}</div>
            <button class="button primary" id="toAssemblyButton" type="button" ${doneCount < game.level.assemblyOrder.length ? "disabled" : ""}>Montaja geç</button>
          </aside>
        </div>
      </div>`;

    $("#toAssemblyButton").addEventListener("click", () => {
      sound.good();
      transition("PLACING");
    });

    if (!activeId) return;
    const engine = new window.KARTON_ENGINES.GlueEngine({
      svg: $("#glueSvg"),
      board: $("#glueBoard"),
      bottle: $("#glueBottle"),
      zonePath: $(`[data-glue-zone="${activeId}"]`),
      marksLayer: $("#glueMarks"),
      piece: levelPiece(activeId),
      state: game.glue[activeId],
      callbacks: {
        onStart: () => {
          ensureAudio();
          setGuide("focus", "Tutkal akıyor", "Basılı tuttuğun sürece damlar. Bırakınca hemen durur.");
        },
        onDrop: mark => {
          game.glueMarks.push(mark);
          sound.glue();
        },
        onCoverage: ({ piece, coverage }) => {
          game.glue[piece.id].coverage = coverage;
          updateGlueUi(piece.id);
        },
        onReady: ({ piece }) => {
          game.glue[piece.id].ready = true;
          game.glue[piece.id].coverage = Math.max(game.glue[piece.id].coverage || 0, 0.68);
          updateGlueUi(piece.id);
          sound.good();
          setGuide("proud", "Alan hazır", `${piece.shortName} için tutkal yeterli. Şişeyi bırakınca sıradaki alanı göstereceğim.`);
        },
        onNeedMore: () => {
          showToast("Biraz daha tutkal gerekiyor.");
          setGuide("thinking", "Az kaldı", "Biraz daha tutkal. Alanın her yerini boyamak zorunda değilsin.");
        },
        onOverflow: ({ reason }) => {
          const now = performance.now();
          if (game.lastOverflowAt && now - game.lastOverflowAt < 650) return;
          game.lastOverflowAt = now;
          deduct("glue", 0.5, reason === "outside" ? "Tutkal hedefin dışına taştı." : "Biraz fazla tutkal oldu.");
          sound.bad();
          shake($("#glueBoard"));
        },
        onEnd: ({ piece }) => {
          if (!game.glue[piece.id].ready) return;
          if (activeGlueId()) setTimeout(() => game?.state === "GLUING" && renderGlue(), 420);
          else {
            updateGlueUi(piece.id);
            $("#toAssemblyButton").disabled = false;
            setGuide("proud", "Tutkal tamam", "Parçalar artık montaja hazır.");
          }
        }
      }
    });
    game.cleanup = () => engine.destroy();
  }

  function renderGlueSvg(activeId) {
    const basePiece = levelPiece(game.level.basePieceId);
    const base = window.KARTON_RENDERER.renderPiece(game.level, basePiece, { className: "glue-base-piece" });
    const zones = game.level.assemblyOrder.map(id => {
      const piece = levelPiece(id);
      const state = game.glue[id];
      const className = ["glue-zone-shape", id === activeId ? "active" : "", state.ready ? "ready" : ""].filter(Boolean).join(" ");
      return `<g class="glue-zone-group" transform="${window.KARTON_RENDERER.transformToString(piece.assemblyTransform)}"><path class="${className}" data-glue-zone="${id}" d="${piece.path}"/></g>`;
    }).join("");
    const marks = game.glueMarks.map(mark => `<circle class="glue-mark ${mark.kind === "excess" ? "is-excess" : ""}" cx="${mark.x}" cy="${mark.y}" r="${mark.kind === "excess" ? 7 : 6}"/>`).join("");
    return `<svg class="assembly-svg glue-svg" id="glueSvg" viewBox="${game.level.viewBox}" preserveAspectRatio="xMidYMid meet">
      <rect class="assembly-surface" x="18" y="18" width="864" height="504" rx="26"/>
      ${base}
      ${zones}
      <g id="glueMarks">${marks}</g>
    </svg>`;
  }

  function renderGlueRow(id) {
    const state = game.glue[id];
    return `<div class="glue-zone-row ${state.ready ? "done" : ""}" data-zone-row="${id}"><span>${esc(levelPiece(id).shortName)}</span><strong>${Math.round((state.coverage || 0) * 100)}%</strong></div>`;
  }

  function updateGlueUi(id) {
    const state = game.glue[id];
    const percent = Math.round((state.coverage || 0) * 100);
    const row = $(`[data-zone-row="${id}"]`);
    if (row) {
      $("strong", row).textContent = `${percent}%`;
      row.classList.toggle("done", state.ready);
    }
    const zone = $(`[data-glue-zone="${id}"]`);
    zone?.classList.toggle("ready", state.ready);
    $("#activeGluePct") && ($("#activeGluePct").textContent = `${percent}%`);
    $("#glueCounter").textContent = `${game.level.assemblyOrder.filter(pieceId => game.glue[pieceId].ready).length} / ${game.level.assemblyOrder.length}`;
    $("#glueMeterFill").style.width = `${game.level.assemblyOrder.filter(pieceId => game.glue[pieceId].ready).length / game.level.assemblyOrder.length * 100}%`;
  }

  function renderPlacement() {
    const activeId = activeAssemblyId();
    if (!activeId) {
      transition("FINAL_REVEAL");
      return;
    }
    const done = game.level.assemblyOrder.filter(id => game.attached[id]).length;
    setGuide("focus", "Parçayı yerleştir", `${levelPiece(activeId).name} parçasını kutudan alıp aynı siluetin üzerine getir.`);
    els.stageContent.innerHTML = `
      <div class="stage-header"><div><span class="eyebrow">Montaj masası</span><h2>Gerçek parçaları hizala</h2><p>Bir seferde yalnızca aktif hedef gösterilir. Parça hedefe yaklaşınca siluet yeşile döner ve yumuşakça yakalar.</p></div><span class="stage-counter" id="assemblyCounter">${done} / ${game.level.assemblyOrder.length}</span></div>
      <div class="workbench project-workbench placement-workbench ${game.level.workshopClass}">
        <div class="placement-layout">
          <div class="assembly-board placement-board" id="assemblyBoard">${renderAssemblySvg({ guideId: activeId })}</div>
          <aside class="piece-tray" id="pieceTray"><strong class="tray-title">Parça kutusu</strong>${game.level.assemblyOrder.map(id => renderTrayToken(levelPiece(id), "assembly", activeId)).join("")}<p class="placement-tip">Aktif parçayı sürükle. Yanlış yerde bırakırsan kutuya döner.</p></aside>
        </div>
      </div>`;
    initPlacement(activeId);
  }

  function renderAssemblySvg(options = {}) {
    const pieceIds = [game.level.basePieceId, ...game.level.assemblyOrder.filter(id => game.attached[id] || options.pressId === id)];
    const pieces = pieceIds.map(id => {
      const piece = levelPiece(id);
      const classes = [
        game.attached[id] ? "is-attached" : "",
        game.compressed[id] ? "is-compressed" : "",
        options.pressId === id ? "press-target-piece" : ""
      ].filter(Boolean).join(" ");
      return window.KARTON_RENDERER.renderPiece(game.level, piece, {
        className: classes
      });
    }).join("");
    const guide = options.guideId ? (() => {
      const piece = levelPiece(options.guideId);
      return `<g class="assembly-target-guide" data-target-piece="${piece.id}" transform="${window.KARTON_RENDERER.transformToString(piece.assemblyTransform)}"><path d="${piece.path}"/></g>`;
    })() : "";
    const pressHit = options.pressId ? (() => {
      const piece = levelPiece(options.pressId);
      return `<g class="press-hit-target" data-press-piece="${piece.id}" tabindex="0" transform="${window.KARTON_RENDERER.transformToString(piece.assemblyTransform)}"><path d="${piece.path}"/></g>`;
    })() : "";
    return `<svg class="assembly-svg" id="assemblySvg" viewBox="${game.level.viewBox}" preserveAspectRatio="xMidYMid meet">
      <rect class="assembly-surface" x="18" y="18" width="864" height="504" rx="26"/>
      ${pieces}
      ${guide}
      ${pressHit}
    </svg>
    <div class="hold-ring" id="holdRing" style="--progress:0"></div>`;
  }

  function initPlacement(activeId) {
    const board = $("#assemblyBoard");
    const targetGuide = $(`[data-target-piece="${activeId}"]`, board);
    let activeButton = null;
    let pointerId = null;
    let inputSource = null;
    let float = null;
    const abort = new AbortController();
    const signal = abort.signal;
    const mousePoint = event => ({
      clientX: event.clientX,
      clientY: event.clientY,
      pointerId: "mouse",
      preventDefault: () => event.preventDefault()
    });
    game.cleanup = () => abort.abort();

    $$(".piece-token", $("#pieceTray")).forEach(button => {
      const beginDrag = (event, source) => {
        if (activeButton) return;
        const id = button.dataset.trayPiece;
        if (game.attached[id]) return;
        if (id !== activeId) {
          sound.bad();
          setGuide("thinking", "Sıra onda değil", `Önce ${levelPiece(activeId).shortName} parçasını yerleştiriyoruz.`);
          return;
        }
        event.preventDefault();
        ensureAudio();
        activeButton = button;
        pointerId = event.pointerId;
        inputSource = source;
        if (source === "pointer") button.setPointerCapture?.(pointerId);
        float = createDragFloat(levelPiece(activeId), event.clientX, event.clientY, button.getBoundingClientRect());
        moveFloat(float, event.clientX, event.clientY);
      };
      const moveDrag = event => {
        if (button !== activeButton || event.pointerId !== pointerId) return;
        event.preventDefault();
        moveFloat(float, event.clientX, event.clientY);
        const near = isNearTarget(event.clientX, event.clientY, targetGuide, levelPiece(activeId).snapTolerance);
        board.classList.toggle("is-snap-ready", near);
        float.classList.toggle("near-snap", near);
      };

      button.addEventListener("pointerdown", event => beginDrag(event, "pointer"), { signal });
      button.addEventListener("pointermove", moveDrag, { signal });
      button.addEventListener("pointerup", event => finishPlacement(event, button), { signal });
      button.addEventListener("pointercancel", event => finishPlacement(event, button, true), { signal });
      button.addEventListener("mousedown", event => beginDrag(mousePoint(event), "mouse"), { signal });
      document.addEventListener("mousemove", event => {
        if (button !== activeButton || inputSource !== "mouse") return;
        moveDrag(mousePoint(event));
      }, { signal });
      document.addEventListener("mouseup", event => {
        if (button !== activeButton || inputSource !== "mouse") return;
        finishPlacement(mousePoint(event), button);
      }, { signal });
      button.addEventListener("touchstart", event => {
        if (activeButton) return;
        const point = touchPoint(event);
        if (point) beginDrag(point, "touch");
      }, { signal, passive: false });
      button.addEventListener("touchmove", event => {
        if (button !== activeButton || inputSource !== "touch") return;
        const point = touchPoint(event, pointerId);
        if (point) moveDrag(point);
      }, { signal, passive: false });
      button.addEventListener("touchend", event => {
        if (button !== activeButton || inputSource !== "touch") return;
        const point = touchPoint(event, pointerId) || {
          clientX: event.changedTouches?.[0]?.clientX || 0,
          clientY: event.changedTouches?.[0]?.clientY || 0,
          pointerId,
          preventDefault: () => event.preventDefault()
        };
        finishPlacement(point, button);
      }, { signal, passive: false });
      button.addEventListener("touchcancel", event => {
        if (button !== activeButton || inputSource !== "touch") return;
        const point = touchPoint(event, pointerId) || {
          clientX: event.changedTouches?.[0]?.clientX || 0,
          clientY: event.changedTouches?.[0]?.clientY || 0,
          pointerId,
          preventDefault: () => event.preventDefault()
        };
        finishPlacement(point, button, true);
      }, { signal, passive: false });
    });

    function finishPlacement(event, button, cancelled = false) {
      if (button !== activeButton || event.pointerId !== pointerId) return;
      event.preventDefault();
      const ok = !cancelled && isNearTarget(event.clientX, event.clientY, targetGuide, levelPiece(activeId).snapTolerance);
      board.classList.remove("is-snap-ready");
      if (ok) {
        game.placed[activeId] = true;
        float?.remove();
        sound.snap();
        setGuide("proud", "Yerine oturdu", `${levelPiece(activeId).shortName} hizalandı. Şimdi tutkal tutana kadar bastır.`);
        transition("PRESSING", { pieceId: activeId });
      } else {
        deduct("placement", 1.5, "Parça hedefe oturmadı, kutuya döndü.");
        sound.bad();
        shake(board);
        setGuide("oops", "Biraz kaydı", `${levelPiece(activeId).shortName} hedef siluete daha yakın olmalı.`);
        returnFloat(float, activeButton);
      }
      activeButton = null;
      pointerId = null;
      inputSource = null;
      float = null;
    }
  }

  function createDragFloat(piece, clientX, clientY, originRect) {
    const float = document.createElement("div");
    float.className = "drag-piece-float";
    float.innerHTML = window.KARTON_RENDERER.renderPieceThumb(game.level, piece, { thickness: true });
    const size = Math.max(86, Math.min(150, Math.max(originRect.width, originRect.height) * 1.45));
    float.style.width = `${size}px`;
    float.style.height = `${size}px`;
    document.body.appendChild(float);
    moveFloat(float, clientX, clientY);
    return float;
  }

  function moveFloat(float, clientX, clientY) {
    if (!float) return;
    const rect = float.getBoundingClientRect();
    float.style.left = `${clientX - rect.width / 2}px`;
    float.style.top = `${clientY - rect.height / 2}px`;
  }

  function returnFloat(float, button) {
    if (!float) return;
    const to = button.getBoundingClientRect();
    float.style.transition = "left .22s ease, top .22s ease, width .22s ease, height .22s ease, opacity .22s ease";
    float.style.left = `${to.left}px`;
    float.style.top = `${to.top}px`;
    float.style.width = `${to.width}px`;
    float.style.height = `${to.height}px`;
    float.style.opacity = "0.18";
    setTimeout(() => float.remove(), 240);
  }

  function isNearTarget(clientX, clientY, target, tolerance) {
    const rect = target.getBoundingClientRect();
    const center = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
    return Math.hypot(clientX - center.x, clientY - center.y) <= Math.max(tolerance, Math.min(rect.width, rect.height) * 0.44);
  }

  function renderPressing(pieceId) {
    const piece = levelPiece(pieceId);
    const done = game.level.assemblyOrder.filter(id => game.attached[id]).length;
    setGuide("focus", "Basılı tut", `${piece.shortName} üzerinde basılı tut. Halka dolunca bırakabilirsin.`);
    els.stageContent.innerHTML = `
      <div class="stage-header"><div><span class="eyebrow">Bastırma</span><h2>Parçayı sabitle</h2><p>Gerçek basınç değil, kısa bir basılı tutma hareketi kullanıyoruz. Çok uzun tutmak sadece küçük bir ezik izi bırakır.</p></div><span class="stage-counter" id="pressCounter">${done} / ${game.level.assemblyOrder.length}</span></div>
      <div class="workbench project-workbench press-workbench ${game.level.workshopClass}">
        <div class="press-layout">
          <div class="assembly-board press-board" id="pressBoard">${renderAssemblySvg({ pressId: pieceId })}</div>
          <aside class="press-panel"><strong>${esc(piece.name)}</strong><p>Parçanın üstünde basılı tut. Daire dolmadan bırakırsan tekrar deneyebilirsin.</p><div class="press-status-list">${game.level.assemblyOrder.map(id => `<div class="press-status ${game.attached[id] ? "done" : id === pieceId ? "active" : ""}"><span>${esc(levelPiece(id).shortName)}</span><strong>${game.attached[id] ? "Sabit" : id === pieceId ? "Bas" : "Bekliyor"}</strong></div>`).join("")}</div></aside>
        </div>
      </div>`;
    initPress(pieceId);
    requestAnimationFrame(() => {
      $("#pressBoard")?.scrollIntoView({ block: "center", inline: "nearest" });
    });
  }

  function initPress(pieceId) {
    const board = $("#pressBoard");
    const target = $(`[data-press-piece="${pieceId}"]`, board);
    const ring = $("#holdRing", board);
    positionHoldRing(board, target, ring);
    const engine = new window.KARTON_ENGINES.HoldEngine({
      target,
      duration: 880,
      overDuration: 1650,
      callbacks: {
        onStart: () => {
          ensureAudio();
          sound.press();
          positionHoldRing(board, target, ring);
          ring.classList.add("active");
        },
        onProgress: ({ progress }) => {
          ring.style.setProperty("--progress", Math.min(100, Math.round(progress * 100)));
        },
        onShort: () => {
          ring.classList.remove("active");
          ring.style.setProperty("--progress", 0);
          sound.bad();
          showToast("Biraz daha uzun bas.");
          setGuide("thinking", "Tutkal hâlâ tutuyor", "Halka dolmaya yaklaşana kadar basılı tut.");
        },
        onComplete: ({ over }) => {
          ring.classList.remove("active");
          ring.style.setProperty("--progress", 0);
          game.pressed[pieceId] = true;
          game.attached[pieceId] = true;
          if (over) {
            game.compressed[pieceId] = true;
            deduct("press", 1, "Biraz fazla bastın; hafif bir ezik izi kaldı.");
          }
          sound.snap();
          setGuide("proud", "Parça sabitlendi", `${levelPiece(pieceId).shortName} artık yerinde. Sıradaki parçaya geçiyoruz.`);
          setTimeout(() => {
            if (!game || game.state !== "PRESSING") return;
            activeAssemblyId() ? transition("PLACING") : transition("FINAL_REVEAL");
          }, 620);
        },
        onCancel: () => {
          ring.classList.remove("active");
          ring.style.setProperty("--progress", 0);
        }
      }
    });
    game.cleanup = () => engine.destroy();
  }

  function positionHoldRing(board, target, ring) {
    const boardRect = board.getBoundingClientRect();
    const targetRect = target.getBoundingClientRect();
    ring.style.left = `${targetRect.left + targetRect.width / 2 - boardRect.left - 31}px`;
    ring.style.top = `${targetRect.top + targetRect.height / 2 - boardRect.top - 31}px`;
  }

  function starsForScore(score) {
    return score >= 85 ? 3 : score >= 60 ? 2 : 1;
  }

  function renderFinalReveal() {
    const level = game.level;
    const score = totalScore();
    const stars = starsForScore(score);
    const old = save.levels[level.id] || {};
    const bestScore = Math.max(old.bestScore || 0, score);
    const bestStars = Math.max(old.bestStars || 0, stars);
    const breakdown = {
      cutting: Math.round(game.scores.cutting),
      glue: Math.round(game.scores.glue),
      placement: Math.round(game.scores.placement),
      press: Math.round(game.scores.press)
    };
    if (!game.saved) {
      save.levels[level.id] = { completed: true, bestScore, bestStars, lastScore: score, lastBreakdown: breakdown };
      writeSave();
      game.saved = true;
    }
    setGuide("proud", "Proje tamamlandı", `${profileName()}, ${stars} yıldız aldın. Aynı parçalar şimdi Karton Rafı'nda görünecek.`);
    const interaction = level.finalInteraction || { type: "none", primaryLabel: "Oynat" };
    const resultTitle = typeof level.resultTitle === "function" ? level.resultTitle(profileName()) : `${profileName()}'in ${level.name}`;
    const completionText = typeof level.completionText === "function" ? level.completionText(level, { playerName: profileName(), robotName: robotName() }) : `${level.name} Karton Rafı'na eklendi.`;
    const resultLayoutStyle = resultLayoutVars(level.resultLayout);
    els.stageContent.innerHTML = `
      <div class="result-scene ${level.resultClass || ""}" id="resultScene">
        <div class="result-confetti" id="confetti"></div>
        <div class="result-dust" id="resultDust"></div>
        <div class="result-panel"><div><span class="eyebrow">Proje tamamlandı</span><h2>${esc(resultTitle)}</h2><p>En iyi puanın: ${bestScore}. ${esc(completionText)}</p></div><div class="result-score"><strong>${score}</strong><div class="stars-big">${[1, 2, 3].map(index => `<span class="${index <= stars ? "filled" : ""}">★</span>`).join("")}</div></div></div>
        <div class="final-project-wrap final-${level.id}" id="finishedProject" style="--drive-x:0px;${resultLayoutStyle}">${window.KARTON_RENDERER.renderProjectSvg(level, { className: "finished-project-svg", title: `Tamamlanan ${level.name}` })}<div class="interaction-bubble" id="interactionBubble" aria-live="polite"></div></div>
        <div class="score-breakdown">${renderBreakdown(breakdown)}</div>
        <div class="result-actions">${interaction.type === "drive" ? `<button class="button secondary" data-final-action="drive-left" type="button">${esc(interaction.secondaryLabel || "←")}</button>` : ""}<button class="button secondary" data-final-action="primary" type="button">${esc(interaction.primaryLabel || "Oynat")}</button><button class="button secondary" id="replayLevelButton" type="button">Yeniden yap</button><button class="button primary" id="backHomeResult" type="button">Atölyeye dön</button></div>
      </div>`;
    makeConfetti();
    makeDust();
    initFinalInteraction();
    $("#backHomeResult").addEventListener("click", home);
    $("#replayLevelButton").addEventListener("click", () => startLevel(level.id));
    setTimeout(() => {
      if (game?.state === "FINAL_REVEAL") {
        game.state = "RESULT";
        game.phase = STATE_PHASE.RESULT;
        renderPhases();
      }
    }, 950);
  }

  function resultLayoutVars(layout = {}) {
    const values = {
      "--result-width-desktop": layout.widthDesktop,
      "--result-width-mobile": layout.widthMobile,
      "--result-bottom-desktop": layout.bottomDesktop,
      "--result-bottom-mobile": layout.bottomMobile,
      "--result-scale": layout.scale,
      "--result-art-x": layout.translateX ? `${layout.translateX}px` : null,
      "--result-art-y": layout.translateY ? `${layout.translateY}px` : null
    };
    return Object.entries(values)
      .filter(([, value]) => value !== null && value !== undefined && value !== "")
      .map(([key, value]) => `${key}:${value}`)
      .join(";");
  }

  function renderBreakdown(breakdown) {
    const rows = [
      ["Kesim", breakdown.cutting, game.level.scoring.cutting],
      ["Tutkal", breakdown.glue, game.level.scoring.glue],
      ["Yerleşim", breakdown.placement, game.level.scoring.placement],
      ["Bastırma", breakdown.press, game.level.scoring.press]
    ];
    return rows.map(([label, value, max]) => `<div class="score-row"><span>${label}</span><strong>${value} / ${max}</strong></div>`).join("");
  }

  function makeConfetti() {
    const container = $("#confetti");
    for (let index = 0; index < 34; index += 1) {
      const bit = document.createElement("span");
      bit.className = "confetti-bit";
      bit.style.left = `${Math.random() * 100}%`;
      bit.style.setProperty("--c", ["#4f8fd8", "#d3853f", "#5a9873", "#795ca8", "#e2b454"][index % 5]);
      bit.style.setProperty("--drift", `${Math.random() * 180 - 90}px`);
      bit.style.animationDelay = `${Math.random() * 0.65}s`;
      container.appendChild(bit);
    }
  }

  function makeDust() {
    const container = $("#resultDust");
    for (let index = 0; index < 24; index += 1) {
      const dust = document.createElement("span");
      dust.className = "dust-bit";
      dust.style.left = `${35 + Math.random() * 30}%`;
      dust.style.bottom = `${28 + Math.random() * 15}%`;
      dust.style.setProperty("--dx", `${Math.random() * 130 - 65}px`);
      dust.style.animationDelay = `${Math.random() * 0.35}s`;
      container.appendChild(dust);
    }
  }

  function initFinalInteraction() {
    const project = $("#finishedProject");
    const bubble = $("#interactionBubble");
    const type = game.level.finalInteraction?.type || "none";
    let offset = 0;
    let dragging = false;
    let startX = 0;
    let startOffset = 0;

    const setOffset = value => {
      offset = clamp(value, -220, 220);
      project.style.setProperty("--drive-x", `${offset}px`);
    };

    const say = text => {
      if (!bubble) return;
      bubble.textContent = text;
      bubble.classList.add("show");
      setTimeout(() => bubble.classList.remove("show"), 1400);
    };

    const primary = $("[data-final-action='primary']");
    const driveLeft = $("[data-final-action='drive-left']");

    driveLeft?.addEventListener("click", () => {
      setOffset(offset - 110);
      tone(180, 0.24, "sawtooth", 0.025);
    });

    primary?.addEventListener("click", () => {
      if (type === "drive") {
        setOffset(offset + 110);
        tone(180, 0.24, "sawtooth", 0.025);
      } else if (type === "cat") {
        project.classList.remove("cat-play");
        void project.offsetWidth;
        project.classList.add("cat-play");
        tone(620, 0.08, "triangle", 0.025);
        setTimeout(() => tone(760, 0.12, "sine", 0.018), 80);
        say("mrrp");
      } else if (type === "house") {
        project.classList.toggle("house-lit");
        tone(project.classList.contains("house-lit") ? 520 : 260, 0.14, "sine", 0.025);
        say(project.classList.contains("house-lit") ? "Işıklar açık" : "Işıklar kapalı");
      } else if (type === "rocket") {
        project.classList.remove("rocket-launch");
        void project.offsetWidth;
        project.classList.add("rocket-launch");
        tone(160, 0.34, "sawtooth", 0.03);
        setTimeout(() => project.classList.remove("rocket-launch"), 1600);
      } else if (type === "robot") {
        project.classList.remove("robot-wave");
        void project.offsetWidth;
        project.classList.add("robot-wave");
        const lines = [`${robotName()}: (•‿•)`, `${robotName()}: (⌐■‿■)`, `${robotName()}: Selam!`];
        say(lines[Math.floor(Math.random() * lines.length)]);
        tone(420, 0.08, "square", 0.018);
        setTimeout(() => tone(680, 0.08, "triangle", 0.018), 95);
      }
    });

    if (type !== "drive") return;

    project.addEventListener("pointerdown", event => {
      dragging = true;
      startX = event.clientX;
      startOffset = offset;
      project.setPointerCapture?.(event.pointerId);
      project.classList.add("dragging");
      ensureAudio();
    });
    project.addEventListener("pointermove", event => {
      if (!dragging) return;
      event.preventDefault();
      setOffset(startOffset + event.clientX - startX);
    });
    project.addEventListener("pointerup", () => {
      dragging = false;
      project.classList.remove("dragging");
    });
    project.addEventListener("pointercancel", () => {
      dragging = false;
      project.classList.remove("dragging");
    });
  }

  function init() {
    applyTheme(save.profile.theme);
    updateSoundButton();
    openIntro();
    initProfileForm();
    initNavigation();
    renderHome();
    renderShelf();
  }

  init();
})();
