/* The model files the bundled run items name, and where each comes from (docsviewer/docs/wiki/run-items.md).
 *
 * One entry a file: its name as the items' defaults say it, the kind of ComfyUI folder it goes in, the model it is for
 * (`family`, as the Model Manager reads it off a file's header; none for a VAE or a text encoder), its size and SHA256, its
 * licence, and where it can be got ({ site: "huggingface", repo, path } or { site: "civitai", model, version }, the first
 * the one offered). Two entries with one SHA256 or one name are a mistake (_tests/comfyrun/comfyrun-models.mjs), and so is a
 * default no entry names.
 */

export const MODELS = [
  { file: "Qwen-Rapid-AIO-NSFW-v23.safetensors", kind: "checkpoints", family: "qwen-image", size: 28431840023, sha256: "fdb919fc81bea63f13759967fc92c9118142e5c70d4e6795199233a35eefa233", license: "apache-2.0", sources: [{ site: "huggingface", repo: "Phr00t/Qwen-Image-Edit-Rapid-AIO", path: "v23/Qwen-Rapid-AIO-NSFW-v23.safetensors" }] },
  { file: "Qwen-Rapid-AIO-SFW-v23.safetensors", kind: "checkpoints", family: "qwen-image", size: 28431840023, sha256: "060c54a0deda2b802fcc850da48c5406a2a31313b5b5881eea3ceb68f7e18ba0", license: "apache-2.0", sources: [{ site: "huggingface", repo: "Phr00t/Qwen-Image-Edit-Rapid-AIO", path: "v23/Qwen-Rapid-AIO-SFW-v23.safetensors" }] },
  { file: "wan2.2-rapid-mega-aio-v12.safetensors", kind: "checkpoints", family: "wan", size: 23284017800, sha256: "f7a5ac03b86bd8fc935fd7fa74b778b2842a80ab3228e5993fbeeab64239a5b8", license: "apache-2.0", sources: [{ site: "huggingface", repo: "Phr00t/WAN2.2-14B-Rapid-AllInOne", path: "Mega-v12/wan2.2-rapid-mega-aio-v12.safetensors" }] },
  { file: "wan2.2-rapid-mega-aio-nsfw-v12.2.safetensors", kind: "checkpoints", family: "wan", size: 23284018448, sha256: "97c9f3f993c463e22497a6f85bc428dda047bd2d381383a8e77e26ded6312b1e", license: "apache-2.0", sources: [{ site: "huggingface", repo: "Phr00t/WAN2.2-14B-Rapid-AllInOne", path: "Mega-v12/wan2.2-rapid-mega-aio-nsfw-v12.2.safetensors" }] },
  { file: "yue2_3b_int8_convrot.safetensors", kind: "checkpoints", family: "yue2", size: 3960938800, sha256: "96fe199377309001ed8cd26a944baeee8cc31a20ba7c36d1d3c0a7e1f4149db6", sources: [{ site: "huggingface", repo: "Comfy-Org/YuE2", path: "checkpoints/yue2_3b_int8_convrot.safetensors" }] },
  { file: "anima-base-v1.0.safetensors", kind: "diffusion_models", family: "anima", size: 4182218328, sha256: "bd43b7cffe1ed1153d9c41e7beb2f18cb1273eafbaa3af3edd6a173dc90a006e", license: "circlestone-labs-non-commercial-license", sources: [{ site: "huggingface", repo: "circlestone-labs/Anima", path: "split_files/diffusion_models/anima-base-v1.0.safetensors" }] },
  // (Three different files go by this name, and which of them the panorama's workflow was made with is not settled: no size,
  // no place to get it from.)
  { file: "flux1-dev-fp8.safetensors", kind: "diffusion_models", family: "flux", sources: [] },
  { file: "minimax_h3_fl2va_pruned_int8_convrot.safetensors", kind: "diffusion_models", family: "minimax-h3", size: 20970379616, sha256: "e889202c41dafb67b10d67b97f0d8541508036a6090af23425a5c2615d03c47a", license: "minimax-h3-community-license-agreement", sources: [{ site: "huggingface", repo: "Comfy-Org/MiniMax-H3", path: "diffusion_models/minimax_h3_fl2va_pruned_int8_convrot.safetensors" }] },
  { file: "minimax_h3_ref2va_pruned_int8_convrot.safetensors", kind: "diffusion_models", family: "minimax-h3", size: 20970379616, sha256: "9255f52b6677845ad238f20dfaafa94727053694127ab7f255c048f0f9365779", license: "minimax-h3-community-license-agreement", sources: [{ site: "huggingface", repo: "Comfy-Org/MiniMax-H3", path: "diffusion_models/minimax_h3_ref2va_pruned_int8_convrot.safetensors" }] },
  { file: "qwen_image_2512_fp8_e4m3fn.safetensors", kind: "diffusion_models", family: "qwen-image", size: 20430679144, sha256: "5dc80554d5d83390046a2f4a94ece06afb7700bf7b0aaf8bde9769793875876b", license: "apache-2.0", sources: [{ site: "huggingface", repo: "Comfy-Org/Qwen-Image_ComfyUI", path: "split_files/diffusion_models/qwen_image_2512_fp8_e4m3fn.safetensors" }] },
  { file: "qwen_image_2.1_int8_convrot.safetensors", kind: "diffusion_models", family: "qwen-image-2.1", size: 7256783064, sha256: "cb74113cb03faecd79611b01fd7fd642f0aa60d6f0b95086abee214d75eaa57d", license: "qwen-research", sources: [{ site: "huggingface", repo: "Comfy-Org/Qwen-Image-2.1", path: "diffusion_models/qwen_image_2.1_int8_convrot.safetensors" }] },
  { file: "anima-turbo-lora-v0.2.safetensors", kind: "loras", family: "anima", size: 148902616, sha256: "1b55e40bdb1d0e5a78cb498f245fccfdaae97823265db957d2aabdcf4cd3caf1", sources: [{ site: "civitai", model: 2560840, version: 2979642 }] },
  { file: "anima_ref_adapter_v2_r64.safetensors", kind: "loras", family: "anima", size: 183605032, sha256: "71dda6079e18d354e16e3347bc49a9b710afd9495c378efbb833d30cac9cb81b", license: "circlestone-labs-non-commercial-license", sources: [{ site: "huggingface", repo: "BZMLJQ/anima-ref-adapter", path: "anima_ref_adapter_v2_r64.safetensors" }] },
  { file: "Turbo-ANIMA-v3.safetensors", kind: "loras", family: "anima", size: 113132008, sha256: "0f43ebaf028150aabc272c12fc0789be8fba410ada2e976d6cd458b6d918c313", sources: [{ site: "civitai", model: 2619830, version: 3113074 }] },
  { file: "equirectangular_flux_lora_v3_000003072.safetensors", kind: "loras", family: "flux", size: 343805536, sha256: "791b5d871df076afe8cb17861bb276672acf31c6fa79169e38547442785776c4", sources: [{ site: "civitai", model: 735980, version: 823024 }] },
  { file: "minimax_h3_4step_lora_flashgen_v1.0_768p_fl2va_pruned_avg_rank_13_bf16.safetensors", kind: "loras", family: "minimax-h3", size: 185865134, sha256: "1254d62240b1f2f0f2376676338dce40d0464d5f1c6069fc0541c1e8f8f7b067", sources: [{ site: "huggingface", repo: "Kijai/MiniMax-H3-experimental", path: "loras/minimax_h3_4step_lora_flashgen_v1.0_768p_fl2va_pruned_avg_rank_13_bf16.safetensors" }] },
  { file: "minimax_h3_ref2v_turbo_8step_v1.0_768p_comfyui_bf16.safetensors", kind: "loras", family: "minimax-h3", size: 1956193000, sha256: "6a56f41ab4229c9dd845b9501bbd475ee57e112d846cf2e819d534a1ae928c5a", license: "minimax-h3-community-license-agreement", sources: [{ site: "huggingface", repo: "lightx2v/Minimax-H3-Turbo", path: "minimax_h3_ref2v_turbo_8step_v1.0_768p_comfyui_bf16.safetensors" }] },
  { file: "qwen-360-diffusion-2512-int8-bf16-v2.safetensors", kind: "loras", family: "qwen-image", size: 755039336, sha256: "11065421c2a4c8f503ee1be5d6dc0320a9ffb5bfaded2490813046fd2312578d", sources: [{ site: "civitai", model: 2209835, version: 2656963 }] },
  { file: "Qwen-Image-2512-Lightning-4steps-V1.0-fp32.safetensors", kind: "loras", family: "qwen-image", size: 1698951104, sha256: "ad12117461cb41e2ea637fec8df6392ce8e8550c47fbe2b829ed3deb98262066", license: "apache-2.0", sources: [{ site: "huggingface", repo: "lightx2v/Qwen-Image-2512-Lightning", path: "Qwen-Image-2512-Lightning-4steps-V1.0-fp32.safetensors" }] },
  { file: "qwen_image_2.1_turbo_lora_avg_rank_178_bf16.safetensors", kind: "loras", family: "qwen-image-2.1", size: 913314512, sha256: "208dd43250e1e01467ba190572ae2e7107a7870ec1ff026bc65f791fa1e80e95", license: "qwen-research", sources: [{ site: "huggingface", repo: "Comfy-Org/Qwen-Image-2.1", path: "loras/qwen_image_2.1_turbo_lora_avg_rank_178_bf16.safetensors" }] },
  { file: "clip_l.safetensors", kind: "text_encoders", size: 246144152, sha256: "660c6f5b1abae9dc498ac2d21e1347d2abdb0cf6c0c0c8576cd796491d9a6cdd", license: "apache-2.0", sources: [{ site: "huggingface", repo: "comfyanonymous/flux_text_encoders", path: "clip_l.safetensors" }] },
  { file: "qwen3vl_32b_minimax_h3_nvfp4_awq.safetensors", kind: "text_encoders", size: 15687142551, sha256: "35a88d51044231fe332301d7a62aa81e3f2cba62febeb446e2c1e3e0ef76f2c6", license: "minimax-h3-community-license-agreement", sources: [{ site: "huggingface", repo: "Comfy-Org/MiniMax-H3", path: "text_encoders/qwen3vl_32b_minimax_h3_nvfp4_awq.safetensors" }] },
  { file: "qwen3vl_8b_int8_convrot.safetensors", kind: "text_encoders", size: 9350798360, sha256: "8bfd0f6e12abf2d2d697ecc888e5e90b0d6741d6708f05799f53afa560452e8f", license: "qwen-research", sources: [{ site: "huggingface", repo: "Comfy-Org/Qwen-Image-2.1", path: "text_encoders/qwen3vl_8b_int8_convrot.safetensors" }] },
  { file: "qwen_2.5_vl_7b_fp8_scaled.safetensors", kind: "text_encoders", size: 9384670680, sha256: "cb5636d852a0ea6a9075ab1bef496c0db7aef13c02350571e388aea959c5c0b4", license: "apache-2.0", sources: [{ site: "huggingface", repo: "Comfy-Org/Qwen-Image_ComfyUI", path: "split_files/text_encoders/qwen_2.5_vl_7b_fp8_scaled.safetensors" }] },
  { file: "qwen_3_06b_base.safetensors", kind: "text_encoders", size: 1192135096, sha256: "cd2a512003e2f9f3cd3c32a9c3573f820bb28c940f73c57b1ddaa983d9223eba", license: "circlestone-labs-non-commercial-license", sources: [{ site: "huggingface", repo: "circlestone-labs/Anima", path: "split_files/text_encoders/qwen_3_06b_base.safetensors" }] },
  { file: "t5xxl_fp16.safetensors", kind: "text_encoders", size: 9787841024, sha256: "6e480b09fae049a72d2a8c5fbccb8d3e92febeb233bbe9dfe7256958a9167635", license: "apache-2.0", sources: [{ site: "huggingface", repo: "comfyanonymous/flux_text_encoders", path: "t5xxl_fp16.safetensors" }] },
  { file: "qwen3.5_9b_qwen_image_2.1_pe_t2i.int8_convrot.safetensors", kind: "text_encoders", size: 9471072252, sha256: "9182abae56fe05459840a86d22abd21f972061c92fce032630af680c8c5178d3", license: "qwen-research", sources: [{ site: "huggingface", repo: "Comfy-Org/Qwen-Image-2.1", path: "text_encoders/qwen3.5_9b_qwen_image_2.1_pe_t2i.int8_convrot.safetensors" }] },
  { file: "qwen3.5_9b_qwen_image_2.1_pe_i2i.int8_convrot.safetensors", kind: "text_encoders", size: 9471072252, sha256: "32707d01b427e488af252b95c551989aad59f9fec611a694f5db6bde7f0f1f6c", license: "qwen-research", sources: [{ site: "huggingface", repo: "Comfy-Org/Qwen-Image-2.1", path: "text_encoders/qwen3.5_9b_qwen_image_2.1_pe_i2i.int8_convrot.safetensors" }] },
  { file: "sheetsage2_bf16.safetensors", kind: "audio_encoders", size: 1386868122, sha256: "5fd960ce3df281e3f3a889d174584d88f96247711480cf96377b12d7e8b6adc5", sources: [{ site: "huggingface", repo: "Comfy-Org/YuE2", path: "audio_encoders/sheetsage2_bf16.safetensors" }] },
  { file: "ae.safetensors", kind: "vae", size: 335304388, sha256: "afc8e28272cd15db3919bacdb6918ce9c1ed22e96cb12c4d5ed0fba823529e38", license: "apache-2.0", sources: [{ site: "huggingface", repo: "Comfy-Org/Lumina_Image_2.0_Repackaged", path: "split_files/vae/ae.safetensors" }] },
  { file: "minimax_h3_audio_vae_fp32.safetensors", kind: "vae", size: 605254808, sha256: "8e505d95dd1561d47abd43d4238fd40d9bb1ae9e147ed0a4cba778d76ae4db48", license: "minimax-h3-community-license-agreement", sources: [{ site: "huggingface", repo: "Comfy-Org/MiniMax-H3", path: "vae/minimax_h3_audio_vae_fp32.safetensors" }] },
  { file: "minimax_h3_video_vae_fp16.safetensors", kind: "vae", size: 5207808496, sha256: "7c1f131492e7eddacaac9069a61b81bdd39de5cc96561e677c5eab1cdce5e522", license: "minimax-h3-community-license-agreement", sources: [{ site: "huggingface", repo: "Comfy-Org/MiniMax-H3", path: "vae/minimax_h3_video_vae_fp16.safetensors" }] },
  { file: "qwen_image_2.1_vae_bf16.safetensors", kind: "vae", size: 675509688, sha256: "bb21f7473051e1ac368515dd3f2e15cd44d7a11748ee8823e1ddca3e4876b7c9", license: "qwen-research", sources: [{ site: "huggingface", repo: "Comfy-Org/Qwen-Image-2.1", path: "vae/qwen_image_2.1_vae_bf16.safetensors" }] },
  { file: "qwen_image_vae.safetensors", kind: "vae", size: 253806246, sha256: "a70580f0213e67967ee9c95f05bb400e8fb08307e017a924bf3441223e023d1f", license: "apache-2.0", sources: [{ site: "huggingface", repo: "Comfy-Org/Qwen-Image_ComfyUI", path: "split_files/vae/qwen_image_vae.safetensors" }] },
  { file: "anima-lllite-inpainting-v2.safetensors", kind: "model_patches", family: "anima", size: 65772872, sha256: "5242e677d2be34ee70ca7c97c3b14ff5ee49838c03fc1e60ac4852a180db6ef5", license: "circlestone-labs-non-commercial-license", sources: [{ site: "huggingface", repo: "Comfy-Org/Anima-LLLite", path: "model_patches/anima-lllite-inpainting-v2.safetensors" }] },
  { file: "anima-vace-depth.safetensors", kind: "controlnet", family: "anima", size: 595906144, sha256: "29762e7037bd74b70abaa832c79d10159d5e7e0612045961318e304eb50e802d", license: "circlestone-labs-non-commercial-license", sources: [{ site: "huggingface", repo: "TaihoC/Anima-ControlNet-VACE-Depth", path: "anima-vace-depth.safetensors" }] },
  { file: "moge_2_vitl_normal_fp16.safetensors", kind: "geometry_estimation", size: 661859924, sha256: "cb1a692d03235671e959e81360d7b4d9f44aefadb1f852d6ca6aa17799d5e31f", license: "mit", sources: [{ site: "huggingface", repo: "Comfy-Org/MoGe", path: "geometry_estimation/moge_2_vitl_normal_fp16.safetensors" }] },
];

