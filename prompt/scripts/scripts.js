/* Prompt Editor and AI Prompt Generator: what runs in the plugin's Worker. */

import { askFor, assemble, conversions } from "./prompt_core.js";

// How the plugin's kinds are read as one another.
export { conversions };

export const sources = { "prompt.models": async (api) => (await api.ollama.status())?.models || [] };

export const derived = {
  assembled: (_api, { props }) => assemble(props.slots || [], props.separator ?? ", ", { omitOne: props.omitOne !== false, keepZero: Boolean(props.keepZero), tagJoin: props.tagJoin || "space" }),
};

const outputFor = { text: "resultText", style: "resultStyle", taglist: "resultTags", prompt: "resultPrompt", promptlist: "resultList" };
// 修正元: one of each kind, of the type the result of that kind is.
const baseFor = { text: "baseText", style: "baseStyle", taglist: "baseTags", prompt: "basePrompt", promptlist: "baseList" };
// How each kind that is no text is read as one.
const TEXT_OF = { taglist: "list:prompt.tag>text", prompt: "prompt>text", promptlist: "list:prompt.slot>text" };
const EMPTY = { text: "", style: "", taglist: [], prompt: null, promptlist: [] };
const isEmpty = (kind, value) => (kind === "prompt" ? !value : kind === "text" || kind === "style" ? !String(value ?? "").trim() : !Array.isArray(value) || !value.length);
// Every 修正元 empty, and the one of `kind` holding `value` (a history entry put back).
const basesWith = (kind, value) => ({
  ...Object.fromEntries(Object.entries(baseFor).map(([one, key]) => [key, structuredClone(EMPTY[one])])),
  ...(kind && value !== undefined && !isEmpty(kind, value) ? { [baseFor[kind]]: value } : {}),
});
export const actions = {
  "prompt.refreshmodels": { run: () => ({}) },
  "prompt.restore": {
    run({ entry }) {
      if (!entry || typeof entry !== "object") return;
      const run = entry.run && typeof entry.run === "object" ? entry.run : null;
      if (run && outputFor[run.kind]) {
        return { kind: run.kind, description: String(run.description ?? entry.summary ?? ""), ...basesWith(run.kind, run.base),
          ...(run.model ? { model: String(run.model) } : {}), [outputFor[run.kind]]: run.result ?? EMPTY[run.kind] };
      }
      return { kind: "text", description: String(entry.summary ?? ""), ...basesWith(), resultText: String(entry.output ?? "") };
    },
  },
  "prompt.generate": {
    async run(params, { api, t, signal, status, progress, startedAt, runId }) {
      const { description, kind, model, dictionary, candidates, perKeyword, nearMin } = params;
      const key = outputFor[kind];
      if (!key) return;
      const started = startedAt || Date.now();
      try {
        // The search's own settings (詳細設定); what is not a number keeps the default.
        const tuning = { candidates: Number(candidates) || undefined, perKeyword: Number(perKeyword) || undefined, near: Number.isFinite(Number(nearMin)) ? Number(nearMin) : undefined };
        const info = {
          signal,
          tuning,
          onPhase: (phase) => progress(phase === "search" ? "prompt.status.searching" : "prompt.status.asking", { s: 0 }, { on: "ollama" }),
        };
        // The 修正元 of this kind, when it holds something, is what the request revises.
        const base = params[baseFor[kind]];
        const revised = isEmpty(kind, base) ? null : structuredClone(base);
        const made = await askFor(api, kind, description.trim(), model, dictionary, info, revised);
        if (signal.aborted) return;
        if (!made || (Array.isArray(made) && !made.length)) { status("prompt.status.nothingWritten"); return; }
        const written = typeof made === "string" ? made : conversions[TEXT_OF[kind]](made);
        // A line of the run history (the shell core's service).
        await api.runs.keep({
          app: "prompt.generator", label: t("prompt.item.generator"), at: new Date(started).toISOString(),
          summary: description.trim(), output: written,
          run: { description: description.trim(), ...(revised ? { base: revised } : {}), kind, model, result: structuredClone(made), ...(info.candidates ? { keywords: info.keywords, candidates: info.candidates, search: info.meaning ? "meaning" : "words", tuning } : {}) },
          results: [{ kind: "text", text: written }], seconds: Math.round((Date.now() - started) / 100) / 10, runId,
        }).catch(() => {});
        if (info.missing) status("prompt.status.noDictionary");
        else if (info.byWords && info.byWords.why !== "aborted") status(info.byWords.why === "noModel" ? "prompt.status.noEmbedModel" : "prompt.status.byWords", { error: info.byWords.error || info.byWords.why });
        else if (info.unknown?.length) status("prompt.status.notInDictionary", { n: info.unknown.length, tags: info.unknown.slice(0, 6).join(", ") });
        return { [key]: made };
      } catch (error) { if (!signal.aborted) status("prompt.status.ollamaFailed", { error: error.message || String(error) }); }
    },
  },
};
