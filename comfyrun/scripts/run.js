/* A run, sent and collected -- the part of the runner that is not a window.
 *
 * Nothing here reads the page: what the run is of (the api, the item's values, the template's functions, the
 * words) comes in as arguments, and the runs in flight are the caller's. So the same code is called by the run kit
 * for an item's action, and can be by an action of a plugin's own worker (wiki/untrusted-plugins.md 書けるもの). No imports, for the same
 * reason.
 *
 *   executeRun        one run: what the item supplies, the pictures sent up, the graph filled in and sent, what it
 *                     read, what the item does with that, the history (what the item is set up with is runconfig.js's)
 *   snapshotOf ...    a run settings as one value (a run preset, a history entry), and putting one back
 *   PICTURES ...      where the pictures going in are kept
 */

export const SEED_KEYS = ["seed", "noise_seed"];
const TEXT_KEYS = ["text", "string", "strings"];

// How long one graph may run (seconds): past it the server stops it.
export const TIMEOUT = 30 * 60;
// How far a graph got, said with these keys on ComfyUI's row (comfy:run's run fills in the values).
export const PROGRESS = {
  queued: "comfyrun.run.queued",
  steps: "comfyrun.run.stepping",
  running: "comfyrun.run.running",
  waiting: "comfyrun.run.waiting",
};

// ---- a run, as a value -------------------------------------------------
// What a run settings window is set to, as one record: the properties it
// holds and the documents its editors hold -- the prompt parts, the
// negative ones. It is what a run preset saves and what a
// history entry keeps, and one shape for both is what lets an entry be
// restored by the same code that loads a preset.
//
// The picture going in is left out unless asked for. A preset is how a
// run is set up, and the picture is what it is run on; a history entry is
// what happened, and there the picture is part of it.
// `engine` belongs to an item over several engines (see
// runlib.js, `engines`): it goes with a run, as the settings bound to the properties do.
export const RUN_KEYS = ["text", "promptText", "negativeText", "size", "seed", "randomSeed", "settings", "engine"];
// The lists a run is made of besides its plain properties: the item's own (it
// holds them; the editor windows are views of them).
export const RUN_DOCS = ["parts", "negativeParts", "keyframes", "references", "pictures"];
// Where the pictures going in are kept: the tool's first picture block in
// `image`, its second in `image2` (Wan's first and last frame), and so on,
// each with the name of the file beside it -- and, for a keyframe, the frame
// it goes at. By order rather than by block key, so a run preset or history
// entry of one picture tool fits any other.
export const PICTURES = [
  ["image", "imageName"],
  ["image2", "image2Name"],
  ["image3", "image3Name", "frame3"],
  ["image4", "image4Name", "frame4"],
  ["image5", "image5Name", "frame5"],
  // Further pictures with no frame: references (MiniMax H3 takes nine,
  // after its five frames; Qwen-Image 2.1's edit sixteen pictures in all).
  ...[6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16].map((n) => [`image${n}`, `image${n}Name`]),
  // The seventeenth: Image Edit's mask (`mask_image`, the block after its sixteen pictures).
  ["image17", "image17Name"],
];
// An item may keep a run of those pictures as one image list instead (`pictureLists`: [{ key, first, count }],
// `first` the place in PICTURES of the list's first picture): MiniMax H3's keyframes and references, Image Edit's
// pictures from the first (the one edited) on. The picture in a slot is then the list's picture at that place, and
// the slot's own property is not read.
export const PICTURE_PLACES = PICTURES.length;
// The properties of the pictures, by place (image, image2 ... image17).
export const PICTURE_PROPS = PICTURES.map(([key]) => key);
export function listOfSlot(lists, key) {
  const at = PICTURES.findIndex(([one]) => one === key);
  const list = (lists || []).find((one) => at >= one.first && at < one.first + one.count);
  return list ? { list, index: at - list.first } : null;
}
const listedValue = (found, get) => {
  const held = get(found.list.key);
  const one = Array.isArray(held) ? held[found.index] : null;
  return one && typeof one === "object" && "value" in one ? one.value : one;
};
export function listedPicture(lists, get, key) {
  const found = listOfSlot(lists, key);
  if (!found) return undefined;
  const value = listedValue(found, get);
  return (value && typeof value === "object" ? value.src : typeof value === "string" ? value : "") || "";
}
// The frame of a keyframe place (`frame3` ...) whose picture is in a list of pictures at frames (`each: "keyframe"`):
// the list's picture's own. Undefined where the frame is the place's own property.
export function listedFrame(lists, get, frameKey) {
  const slot = PICTURES.find((one) => one[2] === frameKey);
  const found = slot && listOfSlot(lists, slot[0]);
  if (!found || found.list.each !== "keyframe") return undefined;
  const value = listedValue(found, get);
  const at = Number(value && typeof value === "object" ? value.frame : NaN);
  return Number.isFinite(at) && at >= 0 ? Math.round(at) : undefined;
}
// Every slot's picture by its key, the listed ones read off their lists.
export function picturesIn(lists, get) {
  return Object.fromEntries(PICTURES.map(([key]) => [key, listedPicture(lists, get, key) ?? get(key)]));
}
export const clone = (value) => (value === undefined ? undefined : JSON.parse(JSON.stringify(value)));
export const valueIn = (entry, key) => entry && (entry.properties.find((one) => one.key === key) || {}).value;

