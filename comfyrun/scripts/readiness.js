/* Readiness -- whether this item can actually run here.
 *
 * A template says what to run. Whether the machine it is pointed at can run
 * it is a different question, and one the template cannot answer: the graph
 * names nodes that may not be installed and models that may not be on disk.
 * Promptmanager never had to ask, because whoever ran a workflow was
 * whoever built it. An item that ships its workflow does have to ask.
 *
 * Two questions, and they are not the same:
 *
 *   a node the graph names is missing   the run will fail, and there is
 *                                       nothing in the item to fix it
 *   a model file it names is missing    the run will fail, but there is a
 *                                       setting or a LoRA to change, and a
 *                                       page to get the file from
 *
 * Both stop the run, which ComfyUI would refuse; the second is also said with
 * what to do about it (`missing`, drawn by cards.js). A choice that is no file
 * (a way of computing) is a warning and does not: some nodes take one they do
 * not list. Where ComfyUI gives no choices nothing is known, and nothing is
 * stopped. Both are shown in one place -- with the template's own
 * problems, which to the person asking "does this work" are one question --
 * by the run settings' server row.
 *
 * What the server answers is cached here rather than in an item: it is the
 * server's state, not the item's, and two items on one ComfyUI should not ask
 * twice. Nothing is saved -- what is installed changes, and a layout that
 * remembered otherwise would be wrong tomorrow.
 */

import { isModelFile, kindOf } from "./models.js";
import { isPicture, unwire } from "./run.js";
import { idOf, isShown } from "./settings.js";

// The servers, as last answered. `names` is ComfyUI's class_types and
// `models` Ollama's; null while unasked.
const ENV = {
  comfyui: { state: "unknown", url: "", version: "", names: null, error: "" },
  ollama: { state: "unknown", url: "", models: null, error: "" },
};

// Choices for a node input -- the models a loader can load -- by
// "class_type::input_key": the list once it has arrived, "pending" while it
// is on its way, "failed" if it could not be had.
const CHOICES = new Map();

// The inputs that did not list what was asked for, to be asked anew (`forgetMissing`): when each was asked last.
const REFUSED = new Map();
const FRESH = new Set();

// Which model each file of a kind of folder is for, as the server read it off the files, by kind: { name: { family,
// lora } }, or "pending". It is only shown, so nothing waits for it. What is asked anew (`forgetOlder`: ComfyUI started
// since, files added) is shown as it was until the answer is there.
const MADE_FOR = new Map();
const OLD = new Set();
export const madeFor = (kind) => (typeof MADE_FOR.get(kind) === "object" ? MADE_FOR.get(kind) : null);
export function wantMadeFor(api, kinds, onLoad) {
  const todo = [...new Set(kinds)].filter((kind) => kind && (!MADE_FOR.has(kind) || OLD.has(kind)));
  if (!todo.length) return;
  for (const kind of todo) {
    OLD.delete(kind);
    if (!MADE_FOR.has(kind)) MADE_FOR.set(kind, "pending");
  }
  Promise.resolve(api.comfy.modelsFor(todo))
    .then((answer) => todo.forEach((kind) => MADE_FOR.set(kind, (answer && answer[kind]) || {})))
    // Not known, then: every file is one nothing is known of.
    .catch(() => todo.forEach((kind) => madeFor(kind) || MADE_FOR.set(kind, {})))
    .finally(onLoad);
}

const sourceKey = (source) => `${source.class_type}::${source.input_key}`;

// What is being asked of the servers now: lib:comfyrun.run in a worker waits for it before it answers (`loading`).
const PENDING = new Set();
function track(asked) {
  const one = asked.catch(() => {}).then(() => PENDING.delete(one));
  PENDING.add(one);
}
/** A promise of what is being asked now, or null where nothing is. */
export const loading = () => (PENDING.size ? Promise.all([...PENDING]) : null);

/** The answers older than `age` ms are asked again the next time they are wanted (no "check again" button where the
 * cache is a worker's). The server's own kept answers still stand. */
export function forgetOlder(age) {
  let forgot = false;
  for (const env of Object.values(ENV)) {
    if (env.state === "unknown" || env.state === "checking" || Date.now() - env.at < age) continue;
    Object.assign(env, { state: "unknown", names: null, models: null, error: "" });
    forgot = true;
  }
  if (forgot) {
    CHOICES.clear();
    for (const [kind, known] of MADE_FOR) if (known !== "pending") OLD.add(kind);
  }
  return forgot;
}

/** The inputs that did not list a file it was asked for are asked anew, past what the server kept: a file put there since
 * shows. At most every `age` ms each. Says whether there was any. */
