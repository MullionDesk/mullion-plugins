/* The run, as the action an item has -- with no window drawn.
 *
 * An item's run used to be reached through the window that drew it: the body made the run's closure each time it was
 * drawn and left it where the action (and the preview, and a chain) could ask for it, so a run was only possible from
 * a drawn window. Here the action is the run: what it needs is what it is given (`inputs`, every property of the
 * item the run reads), what it writes is what it declares (`outputs`: the seed it drew, the results), and nothing
 * is kept beside it but the runs in flight (JOBS, one an item). An item declares its action itself (items/*.json), and the
 * action calls the run kit (runlib.js), which hands it what the run is (`def`) and the template.
 *
 *   runActionOf(spec)    { ready, run } for an item type: what stands in the way; one run
 *   useRunHost(host)     what it reads the shell through (the run kit sets its worker's, runlib.js)
 *   JOBS, isRunning      the runs in flight, by item id
 *
 * It reads the page only through the host (the template's functions, the item's type, a redraw) and the action's own
 * api -- `api.items.get` for the entry as it is now (the hooks that read what an item works out read it), `api.app.get`
 * for the history's settings, `api.runs.keep` for where a run is kept, `api.comfy.viewUrl` for a picture's address -- so
 * the same code a plugin's own worker calls with the host its own. What a run is made of (`shape`) is data of the type,
 * handed to runActionOf by the run kit.
 *
 * host:
 *   worker      true for the host a plugin's own worker holds (runlib.js): the item's entry is the one the action was given
 *   kit         { coerceTemplate, buildRun, blocksOf, blockersOf, partsValue, settingsView } (runconfig.js's `kit`)
 *   def(type)   the item's type, its property declarations
 *   pictures    { listedPicture, listedFrame }
 *   refresh()   redraw what shows the item
 */

import { executeRun, snapshotFrom } from "./run.js";
import { runSetup } from "./runconfig.js";

// Runs in flight, by item id. Beside the items rather than in them.
export const JOBS = new Map();
export const isRunning = (itemId) => JOBS.has(itemId);

let HOST = null;
export function useRunHost(host) {
  HOST = host;
}
// The type of an item as the host knows it, null where there is no host.
export const hostDef = (type) => (HOST && HOST.def(type)) || null;

// What a run item says as a run item besides its declaration (whether its prompt is text, which property holds an engine's
// LoRAs, ...): the config's, kept here by lib:comfyrun.run when it first reads it.
const DECLARED = new Map();
export const setRunDef = (type, def) => DECLARED.set(type, def);
// The run definition of an item type ({} for a type that is no run item, or none read yet).
export const runDefOf = (type) => DECLARED.get(type) || {};

// The item as an item's hooks read it ({ id, type, label, properties }), made from what the action was given.
export const entryFrom = (itemId, type, label, inputs) => ({
  id: itemId,
  type,
  label,
  properties: Object.entries(inputs).map(([key, value]) => ({ key, value })),
});

// What a finished run is kept with, as the action's api gives it. In a worker each of these answers later, which the
// run's history entry waits for (runconfig.js's recordOf).
export const historyOf = (api) => ({
  setting: (name) => api.app.get(name),
  keep: (entry) => api.runs.keep(entry),
  address: (one) => (one && one.src) || (one && one.ref && one.ref.filename ? api.comfy.viewUrl(one.ref) : ""),
});

// `type`: the item type. `shape`: { keys, docs }, the keys and lists a run of the type is made of (run.js's snapshotFrom
// takes it), or a function of the inputs that gives them. `def`: what the run is made of (runconfig.js's `def`), the run kit's.
export function runActionOf({ type, shape, def }) {
  // What a run is set up from, made of what the action was given.
  const srcOf = (inputs, { api, itemId, t }) => {
    const app = entryFrom(itemId, type, def.label ? t(def.label) : type, inputs);
    return {
      api,
      itemId,
      app,
      // A worker's read of the item answers later: what the action was given stands for it there.
      now: HOST.worker ? () => app : () => api.items.get(itemId) || null,
      def,
      get: (key) => inputs[key],
      t,
      kit: HOST.kit,
      pictures: HOST.pictures,
      history: historyOf(api),
      snapshot: (options) => snapshotFrom(() => (typeof shape === "function" ? shape(inputs) : shape), app, options),
    };
  };
  return {
    // What stands in the way: a run being stopped, else the template's problems and what the server it runs on lacks.
    ready(inputs, context) {
      if (JOBS.get(context.itemId)?.cancelled) return [context.t("comfyrun.run.cancelling")];
      return runSetup(srcOf(inputs, context)).problems(() => HOST.refresh()).slice(0, 1);
    },
    async run(inputs, context) {
      const { api, itemId, signal, status, progress, write, resumed, startedAt, runId } = context;
      const setup = runSetup(srcOf(inputs, context));
      const env = setup.env({
        jobs: JOBS,
        ctx: {
          get: (key) => inputs[key],
          // Only what the action declares it writes.
          set: (key, value) => {
            write({ [key]: value });
          },
          progress: (message, on) => progress(message, undefined, on ? { on } : {}),
          refreshAll: () => HOST.refresh(),
        },
      });
      // A run taken up again after the page was read says when it began, so what it sent stands.
      await executeRun(env, { report: (message) => status(message), signal, again: resumed ? startedAt : 0, runId, comfy: api.comfy });
    },
  };
}
