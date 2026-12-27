/* The model files, as the server lists them (modules/comfy/modelfiles.py), kept here.
 *
 * Asked for the first time anything wants them, and again when asked to look again (rescan) or
 * when a file's source has been found. Everything the list window does -- searching, the filters,
 * the pages -- is done on this copy in memory; a few hundred files at most.
 *
 * A file is {id, path, name, kinds, root, size, mtime, format, family, lora, rank, dtype, params,
 * tensors, meta, error, sha256, sources, checked}: `kinds` are the ComfyUI folders that hold it
 * (one folder can be read as two kinds, clip and text_encoders), `family` the model it is made for
 * as its tensors say ("" when they do not), `sources` where its hash was found ([] when nowhere,
 * absent when not looked up yet), `later` what was published after it ({at, known, date, items: [{site, what, name, date,
 * base, other, url}], count}, absent when not checked yet; `known` is false where no site knows the file).
 */

let state = { status: "idle", error: "", note: "", files: [], byId: new Map() };
let started = false;

export const current = () => state;

async function load(api) {
  try {
    const found = await api.comfy.models();
    const files = Array.isArray(found && found.files) ? found.files : [];
    state = { status: "ready", error: "", note: String((found && found.error) || ""), files, byId: new Map(files.map((one) => [one.id, one])) };
  } catch (error) {
    state = { ...state, status: "error", error: String((error && error.message) || error) };
  }
}

/** Ask for the list once (every call after the first only reads). `api` is the permission's (comfy:models);
 * `loaded` asks for what was drawn before it arrived to be drawn again (a reader's `refresh`). */
export function ensure(api, loaded) {
  if (started || !api || !api.comfy) return state;
  started = true;
  state = { ...state, status: "loading" };
  load(api).then(() => loaded?.());
  return state;
}

/** Ask for the list again: files added, removed or looked up since. */
export async function reload(api) {
  started = true;
  if (state.status !== "ready") state = { ...state, status: "loading" };
  await load(api);
}

export const fileOf = (id) => state.byId.get(String(id ?? "")) || null;

/** What a file's source filter says: found somewhere, found nowhere, or not looked up. */
export const sourceState = (file) => (!Array.isArray(file.sources) ? "unchecked" : file.sources.length ? "found" : "none");

/** What its filter of what was published later says: some, none, not checked yet, or no site knows the file. */
export const laterState = (file) => (!file.later ? "unchecked" : file.later.items?.length ? "some" : file.later.known ? "none" : "unknown");

/**
 * Files matching a query, in the order the server gave (by folder kind, then name). The query is
 * looked for in the name, the folders, the model the file is for (as `said` names it) and the names of
 * where it was found. `off` holds, per filter (kind, family, source, later), the values left out.
 */
export function search({ query = "", off = {}, said = (family) => family }) {
  const q = String(query).trim().toLowerCase();
  const kindOff = new Set(off.kind || []);
  const familyOff = new Set(off.family || []);
  const sourceOff = new Set(off.source || []);
  const laterOff = new Set(off.later || []);
  return state.files.filter((file) => {
    const kinds = file.kinds || [];
    if (kinds.length && kinds.every((kind) => kindOff.has(kind))) return false;
    if (familyOff.has(file.family || "")) return false;
    if (sourceOff.has(sourceState(file))) return false;
    if (laterOff.has(laterState(file))) return false;
    if (!q) return true;
    const hay = [file.name, ...kinds, said(file.family || ""), ...(file.sources || []).map((one) => `${one.title} ${one.version}`)].join("\n").toLowerCase();
    return hay.includes(q);
  });
}
