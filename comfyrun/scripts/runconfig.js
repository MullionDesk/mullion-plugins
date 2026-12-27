/* What a run is set up with -- worked out from the item's data, with no window.
 *
 * A run settings window used to make all of this as it was drawn: the template to run, the engine's pictures and
 * LoRAs, what the item sorts with afterwards, what stands in the way, the prompt's parts, what the item does when the
 * run is over. The run (run.js) was handed it by the body's closure, so it could only be started from a drawn
 * window. Here it is a function of what the item holds, which the run's action reads (runaction.js; wiki/untrusted-plugins.md 書けるもの;
 * wiki/run-items.md).
 *
 * Nothing here reads the page: the item's values, the item's type, the words and the template's functions come in
 * as arguments, and what it hands back is values and functions of those. No imports, as run.js has none, so it
 * is the same code in the page and in a plugin's own worker (what the page-bound functions are -- the shape of a
 * run, a value type's coercion, the readiness check -- is `src`'s to pass).
 *
 *   runSetup(src)     what a run of this item is set up with, and the env run.js's executeRun takes
 *   recordOf(...)     what a finished run writes into the run history
 *   partsLine ...     the prompt as one line, and the properties a prompt block is held in
 */

// A property of an item as the api gives it ({ properties: [{ key, value }] }).
export const valueIn = (entry, key) => entry && (entry.properties.find((one) => one.key === key) || {}).value;

// The item as an item's hooks read it: its properties by key.
export const itemLike = (entry) => ({
  id: entry.id,
  type: entry.type,
  parent: entry.parent,
  props: Object.fromEntries(entry.properties.map((one) => [one.key, one.value])),
});

// ---- the prompt ----------------------------------------------------------
// Which list holds which block's parts, and which property its text, for an item whose prompt is text.
export const propOf = (key) => (key === "negative_prompts" ? "negativeParts" : "parts");
export const textPropOf = (key) => (key === "negative_prompts" ? "negativeText" : "promptText");
// A text prompt as the slots the run reads: one sentence, said as it is written -- no weight put round it, so
// (tag:1.2) typed into it is sent as typed.
export const textSlots = (text) => (String(text || "").trim() ? [{ kind: "text", text: String(text), weight: 1 }] : []);

// The prompt parts as one line of text, exactly as the run will send them -- (tags:weight) where the weight is not
// 1, joined with commas, a sentence joined with a space. The template's formatPrompt writes the same line; the two
// are kept alike.
export function partsLine(parts) {
  let out = "";
  let last = null;
  for (const one of parts) {
    if (!one.text) continue;
    if (last) out += one.sentence || last.sentence ? " " : ", ";
    out += one.weight !== 1 ? `(${one.text}:${one.weight})` : one.text;
    last = one;
  }
  return out;
}
// What went into a run, in a line: the prompt it adds up to, or the text, or the picture's name. A history entry
// and a run preset both carry it. `parts`: the run's slots as the template writes them (kit.partsValue's answer for `run.parts`).
export const runSummary = (parts, run) =>
  partsLine(parts) || String(run.promptText || "").trim() || String(run.text || "").trim() || run.imageName || "";

// ---- what an item says of itself ------------------------------------------
// Whether an item whose answer is named groups (`groups` of its config) is set not to sort: every property `off` names
// holds what it says. `get(key)` reads one.
export const groupsOff = (groups, get) => Object.entries(groups.off || {}).length > 0 && Object.entries(groups.off).every(([key, value]) => get(key) === value);
// What the item sorts what it read with afterwards: `sorting.read(api, item)` on its type says whether it does now,
// and answers { model } (the one asked unless another is chosen) -- or nothing.
export const sortingOf = (def, api, entry) => (entry && def && def.sorting ? def.sorting.read(api, itemLike(entry)) || null : null);
// The words of one result of a kind the run kit does not know: what the item that answers in it says (its
// `output.words`: a list of words), or null.
export const wordsOf = (def, result) => {
  const words = ((def || {}).output || {}).words;
  return typeof words === "function" ? words(result) : null;
};

