/* The detailed settings of a run app: the rows of its template (`settings`), what they hold, and which of them are shown.
 *
 * A row is one input of one node, "<node>::<input>". What the item holds for it is in its `settings` list, [{ id, value }] under
 * that id -- the rows of a chain's later steps, and the rows no property holds (the attention row attention.js adds).
 * A row of a template built in code may be bound to a property of the item (`prop`, runlib.js `builders`): the property holds it,
 * whichever engine, and the list is not used for it.
 *
 * A setting may say when it counts (`when`): a setting hidden by it keeps its value and is still sent, but
 * is neither drawn nor asked about by the readiness check (a model it names need not be installed).
 */

export const idOf = (pair) => `${pair.node_id}::${pair.input_key}`;
const isRecord = (value) => !!value && typeof value === "object" && !Array.isArray(value);

// The list the rest of the runner reads: [{ id: "<node>::<input>", value }]. `main` is the settings of the engine's template:
// a row bound to a property takes what the property holds (read with `read(prop)`), if it holds anything; the rest of the list
// (a chain step's) is kept as it is.
export function settingsView(raw, main, read = null) {
  const list = Array.isArray(raw) ? raw : [];
  if (!(read && main.some((setting) => setting.prop))) return list;
  const out = new Map(list.map((one) => [one.id, one]));
  for (const setting of main) {
    if (!setting.prop) continue;
    const value = read(setting.prop);
    if (value !== undefined) out.set(idOf(setting), { id: idOf(setting), value });
  }
  return [...out.values()];
}

// The list with one setting set (a row of the main template, or one of a chain step's).
export function settingsWrite(raw, setting, value) {
  const list = Array.isArray(raw) ? raw : [];
  const plain = idOf(setting);
  return [...list.filter((one) => one.id !== plain), { id: plain, value }];
}

// The properties an engine item's settings are bound to, by item type: what a run keeps with it (runner.js snapshotOf).
const BOUND = new Map();
export const setBoundKeys = (type, keys) => BOUND.set(type, [...keys]);
export const boundKeys = (type) => BOUND.get(type) || [];

// ---- when a setting counts ----------------------------------------------------------------------------------------
// { id, equals | notEquals | in | matches | notMatches | above | below }, or { all: [...] }, { any: [...] }, { not: cond }.
// `id` is another setting of the same template ("<node>::<input>"); what it holds now, or its default.
export const WHEN_TESTS = ["equals", "notEquals", "in", "matches", "notMatches", "above", "below"];

export function whenProblem(when, ids, path = "when") {
  if (!isRecord(when)) return `${path}: expected a condition`;
  for (const group of ["all", "any"]) {
    if (group in when) {
      if (Object.keys(when).length !== 1 || !Array.isArray(when[group]) || !when[group].length) return `${path}.${group}: expected a list of conditions`;
      for (const [n, one] of when[group].entries()) {
        const bad = whenProblem(one, ids, `${path}.${group}[${n}]`);
        if (bad) return bad;
      }
      return "";
    }
  }
  if ("not" in when) return Object.keys(when).length === 1 ? whenProblem(when.not, ids, `${path}.not`) : `${path}: not takes one condition`;
  const tests = Object.keys(when).filter((key) => key !== "id");
  if (typeof when.id !== "string" || !ids.has(when.id)) return `${path}.id: expected a setting of the template ("<node>::<input>")`;
  if (tests.length !== 1 || !WHEN_TESTS.includes(tests[0])) return `${path}: expected one of ${WHEN_TESTS.join(", ")}`;
  const test = tests[0];
  if (test === "in" && !Array.isArray(when.in)) return `${path}.in: expected a list`;
  if ((test === "matches" || test === "notMatches") && typeof when[test] !== "string") return `${path}.${test}: expected a pattern`;
  if ((test === "above" || test === "below") && !Number.isFinite(when[test])) return `${path}.${test}: expected a number`;
  if (test === "matches" || test === "notMatches") {
    try {
      new RegExp(when[test], "i");
    } catch {
      return `${path}.${test}: not a pattern`;
    }
  }
  return "";
}

// Whether `when` holds, with `valueOf(id)` the value of a setting of the template now.
export function whenHolds(when, valueOf) {
  if (!when) return true;
  if (when.all) return when.all.every((one) => whenHolds(one, valueOf));
  if (when.any) return when.any.some((one) => whenHolds(one, valueOf));
  if (!("id" in when)) return !whenHolds(when.not, valueOf);
  const value = valueOf(when.id);
  if ("equals" in when) return value === when.equals;
  if ("notEquals" in when) return value !== when.notEquals;
  if ("in" in when) return when.in.includes(value);
  if ("matches" in when) return new RegExp(when.matches, "i").test(String(value ?? ""));
  if ("notMatches" in when) return !new RegExp(when.notMatches, "i").test(String(value ?? ""));
  if ("above" in when) return Number(value) > when.above;
  return Number(value) < when.below;
}

// Whether one setting of `settings` counts, given what the list holds (a template's own default where it holds none).
export function isShown(setting, settings, held) {
  if (!setting.when) return true;
  const values = new Map((Array.isArray(held) ? held : []).map((one) => [one.id, one.value]));
  const valueOf = (id) => (values.has(id) ? values.get(id) : (settings.find((one) => idOf(one) === id) || {}).default);
  return whenHolds(setting.when, valueOf);
}
