/* Prompts -- the values the Prompt Editor makes and the AI Prompt Generator writes.
 *
 * A prompt (prompt.slot) is a tag list or a line of text, and how much it weighs. A template is a list of them.
 * What the types are -- their fields, how they are drawn, how they read in one line -- is said in types/*.json; here is
 * what only the plugin knows: how prompts are assembled into the text a model is given, how one kind is read as
 * another, what is asked of a model and what its answer is read into.
 *
 * The parts a prompt list holds are copies, not references: a prompt is a decision about what to say, and it should not
 * change because somebody edited the saved one.
 *
 * Pure functions, run in the plugin's Worker (scripts.js).
 */

import { coerceTag, coerceTags, tagEntries, tagTexts } from "./tags.js";
import { askJson } from "./tagask.js";

const TAGS = "tags";
const TEXT = "text";
const splitTags = (line) =>
  String(line ?? "")
    .split(",")
    .map((one) => one.trim())
    .filter(Boolean);

// A prompt whole: what an action is handed and what another item carries is the type's already; a model's answer is not.
const coerceSlot = (value) => {
  const from = value && typeof value === "object" ? value : {};
  const kind = from.kind === TEXT ? TEXT : TAGS;
  const weight = Number(from.weight ?? 1);
  return {
    kind,
    tags: kind === TAGS ? coerceTags(from.tags) : [],
    text: kind === TEXT && typeof from.text === "string" ? from.text : "",
    // 0 is a weight: the prompt is kept and left out of what is assembled (see assemble).
    weight: Number.isFinite(weight) && weight >= 0 ? weight : 1,
  };
};

// An element of a list as the list keeps it: { id, value } and nothing else.
const isEntry = (one) => Boolean(one) && typeof one === "object" && !Array.isArray(one) && typeof one.id === "string" && Object.hasOwn(one, "value") && Object.keys(one).every((key) => key === "id" || key === "value");
// The prompts of a list, to read: kept ({ id, value }) or given bare (what an action is handed).
const promptValues = (list) => (Array.isArray(list) ? list : []).map((one) => coerceSlot(isEntry(one) ? one.value : one));
// A list of them as the list keeps it, each with an id of its own. One given bare gets one from its place, so
// the same answer is the same list.
const coercePrompts = (list) => {
  const seen = new Set();
  return (Array.isArray(list) ? list : []).map((raw, index) => {
    const one = { id: isEntry(raw) && raw.id ? raw.id : `p${index}`, value: coerceSlot(isEntry(raw) ? raw.value : raw) };
    const base = one.id;
    for (let again = 1; seen.has(one.id); again++) one.id = `${base}_${again}`;
    seen.add(one.id);
    return one;
  });
};

const promptText = (one) => (one.kind === TEXT ? one.text.trim() : tagTexts(one.tags).join(", "));
// The tags a prompt says, as entries: a text prompt is the one tag it is.
const promptTags = (one) => (one.kind === TEXT ? tagEntries([one.text]) : one.tags);

// ---- how one kind is read as another -----------------------------------
// So that the place a value lands does not have to be the same kind as where it came from: a prompt list linked into a
// run's text prompt is the prompt it adds up to, a line of text pasted into a row is that row's text. One step each; the
// ids a conversion makes are fixed, so a link through one does not see a new list on every pass. Nothing becomes a whole
// prompt list but a prompt list: text or tags dropped on a list go into one prompt, or onto its add button.
const asPrompt = (kind, body) => ({ kind, tags: [], text: "", weight: 1, ...body });
export const conversions = {
  "list:prompt.tag>text": (tags) => tagTexts(tags).join(", "),
  "text>list:prompt.tag": (text) => tagEntries(splitTags(text)),
  "prompt>text": (one) => assemble([one], ", "),
  "prompt>list:prompt.tag": (one) => tagEntries(tagTexts(promptTags(coerceSlot(one)))),
  "text>prompt": (text) => asPrompt(TEXT, { text: String(text ?? "") }),
  "list:prompt.tag>prompt": (tags) => asPrompt(TAGS, { tags: coerceTags(tags) }),
  "list:prompt.slot>text": (list) => assemble(list, ", "),
  "list:prompt.slot>list:prompt.tag": (list) => tagEntries(promptValues(list).flatMap((one) => tagTexts(promptTags(one)))),
  // One tag, and the words it says.
  "tag>text": (tag) => coerceTag(tag).text,
  "text>tag": (text) => ({ text: String(text ?? "").trim() }),
};

