(() => {
  "use strict";

  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

  function touchPoint(event, pointerId = null) {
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
  }

  function svgPoint(svg, x, y) {
    const point = svg.createSVGPoint();
    point.x = x;
    point.y = y;
    return point.matrixTransform(svg.getScreenCTM().inverse());
  }

  function pathPoint(path, x, y) {
    const point = path.ownerSVGElement.createSVGPoint();
    point.x = x;
    point.y = y;
    return point.matrixTransform(path.getScreenCTM().inverse());
  }

  class CuttingEngine {
    constructor(options) {
      this.svg = options.svg;
      this.pieces = options.pieces;
      this.state = options.state;
      this.tool = options.tool || "scissors";
      this.callbacks = options.callbacks || {};
      this.abort = new AbortController();
      this.active = null;
      this.pieceData = new Map();
      this.init();
    }

    profile() {
      return this.tool === "cutter"
        ? { tolerance: 34, startTolerance: 46, maxAdvance: 56, assist: 1, back: 8, minTravel: 6, travelPerSample: 4.8, smoothing: 0.35, errorGrace: 30 }
        : { tolerance: 47, startTolerance: 60, maxAdvance: 64, assist: 1, back: 12, minTravel: 7, travelPerSample: 5.6, smoothing: 0.55, errorGrace: 38 };
    }

    init() {
      const signal = this.abort.signal;
      this.pieces.forEach(piece => {
        const progressPath = this.svg.querySelector(`[data-cut-progress="${piece.id}"]`);
        const hitPath = this.svg.querySelector(`[data-cut-hit="${piece.id}"]`);
        const group = this.svg.querySelector(`[data-sheet-piece="${piece.id}"]`);
        if (!progressPath || !hitPath || !group) return;

        const total = progressPath.getTotalLength();
        const sampleCount = Math.max(180, Math.ceil(total / 4));
        const pieceState = this.state[piece.id] || (this.state[piece.id] = {});
        const previousRatio = pieceState.complete ? 1 : (pieceState.ratio || 0);
        pieceState.sampleCount = sampleCount;
        pieceState.index = pieceState.complete ? sampleCount - 1 : Math.round(previousRatio * (sampleCount - 1));

        const data = { piece, progressPath, hitPath, group, total, sampleCount, samples: [], state: pieceState };
        this.pieceData.set(piece.id, data);
        this.applyProgress(data);
        hitPath.addEventListener("pointerdown", event => this.begin(event, piece.id), { signal });
        hitPath.addEventListener("mousedown", event => this.begin(event, piece.id, "mouse"), { signal });
        hitPath.addEventListener("touchstart", event => this.beginTouch(event, piece.id), { signal, passive: false });
      });

      this.svg.addEventListener("pointermove", event => this.move(event), { signal });
      this.svg.addEventListener("pointerup", event => this.end(event), { signal });
      this.svg.addEventListener("pointercancel", event => this.end(event), { signal });
      this.svg.addEventListener("lostpointercapture", event => this.end(event), { signal });
      document.addEventListener("mousemove", event => this.moveMouse(event), { signal });
      document.addEventListener("mouseup", event => this.endMouse(event), { signal });
      document.addEventListener("touchmove", event => this.moveTouch(event), { signal, passive: false });
      document.addEventListener("touchend", event => this.endTouch(event), { signal, passive: false });
      document.addEventListener("touchcancel", event => this.endTouch(event), { signal, passive: false });
    }

    destroy() {
      this.abort.abort();
      this.active = null;
    }

    rebuildSamples(data) {
      const matrix = data.progressPath.getScreenCTM();
      data.samples = [];
      for (let index = 0; index < data.sampleCount; index += 1) {
        const length = data.total * index / (data.sampleCount - 1);
        const local = data.progressPath.getPointAtLength(length);
        const screen = local.matrixTransform(matrix);
        data.samples.push({ index, local, screen });
      }
    }

    applyProgress(data) {
      const ratio = data.state.complete ? 1 : clamp(data.state.index / (data.sampleCount - 1), 0, 1);
      data.state.ratio = ratio;
      data.progressPath.style.strokeDasharray = data.total;
      data.progressPath.style.strokeDashoffset = data.total * (1 - ratio);
      data.group.classList.toggle("is-cut", !!data.state.complete);
    }

    begin(event, pieceId, source = "pointer") {
      if (this.active) return;
      const data = this.pieceData.get(pieceId);
      if (!data || data.state.complete) return;
      event.preventDefault();
      this.rebuildSamples(data);

      const profile = this.profile();
      const currentIndex = clamp(data.state.index || 0, 0, data.sampleCount - 1);
      const current = data.samples[currentIndex];
      const pointer = { x: event.clientX, y: event.clientY };
      const startDistance = distance(current.screen, pointer);
      if (startDistance > profile.startTolerance) {
        this.callbacks.onMissStart?.({ piece: data.piece, distance: startDistance, x: event.clientX, y: event.clientY });
        return;
      }

      const pointerId = source === "mouse" ? "mouse" : event.pointerId;
      if (source === "pointer") this.svg.setPointerCapture?.(event.pointerId);
      data.group.classList.add("is-active");
      this.active = {
        data,
        pointerId,
        source,
        lastPoint: pointer,
        smoothedPoint: pointer,
        travel: 0,
        offPathTravel: 0,
        lastErrorAt: 0,
        lastProgressAt: currentIndex
      };
      this.callbacks.onStart?.({ piece: data.piece, point: current.screen });
    }

    beginTouch(event, pieceId) {
      if (this.active) return;
      const point = touchPoint(event);
      if (!point) return;
      const data = this.pieceData.get(pieceId);
      if (!data || data.state.complete) return;
      point.preventDefault();
      this.rebuildSamples(data);

      const profile = this.profile();
      const currentIndex = clamp(data.state.index || 0, 0, data.sampleCount - 1);
      const current = data.samples[currentIndex];
      const pointer = { x: point.clientX, y: point.clientY };
      const startDistance = distance(current.screen, pointer);
      if (startDistance > profile.startTolerance) {
        this.callbacks.onMissStart?.({ piece: data.piece, distance: startDistance, x: point.clientX, y: point.clientY });
        return;
      }

      data.group.classList.add("is-active");
      this.active = {
        data,
        pointerId: point.pointerId,
        source: "touch",
        lastPoint: pointer,
        smoothedPoint: pointer,
        travel: 0,
        offPathTravel: 0,
        lastErrorAt: 0,
        lastProgressAt: currentIndex
      };
      this.callbacks.onStart?.({ piece: data.piece, point: current.screen });
    }

    move(event) {
      const pointerId = event.pointerId ?? "mouse";
      if (!this.active || pointerId !== this.active.pointerId) return;
      event.preventDefault();
      const active = this.active;
      const data = active.data;
      const profile = this.profile();
      const pointer = { x: event.clientX, y: event.clientY };
      active.smoothedPoint = {
        x: active.smoothedPoint.x * profile.smoothing + pointer.x * (1 - profile.smoothing),
        y: active.smoothedPoint.y * profile.smoothing + pointer.y * (1 - profile.smoothing)
      };
      const motion = distance(active.lastPoint, pointer);
      active.travel += motion;
      active.lastPoint = pointer;
      this.callbacks.onToolMove?.({ piece: data.piece, x: event.clientX, y: event.clientY });
      if (active.travel < profile.minTravel) return;

      const current = clamp(data.state.index || 0, 0, data.sampleCount - 1);
      const from = Math.max(0, current - profile.back);
      const to = Math.min(data.sampleCount - 1, current + profile.maxAdvance);
      let nearest = null;
      for (let index = from; index < to; index += 1) {
        const a = data.samples[index].screen;
        const b = data.samples[index + 1].screen;
        const abx = b.x - a.x;
        const aby = b.y - a.y;
        const len2 = abx * abx + aby * aby || 1;
        const t = clamp(((active.smoothedPoint.x - a.x) * abx + (active.smoothedPoint.y - a.y) * aby) / len2, 0, 1);
        const projected = { x: a.x + abx * t, y: a.y + aby * t };
        const d = distance(projected, active.smoothedPoint);
        const indexFloat = index + t;
        if (!nearest || d < nearest.distance) nearest = { index: Math.floor(indexFloat), indexFloat, distance: d, sample: projected };
      }

      if (nearest && nearest.distance <= profile.tolerance) {
        active.offPathTravel = 0;
        if (nearest.indexFloat > current + 0.15) {
          const next = Math.min(data.sampleCount - 1, Math.floor(nearest.indexFloat + profile.assist), current + profile.maxAdvance);
          if (next > current) {
            data.state.index = next;
            active.travel = 0;
            this.applyProgress(data);
            this.callbacks.onProgress?.({
              piece: data.piece,
              ratio: data.state.ratio,
              sample: data.samples[next].screen,
              x: event.clientX,
              y: event.clientY
            });
          }
        }

        if (data.state.ratio >= 0.975) this.complete(data);
        return;
      }

      active.offPathTravel += motion;
      if (active.offPathTravel < profile.errorGrace) return;
      const now = performance.now();
      if (now - active.lastErrorAt > 760) {
        active.lastErrorAt = now;
        active.offPathTravel = 0;
        this.callbacks.onError?.({ piece: data.piece, x: event.clientX, y: event.clientY });
      }
    }

    moveTouch(event) {
      if (!this.active || this.active.source !== "touch") return;
      const point = touchPoint(event, this.active.pointerId);
      if (!point) return;
      this.move(point);
    }

    moveMouse(event) {
      if (!this.active || this.active.source !== "mouse") return;
      this.move({
        clientX: event.clientX,
        clientY: event.clientY,
        pointerId: "mouse",
        preventDefault: () => event.preventDefault()
      });
    }

    complete(data) {
      if (data.state.complete) return;
      data.state.complete = true;
      data.state.index = data.sampleCount - 1;
      data.state.ratio = 1;
      this.applyProgress(data);
      data.group.classList.add("is-cut");
      data.group.classList.remove("is-active");
      this.callbacks.onComplete?.({ piece: data.piece, progressPath: data.progressPath, group: data.group });
      this.active = null;
    }

    end(event) {
      const pointerId = event.pointerId ?? "mouse";
      if (!this.active || pointerId !== this.active.pointerId) return;
      const data = this.active.data;
      if (data.state.ratio >= 0.93) {
        this.complete(data);
        return;
      }
      data.group.classList.remove("is-active");
      this.callbacks.onEnd?.({ piece: data.piece, ratio: data.state.ratio });
      this.active = null;
    }

    endMouse(event) {
      if (!this.active || this.active.source !== "mouse") return;
      this.end({
        clientX: event.clientX,
        clientY: event.clientY,
        pointerId: "mouse",
        preventDefault: () => event.preventDefault()
      });
    }

    endTouch(event) {
      if (!this.active || this.active.source !== "touch") return;
      const point = touchPoint(event, this.active.pointerId) || {
        clientX: this.active.lastPoint.x,
        clientY: this.active.lastPoint.y,
        pointerId: this.active.pointerId,
        preventDefault: () => event.preventDefault()
      };
      this.end(point);
    }
  }

  class GlueEngine {
    constructor(options) {
      this.svg = options.svg;
      this.board = options.board;
      this.bottle = options.bottle;
      this.zonePath = options.zonePath;
      this.marksLayer = options.marksLayer;
      this.piece = options.piece;
      this.state = options.state;
      this.callbacks = options.callbacks || {};
      this.abort = new AbortController();
      this.pointerId = null;
      this.dragging = false;
      this.float = null;
      this.lastDrop = null;
      this.travel = 0;
      this.readyFired = false;
      this.init();
    }

    init() {
      this.state.cells = this.state.cells || [];
      this.state.marks = this.state.marks || 0;
      this.cellSet = new Set(this.state.cells);
      this.bottle.addEventListener("pointerdown", event => this.start(event), { signal: this.abort.signal });
      this.bottle.addEventListener("mousedown", event => this.start(event, "mouse"), { signal: this.abort.signal });
      this.bottle.addEventListener("pointermove", event => this.move(event), { signal: this.abort.signal });
      this.bottle.addEventListener("pointerup", event => this.end(event), { signal: this.abort.signal });
      this.bottle.addEventListener("pointercancel", event => this.end(event), { signal: this.abort.signal });
      document.addEventListener("mousemove", event => this.moveMouse(event), { signal: this.abort.signal });
      document.addEventListener("mouseup", event => this.endMouse(event), { signal: this.abort.signal });
      this.bottle.addEventListener("touchstart", event => this.startTouch(event), { signal: this.abort.signal, passive: false });
      document.addEventListener("touchmove", event => this.moveTouch(event), { signal: this.abort.signal, passive: false });
      document.addEventListener("touchend", event => this.endTouch(event), { signal: this.abort.signal, passive: false });
      document.addEventListener("touchcancel", event => this.endTouch(event), { signal: this.abort.signal, passive: false });
    }

    destroy() {
      this.abort.abort();
      this.float?.remove();
      this.float = null;
      this.dragging = false;
    }

    start(event, source = "pointer") {
      if (this.dragging) return;
      event.preventDefault();
      this.dragging = true;
      this.pointerId = source === "mouse" ? "mouse" : event.pointerId;
      this.source = source;
      this.travel = 0;
      this.lastDrop = null;
      if (source === "pointer") this.bottle.setPointerCapture?.(event.pointerId);
      this.float = this.bottle.cloneNode(true);
      this.float.removeAttribute("id");
      this.float.classList.add("glue-bottle-float");
      document.body.appendChild(this.float);
      this.callbacks.onStart?.({ piece: this.piece });
      this.move(event);
    }

    startTouch(event) {
      if (this.dragging) return;
      const point = touchPoint(event);
      if (!point) return;
      point.preventDefault();
      this.dragging = true;
      this.pointerId = point.pointerId;
      this.source = "touch";
      this.travel = 0;
      this.lastDrop = null;
      this.float = this.bottle.cloneNode(true);
      this.float.removeAttribute("id");
      this.float.classList.add("glue-bottle-float");
      document.body.appendChild(this.float);
      this.callbacks.onStart?.({ piece: this.piece });
      this.move(point);
    }

    move(event) {
      const pointerId = event.pointerId ?? "mouse";
      if (!this.dragging || pointerId !== this.pointerId) return;
      event.preventDefault();
      if (this.float) {
        this.float.style.left = `${event.clientX - 42}px`;
        this.float.style.top = `${event.clientY - 100}px`;
      }

      const pointer = { x: event.clientX, y: event.clientY };
      if (this.lastPointer) this.travel += distance(this.lastPointer, pointer);
      this.lastPointer = pointer;
      if (this.travel < 9) return;

      const boardRect = this.board.getBoundingClientRect();
      if (event.clientX < boardRect.left || event.clientX > boardRect.right || event.clientY < boardRect.top || event.clientY > boardRect.bottom) return;

      const now = performance.now();
      if (this.lastDrop && (now - this.lastDrop.time < 42 || distance(this.lastDrop, pointer) < 9)) return;
      this.lastDrop = { ...pointer, time: now };

      const local = pathPoint(this.zonePath, event.clientX, event.clientY);
      let inside = false;
      try {
        inside = this.zonePath.isPointInFill(local);
      } catch {
        const box = this.piece.bounds;
        inside = local.x >= box.x && local.x <= box.x + box.w && local.y >= box.y && local.y <= box.y + box.h;
      }

      if (inside) {
        this.addMark(event.clientX, event.clientY, "good");
        const cell = this.cellKey(local);
        this.cellSet.add(cell);
        this.state.cells = [...this.cellSet];
        this.state.marks += 1;
        const target = this.piece.glueTargetCells || 12;
        const cellCoverage = this.cellSet.size / target;
        const markCoverage = this.state.marks / Math.max(6, target * 1.4);
        const coverage = clamp(Math.max(cellCoverage, markCoverage), 0, 1);
        this.callbacks.onCoverage?.({ piece: this.piece, coverage, cells: this.cellSet.size, marks: this.state.marks });
        if (coverage >= 0.68 && !this.readyFired) {
          this.readyFired = true;
          this.callbacks.onReady?.({ piece: this.piece, coverage });
        } else if (this.state.marks > target * 2.1 && this.state.marks % 5 === 0) {
          this.addMark(event.clientX + 8, event.clientY + 4, "excess");
          this.callbacks.onOverflow?.({ piece: this.piece, reason: "too-much" });
        }
      } else {
        this.addMark(event.clientX, event.clientY, "excess");
        this.state.outside = (this.state.outside || 0) + 1;
        if (this.state.outside % 4 === 0) this.callbacks.onOverflow?.({ piece: this.piece, reason: "outside" });
      }
    }

    end(event) {
      const pointerId = event.pointerId ?? "mouse";
      if (!this.dragging || pointerId !== this.pointerId) return;
      event.preventDefault();
      this.float?.remove();
      this.float = null;
      this.dragging = false;
      this.pointerId = null;
      this.source = null;
      this.lastPointer = null;
      const target = this.piece.glueTargetCells || 12;
      const coverage = clamp(this.cellSet.size / target, 0, 1);
      if (coverage > 0 && coverage < 0.68) this.callbacks.onNeedMore?.({ piece: this.piece, coverage });
      this.callbacks.onEnd?.({ piece: this.piece, coverage });
    }

    cellKey(local) {
      const box = this.piece.bounds;
      const x = clamp(Math.floor(((local.x - box.x) / box.w) * 7), 0, 6);
      const y = clamp(Math.floor(((local.y - box.y) / box.h) * 5), 0, 4);
      return `${x}:${y}`;
    }

    addMark(clientX, clientY, kind) {
      const point = svgPoint(this.svg, clientX, clientY);
      const circle = document.createElementNS("http://www.w3.org/2000/svg", "circle");
      circle.setAttribute("class", `glue-mark ${kind === "excess" ? "is-excess" : ""}`);
      circle.setAttribute("cx", point.x.toFixed(2));
      circle.setAttribute("cy", point.y.toFixed(2));
      circle.setAttribute("r", kind === "excess" ? "7" : "6");
      this.marksLayer.appendChild(circle);
      this.callbacks.onDrop?.({ x: point.x, y: point.y, kind, piece: this.piece });
    }

    moveTouch(event) {
      if (!this.dragging || this.source !== "touch") return;
      const point = touchPoint(event, this.pointerId);
      if (!point) return;
      this.move(point);
    }

    moveMouse(event) {
      if (!this.dragging || this.source !== "mouse") return;
      this.move({
        clientX: event.clientX,
        clientY: event.clientY,
        pointerId: "mouse",
        preventDefault: () => event.preventDefault()
      });
    }

    endMouse(event) {
      if (!this.dragging || this.source !== "mouse") return;
      this.end({
        clientX: event.clientX,
        clientY: event.clientY,
        pointerId: "mouse",
        preventDefault: () => event.preventDefault()
      });
    }

    endTouch(event) {
      if (!this.dragging || this.source !== "touch") return;
      const point = touchPoint(event, this.pointerId) || {
        clientX: this.lastPointer?.x || 0,
        clientY: this.lastPointer?.y || 0,
        pointerId: this.pointerId,
        preventDefault: () => event.preventDefault()
      };
      this.end(point);
    }
  }

  class HoldEngine {
    constructor(options) {
      this.target = options.target;
      this.duration = options.duration || 900;
      this.overDuration = options.overDuration || 1650;
      this.callbacks = options.callbacks || {};
      this.abort = new AbortController();
      this.active = false;
      this.pointerId = null;
      this.startTime = 0;
      this.raf = 0;
      this.init();
    }

    init() {
      const signal = this.abort.signal;
      this.target.addEventListener("pointerdown", event => this.start(event), { signal });
      this.target.addEventListener("pointerup", event => this.end(event), { signal });
      this.target.addEventListener("pointercancel", event => this.cancel(event), { signal });
      this.target.addEventListener("mousedown", event => this.start(event, "mouse"), { signal });
      document.addEventListener("pointerup", event => this.end(event), { signal });
      document.addEventListener("pointercancel", event => this.cancel(event), { signal });
      document.addEventListener("mouseup", event => this.end(event), { signal });
      this.target.addEventListener("touchstart", event => this.startTouch(event), { signal, passive: false });
      document.addEventListener("touchend", event => this.endTouch(event), { signal, passive: false });
      document.addEventListener("touchcancel", event => this.cancelTouch(event), { signal, passive: false });
    }

    destroy() {
      this.abort.abort();
      cancelAnimationFrame(this.raf);
    }

    start(event, source = "pointer") {
      event.preventDefault();
      if (this.active) return;
      this.active = true;
      this.pointerId = source === "mouse" ? "mouse" : event.pointerId;
      this.startTime = performance.now();
      if (source === "pointer") this.target.setPointerCapture?.(event.pointerId);
      this.callbacks.onStart?.({ event });
      this.tick();
    }

    startTouch(event) {
      event.preventDefault();
      if (this.active) return;
      this.active = true;
      this.pointerId = "touch";
      this.startTime = performance.now();
      this.callbacks.onStart?.({ event });
      this.tick();
    }

    tick() {
      if (!this.active) return;
      const elapsed = performance.now() - this.startTime;
      this.callbacks.onProgress?.({ elapsed, progress: clamp(elapsed / this.duration, 0, 1.25) });
      this.raf = requestAnimationFrame(() => this.tick());
    }

    end(event) {
      const pointerId = event.pointerId ?? "mouse";
      if (!this.active || pointerId !== this.pointerId) return;
      event.preventDefault();
      this.finish();
    }

    endTouch(event) {
      if (!this.active) return;
      event.preventDefault();
      this.finish();
    }

    finish() {
      const elapsed = performance.now() - this.startTime;
      this.active = false;
      cancelAnimationFrame(this.raf);
      if (elapsed >= this.duration) this.callbacks.onComplete?.({ elapsed, over: elapsed > this.overDuration });
      else this.callbacks.onShort?.({ elapsed });
    }

    cancel(event) {
      if (!this.active || event.pointerId !== this.pointerId) return;
      this.active = false;
      cancelAnimationFrame(this.raf);
      this.callbacks.onCancel?.({ event });
    }

    cancelTouch(event) {
      if (!this.active) return;
      this.active = false;
      cancelAnimationFrame(this.raf);
      this.callbacks.onCancel?.({ event });
    }
  }

  window.KARTON_ENGINES = { CuttingEngine, GlueEngine, HoldEngine };
})();