// ---- the setup -------------------------------------------------------------
// `src`:
//   api         what the item's hooks (`supplies`, `sorting`) and the readiness check are handed
//   itemId      the run settings item
//   app         the item's entry as the window was drawn with it, or null (an item that is no run item)
//   now()       the entry as it is now, or null (a run taken up again after a redraw reads the item as it is)
//   def         what the run kit knows of the item: { label, supplies, sorting, promptText, pictureLists, pictureListsFor,
//               output } (runlib.js)
//   get(key)    a value the item holds
//   t           the words
//   kit         { coerceTemplate, buildRun, blocksOf, blockersOf, partsValue, settingsView }: the template's functions,
//               the readiness check, the prompt parts as the template writes them, the settings a template opened up
//   pictures    { listedPicture, listedFrame }: run.js's, which read a picture and a keyframe's frame off the lists
//   history     what a finished run is kept with (see recordOf), or null
//   snapshot    ({ withImage, over }) => the run as a value (run.js's snapshotOf, bound to the item and the shape of
//               its type), or null
export function runSetup(src) {
  const { api, itemId, app, def = {}, get, t, kit, pictures, history, snapshot } = src;
  const now = src.now || (() => app);
  const supplies = def.supplies || {};
  const textMode = Boolean(def.promptText);

  const template = () => valueIn(app, "template");
  const tpl = kit.coerceTemplate(template());
  const platform = tpl.workflow.platform;
  // The settings of the template in use, the list and what the properties its rows are bound to hold (settings.js).
  const held = (main = tpl) => kit.settingsView(get("settings"), main.settings, (key) => get(key));
  // The image lists the engine in use keeps its pictures in (`pictureLists` is the lists, or a function of them for an
  // item whose engines keep them differently), read where used so that a change of engine is followed.
  const pictureLists = () => (!def.pictureLists ? [] : def.pictureListsFor ? def.pictureListsFor((name) => get(name)) : def.pictureLists);
  // The picture a slot holds: its own property's, or its place in an image list. The frame a keyframe place goes at:
  // its picture's own, or the place's property.
  const slotPicture = (key) => pictures.listedPicture(pictureLists(), (name) => get(name), key) ?? get(key);
  const slotFrame = (key) => pictures.listedFrame(pictureLists(), (name) => get(name), key) ?? get(key);

  // What the item does with what it read afterwards (its `sorting`, which names the model asked), if it does.
  const sorting = sortingOf(def, api, app);
  const readyRun = { ollama: sorting ? { model: sorting.model } : null, pictureOf: slotPicture };
  // What stops the item's own sorting: as the item is now (a run taken up again was begun with the entry it was drawn with).
  const blockers = () => {
    const current = now() || app;
    return typeof (def.sorting || {}).blockers === "function" && sortingOf(def, api, current) ? def.sorting.blockers(api, itemLike(current)) : [];
  };
  // What stands in the way of running: the template's own problems, and what the server it runs on does not have.
  const problems = (onLoad) => [...kit.blockersOf(api, [template()], held(), onLoad, readyRun), ...blockers()];

  const parts = textMode ? (key) => textSlots(get(textPropOf(key))) : (key) => get(propOf(key)) || [];
  const prepare = supplies.prepare ? (opts) => supplies.prepare(api, app, opts) : null;
  const sort = sorting
    ? (results, run) => def.sorting.run(api, itemLike(now() || app), results, run)
    : null;
  // The item's own word on a finished run first (`supplies.onFinished`: the Panorama Generator puts the panorama in its
  // stage), then the history's.
  const onFinished = async (results, current, took) => {
    if (supplies.onFinished) {
      try {
        await supplies.onFinished(api, app, results);
      } catch (error) {
        console.error("[mullion] the app's word on a finished run failed:", error);
      }
    }
    return recordOf({ now: () => now() || app, def, history, snapshot, partsValue: (slots) => kit.partsValue(api, slots), t }, results, current, took);
  };

  return {
    template,
    tpl,
    platform,
    held,
    pictureLists,
    slotPicture,
    slotFrame,
    sorting,
    readyRun,
    problems,
    textMode,
    // The env run.js's executeRun takes. `run`: { jobs, ctx } -- the runs in flight (a Map, the caller's), and
    // where the run reads and says things ({ get, set, progress, refreshAll }).
    env: (run) => ({
      api,
      itemId,
      jobs: run.jobs,
      t,
      ctx: run.ctx,
      kit,
      readyRun,
      platform,
      hooks: {
        template,
        settings: (main) => held(main),
        blockers,
        pictureOf: slotPicture,
        frameOf: slotFrame,
        parts,
        prepare,
        sort,
        onFinished,
      },
    }),
  };
}

// ---- the history -----------------------------------------------------------
// A finished run, kept in the library as a `core.run` by the run history (the service runs:history): when, which
// item, what it was set to -- the picture included -- and what came out. Whether runs are kept, and how many, is the
// shell's setting; the oldest go once there are more than that.
//
//   now()       the item's entry as it is now (null: gone, nothing is kept)
//   def         its type, for the words of a result of a kind the run kit does not know
//   history     { setting(name), keep(entry), address(result) }: the shell's settings (historyEnabled, historyMax), where
//               an entry is written, and the address a picture ComfyUI still holds is shown from
//   snapshot    as runSetup's
//   partsValue  (slots) -> the slots as the template writes them, or a promise of them: runSetup's kit.partsValue with the api given
//   t           the words of the screen (a template's name is a key of them)
// `took`: { seconds, runId, written } -- `written` the values the run set itself (the seed it drew), which the item
// may not show yet.
export async function recordOf({ now, def, history, snapshot, partsValue, t }, results, current, took) {
  const app = now();
  if (!app || !history) return;
  if ((await history.setting("historyEnabled")) === false) return;
  const max = Math.floor(Number(await history.setting("historyMax")));
  if (!(max > 0)) return;
  const run = snapshot({ withImage: true, over: (took && took.written) || {} });
  if (!run) return;
  // Kept whole: the server writes pictures out as files by their content (backend/blobs.py), so an entry costs the
  // library an address, and the same picture run ten times is one file.
  const at = new Date();
  // What came out is read off the results.
  const output = results
    .map((one) => (one.kind === "text" ? one.text : (wordsOf(def, one) || []).join(", ")))
    .filter(Boolean)
    .join(" / ");
  if (history.keep) {
    await history.keep({
      app: app.type,
      label: app.label,
      at: at.toISOString(),
      template: t((current && current.name) || ""),
      summary: runSummary(await partsValue(run.parts), run),
      output,
      run,
      // A picture ComfyUI still holds is kept with the address it is shown from until it is copied.
      results: await Promise.all(results.map(async (one) => (one && one.ref && !one.src ? { ...one, src: await history.address(one) } : one))),
      seconds: took && Number.isFinite(took.seconds) ? Math.round(took.seconds * 10) / 10 : null,
      runId: (took && took.runId) || "",
    });
  }
}