export function forgetMissing(age) {
  let forgot = false;
  for (const [key, at] of REFUSED) {
    if (Date.now() - at < age) continue;
    REFUSED.set(key, Date.now());
    CHOICES.delete(key);
    FRESH.add(key);
    forgot = true;
  }
  return forgot;
}

// After "check again" the server's kept answers are not believed for a moment (a model file added since shows).
let freshUntil = 0;

// The list for a source, or null while there is none to draw on. "failed"
// and an empty list both read as null: an input ComfyUI lists no choices
// for is not a choice, and neither is one it would not talk about.
export function choicesFor(source) {
  const found = source ? CHOICES.get(sourceKey(source)) : null;
  return Array.isArray(found) && found.length ? found : null;
}

// The inputs ComfyUI says are a choice, and has nothing to choose from: a folder with no model in it.
const EMPTY = new Set();
// The files an input has: its choices, none where it says there is none, or null where it says nothing of it.
const filesFor = (source) => choicesFor(source) || (EMPTY.has(sourceKey(source)) ? [] : null);

// Ask for the ones not asked for yet. `onLoad` is called as each lands,
// because a body cannot wait for them.
export function wantChoices(api, sources, onLoad) {
  for (const source of sources) {
    if (!source || !source.class_type || !source.input_key) continue;
    const key = sourceKey(source);
    if (CHOICES.has(key)) continue;
    CHOICES.set(key, "pending");
    track(api.comfy
      .options(source.class_type, source.input_key, { fresh: FRESH.delete(key) || Date.now() < freshUntil })
      .then((answer) => {
        EMPTY[answer.listed && !answer.choices.length ? "add" : "delete"](key);
        CHOICES.set(key, answer.choices);
      })
      .catch(() => CHOICES.set(key, "failed"))
      .finally(onLoad));
  }
}

// Ask the server what it is and what it has. Once per page, unless
// something asks again.
function wantEnvironment(api, platform, onLoad) {
  const env = ENV[platform];
  if (!env || env.state !== "unknown") return;
  env.state = "checking";
  env.at = Date.now();
  env.error = "";
  if (platform === "ollama") {
    track(api.ollama
      .status()
      .then((info) => Object.assign(env, { state: "up", url: info.url, models: info.models || [] }))
      .catch((error) => Object.assign(env, { state: "down", error: error.message || String(error) }))
      .finally(onLoad));
    return;
  }
  track(api.comfy
    .status()
    .then((info) => {
      Object.assign(env, { state: "up", url: info.url, version: info.version || "" });
      // The node list is the slow half -- /object_info on a loaded install
      // -- so it is asked for only once the server has said it is there,
      // and the element says it is connected before it says it can run.
      //
      // Its own failure is not the server's: a ComfyUI that answers but
      // will not list its nodes is still there to run on, so the node check
      // is the only thing given up. "failed" rather than an empty list --
      // an empty list would read as "it has no nodes" and condemn the graph
      // for a question that was never answered.
      const fresh = Boolean(env.fresh);
      env.fresh = false;
      return api.comfy
        .nodes({ fresh })
        .then((answer) => {
          env.names = answer.names || [];
        })
        .catch(() => {
          env.names = "failed";
        });
    })
    .catch((error) => Object.assign(env, { state: "down", error: error.message || String(error) }))
    .finally(onLoad));
}

// Ask everything again: the server, and every choice list drawn from it.
// What the refresh button does.
export function invalidate(platform) {
  const env = ENV[platform];
  // `fresh`: the next ask for the node list goes past what the server kept.
  if (env) Object.assign(env, { state: "unknown", names: null, models: null, error: "", fresh: true });
  CHOICES.clear();
  MADE_FOR.clear();
  freshUntil = Date.now() + 5000;
}

// The nodes that take part in a run: those its answers are read from, and what feeds them, once the optional pictures left
// empty are taken out as the run takes them out (run.js, `unwire`). ComfyUI asks nothing of the others, so a model only they
// load need not be there. Null (every node) where it is not known which pictures there are.
function nodesInUse(tpl, pictureOf) {
  if (!pictureOf) return null;
  const graph = structuredClone(tpl.workflow.graph || {});
  const reads = [];
  for (const block of Object.values(tpl.blocks)) {
    const to = block.to || {};
    if (block.direction === "read") reads.push(...Object.values(to).map((pair) => pair && String(pair.node_id)));
    else if (isPicture(block.kind) && block.optional && block.prop && Object.values(to).some(Boolean) && !pictureOf(block.prop)) {
      unwire(graph, to.image ? { image: to.image } : to);
    }
  }
  const used = new Set();
  const next = reads.filter((id) => id && graph[id]);
  if (!next.length) return null;
  while (next.length) {
    const id = next.pop();
    if (used.has(id) || !graph[id]) continue;
    used.add(id);
    for (const value of Object.values(graph[id].inputs || {})) if (Array.isArray(value) && value.length === 2) next.push(String(value[0]));
  }
  return used;
}

