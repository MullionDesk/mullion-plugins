/* Mask Editor -- what the item's windows read of its values, and the actions.
 *
 * Seven layers, each of its own, bottom to top: the background (a colour), the picture to work on (`image`, taken in
 * and never painted on) and five painted ones, each of a single colour that its name decides: red, green, blue,
 * white and black (`red` ... `black`: a picture painted in that colour, clear where nothing is painted). A dropdown
 * picks the layer drawn on, `shown` says which are drawn (an eye for the one picked). The tool is the brush, the
 * eraser or the hand that moves the sheet. The pictures other items take are made from them: `rgb` (the red, green and
 * blue layers drawn together), `bw` (the mask: black, the white layer over it, the black layer over that) and
 * `merged` (what is shown now, hidden layers left out). The canvas (canvas.js) draws and paints, and hands the pixels
 * back as pictures of the library's: a stroke is kept as an undo step ({ layer, before, after }) of `history`. */

import { BACKGROUNDS, BACKGROUND, LAYERS, PAINTED, PICTURE, START_SIZE, UNDO_STEPS, shownOf, viewOf } from "./layers.js";

// The canvas (control `maskedit.canvas`): a sandboxed plugin has one script, and takes its other files in.
export { canvases } from "./canvas.js";

const record = (value) => (value && typeof value === "object" && !Array.isArray(value) ? value : {});
const text = (value) => String(value ?? "");
const list = (value) => (Array.isArray(value) ? value : []);

const historyOf = (value) => ({ past: list(record(value).past), future: list(record(value).future) });

const setProp = (api, item, key, value) => {
  if (api?.items?.set) return api.items.set(item.id, key, value);
  item.props[key] = value;
  return undefined;
};

export const derived = {
  // The dropdown of the layer drawn on.
  "maskedit.layerChoices": (_api, _item, { t }) => LAYERS.map((value) => ({ value, label: t(`maskedit.layer.${value}`) })),
  // The dropdown of the background's colour.
  "maskedit.backgroundChoices": (_api, _item, { t }) => BACKGROUNDS.map((value) => ({ value, label: t(`maskedit.bg.${value}`) })),
  // The layer picked, as the switch's action takes it.
  "maskedit.layerName": (_api, item) => String(item.props.layer || ""),
  // The switch beside it: whether the layer picked is shown.
  "maskedit.shownNow": (_api, item) => shownOf(item.props.shown).includes(item.props.layer),
  // The picture layer is taken in (an input card in the bar, no tools); the background is a colour (a dropdown of it).
  "maskedit.onImage": (_api, item) => item.props.layer === PICTURE,
  "maskedit.onBackground": (_api, item) => item.props.layer === BACKGROUND,
  // The tools (the brush, the hand, the size or zoom, the reset) belong to the painted layers alone.
  "maskedit.hasTools": (_api, item) => PAINTED.includes(item.props.layer),
  "maskedit.sizeShown": (_api, item) => PAINTED.includes(item.props.layer) && item.props.tool !== "move",
  "maskedit.zoomShown": (_api, item) => PAINTED.includes(item.props.layer) && item.props.tool === "move",
  // How much the sheet is magnified (1 = the sheet fits the window), set from the slider about the window's centre.
  "maskedit.zoom": {
    read: (_api, item) => viewOf(item.props.view).zoom,
    write: (api, value, item) => {
      const view = viewOf(item.props.view);
      const zoom = viewOf({ zoom: value }).zoom;
      const by = zoom / view.zoom;
      return setProp(api, item, "view", { zoom, x: view.x * by, y: view.y * by });
    },
  },
  // The bar's undo/redo are the keys only; these say whether there is a step (the canvas asks for the keys).
  "maskedit.noUndo": (_api, item) => !historyOf(item.props.history).past.length,
  "maskedit.noRedo": (_api, item) => !historyOf(item.props.history).future.length,
};

export const actions = {
  // A stroke ended: the pixels of the layer it went on, as a picture; kept as an undo step.
  "maskedit.stroke": {
    run: (given) => {
      const { layer, image } = record(given.edit);
      if (!PAINTED.includes(layer) || typeof image !== "string" || !image) return {};
      const before = text(given[layer]);
      if (before === image) return {};
      const steps = historyOf(given.history);
      return { [layer]: image, history: { past: [...steps.past, { layer, before, after: image }].slice(-UNDO_STEPS), future: [] } };
    },
  },
  // A step back (direction -1) or forward (1).
  "maskedit.history": {
    run: ({ history, direction }) => {
      const steps = historyOf(history);
      const [from, to] = direction > 0 ? ["future", "past"] : ["past", "future"];
      const left = [...steps[from]];
      const one = record(left.pop());
      if (!PAINTED.includes(one.layer)) return { history: { ...steps, [from]: [] } };
      return { [one.layer]: text(direction > 0 ? one.after : one.before), history: { [from]: left, [to]: [...steps[to], one] } };
    },
  },
  // A picture the canvas made from the layers (it alone can draw): the one of `rgb`, `bw` or `merged` named by `key`.
  "maskedit.keep": {
    run: ({ value }) => {
      const { key, address } = record(value);
      return ["rgb", "bw", "merged"].includes(key) ? { [key]: text(address) } : {};
    },
  },
  // The layer picked put back as at the start: nothing painted (a step of the history, so it can be undone), shown,
  // and the brush's size the starting one.
  "maskedit.reset": {
    run: (given) => {
      const layer = text(given.layer);
      if (!PAINTED.includes(layer)) return {};
      const before = text(given[layer]);
      const steps = historyOf(given.history);
      const on = shownOf(given.shown);
      return {
        [layer]: "",
        size: START_SIZE,
        shown: LAYERS.filter((one) => one === layer || on.includes(one)),
        history: before ? { past: [...steps.past, { layer, before, after: "" }].slice(-UNDO_STEPS), future: [] } : steps,
      };
    },
  },
  // The switch: the layer picked is shown if it was hidden, hidden if it was shown.
  "maskedit.toggle": {
    run: ({ shown, layer }) => {
      if (!LAYERS.includes(layer)) return {};
      const on = shownOf(shown);
      return { shown: on.includes(layer) ? on.filter((one) => one !== layer) : LAYERS.filter((one) => one === layer || on.includes(one)) };
    },
  },
  // The layer named is shown (nothing changes if it was).
  "maskedit.reveal": {
    run: ({ shown, layer }) => {
      if (!LAYERS.includes(layer)) return {};
      const on = shownOf(shown);
      return on.includes(layer) ? {} : { shown: LAYERS.filter((one) => one === layer || on.includes(one)) };
    },
  },
  "maskedit.view": { run: ({ value }) => ({ view: viewOf(value) }) },
};
