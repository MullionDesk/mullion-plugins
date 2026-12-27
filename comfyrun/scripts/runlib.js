/* `lib:comfyrun.run`: the run of an item a plugin declares itself (docs/wiki/run-items.md). The item -- its
 * properties, computed values, actions and layout -- is the plugin's declaration; what it is as a run item is `config`,
 * data and builders the plugin's script holds, and the functions here do the work:
 *
 *   runComfy(config, inputs, context)     the run: builds the template, sends it, writes the seed and the results
 *                                         (and keeps the run in the history), answers { results } or null
 *   readyComfy(config, inputs, context)   what stands in the way of it, as an action's `ready` answers
 *   templateOf(config, item, api)         the template the item's engine and LoRAs make (a computed value)
 *   picturesMade(api, item)               the pictures the last run made, as a list's entries (a computed value)
 *   pictureMade(api, item)                the address of the first of them, "" without one (a computed value)
 *   videoMade(api, item)                  the address of the video the last run made, "" without one (a computed value)
 *   textMade(api, item)                   the text the last run read back, "" without one (a computed value)
 *   tagsMade(api, item, words)            its words as tags: an answer in a shape of the item's own by `words`
 *                                         (`output.words`), else the text split at commas (a computed value)
 *   promptLineOf(api, item, docKey, textKey)  the prompt as one line: its parts, or its text (a computed value)
 *
 * config:
 *   builders                 { name: ({ loras, values }, { withLoras }) => template }; a template's `blocks` are its own to say
 *                            (template.js)
 *   engines                  { key: { build, loras?, reads?, pictureLists?, takes? } }, in the order the engine is picked, or
 *   build                    the one builder of an item with no engine
 *   family                   the model it runs ("anima", as comfyrun/scripts/models.js names them): of an engine, or of the
 *                            config where there is one builder. The files made for it are shown first where one is chosen
 *   models                   the model files of the plugin's own, as models.js lists the bundled ones
 *   promptText, attention, autoEngine, pictureLists
 *   run                      { keys, docs }: properties of the item's own that a run keeps with it
 *   supplies, sorting, output   the hooks of those names
 *
 * One item over more than one model -- Anima or Qwen for the same picture, MiniMax H3's frame or reference checkpoint -- is
 * `engines`: each a whole template, and the item runs the one chosen in its `engine` property. `autoEngine`: the engine may
 * also be left to the pictures, and then the first engine, in order, whose workflow has a place for every picture given runs.
 *
 * In the page it reads the item's property declarations and the template's functions through the run kit the page's
 * scripts set (useRunHost). In a sandboxed plugin's worker there is none: it holds its own, reads the declarations from
 * the api (`api.declarations`), and what comes from the page answers later -- so there the computed values and `ready`
 * are promises.
 *
 * A plugin's `config` says what its item is as a run item (the keys above). What a run of an item keeps besides the shared
 * keys is every other property its run action reads (ownRunKeys). */

import { resultAddress } from "./address.js";
import { withAttention } from "./attention.js";
import { withLoras } from "./loras.js";
import { blockersOf, forgetMissing, forgetOlder, loading, notMade, readinessOf, registerReadiness } from "./readiness.js";
import { groupsOff, sortingOf } from "./runconfig.js";
import { PICTURES, PICTURE_PLACES, PICTURE_PROPS, RUN_DOCS, RUN_KEYS, isPicture, listedFrame, listedPicture, picturesIn, selectorsOfKind, snapshotWrites, valueIn } from "./run.js";
import { JOBS, hostDef, runActionOf, setRunDef, useRunHost } from "./runaction.js";
import { answerGroups, partsValue, partsValueNow, pictureEntries, picturesOfResults, promptLine, tagsOfResults, textOfResults, videoOfResults } from "./runprops.js";
import { idOf, setBoundKeys, settingsView, whenProblem } from "./settings.js";
import { templateFunctions } from "./template.js";
import { coerceWorkflow, fieldId, isRecord, nativeFields, nodeCount } from "./workflow.js";

const HOOKS = ["builders", "run", "supplies", "sorting", "output", "groups"];
const CONFIG_KEYS = ["engines", "build", "family", "promptText", "attention", "autoEngine", "pictureLists"];
const AUTO_ENGINE = "auto";
// In a worker, how old an answer about a server may be before it is asked again: one that says no, and any.
const RECHECK_REFUSED_MS = 5 * 1000;
const RECHECK_MS = 60 * 1000;
// Made once for each config and item type.
const MADE = new WeakMap();

