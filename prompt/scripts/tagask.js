/* Asking Ollama for a prompt (the AI Prompt Generator, prompt.generator): what is asked for each kind
 * of answer, the tag dictionary looked up first for the kinds that answer in tags, and the answer
 * put back on the dictionary's spelling.
 *
 * Nothing here touches the page or the shell: `api` is the item's (ollama:run, tagdict:read) or any
 * object with the same functions, so the same steps run from Node to be measured
 * (tools/tageval/run.mjs). What the answer is read into (tags, prompts) is prompt_core.js's.
 */

import { candidateLines, indexOf as tagIndexOf, queryVectors, retrieve, retrieveByMeaning, snapAll, vectorsOf } from "./rag.js";

// JSON, with a schema, because a small model asked for "a list of tags" returns prose about tags.
export const parseJson = (raw) => {
  const text = String(raw || "");
  try {
    return JSON.parse(text);
  } catch (_error) {
    const match = text.match(/\{[\s\S]*\}/);
    return match ? JSON.parse(match[0]) : null;
  }
};

const TAG_RULES = "Write concise English tags for an image model, one idea per tag, most important first.";
const TAGS_FORMAT = { type: "object", properties: { tags: { type: "array", items: { type: "string" } } }, required: ["tags"] };

// One question per kind of answer.
export const ASK_SPECS = {
  text: {
    system: [
      "Write one image-generation prompt as natural, descriptive English prose: one paragraph saying who or what is there, what they do, where, the light and the camera.",
      "The request may be in Japanese.",
      'Return JSON only: {"text":"..."}',
    ],
    format: { type: "object", properties: { text: { type: "string" } }, required: ["text"] },
  },
  // YuE2's style prompt: the genre, voice, tempo, instruments and feel of a
  // song, as one line of English words (the form it is made for; the example is our own).
  style: {
    system: [
      "Write the style prompt of a song for a music model, as one line of comma-separated English descriptors.",
      "Cover, in this order when the request gives them: language of the lyrics, genre, vocal (gender, timbre), mood, tempo in BPM, instruments, and the feel of the rhythm and the diction.",
      "Example: Japanese, city pop, husky male vocal, nostalgic, 104 BPM, electric piano, slap bass, light percussion, laid-back groove, soft diction",
      "Musical instructions only: no lyrics, no title, no sentences.",
      "The request may be in Japanese.",
      'Return JSON only: {"style":"..."}',
    ],
    format: { type: "object", properties: { style: { type: "string" } }, required: ["style"] },
  },
  taglist: {
    system: [TAG_RULES, "The request may be in Japanese.", 'Return JSON only: {"tags":["tag"]}'],
    format: TAGS_FORMAT,
  },
  prompt: {
    system: [TAG_RULES, "All of it is one prompt: one coherent concern.", "The request may be in Japanese.", 'Return JSON only: {"tags":["tag"]}'],
    format: TAGS_FORMAT,
  },
  promptlist: {
    system: [
      "Build an image-generation prompt as an ordered list of prompts, one concern each: subject, appearance, pose, setting, lighting, camera, style.",
      TAG_RULES,
      "The request may be in Japanese.",
      'Return JSON only: {"parts":[{"tags":["tag"],"weight":1}]}',
      "Omit empty parts.",
      // Small models read "weight" as a ranking and counted down from
      // 10, which as (tags:10) wrecks a picture. It is emphasis.
      "weight is emphasis, not order: use 1 for almost every part, 1.1-1.4 only to stress one, 0.6-0.9 to soften one.",
    ],
    format: {
      type: "object",
      properties: {
        parts: {
          type: "array",
          items: {
            type: "object",
            properties: { tags: { type: "array", items: { type: "string" } }, weight: { type: "number" } },
            required: ["tags", "weight"],
          },
        },
      },
      required: ["parts"],
    },
  },
};