// The inputs a model file is chosen with, and the kind of folder ComfyUI lists for each.
const KINDS = {
  "CheckpointLoaderSimple::ckpt_name": "checkpoints",
  "UNETLoader::unet_name": "diffusion_models",
  "LoraLoaderModelOnly::lora_name": "loras",
  "AnimaRefAdapter::lora_name": "loras",
  "CLIPLoader::clip_name": "text_encoders",
  "DualCLIPLoader::clip_name1": "text_encoders",
  "DualCLIPLoader::clip_name2": "text_encoders",
  "VAELoader::vae_name": "vae",
  "ModelPatchLoader::name": "model_patches",
  "ACN_ControlNetLoaderAdvanced::cnet": "controlnet",
  "LoadMoGeModel::model_name": "geometry_estimation",
};
export const kindOf = (source) => (source && KINDS[`${source.class_type}::${source.input_key}`]) || "";

// The inputs whose files can be told apart by the model they are for, and whether that input takes a LoRA.
const JUDGED = { "CheckpointLoaderSimple::ckpt_name": false, "UNETLoader::unet_name": false, "LoraLoaderModelOnly::lora_name": true };
export const judged = (source) => Boolean(source && `${source.class_type}::${source.input_key}` in JUDGED);
const takesLora = (source) => JUDGED[`${source.class_type}::${source.input_key}`] === true;

