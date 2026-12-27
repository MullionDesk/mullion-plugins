/* Mask Editor -- the canvas (control `maskedit.canvas`, declared in controls/canvas.json).
 *
 * The layers on the shell's canvas, a sheet the size of the picture to work on (1024 x 1024 until there is one):
 * the background colour, the picture (only looked at) and the five painted layers, each of a single colour (red,
 * green, blue, white, black). Each painted layer has its pixels here, in a canvas of the sheet's size, loaded from the
 * picture the item keeps of it. A stroke paints at once into the layer picked; when it ends the layer's pixels are
 * kept as a file of the library's and handed back (`stroke`) as that layer's picture. The pictures made of the layers
 * are made whenever what they are made of changes, and handed back (`keep`): `rgb` (red, green and blue drawn
 * together), `bw` (the mask: black, the white layer, the black layer over it) and `merged` (what is shown now: the
 * layers that are not hidden, as they look here). While the background layer is shown, its colour is what `rgb` and
 * `bw` are drawn over (`bw` over black when there is none: it must be opaque). The layer picked has its painted
 * places drawn round with a dashed line (outlineOf). Only a canvas can draw them. Undo and redo are the item's
 * (ctrl+z / ctrl+y here: `keys`). Zoom: the wheel (the hand tool's slider too); move: the hand tool, the middle button or
 * ctrl + drag; a double click fits the sheet. It touches no element of the page. */
import { BW_LAYERS, COLORS, PAINTED, RGB_LAYERS, ZOOM, shownOf, viewOf } from "./layers.js";

const MARGIN = 16;
const SHEET = 1024;
// The white and the black layer are drawn over the rest a little thin, so the picture under can still be seen
// (the pictures made of them have them as they are).
const MASK_ALPHA = 0.6;

const stateOf = (surface) => {
  if (!surface.maskedit) {
    const painted = () => ({ canvas: null, src: undefined, token: 0, ready: false });
    surface.maskedit = {
      sheet: { w: SHEET, h: SHEET },
      picture: { src: undefined, bitmap: null, token: 0, ready: false },
      layers: Object.fromEntries(PAINTED.map((key) => [key, painted()])),
      doc: null,
      checker: null,
      view: { zoom: 1, x: 0, y: 0 },
      seenView: "",
      stroke: null,
      pan: null,
      pointer: null,
      seq: Object.fromEntries(PAINTED.map((key) => [key, 0])),
      // Counts what has been painted on or loaded into each layer (the dashed outline is made again when it changes).
      rev: Object.fromEntries(PAINTED.map((key) => [key, 0])),
      outline: null,
      made: { rgb: { sig: "", seq: 0 }, bw: { sig: "", seq: 0 }, merged: { sig: "", seq: 0 } },
      aspect: 0,
    };
  }
  return surface.maskedit;
};

// What the background is drawn in: white or black; "transparent" (or anything else) draws nothing.
const GROUNDS = { white: "#ffffff", black: "#000000" };
const groundOf = (name) => GROUNDS[String(name || "")] || "";

// ---- the pixels -----------------------------------------------------------------------------------------
// A painted layer's canvas, of the sheet's size (what was in it is stretched to a new size).
function canvasOf(state, key) {
  const entry = state.layers[key];
  const { w, h } = state.sheet;
  if (!entry.canvas) entry.canvas = new OffscreenCanvas(w, h);
  else if (entry.canvas.width !== w || entry.canvas.height !== h) {
    const old = entry.canvas;
    entry.canvas = new OffscreenCanvas(w, h);
    entry.canvas.getContext("2d").drawImage(old, 0, 0, w, h);
  }
  return entry.canvas;
}

