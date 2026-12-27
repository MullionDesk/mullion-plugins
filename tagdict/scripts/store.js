/* The tag dictionary, loaded once and kept.
 *
 * The plugin hands over one file whole (tagdict:read, dictionary.js) -- a few
 * megabytes -- and everything here is done on it in memory: a lookup is a property
 * read, a search is a pass over about eleven thousand names. So an item's
 * computed property can ask for a tag's definition and get an answer on the spot;
 * until the file has arrived the answer is "not yet", and whoever drew itself with
 * that is drawn again when it does (see `onLoaded`).
 *
 * The file is {schema, source, tags: {name: {kind, count, text: {en, ja}, groups, names}}} (a
 * "tagdict/1" file has `text` as one English string; it is read as {en}); the name is Danbooru's -- lowercase, words joined by "_". A tagger's output may
 * have spaces instead (the app turns them into spaces), so every question is put
 * through `normalize`.
 *
 * Every question may name a dictionary (`key`, dictionary.js), each read once. Without one it is what tagdict:read answers from,
 * which is all another plugin sees.
 */

import { kindName, normalize } from "./names.js";

// What another plugin takes in without the dictionary (library tagdict.names).
export { kindName, normalize };

const NOTHING = { status: "idle", path: "", error: "", list: [], tags: {}, groups: [] };
const states = new Map();
const listeners = new Set();

export const current = (key = "") => states.get(key) || NOTHING;
export const ready = (key = "") => current(key).status === "ready";
export const onLoaded = (fn) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};
const changed = () => listeners.forEach((fn) => fn());

// One tag's entry as everything here reads it, whatever the file has: the text in each language there is (one English string, the
// first schema, is {en}), and lists of words.
const words = (value) => (Array.isArray(value) ? value.filter((one) => typeof one === "string") : []);
function entryOf(raw) {
  const text = typeof raw.text === "string" ? { en: raw.text } : raw.text || {};
  return { ...raw, kind: Number(raw.kind) || 0, count: Number(raw.count) || 0, names: words(raw.names), groups: words(raw.groups), text: { en: String(text.en || ""), ja: String(text.ja || "") } };
}

/** Ask for the dictionary once (every call after the first only reads). `api` is the permission's. */
export function ensure(api, key = "") {
  if (states.has(key) || !api || !api.tagdict) return current(key);
  const set = (more) => states.set(key, { ...current(key), ...more });
  set({ status: "loading" });
  (async () => {
    try {
      const found = await api.tagdict.status();
      if (!found.present) {
        set({ status: "absent", path: found.path || "", error: found.error || "" });
        return;
      }
      const data = await api.tagdict.data();
      const tags = Object.fromEntries(Object.entries((data && data.tags) || {}).filter(([, raw]) => raw && typeof raw === "object").map(([name, raw]) => [name, entryOf(raw)]));
      const list = Object.entries(tags)
        .map(([name, entry]) => ({
          name,
          entry,
          hay: entry.names.join("\n").toLowerCase(),
          text: `${entry.text.en}\n${entry.text.ja}`.toLowerCase(),
        }))
        .sort((a, b) => b.entry.count - a.entry.count);
      const groups = [...new Set(list.flatMap((one) => one.entry.groups))].sort();
      set({ status: "ready", path: found.path || "", error: "", list, tags, groups });
    } catch (error) {
      set({ status: "error", error: String((error && error.message) || error) });
    } finally {
      changed();
    }
  })();
  return current(key);
}

/** Asks for it too, and answers once it is known whether there is one (read, not there, or failed): for what can wait. */
export function loaded(api, key = "") {
  ensure(api, key);
  if (current(key).status !== "loading") return Promise.resolve(current(key));
  return new Promise((resolve) => {
    const off = onLoaded(() => {
      if (current(key).status === "loading") return;
      off();
      resolve(current(key));
    });
  });
}

/** One tag's entry, or null (unknown, or not loaded). */
export const lookup = (tag, key = "") => {
  const { tags } = current(key);
  const name = normalize(tag);
  return Object.hasOwn(tags, name) ? tags[name] : null;
};

/** The group a tag with no group is filed under in a filter. */
export const NO_GROUP = "";

/**
 * Tags matching a query, the best first: the name starts with it, the name has it, another
 * name has it, the definition (English or Japanese) has it. Among equals, the more used.
 * The definition is searched for a query of any length in other letters than the Latin ones (a
 * Japanese word is often one or two characters: 猫, 笑顔), and for one of three or more in Latin
 * ones (one or two Latin letters are in nearly every English definition).
 *
 * `kindsOff` are WD14 categories (0, 4, 9) left out; `groupsOff` are tag groups left out
 * (NO_GROUP for the tags that are in none). A tag is left out of a group filter only when every
 * group it is in is off. Returns every hit: {list: [{name, entry}], total}.
 */
export function search({ query = "", kindsOff = [], groupsOff = [], key = "" } = {}) {
  const state = current(key);
  const kindOff = new Set(kindsOff);
  const groupOff = new Set(groupsOff);
  const q = normalize(query);
  const loose = String(query).trim().toLowerCase();
  const inText = loose.length >= 3 || /[^\x00-\x7f]/.test(loose);
  const hits = [];
  for (let i = 0; i < state.list.length; i++) {
    const one = state.list[i];
    if (kindOff.has(one.entry.kind)) continue;
    if (groupOff.size) {
      const own = one.entry.groups;
      if (own.length ? own.every((g) => groupOff.has(g)) : groupOff.has(NO_GROUP)) continue;
    }
    let tier = 0;
    if (q) {
      if (one.name.startsWith(q)) tier = 0;
      else if (one.name.includes(q)) tier = 1;
      else if (one.hay.includes(loose)) tier = 2;
      else if (inText && one.text.includes(loose)) tier = 3;
      else continue;
    }
    hits.push(i * 4 + tier);
  }
  hits.sort((a, b) => (a % 4) - (b % 4) || a - b);
  return { total: hits.length, list: hits.map((code) => state.list[(code - (code % 4)) / 4]).map((one) => ({ name: one.name, entry: one.entry })) };
}