// Each setting and fixed value that names something by name -- a
// checkpoint, a LoRA -- with where to ask what is installed. A template
// need not have said `options_source`: the node's class_type is in the
// graph, so the question can always be put together.
//
// The LoRAs the graph was made with are nodes and no setting (loras.js), and a graph may name a file nothing opens up: both
// are read off the nodes. An entry says what it can be put right by: `setting`, or `lora`.
//
// `run` is what the run chooses that no template setting holds -- today the
// Ollama model, which is picked per run rather than opened up as a setting --
// and `pictureOf(prop)`, the pictures it has.
function namedValues(tpl, values, run = {}) {
  const graph = tpl.workflow.graph || {};
  const used = nodesInUse(tpl, run.pictureOf);
  const given = Array.isArray(values) ? values : [];
  const found = [];
  const add = (entry, value, label, more = {}) => {
    if (typeof value !== "string" || !value) return;
    const node = graph[entry.node_id];
    if (!node || !node.class_type || (used && !used.has(String(entry.node_id)))) return;
    found.push({
      ...more,
      value,
      label: label || entry.input_key,
      source: entry.options_source || { class_type: node.class_type, input_key: entry.input_key },
    });
  };
  for (const setting of tpl.settings) {
    // A setting that does not count now (its `when`) may name a model that is not installed: nothing asks for it.
    if (!isShown(setting, tpl.settings, given)) continue;
    const held = given.find((one) => one.id === `${setting.node_id}::${setting.input_key}`);
    add(setting, held ? held.value : setting.default, setting.label, { setting });
  }
  // Pinned values are the ones worth checking most: they have no editor to
  // put right, so a missing one is invisible until the run fails.
  for (const entry of tpl.fixed) {
    add(entry, entry.value, "");
  }
  const said = new Set([...tpl.settings, ...tpl.fixed].map(idOf));
  for (const [node_id, node] of Object.entries(graph)) {
    for (const [input_key, value] of Object.entries(node.inputs || {})) {
      const kind = kindOf({ class_type: node.class_type, input_key });
      if (!kind || said.has(idOf({ node_id, input_key }))) continue;
      add({ node_id, input_key }, value, kind === "loras" ? "comfyrun.prop.loraName" : `comfyrun.model.kind.${kind}`, node_id.startsWith("user_lora_") ? { lora: true } : {});
    }
  }
  return found;
}

// What the answers below are read with: the shell's translation table, and
// the template value type. Both are the workflow plugin's, and are set when
// it registers -- so `readinessOf` is a plain function any plugin that
// requires `workflow` can import, rather than something only the plugin
// that registered it can reach.
let bound = null;


// Everything known about one item's chances, worked out from the caches
// above -- synchronously, because a body cannot await. What is missing is
// asked for on the way, and `onLoad` redraws when it arrives.
//
// The answer is one check per question rather than one verdict: "cannot
// run" is not a thing to read, it is three things -- is the server there,
// does it have the nodes, does it have the models -- and which of them
// failed is the only part worth acting on. Each says its state in a word
// and keeps the names behind a hint, because a list of eleven checkpoints
// is not what is wanted from a glance.
//
// `errors` is what stops a run, gathered across the checks: the template's
// own problems, a node the server does not have and a model file it does
// not list. `missing`: those files, each with what puts it right ({ value,
// label, source, setting?, lora? }).
// One value or a list of them. An item that runs a chain -- a tagger on
// ComfyUI and then a model on Ollama -- is only ready when both servers
// are, so both are asked and the rows say which server each one is about.
//
// `run.ollama` ({ model }): the item also asks a model on Ollama (after its template: a tagger's tags sorted), so
// that server is asked too, and the model it asks is among the models checked.
/** A template with no node and no field is one not made yet (the type's default): a sandboxed plugin's computed one,
 * before its worker has answered. What shows problems says nothing of it until then. */
export const notMade = (value) => {
  const one = bound.coerceTemplate(value);
  return !Object.keys(one.blocks).length && !Object.keys(one.workflow.graph || {}).length;
};

