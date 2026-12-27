/* The parts of a run item's screen, as controls (docs/wiki/run-items.md): what its template is missing
 * (comfyrun.problems), what it made and the run button (comfyrun.output), the settings the template opens up
 * (comfyrun.settings) and an engine's LoRAs (comfyrun.loralist). A run item's declaration lays them out. Each is declared
 * here and drawn by the plugin that places it (`drawnBy: "host"`, controls/<name>.json), in that plugin's worker:
 * lib:comfyrun.cards, given the run configs the plugin's actions run with.
 *
 *   import { runCards } from "lib:comfyrun.cards";
 *   export const { nodes, surfaces, probes } = runCards({ "t2i.generator": config });
 *
 * A body's api answers later (a worker's), so a body waits for what it reads; what a control takes is in its
 * declaration, and what it writes, it writes to the property a bind names, else to its own state. */

import { tagEntries } from "lib:prompt.tags";
import { LORA_SOURCE } from "./loras.js";
import { loraNodes } from "./loralist.js";
import { kindOf, judged } from "./models.js";
import { choicesFor, wantChoices, wantMadeFor, checksFor, forgetOlder, loading, notMade, readinessOf } from "./readiness.js";
import { PICTURES, RUN_DOCS, RUN_KEYS, SEED_KEYS, clone, isImage, isSize, isVideo, snapshotFrom, snapshotWrites, valueIn } from "./run.js";
import { JOBS } from "./runaction.js";
import { groupsOff, runSummary } from "./runconfig.js";
import { answerGroups, partsValue } from "./runprops.js";
import { isShown, settingsView, settingsWrite, idOf } from "./settings.js";
import { cardKit, groupedHooks, ownRunKeys, picturesOfItem, runFor } from "./runlib.js";
import { addressOf, blockedLine, fileOptions, readsImageOf, runControls, settingSpec, useParts } from "./cardparts.js";
import { itemSurface } from "./surface.js";

let KIT = null;

// `core`: NODES and what a body asks of the shell; `describe`, `t`; `keeper`: the shell's keeper over a result;
// `template`: the template functions.
export function useCards(kit) {
  KIT = kit;
  useParts(kit);
}

// The kit of the worker the body runs in, its words as they are now.
const useKit = (fw, api) =>
  useCards({ core: fw.core, describe: fw.describe, t: fw.core.t, keeper: fw.keeper, template: cardKit(api, fw.core.t) });

// The run definition of an item of `type` with what its config's groups say of it (runlib.js): null where the plugin gave
// no config for it.
function runDefFor(configs, type) {
  if (!configs[type]) return null;
  const run = runFor(configs[type], type);
  if (!run.groups) return run;
  const hooks = groupedHooks(run.groups);
  return { ...run, sorting: run.sorting || hooks.sorting, output: { ...hooks.output, ...run.output } };
}

// The keys and lists a run of an item is made of: the shared ones, its settings' (what its run action reads besides them)
// and its own (`run.keys`); only what its type declares is written.
function shapeFor(def, runDef) {
  const properties = def.properties || {};
  const read = Object.values(def.actions?.run?.inputs || {}).filter((one) => typeof one === "string");
  return () => ({
    keys: [...new Set([...RUN_KEYS, ...ownRunKeys(read, properties), ...(runDef.run?.keys || [])])],
    docs: [...RUN_DOCS, ...(runDef.run?.docs || [])],
    holds: (key) => Object.hasOwn(properties, key),
  });
}

// The parameter bound to a property: its key, "" where the parameter is not bound to one.
const boundKey = (desc, arg) => (typeof desc.params.binds?.[arg] === "string" ? desc.params.binds[arg] : "");
// A write from outside the control's own edit (a button, what arrives later): through the bind, as the body's own writes
// go -- saved, and drawn again where it is read -- else the control's own state.
const store = (desc, arg, value) => desc.set(arg, value);

// An answer of a server older than this is asked again where a row checks it.
const RECHECK_MS = 10000;

const isRecord = (value) => !!value && typeof value === "object" && !Array.isArray(value);