// ---- in a sandboxed plugin's worker -----------------------------------------------------------------------------
// Only a worker's api says what is declared.
const inWorker = (api) => Boolean(api && api.declarations);
// The words of the job now running, and the template's functions that say them.
let words = (key) => key;
let templates = null;
function useWorkerHost(api, t) {
  if (t) words = t;
  if (!templates) {
    const say = (key, vars) => words(key, vars);
    templates = templateFunctions(say, { coerceWorkflow, nativeFields, fieldId, nodeCount, isRecord });
    registerReadiness({ core: { t: say } }, templates);
  }
  useRunHost({
    worker: true,
    kit: { coerceTemplate: templates.coerceTemplate, buildRun: templates.buildRun, blocksOf: templates.blocksOf, blockersOf, partsValue, settingsView },
    def: (type) => api.declarations.item(type),
    pictures: { listedPicture, listedFrame },
    refresh: () => {},
  });
}

const record = (value) => value && typeof value === "object" && !Array.isArray(value);
// Engines said by key, as the list they are picked from.
const enginesOf = (engines) => (engines && !Array.isArray(engines) ? Object.entries(engines).map(([key, one]) => ({ key, label: key, ...one })) : engines);
// The properties the engines' templates take pictures from, and whether a template has somewhere to put one.
const picturePropsOf = (engines) => [...new Set(engines.flatMap((engine) => Object.values(engine.template.blocks || {}).map((block) => block.prop).filter(Boolean)))];
const takes = (template, prop) => Object.values(template.blocks || {}).some((block) => block.prop === prop && Object.values(block.to || {}).some(Boolean));
// The kinds of value a block can be.
const KINDS = ["value.prompt_list", "value.prompt_single", "value.prompt_candidates", "value.string", "value.image_size", "value.image", "value.keyframe", "value.video", "value.mesh"];

// `pictureLists`: [{ key, label, hint, first, count, each }] -- the pictures from place `first` (0 is `image`) on, `count`
// of them, kept as one image list in property `key` instead of a property each. `each` is what one of the list is:
// "picture" (the default), or "keyframe" -- a picture with the frame it goes at, for keyframe places.
const listsProblem = (lists) => !Array.isArray(lists) || lists.some((one) => !record(one) || Object.keys(one).some((key) => !["key", "label", "hint", "first", "count", "each"].includes(key)) ||
    (one.hint !== undefined && (typeof one.hint !== "string" || !one.hint)) ||
    (one.each !== undefined && one.each !== "picture" && one.each !== "keyframe") ||
    typeof one.key !== "string" || !/^[a-z][A-Za-z0-9]*$/.test(one.key) || typeof one.label !== "string" || !one.label ||
    !Number.isInteger(one.first) || one.first < 0 || !Number.isInteger(one.count) || one.count < 1 || one.first + one.count > PICTURE_PLACES);

// What a template's settings say of themselves: the `when` that hides.
function checkSettings(template, path) {
  const entries = Array.isArray(template.settings) ? template.settings : [];
  const ids = new Set(entries.map((one) => (record(one) ? idOf(one) : "")));
  entries.forEach((one, n) => {
    if (!record(one)) return;
    if (one.when !== undefined) {
      const bad = whenProblem(one.when, ids);
      if (bad) throw new Error(`${path}.settings[${n}].${bad}`);
    }
  });
}

// The blocks a builder says: each of a known kind and direction, its targets the kind's selectors, and a picture going in
// with the property it comes from.
function checkBlocks(template, path) {
  for (const [key, block] of Object.entries(record(template.blocks) ? template.blocks : {})) {
    const picture = record(block) && block.direction === "write" && isPicture(block.kind);
    if (!record(block) || !KINDS.includes(block.kind) || !["read", "write"].includes(block.direction) ||
        (picture ? !PICTURE_PROPS.includes(block.prop) : block.prop !== undefined) ||
        Object.keys(block.to || {}).some((selector) => !selectorsOfKind(block.kind).includes(selector))) {
      throw new Error(`${path}.blocks.${key}: expected { kind, direction: "read" | "write", optional?, follows?, prop (a picture going in), to? }`);
    }
  }
}