// An optional picture nobody gave: the node it would have been loaded
// into goes, and with it every node that takes it as its picture (an
// `image` or `images` input -- a resize, a crop) further down. Any other
// input pointing at what went is left unconnected instead: that is the
// consumer's own optional input, the one the picture was for.
//
// Unless the consumer says it is only there for that picture. A node whose
// `_meta.passThrough` names, per output, the input to hand on in its place
// is stepped over instead: whoever took its output n takes that input. It
// is how a chain of nodes each adding one keyframe to a strip loses a link
// without breaking -- the node for a missing keyframe hands on the strip it
// was given. ComfyUI never reads `_meta`, so the graph runs as it is when
// every picture is there.
export function unwire(graph, assignment) {
  const gone = new Set(
    Object.values(assignment || {})
      .map((pair) => pair && String(pair.node_id))
      .filter(Boolean)
  );
  const fedBy = (value) => Array.isArray(value) && gone.has(String(value[0]));
  for (let grew = true; grew; ) {
    grew = false;
    for (const [id, node] of Object.entries(graph)) {
      // A node that can be stepped over is, even when the picture it lost
      // came in as `image` (MiniMax H3's AddGuide takes it that way).
      const steps = node._meta && Array.isArray(node._meta.passThrough);
      if (!gone.has(id) && !steps && (fedBy(node.inputs.image) || fedBy(node.inputs.images))) {
        gone.add(id);
        grew = true;
      }
    }
  }
  const stepped = new Map();
  for (const [id, node] of Object.entries(graph)) {
    const pass = node._meta && node._meta.passThrough;
    if (!gone.has(id) && Array.isArray(pass) && Object.values(node.inputs).some(fedBy)) stepped.set(id, pass);
  }
  // Where a link to a stepped-over node really leads, through any number
  // of them in a row.
  const follow = (link) => {
    for (let hops = 0; Array.isArray(link) && stepped.has(String(link[0])) && hops < 64; hops++) {
      const [id, slot] = link;
      link = graph[String(id)].inputs[stepped.get(String(id))[slot]];
    }
    return link;
  };
  for (const [id, node] of Object.entries(graph)) {
    if (gone.has(id) || stepped.has(id)) continue;
    for (const [key, value] of Object.entries(node.inputs)) {
      if (Array.isArray(value) && stepped.has(String(value[0]))) {
        const to = follow(value);
        if (to === undefined) delete node.inputs[key];
        else node.inputs[key] = to;
      }
    }
  }
  for (const id of [...gone, ...stepped.keys()]) delete graph[id];
  for (const node of Object.values(graph)) {
    for (const [key, value] of Object.entries(node.inputs)) if (fedBy(value)) delete node.inputs[key];
  }
}

// A stand-in (`_meta.standIn`, input names) is an input a node is given only to
// be handed on when the node is stepped over: Qwen-Image-Edit's encoding of
// the picture to edit hands on a blank latent when there is no picture. Where
// the node stays, the stand-in goes before the graph is sent -- ComfyUI would
// hand it to the node as an argument the node does not take.
export function withoutStandIns(graph) {
  for (const node of Object.values(graph || {})) {
    const names = node && node._meta && node._meta.standIn;
    if (Array.isArray(names)) for (const name of names) delete node.inputs[name];
  }
}

