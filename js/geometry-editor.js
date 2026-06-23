(() => {
  "use strict";

  const LEVEL_ORDER = ["car", "cat", "house", "rocket", "robot"];
  const SVG_NS = "http://www.w3.org/2000/svg";
  const SAVE_FILE = "level-layouts.js";
  const SAVE_DIR = "js";
  const BACKUP_DIR = "backups";
  const DB_NAME = "karton-geometry-editor";
  const DB_STORE = "handles";
  const DB_KEY = "project-directory";

  const $ = selector => document.querySelector(selector);
  const $$ = selector => Array.from(document.querySelectorAll(selector));
  const renderer = window.KARTON_RENDERER;
  const levels = LEVEL_ORDER.map(id => window.KARTON_LEVELS_BY_ID[id]).filter(Boolean);
  const levelsById = Object.fromEntries(levels.map(level => [level.id, level]));

  const dom = {
    levelSelect: $("#levelSelect"),
    modeSelect: $("#modeSelect"),
    sheetSelect: $("#sheetSelect"),
    sheetSelectorWrap: $("#sheetSelectorWrap"),
    undoButton: $("#undoButton"),
    redoButton: $("#redoButton"),
    resetPieceButton: $("#resetPieceButton"),
    resetLevelButton: $("#resetLevelButton"),
    connectButton: $("#connectButton"),
    saveButton: $("#saveButton"),
    reloadButton: $("#reloadButton"),
    openGameButton: $("#openGameButton"),
    pieceSearch: $("#pieceSearch"),
    pieceList: $("#pieceList"),
    gridToggle: $("#gridToggle"),
    boundsToggle: $("#boundsToggle"),
    outlinesToggle: $("#outlinesToggle"),
    anchorsToggle: $("#anchorsToggle"),
    labelsToggle: $("#labelsToggle"),
    centerToggle: $("#centerToggle"),
    modelBoundsToggle: $("#modelBoundsToggle"),
    soloToggle: $("#soloToggle"),
    opacitySlider: $("#opacitySlider"),
    snapSelect: $("#snapSelect"),
    rotateSnapSelect: $("#rotateSnapSelect"),
    zoomOutButton: $("#zoomOutButton"),
    zoomResetButton: $("#zoomResetButton"),
    zoomInButton: $("#zoomInButton"),
    fitButton: $("#fitButton"),
    fitSelectedButton: $("#fitSelectedButton"),
    canvasMount: $("#canvasMount"),
    canvasScroller: $("#canvasScroller"),
    selectedSummary: $("#selectedSummary"),
    pieceInspector: $("#pieceInspector"),
    resultInspector: $("#resultInspector"),
    xInput: $("#xInput"),
    yInput: $("#yInput"),
    rotationInput: $("#rotationInput"),
    scaleInput: $("#scaleInput"),
    zInput: $("#zInput"),
    widthInfo: $("#widthInfo"),
    heightInfo: $("#heightInfo"),
    scaleSlider: $("#scaleSlider"),
    rotateLeftButton: $("#rotateLeftButton"),
    rotateRightButton: $("#rotateRightButton"),
    backwardButton: $("#backwardButton"),
    forwardButton: $("#forwardButton"),
    sendBackButton: $("#sendBackButton"),
    bringFrontButton: $("#bringFrontButton"),
    widthMobileInput: $("#widthMobileInput"),
    widthDesktopInput: $("#widthDesktopInput"),
    bottomMobileInput: $("#bottomMobileInput"),
    bottomDesktopInput: $("#bottomDesktopInput"),
    resultScaleInput: $("#resultScaleInput"),
    resultXInput: $("#resultXInput"),
    resultYInput: $("#resultYInput"),
    downloadButton: $("#downloadButton"),
    copyButton: $("#copyButton"),
    exportJsonButton: $("#exportJsonButton"),
    importJsonInput: $("#importJsonInput"),
    statusLevel: $("#statusLevel"),
    statusPiece: $("#statusPiece"),
    statusMode: $("#statusMode"),
    dirtyStatus: $("#dirtyStatus"),
    validationStatus: $("#validationStatus"),
    saveStatus: $("#saveStatus")
  };

  const state = {
    levelId: levels[0]?.id || "cat",
    mode: "assembly",
    sheetId: null,
    selectedId: null,
    zoom: 1,
    dirty: false,
    folderHandle: null,
    suppressInputs: false,
    drag: null,
    undo: [],
    redo: []
  };

  const numberKeys = ["x", "y", "scale", "rotation"];
  const resultKeys = ["widthDesktop", "widthMobile", "bottomDesktop", "bottomMobile", "scale", "translateX", "translateY"];

  function clone(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function currentLevel() {
    return levelsById[state.levelId] || levels[0];
  }

  function currentSheet() {
    const level = currentLevel();
    return level.sheets.find(sheet => sheet.id === state.sheetId) || level.sheets[0];
  }

  function currentPieces() {
    const level = currentLevel();
    if (state.mode === "sheet") {
      const sheet = currentSheet();
      return level.pieces.filter(piece => piece.sheetId === sheet.id);
    }
    return level.pieces;
  }

  function currentPiece() {
    const level = currentLevel();
    return state.selectedId ? level.pieceById[state.selectedId] : null;
  }

  function transformName() {
    return state.mode === "sheet" ? "sourceTransform" : "assemblyTransform";
  }

  function defaultTransformName() {
    return state.mode === "sheet" ? "defaultSourceTransform" : "defaultAssemblyTransform";
  }

  function numeric(value, fallback = 0) {
    const next = Number(value);
    return Number.isFinite(next) ? next : fallback;
  }

  function cleanNumber(value) {
    const rounded = Math.round(Number(value) * 1000) / 1000;
    return Object.is(rounded, -0) ? 0 : rounded;
  }

  function nearlyEqual(a, b) {
    return Math.abs(numeric(a) - numeric(b)) < 0.0005;
  }

  function transformsEqual(a = {}, b = {}) {
    return numberKeys.every(key => nearlyEqual(a[key] ?? (key === "scale" ? 1 : 0), b[key] ?? (key === "scale" ? 1 : 0)));
  }

  function resultValuesEqual(a, b) {
    if (typeof a === "number" || typeof b === "number") return nearlyEqual(a, b);
    return String(a ?? "") === String(b ?? "");
  }

  function transformDiff(current = {}, defaults = {}) {
    const diff = {};
    numberKeys.forEach(key => {
      const fallback = key === "scale" ? 1 : 0;
      const currentValue = current[key] ?? fallback;
      const defaultValue = defaults[key] ?? fallback;
      if (!nearlyEqual(currentValue, defaultValue)) diff[key] = cleanNumber(currentValue);
    });
    return diff;
  }

  function levelSnapshot() {
    const snapshot = {};
    levels.forEach(level => {
      snapshot[level.id] = {
        resultLayout: clone(level.resultLayout),
        pieces: Object.fromEntries(level.pieces.map(piece => [piece.id, {
          assemblyTransform: clone(piece.assemblyTransform),
          sourceTransform: clone(piece.sourceTransform),
          zIndex: piece.zIndex
        }]))
      };
    });
    return snapshot;
  }

  function applySnapshot(snapshot) {
    levels.forEach(level => {
      const levelState = snapshot[level.id];
      if (!levelState) return;
      level.resultLayout = clone(levelState.resultLayout || level.defaultResultLayout || {});
      level.pieces.forEach(piece => {
        const pieceState = levelState.pieces?.[piece.id];
        if (!pieceState) return;
        piece.assemblyTransform = clone(pieceState.assemblyTransform || piece.defaultAssemblyTransform);
        piece.sourceTransform = clone(pieceState.sourceTransform || piece.defaultSourceTransform);
        piece.zIndex = numeric(pieceState.zIndex, piece.defaultZIndex);
      });
    });
    renderAll();
  }

  function pushHistory() {
    state.undo.push(levelSnapshot());
    if (state.undo.length > 80) state.undo.shift();
    state.redo = [];
    updateHistoryButtons();
  }

  function markDirty(message = "Unsaved changes") {
    state.dirty = true;
    dom.dirtyStatus.textContent = "Unsaved";
    dom.dirtyStatus.classList.add("dirty");
    setSaveStatus(message);
  }

  function markSaved(message = "Saved") {
    state.dirty = false;
    dom.dirtyStatus.textContent = "Saved";
    dom.dirtyStatus.classList.remove("dirty");
    setSaveStatus(message);
  }

  function setSaveStatus(message) {
    dom.saveStatus.textContent = message;
  }

  function updateHistoryButtons() {
    dom.undoButton.disabled = state.undo.length === 0;
    dom.redoButton.disabled = state.redo.length === 0;
  }

  function setClassFromToggle(input, className) {
    document.body.classList.toggle(className, input.checked);
  }

  function initControls() {
    dom.levelSelect.innerHTML = levels.map(level => `<option value="${level.id}">${level.name}</option>`).join("");
    dom.levelSelect.value = state.levelId;
    populateSheets();
    [
      [dom.gridToggle, "show-grid"],
      [dom.boundsToggle, "show-bounds"],
      [dom.outlinesToggle, "show-outlines"],
      [dom.anchorsToggle, "show-anchors"],
      [dom.labelsToggle, "show-labels"],
      [dom.centerToggle, "show-center"],
      [dom.modelBoundsToggle, "show-model-bounds"]
    ].forEach(([input, className]) => {
      setClassFromToggle(input, className);
      input.addEventListener("change", () => setClassFromToggle(input, className));
    });

    dom.levelSelect.addEventListener("change", () => {
      state.levelId = dom.levelSelect.value;
      const level = currentLevel();
      state.sheetId = level.sheets[0]?.id || null;
      state.selectedId = level.pieces[0]?.id || null;
      populateSheets();
      renderAll();
    });

    dom.modeSelect.addEventListener("change", () => {
      state.mode = dom.modeSelect.value;
      if (state.mode === "result") state.selectedId = null;
      renderAll();
    });

    dom.sheetSelect.addEventListener("change", () => {
      state.sheetId = dom.sheetSelect.value;
      const pieces = currentPieces();
      state.selectedId = pieces.some(piece => piece.id === state.selectedId) ? state.selectedId : pieces[0]?.id || null;
      renderAll();
    });

    dom.pieceSearch.addEventListener("input", renderPieceList);
    dom.soloToggle.addEventListener("change", renderCanvas);
    dom.opacitySlider.addEventListener("input", renderCanvas);
    dom.zoomOutButton.addEventListener("click", () => setZoom(state.zoom - 0.1));
    dom.zoomInButton.addEventListener("click", () => setZoom(state.zoom + 0.1));
    dom.zoomResetButton.addEventListener("click", () => setZoom(1));
    dom.fitButton.addEventListener("click", () => fitView());
    dom.fitSelectedButton.addEventListener("click", () => fitView(true));
    dom.undoButton.addEventListener("click", undo);
    dom.redoButton.addEventListener("click", redo);
    dom.resetPieceButton.addEventListener("click", resetSelected);
    dom.resetLevelButton.addEventListener("click", resetLevel);
    dom.connectButton.addEventListener("click", connectFolder);
    dom.saveButton.addEventListener("click", saveLayoutFile);
    dom.reloadButton.addEventListener("click", reloadFromDisk);
    dom.openGameButton.addEventListener("click", () => window.open("index.html", "_blank", "noopener"));
    dom.downloadButton.addEventListener("click", downloadLayoutFile);
    dom.copyButton.addEventListener("click", copyLayoutFile);
    dom.exportJsonButton.addEventListener("click", downloadJson);
    dom.importJsonInput.addEventListener("change", importJsonFile);

    [
      ["x", dom.xInput],
      ["y", dom.yInput],
      ["rotation", dom.rotationInput],
      ["scale", dom.scaleInput]
    ].forEach(([key, input]) => {
      input.addEventListener("change", () => commitTransformField(key, input.value));
    });
    dom.scaleSlider.addEventListener("input", () => updateScaleLive(dom.scaleSlider.value));
    dom.scaleSlider.addEventListener("pointerdown", () => {
      if (currentPiece() && state.mode !== "result") state.scaleSliderSnapshot = levelSnapshot();
    });
    dom.scaleSlider.addEventListener("change", () => commitScaleSlider());
    dom.zInput.addEventListener("change", () => commitZIndex(dom.zInput.value));
    $$("[data-nudge]").forEach(button => {
      button.addEventListener("click", () => {
        const [dx, dy] = button.dataset.nudge.split(",").map(Number);
        nudgeSelected(dx, dy);
      });
    });
    dom.rotateLeftButton.addEventListener("click", () => rotateSelected(-numeric(dom.rotateSnapSelect.value, 5)));
    dom.rotateRightButton.addEventListener("click", () => rotateSelected(numeric(dom.rotateSnapSelect.value, 5)));
    dom.backwardButton.addEventListener("click", () => changeZ(-1));
    dom.forwardButton.addEventListener("click", () => changeZ(1));
    dom.sendBackButton.addEventListener("click", () => sendZ(false));
    dom.bringFrontButton.addEventListener("click", () => sendZ(true));

    [
      ["widthMobile", dom.widthMobileInput],
      ["widthDesktop", dom.widthDesktopInput],
      ["bottomMobile", dom.bottomMobileInput],
      ["bottomDesktop", dom.bottomDesktopInput],
      ["scale", dom.resultScaleInput],
      ["translateX", dom.resultXInput],
      ["translateY", dom.resultYInput]
    ].forEach(([key, input]) => {
      input.addEventListener("change", () => commitResultField(key, input.value));
    });

    document.addEventListener("keydown", handleKeyboard);
    window.addEventListener("beforeunload", event => {
      if (!state.dirty) return;
      event.preventDefault();
      event.returnValue = "";
    });
  }

  function populateSheets() {
    const level = currentLevel();
    if (!state.sheetId || !level.sheets.some(sheet => sheet.id === state.sheetId)) state.sheetId = level.sheets[0]?.id || null;
    dom.sheetSelect.innerHTML = level.sheets.map(sheet => `<option value="${sheet.id}">${sheet.name}</option>`).join("");
    dom.sheetSelect.value = state.sheetId || "";
  }

  function handleKeyboard(event) {
    const tag = document.activeElement?.tagName;
    const editingText = tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA";
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "z") {
      event.preventDefault();
      if (event.shiftKey) redo();
      else undo();
      return;
    }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
      event.preventDefault();
      saveLayoutFile();
      return;
    }
    if (editingText || state.mode === "result") return;
    const step = event.shiftKey ? 10 : 1;
    const moves = {
      ArrowUp: [0, -step],
      ArrowDown: [0, step],
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0]
    };
    if (moves[event.key]) {
      event.preventDefault();
      nudgeSelected(...moves[event.key]);
    }
  }

  function undo() {
    if (!state.undo.length) return;
    const previous = state.undo.pop();
    state.redo.push(levelSnapshot());
    applySnapshot(previous);
    markDirty("Undo applied");
    updateHistoryButtons();
  }

  function redo() {
    if (!state.redo.length) return;
    const next = state.redo.pop();
    state.undo.push(levelSnapshot());
    applySnapshot(next);
    markDirty("Redo applied");
    updateHistoryButtons();
  }

  function renderAll() {
    populateSheets();
    renderPieceList();
    renderCanvas();
    renderInspector();
    validateAndStatus();
    updateHistoryButtons();
  }

  function renderPieceList() {
    const level = currentLevel();
    const filter = dom.pieceSearch.value.trim().toLowerCase();
    const pieces = currentPieces().slice().sort((a, b) => a.zIndex - b.zIndex || a.id.localeCompare(b.id));
    dom.pieceList.innerHTML = pieces.map(piece => {
      const text = `${piece.id} ${piece.name} ${piece.shortName || ""}`.toLowerCase();
      const hidden = filter && !text.includes(filter);
      const active = piece.id === state.selectedId;
      return `<button class="piece-row ${active ? "active" : ""} ${hidden ? "hidden-by-filter" : ""}" data-select-piece="${piece.id}" type="button">
        <span class="piece-chip" style="--chip-color:${piece.color}">${piece.shortName?.slice(0, 1) || piece.id.slice(0, 1)}</span>
        <span><strong>${escapeHtml(piece.name)}</strong><small>${escapeHtml(piece.id)} · ${escapeHtml(piece.sheetId)}</small></span>
        <span class="z-pill">z${piece.zIndex}</span>
      </button>`;
    }).join("");
    $$("[data-select-piece]").forEach(button => {
      button.addEventListener("click", () => selectPiece(button.dataset.selectPiece));
    });
  }

  function selectPiece(id) {
    state.selectedId = id;
    if (state.mode === "sheet") {
      const piece = currentLevel().pieceById[id];
      if (piece) state.sheetId = piece.sheetId;
    }
    renderAll();
  }

  function renderCanvas() {
    const level = currentLevel();
    dom.sheetSelectorWrap.style.display = state.mode === "sheet" ? "" : "none";
    dom.resultInspector.style.display = state.mode === "result" ? "" : "";
    dom.pieceInspector.style.opacity = state.mode === "result" ? ".48" : "1";
    dom.canvasMount.style.transform = `scale(${state.zoom})`;
    dom.canvasMount.style.setProperty("--unselected-opacity", dom.opacitySlider.value);
    if (state.mode === "sheet") renderSheetCanvas(level);
    else if (state.mode === "result") renderResultCanvas(level);
    else renderAssemblyCanvas(level);
    wireCanvasEvents();
  }

  function renderAssemblyCanvas(level) {
    const [x, y, w, h] = parseViewBox(level.viewBox);
    const pieces = level.pieces.slice().sort((a, b) => a.zIndex - b.zIndex || a.id.localeCompare(b.id));
    dom.canvasMount.innerHTML = `<svg class="editor-svg editor-assembly-svg" viewBox="${level.viewBox}" data-editor-svg="1" aria-label="${escapeHtml(level.name)} final assembly editor">
      <rect class="result-stage" x="${x}" y="${y}" width="${w}" height="${h}"/>
      <rect class="result-ground" x="${x}" y="${y + h * .68}" width="${w}" height="${h * .32}"/>
      ${gridLines(x, y, w, h, 50)}
      <line class="editor-center-line" x1="${x + w / 2}" y1="${y}" x2="${x + w / 2}" y2="${y + h}"/>
      <line class="editor-center-line" x1="${x}" y1="${y + h / 2}" x2="${x + w}" y2="${y + h / 2}"/>
      <rect class="viewbox-border" x="${x}" y="${y}" width="${w}" height="${h}"/>
      ${renderModelBounds(level.pieces, "assemblyTransform")}
      ${pieces.map(piece => renderEditorPiece(level, piece, "assemblyTransform")).join("")}
      ${renderSelectedOverlay("assemblyTransform")}
    </svg>`;
  }

  function renderSheetCanvas(level) {
    const sheet = currentSheet();
    const [x, y, w, h] = parseViewBox(renderer.sheetViewBox);
    const pieces = level.pieces
      .filter(piece => piece.sheetId === sheet.id)
      .slice()
      .sort((a, b) => a.zIndex - b.zIndex || a.id.localeCompare(b.id));
    dom.canvasMount.innerHTML = `<svg class="editor-svg editor-sheet-svg" viewBox="${renderer.sheetViewBox}" data-editor-svg="1" aria-label="${escapeHtml(sheet.name)} cutting sheet editor">
      <rect class="sheet-bg" x="${x}" y="${y}" width="${w}" height="${h}" rx="18"/>
      ${gridLines(x, y, w, h, 50)}
      <line class="editor-center-line" x1="${x + w / 2}" y1="${y}" x2="${x + w / 2}" y2="${y + h}"/>
      <line class="editor-center-line" x1="${x}" y1="${y + h / 2}" x2="${x + w}" y2="${y + h / 2}"/>
      <rect class="sheet-border" x="${x}" y="${y}" width="${w}" height="${h}" rx="18"/>
      ${renderModelBounds(pieces, "sourceTransform")}
      ${pieces.map(piece => renderEditorPiece(level, piece, "sourceTransform")).join("")}
      ${renderSelectedOverlay("sourceTransform")}
    </svg>`;
  }

  function renderResultCanvas(level) {
    const [x, y, w, h] = parseViewBox(level.viewBox);
    const layout = level.resultLayout || {};
    const scale = numeric(layout.scale, 1);
    const tx = numeric(layout.translateX, 0);
    const ty = numeric(layout.translateY, 0);
    const pieces = level.pieces.slice().sort((a, b) => a.zIndex - b.zIndex || a.id.localeCompare(b.id));
    dom.canvasMount.innerHTML = `<svg class="editor-svg editor-result-svg" viewBox="${level.viewBox}" data-editor-svg="1" aria-label="${escapeHtml(level.name)} result layout editor">
      <rect class="result-stage" x="${x}" y="${y}" width="${w}" height="${h}" fill="${level.sceneBg}"/>
      <rect class="result-ground" x="${x}" y="${y + h * .68}" width="${w}" height="${h * .32}" fill="${level.sceneGround}"/>
      ${gridLines(x, y, w, h, 50)}
      <rect class="viewbox-border" x="${x}" y="${y}" width="${w}" height="${h}"/>
      <g transform="translate(${tx} ${ty}) scale(${scale})">
        ${renderModelBounds(level.pieces, "assemblyTransform")}
        ${pieces.map(piece => renderEditorPiece(level, piece, "assemblyTransform", true)).join("")}
      </g>
    </svg>`;
  }

  function renderEditorPiece(level, piece, placementName, resultMode = false) {
    const selected = piece.id === state.selectedId;
    const soloMuted = dom.soloToggle.checked && state.selectedId && !selected;
    const muted = (state.selectedId && !selected) || soloMuted;
    const hidden = dom.soloToggle.checked && state.selectedId && !selected;
    if (hidden && !resultMode) return "";
    const classes = ["editor-piece", selected && "is-selected", muted && "is-muted"].filter(Boolean).join(" ");
    const face = renderer.renderPieceFace(level, piece, { strokeWidth: 3 });
    return `<g class="${classes}" data-piece="${piece.id}" transform="${renderer.transformToString(piece[placementName])}">
      ${face}
      <g class="piece-overlay">
        <path class="piece-outline" d="${piece.path}"/>
        <rect class="piece-bounds" x="${piece.bounds.x}" y="${piece.bounds.y}" width="${piece.bounds.w}" height="${piece.bounds.h}"/>
        <circle class="piece-anchor" cx="0" cy="0" r="7"/>
        <text class="piece-label" x="${piece.bounds.x}" y="${piece.bounds.y - 9}">${piece.zIndex}:${escapeHtml(piece.id)}</text>
      </g>
    </g>`;
  }

  function renderSelectedOverlay(placementName) {
    const piece = currentPiece();
    if (!piece || state.mode === "result") return "";
    const box = piece.bounds;
    const t = piece[placementName];
    const cx = box.x + box.w / 2;
    const handleY = box.y - 42;
    return `<g class="selection-overlay" data-selected-overlay="${piece.id}" transform="${renderer.transformToString(t)}">
      <rect class="selected-bounds" x="${box.x}" y="${box.y}" width="${box.w}" height="${box.h}"/>
      <line class="rotation-line" x1="${cx}" y1="${box.y}" x2="${cx}" y2="${handleY}"/>
      <circle class="rotation-handle" data-rotate-piece="${piece.id}" cx="${cx}" cy="${handleY}" r="12"/>
    </g>`;
  }

  function renderModelBounds(pieces, placementName) {
    const bounds = combinedBounds(pieces, placementName);
    if (!bounds) return "";
    return `<rect class="model-bounds" x="${bounds.x}" y="${bounds.y}" width="${bounds.w}" height="${bounds.h}"/>`;
  }

  function combinedBounds(pieces, placementName) {
    const boxes = pieces.map(piece => scaledBox(piece, placementName));
    if (!boxes.length) return null;
    const minX = Math.min(...boxes.map(box => box.x));
    const minY = Math.min(...boxes.map(box => box.y));
    const maxX = Math.max(...boxes.map(box => box.x + box.w));
    const maxY = Math.max(...boxes.map(box => box.y + box.h));
    return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
  }

  function gridLines(x, y, w, h, step) {
    const lines = [];
    for (let gx = x; gx <= x + w; gx += step) lines.push(`<line class="editor-grid-line" x1="${gx}" y1="${y}" x2="${gx}" y2="${y + h}"/>`);
    for (let gy = y; gy <= y + h; gy += step) lines.push(`<line class="editor-grid-line" x1="${x}" y1="${gy}" x2="${x + w}" y2="${gy}"/>`);
    return lines.join("");
  }

  function wireCanvasEvents() {
    const svg = $("[data-editor-svg]");
    if (!svg) return;
    svg.addEventListener("pointerdown", event => {
      const rotateTarget = event.target.closest("[data-rotate-piece]");
      if (rotateTarget) {
        startRotate(event, rotateTarget.dataset.rotatePiece);
        return;
      }
      const pieceGroup = event.target.closest("[data-piece]");
      if (pieceGroup && state.mode !== "result") {
        startDrag(event, pieceGroup.dataset.piece);
      }
    });
  }

  function startDrag(event, pieceId) {
    const piece = currentLevel().pieceById[pieceId];
    if (!piece) return;
    state.selectedId = piece.id;
    renderPieceList();
    renderInspector();
    const svg = event.currentTarget;
    const point = svgPoint(svg, event);
    const placementName = transformName();
    state.drag = {
      type: "move",
      pointerId: event.pointerId,
      svg,
      piece,
      placementName,
      startPoint: point,
      startTransform: clone(piece[placementName]),
      snapshot: levelSnapshot()
    };
    svg.setPointerCapture(event.pointerId);
    svg.addEventListener("pointermove", moveDrag);
    svg.addEventListener("pointerup", endDrag);
    svg.addEventListener("pointercancel", endDrag);
    event.preventDefault();
  }

  function moveDrag(event) {
    const drag = state.drag;
    if (!drag || drag.type !== "move") return;
    const point = svgPoint(drag.svg, event);
    const snap = event.altKey ? 0 : numeric(dom.snapSelect.value, 0);
    const next = clone(drag.startTransform);
    next.x = snapValue(numeric(drag.startTransform.x) + point.x - drag.startPoint.x, snap);
    next.y = snapValue(numeric(drag.startTransform.y) + point.y - drag.startPoint.y, snap);
    drag.piece[drag.placementName] = next;
    updateLivePieceTransform(drag.piece, drag.placementName);
    renderInspector();
    validateAndStatus();
  }

  function endDrag(event) {
    const drag = state.drag;
    if (!drag) return;
    drag.svg.releasePointerCapture?.(event.pointerId);
    drag.svg.removeEventListener("pointermove", moveDrag);
    drag.svg.removeEventListener("pointerup", endDrag);
    drag.svg.removeEventListener("pointercancel", endDrag);
    if (!transformsEqual(drag.startTransform, drag.piece[drag.placementName])) {
      state.undo.push(drag.snapshot);
      state.redo = [];
      markDirty("Piece moved");
    }
    state.drag = null;
    renderAll();
  }

  function startRotate(event, pieceId) {
    const piece = currentLevel().pieceById[pieceId];
    if (!piece) return;
    state.selectedId = piece.id;
    renderPieceList();
    renderInspector();
    const svg = event.currentTarget;
    const placementName = transformName();
    const box = piece.bounds;
    const t = piece[placementName];
    const center = {
      x: numeric(t.x) + (box.x + box.w / 2) * numeric(t.scale, 1),
      y: numeric(t.y) + (box.y + box.h / 2) * numeric(t.scale, 1)
    };
    const point = svgPoint(svg, event);
    state.drag = {
      type: "rotate",
      pointerId: event.pointerId,
      svg,
      piece,
      placementName,
      center,
      startAngle: Math.atan2(point.y - center.y, point.x - center.x) * 180 / Math.PI,
      startTransform: clone(t),
      snapshot: levelSnapshot()
    };
    svg.setPointerCapture(event.pointerId);
    svg.addEventListener("pointermove", moveRotate);
    svg.addEventListener("pointerup", endDrag);
    svg.addEventListener("pointercancel", endDrag);
    event.preventDefault();
  }

  function moveRotate(event) {
    const drag = state.drag;
    if (!drag || drag.type !== "rotate") return;
    const point = svgPoint(drag.svg, event);
    const angle = Math.atan2(point.y - drag.center.y, point.x - drag.center.x) * 180 / Math.PI;
    const snap = event.altKey ? 0 : numeric(dom.rotateSnapSelect.value, 5);
    const next = clone(drag.startTransform);
    next.rotation = snapValue(numeric(drag.startTransform.rotation) + angle - drag.startAngle, snap);
    drag.piece[drag.placementName] = next;
    updateLivePieceTransform(drag.piece, drag.placementName);
    renderInspector();
    validateAndStatus();
  }

  function updateLivePieceTransform(piece, placementName) {
    const transform = renderer.transformToString(piece[placementName]);
    const pieceNode = $(`[data-piece="${piece.id}"]`);
    const overlay = $(`[data-selected-overlay="${piece.id}"]`);
    if (pieceNode) pieceNode.setAttribute("transform", transform);
    if (overlay) overlay.setAttribute("transform", transform);
  }

  function svgPoint(svg, event) {
    const point = svg.createSVGPoint();
    point.x = event.clientX;
    point.y = event.clientY;
    const transformed = point.matrixTransform(svg.getScreenCTM().inverse());
    return { x: transformed.x, y: transformed.y };
  }

  function snapValue(value, step) {
    return step > 0 ? Math.round(value / step) * step : value;
  }

  function renderInspector() {
    const level = currentLevel();
    const piece = currentPiece();
    state.suppressInputs = true;
    dom.statusLevel.textContent = `Level: ${level.name}`;
    dom.statusMode.textContent = `Mode: ${modeLabel()}`;
    dom.statusPiece.textContent = piece ? `Piece: ${piece.id}` : "Piece: -";
    if (piece && state.mode !== "result") {
      const t = piece[transformName()];
      dom.selectedSummary.innerHTML = `<strong>${escapeHtml(piece.name)}</strong><br>${escapeHtml(piece.id)} · ${escapeHtml(piece.sheetId)} · ${escapeHtml(transformName())}`;
      dom.xInput.value = cleanNumber(t.x || 0);
      dom.yInput.value = cleanNumber(t.y || 0);
      dom.rotationInput.value = cleanNumber(t.rotation || 0);
      dom.scaleInput.value = cleanNumber(t.scale || 1);
      dom.scaleSlider.value = numeric(t.scale, 1);
      dom.zInput.value = cleanNumber(piece.zIndex);
      dom.widthInfo.value = cleanNumber(piece.bounds.w * numeric(t.scale, 1));
      dom.heightInfo.value = cleanNumber(piece.bounds.h * numeric(t.scale, 1));
    } else {
      dom.selectedSummary.textContent = state.mode === "result" ? "Result layout mode edits the whole finished model." : "No piece selected";
      [dom.xInput, dom.yInput, dom.rotationInput, dom.scaleInput, dom.zInput, dom.widthInfo, dom.heightInfo].forEach(input => {
        input.value = "";
      });
      dom.scaleSlider.value = 1;
    }
    const layout = level.resultLayout || {};
    dom.widthMobileInput.value = layout.widthMobile ?? "";
    dom.widthDesktopInput.value = layout.widthDesktop ?? "";
    dom.bottomMobileInput.value = layout.bottomMobile ?? "";
    dom.bottomDesktopInput.value = layout.bottomDesktop ?? "";
    dom.resultScaleInput.value = cleanNumber(layout.scale ?? 1);
    dom.resultXInput.value = cleanNumber(layout.translateX ?? 0);
    dom.resultYInput.value = cleanNumber(layout.translateY ?? 0);
    const pieceDisabled = !piece || state.mode === "result";
    [dom.xInput, dom.yInput, dom.rotationInput, dom.scaleInput, dom.zInput, dom.scaleSlider, dom.rotateLeftButton, dom.rotateRightButton, dom.backwardButton, dom.forwardButton, dom.sendBackButton, dom.bringFrontButton, dom.resetPieceButton, dom.fitSelectedButton].forEach(item => {
      item.disabled = pieceDisabled;
    });
    state.suppressInputs = false;
  }

  function modeLabel() {
    if (state.mode === "sheet") return "Cutting Sheet";
    if (state.mode === "result") return "Result Layout";
    return "Final Assembly";
  }

  function commitTransformField(key, value) {
    if (state.suppressInputs) return;
    const piece = currentPiece();
    if (!piece || state.mode === "result") return;
    const placementName = transformName();
    pushHistory();
    const next = clone(piece[placementName]);
    const fallback = key === "scale" ? 1 : 0;
    next[key] = cleanNumber(numeric(value, fallback));
    if (key === "scale") next[key] = Math.max(0.1, next[key]);
    piece[placementName] = next;
    markDirty(`${piece.id} ${key} updated`);
    renderAll();
  }

  function updateScaleLive(value) {
    const piece = currentPiece();
    if (!piece || state.mode === "result") return;
    const placementName = transformName();
    piece[placementName] = { ...piece[placementName], scale: cleanNumber(Math.max(0.1, numeric(value, 1))) };
    renderCanvas();
    renderInspector();
  }

  function commitScaleSlider() {
    const piece = currentPiece();
    if (!piece || state.mode === "result") return;
    if (state.scaleSliderSnapshot) {
      state.undo.push(state.scaleSliderSnapshot);
      if (state.undo.length > 80) state.undo.shift();
      state.redo = [];
      state.scaleSliderSnapshot = null;
      markDirty(`${piece.id} scale updated`);
      renderAll();
      return;
    }
    commitTransformField("scale", dom.scaleSlider.value);
  }

  function commitZIndex(value) {
    const piece = currentPiece();
    if (!piece || state.mode === "result") return;
    pushHistory();
    piece.zIndex = cleanNumber(numeric(value, piece.zIndex));
    markDirty(`${piece.id} z-index updated`);
    renderAll();
  }

  function nudgeSelected(dx, dy) {
    const piece = currentPiece();
    if (!piece || state.mode === "result") return;
    const placementName = transformName();
    pushHistory();
    piece[placementName] = {
      ...piece[placementName],
      x: cleanNumber(numeric(piece[placementName].x) + dx),
      y: cleanNumber(numeric(piece[placementName].y) + dy)
    };
    markDirty(`${piece.id} nudged`);
    renderAll();
  }

  function rotateSelected(delta) {
    const piece = currentPiece();
    if (!piece || state.mode === "result") return;
    const placementName = transformName();
    pushHistory();
    piece[placementName] = {
      ...piece[placementName],
      rotation: cleanNumber(numeric(piece[placementName].rotation) + delta)
    };
    markDirty(`${piece.id} rotated`);
    renderAll();
  }

  function changeZ(delta) {
    const piece = currentPiece();
    if (!piece) return;
    pushHistory();
    piece.zIndex = cleanNumber(piece.zIndex + delta);
    markDirty(`${piece.id} z-index updated`);
    renderAll();
  }

  function sendZ(front) {
    const piece = currentPiece();
    if (!piece) return;
    const zs = currentLevel().pieces.map(item => item.zIndex);
    pushHistory();
    piece.zIndex = front ? Math.max(...zs) + 1 : Math.min(...zs) - 1;
    markDirty(`${piece.id} z-index updated`);
    renderAll();
  }

  function commitResultField(key, value) {
    const level = currentLevel();
    pushHistory();
    const next = { ...level.resultLayout };
    if (["scale", "translateX", "translateY"].includes(key)) next[key] = cleanNumber(numeric(value, key === "scale" ? 1 : 0));
    else next[key] = String(value || "").trim();
    level.resultLayout = next;
    markDirty(`${level.id} result layout updated`);
    renderAll();
  }

  function resetSelected() {
    const piece = currentPiece();
    if (!piece) return;
    pushHistory();
    piece.assemblyTransform = clone(piece.defaultAssemblyTransform);
    piece.sourceTransform = clone(piece.defaultSourceTransform);
    piece.zIndex = piece.defaultZIndex;
    markDirty(`${piece.id} reset`);
    renderAll();
  }

  function resetLevel() {
    const level = currentLevel();
    if (!window.confirm(`Reset ${level.name} layout overrides in the editor?`)) return;
    pushHistory();
    level.resultLayout = clone(level.defaultResultLayout);
    level.pieces.forEach(piece => {
      piece.assemblyTransform = clone(piece.defaultAssemblyTransform);
      piece.sourceTransform = clone(piece.defaultSourceTransform);
      piece.zIndex = piece.defaultZIndex;
    });
    markDirty(`${level.id} reset`);
    renderAll();
  }

  function fitView(selectedOnly = false) {
    const svg = $("[data-editor-svg]");
    if (!svg) return;
    let box = null;
    if (selectedOnly && currentPiece() && state.mode !== "result") box = scaledBox(currentPiece(), transformName());
    else box = combinedBounds(currentPieces(), state.mode === "sheet" ? "sourceTransform" : "assemblyTransform");
    if (!box) {
      setZoom(1);
      return;
    }
    setZoom(1);
    requestAnimationFrame(() => {
      const rect = svg.getBoundingClientRect();
      const scroller = dom.canvasScroller.getBoundingClientRect();
      const scaleX = rect.width / parseViewBox(svg.getAttribute("viewBox"))[2];
      const scaleY = rect.height / parseViewBox(svg.getAttribute("viewBox"))[3];
      const centerX = box.x * scaleX + box.w * scaleX / 2;
      const centerY = box.y * scaleY + box.h * scaleY / 2;
      dom.canvasScroller.scrollLeft = Math.max(0, centerX - scroller.width / 2);
      dom.canvasScroller.scrollTop = Math.max(0, centerY - scroller.height / 2);
    });
  }

  function setZoom(value) {
    state.zoom = Math.min(1.8, Math.max(.5, cleanNumber(value)));
    dom.zoomResetButton.textContent = `${Math.round(state.zoom * 100)}%`;
    dom.canvasMount.style.transform = `scale(${state.zoom})`;
  }

  function scaledBox(piece, placementName) {
    const t = piece[placementName] || {};
    const scale = numeric(t.scale, 1);
    return {
      x: numeric(t.x) + piece.bounds.x * scale,
      y: numeric(t.y) + piece.bounds.y * scale,
      w: piece.bounds.w * scale,
      h: piece.bounds.h * scale
    };
  }

  function parseViewBox(viewBox) {
    return String(viewBox).split(/\s+/).map(Number);
  }

  function validateAll() {
    const messages = [];
    let errors = 0;
    let warnings = 0;
    levels.forEach(level => {
      const [vx, vy, vw, vh] = parseViewBox(level.viewBox);
      const seen = new Set();
      level.pieces.forEach(piece => {
        if (seen.has(piece.id)) {
          errors += 1;
          messages.push(`${level.id}/${piece.id}: duplicate piece id`);
        }
        seen.add(piece.id);
        if (!piece.path || !piece.path.trim()) {
          errors += 1;
          messages.push(`${level.id}/${piece.id}: missing path`);
        }
        if (!piece.bounds || piece.bounds.w <= 0 || piece.bounds.h <= 0) {
          errors += 1;
          messages.push(`${level.id}/${piece.id}: invalid bounds`);
        }
        if (piece.bounds.w < 28 || piece.bounds.h < 28) {
          warnings += 1;
          messages.push(`${level.id}/${piece.id}: small bounds ${piece.bounds.w}x${piece.bounds.h}`);
        }
        const finalBox = scaledBox(piece, "assemblyTransform");
        if (finalBox.x < vx - 2 || finalBox.y < vy - 2 || finalBox.x + finalBox.w > vx + vw + 2 || finalBox.y + finalBox.h > vy + vh + 2) {
          errors += 1;
          messages.push(`${level.id}/${piece.id}: final bounds outside viewBox`);
        }
        const sheetBox = scaledBox(piece, "sourceTransform");
        if (sheetBox.x < -2 || sheetBox.y < -2 || sheetBox.x + sheetBox.w > 1002 || sheetBox.y + sheetBox.h > 702) {
          errors += 1;
          messages.push(`${level.id}/${piece.id}: source bounds outside sheet`);
        }
      });
      level.sheets.forEach(sheet => {
        const sheetPieces = level.pieces.filter(piece => piece.sheetId === sheet.id).map(piece => ({ id: piece.id, box: scaledBox(piece, "sourceTransform") }));
        sheetPieces.forEach((a, index) => {
          sheetPieces.slice(index + 1).forEach(b => {
            if (intersects(a.box, b.box)) {
              warnings += 1;
              messages.push(`${level.id}/${sheet.id}: source bounds overlap ${a.id} / ${b.id}`);
            }
          });
        });
      });
    });
    return { errors, warnings, messages };
  }

  function intersects(a, b, pad = 8) {
    return a.x < b.x + b.w - pad && a.x + a.w > b.x + pad && a.y < b.y + b.h - pad && a.y + a.h > b.y + pad;
  }

  function validateAndStatus() {
    const result = validateAll();
    dom.validationStatus.className = "";
    if (result.errors) {
      dom.validationStatus.textContent = `Validation: ${result.errors} errors, ${result.warnings} warnings`;
      dom.validationStatus.classList.add("error");
    } else if (result.warnings) {
      dom.validationStatus.textContent = `Validation: ${result.warnings} warnings`;
      dom.validationStatus.classList.add("warn");
    } else {
      dom.validationStatus.textContent = "Validation: ok";
      dom.validationStatus.classList.add("ok");
    }
    return result;
  }

  function buildOverrideObject() {
    const output = {};
    levels.forEach(level => {
      const levelDiff = {};
      const resultDiff = {};
      resultKeys.forEach(key => {
        if (!resultValuesEqual(level.resultLayout?.[key], level.defaultResultLayout?.[key])) {
          const value = level.resultLayout?.[key];
          resultDiff[key] = typeof value === "number" ? cleanNumber(value) : value;
        }
      });
      if (Object.keys(resultDiff).length) levelDiff.resultLayout = resultDiff;

      const piecesDiff = {};
      level.pieces.forEach(piece => {
        const pieceDiff = {};
        const assemblyDiff = transformDiff(piece.assemblyTransform, piece.defaultAssemblyTransform);
        const sourceDiff = transformDiff(piece.sourceTransform, piece.defaultSourceTransform);
        if (Object.keys(assemblyDiff).length) pieceDiff.assemblyTransform = assemblyDiff;
        if (Object.keys(sourceDiff).length) pieceDiff.sourceTransform = sourceDiff;
        if (!nearlyEqual(piece.zIndex, piece.defaultZIndex)) pieceDiff.zIndex = cleanNumber(piece.zIndex);
        if (Object.keys(pieceDiff).length) piecesDiff[piece.id] = pieceDiff;
      });
      if (Object.keys(piecesDiff).length) levelDiff.pieces = piecesDiff;
      if (Object.keys(levelDiff).length) output[level.id] = levelDiff;
    });
    return output;
  }

  function serializeOverrides() {
    const json = JSON.stringify(buildOverrideObject(), null, 2);
    return `(() => {
  "use strict";

  window.KARTON_LAYOUT_OVERRIDES = ${json};
})();
`;
  }

  function parseOverrideFile(text) {
    const match = String(text).match(/window\.KARTON_LAYOUT_OVERRIDES\s*=\s*([\s\S]*?);\s*\}\)\(\);?\s*$/);
    if (!match) throw new Error("Could not find window.KARTON_LAYOUT_OVERRIDES assignment.");
    return JSON.parse(match[1]);
  }

  function applyOverridesObject(overrides = {}) {
    levels.forEach(level => {
      const levelOverride = overrides[level.id] || {};
      level.resultLayout = { ...level.defaultResultLayout, ...(levelOverride.resultLayout || {}) };
      level.pieces.forEach(piece => {
        const pieceOverride = levelOverride.pieces?.[piece.id] || {};
        piece.assemblyTransform = { ...piece.defaultAssemblyTransform, ...(pieceOverride.assemblyTransform || {}) };
        piece.sourceTransform = { ...piece.defaultSourceTransform, ...(pieceOverride.sourceTransform || {}) };
        piece.zIndex = Number.isFinite(Number(pieceOverride.zIndex)) ? Number(pieceOverride.zIndex) : piece.defaultZIndex;
      });
    });
    window.KARTON_LAYOUT_OVERRIDES = clone(overrides);
    renderAll();
  }

  async function connectFolder() {
    if (!("showDirectoryPicker" in window)) {
      setSaveStatus("Folder picker unavailable here; use download or copy.");
      return null;
    }
    try {
      state.folderHandle = await window.showDirectoryPicker({ mode: "readwrite" });
      await storeDirectoryHandle(state.folderHandle);
      setSaveStatus("Project folder connected");
      return state.folderHandle;
    } catch (error) {
      if (error.name !== "AbortError") setSaveStatus(`Folder connect failed: ${error.message}`);
      return null;
    }
  }

  async function ensureFolderHandle() {
    if (state.folderHandle && await verifyPermission(state.folderHandle)) return state.folderHandle;
    const stored = await loadDirectoryHandle();
    if (stored && await verifyPermission(stored)) {
      state.folderHandle = stored;
      return stored;
    }
    return connectFolder();
  }

  async function verifyPermission(handle) {
    if (!handle?.queryPermission) return false;
    const options = { mode: "readwrite" };
    if (await handle.queryPermission(options) === "granted") return true;
    return await handle.requestPermission(options) === "granted";
  }

  async function saveLayoutFile() {
    const validation = validateAndStatus();
    if (validation.errors && !window.confirm(`There are ${validation.errors} validation errors. Save anyway?`)) return;
    const content = serializeOverrides();
    const handle = await ensureFolderHandle();
    if (!handle) {
      downloadText(SAVE_FILE, content, "text/javascript");
      const copied = await copyText(content, false);
      setSaveStatus(copied ? "Downloaded and copied fallback JS. Replace js/level-layouts.js." : "Downloaded fallback JS. Replace js/level-layouts.js.");
      return;
    }
    try {
      const jsDir = await handle.getDirectoryHandle(SAVE_DIR, { create: true });
      await backupCurrentFile(jsDir);
      const fileHandle = await jsDir.getFileHandle(SAVE_FILE, { create: true });
      const writable = await fileHandle.createWritable();
      await writable.write(content);
      await writable.close();
      markSaved(`Saved ${SAVE_DIR}/${SAVE_FILE}`);
    } catch (error) {
      downloadText(SAVE_FILE, content, "text/javascript");
      const copied = await copyText(content, false);
      setSaveStatus(`Direct save failed: ${error.message}. Fallback downloaded${copied ? " and copied" : ""}.`);
    }
  }

  async function backupCurrentFile(jsDir) {
    try {
      const current = await jsDir.getFileHandle(SAVE_FILE, { create: false });
      const currentText = await (await current.getFile()).text();
      const backupDir = await jsDir.getDirectoryHandle(BACKUP_DIR, { create: true });
      const backupName = `level-layouts-${timestamp()}.js`;
      const backupHandle = await backupDir.getFileHandle(backupName, { create: true });
      const writable = await backupHandle.createWritable();
      await writable.write(currentText);
      await writable.close();
    } catch (error) {
      if (error.name !== "NotFoundError") throw error;
    }
  }

  async function reloadFromDisk() {
    if (state.dirty && !window.confirm("Reload layout overrides from disk and discard unsaved editor changes?")) return;
    try {
      let text = "";
      const handle = await ensureFolderHandle();
      if (handle) {
        const jsDir = await handle.getDirectoryHandle(SAVE_DIR, { create: false });
        const fileHandle = await jsDir.getFileHandle(SAVE_FILE, { create: false });
        text = await (await fileHandle.getFile()).text();
      } else {
        const response = await fetch(`${SAVE_DIR}/${SAVE_FILE}?t=${Date.now()}`, { cache: "no-store" });
        text = await response.text();
      }
      applyOverridesObject(parseOverrideFile(text));
      markSaved("Reloaded from disk");
    } catch (error) {
      setSaveStatus(`Reload failed: ${error.message}`);
    }
  }

  function downloadLayoutFile() {
    downloadText(SAVE_FILE, serializeOverrides(), "text/javascript");
    setSaveStatus(`Downloaded ${SAVE_FILE}`);
  }

  async function copyLayoutFile() {
    await copyText(serializeOverrides(), true);
  }

  function downloadJson() {
    downloadText("karton-layout-overrides.json", JSON.stringify(buildOverrideObject(), null, 2), "application/json");
    setSaveStatus("Downloaded JSON export");
  }

  async function importJsonFile() {
    const file = dom.importJsonInput.files?.[0];
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      pushHistory();
      applyOverridesObject(data);
      markDirty("JSON import applied");
    } catch (error) {
      setSaveStatus(`JSON import failed: ${error.message}`);
    } finally {
      dom.importJsonInput.value = "";
    }
  }

  function downloadText(filename, content, type) {
    const blob = new Blob([content], { type });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  async function copyText(content, userFacing = true) {
    try {
      await navigator.clipboard.writeText(content);
      if (userFacing) setSaveStatus("Copied JS to clipboard");
      return true;
    } catch (error) {
      if (userFacing) setSaveStatus(`Copy failed: ${error.message}`);
      return false;
    }
  }

  function timestamp() {
    const date = new Date();
    const pad = value => String(value).padStart(2, "0");
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`;
  }

  function openDb() {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, 1);
      request.onupgradeneeded = () => request.result.createObjectStore(DB_STORE);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  async function storeDirectoryHandle(handle) {
    try {
      const db = await openDb();
      const tx = db.transaction(DB_STORE, "readwrite");
      tx.objectStore(DB_STORE).put(handle, DB_KEY);
    } catch {
      // IndexedDB handle storage is a convenience, not required for saving.
    }
  }

  async function loadDirectoryHandle() {
    try {
      const db = await openDb();
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(DB_STORE, "readonly");
        const request = tx.objectStore(DB_STORE).get(DB_KEY);
        request.onsuccess = () => resolve(request.result || null);
        request.onerror = () => reject(request.error);
      });
    } catch {
      return null;
    }
  }

  function escapeHtml(value) {
    return String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function init() {
    if (!levels.length || !renderer) {
      document.body.innerHTML = "<main class=\"editor-shell\"><p>Geometry editor could not load levels.</p></main>";
      return;
    }
    state.levelId = levelsById.cat ? "cat" : levels[0].id;
    state.sheetId = currentLevel().sheets[0]?.id || null;
    state.selectedId = currentLevel().pieces[0]?.id || null;
    initControls();
    renderAll();
    markSaved("Editor ready");
    loadDirectoryHandle().then(handle => {
      if (handle) {
        state.folderHandle = handle;
        setSaveStatus("Saved folder connection available");
      }
    });
  }

  window.KARTON_GEOMETRY_EDITOR = {
    buildOverrideObject,
    serializeOverrides,
    parseOverrideFile,
    applyOverridesObject,
    validateAll,
    levelSnapshot,
    applySnapshot,
    getState: () => ({ ...state }),
    selectPiece,
    setMode: mode => {
      state.mode = mode;
      dom.modeSelect.value = mode;
      renderAll();
    }
  };

  init();
})();