// ---- outputs made before they were kept ----------------------------------
// Outputs made before they were kept here (or while ComfyUI could not hand them over) still point at ComfyUI. Where an item's
// results are drawn, they are asked for again -- at most once a minute each, so a ComfyUI that is not running costs a line in
// the network log and nothing else -- and the copy, once there is one, takes the place of the reference.
const HEALED = new Map();
const HEAL_EVERY_MS = 60 * 1000;
const unkept = (one) => one && (one.kind === "image" || one.kind === "mesh") && one.ref && !one.src;
const healKey = (ref) => `${ref.type || "output"}/${ref.subfolder || ""}/${ref.filename}`;
async function healOutputs(desc) {
  const { api, item } = desc;
  if (JOBS.has(item.id)) return;
  const now = Date.now();
  const todo = (desc.params.results || []).filter(unkept).filter((one) => now - (HEALED.get(healKey(one.ref)) || 0) > HEAL_EVERY_MS);
  if (!todo.length) return;
  for (const one of todo) HEALED.set(healKey(one.ref), now);
  const kept = new Map();
  await Promise.all(
    todo.map(async (one) => {
      const src = await api.comfy.keep(one.ref).catch(() => null);
      if (src) kept.set(healKey(one.ref), src);
    })
  );
  if (!kept.size) return;
  // The results as they are now: the run may have made new ones meanwhile.
  store(desc, "results", (desc.params.results || []).map((one) => (unkept(one) && kept.has(healKey(one.ref)) ? { ...one, src: kept.get(healKey(one.ref)) } : one)));
}

// ---- tags ------------------------------------------------------------------
// An answer that is tags (a tagger's: a picture's prompt, image_to_prompt) shown as the tag list it is: one card, the run
// while it is empty and the way to put it away once it is not, the tags as badges, and its grip carrying them as a tag list.
function tagsCard(api, { text, empty, onRun, runTitle, running, onClear, presets, port }) {
  const { core: { NODES }, describe, t } = KIT;
  const tags = tagEntries(String(text || "").split(/,|\n/));
  const tools =
    !tags.length && onRun
      ? [{ key: "run", verb: "run", primary: true, title: runTitle || "", disabled: Boolean(running), run: () => onRun() }]
      : [];
  const badges = (key, line) =>
    NODES.control(key, {
      control: "badges",
      bare: true,
      line,
      desc: describe({ type: "list", each: { type: "prompt.tag" }, readonly: true, read: () => tags }, { api, key: line ? "output-tags-peek" : "output-tags", label: t("comfyrun.prop.outputTags") }),
    });
  return NODES.listCard("tags", tags.length ? [badges("tags", false)] : [], {
    tools,
    port,
    empty,
    onDiscard: tags.length ? onClear : null,
    peek: tags.length ? [badges("peek", true)] : [],
    ...(presets && tags.length ? { presets } : {}),
  });
}

