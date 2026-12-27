/* Mask Editor -- what its layers are and how its values are read: what the values and actions (scripts.js) and the
 * canvas (canvas.js) both go by. */

const record = (value) => (value && typeof value === "object" && !Array.isArray(value) ? value : {});

// The painted layers, bottom to top, and the colour each is painted in; the two that are not painted.
export const PAINTED = ["red", "green", "blue", "white", "black"];
export const COLORS = { red: "#ff0000", green: "#00ff00", blue: "#0000ff", white: "#ffffff", black: "#000000" };
export const PICTURE = "image";
export const BACKGROUND = "background";
// All of them as the dropdown lists them (and as `shown` names them).
export const LAYERS = [PICTURE, BACKGROUND, ...PAINTED];
// Which of the painted ones make which picture.
export const RGB_LAYERS = ["red", "green", "blue"];
export const BW_LAYERS = ["white", "black"];
export const UNDO_STEPS = 30;
// The brush's size at the start (what `size` is until set).
export const START_SIZE = 32;
// What can be behind everything: the background layer's colour (none: nothing is drawn, the sheet shows through).
export const BACKGROUNDS = ["white", "black", "transparent"];
export const ZOOM = [0.1, 32];
// What is shown unless said: everything but the background (a colour behind, to be switched on).
const SHOWN = LAYERS.filter((one) => one !== BACKGROUND);
// Before the layers were these, the picture, an RGB layer and a BW layer were the three that could be hidden.
const OLD = { rgb: RGB_LAYERS, bw: BW_LAYERS };

export const viewOf = (value) => {
  const v = record(value);
  const zoom = Number(v.zoom);
  return {
    zoom: Number.isFinite(zoom) ? Math.max(ZOOM[0], Math.min(ZOOM[1], zoom)) : 1,
    x: Number.isFinite(Number(v.x)) ? Number(v.x) : 0,
    y: Number.isFinite(Number(v.y)) ? Number(v.y) : 0,
  };
};
export const shownOf = (value) => {
  if (!Array.isArray(value)) return [...SHOWN];
  // The old names also meant the picture was drawn (it was always).
  const named = value.flatMap((one) => OLD[one] || [one]).concat(value.some((one) => OLD[one]) ? [PICTURE] : []);
  return LAYERS.filter((one) => named.includes(one));
};