/** Whether a value names a model file (and not, say, a way of computing). */
export const isModelFile = (value) => /\.(safetensors|sft|ckpt|pt|pth|bin|gguf|onnx)$/i.test(String(value ?? ""));

const baseName = (name) => String(name ?? "").split(/[\\/]/).pop().toLowerCase();
/** What is known of a file by its name; null for one nobody listed. */
export const modelOf = (name) => MODELS.find((one) => baseName(one.file) === baseName(name)) || null;

/** The page a file can be got from, "" without one. */
export function pageOf(model) {
  const from = model?.sources?.[0];
  if (from?.site === "huggingface") return `https://huggingface.co/${from.repo}/blob/main/${from.path.split("/").map(encodeURIComponent).join("/")}`;
  if (from?.site === "civitai") return `https://civitai.com/models/${from.model}?modelVersionId=${from.version}`;
  return "";
}

/** The choices of an input that takes a model file, as a drop-down's options: those for the model in use (`family`) first,
 * then those nothing is known of, then those for another one, each under its heading. None is left out, and any can be
 * chosen: the reading of a header can be wrong. `known`: { name: { family, lora } } as the server read them, null while it
 * has not answered. `defaults`: the names the item starts with, which say so. Where nothing is known of any, no headings. */
export function modelOptions(t, names, { source, family = "", known = null, defaults = [] } = {}) {
  const said = (name) => (defaults.includes(name) ? t("comfyrun.value.defaultModel", { name }) : name);
  const plain = names.map((name) => ({ value: name, label: said(name) }));
  if (!family || !judged(source) || !known) return plain;
  const wanted = familyName(t, family);
  const judge = (name) => {
    const one = known[name.replace(/\\/g, "/")];
    if (!one || !one.family) return ["unknown", t("comfyrun.model.unknown")];
    if (one.lora !== takesLora(source)) return ["no", t(one.lora ? "comfyrun.model.isLora" : "comfyrun.model.notLora")];
    if (one.family !== family) return ["no", t("comfyrun.model.no", { model: familyName(t, one.family), wanted })];
    return ["yes", t("comfyrun.model.yes", { wanted })];
  };
  const found = plain.map((one) => ({ one, said: judge(one.value) }));
  if (found.every(({ said: [state] }) => state === "unknown")) return plain;
  const icons = { yes: "check-circle", unknown: "question-diamond", no: "exclamation-triangle" };
  return Object.keys(icons).flatMap((state) =>
    found
      .filter(({ said: [is] }) => is === state)
      .map(({ one, said: [, title] }) => ({ ...one, group: t(`comfyrun.model.group.${state}`, { wanted }), mark: { icon: icons[state], title, ...(state === "no" ? { warn: true } : {}) } }))
  );
}

const FAMILIES = ["anima", "flux", "qwen-image", "qwen-image-2.1", "wan", "z-image", "sdxl", "sd1", "minimax-h3", "yue2", "llm", "t5", "clip"];
export const familyName = (t, family) => (FAMILIES.includes(family) ? t(`comfyrun.family.${family}`) : family);