// `over`: values that stand in place of the item's -- what a run has just written (the seed it drew) and the item
// does not show yet (see valuesOf).
export function snapshotOf(shapeOf, api, settingsId, options) {
  return snapshotFrom(shapeOf, api.items.get(settingsId), options);
}

// The same of an item's entry ({ id, type, properties: [{ key, value }] }), wherever it was made: the api's, or one made from
// what an action was given (runaction.js), which is all a run in a worker has.
export function snapshotFrom(shapeOf, settings, { withImage = false, over = {} } = {}) {
  if (!settings) return null;
  const snap = {};
  const shape = shapeOf(settings.type);
  const read = (key) => (Object.prototype.hasOwnProperty.call(over, key) ? over[key] : valueIn(settings, key));
  for (const key of shape.keys) {
    const value = read(key);
    if (value !== undefined) snap[key] = clone(value);
  }
  for (const key of shape.docs) {
    const value = read(key);
    if (Array.isArray(value)) snap[key] = clone(value);
  }
  if (withImage) {
    for (const [key, nameKey, frameKey] of PICTURES) {
      snap[key] = read(key) || "";
      snap[nameKey] = read(nameKey) || "";
      // Not every item holds a frame (one that declares itself holds only its own): nothing undefined goes in a run.
      if (frameKey && read(frameKey) !== undefined) snap[frameKey] = read(frameKey);
    }
  }
  return snap;
}

// Written back through items:write, so the api has to be the run settings'
// own or an owner's: the app dashboard loading a preset, the run settings
// restoring an entry. Only what the record holds is written -- a preset
// saved before a list existed leaves the list alone.
// What putting a saved run into a run item of `type` writes, as [{ key, value }]: what applySnapshot sets, and what an
// item writes when a saved run is set as its input "preset" (surface.js).
export function snapshotWrites(shapeOf, type, snap) {
  if (!snap || typeof snap !== "object") return [];
  const shape = shapeOf(type);
  const out = [];
  const put = (key, value) => {
    if (!shape.holds || shape.holds(key)) out.push({ key, value: clone(value) });
  };
  for (const key of shape.keys) {
    if (key in snap) put(key, snap[key]);
  }
  for (const [key, nameKey, frameKey] of PICTURES) {
    if (!(key in snap)) continue;
    put(key, snap[key] || "");
    put(nameKey, snap[nameKey] || "");
    if (frameKey && typeof snap[frameKey] === "number") put(frameKey, snap[frameKey]);
  }
  for (const key of shape.docs) {
    if (key in snap && Array.isArray(snap[key])) put(key, snap[key]);
  }
  return out;
}

export function applySnapshot(shapeOf, api, settingsId, snap, { results } = {}) {
  const settings = api.items.get(settingsId);
  if (!settings || !snap || typeof snap !== "object") return false;
  for (const { key, value } of snapshotWrites(shapeOf, settings.type, snap)) api.items.set(settingsId, key, value);
  if (results) api.items.set(settingsId, "results", clone(results));
  return true;
}

// What a tool's blocks are, by the kind of value they carry.
export const isImage = (kind) => kind === "value.image";
export const isVideo = (kind) => kind === "value.video";
// A picture and the frame it goes at.
export const isKeyframe = (kind) => kind === "value.keyframe";
export const isPicture = (kind) => isImage(kind) || isKeyframe(kind);
export const isSize = (kind) => kind === "value.image_size";
// The parts of a block's value that each go to a field of their own.
export const selectorsOfKind = (kind) => (isSize(kind) ? ["width", "height"] : isKeyframe(kind) ? ["image", "frame"] : ["value"]);
// A list of prompts is built from prompt parts; every other prompt is
// one piece of text.
export const isParts = (kind) => kind === "value.prompt_list";
export const isText = (kind) => !isPicture(kind) && !isVideo(kind) && !isSize(kind) && !isParts(kind);

const idOf = (pair) => `${pair.node_id}::${pair.input_key}`;

// What the settings list holds, by the id of the row.
export const settingValues = (list) =>
  Object.fromEntries((Array.isArray(list) ? list : []).map((entry) => [entry.id, entry.value]));