// A built template: a ComfyUI graph of nodes with inputs, blocks and settings that make sense.
function checkTemplate(template, path) {
  const graph = template?.workflow?.graph;
  if (!record(graph) || !Object.keys(graph).length || Object.values(graph).some((node) => !record(node) || typeof node.class_type !== "string" || !record(node.inputs))) {
    throw new Error(`${path}.workflow.graph: expected nonempty ComfyUI nodes with inputs`);
  }
  checkBlocks(template, path);
  checkSettings(template, path);
}

// The config, checked, over the item type's own property declarations (`declared`: what a setting of a template takes from a
// property -- label, type, default, range, hint -- and what the engine decides), and the templates its builders make. Sets the
// type's bound keys (settings.js).
function readConfig(type, config, declared) {
  const rest = Object.fromEntries(Object.entries(config).filter(([key]) => !HOOKS.includes(key)));
  if (rest.engines) rest.engines = enginesOf(rest.engines);
  if (Object.keys(rest).some((key) => !CONFIG_KEYS.includes(key))) {
    throw new Error("config: expected engines or build, and optional promptText, attention, autoEngine and pictureLists (the run button is named by the shell: no runLabel)");
  }
  const { engines, build: singleBuild, family = "", promptText = false, attention = false, autoEngine = false, pictureLists = [] } = rest;
  if (typeof family !== "string" || (family && engines !== undefined)) throw new Error("config.family: expected the model of an item of one builder; an engine says its own");
  if (listsProblem(pictureLists)) {
    throw new Error(`config.pictureLists: expected [{ key, label, first, count, each }], the places 0-${PICTURE_PLACES - 1} of the pictures, each picture or keyframe`);
  }
  // An engine may have lists of its own (`engines[].pictureLists`, same shape) in place of the item's: the item's
  // are the default. [] keeps every picture in a property of its own. A list's key is one property whichever
  // engine uses it, so one key is one list (same places) wherever it is named.
  if (Array.isArray(engines)) {
    const seen = new Map();
    for (const list of [pictureLists, ...engines.map((engine) => (record(engine) ? engine.pictureLists : undefined))]) {
      if (list === undefined) continue;
      if (listsProblem(list)) throw new Error("config.engines[].pictureLists: expected [{ key, label, first, count, each }] as config.pictureLists is");
      for (const one of list) {
        const before = seen.get(one.key);
        if (before && JSON.stringify(before) !== JSON.stringify(one)) throw new Error(`config.engines[].pictureLists: "${one.key}" is two different lists`);
        seen.set(one.key, one);
      }
    }
  }
  if (typeof autoEngine !== "boolean" || (autoEngine && engines === undefined)) throw new Error("config.autoEngine: expected a boolean, and engines to choose from");
  // `run`: { keys, docs } -- properties the item adds that a run keeps with it (what a run preset saves, a history entry
  // holds, a chain may set): `keys` its plain ones, `docs` the lists (kept as documents).
  if (config.run !== undefined) {
    const named = (list) => Array.isArray(list) && list.every((key) => typeof key === "string" && Object.hasOwn(declared, key));
    if (!record(config.run) || Object.keys(config.run).some((key) => !["keys", "docs"].includes(key)) || !named(config.run.keys ?? []) || !named(config.run.docs ?? [])) {
      throw new Error("config.run: expected { keys, docs }, lists of properties the item declares");
    }
  }
  if (typeof promptText !== "boolean" || typeof attention !== "boolean") throw new Error("config: promptText and attention must be boolean");
  // The properties the settings of workflows built in code are bound to (`prop`): the item declares them, the builder names
  // them.
  const bound = new Set();
  // A built template with its settings that name a property (`prop`) completed from it: the item declares the property (type,
  // default, range, hint, and for an engine the engines it is active in -- modes), the builder says only which node input it goes
  // to. `engineKey` is null for an item of one workflow.
  const bindRows = (built, path, engineKey) => ({
    ...built,
    settings: (Array.isArray(built?.settings) ? built.settings : []).map((row, n) => {
      if (!record(row) || row.prop === undefined) return row;
      const spec = Object.hasOwn(declared, row.prop) ? declared[row.prop] : null;
      if (!spec) throw new Error(`${path}.settings[${n}].prop: "${row.prop}" is not a property the item declares`);
      if (!["string", "number", "boolean"].includes(spec.type)) {
        throw new Error(`${path}.settings[${n}].prop: "${row.prop}" is expected to be a string, number or boolean property`);
      }
      if (engineKey !== null && spec.modes !== undefined && (!Array.isArray(spec.modes) || !spec.modes.includes(engineKey))) {
        throw new Error(`${path}.settings[${n}].prop: "${row.prop}" is expected to be active in the engine (modes: ["${engineKey}"])`);
      }
      bound.add(row.prop);
      return {
        // A number that goes in steps of whole numbers is an integer (a count of steps, a width in pixels).
        // A property that says no `default` (neither in the declaration nor its preset) starts as its type's empty value.
        ...row, label: spec.label, default: spec.default ?? { string: "", number: 0, boolean: false }[spec.type], value_type: spec.type === "number" && Number.isInteger(spec.step) ? "integer" : spec.type,
        ...(spec.hint ? { hint: spec.hint } : {}),
        ...Object.fromEntries(["control", "min", "max", "step"].filter((key) => spec[key] !== undefined).map((key) => [key, spec[key]])),
      };
    }),
  });
  const builderNamed = (name) => (config.builders && typeof config.builders[name] === "function" ? config.builders[name] : null);
  // One workflow and no engine to choose (`build`), or several (`engines`).
  if ((engines === undefined) === (singleBuild === undefined)) throw new Error("config: expected exactly one of engines and build");
  if (singleBuild !== undefined) {
    const builder = builderNamed(singleBuild);
    if (!builder) throw new Error(`config.build: "${singleBuild}" is not in config.builders`);
    const built = bindRows(builder({}, { withLoras }), "config.build", null);
    checkTemplate(built, "config.build");
    setBoundKeys(type, bound);
    return { engines: null, family, template: attention ? withAttention(built) : built, autoEngine, promptText, pictureLists };
  }
  if (!Array.isArray(engines) || !engines.length) throw new Error("config.engines: expected at least one engine");
  const keys = new Set();
  const compiled = engines.map((engine, index) => {
    const path = `config.engines[${index}]`;
    if (!record(engine) || Object.keys(engine).some((key) => !["key", "label", "build", "pictureLists", "loras", "reads", "family"].includes(key)) ||
        typeof engine.key !== "string" || !engine.key || keys.has(engine.key) ||
        typeof engine.label !== "string" || !engine.label || typeof engine.build !== "string" || !["string", "undefined"].includes(typeof engine.family)) {
      throw new Error(`${path}: expected a unique key, label, the name of a builder (build) and, if given, the model it runs (family)`);
    }
    keys.add(engine.key);
    // `build`: the name of one of `config.builders`, which makes the template. Called once, here, with the template's defaults;
    // the template does not change with the properties (the values go in as the settings' values do) -- except for the LoRAs
    // (`loras`, below), which are nodes, and what `reads` names: the builder is called again for what an item holds of them. A builder is given `{ loras }`
    // and, second, `{ withLoras }`: the chain of LoRA nodes after the graph's model loaders, so a graph is written without any.
    // A setting of it that names a property (`prop`) is that property's (bindRows).
    // `loras`: the property that holds this engine's LoRAs. The builder is given them (`{ loras }`) and puts the nodes into the
    // graph, so the template is made again for the list an item holds (`rebuild`).
    // `reads`: the properties the nodes themselves depend on, not only what goes into them (a graph that takes its noise levels from
    // a list or from a scheduler). The builder is given what the item holds of them (`{ values }`).
    let rebuild = null;
    let lorasDefault = null;
    const reads = engine.reads ?? [];
    if (!Array.isArray(reads) || reads.some((key) => typeof key !== "string" || !Object.hasOwn(declared, key) || !["string", "number", "boolean"].includes(declared[key].type))) {
      throw new Error(`${path}.reads: expected string, number or boolean properties the item declares`);
    }
    const valuesIn = (props) => Object.fromEntries(reads.map((key) => [key, props[key] ?? declared[key].default]));
    const builder = builderNamed(engine.build);
    if (!builder) throw new Error(`${path}.build: "${engine.build}" is not in config.builders`);
    if (engine.loras !== undefined) {
      const spec = typeof engine.loras === "string" && Object.hasOwn(declared, engine.loras) ? declared[engine.loras] : null;
      if (!spec) throw new Error(`${path}.loras: "${engine.loras}" is not a property the item declares`);
      if (spec.type !== "comfyrun.loras" || (spec.default !== undefined && !Array.isArray(spec.default))) throw new Error(`${path}.loras: "${engine.loras}" is expected to be a comfyrun.loras property whose default is a list`);
      // (Where the engine may be left to the pictures, no property is of a mode: "auto" is none of the engines.)
      if (autoEngine ? spec.modes !== undefined : !Array.isArray(spec.modes) || !spec.modes.includes(engine.key)) throw new Error(`${path}.loras: "${engine.loras}" is expected to ${autoEngine ? "say no modes (autoEngine)" : `be active in the engine (modes: ["${engine.key}"])`}`);
      lorasDefault = spec.default ?? [];
      bound.add(engine.loras);
    }
    const made = (args) => bindRows(builder(args, { withLoras }), path, engine.key);
    const template = made({ loras: lorasDefault, values: valuesIn({}) });
    checkTemplate(template, `${path}.build`);
    if (engine.loras !== undefined || reads.length) {
      // The same list and values give the same template, so each is made once.
      const memo = new Map();
      rebuild = (props) => {
        const held = props[engine.loras];
        const list = Array.isArray(held) ? held : lorasDefault;
        const values = valuesIn(props);
        const key = JSON.stringify([list, values]);
        if (!memo.has(key)) {
          if (memo.size > 50) memo.clear();
          const one = made({ loras: list, values });
          memo.set(key, attention ? withAttention(one) : one);
        }
        return memo.get(key);
      };
    }
    return { ...engine, template: attention ? withAttention(template) : template, ...(rebuild ? { rebuild } : {}) };
  });
  setBoundKeys(type, bound);
  return { engines: compiled, template: null, autoEngine, promptText, pictureLists };
}

