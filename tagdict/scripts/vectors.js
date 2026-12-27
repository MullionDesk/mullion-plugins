/* The dictionary as vectors: every tag embedded once, so a request can be matched by meaning.
 *
 * An embedding model of Ollama (the first it has, a qwen3-embedding first) turns each tag's name, other names and first sentence
 * of definition into a vector; they are kept in the plugin's own folder, one file a dictionary and a model:
 *
 *   vectors/<model>.json                {model, dims, stamp, names, data}   of the person's own dictionary
 *   vectors/<dictionary>/<model>.json   the same, of one another plugin brings
 *
 * `data` is the vectors one after another, each of length 1 and written as signed bytes (x127), base64 -- about 15 MB of text for
 * eleven thousand tags at 1024 numbers, which is the most kept of each. `stamp` says which it was made
 * from (dictionary.js `which`): another makes the vectors stale, and they are made again. They are of the dictionary tagdict:read
 * answers from.
 *
 * Making them takes Ollama some minutes. It is a call that lasts as long (buildVectors: its progress, its cancel); what is made so
 * far is kept while the plugin's worker is there, so the next call goes on from it, and two calls at a time make them together,
 * a batch each in turn. Searching is done by who asks (plugins/prompt/scripts/rag.js), which holds the vectors.
 */
import { OWN, contentOf, which } from "./dictionary.js";

const DIMS = 1024;
const BATCH = 64;
const QUERIES = 64;
// Each line is short: a small context keeps the model at about 1 GB, beside the one that writes.
const OPTIONS = { num_ctx: 2048 };
const TASK = "Given part of a description of a picture, retrieve the Danbooru tag that names it";
// At most one batch a `pace`, and a failed one tried again after `wait`: Ollama opens a connection of its own for every text it
// reads, and on Windows ten thousand of them in a row can use up the ports.
export const timing = { pace: 1000, wait: 20000, turn: 300 };
const TRIES = 5;

const aborted = () => Object.assign(new Error("aborted"), { name: "AbortError" });
const pause = (ms, signal) => new Promise((resolve, reject) => {
  if (signal?.aborted) return reject(aborted());
  const stop = () => {
    clearTimeout(timer);
    reject(aborted());
  };
  const timer = setTimeout(() => {
    signal?.removeEventListener("abort", stop);
    resolve();
  }, ms);
  signal?.addEventListener("abort", stop, { once: true });
});

const fileOf = (of, model) => `vectors/${of.id === OWN ? "" : `${of.id}/`}${model.replace(/[^A-Za-z0-9._-]+/g, "_").slice(0, 90)}.json`;

/** The embedding models Ollama has, the preferred first. */
async function embedModels(api) {
  const { models, capabilities = {} } = await api.ollama.status();
  const rank = (name) => (name.includes("qwen3-embedding") ? 0 : 1);
  return models
    .filter((name) => (capabilities[name] || []).includes("embedding") || name.toLowerCase().includes("embed"))
    .sort((a, b) => rank(a) - rank(b) || (a < b ? -1 : a > b ? 1 : 0));
}

const firstSentence = (text, limit = 160) => {
  const one = String(text || "").replace(/\s+/g, " ").trim();
  const found = one.match(/^.*?[.!?](?:\s|$)/);
  return (found ? found[0].trim() : one).slice(0, limit);
};

/** What a tag is, as one line: `cat ears (猫耳, ネコミミ): A character with cat ears.` */
export function lineOf(name, entry) {
  const english = entry.text && typeof entry.text === "object" ? entry.text.en : entry.text;
  const names = (entry.names || []).map(String).filter((one) => one.trim()).slice(0, 6);
  const line = name.replace(/_/g, " ") + (names.length ? ` (${names.join(", ")})` : "");
  const sentence = firstSentence(english);
  return sentence ? `${line}: ${sentence}` : line;
}

let held = null; // the last file read or made: { id, model, stamp, payload }
const isOf = (one, of, model) => Boolean(one) && one.id === of.id && one.stamp === of.stamp && one.model === model;

/** The vectors made with `model` for this dictionary, or null. */
async function read(api, model, of, files) {
  if (isOf(held, of, model)) return held.payload;
  if (!files.some((one) => one.name === fileOf(of, model))) return null;
  let payload;
  try {
    payload = JSON.parse(await api.folder.text(fileOf(of, model)));
  } catch {
    return null; // not whole: made again
  }
  if (!payload || payload.model !== model || payload.stamp !== of.stamp || !(payload.dims <= DIMS)) return null;
  held = { ...of, model, payload };
  return payload;
}

