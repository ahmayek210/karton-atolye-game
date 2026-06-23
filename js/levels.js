(() => {
  "use strict";

  const SHEET_VIEWBOX = "0 0 1000 700";
  const PROJECT_VIEWBOX = "0 0 900 540";
  const DEFAULT_SCORING = { cutting: 40, glue: 20, placement: 20, press: 20 };

  const cleanNumber = value => {
    const number = Number(value || 0);
    return Number.isInteger(number) ? String(number) : number.toFixed(3).replace(/0+$/, "").replace(/\.$/, "");
  };

  const transformToString = (transform = {}) => {
    const parts = [`translate(${cleanNumber(transform.x)} ${cleanNumber(transform.y)})`];
    if (transform.rotation) parts.push(`rotate(${cleanNumber(transform.rotation)})`);
    if (transform.scale && transform.scale !== 1) parts.push(`scale(${cleanNumber(transform.scale)})`);
    return parts.join(" ");
  };

  const attrsToString = (attrs = {}) => Object.entries(attrs)
    .filter(([, value]) => value !== false && value !== null && value !== undefined)
    .map(([key, value]) => value === true ? key : `${key}="${String(value).replace(/"/g, "&quot;")}"`)
    .join(" ");

  const sheet = (id, name, index) => ({ id, name, index, viewBox: SHEET_VIEWBOX });
  const sheets = (prefix, names) => names.map((name, index) => sheet(`${prefix}-${index + 1}`, name, index));
  const detail = (d, stroke, width = 3, opacity = 0.45, dash = null) => ({ d, stroke, width, opacity, dash });
  const circleDetail = (cx, cy, r, fill, stroke, width = 3, opacity = 1) => ({ circle: { cx, cy, r }, fill, stroke, width, opacity });
  const cloneTransform = transform => ({ ...(transform || {}) });
  const finiteNumber = value => Number.isFinite(Number(value));

  function mergeTransform(base, override) {
    const next = cloneTransform(base);
    if (!override || typeof override !== "object") return next;
    ["x", "y", "scale", "rotation"].forEach(key => {
      if (finiteNumber(override[key])) next[key] = Number(override[key]);
    });
    return next;
  }

  function normalizePiece(piece) {
    const assemblyTransform = cloneTransform(piece.assemblyTransform);
    const sourceTransform = cloneTransform(piece.sourceTransform);
    return {
      ...piece,
      assemblyTransform,
      sourceTransform,
      defaultAssemblyTransform: cloneTransform(assemblyTransform),
      defaultSourceTransform: cloneTransform(sourceTransform),
      defaultZIndex: piece.zIndex
    };
  }

  function applyLayoutOverrides(level) {
    const overrides = window.KARTON_LAYOUT_OVERRIDES?.[level.id];
    if (!overrides || typeof overrides !== "object") return level;

    if (overrides.resultLayout && typeof overrides.resultLayout === "object") {
      level.resultLayout = { ...level.resultLayout, ...overrides.resultLayout };
    }

    if (overrides.pieces && typeof overrides.pieces === "object") {
      level.pieces.forEach(piece => {
        const pieceOverride = overrides.pieces[piece.id];
        if (!pieceOverride || typeof pieceOverride !== "object") return;
        piece.assemblyTransform = mergeTransform(piece.assemblyTransform, pieceOverride.assemblyTransform);
        piece.sourceTransform = mergeTransform(piece.sourceTransform, pieceOverride.sourceTransform);
        if (finiteNumber(pieceOverride.zIndex)) piece.zIndex = Number(pieceOverride.zIndex);
      });
    }
    return level;
  }

  function normalizeLevel(level) {
    const resultLayout = { ...(level.resultLayout || {}) };
    const normalized = {
      ...level,
      resultLayout,
      defaultResultLayout: { ...resultLayout },
      pieces: level.pieces.map(normalizePiece)
    };
    applyLayoutOverrides(normalized);
    normalized.pieceById = Object.fromEntries(normalized.pieces.map(piece => [piece.id, piece]));
    normalized.pieceCount = normalized.pieces.length;
    normalized.sheetCount = normalized.sheets.length;
    return normalized;
  }

  /* ------------------------------------------------------------------ */
  /* CAR — existing geometry preserved                                  */
  /* ------------------------------------------------------------------ */

  const carPieces = [
    {
      id: "bodyLeft", name: "Sol ana gövde", shortName: "Gövde", sheetId: "car-1", isBase: true,
      color: "#d39a5f", edgeColor: "#7a4b2b", thickness: { x: 7, y: 9 }, zIndex: 1, snapTolerance: 64,
      viewBox: "0 0 680 230", bounds: { x: 20, y: 0, w: 650, h: 220 }, start: { x: 56, y: 190 },
      path: "M56 190 C35 188 24 172 28 145 L37 102 C42 70 68 54 110 50 L170 22 C198 10 230 4 270 5 L420 7 C462 10 493 25 520 51 L575 58 C612 62 638 87 646 123 L656 161 C664 190 648 208 615 210 L86 210 C72 210 62 203 56 190 Z",
      sourceTransform: { x: 82, y: 92, scale: 0.98, rotation: -1 }, assemblyTransform: { x: 100, y: 248, scale: 1.03 },
      detailPaths: [detail("M138 186 C190 162 245 153 322 154 C412 155 505 164 594 183", "#8a5734", 3, 0.42, "10 9"), detail("M454 72 C494 79 526 105 542 144", "#8a5734", 3, 0.32), detail("M122 68 C99 78 84 96 80 123", "#8a5734", 3, 0.3)]
    },
    {
      id: "bodyRight", name: "Sağ gövde kaplaması", shortName: "Kaplama", sheetId: "car-1",
      color: "#c7864c", edgeColor: "#754528", thickness: { x: 5, y: 7 }, zIndex: 2, snapTolerance: 58, glueTargetCells: 18,
      viewBox: "0 0 620 170", bounds: { x: 30, y: 24, w: 580, h: 135 }, start: { x: 38, y: 126 },
      path: "M38 126 C36 101 49 82 78 77 L160 45 C190 34 222 30 270 31 L440 35 C476 37 503 50 528 78 L560 83 C580 87 594 100 599 120 L604 144 L548 153 L100 153 Z",
      sourceTransform: { x: 180, y: 416, scale: 1.05, rotation: 1 }, assemblyTransform: { x: 126, y: 297, scale: 1 },
      detailPaths: [detail("M285 50 L277 147", "#764629", 3, 0.45), detail("M305 82 L350 84", "#f0c992", 5, 0.52), detail("M86 109 C160 99 219 94 277 96", "#f0c992", 4, 0.3)]
    },
    {
      id: "roof", name: "Kavisli tavan", shortName: "Tavan", sheetId: "car-2",
      color: "#ddb073", edgeColor: "#7a4b2b", thickness: { x: 5, y: 8 }, zIndex: 5, snapTolerance: 54, glueTargetCells: 14,
      viewBox: "0 0 450 130", bounds: { x: 25, y: 8, w: 395, h: 105 }, start: { x: 25, y: 105 },
      path: "M25 105 L100 28 C126 12 154 8 190 10 L302 14 C334 16 363 34 386 62 L420 105 Z",
      sourceTransform: { x: 92, y: 86, scale: 1.03, rotation: -2 }, assemblyTransform: { x: 280, y: 180, scale: 0.82 },
      detailPaths: [detail("M103 32 C167 48 287 51 382 68", "#8c5a35", 3, 0.38, "8 8"), detail("M55 100 L392 100", "#f3cf9a", 4, 0.45)]
    },
    {
      id: "cabinWindow", name: "Ön cam ve kabin", shortName: "Kabin", sheetId: "car-2",
      color: "#9ed0ec", edgeColor: "#5f4a36", thickness: { x: 4, y: 6 }, zIndex: 6, snapTolerance: 50, glueTargetCells: 12,
      viewBox: "0 0 430 120", bounds: { x: 36, y: 11, w: 355, h: 92 }, start: { x: 36, y: 92 },
      path: "M36 92 L106 26 C126 14 151 11 186 12 L287 15 C320 18 348 37 372 67 L391 92 Z",
      sourceTransform: { x: 516, y: 93, scale: 1.02, rotation: 2 }, assemblyTransform: { x: 304, y: 198, scale: 0.78 },
      detailPaths: [detail("M196 17 L196 91", "#5f4a36", 4, 0.7), detail("M69 84 L361 84", "#eef9ff", 4, 0.48), detail("M121 30 C145 25 166 24 190 25", "#eef9ff", 5, 0.48)]
    },
    {
      id: "frontPanel", name: "Ön burun paneli", shortName: "Ön panel", sheetId: "car-2",
      color: "#e0b77f", edgeColor: "#7a4b2b", thickness: { x: 5, y: 6 }, zIndex: 4, snapTolerance: 48, glueTargetCells: 10,
      viewBox: "0 0 160 130", bounds: { x: 8, y: 12, w: 142, h: 108 }, start: { x: 12, y: 20 },
      path: "M12 20 C58 12 97 19 126 41 C146 57 149 87 134 106 C102 119 61 116 23 103 C9 86 5 50 12 20 Z",
      sourceTransform: { x: 96, y: 344, scale: 1.12, rotation: -5 }, assemblyTransform: { x: 665, y: 318, scale: 0.75 },
      detailPaths: [detail("M103 45 C119 55 126 72 123 91", "#8b5934", 3, 0.44), detail("M121 67 C132 67 139 73 140 83", "#f2d56f", 8, 0.9)]
    },
    {
      id: "rearPanel", name: "Arka panel", shortName: "Arka", sheetId: "car-2",
      color: "#bd7746", edgeColor: "#724226", thickness: { x: 5, y: 6 }, zIndex: 4, snapTolerance: 48, glueTargetCells: 10,
      viewBox: "0 0 160 140", bounds: { x: 8, y: 12, w: 140, h: 118 }, start: { x: 18, y: 28 },
      path: "M18 28 C58 11 105 12 140 30 C147 58 139 95 116 116 C75 125 38 113 16 88 C8 63 9 43 18 28 Z",
      sourceTransform: { x: 346, y: 338, scale: 1.12, rotation: 4 }, assemblyTransform: { x: 117, y: 323, scale: 0.72 },
      detailPaths: [detail("M36 42 C25 58 25 78 36 96", "#8b5934", 3, 0.45), detail("M21 72 C31 68 39 70 45 78", "#c65745", 9, 0.9)]
    },
    {
      id: "frontWheel", name: "Ön teker", shortName: "Ön teker", sheetId: "car-3",
      color: "#34312e", edgeColor: "#1f1c19", thickness: { x: 5, y: 7 }, zIndex: 7, snapTolerance: 56, glueTargetCells: 12,
      viewBox: "0 0 150 150", bounds: { x: 5, y: 5, w: 140, h: 140 }, start: { x: 75, y: 6 },
      path: "M75 6 a69 69 0 1 1 0 138 a69 69 0 1 1 0 -138 Z",
      sourceTransform: { x: 626, y: 170, scale: 1.22 }, assemblyTransform: { x: 600, y: 385, scale: 0.86 },
      detailPaths: [circleDetail(75, 75, 43, "#685f55", "#211e1b", 4), circleDetail(75, 75, 17, "#d7a364", "#7a4b2b", 4), detail("M75 33 L75 117 M33 75 L117 75 M45 45 L105 105 M105 45 L45 105", "#8c8175", 4, 0.65)]
    },
    {
      id: "rearWheel", name: "Arka teker", shortName: "Arka teker", sheetId: "car-3",
      color: "#34312e", edgeColor: "#1f1c19", thickness: { x: 5, y: 7 }, zIndex: 7, snapTolerance: 56, glueTargetCells: 12,
      viewBox: "0 0 150 150", bounds: { x: 5, y: 5, w: 140, h: 140 }, start: { x: 75, y: 6 },
      path: "M75 6 a69 69 0 1 1 0 138 a69 69 0 1 1 0 -138 Z",
      sourceTransform: { x: 190, y: 170, scale: 1.22 }, assemblyTransform: { x: 220, y: 385, scale: 0.86 },
      detailPaths: [circleDetail(75, 75, 43, "#685f55", "#211e1b", 4), circleDetail(75, 75, 17, "#d7a364", "#7a4b2b", 4), detail("M75 33 L75 117 M33 75 L117 75 M45 45 L105 105 M105 45 L45 105", "#8c8175", 4, 0.65)]
    }
  ];

  /* ------------------------------------------------------------------ */
  /* CAT — rebuilt anatomy and connected silhouette                      */
  /* ------------------------------------------------------------------ */

  const catPieces = [
    {
      id: "body", name: "Ana gövde", shortName: "Gövde", sheetId: "cat-1", isBase: true,
      color: "#d39a61", edgeColor: "#70472b", thickness: { x: 7, y: 9 }, zIndex: 2, snapTolerance: 58,
      viewBox: "0 0 340 210", bounds: { x: 18, y: 22, w: 300, h: 165 }, start: { x: 34, y: 133 },
      path: "M34 133 C28 88 53 52 101 39 C150 25 224 31 269 59 C305 81 321 116 307 145 C290 179 238 187 172 183 C111 180 55 169 39 151 C35 146 33 140 34 133 Z",
      sourceTransform: { x: 70, y: 90, scale: 1.16, rotation: -1 }, assemblyTransform: { x: 245, y: 292, scale: 1.05 },
      detailPaths: [detail("M92 151 C148 135 219 136 276 153", "#8b5a35", 3, 0.28, "9 8"), detail("M263 72 C279 88 286 103 287 124", "#f1c58d", 4, 0.32)]
    },
    {
      id: "head", name: "Baş", shortName: "Baş", sheetId: "cat-1",
      color: "#dca96d", edgeColor: "#70472b", thickness: { x: 6, y: 8 }, zIndex: 6, glueTargetCells: 13, snapTolerance: 58,
      viewBox: "0 0 220 200", bounds: { x: 25, y: 22, w: 170, h: 155 }, start: { x: 38, y: 125 },
      path: "M39 126 C29 76 55 39 102 30 C151 21 188 54 187 108 C186 153 154 177 111 176 C71 175 46 157 39 126 Z",
      sourceTransform: { x: 515, y: 90, scale: 1.24, rotation: 2 }, assemblyTransform: { x: 510, y: 230, scale: 0.98 },
      detailPaths: [detail("M77 96 h.01 M145 96 h.01", "#3b2b22", 9, 1), detail("M96 121 C105 115 116 115 125 121", "#8b5a35", 3, 0.28)]
    },
    {
      id: "leftEar", name: "Sol kulak", shortName: "Sol kulak", sheetId: "cat-2",
      color: "#c98752", edgeColor: "#70472b", thickness: { x: 4, y: 6 }, zIndex: 5, glueTargetCells: 8, snapTolerance: 44,
      viewBox: "0 0 130 140", bounds: { x: 14, y: 10, w: 103, h: 112 }, start: { x: 21, y: 112 },
      path: "M21 112 L53 17 C75 41 96 71 112 113 Z",
      sourceTransform: { x: 95, y: 90, scale: 1.25, rotation: -5 }, assemblyTransform: { x: 522, y: 176, scale: 0.82, rotation: -8 },
      detailPaths: [detail("M54 42 L67 102", "#f1c28a", 5, 0.58)]
    },
    {
      id: "rightEar", name: "Sağ kulak", shortName: "Sağ kulak", sheetId: "cat-2",
      color: "#c98752", edgeColor: "#70472b", thickness: { x: 4, y: 6 }, zIndex: 5, glueTargetCells: 8, snapTolerance: 44,
      viewBox: "0 0 130 140", bounds: { x: 15, y: 10, w: 102, h: 112 }, start: { x: 18, y: 113 },
      path: "M18 113 C41 69 64 37 91 17 L113 113 Z",
      sourceTransform: { x: 295, y: 90, scale: 1.25, rotation: 5 }, assemblyTransform: { x: 622, y: 176, scale: 0.82, rotation: 8 },
      detailPaths: [detail("M87 42 L70 102", "#f1c28a", 5, 0.58)]
    },
    {
      id: "frontLeg", name: "Ön pati", shortName: "Ön pati", sheetId: "cat-2",
      color: "#c88b58", edgeColor: "#70472b", thickness: { x: 5, y: 7 }, zIndex: 4, glueTargetCells: 8, snapTolerance: 42,
      viewBox: "0 0 112 170", bounds: { x: 18, y: 18, w: 75, h: 135 }, start: { x: 29, y: 30 },
      path: "M30 31 C54 20 82 34 82 68 L80 126 C78 148 31 151 27 130 L25 61 C24 45 25 36 30 31 Z",
      sourceTransform: { x: 535, y: 374, scale: 1.12, rotation: -2 }, assemblyTransform: { x: 484, y: 409, scale: 0.82 },
      detailPaths: [detail("M39 130 V148 M54 132 V150 M69 129 V147", "#70472b", 3, 0.55)]
    },
    {
      id: "rearLeg", name: "Arka pati", shortName: "Arka pati", sheetId: "cat-2",
      color: "#c88b58", edgeColor: "#70472b", thickness: { x: 5, y: 7 }, zIndex: 4, glueTargetCells: 8, snapTolerance: 42,
      viewBox: "0 0 130 170", bounds: { x: 18, y: 18, w: 94, h: 132 }, start: { x: 28, y: 54 },
      path: "M28 54 C53 21 94 30 101 72 L107 126 C91 151 43 150 24 126 C31 103 38 78 28 54 Z",
      sourceTransform: { x: 740, y: 372, scale: 1.08, rotation: 3 }, assemblyTransform: { x: 286, y: 407, scale: 0.84 },
      detailPaths: [detail("M49 128 V148 M68 126 V147 M87 121 V141", "#70472b", 3, 0.55)]
    },
    {
      id: "tail", name: "Kıvrık kuyruk", shortName: "Kuyruk", sheetId: "cat-3",
      color: "#bd7b4d", edgeColor: "#70472b", thickness: { x: 5, y: 7 }, zIndex: 1, glueTargetCells: 12, snapTolerance: 56,
      viewBox: "0 0 290 220", bounds: { x: 18, y: 20, w: 245, h: 175 }, start: { x: 35, y: 164 },
      path: "M35 164 C72 96 123 45 187 31 C230 22 264 43 260 81 C256 118 214 133 187 111 C171 98 174 76 192 68 C205 62 221 70 219 84 C218 94 207 99 198 94 C192 91 189 96 193 102 C204 118 231 108 235 83 C238 62 219 52 196 58 C142 72 95 117 57 190 Z",
      sourceTransform: { x: 90, y: 120, scale: 1.55, rotation: -4 }, assemblyTransform: { x: 92, y: 270, scale: 0.9, rotation: -5 },
      detailPaths: [detail("M73 151 C114 98 156 70 201 61", "#f0c28a", 4, 0.3, "10 8")]
    },
    {
      id: "muzzle", name: "Yüz paneli", shortName: "Yüz", sheetId: "cat-3",
      color: "#f0c28a", edgeColor: "#70472b", thickness: { x: 3, y: 5 }, zIndex: 8, glueTargetCells: 8, snapTolerance: 38,
      viewBox: "0 0 150 105", bounds: { x: 16, y: 15, w: 118, h: 75 }, start: { x: 19, y: 55 },
      path: "M19 55 C25 25 58 17 73 42 C88 17 122 25 130 57 C123 85 94 89 73 69 C51 89 25 82 19 55 Z",
      sourceTransform: { x: 590, y: 120, scale: 1.28, rotation: 2 }, assemblyTransform: { x: 548, y: 332, scale: 0.72 },
      detailPaths: [detail("M65 50 L73 57 L82 50 M73 57 V72", "#5c3a27", 3, 0.95), detail("M41 60 L12 54 M43 69 L14 75 M104 60 L136 54 M103 69 L134 76", "#5c3a27", 2.6, 0.8)]
    }
  ];

  /* ------------------------------------------------------------------ */
  /* HOUSE — rebuilt as a coherent perspective model                    */
  /* ------------------------------------------------------------------ */

  const housePieces = [
    {
      id: "basePlatform", name: "Bahçe tabanı", shortName: "Taban", sheetId: "house-1", isBase: true,
      color: "#9bb77c", edgeColor: "#5f6f43", thickness: { x: 8, y: 10 }, zIndex: 1, snapTolerance: 60,
      viewBox: "0 0 620 125", bounds: { x: 18, y: 15, w: 575, h: 90 }, start: { x: 35, y: 81 },
      path: "M35 81 L104 28 L522 24 L590 75 L548 104 L78 106 Z",
      sourceTransform: { x: 88, y: 510, scale: 1.28, rotation: -1 }, assemblyTransform: { x: 128, y: 426, scale: 1.05 },
      detailPaths: [detail("M111 75 C216 59 387 58 509 73", "#6c8051", 3, 0.36, "10 10"), detail("M145 88 L510 87", "#d5c58d", 4, 0.28)]
    },
    {
      id: "frontWall", name: "Ön duvar", shortName: "Ön duvar", sheetId: "house-1",
      color: "#d49a60", edgeColor: "#70472b", thickness: { x: 7, y: 9 }, zIndex: 5, glueTargetCells: 14, snapTolerance: 58,
      viewBox: "0 0 270 245", bounds: { x: 20, y: 15, w: 230, h: 210 }, start: { x: 32, y: 208 },
      path: "M32 208 L32 92 L135 25 L238 92 L238 208 Z",
      sourceTransform: { x: 78, y: 80, scale: 1.12 }, assemblyTransform: { x: 345, y: 238, scale: 1.03 },
      detailPaths: [detail("M135 26 V207", "#8a5734", 3, 0.2, "9 9"), detail("M54 107 H215", "#f0c58e", 4, 0.34)]
    },
    {
      id: "backWall", name: "Arka duvar", shortName: "Arka", sheetId: "house-1",
      color: "#b97b50", edgeColor: "#70472b", thickness: { x: 6, y: 8 }, zIndex: 2, glueTargetCells: 12, snapTolerance: 52,
      viewBox: "0 0 225 205", bounds: { x: 18, y: 15, w: 190, h: 170 }, start: { x: 28, y: 169 },
      path: "M28 169 L28 73 L112 22 L197 73 L197 169 Z",
      sourceTransform: { x: 440, y: 87, scale: 1.08, rotation: 1 }, assemblyTransform: { x: 366, y: 164, scale: 0.8 },
      detailPaths: [detail("M49 84 H176", "#e6b984", 3, 0.27)]
    },
    {
      id: "leftWall", name: "Sol yan duvar", shortName: "Sol duvar", sheetId: "house-2",
      color: "#c48754", edgeColor: "#70472b", thickness: { x: 6, y: 8 }, zIndex: 3, glueTargetCells: 10, snapTolerance: 48,
      viewBox: "0 0 190 205", bounds: { x: 18, y: 18, w: 150, h: 165 }, start: { x: 26, y: 169 },
      path: "M26 169 L26 74 L119 25 L165 55 L165 181 L73 181 Z",
      sourceTransform: { x: 82, y: 82, scale: 1.16, rotation: -1 }, assemblyTransform: { x: 254, y: 257, scale: 0.95, rotation: -2 },
      detailPaths: [detail("M48 92 L143 61 M48 122 L143 93", "#edbd86", 3, 0.25)]
    },
    {
      id: "rightWall", name: "Sağ yan duvar", shortName: "Sağ duvar", sheetId: "house-2",
      color: "#c48754", edgeColor: "#70472b", thickness: { x: 6, y: 8 }, zIndex: 4, glueTargetCells: 10, snapTolerance: 48,
      viewBox: "0 0 190 205", bounds: { x: 18, y: 18, w: 150, h: 165 }, start: { x: 24, y: 55 },
      path: "M24 55 L70 25 L164 74 L164 169 L117 181 L24 181 Z",
      sourceTransform: { x: 365, y: 82, scale: 1.16, rotation: 1 }, assemblyTransform: { x: 558, y: 257, scale: 0.95, rotation: 2 },
      detailPaths: [detail("M45 61 L141 93 M45 94 L141 124", "#edbd86", 3, 0.25)]
    },
    {
      id: "leftRoof", name: "Sol çatı paneli", shortName: "Sol çatı", sheetId: "house-2",
      color: "#b66d45", edgeColor: "#70472b", thickness: { x: 6, y: 8 }, zIndex: 7, glueTargetCells: 12, snapTolerance: 50,
      viewBox: "0 0 210 135", bounds: { x: 0, y: 0, w: 190, h: 120 }, start: { x: 4, y: 38 },
      path: "M4 38 L160 0 L188 82 L30 120 Z",
      sourceTransform: { x: 95, y: 365, scale: 1.22, rotation: -2 }, assemblyTransform: { x: 296, y: 182, scale: 1 },
      detailPaths: [detail("M36 48 L165 18 M28 78 L174 48", "#efb37d", 3, 0.32, "8 7")]
    },
    {
      id: "rightRoof", name: "Sağ çatı paneli", shortName: "Sağ çatı", sheetId: "house-2",
      color: "#9f593e", edgeColor: "#70472b", thickness: { x: 6, y: 8 }, zIndex: 8, glueTargetCells: 12, snapTolerance: 50,
      viewBox: "0 0 210 135", bounds: { x: 0, y: 0, w: 190, h: 120 }, start: { x: 4, y: 0 },
      path: "M4 0 L160 38 L188 120 L30 82 Z",
      sourceTransform: { x: 505, y: 365, scale: 1.22, rotation: 2 }, assemblyTransform: { x: 452, y: 182, scale: 1 },
      detailPaths: [detail("M27 18 L164 49 M20 47 L174 80", "#efb37d", 3, 0.32, "8 7")]
    },
    {
      id: "door", name: "Kapı", shortName: "Kapı", sheetId: "house-3",
      color: "#755039", edgeColor: "#493022", thickness: { x: 4, y: 6 }, zIndex: 9, glueTargetCells: 8, snapTolerance: 40,
      viewBox: "0 0 105 160", bounds: { x: 17, y: 15, w: 70, h: 125 }, start: { x: 22, y: 130 },
      path: "M22 130 L22 61 C23 32 81 29 83 61 L83 130 Z",
      sourceTransform: { x: 100, y: 86, scale: 1.34, rotation: -1 }, assemblyTransform: { x: 430, y: 338, scale: 0.86 },
      detailPaths: [circleDetail(68, 94, 4.5, "#e1bd76", "#493022", 2.2)]
    },
    {
      id: "windowPanel", name: "Pencere", shortName: "Pencere", sheetId: "house-3",
      color: "#9ed0ec", edgeColor: "#4b5962", thickness: { x: 4, y: 5 }, zIndex: 10, glueTargetCells: 8, snapTolerance: 38,
      viewBox: "0 0 125 115", bounds: { x: 15, y: 15, w: 92, h: 78 }, start: { x: 21, y: 57 },
      path: "M21 57 C21 32 39 19 64 19 C90 19 105 34 105 58 L105 92 L21 92 Z",
      sourceTransform: { x: 330, y: 96, scale: 1.3, rotation: 1 }, assemblyTransform: { x: 542, y: 315, scale: 0.78 },
      detailPaths: [detail("M63 22 V90 M23 58 H103", "#4b5962", 3, 0.72), detail("M31 42 C50 30 76 30 96 43", "#eef9ff", 4, 0.48)]
    },
    {
      id: "chimney", name: "Baca", shortName: "Baca", sheetId: "house-3",
      color: "#98563d", edgeColor: "#70472b", thickness: { x: 4, y: 6 }, zIndex: 11, glueTargetCells: 7, snapTolerance: 38,
      viewBox: "0 0 105 130", bounds: { x: 18, y: 15, w: 70, h: 98 }, start: { x: 24, y: 105 },
      path: "M24 105 L30 35 L76 24 L84 105 Z",
      sourceTransform: { x: 555, y: 92, scale: 1.23, rotation: -3 }, assemblyTransform: { x: 572, y: 149, scale: 0.72, rotation: -4 },
      detailPaths: [detail("M31 53 L78 44 M28 78 L81 70", "#eaa978", 3, 0.34)]
    }
  ];

  /* ------------------------------------------------------------------ */
  /* ROCKET — wider body, symmetric fins and connected engine           */
  /* ------------------------------------------------------------------ */

  const rocketPieces = [
    {
      id: "mainBody", name: "Ana roket gövdesi", shortName: "Gövde", sheetId: "rocket-1", isBase: true,
      color: "#d9a66e", edgeColor: "#68452d", thickness: { x: 7, y: 9 }, zIndex: 3, snapTolerance: 58,
      viewBox: "0 0 250 390", bounds: { x: 28, y: 18, w: 190, h: 345 }, start: { x: 54, y: 330 },
      path: "M54 330 C40 250 42 135 78 65 C93 36 109 20 125 15 C142 21 159 38 174 67 C209 136 211 251 196 330 C159 348 91 348 54 330 Z",
      sourceTransform: { x: 118, y: 66, scale: 1.25 }, assemblyTransform: { x: 326, y: 82, scale: 1.05 },
      detailPaths: [detail("M68 273 C102 287 148 287 182 273", "#8c5a35", 3, 0.36), detail("M83 103 C105 91 145 91 168 103", "#f0c58e", 4, 0.32)]
    },
    {
      id: "frontLayer", name: "Ön gövde katı", shortName: "Ön kat", sheetId: "rocket-1",
      color: "#e7bb80", edgeColor: "#68452d", thickness: { x: 5, y: 7 }, zIndex: 4, glueTargetCells: 15, snapTolerance: 52,
      viewBox: "0 0 120 285", bounds: { x: 18, y: 15, w: 86, h: 248 }, start: { x: 31, y: 239 },
      path: "M31 239 C25 178 30 95 60 22 C91 95 96 178 89 239 C72 250 48 250 31 239 Z",
      sourceTransform: { x: 470, y: 88, scale: 1.22, rotation: 2 }, assemblyTransform: { x: 394, y: 145, scale: 0.9 },
      detailPaths: [detail("M39 187 C53 194 68 194 82 187", "#8c5a35", 3, 0.32, "7 7")]
    },
    {
      id: "noseCone", name: "Burun konisi", shortName: "Burun", sheetId: "rocket-2",
      color: "#c86e4f", edgeColor: "#68452d", thickness: { x: 5, y: 7 }, zIndex: 6, glueTargetCells: 9, snapTolerance: 45,
      viewBox: "0 0 180 135", bounds: { x: 22, y: 12, w: 136, h: 100 }, start: { x: 29, y: 101 },
      path: "M29 101 C48 59 72 29 90 16 C109 30 134 61 151 101 Z",
      sourceTransform: { x: 90, y: 88, scale: 1.2 }, assemblyTransform: { x: 356, y: 48, scale: 0.9 },
      detailPaths: [detail("M48 94 C75 82 107 82 133 94", "#f0a77b", 3, 0.42)]
    },
    {
      id: "leftFin", name: "Sol kanatçık", shortName: "Sol kanat", sheetId: "rocket-2",
      color: "#c8844c", edgeColor: "#68452d", thickness: { x: 5, y: 7 }, zIndex: 2, glueTargetCells: 9, snapTolerance: 46,
      viewBox: "0 0 170 165", bounds: { x: 18, y: 20, w: 135, h: 125 }, start: { x: 24, y: 59 },
      path: "M24 59 C55 67 84 84 113 108 L150 139 L47 126 Z",
      sourceTransform: { x: 305, y: 100, scale: 1.22, rotation: -4 }, assemblyTransform: { x: 260, y: 346, scale: 0.95, rotation: -4 },
      detailPaths: [detail("M51 76 L126 126", "#efb37d", 3, 0.38)]
    },
    {
      id: "rightFin", name: "Sağ kanatçık", shortName: "Sağ kanat", sheetId: "rocket-2",
      color: "#c8844c", edgeColor: "#68452d", thickness: { x: 5, y: 7 }, zIndex: 2, glueTargetCells: 9, snapTolerance: 46,
      viewBox: "0 0 170 165", bounds: { x: 17, y: 20, w: 135, h: 125 }, start: { x: 148, y: 59 },
      path: "M148 59 C117 67 88 84 59 108 L22 139 L125 126 Z",
      sourceTransform: { x: 550, y: 100, scale: 1.22, rotation: 4 }, assemblyTransform: { x: 495, y: 346, scale: 0.95, rotation: 4 },
      detailPaths: [detail("M122 76 L47 126", "#efb37d", 3, 0.38)]
    },
    {
      id: "rearFin", name: "Arka denge kanadı", shortName: "Arka kanat", sheetId: "rocket-2",
      color: "#ae6543", edgeColor: "#68452d", thickness: { x: 5, y: 7 }, zIndex: 1, glueTargetCells: 9, snapTolerance: 42,
      viewBox: "0 0 150 120", bounds: { x: 20, y: 15, w: 110, h: 88 }, start: { x: 28, y: 94 },
      path: "M28 94 L75 19 L124 94 Z",
      sourceTransform: { x: 780, y: 115, scale: 1.2 }, assemblyTransform: { x: 374, y: 390, scale: 0.82 },
      detailPaths: [detail("M75 35 V88", "#efb37d", 3, 0.34)]
    },
    {
      id: "window", name: "Yuvarlak pencere", shortName: "Pencere", sheetId: "rocket-3",
      color: "#8cc6e8", edgeColor: "#4e5c66", thickness: { x: 4, y: 5 }, zIndex: 8, glueTargetCells: 8, snapTolerance: 40,
      viewBox: "0 0 120 120", bounds: { x: 15, y: 15, w: 90, h: 90 }, start: { x: 60, y: 15 },
      path: "M60 15 a45 45 0 1 1 0 90 a45 45 0 1 1 0 -90 Z",
      sourceTransform: { x: 105, y: 88, scale: 1.28 }, assemblyTransform: { x: 390, y: 214, scale: 0.82 },
      detailPaths: [circleDetail(60, 60, 25, "#dff5ff", "#4e5c66", 3, 0.82), detail("M48 51 C58 43 69 43 79 51", "#ffffff", 4, 0.55)]
    },
    {
      id: "engineRing", name: "Motor halkası", shortName: "Motor", sheetId: "rocket-3",
      color: "#6f5d52", edgeColor: "#3d3029", thickness: { x: 4, y: 5 }, zIndex: 7, glueTargetCells: 8, snapTolerance: 42,
      viewBox: "0 0 165 90", bounds: { x: 18, y: 14, w: 128, h: 55 }, start: { x: 27, y: 51 },
      path: "M27 51 C45 18 122 18 140 51 C111 70 56 70 27 51 Z",
      sourceTransform: { x: 320, y: 104, scale: 1.25 }, assemblyTransform: { x: 370, y: 412, scale: 0.88 },
      detailPaths: [detail("M49 49 C70 39 99 39 119 49", "#a4978d", 4, 0.64)]
    },
    {
      id: "flameLeft", name: "Sol alev", shortName: "Sol alev", sheetId: "rocket-3",
      color: "#d86e50", edgeColor: "#9b442e", thickness: { x: 3, y: 5 }, zIndex: 0, glueTargetCells: 7, snapTolerance: 36,
      viewBox: "0 0 100 145", bounds: { x: 18, y: 14, w: 62, h: 110 }, start: { x: 31, y: 19 },
      path: "M31 19 C63 57 68 96 51 124 C28 103 18 62 31 19 Z",
      sourceTransform: { x: 560, y: 92, scale: 1.2, rotation: -7 }, assemblyTransform: { x: 365, y: 441, scale: 0.78, rotation: -8 }
    },
    {
      id: "flameMid", name: "Orta alev", shortName: "Orta alev", sheetId: "rocket-3",
      color: "#f2c14f", edgeColor: "#d86e50", thickness: { x: 3, y: 5 }, zIndex: 0, glueTargetCells: 7, snapTolerance: 36,
      viewBox: "0 0 100 150", bounds: { x: 18, y: 14, w: 64, h: 115 }, start: { x: 50, y: 18 },
      path: "M50 18 C79 58 78 99 49 129 C20 99 21 58 50 18 Z",
      sourceTransform: { x: 700, y: 86, scale: 1.2 }, assemblyTransform: { x: 403, y: 430, scale: 0.8 }
    },
    {
      id: "flameRight", name: "Sağ alev", shortName: "Sağ alev", sheetId: "rocket-3",
      color: "#e78a45", edgeColor: "#9b442e", thickness: { x: 3, y: 5 }, zIndex: 0, glueTargetCells: 7, snapTolerance: 36,
      viewBox: "0 0 100 145", bounds: { x: 20, y: 14, w: 62, h: 110 }, start: { x: 69, y: 19 },
      path: "M69 19 C82 62 72 103 49 124 C32 96 37 57 69 19 Z",
      sourceTransform: { x: 830, y: 92, scale: 1.2, rotation: 7 }, assemblyTransform: { x: 446, y: 441, scale: 0.78, rotation: 8 }
    },
    {
      id: "emblem", name: "Kontrol rozeti", shortName: "Rozet", sheetId: "rocket-3",
      color: "#6aa5c8", edgeColor: "#4e5c66", thickness: { x: 3, y: 4 }, zIndex: 9, glueTargetCells: 7, snapTolerance: 34,
      viewBox: "0 0 100 86", bounds: { x: 15, y: 12, w: 70, h: 58 }, start: { x: 23, y: 53 },
      path: "M23 53 L50 15 L79 53 L50 72 Z",
      sourceTransform: { x: 142, y: 310, scale: 1.18, rotation: 4 }, assemblyTransform: { x: 403, y: 325, scale: 0.62 },
      detailPaths: [detail("M40 53 H61 M50 39 V65", "#e7f6ff", 3, 0.68)]
    }
  ];

  /* ------------------------------------------------------------------ */
  /* ROBOT — connected joints, larger head, stronger legs and feet      */
  /* ------------------------------------------------------------------ */

  const robotPieces = [
    {
      id: "torsoBase", name: "Gövde tabanı", shortName: "Gövde", sheetId: "robot-1", isBase: true,
      color: "#c78b50", edgeColor: "#70472b", thickness: { x: 7, y: 9 }, zIndex: 4, snapTolerance: 58,
      viewBox: "0 0 245 230", bounds: { x: 20, y: 18, w: 205, h: 185 }, start: { x: 31, y: 179 },
      path: "M31 179 L31 50 C31 29 48 19 72 19 L173 19 C197 19 214 31 214 52 L214 179 C214 198 198 204 176 204 L69 204 C47 204 31 198 31 179 Z",
      sourceTransform: { x: 75, y: 86, scale: 1.18 }, assemblyTransform: { x: 330, y: 250, scale: 1.0 },
      detailPaths: [detail("M52 66 H193 M52 166 H193", "#8a5734", 3, 0.28, "8 8"), detail("M122 32 V191", "#efbd84", 3, 0.18)]
    },
    {
      id: "torsoFront", name: "Ön gövde paneli", shortName: "Ön panel", sheetId: "robot-1",
      color: "#d49b60", edgeColor: "#70472b", thickness: { x: 5, y: 7 }, zIndex: 5, glueTargetCells: 12, snapTolerance: 50,
      viewBox: "0 0 190 180", bounds: { x: 18, y: 15, w: 154, h: 145 }, start: { x: 27, y: 141 },
      path: "M27 141 L27 43 C27 26 42 18 61 18 L127 18 C147 18 162 28 162 45 L162 141 C162 156 148 161 130 161 L58 161 C40 161 27 156 27 141 Z",
      sourceTransform: { x: 390, y: 92, scale: 1.17 }, assemblyTransform: { x: 356, y: 279, scale: 0.83 },
      detailPaths: [detail("M50 54 H139 M50 127 H139", "#f0c58e", 3, 0.35)]
    },
    {
      id: "head", name: "Baş", shortName: "Baş", sheetId: "robot-1",
      color: "#d3a066", edgeColor: "#70472b", thickness: { x: 6, y: 8 }, zIndex: 8, glueTargetCells: 13, snapTolerance: 56,
      viewBox: "0 0 255 175", bounds: { x: 20, y: 17, w: 215, h: 130 }, start: { x: 33, y: 122 },
      path: "M33 122 L33 50 C33 29 51 19 75 19 L180 19 C205 19 222 32 222 53 L222 122 C222 143 204 150 180 150 L75 150 C51 150 33 143 33 122 Z",
      sourceTransform: { x: 675, y: 92, scale: 1.12, rotation: 1 }, assemblyTransform: { x: 326, y: 120, scale: 0.98 },
      detailPaths: [detail("M57 122 H198", "#8a5734", 3, 0.3)]
    },
    {
      id: "faceScreen", name: "Yüz ekranı", shortName: "Ekran", sheetId: "robot-2",
      color: "#dff1ff", edgeColor: "#31506c", thickness: { x: 4, y: 5 }, zIndex: 9, glueTargetCells: 10, snapTolerance: 42,
      viewBox: "0 0 175 105", bounds: { x: 16, y: 14, w: 143, h: 76 }, start: { x: 25, y: 53 },
      path: "M25 53 C25 30 42 18 66 18 L109 18 C134 18 150 31 150 55 C150 78 133 90 109 90 L65 90 C41 90 25 77 25 53 Z",
      sourceTransform: { x: 82, y: 88, scale: 1.3 }, assemblyTransform: { x: 363, y: 165, scale: 0.84 },
      detailPaths: [detail("M60 53 h.01 M113 53 h.01 M62 68 C76 80 96 80 111 68", "#31506c", 6, 0.95)]
    },
    {
      id: "antennaStem", name: "Anten çubuğu", shortName: "Anten", sheetId: "robot-2",
      color: "#b98a58", edgeColor: "#70472b", thickness: { x: 3, y: 4 }, zIndex: 7, glueTargetCells: 5, snapTolerance: 28,
      viewBox: "0 0 80 130", bounds: { x: 30, y: 10, w: 20, h: 105 }, start: { x: 36, y: 108 },
      path: "M34 108 L34 18 L48 18 L48 108 Z",
      sourceTransform: { x: 337, y: 84, scale: 1.2, rotation: -1 }, assemblyTransform: { x: 445, y: 42, scale: 0.86 },
      detailPaths: [detail("M41 21 V105", "#f0c58e", 2, 0.45)]
    },
    {
      id: "antennaTip", name: "Anten ucu", shortName: "Uç", sheetId: "robot-2",
      color: "#d86e50", edgeColor: "#70472b", thickness: { x: 3, y: 4 }, zIndex: 10, glueTargetCells: 5, snapTolerance: 28,
      viewBox: "0 0 78 78", bounds: { x: 15, y: 14, w: 46, h: 46 }, start: { x: 38, y: 15 },
      path: "M38 15 a23 23 0 1 1 0 46 a23 23 0 1 1 0 -46 Z",
      sourceTransform: { x: 475, y: 108, scale: 1.2 }, assemblyTransform: { x: 432, y: 25, scale: 0.82 }
    },
    {
      id: "leftUpperArm", name: "Sol üst kol", shortName: "Sol üst", sheetId: "robot-2",
      color: "#c78b50", edgeColor: "#70472b", thickness: { x: 4, y: 6 }, zIndex: 2, glueTargetCells: 7, snapTolerance: 36,
      viewBox: "0 0 155 100", bounds: { x: 14, y: 16, w: 130, h: 66 }, start: { x: 21, y: 49 },
      path: "M24 50 C24 34 37 23 52 24 C62 24 70 30 75 38 L139 43 L141 68 L75 64 C68 74 55 80 42 76 C30 72 23 62 24 50 Z",
      sourceTransform: { x: 610, y: 88, scale: 1.18, rotation: -5 }, assemblyTransform: { x: 246, y: 269, scale: 0.86, rotation: -6 },
      detailPaths: [circleDetail(52, 50, 15, "#d9a76d", "#70472b", 3, 0.9), detail("M77 48 L132 52", "#efbd84", 3, 0.45)]
    },
    {
      id: "leftForearm", name: "Sol alt kol", shortName: "Sol alt", sheetId: "robot-2",
      color: "#b97a4a", edgeColor: "#70472b", thickness: { x: 4, y: 6 }, zIndex: 2, glueTargetCells: 7, snapTolerance: 36,
      viewBox: "0 0 165 105", bounds: { x: 14, y: 14, w: 140, h: 76 }, start: { x: 22, y: 50 },
      path: "M20 49 L82 33 L124 45 L151 35 L158 51 L137 62 L154 77 L143 91 L116 72 L84 64 L26 75 Z",
      sourceTransform: { x: 790, y: 84, scale: 1.1, rotation: -9 }, assemblyTransform: { x: 137, y: 303, scale: 0.8, rotation: -15 },
      detailPaths: [detail("M34 54 L83 42 L122 53", "#efbd84", 3, 0.42), detail("M128 45 L138 62 L126 72", "#70472b", 3, 0.5)]
    },
    {
      id: "rightUpperArm", name: "Sağ üst kol", shortName: "Sağ üst", sheetId: "robot-3",
      color: "#c78b50", edgeColor: "#70472b", thickness: { x: 4, y: 6 }, zIndex: 2, glueTargetCells: 7, snapTolerance: 36,
      viewBox: "0 0 155 100", bounds: { x: 14, y: 16, w: 130, h: 66 }, start: { x: 139, y: 49 },
      path: "M136 50 C136 34 123 23 108 24 C98 24 90 30 85 38 L21 43 L19 68 L85 64 C92 74 105 80 118 76 C130 72 137 62 136 50 Z",
      sourceTransform: { x: 80, y: 88, scale: 1.18, rotation: 5 }, assemblyTransform: { x: 525, y: 269, scale: 0.86, rotation: 6 },
      detailPaths: [circleDetail(108, 50, 15, "#d9a76d", "#70472b", 3, 0.9), detail("M83 48 L28 52", "#efbd84", 3, 0.45)]
    },
    {
      id: "rightForearm", name: "Sağ alt kol", shortName: "Sağ alt", sheetId: "robot-3",
      color: "#b97a4a", edgeColor: "#70472b", thickness: { x: 4, y: 6 }, zIndex: 2, glueTargetCells: 7, snapTolerance: 36,
      viewBox: "0 0 165 105", bounds: { x: 10, y: 14, w: 145, h: 76 }, start: { x: 143, y: 50 },
      path: "M145 49 L83 33 L41 45 L14 35 L7 51 L28 62 L11 77 L22 91 L49 72 L81 64 L139 75 Z",
      sourceTransform: { x: 285, y: 84, scale: 1.1, rotation: 9 }, assemblyTransform: { x: 638, y: 303, scale: 0.8, rotation: 15 },
      detailPaths: [detail("M131 54 L82 42 L43 53", "#efbd84", 3, 0.42), detail("M37 45 L27 62 L39 72", "#70472b", 3, 0.5)]
    },
    {
      id: "leftLeg", name: "Sol bacak", shortName: "Sol bacak", sheetId: "robot-3",
      color: "#b97a4a", edgeColor: "#70472b", thickness: { x: 4, y: 6 }, zIndex: 2, glueTargetCells: 8, snapTolerance: 38,
      viewBox: "0 0 105 155", bounds: { x: 18, y: 16, w: 68, h: 118 }, start: { x: 26, y: 116 },
      path: "M26 116 L30 26 L77 22 L82 116 C70 132 38 132 26 116 Z",
      sourceTransform: { x: 510, y: 84, scale: 1.22, rotation: -2 }, assemblyTransform: { x: 368, y: 418, scale: 0.88 }
    },
    {
      id: "leftFoot", name: "Sol ayak", shortName: "Sol ayak", sheetId: "robot-3",
      color: "#875538", edgeColor: "#70472b", thickness: { x: 4, y: 6 }, zIndex: 3, glueTargetCells: 7, snapTolerance: 36,
      viewBox: "0 0 145 88", bounds: { x: 16, y: 16, w: 115, h: 55 }, start: { x: 23, y: 48 },
      path: "M23 48 C39 23 89 17 124 38 C137 47 130 65 116 70 L43 72 C28 70 18 59 23 48 Z",
      sourceTransform: { x: 675, y: 110, scale: 1.22 }, assemblyTransform: { x: 335, y: 454, scale: 0.82 }
    },
    {
      id: "rightLeg", name: "Sağ bacak", shortName: "Sağ bacak", sheetId: "robot-4",
      color: "#b97a4a", edgeColor: "#70472b", thickness: { x: 4, y: 6 }, zIndex: 2, glueTargetCells: 8, snapTolerance: 38,
      viewBox: "0 0 105 155", bounds: { x: 18, y: 16, w: 68, h: 118 }, start: { x: 26, y: 116 },
      path: "M26 116 L30 26 L77 22 L82 116 C70 132 38 132 26 116 Z",
      sourceTransform: { x: 90, y: 84, scale: 1.22, rotation: 2 }, assemblyTransform: { x: 474, y: 418, scale: 0.88 }
    },
    {
      id: "rightFoot", name: "Sağ ayak", shortName: "Sağ ayak", sheetId: "robot-4",
      color: "#875538", edgeColor: "#70472b", thickness: { x: 4, y: 6 }, zIndex: 3, glueTargetCells: 7, snapTolerance: 36,
      viewBox: "0 0 145 88", bounds: { x: 16, y: 16, w: 115, h: 55 }, start: { x: 23, y: 48 },
      path: "M23 48 C39 23 89 17 124 38 C137 47 130 65 116 70 L43 72 C28 70 18 59 23 48 Z",
      sourceTransform: { x: 260, y: 110, scale: 1.22 }, assemblyTransform: { x: 442, y: 454, scale: 0.82 }
    },
    {
      id: "chestPanel", name: "Göğüs ekranı", shortName: "Göğüs", sheetId: "robot-4",
      color: "#8ec4e4", edgeColor: "#31506c", thickness: { x: 4, y: 5 }, zIndex: 10, glueTargetCells: 8, snapTolerance: 34,
      viewBox: "0 0 130 95", bounds: { x: 16, y: 14, w: 98, h: 65 }, start: { x: 24, y: 58 },
      path: "M24 58 L37 18 L103 21 L111 72 L31 78 Z",
      sourceTransform: { x: 455, y: 105, scale: 1.22, rotation: -2 }, assemblyTransform: { x: 384, y: 337, scale: 0.76 },
      detailPaths: [detail("M44 48 H94 M52 62 H84", "#31506c", 3, 0.58)]
    },
    {
      id: "buttonBadge", name: "Düğme rozeti", shortName: "Rozet", sheetId: "robot-4",
      color: "#d86e50", edgeColor: "#70472b", thickness: { x: 3, y: 4 }, zIndex: 11, glueTargetCells: 5, snapTolerance: 28,
      viewBox: "0 0 78 78", bounds: { x: 15, y: 14, w: 46, h: 46 }, start: { x: 38, y: 15 },
      path: "M38 15 a23 23 0 1 1 0 46 a23 23 0 1 1 0 -46 Z",
      sourceTransform: { x: 640, y: 120, scale: 1.2 }, assemblyTransform: { x: 476, y: 362, scale: 0.58 }
    }
  ];

  const projectLevels = [
    {
      id: "car", name: "Klasik Araba", description: "Kavisli gövde, camlar ve yuvarlak tekerlerle küçük bir klasik araba.", difficulty: "Kolay", tag: "İlk proje", projectNumber: "01", playable: true,
      viewBox: PROJECT_VIEWBOX, sceneBg: "#d9edf8", sceneGround: "#91b879", workshopClass: "workshop-car", resultClass: "result-car", scoring: { ...DEFAULT_SCORING },
      resultLayout: { widthDesktop: "min(78%, 620px)", widthMobile: "96%", bottomDesktop: "96px", bottomMobile: "156px", scale: 1, translateX: 0, translateY: 0 },
      sheets: sheets("car", ["Gövde levhası", "Kabin ve paneller", "Teker levhası"]), pieces: carPieces, basePieceId: "bodyLeft", assemblyOrder: ["bodyRight", "roof", "cabinWindow", "rearPanel", "frontPanel", "rearWheel", "frontWheel"],
      finalInteraction: { type: "drive", primaryLabel: "Sür →", secondaryLabel: "← Sür" },
      completionText: level => `${level.name} Karton Rafı'na eklendi. Tekerler aynı kesilen parçalarla dönmeye hazır.`,
      resultTitle: playerName => `${playerName}'in klasik arabası`
    },
    {
      id: "cat", name: "Karton Kedi", description: "Başı, kulakları, patileri ve gövdeye gerçekten bağlanan kıvrık kuyruğuyla karton kedi.", difficulty: "Kolay", tag: "8 parça", projectNumber: "02", playable: true,
      viewBox: PROJECT_VIEWBOX, sceneBg: "#f3dfef", sceneGround: "#c8a6c2", workshopClass: "workshop-cat", resultClass: "result-cat", scoring: { ...DEFAULT_SCORING },
      resultLayout: { widthDesktop: "min(88%, 700px)", widthMobile: "106%", bottomDesktop: "168px", bottomMobile: "190px", scale: 1, translateX: -8, translateY: 2 },
      sheets: sheets("cat", ["Gövde ve baş", "Kulaklar ve patiler", "Kuyruk ve yüz"]), pieces: catPieces, basePieceId: "body", assemblyOrder: ["tail", "rearLeg", "frontLeg", "leftEar", "rightEar", "head", "muzzle"],
      finalInteraction: { type: "cat", primaryLabel: "Kediyi sev" },
      completionText: () => "Karton kedi rafa yerleşti. Kulaklar, yüz ve kuyruk artık gövdeye düzgün bağlanıyor.",
      resultTitle: playerName => `${playerName}'in karton kedisi`
    },
    {
      id: "house", name: "Minik Ev", description: "Perspektifli duvarları, iki parçalı çatısı, kapısı ve penceresi olan küçük karton ev.", difficulty: "Orta", tag: "10 parça", projectNumber: "03", playable: true,
      viewBox: PROJECT_VIEWBOX, sceneBg: "#dcecf5", sceneGround: "#83ad73", workshopClass: "workshop-house", resultClass: "result-house", scoring: { ...DEFAULT_SCORING },
      resultLayout: { widthDesktop: "min(88%, 700px)", widthMobile: "106%", bottomDesktop: "168px", bottomMobile: "190px", scale: 1, translateX: -4, translateY: -4 },
      sheets: sheets("house", ["Taban ve ana duvarlar", "Yan duvarlar ve çatı", "Kapı, pencere ve baca"]), pieces: housePieces, basePieceId: "basePlatform", assemblyOrder: ["backWall", "leftWall", "rightWall", "frontWall", "leftRoof", "rightRoof", "door", "windowPanel", "chimney"],
      finalInteraction: { type: "house", primaryLabel: "Işıkları aç" },
      completionText: () => "Minik ev rafa eklendi. Duvarlar ve çatı artık tek bir karton maket gibi birleşiyor.",
      resultTitle: playerName => `${playerName}'in minik evi`
    },
    {
      id: "rocket", name: "Karton Roket", description: "Geniş gövdesi, simetrik kanatçıkları, penceresi ve katmanlı alevleri olan karton roket.", difficulty: "Orta", tag: "12 parça", projectNumber: "04", playable: true,
      viewBox: PROJECT_VIEWBOX, sceneBg: "#2f456d", sceneGround: "#7c769d", workshopClass: "workshop-rocket", resultClass: "result-rocket", scoring: { ...DEFAULT_SCORING },
      resultLayout: { widthDesktop: "min(78%, 640px)", widthMobile: "96%", bottomDesktop: "152px", bottomMobile: "184px", scale: 1.08, translateX: -8, translateY: -38 },
      sheets: sheets("rocket", ["Roket gövdesi", "Burun ve kanatlar", "Motor, pencere ve alevler"]), pieces: rocketPieces, basePieceId: "mainBody", assemblyOrder: ["rearFin", "leftFin", "rightFin", "frontLayer", "noseCone", "engineRing", "flameLeft", "flameMid", "flameRight", "window", "emblem"],
      finalInteraction: { type: "rocket", primaryLabel: "Fırlat" },
      completionText: () => "Karton roket rafa eklendi. Kanatlar simetrik, motor ve alevler gövdeye bağlı.",
      resultTitle: playerName => `${playerName}'in karton roketi`
    },
    {
      id: "robot", name: "Karton Robot", description: "Büyük ekranlı başı, bağlı kolları, güçlü bacakları ve kaomoji yüzü olan karton robot.", difficulty: "Zor", tag: "16 parça", projectNumber: "05", playable: true,
      viewBox: PROJECT_VIEWBOX, sceneBg: "#d8e8e5", sceneGround: "#80a6a0", workshopClass: "workshop-robot", resultClass: "result-robot", scoring: { ...DEFAULT_SCORING },
      resultLayout: { widthDesktop: "min(78%, 640px)", widthMobile: "98%", bottomDesktop: "154px", bottomMobile: "188px", scale: 1.03, translateX: -6, translateY: -20 },
      sheets: sheets("robot", ["Gövde ve baş", "Ekran, anten ve sol kol", "Sağ kol ve sol bacak", "Sağ bacak ve paneller"]), pieces: robotPieces, basePieceId: "torsoBase", assemblyOrder: ["leftUpperArm", "leftForearm", "rightUpperArm", "rightForearm", "leftLeg", "leftFoot", "rightLeg", "rightFoot", "torsoFront", "head", "faceScreen", "antennaStem", "antennaTip", "chestPanel", "buttonBadge"],
      finalInteraction: { type: "robot", primaryLabel: "Selam ver" },
      completionText: (_level, context) => `${context?.robotName || "Pico"} bu robotu oldukça akraba gibi buldu. Kollar ve bacaklar artık gövdeye bağlı.`,
      resultTitle: playerName => `${playerName}'in karton robotu`
    }
  ];

  const renderPieceDetails = piece => (piece.detailPaths || []).map((item, index) => {
    const common = { class: "piece-detail", "data-detail": index, opacity: item.opacity ?? 1 };
    if (item.circle) {
      return `<circle ${attrsToString({ ...common, cx: item.circle.cx, cy: item.circle.cy, r: item.circle.r, fill: item.fill || "none", stroke: item.stroke || "none", "stroke-width": item.width || 2, "vector-effect": "non-scaling-stroke" })}/>`;
    }
    return `<path ${attrsToString({ ...common, d: item.d, fill: "none", stroke: item.stroke || piece.edgeColor, "stroke-width": item.width || 2, "stroke-linecap": "round", "stroke-linejoin": "round", "stroke-dasharray": item.dash || null, "vector-effect": "non-scaling-stroke" })}/>`;
  }).join("");

  function renderPieceFace(level, piece, options = {}) {
    const classes = ["piece-face", options.className].filter(Boolean).join(" ");
    const thickness = options.thickness === false ? "" : `<path class="piece-thickness" d="${piece.path}" transform="translate(${piece.thickness?.x || 5} ${piece.thickness?.y || 7})" fill="${piece.edgeColor}" opacity=".48"/>`;
    return `${thickness}<path ${attrsToString({ class: classes, d: piece.path, fill: options.fill || piece.color, stroke: options.stroke || piece.edgeColor, "stroke-width": options.strokeWidth || piece.strokeWidth || 4, "stroke-linejoin": "round", "vector-effect": "non-scaling-stroke" })}/>${options.details === false ? "" : renderPieceDetails(piece)}`;
  }

  function renderPiece(level, piece, options = {}) {
    const placement = options.transform || piece.assemblyTransform;
    const classes = ["project-piece", "piece-position", `project-piece-${level.id}-${piece.id}`, options.className].filter(Boolean).join(" ");
    return `<g ${attrsToString({ class: classes, "data-piece": piece.id, transform: transformToString(placement), ...options.attrs })}>
      <g class="piece-animation">${renderPieceFace(level, piece, options)}</g>
    </g>`;
  }

  function renderProjectSvg(level, options = {}) {
    const pieceIds = options.pieceIds ? new Set(options.pieceIds) : null;
    const pieces = level.pieces.filter(piece => !pieceIds || pieceIds.has(piece.id)).sort((a, b) => a.zIndex - b.zIndex);
    const classes = ["project-svg", `project-svg-${level.id}`, options.className].filter(Boolean).join(" ");
    return `<svg class="${classes}" viewBox="${level.viewBox}" role="img" aria-label="${options.title || level.name}">
      <g class="project-settle-group">
        ${pieces.map(piece => renderPiece(level, piece, options.pieceOptions?.[piece.id] || {})).join("")}
      </g>
    </svg>`;
  }

  function renderPieceThumb(level, piece, options = {}) {
    const classes = ["piece-thumb-svg", options.className].filter(Boolean).join(" ");
    return `<svg class="${classes}" viewBox="${piece.viewBox}" aria-hidden="true"><g>${renderPieceFace(level, piece, { thickness: options.thickness !== false, strokeWidth: options.strokeWidth || piece.strokeWidth || 4 })}</g></svg>`;
  }

  const levels = projectLevels.map(normalizeLevel);
  const levelsById = Object.fromEntries(levels.map(level => [level.id, level]));

  levels.forEach(level => {
    level.art = renderProjectSvg(level, { className: "level-art-project", title: `${level.name} önizlemesi` });
  });

  window.KARTON_LEVELS = levels;
  window.KARTON_LEVELS_BY_ID = levelsById;
  window.KARTON_RENDERER = {
    sheetViewBox: SHEET_VIEWBOX,
    transformToString,
    renderPieceDetails,
    renderPieceFace,
    renderPiece,
    renderProjectSvg,
    renderPieceThumb
  };
})();