// What a finished ComfyUI job produced for one read block: the images
// written by the node it names (or the node feeding it), else any text.
// A video is one of the images: SaveWEBM and SaveVideo report their file
// under `images` as well, and VideoHelperSuite's combine under `gifs`.
// Kept as a reference like a picture -- what it is, a still or a moving
// one, is the file's to say, and whatever draws it looks there.
export function collect(outputs, read) {
  const found = [];
  for (const nodeId of [read.node_id, read.source_node_id]) {
    const output = nodeId && outputs[nodeId];
    if (!output) continue;
    // `src`: the copy the run's task kept here, where it could (comfy:run's run).
    const kept = (ref) => (typeof ref.src === "string" && ref.src ? { src: ref.src } : {});
    [...(output.images || []), ...(output.gifs || [])].forEach((ref) =>
      found.push({ key: read.key, kind: "image", ref: { filename: ref.filename, subfolder: ref.subfolder || "", type: ref.type || "output" }, ...kept(ref) })
    );
    // A 3D file (SaveGLB and the like report theirs under `3d`): kept by
    // reference the way a picture is, and drawn by nothing here -- the
    // item that asked for one knows what it is for.
    (output["3d"] || []).forEach((ref) =>
      found.push({ key: read.key, kind: "mesh", ref: { filename: ref.filename, subfolder: ref.subfolder || "", type: ref.type || "output" }, ...kept(ref) })
    );
    if (found.length) return found;
    for (const key of TEXT_KEYS) {
      const value = output[key];
      const text = Array.isArray(value) ? value.filter(Boolean).join(", ") : typeof value === "string" ? value : "";
      if (text) return [{ key: read.key, kind: "text", text }];
    }
  }
  return found;
}

// `comfy`: the run action's comfy:run (its run stops with the action and says how far it got on its line).
// `ctx`: { again, get, set } -- what the item holds (the seed) and whether this run is one taken up again.
async function runGraph(t, comfy, ctx, job, tpl, graph, reads) {
  if (job.cancelled) return null;
  // The seed is a number the item keeps, so the picture that came out can
  // be asked for again. Re-rolling is a switch beside it: on, a new one
  // is drawn and written back before the run, so what is in the field is
  // always what was actually sent -- the old switch changed the seed
  // without ever saying to what.
  //
  // A seed the template pins or opens up as a setting is the template's,
  // and is left alone.
  // (A run taken up again keeps the seed it was sent with, which the item holds.)
  const rolling = ctx.get("randomSeed") && !ctx.again;
  const seed = rolling ? Math.floor(Math.random() * 2 ** 32) : Math.floor(Number(ctx.get("seed")) || 0);
  if (rolling) ctx.set("seed", seed);
  const decided = new Set([...tpl.settings, ...tpl.fixed].map(idOf));
  for (const [nodeId, node] of Object.entries(graph)) {
    for (const key of SEED_KEYS) {
      if (typeof node.inputs[key] === "number" && !decided.has(`${nodeId}::${key}`)) {
        node.inputs[key] = seed;
      }
    }
  }
  // What a run made is copied to where Mullion keeps its own files as it ends, by the server's task: each file
  // comes with `src`, and is shown from that copy from here on (one without, from ComfyUI: see healOutputs).
  const said = await comfy.run(graph, { timeout: TIMEOUT, progress: PROGRESS });
  if (job.cancelled) return null;
  if (!said.ok) throw new Error(said.error || t("comfyrun.run.failed"));
  const outputs = said.outputs;
  const results = reads.flatMap((read) => collect(outputs, read));
  // Nothing where the read blocks point, but pictures somewhere else:
  // the template is reading the wrong node. ComfyUI reports only what
  // its output nodes -- PreviewImage, SaveImage -- made, so a read block
  // pointed at any other node finds nothing. Say which node did make
  // something, so the template can be pointed at it.
  if (!results.length) {
    const nodeName = (id) => `${(graph[id] && graph[id].class_type) || "?"} #${id}`;
    const made = Object.entries(outputs)
      .filter(([, output]) => [output.images, output.gifs].some((list) => Array.isArray(list) && list.length))
      .map(([id]) => nodeName(id));
    if (made.length) {
      job.hint = t("comfyrun.run.readElsewhere", {
        target: reads.map((read) => `${nodeName(read.node_id)} · ${read.input_key}`).join(", "),
        found: made.join(", "),
      });
    }
  }
  return results;
}

