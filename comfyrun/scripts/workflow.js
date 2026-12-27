/* A ComfyUI workflow as data: its graph, the fields of its nodes and how a saved one is read back. Pure (no imports). */

export const isRecord = (value) => !!value && typeof value === "object" && !Array.isArray(value);

const PLATFORMS = ["comfyui", "ollama"];
const OLLAMA_NODE = "ollama_generate";

const coerceGraph = (value) => {
  let from = value;
  if (typeof from === "string") {
    try {
      from = JSON.parse(from);
    } catch {
      from = null;
    }
  }
  if (!isRecord(from)) return {};
  const graph = {};
  for (const [id, node] of Object.entries(from)) {
    if (!isRecord(node) || !isRecord(node.inputs)) continue;
    graph[String(id)] = node;
  }
  return graph;
};

const platformOf = (graph) =>
  isRecord(graph[OLLAMA_NODE]) && graph[OLLAMA_NODE].class_type === "OllamaGenerate"
    ? "ollama"
    : "comfyui";

const nodeName = (node, id) =>
  (isRecord(node._meta) && node._meta.title) || node.class_type || String(id);

const nativeType = (node, key, value) => {
  const cls = String(node.class_type || "");
  if (cls.includes("PreviewImage") || cls.includes("SaveImage")) return "IMAGE";
  if (key === "image" || key === "images" || key === "pixels") return "IMAGE";
  if (key === "schema") return "JSON_SCHEMA";
  if (typeof value === "boolean") return "BOOLEAN";
  if (typeof value === "number") return Number.isInteger(value) ? "INT" : "FLOAT";
  return "STRING";
};

export const fieldId = (nodeId, key) => `${nodeId}::${key}`;

export const nativeFields = (graph) => {
  const fields = [];
  for (const [nodeId, node] of Object.entries(graph)) {
    const name = nodeName(node, nodeId);
    if (node.class_type === "OllamaGenerate") {
      fields.push({
        id: fieldId(nodeId, "result"),
        node_id: nodeId,
        input_key: "result",
        node_name: name,
        native_type: "STRING",
        direction: "output",
        source_node_id: nodeId,
        output_index: 0,
      });
    }
    for (const [key, value] of Object.entries(node.inputs)) {
      const linked = Array.isArray(value) && value.length >= 2;
      fields.push({
        id: fieldId(nodeId, key),
        node_id: nodeId,
        input_key: key,
        node_name: name,
        native_type: nativeType(node, key, linked ? undefined : value),
        direction: linked ? "output" : "input",
        ...(linked
          ? { source_node_id: String(value[0]), output_index: value[1] }
          : { default_value: value }),
      });
    }
  }
  return fields;
};

export const coerceWorkflow = (value) => {
  const from = isRecord(value) ? value : {};
  const graph = coerceGraph(from.graph);
  const native = new Map(nativeFields(graph).map((field) => [field.id, field]));
  const seen = new Set();
  const fields = [];
  for (const one of Array.isArray(from.fields) ? from.fields : []) {
    if (!isRecord(one)) continue;
    const id = fieldId(String(one.node_id ?? ""), String(one.input_key ?? ""));
    const found = native.get(id);
    if (!found || seen.has(id)) continue;
    seen.add(id);
    fields.push({
      node_id: found.node_id,
      input_key: found.input_key,
      direction: found.direction,
      label: typeof one.label === "string" ? one.label : "",
    });
  }
  const platform = Object.keys(graph).length
    ? platformOf(graph)
    : PLATFORMS.includes(from.platform)
      ? from.platform
      : "comfyui";
  return {
    name: typeof from.name === "string" ? from.name : "",
    platform,
    graph,
    fields,
  };
};

export const nodeCount = (value) => Object.keys(coerceWorkflow(value).graph).length;