// ---- looking the tags up first (RAG) -----------------------------------------
// The kinds that answer in tags can be shown the dictionary's own tags for the request: a
// first, short question has the model say what the request is made of as English keywords;
// those and the request as a whole are searched in the tag dictionary (./rag.js) -- by meaning
// when Ollama has an embedding model, by words when it has none; the best few dozen come with
// their definitions into the question proper, and what is written is put back on the
// dictionary's spelling. (A written tag the dictionary lacks is not put on the tag nearest in
// meaning: tried, "cat-eared" was nearest cat_ear_panties and "spectacles" a kind of eyewear.)
export const TAG_KINDS = ["taglist", "prompt", "promptlist"];
const KEYWORDS_ASK = {
  system: [
    "List what an image request is made of, as English search keywords for a Danbooru-style tag database.",
    "Cover the subject (1girl, 2boys ...), hair, eyes, clothes, expression, pose, setting, lighting, camera and style when the request gives them.",
    "Each keyword is one to three words, as a tag would be written: blue eyes, school uniform, looking back.",
    "The request may be in Japanese.",
    'Return JSON only: {"keywords":["keyword"]}',
  ],
  format: { type: "object", properties: { keywords: { type: "array", items: { type: "string" } } }, required: ["keywords"] },
};
const FROM_DICTIONARY =
  "The request is followed by candidate tags from the tag dictionary, each with its meaning. Write a candidate exactly as given when the request calls for what it means, and leave out one it does not call for. Add a tag of your own only for something the request asks for that no candidate covers.";
// What the writer is told of the candidates when it is to read their meanings, not their names.
const FROM_DICTIONARY_STRICT = [
  "The request is followed by candidate tags from the tag dictionary, each with its meaning.",
  "Use a candidate only when its meaning, not just its name, is what the request says: a tag named like words of the request but meaning something else is wrong (cat ear panties are panties, not cat ears). Write candidates exactly as given.",
  "When the request says how many people there are, write the tag for that number (1girl, 2boys, 6+girls, multiple girls...).",
  "Cover every part of the request. What no tag can name is left out, not forced into a tag of another meaning; add a tag of your own only for something the request asks for that no candidate covers.",
].join(" ");
const CANDIDATES = 40;
// How the lookup is done; `info.way` changes it for one call (tools/tageval measures the ways).
// chunks: search the request's own phrases beside the keywords; strict: the writer told to go by
// the candidates' meanings. Both on since tools/tageval (2026-12-06): gemma4:e2b found 0.75 of the
// expected tags without them and 0.90 with them, gemma4:12b 0.97 and 0.99. Splitting the request
// into parts by the model was measured too and left out: worse with both models.
export const DEFAULT_WAY = { chunks: true, strict: true };

// The request cut into short phrases without asking the model: each word with the kana that
// follow it (砂浜を / 走る / 並んで / 立っている), so what the keywords leave out is still searched.
// Text in Latin letters is cut at commas. Phrases of one kana are left out.
const SEGMENTER = typeof Intl !== "undefined" && Intl.Segmenter ? new Intl.Segmenter("ja", { granularity: "word" }) : null;
export function chunksOf(text) {
  const out = [];
  for (const piece of String(text || "").normalize("NFKC").split(/[、。,.!?\n]+/)) {
    if (!piece.trim()) continue;
    if (!SEGMENTER || !/[\u3040-\u30ff\u4e00-\u9fff]/.test(piece)) {
      out.push(piece.trim());
      continue;
    }
    let chunk = "";
    for (const { segment, isWordLike } of SEGMENTER.segment(piece)) {
      if (!isWordLike) continue;
      if (chunk && !/^[\u3040-\u309f]+$/.test(segment)) {
        out.push(chunk);
        chunk = "";
      }
      chunk += segment;
    }
    if (chunk) out.push(chunk);
  }
  return [...new Set(out.filter((chunk) => !/^[\u3040-\u309f]$/.test(chunk)))];
}

// The tags of an answer, put on the dictionary's spelling: {tags: [...]} or {parts: [{tags}]}.
function snapJson(index, json, unknown) {
  if (!json || typeof json !== "object") return json;
  const fix = (tags) => {
    const done = snapAll(index, tags);
    unknown.push(...done.unknown);
    return done.tags;
  };
  if (Array.isArray(json.tags)) json.tags = fix(json.tags);
  if (Array.isArray(json.parts)) for (const part of json.parts) if (part && Array.isArray(part.tags)) part.tags = fix(part.tags);
  return json;
}