// The picture the item keeps of a layer, loaded here when it changes (`src` as the item says it; "" is none).
function takeLayer(surface, key, src) {
  const state = stateOf(surface);
  const entry = key === "image" ? state.picture : state.layers[key];
  if (src === undefined || entry.src === src) return;
  entry.src = src;
  const token = (entry.token += 1);
  entry.ready = false;
  if (!src) {
    if (key === "image") {
      entry.bitmap = null;
      entry.ready = true;
      sheetFrom(state, null);
    } else {
      canvasOf(state, key).getContext("2d").clearRect(0, 0, state.sheet.w, state.sheet.h);
      state.rev[key] += 1;
      entry.ready = true;
    }
    return;
  }
  surface
    .loadImage(src)
    .then((bitmap) => {
      if (entry.token !== token) return;
      if (key === "image") {
        entry.bitmap = bitmap;
        sheetFrom(state, bitmap);
      } else {
        const { w, h } = state.sheet;
        const g = canvasOf(state, key).getContext("2d");
        g.clearRect(0, 0, w, h);
        g.drawImage(bitmap, 0, 0, w, h);
        state.rev[key] += 1;
      }
      entry.ready = true;
      surface.requestDraw();
    })
    .catch(() => {
      if (entry.token !== token) return;
      entry.ready = true;
      surface.requestDraw();
    });
}

// The sheet takes the picture's size (1024 x 1024 with none); the painted layers follow.
function sheetFrom(state, bitmap) {
  const w = bitmap ? bitmap.width : SHEET;
  const h = bitmap ? bitmap.height : SHEET;
  if (state.sheet.w === w && state.sheet.h === h) return;
  state.sheet = { w, h };
  state.doc = null;
  for (const key of PAINTED) if (state.layers[key].canvas) canvasOf(state, key);
}

// ---- the look ---------------------------------------------------------------------------------------------
// The layers that are shown drawn together on the sheet (clear where nothing is), bottom to top.
function look(surface) {
  const state = stateOf(surface);
  const { w, h } = state.sheet;
  if (!state.doc || state.doc.width !== w || state.doc.height !== h) state.doc = new OffscreenCanvas(w, h);
  const shown = shownOf(surface.params.shown);
  const g = state.doc.getContext("2d");
  g.clearRect(0, 0, w, h);
  const ground = shown.includes("background") ? groundOf(surface.params.background) : "";
  if (ground) {
    g.fillStyle = ground;
    g.fillRect(0, 0, w, h);
  }
  if (shown.includes("image") && state.picture.bitmap) g.drawImage(state.picture.bitmap, 0, 0, w, h);
  for (const key of PAINTED) {
    const layer = state.layers[key];
    if (!shown.includes(key) || !layer.canvas) continue;
    g.save();
    g.globalAlpha = BW_LAYERS.includes(key) ? MASK_ALPHA : 1;
    g.drawImage(layer.canvas, 0, 0);
    g.restore();
  }
  return state.doc;
}

const asDataUrl = (blob) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });

async function kept(surface, blob) {
  const data = await asDataUrl(blob);
  const store = surface.api && surface.api.store;
  return store && store.keepFile ? await store.keepFile(data).catch(() => data) : data;
}

// Layers drawn together, as they are (the pictures other items take), over `base` when there is one.
function together(state, keys, base) {
  const { w, h } = state.sheet;
  const out = new OffscreenCanvas(w, h);
  const g = out.getContext("2d");
  if (base) {
    g.fillStyle = base;
    g.fillRect(0, 0, w, h);
  }
  for (const key of keys) if (state.layers[key].canvas) g.drawImage(state.layers[key].canvas, 0, 0);
  return out;
}

// The pixels of a painted layer handed back as the layer's picture (the last of them only, if strokes overtake each other).
async function commit(surface, key) {
  const state = stateOf(surface);
  if (typeof surface.params.stroke !== "function") return;
  const seq = (state.seq[key] += 1);
  try {
    const address = await kept(surface, await state.layers[key].canvas.convertToBlob({ type: "image/png" }));
    if (state.seq[key] !== seq) return;
    state.layers[key].src = address;
    surface.params.stroke({ value: { layer: key, image: address } });
  } catch (error) {
    surface.setStatus(surface.t("maskedit.status.keepFailed", { error: String(error && error.message ? error.message : error) }), { error: true });
  }
}