// What the run kit reads of a run item (runconfig.js's `def`, and the controls' and the chain's runDefOf): which engine is in
// use, which pictures take part in each, and the hooks the config holds.
function runOf(label, config, read) {
  const { engines, family, template, autoEngine, promptText, pictureLists } = read;
  // The image lists of an engine: its own (`pictureLists` of the engine, [] for none), else the item's. Every list any
  // engine names is a property of the item (`allLists`); which of them is drawn and read is the engine's.
  const listsOfEngine = (engine) => (engine && engine.pictureLists) || pictureLists;
  const allLists = [...new Map([...pictureLists, ...(engines || []).flatMap((engine) => engine.pictureLists || [])].map((one) => [one.key, one])).values()];
  // The pictures by slot, those kept in an image list read off it (see the runner's listOfSlot).
  const picturesOfProps = (props) => ({ ...props, ...picturesIn(pictureLists, (key) => props[key]) });
  const chosenOf = (props) => {
    const key = props ? props.engine : "";
    if (autoEngine && (key === AUTO_ENGINE || !engines.some((one) => one.key === key))) return AUTO_ENGINE;
    return engines.some((one) => one.key === key) ? key : engines[0].key;
  };
  // Automatic: the first engine with a place for every picture given.
  const pickedFor = (held) => {
    const props = picturesOfProps(held);
    const given = picturePropsOf(engines).filter((prop) => typeof props[prop] === "string" && props[prop]);
    return engines.find((engine) => given.every((prop) => takes(engine.template, prop))) || engines[0];
  };
  const engineOf = (item) => {
    const props = (item && item.props) || {};
    const key = chosenOf(props);
    return key === AUTO_ENGINE ? pickedFor(props) : engines.find((one) => one.key === key);
  };
  // The props the engine is chosen from, read with `get(key)`; the engine key in use (what the automatic one picked
  // for the pictures given, else the one chosen).
  const choiceIn = (get) => {
    const props = { engine: get("engine") };
    for (const prop of picturePropsOf(engines)) props[prop] = get(prop);
    for (const one of allLists) props[one.key] = get(one.key);
    return props;
  };
  const keyIn = (get) => {
    const props = choiceIn(get);
    const key = chosenOf(props);
    return key === AUTO_ENGINE ? pickedFor(props).key : key;
  };
  return {
    label,
    // The template the item's engine and LoRAs make.
    template: engines
      ? (item) => {
          const engine = engineOf(item);
          return engine.rebuild ? engine.rebuild((item && item.props) || {}) : engine.template;
        }
      : () => template,
    promptText,
    // The property that holds the LoRAs of the engine in use, if the engine has one (the template is built with them), read with `get(key)`.
    ...(engines && engines.some((one) => one.loras) ? { lorasPropFor: (get) => (engines.find((one) => one.key === keyIn(get)) || {}).loras || null } : {}),
    // The model the item runs now ("" where nobody said), read with `get(key)`.
    familyFor: (get) => (engines ? engines.find((one) => one.key === keyIn(get))?.family : family) || "",
    // Every image list of the item, whichever engine (the properties); the ones in use are `pictureListsFor`'s.
    ...(allLists.length ? { pictureLists: allLists } : {}),
    // The image lists the engine in use keeps its pictures in, read with `get(key)` as `choiceIn` is.
    pictureListsFor: (get) => (engines ? listsOfEngine(engines.find((one) => one.key === keyIn(get))) : pictureLists),
    // What the engine control shows and chooses from.
    ...(engines ? { engineRow: { chosenOf, pickedFor, choiceIn, AUTO_ENGINE } } : {}),
    ...Object.fromEntries(["supplies", "sorting", "output", "run", "groups"].filter((key) => config[key]).map((key) => [key, config[key]])),
  };
}

