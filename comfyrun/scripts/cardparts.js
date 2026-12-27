/* What the parts of a run item's screen (cards.js) and what a chain sees of one (surface.js) both use: the run's buttons,
 * the editor of a setting and what a template reads back. Of lib:comfyrun.cards: in the worker of the plugin whose item
 * is drawn, so what its api answers is waited for. */

import { isImage, isVideo } from "./run.js";
import { JOBS } from "./runaction.js";
import { isModelFile, kindOf, modelOptions } from "./models.js";
import { choicesFor, madeFor } from "./readiness.js";

let KIT = null;

// `t`: the words; `template`: the template functions.
export function useParts(kit) {
  KIT = kit;
}

// ---- what a window does with an item's run --------------------------------
// Press it, stop it, put away what it made. Of the item (by its id) and the api in hand, with nothing kept from drawing
// it -- the run itself is the item's action (`name`).
// Under way on the server, asked for before the page was read again: no job of this worker's, and the item's run action is
// busy all the same.
export const isBusy = async (api, itemId, name = "run") => JOBS.has(itemId) || (await api.items.actionStatus(itemId, name))?.state === "busy";

export function runControls(api, id, ctx, name = "run") {
  const { t } = KIT;
  return {
    run: () => api.items.runAction(id, name),
    async cancel(report = ctx.status) {
      const running = JOBS.get(id);
      // No job here and busy all the same: a run of before the page was read again (the server's: the shell stops it).
      if (running ? running.cancelled : !(await isBusy(api, id, name))) return;
      await api.items.cancelAction(id, name);
      report?.(t("comfyrun.run.cancelling"));
    },
    // Closing an output: the results were this runner's, so they are taken away here, whoever asked.
    clear: () => api.items.set(id, "results", []),
  };
}

// What stands in the way of the action, as the line a button says.
export function blockedLine(status) {
  const { t } = KIT;
  if (!status || status.state !== "blocked") return "";
  const message = status.message;
  return typeof message === "string" ? message : message && message.key ? t(message.key, message.args) : "";
}

// Whether a run reads a picture (or a video) back: a template with no blocks may, else only when one of its read blocks is
// one. One that does not answers in words (a text, tags).
export function readsImageOf(tpl) {
  const blocks = KIT.template.blocksOf(tpl);
  return !blocks.length || blocks.some((block) => block.direction === "read" && (isImage(block.kind) || isVideo(block.kind)));
}

// Where a result is shown from: its kept copy, else ComfyUI's own file (asked of the page, which may refuse one this page
// did not see made).
export const addressOf = async (api, one) =>
  (one && one.src) || (one && one.ref && one.ref.filename ? Promise.resolve(api.comfy.viewUrl(one.ref)).catch(() => "") : "");

// ---- the settings a template opens up --------------------------------------
// A setting's editor, built from the template's declaration of it. The value lives in the item's `settings` list; an absent
// entry means the template's default. `family`: the model the engine in use runs, which the files for it are shown first by
// (models.js).
export function settingSpec(setting, family = "") {
  const { t } = KIT;
  // The template's hint stands beside the setting's label.
  const hint = setting.hint ? { hint: t(setting.hint) } : {};
  return { ...bareSettingSpec(setting, family), ...hint };
}

/** The names an input of a model file is chosen from, as a drop-down's options. */
export const fileOptions = (names, source, family, defaults) => modelOptions(KIT.t, names, { source, family, known: madeFor(kindOf(source)), defaults });

function bareSettingSpec(setting, family) {
  const fetched = setting.options_source ? choicesFor(setting.options_source) : null;
  const listed = setting.options && setting.options.length ? setting.options : fetched;
  if (listed && listed.length) {
    // The default stays choosable even when it is not installed, so a template never silently changes what it asks for.
    const start = String(setting.default);
    const first = listed.includes(start) ? [] : [start];
    if (fetched && isModelFile(start)) {
      return { type: "enum", options: [...fileOptions(first, setting.options_source, "", [start]), ...fileOptions(listed, setting.options_source, family, [start])] };
    }
    return { type: "enum", options: [...first, ...listed].map((value) => ({ value, label: value })) };
  }
  if (setting.value_type === "boolean") return { type: "boolean" };
  // The template's own control and range, when it gave them (a strength is a slider from 0 to 2, say).
  const edit = Object.fromEntries(["control", "min", "max", "step"].filter((key) => setting[key] !== undefined).map((key) => [key, setting[key]]));
  if (setting.value_type === "integer") return { type: "number", step: 1, ...edit };
  if (setting.value_type === "number") return { type: "number", step: 0.05, ...edit };
  return { type: "string" };
}
