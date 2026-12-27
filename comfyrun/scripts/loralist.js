/* comfyrun.loralist -- the control that draws an engine's LoRAs (the value type comfyrun.loras; loras.js says what they are).
 *
 * The value is [{ id, name, strength }]. The control is a section with a card for each LoRA (the name chosen from the
 * ones ComfyUI's LoRA loader lists, those for the engine's model first where who draws it says that model (`family`); a
 * text field until they arrive or where there is no server; the strength a slider), an add button, and the presets of the
 * type: lists kept by the user, and the property's default, the engine's own list (most often empty).
 * Part of lib:comfyrun.cards (cards.js), which asks for the names (`wantChoices`, readiness.js) and is drawn again when they
 * arrive.
 */

import { fileOptions } from "./cardparts.js";
import { LORA_SOURCE } from "./loras.js";
import { choicesFor } from "./readiness.js";

const listOf = (value, fallback) => (Array.isArray(value) ? value : Array.isArray(fallback) ? fallback : []);

export function loraNodes({ core, describe, t }, desc) {
  const { NODES } = core;
  const api = desc.api;
  const reset = desc.params.default ?? [];
  const list = () => listOf(desc.property.get(), reset);
  const setList = (next) => desc.property.set(next);
  const change = (id, patch) => setList(list().map((one) => (one.id === id ? { ...one, ...patch } : one)));
  const names = choicesFor(LORA_SOURCE);
  const options = names ? fileOptions(names, LORA_SOURCE, desc.params.family || "", reset.map((one) => one.name)) : [];
  const card = (one) => {
    const name = String(one.name || "");
    const nameRow = describe(
      names
        ? {
            type: "enum",
            // A name no longer listed stays choosable, so a saved one is not silently changed.
            options: [...(name && !names.includes(name) ? [{ value: name, label: name }] : []), ...options],
            read: () => name,
            write: (_api, value) => change(one.id, { name: String(value ?? "") }),
          }
        : { type: "string", read: () => name, write: (_api, value) => change(one.id, { name: String(value ?? "") }) },
      { api, key: `${desc.key}-lora-name-${one.id}-${names ? "enum" : "string"}`, label: t("comfyrun.prop.loraName") }
    );
    const strengthRow = describe(
      {
        type: "number",
        control: "slider",
        min: 0,
        max: 2,
        step: 0.05,
        hint: t("comfyrun.hint.loraStrength"),
        read: () => (Number.isFinite(Number(one.strength)) ? Number(one.strength) : 1),
        write: (_api, value) => change(one.id, { strength: Number(value) }),
      },
      { api, key: `${desc.key}-lora-strength-${one.id}`, label: t("comfyrun.prop.loraStrength") }
    );
    return NODES.card(`lora-${one.id}`, name || t("comfyrun.value.loraUnnamed"), [NODES.props(`lora-props-${one.id}`, [nameRow, strengthRow])], [], {
      icon: "layers",
      onDiscard: desc.readonly ? null : () => setList(list().filter((other) => other.id !== one.id)),
    });
  };
  const add = {
    title: t("comfyrun.action.addLora"),
    run: () => {
      const taken = new Set(list().map((one) => one.id));
      let n = list().length + 1;
      while (taken.has(`l${n}`)) n += 1;
      setList([...list(), { id: `l${n}`, name: "", strength: 1 }]);
    },
  };
  const { rowPort } = desc.params;
  const presets = describe(
    { type: "comfyrun.loras", default: reset, ...(rowPort ? { rowPort } : {}), ...(desc.readonly ? { readonly: true } : {}), read: list, write: (_api, value) => setList(listOf(value, [])) },
    { api, key: `${desc.key}-presets`, label: t("comfyrun.section.loras") }
  );
  return [NODES.section("loras", t("comfyrun.section.loras"), [NODES.listCard("lora-list", list().map(card), { icon: "layers", add, presets })], { hint: t("comfyrun.hint.loras") })];
}