// What a run of an item keeps besides the shared keys and lists (its `run.keys` aside): every other property
// its run action reads -- the engines' settings and LoRAs. A link to another item (type "ref") is not a setting, so a
// restore leaves it alone.
const SHARED = new Set([...RUN_KEYS, ...RUN_DOCS, ...PICTURES.flat(), "template"]);
export const ownRunKeys = (read, properties) => read.filter((key) => !SHARED.has(key) && properties?.[key]?.type !== "ref");

// An item whose answer is named groups (`groups` of its config, a sorting step's): what is read of it, from the
// properties named there -- whether it sorts now and the model it asks then, and the words of the answer. (The step itself
// is `sorting.run` of its config.)
export const groupedHooks = (groups) => ({
  groups,
  sorting: { read: (_api, item) => (!groupsOff(groups, (key) => item.props[key]) && item.props[groups.model] ? { model: item.props[groups.model] } : null) },
  output: { words: (result) => (result && result.kind === groups.kind ? (result.groups || []).flatMap((group) => group.tags || []) : null) },
});

function definitionOf(config, type) {
  let of = MADE.get(config);
  if (!of) MADE.set(config, (of = new Map()));
  if (of.has(type)) return of.get(type);
  const declared = hostDef(type);
  if (!declared) throw new Error(`lib:comfyrun.run: "${type}" is not an item type, or the run kit is not set up here`);
  // Its computed values are not properties a template's setting can name.
  const read = readConfig(type, config, Object.fromEntries(Object.entries(declared.properties || {}).filter(([key, one]) => key !== "template" && !one.read && !one.computed)));
  const run = runOf(declared.label, config, read);
  // What a run is made of, as data: the shared keys, those the engine's settings are bound to, the item's own (its `run`).
  const shapeFrom = (own) => ({ keys: [...new Set([...RUN_KEYS, ...own, ...(run.run?.keys || [])])], docs: [...RUN_DOCS, ...(run.run?.docs || [])] });
  const shape = (inputs) => shapeFrom(ownRunKeys(Object.keys(inputs), declared.properties));
  const made = { run, action: runActionOf({ type, shape, def: run }) };
  of.set(type, made);
  setRunDef(type, run);
  return made;
}

