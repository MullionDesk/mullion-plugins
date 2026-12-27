/* Variable Group: a group of variables (a layer of groups and variables) the item holds, and the variable picked in it,
 * shown in a window of its own (shared both ways, so it is edited there). It runs in the sandbox;
 * what a group and a variable are, and how they are drawn, is the shell's (value types `propgroup`, `propgroup.item`). */
const GROUP = "propgroup";
const VARIABLE = "propgroup.item";

const nodesOf = (group) => (Array.isArray(group?.entries) ? group.entries : []);
// A group's own description is kept only when there is one.
const withAbout = (value, about) => {
  const text = typeof about === "string" ? about.trim() : "";
  return text ? { ...value, description: text } : value;
};
const findNode = (nodes, id) => {
  for (const node of nodes) {
    if (node.id === id) return node;
    const deeper = findNode(node.children || [], id);
    if (deeper) return deeper;
  }
  return null;
};
// The tree with the value of the node `id` changed.
const changeNode = (nodes, id, change) =>
  nodes.map((node) => (node.id === id ? { ...node, value: change(node.value || {}) } : { ...node, children: changeNode(node.children || [], id, change) }));

// ---- the groups given to read from -------------------------------------------------------------
// Before the item's own (never saved, read-only): the shell's (the date and time), and one to each item connected to
// this one -- what it makes, a variable to an output.
const given = (group, key, kind, value, name = key) => ({ id: `p-${group}-${key}`, type: VARIABLE, value: { name, kind, value: value === undefined ? null : value }, provided: true, children: [] });
const givenGroup = (id, name, children) => ({ id: `p-${id}`, type: GROUP, value: { name }, provided: true, children });

const shellGroup = (t) => {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  const date = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}`;
  const time = `${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
  return givenGroup("shell", t("propgroup.provided.shell"), [given("shell", "date", "text", date), given("shell", "time", "text", time), given("shell", "datetime", "text", `${date}-${time}`)]);
};

// The kinds a variable may be of: a number, yes or no, a list of texts, numbers or pictures, and what a value type is carried or
// kept as (not a group, nor a variable or a list of them).
const kindsHeld = (types) => new Set([
  "number", "boolean", "list:text", "list:number", "list:picture",
  ...Object.values(types.all()).flatMap((one) => [one.stash, one.port]).filter((one) => typeof one === "string" && ![GROUP, VARIABLE, `list:${VARIABLE}`].includes(one)),
]);

async function itemGroup(api, id, kinds) {
  const offered = (entry) => entry.properties.filter((one) => one.kind && !one.params?.link);
  // Only what is looked at is asked for: an item's other values (what a chain says on its screen) are not made for this.
  let entry = await api.items.get(id, { values: [GROUP] });
  if (entry && !offered(entry).some((one) => one.kind === GROUP)) entry = await api.items.get(id, { values: [...kinds] });
  if (!entry) return null;
  const props = offered(entry);
  // An item that offers groups of variables (a chain: one to each block) says by them what its variables are: its other
  // outputs (its state) are not.
  const groups = props.filter((one) => one.kind === GROUP);
  // What it makes: read-only or read through, or a value of a kind of its own (a picture) -- not a text typed in.
  const made = (one) => Boolean(one.params && (one.params.readonly || one.params.read)) || one.kind !== "text";
  const outputs = groups.length ? [] : props.filter((one) => kinds.has(one.kind) && made(one));
  // The groups it offers stand inside its own, read-only too.
  const fixed = (nodes) => nodes.map((node) => ({ ...node, id: `p-${id}-${node.id}`, provided: true, children: fixed(node.children || []) }));
  const held = await Promise.all(groups.map((one) => api.types.coerce(GROUP, one.value ?? null)));
  return givenGroup(id, entry.label, [
    ...outputs.map((one) => given(id, one.key, one.kind, one.value, typeof one.label === "string" ? one.label : one.key)),
    ...held.flatMap((group) => fixed(nodesOf(group))),
  ]);
}

// `wanted`: only the groups that hold the node of this id (all of them, without) -- what the item asks of the others is
// asked only where it is shown.
async function provided(api, item, t, wanted = null) {
  const apps = Array.isArray(item.props.apps) ? item.props.apps : [];
  const asked = wanted === null ? apps : apps.filter((id) => wanted === `p-${id}` || wanted.startsWith(`p-${id}-`));
  const kinds = asked.length ? kindsHeld(api.types) : null;
  return [shellGroup(t), ...(await Promise.all(asked.map((id) => itemGroup(api, id, kinds)))).filter(Boolean)];
}

