/* The Model Manager (items/modelmanager.json): its lists, sources and actions. */
import { current, ensure, fileOf, laterState, reload, search, sourceState } from "./modelfiles.js";

const FAMILIES = ["anima", "flux", "qwen-image", "qwen-image-2.1", "wan", "z-image", "sdxl", "sd1", "minimax-h3", "yue2", "llm", "t5", "clip"];
const familyName = (t, family) => (FAMILIES.includes(family) ? t(`models.family.${family}`) : family ? family : t("models.family.unknown"));

const GB = 1024 ** 3;
const MB = 1024 ** 2;
const sizeText = (bytes) => (bytes >= GB ? `${(bytes / GB).toFixed(1)} GB` : `${Math.max(0.1, bytes / MB).toFixed(1)} MB`);
const countText = (n) => (n >= 1e9 ? `${(n / 1e9).toFixed(2)}B` : n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : String(n));

// What the file is, in a few words: a LoRA (and its rank) or a model of its folder's kind.
const roleText = (t, file) => (file.lora ? (file.rank ? t("models.role.loraRank", { n: file.rank }) : t("models.role.lora")) : (file.kinds || [])[0] || "");

const list = (value) => (Array.isArray(value) ? value.map(String) : []);

// What the window says in place of its list while there is nothing to show.
const guide = (t, st) => (st.status === "error" ? t("models.guide.failed", { error: st.error }) : t("models.guide.loading"));

const dayOf = (seconds) => {
  const at = new Date(seconds * 1000);
  return [at.getFullYear(), at.getMonth() + 1, at.getDate()].map((one) => String(one).padStart(2, "0")).join("-");
};

// What was published after the file, as the sites say it and no more: whether one takes the place of the file neither says.
// Those for another base model stand apart, at the end.
function laterLines(t, file) {
  const said = file.later;
  if (!said) return [];
  const checked = { date: dayOf(said.at) };
  const state = laterState(file);
  const own = said.date ? [t("models.later.own", { date: said.date })] : [];
  if (state !== "some") return ["", t(state === "none" ? "models.later.none" : "models.later.unknown", checked), ...own, ""];
  const lines = [""];
  const items = said.items || [];
  const of = (what, other) => items.filter((one) => one.what === what && Boolean(one.other) === other);
  for (const [key, list] of [["later", of("later", false)], ["changed", of("changed", false)], ["added", of("added", false)], ["other", items.filter((one) => one.other)]]) {
    if (!list.length) continue;
    lines.push(t(`models.later.${key}`, checked));
    for (const one of list) lines.push(`  ${[one.name, one.date, one.base].filter(Boolean).join("  ")}`, `    ${one.url}`);
  }
  if (said.count > items.length) lines.push(`  ${t("models.later.more", { n: said.count - items.length })}`);
  lines.push(...own, t("models.later.note"), "");
  return lines;
}

// Every line about one file, for the Preview: what it is, where it is, where it came from, what it says of itself.
function detailOf(t, file) {
  const lines = [file.name, ""];
  const row = (key, value) => value !== "" && value != null && lines.push(`${t(key)}: ${value}`);
  row("models.field.kind", (file.kinds || []).join(", "));
  row("models.field.family", familyName(t, file.family || ""));
  row("models.field.role", file.lora ? roleText(t, file) : t("models.role.model"));
  row("models.field.size", sizeText(file.size || 0));
  if (file.params) row("models.field.params", countText(file.params));
  row("models.field.dtype", file.dtype || "");
  row("models.field.format", file.format || "");
  row("models.field.path", file.path);
  if (file.error) row("models.field.error", file.error);
  lines.push("");
  const state = sourceState(file);
  if (state === "unchecked") {
    lines.push(t("models.source.unchecked"));
  } else if (state === "none") {
    lines.push(t("models.source.none"));
  } else {
    for (const one of file.sources) {
      lines.push(`${t(`models.site.${one.site}`)}: ${one.title}${one.version ? ` -- ${one.version}` : ""}`);
      if (one.base) lines.push(`  ${t("models.field.base")}: ${one.base}`);
      if (one.words && one.words.length) lines.push(`  ${t("models.field.words")}: ${one.words.join(", ")}`);
      lines.push(`  ${one.url}`);
    }
  }
  lines.push(...laterLines(t, file));
  if (file.sha256) row("models.field.sha256", file.sha256);
  const meta = Object.entries(file.meta || {});
  if (meta.length) {
    lines.push("", t("models.field.meta"));
    for (const [key, value] of meta) lines.push(`  ${key}: ${value}`);
  }
  return lines.join("\n");
}

