/* Templates -- promptmanager's tool-block layer, ported as a value.
 *
 * A workflow knows its own nodes and nothing about what they are for. A
 * template is what says it: one workflow, and `blocks` -- what the item has
 * to put in and read back, each saying what kind of thing it is and which of
 * the workflow's fields it goes to. Beside the blocks sit the workflow inputs
 * the template opens up as settings, and the ones it pins to a fixed value.
 *
 * The blocks are the builder's to say (each plugin's, beside its graph); what
 * is known here is only the kinds -- how a prompt, a size or a picture is
 * written and read. There is no list of tools.
 *
 *   blocks: { <key>: {
 *     kind        "value.prompt_list", "value.image_size", "value.image", ...
 *     direction   "write" (filled before running) or "read" (where the result comes out)
 *     optional    a run goes on without it
 *     follows     offered only once the picture before it is there
 *     prop        a picture going in: the property that holds it ("image", "image2", ...)
 *     to          { <selector>: { node_id, input_key } } -- absent where the workflow has no place for it
 *   } }
 *
 * A selector is a part of the value that goes to a field of its own: an image
 * size is a width and a height, a keyframe a picture and its frame, anything
 * else the one "value". What is missing is said by `problems()`.
 *
 * `tool` is a name an old saved template carries, only to show it by.
 *
 * The workflow is held as a copy, the way a slot holds a copy of a part: a
 * template is a decision about one graph, and editing the saved workflow
 * afterwards should not quietly change what it points at.
 */

import { selectorsOfKind } from "./run.js";

const VALUE_TYPES = ["string", "integer", "number", "boolean"];
const PROMPT_KINDS = ["value.prompt", "value.prompt_single", "value.prompt_list", "value.composed_prompt"];

