/* The run's keys as property data (what a chain sets and a run preset holds), and what is worked out of an item's run -- the
 * prompt as a line, the pictures, the video, the words and the tags of what the last run made (runlib.js's computed values). */

import { entryValue, tagEntries, tagTexts } from "lib:prompt.tags";
import { partsLine } from "./runconfig.js";

export const RUN_PROPS = {
  text: {
    label: "comfyrun.prop.text",
    type: "string",
    control: "textarea",
    default: "",
    placed: true,
  },
  // The prompt as plain text, for an item that says `promptText: true`:
  // no parts and no slot editor owned for them, only a text card. The
  // detailed work is done in the prompt editor (or anywhere else that
  // makes text), and what lands here is linked to it or pasted from it --
  // by the card's grip, see ports in core.js.
  promptText: {
    label: "comfyrun.prop.promptText",
    type: "string",
    control: "texteditor",
    placeholder: "comfyrun.placeholder.promptText",
    default: "",
    placed: true,
  },
  negativeText: {
    label: "comfyrun.prop.negativeText",
    type: "string",
    control: "texteditor",
    placeholder: "comfyrun.placeholder.negativeText",
    default: "",
    placed: true,
  },
  // Where the picture came from. A data URL carries its bytes and nothing
  // else, so the name is kept beside it -- which is what lets the card say
  // which file is in it after the layout has been opened again.
  imageName: {
    label: "comfyrun.prop.imageName",
    type: "string",
    default: "",
    placed: true,
  },
  image: {
    label: "comfyrun.prop.image",
    type: "image",
    control: "imagebox",
    // Larger than the default, because a picture to remove the
    // background from is rarely a thumbnail. It is still kept in the
    // layout, so not without limit.
    maxBytes: 4 * 1024 * 1024,
    default: "",
    placed: true,
  },
  // A tool's second picture -- the last frame of a video, say. Its label
  // is only for the property table; where it is drawn, it is named after
  // its block like the first.
  image2Name: {
    label: "comfyrun.prop.image2Name",
    type: "string",
    default: "",
    placed: true,
  },
  image2: {
    label: "comfyrun.prop.image2",
    type: "image",
    control: "imagebox",
    maxBytes: 4 * 1024 * 1024,
    default: "",
    placed: true,
  },
  // Keyframes: a picture, and the frame it goes at, counted from 0.
  image3Name: { label: "comfyrun.prop.image3Name", type: "string", default: "", placed: true },
  image3: {
    label: "comfyrun.prop.image3",
    type: "image",
    control: "imagebox",
    maxBytes: 4 * 1024 * 1024,
    default: "",
    placed: true,
  },
  frame3: { label: "comfyrun.prop.frame3", type: "number", min: 0, step: 1, default: 12, placed: true },
  image4Name: { label: "comfyrun.prop.image4Name", type: "string", default: "", placed: true },
  image4: {
    label: "comfyrun.prop.image4",
    type: "image",
    control: "imagebox",
    maxBytes: 4 * 1024 * 1024,
    default: "",
    placed: true,
  },
  frame4: { label: "comfyrun.prop.frame4", type: "number", min: 0, step: 1, default: 24, placed: true },
  image5Name: { label: "comfyrun.prop.image5Name", type: "string", default: "", placed: true },
  image5: {
    label: "comfyrun.prop.image5",
    type: "image",
    control: "imagebox",
    maxBytes: 4 * 1024 * 1024,
    default: "",
    placed: true,
  },
  frame5: { label: "comfyrun.prop.frame5", type: "number", min: 0, step: 1, default: 36, placed: true },
  // Pictures six to seventeen: references (and Image Edit's mask), which have no frame.
  ...Object.fromEntries(
    [6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17].flatMap((n) => [
      [`image${n}Name`, { label: `comfyrun.prop.image${n}Name`, type: "string", default: "", placed: true }],
      [
        `image${n}`,
        { label: `comfyrun.prop.image${n}`, type: "image", control: "imagebox", maxBytes: 4 * 1024 * 1024, default: "", placed: true },
      ],
    ])
  ),
  // Loaded from and saved to the library like any preset -- the sizes
  // a model was trained at are a short list worth keeping by name.
  size: {
    label: "comfyrun.prop.size",
    type: "image_size",
    control: "preset",
    inner: "vector",
    default: [1024, 1024],
    placed: true,
  },
  // The number that was sent, and whether to draw a new one next time.
  // Two properties: the number is a number, the dice is a plain on/off
  // property of its own (a generic toggle, labelled ランダムシード).
  seed: {
    label: "comfyrun.prop.seed",
    type: "number",
    min: 0,
    step: 1,
    default: 0,
    placed: true,
  },
  randomSeed: {
    label: "comfyrun.prop.randomSeed",
    type: "boolean",
    default: true,
    placed: true,
  },
  // How each card in this window is being read: a prompt as the text it
  // adds up to or as the parts it is made of, and anything at its full
  // size or shrunk. Per card, not per window -- the prompt being written
  // is worth the room and the negative one usually is not, and a switch
  // that moved both meant never being able to say so. {key, view, full}
  // for each card that has been changed from the default.
  views: {
    label: "comfyrun.prop.views",
    type: "data",
    default: [],
    placed: true,
  },
  // {id: "node::input", value} for each setting that differs from the
  // template's default. Drawn from the template, so no control here.
  settings: { label: "comfyrun.prop.settings", type: "data", default: [], placed: true },
  // What the last run produced: {key, kind: "image", ref} or {key, kind: "text", text}, or what the item that
  // answers in another shape says (its `output`).
  results: { label: "comfyrun.prop.results", type: "data", default: [], placed: true },
};