// The pictures made of the layers, each handed back when what it is made of (the pictures the item keeps of the
// layers, which are shown, the background) is not what the last one was made of. Nothing is made before the layers
// are loaded. `empty`: there is nothing to draw, so the picture is none.
function keepLooks(surface) {
  const state = stateOf(surface);
  const p = surface.params;
  if (typeof p.keep !== "function") return;
  if (!state.picture.ready || PAINTED.some((key) => !state.layers[key].ready)) return;
  const size = [state.sheet.w, state.sheet.h];
  const shown = shownOf(p.shown);
  const make = (key, parts, empty, build) => {
    const sig = JSON.stringify([parts, size]);
    const entry = state.made[key];
    if (sig === entry.sig) return;
    entry.sig = sig;
    const seq = (entry.seq += 1);
    if (empty) {
      if (p[key]) p.keep({ value: { key, address: "" } });
      return;
    }
    build()
      .convertToBlob({ type: "image/png" })
      .then((blob) => kept(surface, blob))
      .then((address) => {
        if (entry.seq === seq) p.keep({ value: { key, address } });
      })
      .catch((error) => surface.setStatus(surface.t("maskedit.status.makeFailed", { error: String(error && error.message ? error.message : error) }), { error: true }));
  };
  const own = (keys) => keys.map((key) => p[key] || "");
  const ground = shown.includes("background") ? groundOf(p.background) : "";
  make("rgb", [own(RGB_LAYERS), ground], !own(RGB_LAYERS).some(Boolean) && !ground, () => together(state, RGB_LAYERS, ground));
  make("bw", [own(BW_LAYERS), ground], !own(BW_LAYERS).some(Boolean) && !ground, () => together(state, BW_LAYERS, ground || "#000000"));
  make("merged", [p.image || "", ground, shown, own(PAINTED)], !(p.image || own(PAINTED).some(Boolean) || ground), () => look(surface));
}

// ---- where the sheet is -------------------------------------------------------------------------------------
function viewIn(surface) {
  const state = stateOf(surface);
  const given = JSON.stringify(viewOf(surface.params.viewport));
  if (given !== state.seenView) {
    state.seenView = given;
    state.view = JSON.parse(given);
  }
  return state.view;
}
function keepView(surface) {
  const state = stateOf(surface);
  state.seenView = JSON.stringify(viewOf(state.view));
  if (typeof surface.params.setView === "function") surface.params.setView({ value: viewOf(state.view) });
}
function placeOf(surface) {
  const { w, h } = stateOf(surface).sheet;
  const { width, height } = surface.size;
  const view = viewIn(surface);
  const fit = Math.max(0.01, Math.min((width - MARGIN * 2) / w, (height - MARGIN * 2) / h));
  const scale = fit * view.zoom;
  return { w, h, scale, x: (width - w * scale) / 2 + view.x, y: (height - h * scale) / 2 + view.y };
}
const toSheet = (place, x, y) => ({ x: (x - place.x) / place.scale, y: (y - place.y) / place.scale });

function checkerOf(state, g) {
  if (!state.checker) {
    const tile = new OffscreenCanvas(16, 16);
    const c = tile.getContext("2d");
    c.fillStyle = "#ffffff";
    c.fillRect(0, 0, 16, 16);
    c.fillStyle = "#d8d8d8";
    c.fillRect(0, 0, 8, 8);
    c.fillRect(8, 8, 8, 8);
    state.checker = tile;
  }
  return g.createPattern(state.checker, "repeat");
}

// ---- painting -------------------------------------------------------------------------------------------------
// Whether the layer picked is one that is painted on (the picture and the background are not), and, then, whether it
// can be now: not while it is hidden (there would be nothing to see of it) and not with the hand.
const paintedLayer = (surface) => PAINTED.includes(surface.params.layer);
const targetOf = (surface) => {
  const p = surface.params;
  if (p.tool === "move" || !paintedLayer(surface)) return null;
  return shownOf(p.shown).includes(p.layer) ? p.layer : null;
};