// The functions over a template, with `t` the words and `wf` the workflow functions (workflow.js): the page's value type
// and lib:comfyrun.run in a plugin's worker (runlib.js).
export function templateFunctions(t, wf) {
  const { coerceWorkflow, nativeFields, fieldId, nodeCount, isRecord } = wf;

  // A template's blocks, in the order it says them.
  const blocksOf = (template) =>
    Object.entries((template && template.blocks) || {}).map(([key, block]) => ({ ...block, key, to: block.to || {}, selectors: selectorsOfKind(block.kind) }));
  const toolLabel = (tool) => (tool ? t(`comfyrun.tool.${tool}`) : t("comfyrun.value.noTool"));
  // What a template is for, where it has something to say: an old saved one's tool, or that it asks for nothing.
  const purposeOf = (one) => (one.tool || !Object.keys(one.blocks).length ? [toolLabel(one.tool)] : []);
  const blockLabel = (key) => t(`comfyrun.block.${key}`);

  // A target is a field of the workflow, named by node and input. Stored as
  // the pair rather than the joined id, so a saved template reads without
  // knowing how ids are spelled.
  const targetOf = (value) =>
    isRecord(value) ? fieldId(String(value.node_id ?? ""), String(value.input_key ?? "")) : "";
  const pairOf = (field) => ({ node_id: field.node_id, input_key: field.input_key });

  // What kind of value a workflow input takes, from what it holds now.
  const valueTypeOf = (value) =>
    typeof value === "boolean"
      ? "boolean"
      : typeof value === "number"
        ? Number.isInteger(value)
          ? "integer"
          : "number"
        : "string";

  // A number setting's control and range, kept only when they make sense:
  // a slider needs both ends, and the low end below the high.
  const numberEdit = (one) => {
    const out = {};
    for (const key of ["min", "max", "step"]) if (Number.isFinite(one[key])) out[key] = one[key];
    if (one.control === "slider" && out.min !== undefined && out.max !== undefined && out.min < out.max) out.control = "slider";
    return out;
  };

  const coerceSettingValue = (value, type) => {
    if (type === "boolean") return value === true || value === "true";
    if (type === "integer") {
      const n = Number.parseInt(value, 10);
      return Number.isFinite(n) ? n : 0;
    }
    if (type === "number") {
      const n = Number(value);
      return Number.isFinite(n) ? n : 0;
    }
    return value === null || value === undefined ? "" : String(value);
  };

  // The value, repaired against its own workflow: a block that does not say its
  // kind and direction is dropped, and so are assignments to fields the
  // workflow does not have, or in the wrong direction; a field is a setting or
  // fixed, never both.
  const coerced = new WeakMap();
  const coerceTemplate = (value) => {
    // Repaired once per value: a value is replaced when it changes, never edited in place, and a window's
    // drawing asks for the same template of every item it reads (the graph is walked each time otherwise).
    if (!isRecord(value)) return repairTemplate(value);
    let done = coerced.get(value);
    if (!done) coerced.set(value, (done = repairTemplate(value)));
    return done;
  };
  const repairTemplate = (value) => {
    const from = isRecord(value) ? value : {};
    const workflow = coerceWorkflow(from.workflow);
    const fields = new Map(nativeFields(workflow.graph).map((field) => [field.id, field]));
    const blocks = {};
    for (const [key, was] of Object.entries(isRecord(from.blocks) ? from.blocks : {})) {
      if (!isRecord(was) || typeof was.kind !== "string" || (was.direction !== "read" && was.direction !== "write")) continue;
      const to = {};
      for (const selector of selectorsOfKind(was.kind)) {
        const field = fields.get(targetOf(isRecord(was.to) ? was.to[selector] : undefined));
        const wanted = was.direction === "read" ? "output" : "input";
        if (field && field.direction === wanted) to[selector] = pairOf(field);
      }
      blocks[key] = {
        kind: was.kind,
        direction: was.direction,
        ...(was.optional ? { optional: true } : {}),
        ...(was.follows ? { follows: true } : {}),
        ...(typeof was.prop === "string" && was.prop ? { prop: was.prop } : {}),
        ...(Object.keys(to).length ? { to } : {}),
      };
    }

    const taken = new Set();
    const inputAt = (entry) => {
      const id = targetOf(entry);
      const field = fields.get(id);
      if (!field || field.direction !== "input" || taken.has(id)) return null;
      taken.add(id);
      return field;
    };

    const settings = [];
    for (const one of Array.isArray(from.settings) ? from.settings : []) {
      const field = inputAt(one);
      if (!field) continue;
      const type = VALUE_TYPES.includes(one.value_type) ? one.value_type : valueTypeOf(field.default_value);
      const options = Array.isArray(one.options) ? one.options.map(String).filter(Boolean) : [];
      // Where the choices come from when they are not listed: a ComfyUI
      // node's own definition (the models a loader can load), asked for at
      // run time because what is installed changes.
      const source = isRecord(one.options_source) ? one.options_source : null;
      const optionsSource =
        source && source.class_type && source.input_key
          ? { class_type: String(source.class_type), input_key: String(source.input_key) }
          : null;
      settings.push({
        ...pairOf(field),
        label: typeof one.label === "string" ? one.label : "",
        value_type: type,
        default: coerceSettingValue(one.default ?? field.default_value, type),
        ...(options.length ? { options } : {}),
        ...(optionsSource ? { options_source: optionsSource } : {}),
        // Which settings sit together on screen. No heading of its own.
        ...(typeof one.group === "string" && one.group ? { group: one.group } : {}),
        // What the setting does, beside its label (see settingSpec).
        ...(typeof one.hint === "string" && one.hint ? { hint: one.hint } : {}),
        // The property of the item that holds it (an engine built in code: runlib.js, `builders`), not the settings list.
        ...(typeof one.prop === "string" && one.prop ? { prop: one.prop } : {}),
        ...(isRecord(one.when) ? { when: one.when } : {}),
        // How a number is edited: "slider" with both ends (a strength, a
        // denoise), else the number box. The ends also bound what is typed.
        ...(type === "number" || type === "integer" ? numberEdit(one) : {}),
      });
    }

    const fixed = [];
    for (const one of Array.isArray(from.fixed) ? from.fixed : []) {
      const field = inputAt(one);
      if (!field) continue;
      const type = valueTypeOf(field.default_value);
      fixed.push({ ...pairOf(field), value: coerceSettingValue(one.value ?? field.default_value, type) });
    }

    return {
      name: typeof from.name === "string" ? from.name : "",
      ...(typeof from.tool === "string" && from.tool ? { tool: from.tool } : {}),
      workflow,
      blocks,
      settings,
      fixed,
    };
  };

  // What still stands between this template and running it.
  const problemsOf = (value) => {
    const one = coerceTemplate(value);
    const found = [];
    if (!nodeCount(one.workflow)) found.push(t("comfyrun.problem.noWorkflow"));
    if (!Object.keys(one.blocks).length) found.push(t("comfyrun.problem.noTool"));
    for (const block of blocksOf(one)) {
      if (block.optional) continue;
      const missing = block.selectors.filter((selector) => !block.to[selector]);
      if (missing.length) found.push(t("comfyrun.problem.unassigned", { block: blockLabel(block.key) }));
    }
    // A write block pointed at a field the template also sets or pins would
    // be written twice, and whichever went last would win without a word.
    const pinned = new Set([...one.settings, ...one.fixed].map(targetOf));
    for (const block of blocksOf(one)) {
      if (block.direction !== "write") continue;
      if (Object.values(block.to).some((pair) => pinned.has(targetOf(pair)))) {
        found.push(t("comfyrun.problem.overlap", { block: blockLabel(block.key) }));
      }
    }
    return found;
  };

  // A prompt block's value, written out the way promptmanager wrote it:
  // each enabled item's text, weighted where the weight is not 1.
  // A sentence (`sentence: true`) is written unweighted and joined to its
  // neighbours with a space: prose for a model that reads prose.
  const formatPrompt = (value) => {
    const items = Array.isArray(value) ? value : [value];
    let out = "";
    let last = null;
    for (const item of items) {
      const record = isRecord(item);
      if (record && item.enabled === false) continue;
      const text = record ? String(item.prompt_text ?? item.text ?? "").trim() : String(item ?? "").trim();
      if (!text) continue;
      const sentence = record && item.sentence === true;
      const weight = record ? Number(item.weight ?? 1) : 1;
      if (last) out += sentence || last.sentence ? " " : ", ";
      out += !sentence && Number.isFinite(weight) && weight !== 1 ? `(${text}:${weight})` : text;
      last = { sentence };
    }
    return out;
  };

  const blockValue = (block, selector, value) => {
    const picked = block.selectors.length > 1 ? (isRecord(value) ? value[selector] : undefined) : value;
    if (block.kind === "value.image_size") return Number.parseInt(picked, 10) || 0;
    if (PROMPT_KINDS.includes(block.kind)) return formatPrompt(picked);
    if (block.kind === "value.image") return picked;
    if (block.kind === "value.keyframe") return selector === "frame" ? Number.parseInt(picked, 10) || 0 : picked;
    if (isRecord(picked) || Array.isArray(picked)) return JSON.stringify(picked);
    return picked === undefined || picked === null ? "" : String(picked);
  };

  // The graph to post, with everything the template decides applied: the
  // fixed values, then the settings (what was passed, else the default),
  // then the write blocks. And where to read each read block from. Nothing
  // is sent anywhere -- that is a runner's job, and there is no runner.
  const buildRun = (value, blockValues = {}, settingValues = {}) => {
    const one = coerceTemplate(value);
    const graph = structuredClone(one.workflow.graph);
    const put = (pair, input) => {
      const node = graph[pair.node_id];
      if (node && isRecord(node.inputs)) node.inputs[pair.input_key] = input;
    };
    one.fixed.forEach((entry) => put(entry, entry.value));
    one.settings.forEach((entry) => {
      const id = targetOf(entry);
      const given = Object.prototype.hasOwnProperty.call(settingValues, id) ? settingValues[id] : entry.default;
      put(entry, coerceSettingValue(given, entry.value_type));
    });
    const reads = [];
    for (const block of blocksOf(one)) {
      for (const selector of block.selectors) {
        const pair = block.to[selector];
        if (!pair) continue;
        if (block.direction === "read") {
          const input = graph[pair.node_id] && graph[pair.node_id].inputs[pair.input_key];
          reads.push({
            key: block.key,
            ...pair,
            ...(Array.isArray(input) ? { source_node_id: String(input[0]), output_index: input[1] } : {}),
          });
        } else if (Object.prototype.hasOwnProperty.call(blockValues, block.key)) {
          put(pair, blockValue(block, selector, blockValues[block.key]));
        }
      }
    }
    return { graph, reads };
  };

  // Every edit, value in and value out, for the same reason as the
  // workflow's: the editor writes through onChange so the screen follows.
  const edits = {
    name: (value, name) => ({ ...coerceTemplate(value), name: String(name ?? "") }),
    // A new workflow keeps whatever assignments it still has fields for.
    workflow: (value, workflow) => coerceTemplate({ ...coerceTemplate(value), workflow }),
    target: (value, key, selector, id) => {
      const one = coerceTemplate(value);
      if (!one.blocks[key]) return one;
      const field = nativeFields(one.workflow.graph).find((entry) => entry.id === id);
      const to = { ...one.blocks[key].to };
      if (field) to[selector] = pairOf(field);
      else delete to[selector];
      return coerceTemplate({ ...one, blocks: { ...one.blocks, [key]: { ...one.blocks[key], to } } });
    },
    // Which role a workflow input plays: left at the workflow's value, opened
    // up as a setting, or pinned.
    mode: (value, id, mode) => {
      const one = coerceTemplate(value);
      const settings = one.settings.filter((entry) => targetOf(entry) !== id);
      const fixed = one.fixed.filter((entry) => targetOf(entry) !== id);
      const field = nativeFields(one.workflow.graph).find((entry) => entry.id === id);
      if (field && mode === "setting") settings.push({ ...pairOf(field), label: "" });
      if (field && mode === "fixed") fixed.push({ ...pairOf(field) });
      return coerceTemplate({ ...one, settings, fixed });
    },
    setting: (value, id, patch) => {
      const one = coerceTemplate(value);
      return coerceTemplate({
        ...one,
        settings: one.settings.map((entry) => (targetOf(entry) === id ? { ...entry, ...patch } : entry)),
      });
    },
    fixedValue: (value, id, input) => {
      const one = coerceTemplate(value);
      return coerceTemplate({
        ...one,
        fixed: one.fixed.map((entry) => (targetOf(entry) === id ? { ...entry, value: input } : entry)),
      });
    },
  };

  return { coerceTemplate, problemsOf, buildRun, blocksOf, blockLabel, toolLabel, purposeOf, edits };
}