// The template of the item an action runs on, added to the action's inputs.
function setUpOf(config, type, inputs, context) {
  const { run, action } = definitionOf(config, type);
  const template = run.template({ id: context.itemId, type, props: inputs });
  return { action, inputs: { ...inputs, template } };
}
/** For the cards of a run item's screen (lib:comfyrun.cards, drawn in the same worker): the template functions, with the
 * words as they are now. */
export function cardKit(api, t) {
  useWorkerHost(api, t);
  return templates;
}

/** The run definition of `config` for items of `type`. */
export const runFor = (config, type) => definitionOf(config, type).run;

// What a run of an item last said while it ran, by item: what stopped one that made nothing.
const SAID = new Map();
export const lastSaid = (itemId) => SAID.get(itemId) || "";

const setUp = (config, inputs, context) => setUpOf(config, context.api.items.get(context.itemId).type, inputs, context);
async function setUpInWorker(config, inputs, context) {
  useWorkerHost(context.api, context.t);
  const item = await context.api.items.get(context.itemId);
  return setUpOf(config, item.type, inputs, context);
}

// ---- what a run item says of itself to whoever drives it (surface.js: a chain) -----------------------------------
// How long problemsOfItem waits for what it had to ask (the nodes ComfyUI has, Ollama's models) before it answers
// what it knows: the caller asks again when it draws again.
const LOAD_WAIT_MS = 4000;