// The page to read about a file: that of what was published after it, where there is any, else where it was found.
const pageOf = (file) => (file?.later?.items || []).find((one) => !one.other)?.url || file?.sources?.[0]?.url || "";

// One list card: the files are its body; the search, the filters (folder kind, model, source) and the page are
// in its bars, and once one is picked, the file picked (a side card with its look-up and open buttons).
export const derived = {
  detail: (api, item, { t, refresh }) => {
    ensure(api, refresh);
    const file = fileOf(item?.props?.picked);
    return file ? detailOf(t, file) : "";
  },
  results: (api, _item, { t, view, refresh }) => {
    const st = ensure(api, refresh);
    if (st.status !== "ready") return { total: 0, rows: [], choices: {} };
    const off = view.off || {};
    const found = search({
      query: String(view.query ?? ""),
      off: { kind: list(off.kind), family: list(off.family), source: list(off.source), later: list(off.later) },
      said: (family) => familyName(t, family),
    });
    const pages = Math.max(1, Math.ceil(found.length / view.size));
    const page = Math.min(Math.max(1, Number(view.page) || 1), pages);
    const rows = found.slice((page - 1) * view.size, page * view.size).map((file) => ({
      id: file.id,
      value: {
        id: file.id,
        primary: file.name,
        // Short, so the name keeps its room (the row gives the secondary words all they need): the folder is the
        // filter's and the detail's; a model whose family is not known says nothing of it.
        secondary: [file.lora ? roleText(t, file) : "", file.family ? familyName(t, file.family) : "", sizeText(file.size || 0), laterState(file) === "some" ? t("models.later.row", { n: file.later.count }) : ""].filter(Boolean).join(" · "),
      },
    }));
    const kinds = [...new Set(st.files.flatMap((file) => file.kinds || []))].sort();
    const families = [...new Set(st.files.map((file) => file.family || ""))].sort((a, b) => familyName(t, a).localeCompare(familyName(t, b)));
    return {
      total: found.length,
      rows,
      choices: {
        kind: kinds.map((kind) => ({ value: kind, label: kind })),
        family: families.map((family) => ({ value: family, label: familyName(t, family) })),
        source: ["found", "none", "unchecked"].map((value) => ({ value, label: t(`models.sourceState.${value}`) })),
        later: ["some", "none", "unchecked", "unknown"].map((value) => ({ value, label: t(`models.laterState.${value}`) })),
      },
    };
  },
  hasPicked: (_api, item) => Boolean(String(item?.props?.picked ?? "")),
  nonePicked: (_api, item) => !String(item?.props?.picked ?? ""),
  pickedName: (_api, item) => fileOf(item?.props?.picked)?.name || "",
  hasSource: (_api, item) => Boolean(pageOf(fileOf(item?.props?.picked))),
};

// Values from outside every item, carried into the item's properties by its app (shell/sources).
export const sources = {
  "comfyrun.models.ready": (api, { refresh }) => ensure(api, refresh).status === "ready",
  "comfyrun.models.waiting": (api, { refresh }) => ensure(api, refresh).status !== "ready",
  "comfyrun.models.guide": (api, { t, refresh }) => guide(t, ensure(api, refresh)),
};

