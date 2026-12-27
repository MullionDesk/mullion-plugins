/* A run item as the shell's appSurface sees it: the run, the inputs its run settings take and what it made -- what a chain
 * (plugins/chain) presses, sets and reads, under the names a saved chain keeps. Said by the output card's `surfaces`
 * (cards.js, lib:comfyrun.cards), in the worker of the item's own plugin: of the item as it was when said. */

import { blockedLine, addressOf, readsImageOf, runControls, settingSpec } from "./cardparts.js";
import { wantChoices, loading } from "./readiness.js";
import { PICTURES, SEED_KEYS, isKeyframe, isParts, isPicture, isSize, listOfSlot, valueIn } from "./run.js";
import { textPropOf, wordsOf } from "./runconfig.js";
import { RUN_PROPS } from "./runprops.js";
import { isShown, idOf, settingsView, settingsWrite } from "./settings.js";
import { lastSaid, problemsOfItem, writesOfRun } from "./runlib.js";

// The spec an input is edited with, without what reads and writes it (the host's own do that).
const bare = (spec) => {
  const { read, write, placed, label, computed, ...rest } = spec || {};
  return rest;
};

/** The surface of item `itemId` as it is now. `kit`: cards.js's; `runDef`: its run definition; `def`: its type as
 * declared. */