async function made(api, model) {
  const of = await which(api);
  return of ? read(api, model, of, await api.folder.names()) : null;
}

/** What there is: {models, model, ready}: `model` is the one used, made or to be made; `error` where Ollama did not answer. */
export async function vectors({ api }) {
  let models;
  try {
    models = await embedModels(api);
  } catch (error) {
    return { models: [], model: "", ready: false, error: String((error && error.message) || error) };
  }
  for (const model of models) if (await made(api, model)) return { models, model, ready: true };
  return { models, model: models[0] || "", ready: false };
}

export async function vectorData(model, { api, t }) {
  const payload = await made(api, model);
  if (!payload) throw new Error(t("tagdict.status.notReady"));
  return payload;
}

const base64 = (bytes) => {
  const parts = [];
  // A multiple of three bytes at a time: what is put together reads as one.
  for (let at = 0; at < bytes.length; at += 24576) parts.push(btoa(String.fromCharCode(...bytes.subarray(at, at + 24576))));
  return parts.join("");
};

async function embedPatiently(api, model, texts, signal) {
  for (let attempt = 1; ; attempt++) {
    try {
      return (await api.ollama.embed({ model, texts, dims: DIMS, options: OPTIONS })).vectors;
    } catch (error) {
      if (signal?.aborted || attempt === TRIES) throw error;
      await pause(timing.wait, signal);
    }
  }
}

let work = null; // the vectors being made: { id, stamp, model, names, tags, dims, out, done, kept, holder }

/** Makes the vectors with `model` (the preferred one, where Ollama has not that), and answers when they are kept: {model}. */
export async function buildVectors(asked, { api, t, signal, progress }) {
  const models = await embedModels(api);
  const model = models.includes(asked) ? asked : models[0];
  if (!model) throw new Error(t("tagdict.status.noModel"));
  if (await made(api, model)) return { model };
  const of = await which(api);
  if (!of || !isOf(work, of, model)) {
    const { tags = {} } = await contentOf(of, { api, t });
    // Another call may have begun them meanwhile.
    if (!isOf(work, of, model)) work = { ...of, model, names: Object.keys(tags).sort(), tags, dims: 0, out: null, done: 0, kept: false, holder: null };
  }
  const mine = work;
  while (!mine.kept) {
    if (signal?.aborted) throw aborted();
    progress?.("tagdict.status.vectors", { done: mine.done, total: mine.names.length });
    // Another call is at a batch: this one waits its turn.
    if (mine.holder) {
      await pause(timing.turn, signal);
      continue;
    }
    // Let go at a cancel too: what a cancelled call asked for may never be answered.
    const turn = (mine.holder = {});
    const over = () => {
      if (mine.holder === turn) mine.holder = null;
    };
    signal?.addEventListener("abort", over, { once: true });
    try {
      if (mine.done < mine.names.length) {
        const part = mine.names.slice(mine.done, mine.done + BATCH);
        const began = Date.now();
        const found = await embedPatiently(api, model, part.map((name) => lineOf(name, mine.tags[name])), signal);
        if (mine.holder !== turn) throw aborted();
        if (!mine.out) {
          mine.dims = found[0].length;
          mine.out = new Int8Array(mine.names.length * mine.dims);
        }
        found.forEach((vector, row) => mine.out.set(vector.map((x) => Math.max(-127, Math.min(127, Math.round(x * 127)))), (mine.done + row) * mine.dims));
        mine.done += part.length;
        if (mine.done < mine.names.length) await pause(Math.max(0, timing.pace - (Date.now() - began)), signal);
      } else {
        const payload = { model, dims: mine.dims, stamp: of.stamp, names: mine.names, data: base64(new Uint8Array(mine.out?.buffer || 0)) };
        await api.folder.write(fileOf(of, model), JSON.stringify(payload));
        held = { ...of, model, payload };
        mine.kept = true;
        if (work === mine) work = null;
      }
    } finally {
      signal?.removeEventListener("abort", over);
      over();
    }
  }
  return { model };
}

/** A request's pieces as vectors of the same model, worded as what is searched for: {vectors}. */
export async function embed(model, texts, { api }) {
  const asked = texts.map((one) => one.trim()).filter(Boolean).slice(0, QUERIES);
  return api.ollama.embed({ model, texts: asked, dims: DIMS, options: OPTIONS, task: TASK });
}