// What a run reads and writes: `read(key)` the item's values, `write(key, value)` where a value goes (the item).
// A run reads what it wrote itself -- the seed it drew, the answer it read -- whether or not the write has reached
// the item. In a worker the write goes through a message and the item shows it later (at the end of the action,
// where the action does not say it sooner), so the run cannot ask the item for what it has just said; and what is
// kept of the run as it ends (the history entry) is of what the run did, which is `written`.
export function valuesOf(read, write) {
  const written = {};
  return {
    get: (key) => (Object.prototype.hasOwnProperty.call(written, key) ? written[key] : read(key)),
    set: (key, value) => {
      written[key] = value;
      if (write) write(key, value);
    },
    written,
  };
}

// ---- the run itself ----------------------------------------------------
// Everything a run needs comes in as an argument, so it is the same code wherever it is
// called from: a window's body (the page) or an action of the plugin's own worker.
//
//   env.api         what the run reads and writes through: api.comfy.upload (the pictures going in), the items
//   env.itemId      the run settings item the run is of
//   env.jobs        the runs in flight, by item id (a Map): one run an item
//   env.t           the words
//   env.platform    the program the template runs on, for the line the run's progress is said on
//   env.ctx         { get(key), set(key, value), progress(message, on), refreshAll() }: the item's values, and where
//                   the progress and "a run is on" are said
//   env.kit         { coerceTemplate, buildRun, blocksOf, blockersOf, partsValue(api, slots) }: the template's functions, the
//                   readiness check, and the prompt parts as the template writes them
//   env.readyRun    what the readiness check is told of what runs after (`{ ollama }`)
//   env.hooks       what differs between the apps:
//     template()            the template to run (the value of the item's `template`)
//     settings(tpl)         the settings list of that template, [{ id, value }]
//     blockers()            what else stands in the way of running, as lines (optional)
//     pictureOf(slot)       the picture a slot holds (image, image2 ...), frameOf(slot) the frame of a keyframe place
//     parts(key)            one prompt block's parts, as slots
//     prepare({ width, height, report })   what the item makes for a run itself (optional)
//     sort(results, { signal, cancelled, report, progress })   what the item does with what it read (optional)
//     onFinished(results, tpl, { seconds, runId, written })   told when a run has finished with an answer (optional);
//                           `written`: what the run set on the item itself (the seed it drew, the results), by key
//   What these are made of, from the item's data and the item's type, is runconfig.js's (runSetup).
//
// `report`: where the line "what the run came to" goes (the window's status, or the action's). `again`: when
// the run began, for one taken up again after the page was read -- what it sent stands, so what stood before
// it (the checks) is not asked again. `comfy`: the run action's comfy:run, whose calls stop with the action
// and say how far they got on its line.
export async function executeRun(env, { report, signal, again = 0, runId = "", comfy = env.api.comfy }) {
  const { api, itemId, jobs, t, ctx: said, kit, hooks, readyRun, platform } = env;
  // Its own writes are seen by its own reads (valuesOf); progress and refreshes are said as given.
  const ctx = { ...said, ...valuesOf(said.get, said.set) };
  const { coerceTemplate, buildRun, blocksOf, blockersOf, partsValue } = kit;
  if (jobs.has(itemId) || signal?.aborted) return;
  const current = coerceTemplate(hooks.template());
  const blocking = [
    ...blockersOf(api, [hooks.template()], hooks.settings(current), () => ctx.refreshAll(), readyRun),
    ...(hooks.blockers ? hooks.blockers() : []),
  ];
  if (blocking.length && !again) return report(blocking[0]);
  const running = { cancelled: false };
  // What the run says as it goes: in the state row of the program it works with. A chained step runs on its own
  // program (the tagger on ComfyUI, the sorting on Ollama), so it says which.
  const say = (message, on = platform) => ctx.progress(message, on === "ollama" ? "ollama" : "comfyui");
  // From the press to the answer, kept with the run in the history.
  const startedAt = again || Date.now();
  // A run stopped: what it is waiting for is the action's, whose signal stops the graph on ComfyUI with it.
  const abort = () => {
    running.cancelled = true;
  };
  signal?.addEventListener("abort", abort, { once: true });
  jobs.set(itemId, running);
  try {
    // Everywhere, not just here: the preview says a run is on, too.
    ctx.refreshAll();
    // Only ComfyUI graphs run here: asking a model is the item's own (an item with a `sorting`, after this).
    if (current.workflow.platform !== "comfyui") throw new Error(t("comfyrun.run.notComfy"));
    // What the item makes for the run itself rather than asking for: a
    // picture it draws (the 3D pose item's depth pass), parts it adds to
    // a prompt. Made now, at the size the run is at, so what is sent is
    // what is set up at the moment of pressing run.
    const [width, height] = ctx.get("size") || [1024, 1024];
    const supplied = hooks.prepare ? (await hooks.prepare({ width, height, report: say })) || {} : {};
    if (running.cancelled) return;
    const blockValues = {};
    // Optional pictures left empty, whose nodes are taken out below.
    const unfilled = [];
    for (const block of blocksOf(current)) {
      if (block.direction !== "write") continue;
      if (isPicture(block.kind)) {
        // What the item draws comes first, then whatever was put in
        // the box.
        const slot = PICTURES.find(([key]) => key === block.prop) || [];
        // A keyframe's frame is its own node's business; only the
        // picture's nodes come out when there is no picture.
        const pictureOf = (assignment) => (isKeyframe(block.kind) ? { image: assignment.image } : assignment);
        // A place this engine's workflow has nowhere for takes nothing, whatever a list holds there.
        if (block.optional && !Object.values(block.to).some(Boolean)) continue;
        const picture = (supplied.images || {})[block.key] || (slot[0] ? hooks.pictureOf(slot[0]) : "");
        if (!picture && block.optional) {
          unfilled.push(pictureOf(block.to));
          continue;
        }
        if (!picture) throw new Error(t("comfyrun.run.noImage"));
        say(t("comfyrun.run.uploading"));
        // ComfyUI's upload takes a kept picture by its address.
        const sent = (await api.comfy.upload(picture)).name;
        if (running.cancelled) return;
        blockValues[block.key] = isKeyframe(block.kind)
          ? { image: sent, frame: Math.max(0, Math.floor(Number(hooks.frameOf(slot[2])) || 0)) }
          : sent;
      } else if (isSize(block.kind)) {
        blockValues[block.key] = { width, height };
      } else if (isParts(block.kind)) {
        blockValues[block.key] = [...(await partsValue(api, hooks.parts(block.key))), ...((supplied.parts || {})[block.key] || [])];
      } else {
        blockValues[block.key] = ctx.get("text");
      }
    }
    const { graph, reads } = buildRun(current, blockValues, settingValues(hooks.settings(current)));
    for (const assignment of unfilled) unwire(graph, assignment);
    withoutStandIns(graph);
    say(t("comfyrun.run.sending"));
    const comfyCtx = { again, get: (key) => ctx.get(key), set: (key, value) => ctx.set(key, value) };
    let results = await runGraph(t, comfy, comfyCtx, running, current, graph, reads);
    if (running.cancelled || results === null) {
      report(t("comfyrun.run.cancelled"));
      return;
    }

    // What the item does with what was read, if it says so (`sorting.run`: the tags sorted by a model):
    // the answer replaces it, and a stop in the middle of it is a stop of the run.
    if (hooks.sort && results.length) {
      const sorted = await hooks.sort(results, { signal, cancelled: () => running.cancelled, report, progress: say });
      if (running.cancelled || sorted === null) {
        report(t("comfyrun.run.cancelled"));
        return;
      }
      results = sorted;
    }
    ctx.set("results", results);
    report(results.length ? t("comfyrun.run.done") : running.hint || t("comfyrun.run.noResults"));
    // Kept after it is shown rather than before: the answer is what was
    // waited for, and the history is a record of it, not a step of it.
    if (results.length && hooks.onFinished) {
      try {
        await hooks.onFinished(results, current, { seconds: (Date.now() - startedAt) / 1000, runId, written: ctx.written });
      } catch (error) {
        report(t("comfyrun.status.historyFailed", { error: error.message || error }));
      }
    }
  } catch (error) {
    if (!running.cancelled) {
      const said = { key: "comfyrun.status.failed", args: { error: error.message || String(error) } };
      const message = t(said.key, said.args);
      if (signal) throw Object.assign(new Error(message), { said });
      report(message);
    }
  } finally {
    signal?.removeEventListener("abort", abort);
    if (jobs.get(itemId) === running) jobs.delete(itemId);
    say("", platform);
    ctx.refreshAll();
  }
}