// ---- what the windows read ----------------------------------------------------------------------
// What the picked window says of a group: where it comes from, the kinds it holds, how many variables.
function groupInfo(api, node, from, t) {
  const variables = (node.children || []).filter((one) => one.type === VARIABLE);
  const kinds = [...new Set(variables.map((one) => one.value?.kind).filter(Boolean))];
  return {
    source: node.provided ? from.value.name : t("propgroup.value.ownGroup"),
    types: node.provided ? kinds.map((kind) => api.types.label(kind)).join(", ") || "—" : t("propgroup.value.anyType"),
    count: variables.length,
  };
}

// A group as the type keeps it (it may be stored in an older shape), and the item's own as it is when something is written.
const wholeGroup = (api, value) => api.types.coerce(GROUP, value ?? null);
const ownGroup = async (api, item) => wholeGroup(api, (await api.items.get(item.id))?.properties.find((one) => one.key === "shown")?.value);

export const derived = {
  // The layer: the groups given to read from, then the item's own; what is written is the item's own (the layer leaves
  // out what is provided).
  groupLayer: {
    read: async (api, item, { t, read }) => {
      const [given, own] = await Promise.all([provided(api, item, t), wholeGroup(api, read("shown"))]);
      return [...given, ...nodesOf(own)];
    },
    write: async (api, value, item) => {
      // What is provided is never the item's (a preset of the whole layer carries it too).
      const own = (Array.isArray(value) ? value : []).filter((node) => node && !node.provided && !String(node.id || "").startsWith("p-"));
      await api.items.set(item.id, "shown", { ...(await ownGroup(api, item)), entries: own });
    },
  },
  // The picked variable, carried as a value of the variable's own kind, so that a Preview shows it (and edits it) as the
  // type draws it; of a picked group, what it is. Each says which node it is of (`id`): what is written back goes there,
  // whatever is picked by then.
  pickedEntry: {
    read: async (api, item, { t, read }) => {
      const id = String(item.props.picked || "");
      const groups = id.startsWith("p-") ? await provided(api, item, t, id) : nodesOf(await wholeGroup(api, read("shown")));
      const from = groups.find((one) => findNode([one], id));
      const node = from ? findNode([from], id) : null;
      if (!node) return { kind: "", value: null };
      const fixed = node.provided ? { provided: true } : {};
      if (node.type === VARIABLE) return { kind: VARIABLE, value: { ...node.value, id, ...fixed } };
      return { kind: VARIABLE, value: { kind: "", name: node.value.name, description: node.value.description || "", value: null, id, group: groupInfo(api, node, from, t), ...fixed } };
    },
    write: async (api, carried, item) => {
      const value = carried?.kind === VARIABLE ? carried.value : null;
      if (!value) return;
      const group = await ownGroup(api, item);
      const id = String(value.id || item.props.picked || "");
      const node = id ? findNode(nodesOf(group), id) : null;
      if (!node) return;
      const name = String(value.name ?? "");
      const entries = changeNode(nodesOf(group), id, (held) =>
        node.type === VARIABLE ? { ...held, name, value: value.value === undefined ? null : value.value } : withAbout({ name }, value.description));
      await api.items.set(item.id, "shown", { ...group, entries });
    },
  },
};

// A value typed as words, as the variable's kind holds it.
const readAs = (kind, text) => {
  if (kind === "number") return Number(text) || 0;
  if (kind === "boolean") return /^(1|true|on|yes)$/i.test(text.trim());
  if (kind === "text" || !/^[\[{"]/.test(text.trim())) return text;
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
};

export const actions = {
  "propgroup.pick": {
    run: ({ value }) => ({ picked: String(value || "") }),
  },
  // A chain's block: one of the group's own variables, found by the names on the way to it ("group/name", or the
  // name alone), given a value.
  "propgroup.setVariable": {
    run: async ({ shown: held, path, value }, { api, t }) => {
      const shown = await wholeGroup(api, held);
      const steps = String(path || "").split("/").map((one) => one.trim()).filter(Boolean);
      const name = (node) => String(node.value?.name || "").trim();
      let found = null;
      const walk = (nodes, rest) => {
        for (const node of nodes || []) {
          if (found) return;
          if (node.type === GROUP && rest.length > 1 && name(node) === rest[0]) walk(node.children, rest.slice(1));
          else if (node.type === VARIABLE && rest.length === 1 && name(node) === rest[0]) found = node;
          else if (node.type === GROUP && steps.length === 1) walk(node.children, rest);
        }
      };
      walk(nodesOf(shown), steps);
      if (!found) throw new Error(t("propgroup.block.noVariable", { path: String(path || "") }));
      return { shown: { ...shown, entries: changeNode(nodesOf(shown), found.id, (one) => ({ ...one, value: readAs(one.kind, String(value ?? "")) })) } };
    },
  },
};