// Looks the request up in the tag dictionary: {index, candidates, rule} -- `candidates` the lines
// that follow the request, `rule` the line telling the model what they are (empty when nothing was
// found), `index` null when there is no dictionary (`info.missing` says so). `info` is told
// what happened ({keywords, candidates}) and `info.onPhase` hears when the search is over;
// `info.tuning` is the 詳細設定 (candidates, perKeyword, near).
export async function lookUp(api, model, instruction, info = {}) {
  const index = await tagIndexOf(api).catch(() => null);
  if (!index) {
    info.missing = true;
    return { index: null, candidates: "", rule: "" };
  }
  info.phase = "search";
  if (info.onPhase) info.onPhase("search");
  const way = { ...DEFAULT_WAY, ...(info.way || {}) };
  let keywords = [];
  // Searched beside the keywords: the request's own phrases (way.chunks).
  let extra = [];
  try {
    const first = await api.ollama.generate({ model, system: KEYWORDS_ASK.system.join("\n"), prompt: instruction, format: KEYWORDS_ASK.format });
    const said = parseJson(first && first.response);
    keywords = ((said && said.keywords) || []).map(String);
  } catch (_error) {
    // Without the keywords the request's own words are still searched.
  }
  keywords = [...new Set(keywords)];
  if (way.chunks) extra = [...new Set(chunksOf(instruction))].filter((text) => !keywords.includes(text));
  const tuning = info.tuning || {};
  const limit = tuning.candidates || CANDIDATES;
  let hits = null;
  const vectors = await vectorsOf(api, index, { signal: info.signal }).catch((error) => ({ why: "failed", error: error.message }));
  if (vectors.held) {
    try {
      const texts = [instruction, ...keywords, ...extra];
      hits = retrieveByMeaning(index, vectors.held, await queryVectors(api, vectors.model, texts), { texts, limit, perKeyword: tuning.perKeyword, near: tuning.near });
      info.meaning = vectors;
    } catch (error) {
      info.byWords = { why: "failed", error: error.message };
    }
  } else info.byWords = vectors;
  if (!hits) hits = retrieve(index, { description: instruction, keywords: [...keywords, ...extra], limit });
  info.keywords = keywords;
  info.candidates = hits.map((hit) => hit.name);
  info.phase = "ask";
  if (info.onPhase) info.onPhase("ask");
  if (!hits.length) return { index, candidates: "", rule: "" };
  return { index, candidates: candidateLines(hits), rule: way.strict ? FROM_DICTIONARY_STRICT : FROM_DICTIONARY };
}

// ---- asking ------------------------------------------------------------------
const REVISE =
  "You are given a current prompt and a request to change it. Write the whole revised prompt: everything in the current prompt that the request does not touch stays, word for word; take out what the request removes, replace what it changes, and add what it asks for.";

/**
 * The model's answer of `kind` for `instruction`, as JSON. `use`: look the tags up first (the
 * kinds in TAG_KINDS); `current`: the text of a prompt to revise ("" to write anew). `info` as for
 * `lookUp`, and `info.unknown` is told the tags written that the dictionary does not have.
 */
export async function askJson(api, kind, instruction, model, { use = false, info = {}, current = "" } = {}) {
  const ask = ASK_SPECS[kind];
  const found = use && TAG_KINDS.includes(kind) ? await lookUp(api, model, instruction, info) : { index: null, candidates: "", rule: "" };
  const prompt =
    current || found.candidates
      ? [current && `Current prompt:\n${current}`, `${current ? "Change request" : "Request"}:\n${instruction}`, found.candidates && `Candidate tags:\n${found.candidates}`].filter(Boolean).join("\n\n")
      : instruction;
  const system = ask.system.slice();
  if (found.rule) system.splice(1, 0, found.rule);
  if (current) system.splice(1, 0, REVISE);
  const reply = await api.ollama.generate({ model, system: system.join("\n"), prompt, format: ask.format });
  const json = parseJson(reply && reply.response);
  const unknown = [];
  if (found.index) snapJson(found.index, json, unknown);
  info.unknown = [...new Set(unknown)];
  return json;
}