export function readinessOf(api, value, values, onLoad, run = {}) {
  const { coerceTemplate } = bound;
  const all = (Array.isArray(value) ? value : [value])
    .map((one) => coerceTemplate(one))
    .filter((one) => Object.keys(one.blocks).length && Object.keys(one.workflow.graph || {}).length);
  if (run.ollama) return mergedReadiness(api, all.length ? all : [coerceTemplate(value)], values, onLoad, run, [ollamaReadiness(api, run.ollama.model, onLoad)]);
  if (all.length > 1) return mergedReadiness(api, all, values, onLoad, run);
  return oneReadiness(api, all[0] || coerceTemplate(value), values, onLoad, run);
}

// The questions about Ollama for an item that asks it one model: is the server there, and does it have the model.
function ollamaReadiness(api, model, onLoad) {
  const { t } = bound;
  const env = ENV.ollama;
  wantEnvironment(api, "ollama", onLoad);
  const checks = [];
  const add = (key, state, summary, detail = "") => checks.push({ key, label: t(`comfyrun.ready.check.${key}`), state, summary, detail });
  add(
    "server",
    env.state === "up" ? "ok" : env.state === "down" ? "error" : "checking",
    env.state === "up" ? t("comfyrun.ready.server.up") : env.state === "down" ? t("comfyrun.ready.server.down") : t("comfyrun.ready.asking"),
    env.state === "up" ? t("comfyrun.run.ollamaOk", { url: env.url, n: (env.models || []).length }) : env.error
  );
  // A model that is not installed is a warning, as on ComfyUI: the row to change it is right there.
  if (model) {
    const listed = Array.isArray(env.models) ? env.models : null;
    if (env.state !== "up" || !listed) add("models", "checking", t("comfyrun.ready.asking"));
    else if (listed.length && !listed.includes(model)) {
      add("models", "warn", t("comfyrun.ready.models.missing", { n: 1 }), t("comfyrun.ready.missingModel", { label: t("comfyrun.ready.ollamaModel"), value: model }));
    } else add("models", "ok", t("comfyrun.ready.models.ok", { n: 1 }), model);
  }
  return { checks, errors: [], missing: [], platform: "ollama", platforms: ["ollama"] };
}

// Every template's checks in one list, named by the server they are about
// where more than one server is involved.
function mergedReadiness(api, templates, values, onLoad, run, others = []) {
  const { t } = bound;
  const parts = [...templates.map((one) => oneReadiness(api, one, values, onLoad, run)), ...others];
  const named = [...templates.map((one) => one.workflow.platform), ...others.map((one) => one.platform)];
  const platforms = new Set(named);
  const checks = [];
  const seen = new Set();
  parts.forEach((part, index) => {
    const server = t(`comfyrun.platform.${named[index]}`);
    for (const check of part.checks) {
      const key = platforms.size > 1 ? `${check.key}:${named[index]}` : check.key;
      // Two steps on one server ask the same questions; the answers are the
      // same too, so the row is written once.
      if (seen.has(key)) continue;
      seen.add(key);
      checks.push({ ...check, key, label: platforms.size > 1 ? `${server} · ${check.label}` : check.label });
    }
  });
  return {
    checks,
    errors: parts.flatMap((part) => part.errors),
    missing: parts.flatMap((part) => part.missing),
    platform: named[0] || "comfyui",
    platforms: [...platforms],
    refresh: () => {
      for (const platform of platforms) invalidate(platform);
      onLoad();
    },
  };
}

