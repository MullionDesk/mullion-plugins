/* How the tag dictionary names a tag: the part another plugin takes in (library tagdict.names;
 * plugins/docsviewer/docs/plugin-guide.md 10.1). The dictionary itself, loaded and kept, is store.js. */

const KINDS = { 0: "general", 4: "character", 9: "rating" };

// Danbooru's name of a tag: lowercase, words joined by "_" (a tagger's output may have spaces instead).
export const normalize = (tag) => String(tag ?? "").trim().toLowerCase().replace(/\s+/g, "_");
export const kindName = (kind) => KINDS[kind] || "";
