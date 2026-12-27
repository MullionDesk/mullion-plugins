/* Scratch Board declarative scripts: the board is a list of named values (core `named`, { name, kind, value }).
 * What is copied (a port's own 「コピー」, kept by the shell) is shown as its first element, read only, named
 * クリップボード; under it the guide card (the drop strip: the whole window takes what is carried), then its own. */

const copy = (value) => (value === undefined ? null : JSON.parse(JSON.stringify(value)));

// A picture that came as an address on the ComfyUI server is not one the board can keep: it is read in as a data URL
// (api.store.inline: the sandbox lets it for the pictures this run was handed, which this one was) and kept as a file of
// the library's when it is put down.
const isTransient = (value) => typeof value === "string" && /^\/api\/comfy\/view\?/.test(value);

export const derived = {
  // Whether the board holds nothing of its own yet: its drop strip is tall then.
  "scratch.empty": (api, item, { read }) => !(read("entries") || []).length,
  // What is copied, as the one element of a read-only list (drawn first in the board's list), named クリップボード.
  // Kept as { id, value } by the list, always by the same id; nothing copied, its value is empty (the card says how).
  "scratch.copied": async (api, item, { t }) => {
    const clip = await api.props.copied();
    return [{ id: "clip", value: { name: t("scratch.copied.title"), kind: clip ? clip.kind : "", value: clip ? copy(clip.value) : null } }];
  },
  "scratch.hasCopied": async (api) => Boolean(await api.props.copied()),
};

export const actions = {
  // The first card's close button: the copy is let go of (the card stays, saying how to copy).
  "scratch.letGo": {
    async run(_inputs, { api } = {}) {
      await api.props.dropCopied();
      return {};
    },
  },
  // What a grip let go on the board carries, as a new named value named by its type, at its end.
  "scratch.put": {
    async run({ entries, value, kind, from }, { api, status } = {}) {
      const kept = copy(value);
      // A named value (a variable) is one as it is, its name kept: not a named value holding a named value. The copied
      // value's own card (carried from the board's first element, `copied`) is named by its type instead: its name says
      // where it was, not what it is.
      const fromCopied = Boolean(from && from.key === "copied" && Array.isArray(from.path) && from.path[0] === "clip");
      const isNamed = (k, v) => v && typeof v === "object" && typeof v.kind === "string" && (k === "named" || ((api.types.ofKind(k) || {}).ancestors || []).includes("named"));
      let entry = isNamed(kind, kept) ? { name: kept.name && !fromCopied ? kept.name : api.types.label(kept.kind), kind: kept.kind, value: kept.value ?? null } : { name: api.types.label(kind), kind, value: kept };
      // A named value holding a named value (a variable copied, then put here from the clipboard) is the one inside,
      // its name kept: never a named value in a named value.
      for (let depth = 0; depth < 8 && isNamed(entry.kind, entry.value); depth += 1) {
        const inner = entry.value;
        entry = { name: inner.name || api.types.label(inner.kind), kind: inner.kind, value: inner.value ?? null };
      }
      // What it holds, however it came (as it is, or in a named value: the copied one, a variable), kept as the
      // board's own: a picture on the ComfyUI server, or each such picture of a list, fetched and kept as a file.
      const keep = async (src) => {
        if (!isTransient(src) || !api || !api.store) return src;
        try {
          return await api.store.keepFile(await api.store.inline(src));
        } catch (error) {
          if (status) status("scratch.status.failed", { error: error.message || error });
          return src;
        }
      };
      if (entry.kind === "image" || entry.kind === "video") entry.value = await keep(entry.value);
      else if (entry.kind === "list:picture" && Array.isArray(entry.value)) {
        entry.value = await Promise.all(entry.value.map(async (one) => (one && one.value && typeof one.value === "object" ? { ...one, value: { ...one.value, src: await keep(one.value.src) } } : one)));
      }
      return { entries: [...(Array.isArray(entries) ? entries : []), entry] };
    },
  },
};