function oneReadiness(api, tpl, values, onLoad, run = {}) {
  const { t, problemsOf } = bound;
  const platform = tpl.workflow.platform;
  const env = ENV[platform] || ENV.comfyui;
  const onComfy = platform === "comfyui";

  wantEnvironment(api, platform, onLoad);
  const named = namedValues(tpl, values, run);
  if (onComfy && env.state === "up") {
    wantChoices(
      api,
      named.map((one) => one.source),
      onLoad
    );
  }

  const checks = [];
  const errors = [];
  let files = [];
  const add = (key, state, summary, detail = "") =>
    checks.push({ key, label: t(`comfyrun.ready.check.${key}`), state, summary, detail });

  // ---- the template itself ----
  // Only when there is something to put right. These rows are about the
  // server: in an item whose workflow ships with it there is no template to
  // speak of, and "template: nothing wrong" was a line about a thing whoever
  // is using it has never heard of. It still stops the run, and it still
  // says why when there is a why.
  const problems = problemsOf(tpl);
  if (problems.length) {
    errors.push(...problems);
    add("template", "error", t("comfyrun.ready.template.problems", { n: problems.length }), problems.join("\n"));
  }

  // ---- the server ----
  add(
    "server",
    env.state === "up" ? "ok" : env.state === "down" ? "error" : "checking",
    env.state === "up"
      ? t("comfyrun.ready.server.up")
      : env.state === "down"
        ? t("comfyrun.ready.server.down")
        : t("comfyrun.ready.asking"),
    env.state === "up"
      ? onComfy
        ? t("comfyrun.run.comfyOk", { url: env.url, version: env.version || "?" })
        : t("comfyrun.run.ollamaOk", { url: env.url, n: (env.models || []).length })
      : env.error
  );

  // ---- the nodes the graph names ----
  // ComfyUI's question alone: an Ollama workflow is one node, and it is the
  // node Ollama is.
  if (onComfy) {
    const wanted = [
      ...new Set(
        Object.values(tpl.workflow.graph || {})
          .map((node) => node.class_type)
          .filter(Boolean)
      ),
    ];
    if (env.state !== "up" || env.names === null) {
      add("nodes", "checking", t("comfyrun.ready.asking"));
    } else if (env.names === "failed") {
      // Not asked and answered no: the check is given up, not failed.
      add("nodes", "warn", t("comfyrun.ready.nodes.unknown"), t("comfyrun.ready.noNodeList"));
    } else {
      const installed = new Set(env.names);
      const missing = wanted.filter((name) => !installed.has(name));
      if (missing.length) {
        errors.push(t("comfyrun.ready.missingNodes", { nodes: missing.join(", ") }));
        add("nodes", "error", t("comfyrun.ready.nodes.missing", { n: missing.length }), missing.join("\n"));
      } else {
        // The names, even when they are all there: what a hint is for is
        // "which ones did you check", and that question is asked of a row
        // that passed as often as of one that did not.
        add("nodes", "ok", t("comfyrun.ready.nodes.ok", { n: wanted.length }), wanted.join("\n"));
      }
    }
  }

  // ---- the models the settings name ----
  // Only where there are any: a workflow that names nothing by name has
  // nothing to check, and a row saying so would be a row about nothing.
  if (named.length) {
    const asking =
      env.state !== "up" ||
      named.some((one) => CHOICES.get(sourceKey(one.source)) === "pending");
    const missing = [];
    if (env.state === "up") {
      for (const one of named) {
        const choices = onComfy ? (isModelFile(one.value) ? filesFor : choicesFor)(one.source) : env.models;
        if (!choices || (!onComfy && !choices.length)) continue;
        const lacks = !choices.includes(one.value);
        if (lacks) missing.push(one);
        if (!onComfy) continue;
        const key = sourceKey(one.source);
        if (lacks && !REFUSED.has(key)) REFUSED.set(key, 0);
        else if (!lacks && !named.some((other) => sourceKey(other.source) === key && !choices.includes(other.value))) REFUSED.delete(key);
      }
      if (onComfy) files = missing.filter((one) => isModelFile(one.value));
      if (files.length) errors.push(t("comfyrun.ready.missingModels", { names: [...new Set(files.map((one) => one.value))].join(", ") }));
    }
    const listed = (which) =>
      which.map((one) => t("comfyrun.ready.missingModel", { label: t(one.label), value: one.value })).join("\n");
    if (asking) add("models", "checking", t("comfyrun.ready.asking"));
    else if (missing.length)
      add("models", files.length ? "error" : "warn", t("comfyrun.ready.models.missing", { n: missing.length }), listed(missing));
    else add("models", "ok", t("comfyrun.ready.models.ok", { n: named.length }), listed(named));
  }

  return {
    checks,
    errors,
    missing: files,
    platform,
    platforms: [platform],
    refresh: () => {
      invalidate(platform);
      onLoad();
    },
  };
}

// What stops a run, for the runner to ask before it starts one -- the same
// list the element shows, so the button and the element cannot disagree
// about whether this works.
// The checks of one server's row: a run on more than one server names each by it ("server:ollama", "Ollama · ...").
export function checksFor(ready, platform) {
  const platforms = ready.platforms || [ready.platform];
  if (platforms.length === 1) return platforms[0] === platform ? ready.checks : [];
  return ready.checks
    .filter((check) => check.key.split(":")[1] === platform)
    .map((check) => ({ ...check, label: check.label.split(" · ").pop() }));
}

export const blockersOf = (api, value, values, onLoad, run) =>
  readinessOf(api, value, values, onLoad, run).errors;

export function registerReadiness(fw, template) {
  // The words and the template's functions readiness asks with.
  bound = { t: fw.core.t, ...template };

  return { readinessOf, blockersOf, invalidate, notMade };
}