function paintLine(surface, key, from, to, size) {
  const p = surface.params;
  const state = stateOf(surface);
  state.rev[key] += 1;
  const g = canvasOf(state, key).getContext("2d");
  g.save();
  g.globalCompositeOperation = p.tool === "eraser" ? "destination-out" : "source-over";
  g.strokeStyle = g.fillStyle = COLORS[key];
  g.lineWidth = size;
  g.lineCap = "round";
  g.lineJoin = "round";
  g.beginPath();
  if (from.x === to.x && from.y === to.y) g.arc(to.x, to.y, size / 2, 0, Math.PI * 2);
  else {
    g.moveTo(from.x, from.y);
    g.lineTo(to.x, to.y);
  }
  if (from.x === to.x && from.y === to.y) g.fill();
  else g.stroke();
  g.restore();
}

// ---- the dashed outline of what is painted on the layer picked ---------------------------------------------------
// The edge of the layer's painted places as the screen shows them (a pixel that is painted and has a place that is
// not painted beside it), dark and light dashes alternating along it so it reads on any picture. Made again only when
// the layer, the view or the size changes (not while a stroke or the hand is moving: the last one is kept then).
const DASH = 4;
function outlineOf(surface, place, key) {
  const state = stateOf(surface);
  const { width, height, ratio } = surface.size;
  const W = Math.max(1, Math.round(width * ratio));
  const H = Math.max(1, Math.round(height * ratio));
  const sig = [key, state.rev[key], W, H, place.x, place.y, place.scale, ratio, state.sheet.w, state.sheet.h].join();
  if (state.outline && state.outline.sig === sig) return state.outline.canvas;
  if ((state.stroke || state.pan) && state.outline && state.outline.key === key) return state.outline.canvas;
  const flat = new OffscreenCanvas(W, H);
  const fg = flat.getContext("2d", { willReadFrequently: true });
  fg.drawImage(canvasOf(state, key), place.x * ratio, place.y * ratio, place.w * place.scale * ratio, place.h * place.scale * ratio);
  const src = fg.getImageData(0, 0, W, H).data;
  const out = new ImageData(W, H);
  const dst = out.data;
  const d = Math.max(1, Math.round(ratio));
  const on = (x, y) => x >= 0 && y >= 0 && x < W && y < H && src[(y * W + x) * 4 + 3] > 127;
  const dash = DASH * d;
  for (let y = 0; y < H; y += 1) {
    for (let x = 0; x < W; x += 1) {
      if (src[(y * W + x) * 4 + 3] <= 127) continue;
      if (on(x - d, y) && on(x + d, y) && on(x, y - d) && on(x, y + d)) continue;
      const dark = Math.floor((x + y) / dash) % 2 === 0;
      const at = (y * W + x) * 4;
      dst[at] = dst[at + 1] = dst[at + 2] = dark ? 0 : 255;
      dst[at + 3] = 255;
    }
  }
  const canvas = new OffscreenCanvas(W, H);
  canvas.getContext("2d").putImageData(out, 0, 0);
  state.outline = { sig, key, canvas };
  return canvas;
}

