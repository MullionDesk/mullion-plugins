/* Tag Dictionary -- declarative scripts */
import { AUTO, OWN, data, reader, someBrought, status, which } from "./dictionary.js";
import { NO_GROUP, kindName, loaded, lookup, search } from "./store.js";
import { buildVectors, embed, vectorData, vectors } from "./vectors.js";

// What other plugins read of it (services/read.json).
export const services = {
  "tagdict:read": {
    status,
    data,
    // The dictionary's vectors for searching by meaning (vectors.js): whether they are made, making them, the vectors
    // themselves, and a request's pieces as vectors of the same model.
    vectors,
    buildVectors,
    vectorData,
    embed,
  },
};

// A dictionary is read the first time anything asks of it (a badge, a chooser, the viewer). A badge and a chooser go by the one
// other plugins do (dictionary.js `auto`); a window by the one it says.
const dictionary = (api) => loaded(reader(api));
const chosenOf = (item) => String(item?.props?.dictionary || AUTO);
// What it is kept under: the dictionary it comes to, so that one is read once whoever asks for it by which name.
const keyOf = async (api, item) => {
  const asked = chosenOf(item);
  if (asked === AUTO) return "";
  const [found, auto] = [await which(api, asked), await which(api)];
  return found && found.id === auto?.id ? "" : asked;
};
const chosen = async (api, item) => {
  const key = await keyOf(api, item);
  return { key, st: await loaded(reader(api, key || AUTO), key) };
};
const written = (name) => name.replace(/_/g, " ");

// Choosing a tag list to add from (a tag list's add button): the dictionary's tags for what is searched --
// with nothing searched, the most used -- beside the saved ones; each a list of the one tag, written as
// prompts write it (spaces, not underscores).
export const suggestions = {
  "list:prompt.tag": {
    label: "tagdict.item.viewer",
    async find({ query }, { api }) {
      if ((await dictionary(api)).status !== "ready") return [];
      return search({ query }).list.slice(0, 60).map(({ name }) => ({ id: name, name: written(name), value: [{ text: written(name) }] }));
    },
  },
};

// Each of the dictionary's tag groups is a tag list to take whole (every tag in it, the most used first), among
// the presets of a tag list: filed under the dictionary, and not the library's, so never overwritten.
export const presetSources = {
  "list:prompt.tag": {
    label: "tagdict.preset.groups",
    async list({ api }) {
      const st = await dictionary(api);
      if (st.status !== "ready") return [];
      const byGroup = new Map(st.groups.map((group) => [group, []]));
      for (const { name, entry } of st.list) {
        for (const group of entry.groups || []) byGroup.get(group)?.push({ text: written(name) });
      }
      return [...byGroup].map(([group, value]) => ({ id: group, name: written(group), value }));
    },
  },
};

// A tag badge anywhere opens what the dictionary says of it.
export const explainers = {
  "prompt.tag": async (tags, { api }) => {
    const st = await dictionary(api);
    return tags.map((tag) => {
      const found = st.status === "ready" ? lookup(tag && tag.text) : null;
      return found && (found.text.en || found.text.ja) ? found.text : null;
    });
  },
};

const list = (value) => (Array.isArray(value) ? value.map(String) : []);

// One list card: the tags found are its body, and everything that works on the list is in its bars -- the search,
// the kinds and groups (checklists of what is shown), then the page and, once one is picked, the tag picked (a side
// card whose grip carries it). The card says what it asks (`view` of `results`); a new question starts at the first
// page and a page past the last is the last. What is found is made here, from the dictionary.
export const derived = {
  // Whether there is a dictionary to choose: another plugin brought one, or one was chosen that is not here now.
  canChoose: async (api, item) => chosenOf(item) !== AUTO || someBrought(api),
  // How it stands: "ready", "absent" or "error"; "" (the shell's, until this has answered) while it is read. (What is asked of the
  // api is asked before the answer: after it nothing is heard of.)
  standing: async (api, item) => (await chosen(api, item)).st.status,
  ready: async (api, item) => (await chosen(api, item)).st.status === "ready",
  // What is said in place of the list where there is nothing to show.
  guide: async (api, item, { t }) => {
    const { st } = await chosen(api, item);
    if (st.status === "error") return t("tagdict.guide.failed", { error: st.error });
    return st.status === "ready" ? "" : t([AUTO, OWN].includes(chosenOf(item)) ? "tagdict.guide.absent" : "tagdict.guide.gone", { path: st.path });
  },
  definition: async (api, item) => {
    const { key } = await chosen(api, item);
    const e = lookup(item?.props?.picked, key);
    return e ? e.text : { en: "", ja: "" };
  },
  results: async (api, item, { t, view }) => {
    const { key, st } = await chosen(api, item);
    if (st.status !== "ready") return { total: 0, rows: [], choices: {} };
    const found = search({ key, query: String(view.query ?? ""), kindsOff: list((view.off || {}).kind).map(Number), groupsOff: list((view.off || {}).group) });
    const pages = Math.max(1, Math.ceil(found.total / view.size));
    const page = Math.min(Math.max(1, Number(view.page) || 1), pages);
    // Kept by the list as { id, value }: each named by the tag.
    const rows = found.list.slice((page - 1) * view.size, page * view.size).map(({ name, entry }) => ({
      id: name,
      value: {
        id: name,
        primary: name,
        // A character or a rating says so; a general tag says which group it is listed in.
        secondary: entry.kind === 0 && (entry.groups || [])[0] ? entry.groups[0] : t(`tagdict.kind.${kindName(entry.kind) || "general"}`),
      },
    }));
    return {
      total: found.total,
      rows,
      choices: {
        kind: [
          { value: "0", label: t("tagdict.kind.general") },
          { value: "4", label: t("tagdict.kind.character") },
          { value: "9", label: t("tagdict.kind.rating") },
        ],
        group: [{ value: NO_GROUP, label: t("tagdict.group.none") }, ...st.groups.map((one) => ({ value: one, label: one }))],
      },
    };
  },
  hasPicked: (_api, item) => Boolean(String(item?.props?.picked ?? "")),
  pickedName: (_api, item) => String(item?.props?.picked ?? ""),
};