export async function itemSurface({ kit, api, itemId, runDef, def }) {
  const { t, template: { coerceTemplate, blocksOf, blockLabel } } = kit;
  const app = await api.items.get(itemId);
  if (!app) return { exclusive: true };
  const tpl = coerceTemplate(valueIn(app, "template"));
  // The properties of the item's own that a run keeps (its `run.keys`) which it declares.
  const ownKeys = (runDef.run?.keys || []).filter((key) => def.properties?.[key]);
  const textMode = Boolean(runDef.promptText);
  const held = settingsView(valueIn(app, "settings"), tpl.settings, (key) => valueIn(app, key));
  // What there is to choose from, where ComfyUI says it: asked for and waited for, as nothing says it again later.
  if (tpl.workflow.platform === "comfyui") {
    wantChoices(api, tpl.settings.filter((setting) => isShown(setting, tpl.settings, held)).map((setting) => setting.options_source).filter(Boolean), () => {});
    await loading();
  }

  // Every run setting the item has that a card could offer, in the order the run settings show them: what the tool takes,
  // what the item itself keeps with a run (a model it asks afterwards), the seed, then the template's own.
  function fields() {
    const out = [];
    let text = false;
    for (const block of blocksOf(tpl)) {
      if (block.direction !== "write") continue;
      if (isParts(block.kind)) out.push({ key: `parts:${block.key}`, label: blockLabel(block.key) });
      else if (isPicture(block.kind)) {
        const slot = PICTURES.find(([key]) => key === block.prop);
        // One this template does not use is not offered (see the inputs), nor one kept in an image list.
        if (block.optional && !Object.values(block.to).some(Boolean)) continue;
        const listsHere = runDef.pictureListsFor ? runDef.pictureListsFor((name) => valueIn(app, name)) : runDef.pictureLists;
        if (slot && listOfSlot(listsHere, slot[0])) continue;
        if (slot) out.push({ key: slot[0], label: blockLabel(block.key) });
        if (slot && slot[2] && isKeyframe(block.kind)) out.push({ key: slot[2], label: t(`comfyrun.prop.${slot[2]}`) });
      } else if (isSize(block.kind)) out.push({ key: "size", label: t("comfyrun.prop.size") });
      else if (!text) {
        text = true;
        out.push({ key: "text", label: blockLabel(block.key) });
      }
    }
    for (const key of ownKeys) out.push({ key, label: t(def.properties[key].label) });
    const decided = new Set([...tpl.settings, ...tpl.fixed].map(idOf));
    const hasSeed =
      tpl.workflow.platform === "comfyui" &&
      Object.entries(tpl.workflow.graph || {}).some(([nodeId, node]) =>
        SEED_KEYS.some((key) => typeof node.inputs[key] === "number" && !decided.has(`${nodeId}::${key}`))
      );
    if (hasSeed) {
      out.push({ key: "seed", label: t("comfyrun.prop.seed") });
      out.push({ key: "randomSeed", label: t("comfyrun.prop.randomSeed") });
    }
    for (const setting of tpl.settings) {
      out.push({ key: `setting:${idOf(setting)}`, label: t(setting.label || setting.input_key), group: t(setting.group || "") });
    }
    return out;
  }

  // ---- an item, driven by a host that is not a window --------------------
  // Which inputs it takes and of what kind: the chain's vocabulary for converting a carried value into the input --
  //   image  a picture            text   a line or paragraph
  //   promptlist  prompt parts    size   [width, height]
  //   number / boolean / value    a seed, the dice, a detailed setting
  const frameKeys = new Set(PICTURES.map((one) => one[2]).filter(Boolean));
  const settingOf = (id) => tpl.settings.find((one) => idOf(one) === id);
  function kindOf(key) {
    if (key.startsWith("parts:")) return textMode ? "text" : "list:prompt.slot";
    if (PICTURES.some((one) => one[0] === key)) return "image";
    if (key === "text") return "text";
    if (ownKeys.includes(key)) {
      const type = def.properties[key].type;
      return type === "number" ? "number" : type === "boolean" ? "boolean" : "text";
    }
    if (key === "size") return "size";
    if (key === "seed" || frameKeys.has(key)) return "number";
    if (key === "randomSeed") return "boolean";
    if (key.startsWith("setting:")) return settingOf(key.slice("setting:".length)) ? "value" : "";
    return "";
  }

  // Put one value into one input. `value` is already of the input's kind.
  async function setInput(key, value) {
    const set = (name, next) => api.items.set(itemId, name, next);
    if (key.startsWith("parts:")) {
      const block = key.slice("parts:".length);
      if (textMode) return set(textPropOf(block), String(value ?? ""));
      const docProp = block === "negative_prompts" ? "negativeParts" : "parts";
      const slots = Array.isArray(value)
        ? value
        : String(value ?? "").trim()
          ? [{ kind: "text", tags: [], text: String(value), weight: 1 }]
          : [];
      return set(docProp, slots);
    }
    const picture = PICTURES.find(([one]) => one === key);
    if (picture) return Promise.all([set(key, String(value || "")), set(picture[1], value ? "chain-input.png" : "")]);
    if (key.startsWith("setting:")) {
      const setting = settingOf(key.slice("setting:".length));
      if (!setting) throw new Error(key);
      let next = value;
      if (typeof setting.default === "number") next = Number(value);
      else if (typeof setting.default === "boolean") next = value === true || /^(1|true|on|yes)$/i.test(String(value));
      if (setting.prop) return set(setting.prop, next);
      // (The list as it is now: another setting may have been set since this was said.)
      return set("settings", settingsWrite(valueIn(await api.items.get(itemId), "settings"), setting, next));
    }
    if (key === "size") return set("size", Array.isArray(value) ? value.map((one) => Math.max(1, Math.round(Number(one) || 0))) : valueIn(app, "size"));
    if (key === "seed" || frameKeys.has(key)) return set(key, Number(value) || 0);
    if (key === "randomSeed") return set(key, value === true);
    const own = ownKeys.includes(key) ? def.properties[key].type : "";
    if (own === "number") return set(key, Number(value) || 0);
    if (own === "boolean") return set(key, value === true);
    return set(key, String(value ?? ""));
  }

  // What an input is edited with, as the spec of a property (no value: the host reads and writes its own). `wide` is for
  // one that wants the whole width under a label of its own -- a picture, a list of prompt parts.
  function inputSpec(key) {
    // The spec the item edits the property with, as it is: what it is drawn as in the item is what it is drawn as
    // wherever it is set from.
    if (key.startsWith("parts:")) {
      if (textMode) return { spec: bare(RUN_PROPS[textPropOf(key.slice(6))]), wide: true };
      return { spec: { type: "list", each: { type: "prompt.slot" }, control: "listof" }, wide: true };
    }
    // Drawn in the item as an image input (see pictureSection).
    if (PICTURES.some(([one]) => one === key)) return { spec: { ...bare(RUN_PROPS[key] || RUN_PROPS.image), control: "imageinput", defaultFull: true }, wide: true };
    if (key.startsWith("setting:")) {
      const setting = settingOf(key.slice("setting:".length));
      return setting ? { spec: settingSpec(setting) } : null;
    }
    if (ownKeys.includes(key)) return { spec: bare(def.properties[key]) };
    if (RUN_PROPS[key]) {
      const spec = bare(RUN_PROPS[key]);
      // A text drawn as a card of its own in the run settings stays one.
      return { spec, wide: ["texteditor", "textarea"].includes(spec.control) };
    }
    return null;
  }

  // What the item last made, in the shapes a card shows and a host reads: the pictures, and the words -- an answer of
  // another kind (sorted tags) counted as its words.
  async function outputOf(entry) {
    const results = valueIn(entry, "results") || [];
    const images = await Promise.all(results.filter((one) => one.kind === "image" && one.ref).map((one) => addressOf(api, one)));
    const texts = results.filter((one) => one.kind === "text").map((one) => one.text).filter(Boolean);
    const words = [...texts, ...results.flatMap((one) => wordsOf(runDef, one) || [])];
    return { images, texts, text: words.join(", "), empty: !results.length };
  }

  // Run it and wait. Throws what stopped it: whoever pressed reads why.
  async function run() {
    const controls = runControls(api, itemId, { status: () => {} });
    // What stands in the way is the action's to say (its `ready`).
    const status = await api.items.actionStatus(itemId, "run");
    if (status.state === "blocked") throw new Error(blockedLine(status));
    await controls.clear();
    // Cancelled from the item: said so, not as a run that left nothing.
    const ran = await controls.run();
    if (ran?.state === "cancelled") throw new Error(t("comfyrun.run.cancelled"));
    // Stopped by what only the press found out (a model file that is not there): the action's to say, too.
    if (ran?.state === "blocked") throw new Error(blockedLine(ran));
    if ((await outputOf(await api.items.get(itemId))).empty) throw new Error(lastSaid(itemId) || t("comfyrun.run.noResults"));
  }

  const propOf = (key) => {
    if (key.startsWith("parts:")) return textMode ? textPropOf(key.slice(6)) : "";
    if (key.startsWith("setting:")) return "settings";
    return key;
  };
  // Which control of the run settings is this input's: the keys the body draws them under. (`*`: any text.)
  const nodeOf = (key) => {
    if (key.startsWith("parts:")) return [`parts-${key.slice(6)}`, `text-${key.slice(6)}`];
    if (key.startsWith("setting:")) return `${itemId}-*-${key.slice(8)}-*`;
    // A declaration's row is keyed by its property, a row the comfyrun controls draw by the item and the property.
    return [key, `${itemId}-${key}`];
  };

  const made = await outputOf(app);
  // A saved run put into the item's run settings, as whoever drives it asks by setting the input "preset" to what was
  // saved. (The driver reads it: the item's plugin may not read what the user saved.)
  const applySaved = async (saved) => {
    for (const { key, value } of writesOfRun(app.type, runDef, def, saved?.run)) await api.items.set(itemId, key, value);
  };
  return {
    exclusive: true,
    // What stops it from running, asked of the item as it is then.
    problems: async () => problemsOfItem(await api.items.get(itemId), runDef, api, t),
    buttons: [
      // Drawn as the output card's act button, which is also its stop.
      { key: "run", verb: "run", title: t("comfyrun.action.run"), primary: true, node: "output", selector: ".mu-imagecard-act, .mu-imagestage-run", run },
      { key: "cancel", verb: "cancel", title: t("comfyrun.action.cancel"), hidden: true, node: "output", run: () => runControls(api, itemId, { status: () => {} }).cancel() },
    ],
    inputs: [
      // The whole run settings, as one of the runs kept for the app: picked on the window's top bar, where its presets
      // button is. (`presets`: the store the saved ones to choose from are in; setting it takes a saved one's value.)
      { key: "preset", label: t("comfyrun.action.presets"), kind: "preset", spec: { type: "string", presets: "comfyrun.runpreset" }, wide: false, titlebar: true, prop: "", set: applySaved },
      ...fields()
        .map((field) => ({ ...field, kind: kindOf(field.key) }))
        .filter((field) => field.kind)
        .map((field) => {
          const found = inputSpec(field.key);
          return {
            key: field.key,
            // The name the run settings give it: its prompt is "Input prompt" there, where the template calls the block
            // something else.
            label: field.key === "parts:prompts" ? t("comfyrun.section.inputPrompt") : field.group ? `${field.group} · ${field.label}` : field.label,
            kind: field.kind,
            spec: found ? found.spec : { type: "string" },
            wide: Boolean(found && found.wide),
            node: nodeOf(field.key),
            // The run settings property it is written to, for whoever asks if something else feeds it (a prompt editor
            // linked in).
            prop: propOf(field.key),
            set: (value) => setInput(field.key, value),
          };
        }),
    ],
    // What the item makes, as its output card shows it: pictures when the run reads one back, else words.
    outputs: readsImageOf(tpl)
      ? [
          { key: "image", prop: "output", label: t("comfyrun.surface.image"), kind: "image", spec: { type: "image" }, node: ["output"], read: () => made.images[0] || "" },
          { key: "images", prop: "outputs", label: t("comfyrun.surface.images"), kind: "list:picture", spec: { type: "list", each: { type: "picture" } }, node: ["output"], read: () => made.images.map((src, index) => ({ id: String(index), value: { src } })) },
        ]
      : [{ key: "text", prop: "outputText", label: t("comfyrun.surface.text"), kind: "text", spec: { type: "string" }, node: ["output"], read: () => made.text }],
  };
}