export const canvases = {
  "maskedit.canvas": {
    draw(surface) {
      const state = stateOf(surface);
      const p = surface.params;
      takeLayer(surface, "image", String(p.image || ""));
      for (const key of PAINTED) takeLayer(surface, key, String(p[key] || ""));
      for (const key of PAINTED) canvasOf(state, key);
      const { width, height, ratio } = surface.size;
      const g = surface.canvas.getContext("2d");
      g.setTransform(ratio, 0, 0, ratio, 0, 0);
      g.clearRect(0, 0, width, height);
      // The box takes the sheet's shape.
      if (state.aspect !== state.sheet.w / state.sheet.h) {
        state.aspect = state.sheet.w / state.sheet.h;
        surface.setAspect(state.aspect);
      }
      const place = placeOf(surface);
      const sw = place.w * place.scale;
      const sh = place.h * place.scale;
      g.save();
      g.translate(place.x, place.y);
      g.fillStyle = checkerOf(state, g);
      g.fillRect(0, 0, sw, sh);
      g.restore();
      g.imageSmoothingEnabled = place.scale < 1;
      g.drawImage(look(surface), place.x, place.y, sw, sh);
      const theme = surface.theme();
      g.strokeStyle = theme.border;
      g.lineWidth = 1;
      g.strokeRect(Math.round(place.x) - 0.5, Math.round(place.y) - 0.5, Math.round(sw) + 1, Math.round(sh) + 1);
      const target = targetOf(surface);
      // What is painted on the layer picked, drawn round (not for the picture or the background, nor a hidden layer).
      if (paintedLayer(surface) && shownOf(p.shown).includes(p.layer)) {
        g.save();
        g.setTransform(1, 0, 0, 1, 0, 0);
        g.drawImage(outlineOf(surface, place, p.layer), 0, 0);
        g.restore();
      }
      // The brush, where the pointer is.
      if (state.pointer && !state.pan && target) {
        const r = Math.max(1, ((Number(p.size) || 32) * place.scale) / 2);
        for (const [color, width2] of [["rgba(0,0,0,0.7)", 3], ["rgba(255,255,255,0.9)", 1]]) {
          g.strokeStyle = color;
          g.lineWidth = width2;
          g.beginPath();
          g.arc(state.pointer.x, state.pointer.y, r, 0, Math.PI * 2);
          g.stroke();
        }
      }
      const hand = p.tool === "move";
      // A painted layer that is hidden cannot be drawn on; the picture and the background are not drawn on at all.
      surface.setCursor(state.pan ? "grabbing" : hand ? "grab" : target ? "crosshair" : paintedLayer(surface) ? "not-allowed" : "default");
      keepLooks(surface);
    },
    pointer(surface, e) {
      const state = stateOf(surface);
      const p = surface.params;
      const place = placeOf(surface);
      const at = toSheet(place, e.x, e.y);
      if (e.kind === "wheel") {
        const view = state.view;
        const zoom = Math.max(ZOOM[0], Math.min(ZOOM[1], view.zoom * Math.exp(-e.deltaY * 0.0015)));
        const scale = (place.scale / view.zoom) * zoom;
        state.view = {
          zoom,
          x: e.x - at.x * scale - (surface.size.width - place.w * scale) / 2,
          y: e.y - at.y * scale - (surface.size.height - place.h * scale) / 2,
        };
        keepView(surface);
        surface.requestDraw();
        return;
      }
      if (e.kind === "dblclick") {
        state.view = { zoom: 1, x: 0, y: 0 };
        keepView(surface);
        surface.requestDraw();
        return;
      }
      if (e.kind === "leave") {
        state.pointer = null;
        surface.requestDraw();
        return;
      }
      state.pointer = { x: e.x, y: e.y };
      if (e.kind === "down") {
        if (e.button === 1 || (e.button === 0 && (e.ctrlKey || p.tool === "move"))) state.pan = { x: e.x, y: e.y };
        else if (e.button === 0) {
          const key = targetOf(surface);
          if (key) {
            const size = Math.max(0.5, Number(p.size) || 32);
            state.stroke = { key, size, last: at };
            paintLine(surface, key, at, at, size);
          }
        }
      } else if (e.kind === "move") {
        if (state.pan) {
          state.view = { ...state.view, x: state.view.x + e.x - state.pan.x, y: state.view.y + e.y - state.pan.y };
          state.pan = { x: e.x, y: e.y };
        } else if (state.stroke) {
          paintLine(surface, state.stroke.key, state.stroke.last, at, state.stroke.size);
          state.stroke.last = at;
        }
      } else if (e.kind === "up" || e.kind === "cancel") {
        if (state.pan) {
          state.pan = null;
          keepView(surface);
        }
        if (state.stroke) {
          const { key } = state.stroke;
          state.stroke = null;
          commit(surface, key);
        }
      }
      surface.requestDraw();
    },
    // The presses `key` takes: the canvas runs in a sandbox, where the page asks before the hook can answer.
    keys: ["ctrl+z", "ctrl+shift+z", "ctrl+y", "ctrl+shift+y"],
    key(surface, e) {
      const key = String(e.key || "").toLowerCase();
      const ctrl = e.ctrlKey || e.metaKey;
      const p = surface.params;
      if (ctrl && key === "z" && !e.shiftKey && typeof p.undo === "function") return p.undo(), true;
      if (ctrl && (key === "y" || (key === "z" && e.shiftKey)) && typeof p.redo === "function") return p.redo(), true;
      return false;
    },
    detach(surface) {
      delete surface.maskedit;
    },
  },
};
