/* comfyrun's own worker (the plugin is sandboxed): what it gives other plugins and the shell beside its libraries
 * (lib:comfyrun.run, lib:comfyrun.cards, which run in the workers of the plugins that take them in).
 *
 *   types        what a saved run setting shows (comfyrun.runpreset's presetPreview): the picture it made and its line
 *   conversions  a run of one item, carried where a run history entry is taken (core.record, which the Preview draws)
 *   services     run with this plugin's own rights: the caller hands data and gets data back.
 *     comfyrun:results  keep(ref)                 a ComfyUI output file copied into Mullion's own store: its address, or null.
 *                                                 The run history (core) asks it for the entries it holds only as a ComfyUI file.
 * And the Model Manager's (modelmanager.js).
 */
export { actions, derived, sources } from "./modelmanager.js";

const record = (value) => (value && typeof value === "object" && !Array.isArray(value) ? value : {});
const isVideo = (ref) => /\.(mp4|webm|mov|mkv|gif)$/i.test(String((ref && ref.filename) || ""));

// What it made, or -- before it has run -- the picture it was set up on.
async function presetPreview(value, { api, t }) {
  const one = record(value);
  const made = (Array.isArray(one.results) ? one.results : []).filter((result) => result && result.kind === "image" && result.ref && !isVideo(result.ref));
  // The copy kept here, and only without one ComfyUI's own file.
  const addresses = await Promise.all(made.map((result) => result.src || api.comfy.viewUrl(result.ref).catch(() => "")));
  const shown = addresses.filter(Boolean);
  const given = [record(one.run).image].filter((src) => typeof src === "string" && src);
  // The item's own label ("a run of that item" is what such a kind is called), "" for one that is not here.
  const kind = `comfyrun.run:${one.app}`;
  const label = one.app && api.types.label(kind) !== kind ? api.types.label(kind) : "";
  return { images: shown.length ? shown : given, text: [label, one.summary].filter(Boolean).join(" · ") || t("comfyrun.vtype.runpreset") };
}

export const types = { "comfyrun.runpreset": { presetPreview } };

export const conversions = {
  "comfyrun.run:*>core.record": (value) => ({ id: "", name: "", value: record(value) }),
};

export const services = {
  "comfyrun:results": {
    keep: async (ref, { api }) => (ref && typeof ref === "object" ? (await api.comfy.keep(ref).catch(() => null)) || null : null),
  },
};