const STEPS = { starting: "models.status.starting", hashing: "models.status.hashing", huggingface: "models.status.huggingface", civitai: "models.status.civitai" };
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export const actions = {
  // Where the picked file came from: the server hashes it (once) and asks Hugging Face and Civitai.
  "comfyrun.models.identify": {
    async run({ id }, { api, signal, progress, status }) {
      const file = fileOf(id);
      if (!file) return {};
      await api.comfy.identifyModel(id);
      signal.addEventListener("abort", () => api.comfy.cancelIdentify(id).catch(() => {}));
      for (;;) {
        await wait(700);
        const { jobs } = await api.comfy.modelJobs();
        const job = (jobs || []).find((one) => one.id === id);
        if (!job || job.finished) {
          await reload(api);
          if (signal.aborted || job?.error === "cancelled") status("models.status.cancelled");
          else if (job?.error) status("models.status.failed", { error: job.error });
          else {
            const now = fileOf(id);
            const found = now?.sources || [];
            status(found.length ? "models.status.found" : "models.status.notFound", { name: now?.name || file.name, n: found.length });
          }
          return {};
        }
        const percent = job.total ? Math.floor((job.done / job.total) * 100) : 0;
        progress(STEPS[job.step] || "models.status.starting", { percent, name: job.name });
      }
    },
  },
  // What was published after the picked file, or, with none picked, after every file whose SHA256 is worked out: what is
  // sent is said first, and nothing is sent without a yes.
  "comfyrun.models.later": {
    async run({ id }, { api, signal, confirm, progress, status, t }) {
      const picked = fileOf(id);
      const files = picked ? [picked] : current().files.filter((file) => file.sha256);
      if (!files.length) {
        status("models.status.noHashes");
        return {};
      }
      const places = new Set(files.flatMap((file) => (file.sources || []).filter((one) => one.site === "huggingface").map((one) => `${one.title}/${String(one.version).split("/").slice(0, -1).join("/")}`)));
      const hashes = new Set(files.map((file) => file.sha256 || file.id));
      const key = !files[0].sha256 ? "hashFirst" : places.size ? "both" : "civitai";
      if (!(await confirm(`models.confirm.${key}`, { n: hashes.size, m: places.size, size: sizeText(files[0].size || 0) }, { title: t("models.confirm.title"), okText: t("models.confirm.send") }))) return {};
      const { started } = await api.comfy.checkLater(files.map((file) => file.id));
      if (!started) {
        status("models.status.laterBusy");
        return {};
      }
      const stop = () => api.comfy.cancelIdentify("later").catch(() => {});
      signal.addEventListener("abort", stop);
      if (signal.aborted) stop();
      for (;;) {
        await wait(700);
        const { jobs } = await api.comfy.modelJobs();
        const job = (jobs || []).find((one) => one.id === "later");
        if (job && !job.finished) {
          const percent = job.total ? Math.floor((job.done / job.total) * 100) : 0;
          const counted = job.step === "huggingface" && job.total > 1;
          progress(counted ? "models.status.laterCount" : STEPS[job.step] || "models.status.starting", { percent, name: job.name, done: job.done, total: job.total });
          continue;
        }
        await reload(api);
        if (signal.aborted || job?.error === "cancelled") status("models.status.cancelled");
        else if (job?.error) status("models.status.failed", { error: job.error });
        else {
          const now = files.map((file) => fileOf(file.id)).filter(Boolean);
          status("models.status.laterDone", { n: now.length, some: now.filter((file) => laterState(file) === "some").length });
        }
        return {};
      }
    },
  },
  // The page to read about the picked file, in a new tab.
  "comfyrun.models.open": {
    async run({ id }, { api }) {
      const url = pageOf(fileOf(id));
      if (url) await api.window.openPage(url);
      return {};
    },
  },
  // Look at ComfyUI's folders again.
  "comfyrun.models.rescan": {
    async run(_inputs, { api, status }) {
      await reload(api);
      const st = current();
      if (st.status === "ready") status("models.status.listed", { n: st.files.length });
      else status("models.status.failed", { error: st.error });
      return {};
    },
  },
};
