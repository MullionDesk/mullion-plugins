/* An image item's LoRAs -- chained into the graph an engine's builder makes.
 *
 * An engine's LoRAs are a list property of the item (`loras` of the engine's
 * entry in the item's config, runlib.js): [{ id, name, strength }], every LoRA
 * the engine runs with, as a person adds them. It starts empty but where the
 * item is nothing without one (a panorama LoRA). The builder makes the graph without
 * LoRA nodes and `withLoras` chains one LoraLoaderModelOnly per entry straight
 * after the model's loader, so the attention patch and the sampler take the
 * model with them. A LoRA's patches add up whatever the order.
 */

// Where a LoRA's name is chosen from: the names ComfyUI's LoRA loader lists.
export const LORA_SOURCE = { class_type: "LoraLoaderModelOnly", input_key: "lora_name" };

const isLink = (value) => Array.isArray(value) && value.length === 2 && typeof value[0] === "string";

// The ones that do something: a name, and a strength that is not 0.
export function lorasInUse(list) {
  return (Array.isArray(list) ? list : [])
    .map((one) => ({ name: String((one && one.name) || "").trim(), strength: Number(one && one.strength) }))
    .filter((one) => one.name && Number.isFinite(one.strength) && one.strength !== 0);
}

// A string id, so it never meets a template's numbered nodes.
const idFor = (graph, n) => {
  const id = `user_lora_${n}`;
  return graph[id] ? idFor(graph, n + 1000) : id;
};

// The graph with the LoRAs chained after each model loader -- whatever feeds
// a `model` input and takes no model itself -- changed in place. Returns how
// many LoRA nodes went in.
export function withLoras(graph, list) {
  const loras = lorasInUse(list);
  if (!loras.length || !graph || typeof graph !== "object") return 0;
  // Each loader output a `model` input takes, once.
  const outputs = new Map();
  for (const node of Object.values(graph)) {
    const from = node && node.inputs && node.inputs.model;
    if (!isLink(from)) continue;
    const source = graph[from[0]];
    if (!source || isLink(source.inputs && source.inputs.model)) continue;
    outputs.set(`${from[0]}:${from[1]}`, from);
  }
  let added = 0;
  for (const [key, from] of outputs) {
    const consumers = Object.values(graph).filter((node) => node && node.inputs && isLink(node.inputs.model) && `${node.inputs.model[0]}:${node.inputs.model[1]}` === key);
    let last = [from[0], from[1]];
    for (const one of loras) {
      const id = idFor(graph, ++added);
      graph[id] = {
        inputs: { model: last, lora_name: one.name, strength_model: one.strength },
        class_type: "LoraLoaderModelOnly",
        _meta: { title: `LoRA ${one.name}` },
      };
      last = [id, 0];
    }
    for (const node of consumers) node.inputs.model = last;
  }
  return added;
}