// ---- groups ----------------------------------------------------------------
// An answer that is named tag lists (`groups` of the item's config: a model's sorting of a tagger's tags), as the shell's
// own cards: a card that is the list -- the run, and once there is an answer the way to put it away, and the grip that
// carries every group (the property `groups.port`, its elements' ids `groups.ids` and the name) -- and in it a card for
// each group: its name and how many tags in the header, "keep these as a prompt part" among its buttons, and the tags as
// badges. A badge is dragged from one group's card to another's: the model's answer is a first draft, and moving
// "smiling" from appearance to pose should cost one drag rather than a retype. What comes back out is the groups, so a
// move is a write like any other -- the results are the runner's (`setResults`).
//
// The cards are the answer's groups, in the order it gave them: none before there is an answer. Null where there is no
// answer and the item is set not to sort: its answer is then the tags, drawn as any tagger's are.
export function groupsCard(api, groups, runner, { results, waiting, running, emptyAction, onClear, setResults, port }) {
  const { core, describe } = KIT;
  const { NODES } = core;
  const sorted = results.filter((one) => one.kind === groups.kind);
  if (!sorted.length && groupsOff(groups, (key) => valueIn(runner, key))) return null;
  const answered = sorted.length ? sorted[0].groups || [] : [];
  const all = answerGroups(answered);
  const hasAnswer = answered.length > 0;
  const move = (index, from, to) => {
    if (from === to) return;
    const next = all.map((group) => ({ category: group.category, tags: [...group.tags] }));
    const source = next.find((group) => group.category === from);
    const target = next.find((group) => group.category === to);
    if (!source || !target) return;
    const [tag] = source.tags.splice(index, 1);
    if (tag === undefined) return;
    target.tags.push(tag);
    setResults(results.map((one) => (one === sorted[0] ? { ...one, groups: next } : { ...one })));
  };
  const at = { item: port.item, key: groups.port };
  const cards = all.map((group) => {
    const id = `${groups.ids || ""}${group.category}`;
    // The tags of one group, kept as a prompt part tagged with its name: from a chooser that only keeps.
    const keep = () =>
      describe(
        { type: "prompt.part", readonly: true, read: () => ({ name: group.category, tags: tagEntries(group.tags) }), presetTags: [group.category] },
        { api, key: `${runner.id}-keep-${group.category}`, label: group.category }
      );
    return NODES.card(
      `group-${group.category}`,
      `${group.category} (${group.tags.length})`,
      [
        NODES.control(`tags-${group.category}`, {
          control: "badges",
          bare: true,
          moveKey: group.category,
          onMove: move,
          desc: describe({ type: "list", each: { type: "prompt.tag" }, readonly: true, read: () => tagEntries(group.tags) }, { api, key: id, label: group.category }),
        }),
      ],
      [],
      {
        icon: "tag",
        presets: group.tags.length ? keep() : null,
        // Carried as what it is: a named tag list (its tags, where only a tag list is taken).
        port: core.portAt(at, id),
      }
    );
  });
  // Empty, the run; with an answer, the way to put it away (the card's own delete) -- one or the other.
  const tools =
    !hasAnswer && emptyAction
      ? [{ key: "run", verb: "run", primary: true, title: emptyAction.title || "", disabled: Boolean(running), run: () => emptyAction.run() }]
      : [];
  return [NODES.listCard("groups", cards, { tools, list: true, port: at, empty: waiting, onDiscard: hasAnswer ? onClear : null })];
}