// ---- the prompt's parts as a run writes them ------------------------------
// Slots as the prompt blocks read them: the part's tags as one piece of
// text, with its weight. The template writes them out -- (text:1.2) --
// the same way the prompt assembler does.
//
// Each slot goes through the slot type's own coercion first, as `api.types`
// has it (the prompt plugin's, whichever plugin it is run in). A slot is
// stored in more than one shape -- a template saved before slots held one
// part holds a shortlist and an index instead -- and the prompt plugin reads
// every shape through that coercion; reading `part` raw here meant an older
// template assembled to nothing.
const SLOT_TYPE = "prompt.slot";
const slotsHeld = (slots) => (Array.isArray(slots) ? slots : []).map((raw) => entryValue(raw));
const partsFrom = (coerced) =>
  coerced.map((value) => {
    const one = value || {};
    // Text is said as written and joined to the rest with a space rather
    // than a comma; a tag list is its tags. Either may carry a weight.
    const weight = Number(one.weight) > 0 ? Number(one.weight) : 1;
    if (one.kind === "text") return { text: String(one.text || "").trim(), weight, sentence: true };
    return { text: tagTexts(one.tags).join(", "), weight };
  });
// What a run sends: awaited, for the api's answer comes later where the run is in a worker.
export const partsValue = async (api, slots) => partsFrom(await Promise.all(slotsHeld(slots).map((one) => api.types.coerce(SLOT_TYPE, one))));
// What a drawing shows, in the page, where `api.types.coerce` answers at once. A drawing in a worker `await`s partsValue.
export const partsValueNow = (api, slots) => partsFrom(slotsHeld(slots).map((one) => api.types.coerce(SLOT_TYPE, one)));
// A run settings' prompt as one line: its parts, or its text.
export const promptLine = (parts, text) => partsLine(parts) || String(text || "");

// ---- what a run made ------------------------------------------------------
export const isVideoRef = (ref) => /\.(webm|mp4|m4v|mov|mkv)$/i.test((ref && ref.filename) || "");
export const picturesOfResults = (results) => results.filter((one) => one.kind === "image" && one.ref && !isVideoRef(one.ref));
// The same as a list keeps them, each picture named by its place (what `outputs` holds); `addressOf` says where one is.
export const pictureEntries = (results, addressOf) => picturesOfResults(results).map((one, index) => ({ id: String(index), value: { src: addressOf(one) } }));
export const videoOfResults = (results) => results.find((one) => one.kind === "image" && one.ref && isVideoRef(one.ref));
export function textOfResults(results) {
  const text = results.find((one) => one.kind === "text");
  return text ? String(text.text || "") : "";
}
// An answer's named groups (a sorting step's) as they are shown: those it gave, each name once.
export function answerGroups(groups) {
  const seen = new Set();
  return (Array.isArray(groups) ? groups : [])
    .map((one) => ({ category: String((one && one.category) ?? ""), tags: (one && one.tags) || [] }))
    .filter((one) => !seen.has(one.category) && seen.add(one.category));
}

// `wordsFor(result)`: the words of an answer the item gives in a shape of its own, or nothing.
export function tagsOfResults(results, wordsFor) {
  const said = results.map((one) => wordsFor(one)).find(Boolean);
  if (said) return tagEntries(said);
  const text = results.find((one) => one.kind === "text");
  return text ? tagEntries(String(text.text || "").split(/,|\n/)) : [];
}