/** The picture a place of an item holds, by its property ("image3"): its own, or its place in an image list. */
export const picturesOfItem = (run, app) => {
  const get = (key) => valueIn(app, key);
  return (key) => listedPicture(run?.pictureListsFor ? run.pictureListsFor(get) : run?.pictureLists || [], get, key) ?? get(key);
};

// What stops a run item from running, as its own run settings ask it -- its template's problems and what its server
// does not have -- from its entry ({ id, type, properties }). `run`: its run definition.
export async function problemsOfItem(app, run, api, t) {
  useWorkerHost(api, t);
  const template = valueIn(app, "template");
  if (notMade(template)) return [];
  const tpl = templates.coerceTemplate(template);
  const sorting = sortingOf(run.groups ? groupedHooks(run.groups) : null, api, app);
  const held = settingsView(valueIn(app, "settings"), tpl.settings, (key) => valueIn(app, key));
  const ask = () => readinessOf(api, template, held, () => {}, { ollama: sorting ? { model: sorting.model } : null, pictureOf: picturesOfItem(run, app) });
  forgetOlder(RECHECK_MS);
  let ready = ask();
  if (ready.errors.length) {
    // What says no may have been put right since.
    forgetOlder(RECHECK_REFUSED_MS);
    forgetMissing(RECHECK_REFUSED_MS);
    ready = ask();
  }
  let waited = false;
  let timer = null;
  const late = new Promise((resolve) => (timer = setTimeout(() => resolve((waited = true)), LOAD_WAIT_MS)));
  while (!waited && loading()) {
    await Promise.race([loading(), late]);
    ready = ask();
  }
  clearTimeout(timer);
  return ready.errors;
}

// What putting a saved run into the item writes, as [{ key, value }]: the shared keys and lists, those the item's
// settings are bound to and its own -- and only what the type declares (a run kept before an item declared its own
// properties holds more). `run`: its run definition; `def`: its type as declared.
export function writesOfRun(type, run, def, saved) {
  const read = Object.values(def?.actions?.run?.inputs || {}).filter((one) => typeof one === "string");
  const shape = () => ({
    keys: [...RUN_KEYS, ...ownRunKeys(read, def.properties), ...(run.run?.keys || [])],
    docs: [...RUN_DOCS, ...(run.run?.docs || [])],
    holds: (key) => Object.hasOwn(def.properties, key),
  });
  return snapshotWrites(shape, type, saved);
}

// The runs under way in this worker, by item: each settles when its run is over.
const RUNNING = new Map();

// What stands in the way, in a worker: the page draws again as each answer of a server arrives and as a stopped run
// winds down, here they are waited for.
async function answered(set, context) {
  if (JOBS.get(context.itemId)?.cancelled) await RUNNING.get(context.itemId);
  const settled = async () => {
    for (;;) {
      const lines = set.action.ready(set.inputs, context);
      if (!loading()) return lines;
      await loading();
    }
  };
  forgetOlder(RECHECK_MS);
  const lines = await settled();
  // Refused on an old answer: asked again (a server started meanwhile, a node installed, a model file put there).
  if (!lines.length) return lines;
  const again = [forgetOlder(RECHECK_REFUSED_MS), forgetMissing(RECHECK_REFUSED_MS)];
  return again.some(Boolean) ? settled() : lines;
}