// ---- what a run made -------------------------------------------------------
// The images on a stage the shape of the output -- the size asked for until there is a picture -- and any text under it. A
// tool that reads no picture back gets no stage, only its text.
async function resultNodes(api, {
  results, tpl, size, running, emptyAction, onClear, shown, setShown, textPresets, imagePresets,
  // The card of an answer the item draws itself (its `card`), given what the item is shown with. Where there is one, it is the
  // answer's card: no text or tags card beside it.
  card,
  // Whether the answer is tags (a tagger's).
  tagsOnly,
  // Whether neither the template nor the item says yet what it makes.
  unknown,
  item,
  // The read block whose picture is not an output of its own but goes over the first (a panorama's depth map).
  overlayKey,
  // The property whose value the card's grip carries, when the item's output is a value of its own type (a panorama with its
  // depth, not the picture of it).
  portKey,
}) {
  const { core: { NODES }, t, template: { blocksOf } } = KIT;
  const writes = (kind) => blocksOf(tpl).some((block) => block.direction === "write" && kind(block.kind));
  // Until a sandboxed item's worker has made its template, what kind of card its answer goes in is not known: only an
  // item that hands a picture on (it has an `output`) gets its stage already, another its cards a beat later.
  if (unknown) return card ? card({ results, waiting: t("comfyrun.value.noOutput"), running, emptyAction, onClear, port: { item } }) || [] : [];
  const readsImage = readsImageOf(tpl);
  const [width, height] = Array.isArray(size) ? size : [1024, 1024];
  const overlaid = overlayKey ? results.find((result) => result.kind === "image" && result.key === overlayKey) : null;
  const images = await Promise.all(
    results.filter((result) => result.kind === "image" && !(overlayKey && result.key === overlayKey)).map((result) => addressOf(api, result))
  );
  const texts = results.filter((result) => result.kind === "text");
  const waiting = t(running ? "comfyrun.value.running" : "comfyrun.value.noOutput");
  const own = card ? card({ results, waiting, running, emptyAction, onClear, port: { item } }) : null;
  return [
    ...(readsImage
      ? [
          NODES.control("stage", {
            control: "imagecard",
            // A video carried as a video, several pictures as the list.
            port: {
              item,
              key:
                portKey ||
                (images.length && /\.(webm|mp4|m4v|mov|mkv)($|[?&#])/i.test(images[0])
                  ? "outputVideo"
                  : images.length > 1
                    ? "outputs"
                    : "output"),
            },
            // Unset until toggled: the image card's default (small).
            full: shown("stage").full,
            onFull: (value) => setShown("stage", { full: value }),
            images,
            // Several pictures (a batch) are looked at one at a time, turned by the card's pager.
            paged: images.length > 1,
            overlay: overlaid && images.length === 1 ? await addressOf(api, overlaid) : "",
            width,
            height,
            // Only when the size is the tool's to be asked for: a background removal's output is its input's size, and a number
            // here would say otherwise.
            showSize: writes(isSize),
            busy: running,
            empty: waiting,
            fill: false,
            emptyAction,
            onClear: images.length ? onClear : null,
            ...(imagePresets ? { onPresets: imagePresets } : {}),
          }),
        ]
      : []),
    // An item that answers in a shape of its own draws it (a sorting step: a card of groups, empty with the run until there is
    // an answer, then one card to each group the answer gave). Its own header carries the run and the clear.
    ...(own || []),
    // One card, whether or not there is anything in it yet: an output is where the answer will be, and the run is in the card's
    // own header, so the card has to be there. An answer that is tags: the tag list.
    ...(!readsImage && !own && tagsOnly
      ? [
          tagsCard(api, {
            port: { item, key: "outputTags" },
            text: texts.length ? texts[0].text : "",
            empty: waiting,
            onRun: emptyAction ? emptyAction.run : null,
            runTitle: emptyAction ? emptyAction.title : "",
            running,
            onClear,
            presets: textPresets,
          }),
        ]
      : []),
    ...(readsImage || own || tagsOnly
      ? []
      : (texts.length ? texts : [{ text: "" }]).map((result, index) =>
          NODES.control(`text-${index}`, {
            control: "outputtext",
            port: index === 0 ? { item, key: "outputText" } : null,
            text: result.text || "",
            empty: waiting,
            onRun: emptyAction ? emptyAction.run : null,
            runTitle: emptyAction ? emptyAction.title : "",
            running,
            full: shown(`out-${index}`).full !== false,
            onFull: (value) => setShown(`out-${index}`, { full: value }),
            onClear,
            onPresets: textPresets,
          })
        )),
  ];
}

// ---- comfyrun.output: what the item made, and the run -------------------------
async function outputNodesOf(desc, runDef, entry) {
  const { api, item, params } = desc;
  const { core, describe, t, keeper, template: { coerceTemplate, blocksOf } } = KIT;
  healOutputs(desc);
  const run = params.run || "";
  const results = params.results || [];
  const status = run ? await api.items.actionStatus(item.id, run) : null;
  const running = Boolean(run) && (JOBS.has(item.id) || status?.state === "busy");
  const controls = runControls(api, item.id, { status: desc.status }, run || "run");
  // In the middle of the empty stage, promptmanager's way: run while there is nothing to show, cancel while something is on
  // its way. Once there is an output, its close button takes it away and the run button comes back.
  const emptyAction = !run
    ? null
    : running
      ? { verb: "cancel", title: t("comfyrun.action.cancel"), run: () => controls.cancel() }
      : {
          verb: "run",
          // What stands in the way, said on the button.
          title: blockedLine(status) || t("comfyrun.action.runTitle"),
          run: () => controls.run(),
        };
  // Putting the output away: the action of the item that does it.
  const onClear = params.clear ? () => api.items.runAction(item.id, params.clear) : null;
  // What the control shows of each of its cards (full or small), kept by key.
  const views = params.views || [];
  const shown = (key) => views.find((one) => one.key === key) || {};
  const setShown = (key, patch) => {
    const now = desc.params.views || [];
    store(desc, "views", [...now.filter((one) => one.key !== key), { ...(now.find((one) => one.key === key) || {}), key, ...patch }]);
  };

  // What a kept output is saved as, from what the template says it reads back. A prompt becomes a prompt part --
  // split on the commas, because that is what a part is made of and what lets a slot weight the pieces -- and anything else
  // becomes the string it is.
  const tool = coerceTemplate(valueIn(entry, "template"));
  const reads = blocksOf(tool).find((block) => block.direction === "read" && !isImage(block.kind) && !isVideo(block.kind));
  const answer = results.find((one) => one.kind === "text");
  const asPrompt = Boolean(reads && /^value\.prompt/.test(reads.kind));
  // What it made is only kept from here, never loaded into: a chooser over a value that is only read.
  const keepOnly = (key, type, label, read, tags = []) =>
    describe({ type, readonly: true, read, presetTags: tags }, { api, key: `${item.id}-${key}`, label });
  const textPresets =
    answer && answer.text
      ? asPrompt
        ? keepOnly("keepPrompt", "prompt.part", t("comfyrun.prop.output"), () => ({ name: "", tags: tagEntries(answer.text.split(",").map((one) => one.trim()).filter(Boolean)) }))
        : keepOnly("keepText", "string", t("comfyrun.prop.output"), () => answer.text)
      : null;
  // The property the card's grip carries in place of the picture (`port`, bound to it).
  const portKey = boundKey(desc, "port");
  // That value as it is when the keeper is opened, to be kept whole, with what its property says of it.
  const keptWhole = () => {
    const held = portKey && entry.properties.find((one) => one.key === portKey);
    const value = held ? held.value : null;
    return value ? { kept: { name: "", kind: held.kind || held.type, value: clone(value) }, note: held.params?.hint || "" } : {};
  };
  // A picture it made is kept with the keeper -- the preview's own child window for this -- where the name and what to keep it
  // as are chosen while looking at it.
  const made = results.find((one) => one.kind === "image" && one.ref);
  const madeAt = made ? await addressOf(api, made) : "";
  // The picture shown when kept whole: the first the run made.
  const imagePresets = made && keeper ? keeper({ src: madeAt, shown: madeAt, ...keptWhole() }) : null;

  // The card of an answer the item draws itself, where its run says one (`output.card`), or of one that is named groups.
  const said = runDef.output?.card || (runDef.groups ? (_api, _entry, view) => groupsCard(api, runDef.groups, entry, view) : null);
  const drawn = said ? (view) => said(api, entry, view) : null;

  return resultNodes(api, {
    results,
    tpl: tool,
    size: valueIn(entry, "size"),
    running,
    emptyAction,
    onClear,
    shown,
    setShown,
    textPresets,
    imagePresets,
    overlayKey: params.overlay || "",
    portKey,
    item: item.id,
    unknown: notMade(valueIn(entry, "template")) && !entry.properties.some((one) => one.key === "output"),
    // A tagger's answer is tags: it reads a prompt back.
    tagsOnly: blocksOf(tool).some((block) => block.direction === "read" && block.kind === "value.prompt_single"),
    // What the item draws of its own answer, where it has one. A change it makes to the answer edits the results, the way
    // clearing them does.
    card: drawn ? (view) => drawn({ ...view, setResults: (next) => store(desc, "results", next) }) : null,
  });
}

// ---- saved runs: the window's presets -----------------------------------------
// Loaded into the item, and made from it -- the picker's first tile is "these, as they are now". The same loader from the
// window's title bar, which is where an item's presets are one press away whatever is scrolled out of sight.
function presetsNode(desc, runDef, def) {
  const { core, describe, t } = KIT;
  const { api, item } = desc;
  const shape = shapeFor(def, runDef);
  const runPresets = describe(
    {
      type: "comfyrun.runpreset",
      control: "preset",
      inner: "none",
      read: () => null,
      // A history entry without when and how long: the item, the template and what went in (`run`), and what it made.
      presetValue: async () => {
        const entry = await api.items.get(item.id);
        const run = snapshotFrom(shape, entry, { withImage: true });
        if (!run) return null;
        const template = valueIn(entry, "template");
        return {
          app: item.type,
          template: t((template && template.name) || ""),
          summary: runSummary(await partsValue(api, run.parts), run),
          run,
          results: clone(valueIn(entry, "results") || []),
        };
      },
      // Another item's is not loaded: what is here is not that preset's.
      presetAccepts: { app: item.type },
      write: async (_api, value) => {
        if (!value || !isRecord(value.run)) return;
        // Sent one after the other without waiting in between: they arrive together, as one change.
        const writes = snapshotWrites(shape, item.type, value.run).map(({ key, value: held }) => api.items.set(item.id, key, held));
        writes.push(api.items.set(item.id, "results", Array.isArray(value.results) ? clone(value.results) : []));
        await Promise.all(writes);
      },
    },
    { api, key: `${item.id}-runpreset`, label: t("comfyrun.vtype.runpreset") }
  );
  return core.itemPresets(runPresets, { groups: [def.label ? t(def.label) : item.type] });
}

// ---- comfyrun.problems: what the template is missing ----------------------------
// Said where it is put right. The environment's half (a node or a model file this ComfyUI does not have) is the rows of the item bar,
// which ask this control for it (`probes` below).
async function problemsNodesOf(desc) {
  const { core: { NODES }, template: { coerceTemplate, problemsOf } } = KIT;
  const tpl = coerceTemplate(desc.params.template);
  const problems = problemsOf(tpl);
  return problems.length && Object.keys(tpl.blocks).length ? [NODES.card("problems-content", "", [], [NODES.warning(problems.join(" / "), "problems")])] : [];
}

// Which model the files of these inputs are for, asked of the server where the engine's model is said.
const wantModelsFor = (api, sources, family, refresh) => family && wantMadeFor(api, sources.filter((source) => source && judged(source)).map(kindOf), refresh);

// ---- comfyrun.settings: the settings a template opens up ----------------------
// A setting that does not count now (its `when`) is not drawn; it keeps its value and is sent all the same.
const shownSettings = (tpl, held) => tpl.settings.filter((setting) => isShown(setting, tpl.settings, held));

// Choices for settings that take them from ComfyUI, fetched once per page; the row is a text field until they arrive. The
// cache is readiness's, which is also asking about these inputs. `loras`: the property of the LoRAs, if there is one.
function wantSettingChoices(api, tpl, held, loras, refresh) {
  if (tpl.workflow.platform !== "comfyui") return;
  wantChoices(api, [...shownSettings(tpl, held).map((setting) => setting.options_source).filter(Boolean), ...(loras ? [LORA_SOURCE] : [])], refresh);
}

// Every row's edit writes through the control's binds, inside its own edit, which saves it and draws what reads it. A value
// written is kept here too, so that a row reads what it wrote before the next draw.
async function settingsNodesOf(desc, runDef, def) {
  const { api, item, params } = desc;
  const { core, describe, t, template: { coerceTemplate } } = KIT;
  const { NODES } = core;
  const tpl = coerceTemplate(params.template);
  const entry = await api.items.get(item.id);
  const now = { values: params.values || [], seed: params.seed, randomSeed: params.randomSeed, loras: params.loras };
  const write = (arg, value) => {
    now[arg] = value;
    desc.set(arg, value);
  };
  // The settings as they are when one is written: what the item holds by then, or what was written here and is not there yet.
  let given = JSON.stringify(params.values);
  const valuesNow = () => {
    const held = JSON.stringify(desc.params.values);
    if (held !== given) now.values = desc.params.values || [];
    given = held;
    return now.values;
  };
  // The property the LoRAs of the engine in use are in: the one bound, or, of a set bound engine by engine
  // (`loras: { engine: bind }`), the one the item says this engine's are in. Of a set, only its own entry is written.
  const lorasBinds = desc.params.binds?.loras;
  const lorasProp = isRecord(lorasBinds) ? runDef.lorasPropFor?.((key) => valueIn(entry, key)) : "";
  const lorasEngine = lorasProp ? Object.keys(lorasBinds).find((engine) => lorasBinds[engine] === lorasProp) : "";
  const lorasKey = lorasEngine ? lorasProp : boundKey(desc, "loras");
  const loras = () => (lorasEngine ? (now.loras || {})[lorasEngine] : now.loras);
  const writeLoras = (value) => {
    if (!lorasEngine) return write("loras", value);
    now.loras = { ...now.loras, [lorasEngine]: value };
    desc.set("loras", { [lorasEngine]: value });
  };
  // One of the item's own properties as a row of a table that is not its whole property table, read and written through the
  // parameter bound to it.
  const row = (arg) => {
    const key = boundKey(desc, arg);
    const spec = def.properties[key];
    return describe(
      { ...spec, rowPort: { item: item.id, key }, read: () => now[arg], write: (_api, value) => write(arg, value) },
      { api, key: `${item.id}-${key}`, label: t(spec.label) }
    );
  };
  const nodes = [];
  // The values the settings' rows are bound to are the item's own.
  const valueOf = (key) => valueIn(entry, key);
  const held = () => settingsView(now.values, tpl.settings, valueOf);
  const platform = tpl.workflow.platform;
  const openedUp = shownSettings(tpl, held());
  wantSettingChoices(api, tpl, held(), lorasKey, () => core.refreshAll());
  const family = platform === "comfyui" ? runDef.familyFor?.(valueOf) || "" : "";
  wantModelsFor(api, [...openedUp.map((setting) => setting.options_source), ...(lorasKey ? [LORA_SOURCE] : [])], family, () => core.refreshAll());

  // One editor per setting the template opened up.
  const rows = openedUp.map((setting) => {
    const id = idOf(setting);
    // A row of a property of the item is that property's port: while it follows a link it cannot be typed into, and the
    // row says linked or shared as any property's does.
    const key = setting.prop || "";
    return describe(
      {
        ...settingSpec(setting, family),
        ...(key ? { rowPort: { item: item.id, key } } : {}),
        read: () => {
          const entry = held().find((one) => one.id === id);
          return entry ? entry.value : setting.default;
        },
        write: (_api, value) => {
          if (!setting.prop) return write("values", settingsWrite(valuesNow(), setting, value));
          return api.items.set(item.id, setting.prop, value);
        },
      },
      // Keyed by template too: a different template's setting on the same node input is a different thing to edit.
      { api, key: `${item.id}-${tpl.name}-${id}-${settingSpec(setting).type}`, label: t(setting.label || setting.input_key) }
    );
  });
  // Grouped the way the template groups them, in the order the groups first appear: a model, its LoRAs and the sampler are
  // three things. Settings in no group come first, untitled.
  const groups = [];
  openedUp.forEach((setting, index) => {
    const name = setting.group || "";
    let group = groups.find((one) => one.name === name);
    if (!group) groups.push((group = { name, rows: [] }));
    group.rows.push(rows[index]);
  });
  groups.sort((a, b) => (a.name ? 1 : 0) - (b.name ? 1 : 0));
  nodes.push(...groups.map((group, index) =>
    group.name
      ? NODES.section(`group-${index}`, t(group.name), [NODES.props(`settings-${index}`, group.rows)])
      : NODES.props(`settings-${index}`, group.rows)
  ));
  // The LoRA list, under the template's settings (loras.js). The engine's own property: its default is the engine's own list,
  // and the template is made from what it holds.
  if (lorasKey && platform === "comfyui") {
    const spec = def.properties[lorasKey];
    nodes.push(
      NODES.control("loras", {
        desc: describe(
          { type: "comfyrun.loras", default: spec.default ?? [], family, rowPort: { item: item.id, key: lorasKey }, read: () => (Array.isArray(loras()) ? loras() : spec.default ?? []), write: (_api, value) => writeLoras(value) },
          { api, key: `${item.id}-loras`, label: t("comfyrun.section.loras") }
        ),
      })
    );
  }
  // The seed and the random-seed switch: two rows of one table. Last, under the template's own settings, because unlike them
  // they are not the template's -- and only where there is a seed to set: a workflow with none would otherwise show a field
  // that changes nothing.
  const decided = new Set([...tpl.settings, ...tpl.fixed].map(idOf));
  const hasSeed =
    platform === "comfyui" &&
    Object.entries(tpl.workflow.graph || {}).some(([nodeId, node]) =>
      SEED_KEYS.some((key) => typeof node.inputs[key] === "number" && !decided.has(`${nodeId}::${key}`))
    );
  if (hasSeed && boundKey(desc, "seed") && boundKey(desc, "randomSeed")) {
    nodes.push(NODES.props("seed-row", [row("randomSeed"), row("seed")]));
  }
  return nodes;
}

/** What a plugin whose items place these controls exports: { nodes, surfaces, probes }. `configs`: item type -> the run
 * config its actions run with (lib:comfyrun.run). */
export function runCards(configs) {
  // The presets of saved runs come with the output: where the output is, they are how it is put back.
  const output = async (desc) => {
    const runDef = runDefFor(configs, desc.item.type);
    if (!runDef) return [];
    const def = desc.api.declarations.item(desc.item.type);
    const entry = await desc.api.items.get(desc.item.id);
    return [presetsNode(desc, runDef, def), ...(await outputNodesOf(desc, runDef, entry))];
  };
  const settings = async (desc) => {
    const runDef = runDefFor(configs, desc.item.type);
    return runDef ? settingsNodesOf(desc, runDef, desc.api.declarations.item(desc.item.type)) : [];
  };
  const kitted = (body) => (fw) => (desc) => {
    useKit(fw, desc.api);
    return body(desc);
  };
  return {
    nodes: {
      "comfyrun.problems": kitted((desc) => problemsNodesOf(desc)),
      "comfyrun.output": kitted(output),
      "comfyrun.settings": kitted(settings),
      "comfyrun.loralist": kitted((desc) => {
        // (Over a value shown elsewhere there are no run settings to have asked for the names.)
        wantChoices(desc.api, [LORA_SOURCE], () => KIT.core.refreshAll());
        return loraNodes(KIT, desc);
      }),
    },
    // What the window's connected-software rows check beside the connection, for the program a row is about: the
    // template's own problems, the nodes its graph names and the models its settings name. Waited for: the rows are not
    // asked again by themselves.
    probes: {
      "comfyrun.problems": (fw) => async ({ api, item, params, service }) => {
        useKit(fw, api);
        const { template: { coerceTemplate } } = KIT;
        if (notMade(params.template)) return { checks: [], refresh: () => {} };
        const tpl = coerceTemplate(params.template);
        const entry = await api.items.get(item.id);
        const held = settingsView(params.settings || [], tpl.settings, (key) => valueIn(entry, key));
        forgetOlder(RECHECK_MS);
        for (;;) {
          const ready = readinessOf(api, params.template, held, () => {}, { pictureOf: picturesOfItem(runDefFor(configs, item.type), entry), ...(params.ollama ? { ollama: { model: params.ollama } } : {}) });
          // Asked again, what is drawn of it (the missing files, the choices) is drawn again too.
          const refresh = () => {
            ready.refresh();
            KIT.core.refreshAll();
          };
          if (!loading()) return { checks: checksFor(ready, service), refresh };
          await loading();
        }
      },
    },
    // What a chain presses, sets and reads of an item whose output card has a run button: the whole of it, under the names
    // a saved chain keeps.
    surfaces: {
      "comfyrun.output": (fw) => async ({ api, item, params }) => {
        useKit(fw, api);
        const runDef = runDefFor(configs, item.type);
        return params.run && runDef ? itemSurface({ kit: KIT, api, itemId: item.id, runDef, def: api.declarations.item(item.type) }) : null;
      },
    },
  };
}