// ---- assembling ------------------------------------------------------
// The one place the output format is decided. The types know nothing
// about it: a weight written as (tag:1.2) is a convention of the thing
// being written for, not a property of the value.
//
// A sentence is joined to its neighbours with a space, not the separator:
// "She waves., The camera pans." is not how anyone writes.
// `omitOne` (default true): a weight of 1 is not written, the prompt stands bare; false writes (text:1) too.
// A weight is written to two places, so stepping it about never leaves 0.9999999999999999.
// A weight of 0 leaves the prompt out (kept in the list, switched off); `keepZero` writes it as (text:0) instead.
// `tagJoin` is how the words inside a tag are joined: "space" (red hair) or "underscore" (red_hair); an
// underscore that is not between two words (^_^) stays. Not given, a tag is written as it is.
export function assemble(slots, separator, { omitOne = true, keepZero = false, tagJoin = "" } = {}) {
  const joined = (tag) =>
    tagJoin === "underscore" ? tag.replace(/(?<=[\p{L}\p{N}])\s+(?=[\p{L}\p{N}])/gu, "_") : tagJoin === "space" ? tag.replace(/(?<=[\p{L}\p{N}])_+(?=[\p{L}\p{N}])/gu, " ") : tag;
  let out = "";
  let last = null;
  for (const one of promptValues(Array.isArray(slots) ? slots : [slots])) {
    const text = one.kind === TEXT ? promptText(one) : tagTexts(one.tags).map(joined).join(", ");
    if (!text) continue;
    const weight = Math.round(one.weight * 100) / 100;
    if (weight === 0 && !keepZero) continue;
    const piece = omitOne && weight === 1 ? text : `(${text}:${weight})`;
    if (last) out += one.kind === TEXT || last.kind === TEXT ? " " : separator;
    out += piece;
    last = one;
  }
  return out;
}

// ---- asking Ollama ------------------------------------------------------
// One request per kind of answer. JSON, with a schema, because a small
// model asked for "a list of tags" returns prose about tags.
// What each kind of answer is read into; what is asked for it, and the asking, are ./tagask.js.
const ASKS = {
  text: { read: (json) => String((json && json.text) || "").trim() },
  style: {
    read: (json) => {
      const { style = "" } = json || {};
      return String(style || "").replace(/\s+/g, " ").trim();
    },
  },
  taglist: { read: (json) => tagEntries(splitTags(((json && json.tags) || []).join(","))) },
  prompt: {
    read: (json) => {
      const tags = splitTags(((json && json.tags) || []).join(","));
      return tags.length ? { kind: TAGS, tags: tagEntries(tags), text: "", weight: 1 } : null;
    },
  },
  promptlist: {
    read: (json) =>
      coercePrompts(
        ((json && json.parts) || [])
          .map((part) => ({ kind: TAGS, tags: tagEntries(part.tags), weight: part.weight }))
          .filter((one) => one.tags.length)
      ),
  },
};

// ---- revising --------------------------------------------------------------
// What is given to revise (修正元, of the kind asked for) goes into the question before the
// request: text as it is, a tag list as its tags, a prompt list one prompt a line (numbered when
// there are more, with its weight when it is not 1); the model is told to write all of it
// again, changing only what the request asks for.
function reviseText(kind, value) {
  if (kind === "text" || kind === "style") return String(value ?? "").trim();
  if (kind === "taglist") return tagTexts(coerceTags(value)).join(", ");
  if (kind === "prompt") return value ? reviseLines([value]) : "";
  return reviseLines(value);
}
function reviseLines(list) {
  const parts = promptValues(list).filter((one) => promptText(one));
  const line = (one) => promptText(one) + (Number(one.weight) && Number(one.weight) !== 1 ? ` (weight ${one.weight})` : "");
  return parts.length === 1 ? line(parts[0]) : parts.map((one, index) => `${index + 1}. ${line(one)}`).join("\n");
}

// `use` is whether to look the tags up; `info` as for `lookUp` (./tagask.js), and `info.unknown` is the
// tags written that the dictionary does not have. `base` is a value of `kind` to revise (null: write anew).
export async function askFor(api, kind, instruction, model, use = false, info = {}, base = null) {
  const json = await askJson(api, kind, instruction, model, { use, info, current: base ? reviseText(kind, base) : "" });
  return ASKS[kind].read(json);
}