// An entry of the run history dropped on the item (the item's `drop`, an action of the plugin's own): the run it was set up
// with put back, and what it made. With the seed it was run with and re-rolling off: an entry is put back so that it can be
// looked at or run again, and running it again with a new seed would not be running it again.
export async function restoreRun(config, { entry }, context) {
  const { api, itemId, t, status } = context;
  if (!entry || typeof entry !== "object") return;
  if (inWorker(api)) useWorkerHost(api, t);
  const item = await api.items.get(itemId);
  const { properties = {} } = hostDef(item.type) || {};
  const own = definitionOf(config, item.type).run.run || {};
  // The shared keys, the item's own (a link to another item is not a setting) and its own lists; only what it declares.
  const shape = () => ({
    keys: [...new Set([...RUN_KEYS, ...ownRunKeys(Object.keys(properties), properties), ...(own.keys || [])])],
    docs: [...RUN_DOCS, ...(own.docs || [])],
    holds: (key) => Object.hasOwn(properties, key),
  });
  const writes = snapshotWrites(shape, item.type, { ...(entry.run || {}), randomSeed: false });
  writes.push({ key: "results", value: Array.isArray(entry.results) ? entry.results : [] });
  // Sent one after the other without waiting in between: they arrive together, as one change.
  await Promise.all(writes.map(({ key, value }) => api.items.set(itemId, key, value)));
  status(t("comfyrun.status.restored"));
}

export async function runComfy(config, inputs, context) {
  const worker = inWorker(context.api);
  const set = worker ? await setUpInWorker(config, inputs, context) : setUp(config, inputs, context);
  // The run's own check reads what the servers answered, as the page's does (a run taken up again, too).
  if (worker) await answered(set, context);
  let results = null;
  SAID.delete(context.itemId);
  const ran = set.action.run(set.inputs, {
    ...context,
    status: (message) => {
      SAID.set(context.itemId, typeof message === "string" ? message : message?.key ? context.t(message.key, message.args) : "");
      return context.status?.(message);
    },
    write: (values) => {
      if (values.results) results = values.results;
      return context.write(values);
    },
  });
  if (worker) RUNNING.set(context.itemId, ran.then(() => {}, () => {}));
  await ran;
  return results ? { results } : null;
}

export function readyComfy(config, inputs, context) {
  if (inWorker(context.api)) return setUpInWorker(config, inputs, context).then((set) => answered(set, context));
  const set = setUp(config, inputs, context);
  return set.action.ready(set.inputs, context);
}

export function templateOf(config, item, api) {
  if (inWorker(api)) useWorkerHost(api);
  return definitionOf(config, item.type).run.template(item);
}

// What an item whose engine may be left to the pictures chooses by ({ chosenOf, pickedFor, choiceIn, AUTO_ENGINE }, and
// its `engine` property as declared), for its own row of the engine; null for one with no engines.
export function engineRowOf(config, type, api) {
  if (inWorker(api)) useWorkerHost(api);
  const row = definitionOf(config, type).run.engineRow;
  return row ? { ...row, property: hostDef(type).properties.engine } : null;
}

// The prompt as one line, as it is sent: what the parts in `docKey` add up to, or else the text in `textKey`.
export function promptLineOf(api, item, docKey, textKey) {
  const held = Array.isArray(item.props[docKey]) ? item.props[docKey] : [];
  const line = (parts) => promptLine(parts, item.props[textKey]);
  return inWorker(api) ? partsValue(api, held).then(line) : line(partsValueNow(api, held));
}

// Where a result is shown from, in a worker: its kept copy, else ComfyUI's file (asked of the page, which may refuse one
// this page did not see made).
const addressLater = (api) => async (one) => one.src || (one.ref && one.ref.filename ? Promise.resolve(api.comfy.viewUrl(one.ref)).catch(() => "") : "");

export function picturesMade(api, item) {
  const results = item.props.results || [];
  if (!inWorker(api)) return pictureEntries(results, resultAddress);
  return Promise.all(picturesOfResults(results).map(addressLater(api))).then((addresses) => addresses.map((src, index) => ({ id: String(index), value: { src } })));
}

export function pictureMade(api, item) {
  const first = (list) => list[0]?.value.src || "";
  const made = picturesMade(api, item);
  return inWorker(api) ? made.then(first) : first(made);
}

export { answerGroups };

export function videoMade(api, item) {
  const made = videoOfResults(item.props.results || []);
  if (inWorker(api)) return made ? addressLater(api)(made) : "";
  return made ? resultAddress(made) : "";
}

export function textMade(_api, item) {
  return textOfResults(item.props.results || []);
}

export function tagsMade(_api, item, words) {
  return tagsOfResults(item.props.results || [], words || (() => null));
}
