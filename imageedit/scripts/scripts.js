// Image Edit's engines that are made in code, not read from a JSON workflow (workflow's `build`; docs/wiki/run-items.md).
// Each function makes the engine's template: the graph, and which node input each property of the item (`prop`, declared
// in the item's JSON with the engines it is active in) goes to. The item knows no node; this knows no type or default.

import { pictureMade, picturesMade, promptLineOf, readyComfy, restoreRun, runComfy, templateOf } from "lib:comfyrun.run";
import { runCards } from "lib:comfyrun.cards";

// Background removal (BiRefNet): the picture to cut out goes in, the picture with its background made transparent comes out.
// The graph's settings are placeholders: the item's properties (items/imageedit.json) hold the values and go in at run.
function backgroundRemoval() {
  return {
    name: "imageedit.engine.rmbg",
    workflow: {
      name: "imageedit_background_removal",
      platform: "comfyui",
      graph: {
        1: {
          class_type: "BiRefNetRMBG",
          inputs: {
            model: "BiRefNet-general",
            sensitivity: 1,
            mask_blur: 0,
            mask_offset: 0,
            invert_output: false,
            refine_foreground: false,
            background: "Alpha",
            image: ["20", 0],
          },
          _meta: { title: "Remove background" },
        },
        16: { class_type: "PreviewImage", inputs: { images: ["1", 0] }, _meta: { title: "Preview Image" } },
        20: { class_type: "LoadImage", inputs: { image: "" }, _meta: { title: "Picture to cut out" } },
      },
      fields: [],
    },
    blocks: {
      source_image: { kind: "value.image", direction: "write", prop: "image", to: { value: { node_id: "20", input_key: "image" } } },
      result_image: { kind: "value.image", direction: "read", to: { value: { node_id: "16", input_key: "images" } } },
    },
    // Which node input each property of the item goes to; the property says the rest (type, default, range, hint).
    settings: [
      { node_id: "1", input_key: "model", prop: "rmbgModel", group: "imageedit.set.group.cutout", options_source: { class_type: "BiRefNetRMBG", input_key: "model" } },
      { node_id: "1", input_key: "sensitivity", prop: "rmbgSensitivity", group: "imageedit.set.group.cutout" },
      { node_id: "1", input_key: "mask_offset", prop: "rmbgOffset", group: "imageedit.set.group.cutout" },
      { node_id: "1", input_key: "mask_blur", prop: "rmbgBlur", group: "imageedit.set.group.cutout" },
      { node_id: "1", input_key: "refine_foreground", prop: "rmbgRefine", group: "imageedit.set.group.cutout" },
    ],
    fixed: [],
  };
}


// The same removal by the RMBG node, which runs the models BiRefNet's node does not (RMBG-2.0, BEN2, InSPyReNet): the same
// picture in and out, the four settings the two nodes share are the same properties, the model and the size it looks at
// (process_res) are its own.
function backgroundRemovalRmbg() {
  const built = backgroundRemoval();
  built.name = "imageedit.engine.rmbg2";
  built.workflow.name = "imageedit_background_removal_rmbg";
  const node = built.workflow.graph[1];
  node.class_type = "RMBG";
  node.inputs.model = "RMBG-2.0";
  node.inputs.process_res = 1024;
  built.settings = [
    { node_id: "1", input_key: "model", prop: "rmbg2Model", group: "imageedit.set.group.cutout", options_source: { class_type: "RMBG", input_key: "model" } },
    { node_id: "1", input_key: "process_res", prop: "rmbg2Resolution", group: "imageedit.set.group.cutout" },
    ...built.settings.filter((row) => row.input_key !== "model"),
  ];
  return built;
}

// Anima inpainting (Anima LLLite): the picture to change and a mask (white is redrawn) go in, the picture with the masked part
// redrawn comes out; outside the mask it is the original, pasted back. Its LoRAs are the list the item holds (`animaLoras`), chained after the model loader
// over, so its two settings are not properties.
function anima({ loras } = {}, kit = {}) {
  const built = {
    name: "imageedit.engine.anima",
    workflow: {
      name: "imageedit_anima_inpaint",
      platform: "comfyui",
      graph: {
        "1": {
          "class_type": "UNETLoader",
          "inputs": {
            "unet_name": "anima-base-v1.0.safetensors",
            "weight_dtype": "default"
          },
          "_meta": {
            "title": "Load Diffusion Model"
          }
        },
        "2": {
          "class_type": "CLIPLoader",
          "inputs": {
            "clip_name": "qwen_3_06b_base.safetensors",
            "type": "stable_diffusion",
            "device": "default"
          },
          "_meta": {
            "title": "Load CLIP"
          }
        },
        "3": {
          "class_type": "VAELoader",
          "inputs": {
            "vae_name": "qwen_image_vae.safetensors"
          },
          "_meta": {
            "title": "Load VAE"
          }
        },
        "5": {
          "class_type": "ModelPatchLoader",
          "inputs": {
            "name": "anima-lllite-inpainting-v2.safetensors"
          },
          "_meta": {
            "title": "Load inpainting patch"
          }
        },
        "6": {
          "class_type": "AnimaLLLiteApply",
          "inputs": {
            "strength": 1,
            "start_percent": 0,
            "end_percent": 1,
            "model": [
              "1",
              0
            ],
            "model_patch": [
              "5",
              0
            ],
            "image": [
              "30",
              0
            ],
            "mask": [
              "33",
              0
            ]
          },
          "_meta": {
            "title": "Apply Anima LLLite",
            "passThrough": [
              "model"
            ]
          }
        },
        "7": {
          "class_type": "CLIPTextEncode",
          "inputs": {
            "text": "",
            "clip": [
              "2",
              0
            ]
          },
          "_meta": {
            "title": "Prompt"
          }
        },
        "8": {
          "class_type": "CLIPTextEncode",
          "inputs": {
            "text": "",
            "clip": [
              "2",
              0
            ]
          },
          "_meta": {
            "title": "Negative Prompt"
          }
        },
        "9": {
          "class_type": "KSampler",
          "inputs": {
            "seed": 1,
            "steps": 30,
            "cfg": 4,
            "sampler_name": "euler",
            "scheduler": "simple",
            "denoise": 1,
            "model": [
              "6",
              0
            ],
            "positive": [
              "7",
              0
            ],
            "negative": [
              "8",
              0
            ],
            "latent_image": [
              "37",
              0
            ]
          },
          "_meta": {
            "title": "KSampler"
          }
        },
        "10": {
          "class_type": "VAEDecode",
          "inputs": {
            "samples": [
              "9",
              0
            ],
            "vae": [
              "3",
              0
            ]
          },
          "_meta": {
            "title": "VAE Decode"
          }
        },
        "16": {
          "class_type": "PreviewImage",
          "inputs": {
            "images": [
              "38",
              0
            ]
          },
          "_meta": {
            "title": "Preview Image"
          }
        },
        "20": {
          "class_type": "LoadImage",
          "inputs": {
            "image": ""
          },
          "_meta": {
            "title": "Picture to change"
          }
        },
        "21": {
          "class_type": "LoadImage",
          "inputs": {
            "image": ""
          },
          "_meta": {
            "title": "Mask (white is redrawn)"
          }
        },
        "30": {
          "class_type": "ImageScaleToTotalPixels",
          "inputs": {
            "image": [
              "20",
              0
            ],
            "upscale_method": "lanczos",
            "megapixels": 1,
            "resolution_steps": 16
          },
          "_meta": {
            "title": "Scale to total pixels"
          }
        },
        "31": {
          "class_type": "VAEEncode",
          "inputs": {
            "pixels": [
              "30",
              0
            ],
            "vae": [
              "3",
              0
            ],
            "blank": [
              "32",
              0
            ]
          },
          "_meta": {
            "title": "VAE Encode",
            "passThrough": [
              "blank"
            ],
            "standIn": [
              "blank"
            ]
          }
        },
        "32": {
          "class_type": "EmptyLatentImage",
          "inputs": {
            "width": 1024,
            "height": 1024,
            "batch_size": 1
          },
          "_meta": {
            "title": "Blank latent (no picture to edit)"
          }
        },
        "33": {
          "class_type": "ImageToMask",
          "inputs": {
            "image": [
              "21",
              0
            ],
            "channel": "red"
          },
          "_meta": {
            "title": "Mask from picture"
          }
        },
        "37": {
          "class_type": "SetLatentNoiseMask",
          "inputs": {
            "samples": [
              "31",
              0
            ],
            "mask": [
              "33",
              0
            ]
          },
          "_meta": {
            "title": "Redraw only the mask",
            "passThrough": [
              "samples"
            ]
          }
        },
        "38": {
          "class_type": "ImageCompositeMasked",
          "inputs": {
            "destination": [
              "30",
              0
            ],
            "source": [
              "10",
              0
            ],
            "x": 0,
            "y": 0,
            "resize_source": false,
            "mask": [
              "33",
              0
            ]
          },
          "_meta": {
            "title": "Paste the redrawn part onto the picture",
            "passThrough": [
              "source"
            ]
          }
        }
      },
      fields: [],
    },
    blocks: {
      prompts: { kind: "value.prompt_list", direction: "write", to: { value: { node_id: "7", input_key: "text" } } },
      negative_prompts: { kind: "value.prompt_list", direction: "write", optional: true, to: { value: { node_id: "8", input_key: "text" } } },
      source_image: { kind: "value.image", direction: "write", optional: true, prop: "image", to: { value: { node_id: "20", input_key: "image" } } },
      mask_image: { kind: "value.image", direction: "write", optional: true, prop: "image17", to: { value: { node_id: "21", input_key: "image" } } },
      image: { kind: "value.image", direction: "read", to: { value: { node_id: "16", input_key: "images" } } },
    },
    // Which node input each property of the item goes to; the property says the rest (type, default, range, hint).
    settings: [
      {
        "node_id": "1",
        "input_key": "unet_name",
        "prop": "animaModel",
        "group": "imageedit.set.group.model",
        "options_source": {
          "class_type": "UNETLoader",
          "input_key": "unet_name"
        }
      },
      {
        "node_id": "5",
        "input_key": "name",
        "prop": "animaPatch",
        "group": "imageedit.set.group.model",
        "options_source": {
          "class_type": "ModelPatchLoader",
          "input_key": "name"
        }
      },
      {
        "node_id": "2",
        "input_key": "clip_name",
        "prop": "animaClip",
        "group": "imageedit.set.group.model",
        "options_source": {
          "class_type": "CLIPLoader",
          "input_key": "clip_name"
        }
      },
      {
        "node_id": "3",
        "input_key": "vae_name",
        "prop": "animaVae",
        "group": "imageedit.set.group.model",
        "options_source": {
          "class_type": "VAELoader",
          "input_key": "vae_name"
        }
      },
      {
        "node_id": "6",
        "input_key": "strength",
        "prop": "animaPatchStrength",
        "group": "imageedit.set.group.inpaint"
      },
      {
        "node_id": "6",
        "input_key": "start_percent",
        "prop": "animaPatchStart",
        "group": "imageedit.set.group.inpaint"
      },
      {
        "node_id": "6",
        "input_key": "end_percent",
        "prop": "animaPatchEnd",
        "group": "imageedit.set.group.inpaint"
      },
      {
        "node_id": "30",
        "input_key": "megapixels",
        "prop": "animaMegapixels",
        "group": "imageedit.set.group.output"
      },
      {
        "node_id": "9",
        "input_key": "steps",
        "prop": "animaSteps",
        "group": "imageedit.set.group.sampler"
      },
      {
        "node_id": "9",
        "input_key": "cfg",
        "prop": "animaCfg",
        "group": "imageedit.set.group.sampler"
      },
      {
        "node_id": "9",
        "input_key": "sampler_name",
        "prop": "animaSampler",
        "group": "imageedit.set.group.sampler",
        "options_source": {
          "class_type": "KSampler",
          "input_key": "sampler_name"
        }
      },
      {
        "node_id": "9",
        "input_key": "scheduler",
        "prop": "animaScheduler",
        "group": "imageedit.set.group.sampler",
        "options_source": {
          "class_type": "KSampler",
          "input_key": "scheduler"
        }
      },
      {
        "node_id": "9",
        "input_key": "denoise",
        "prop": "animaDenoise",
        "group": "imageedit.set.group.sampler"
      }
    ],
    fixed: [],
  };
  kit.withLoras(built.workflow.graph, loras);
  return built;
}

// The noise levels: the ones written in `qwen21Sigmas` where there are any (a turbo LoRA is made for its own few), else made of the
// number of steps and the scheduler. With written ones the graph has no scheduler; without, nothing reads the node that holds them.
const typedSigmas = (values) => Boolean(String(values?.qwen21Sigmas ?? "").trim());
function scheduled(graph) {
  graph["13"] = {
    class_type: "BasicScheduler",
    inputs: { scheduler: "simple", steps: 25, denoise: 1, model: ["5", 0] },
    _meta: { title: "Scheduler" },
  };
  graph["10"].inputs.sigmas = ["13", 0];
}

// Qwen-Image 2.1: the first picture is the one to change, the rest are referred to by number. Its LoRAs are the list the item holds (`qwen21Loras`), chained after the model loader.
function qwen21({ loras, values } = {}, kit = {}) {
  const typed = typedSigmas(values);
  const built = {
    name: "imageedit.engine.qwen21",
    workflow: {
      name: "qwen_image_21_edit",
      platform: "comfyui",
      graph: {
        "1": {
          "class_type": "UNETLoader",
          "inputs": {
            "unet_name": "qwen_image_2.1_int8_convrot.safetensors",
            "weight_dtype": "default"
          },
          "_meta": {
            "title": "Load Diffusion Model"
          }
        },
        "2": {
          "class_type": "CLIPLoader",
          "inputs": {
            "clip_name": "qwen3vl_8b_int8_convrot.safetensors",
            "type": "qwen_image",
            "device": "default"
          },
          "_meta": {
            "title": "Load Text Encoder"
          }
        },
        "3": {
          "class_type": "VAELoader",
          "inputs": {
            "vae_name": "qwen_image_2.1_vae_bf16.safetensors"
          },
          "_meta": {
            "title": "Load VAE"
          }
        },
        "5": {
          "class_type": "QwenImage21Cache",
          "inputs": {
            "device": "auto",
            "dtype": "default",
            "model": [
              "1",
              0
            ]
          },
          "_meta": {
            "title": "Prefix KV Cache"
          }
        },
        "6": {
          "class_type": "TextEncodeQwenImage21",
          "inputs": {
            "prompt": "",
            "negative_prompt": "",
            "resolution": 1024,
            "clip": [
              "2",
              0
            ],
            "vae": [
              "3",
              0
            ],
            "images.image_1": [
              "20",
              0
            ],
            "images.image_2": [
              "21",
              0
            ],
            "images.image_3": [
              "22",
              0
            ],
            "images.image_4": [
              "23",
              0
            ],
            "images.image_5": [
              "24",
              0
            ],
            "images.image_6": [
              "25",
              0
            ],
            "images.image_7": [
              "26",
              0
            ],
            "images.image_8": [
              "27",
              0
            ],
            "images.image_9": [
              "28",
              0
            ],
            "images.image_10": [
              "29",
              0
            ],
            "images.image_11": [
              "30",
              0
            ],
            "images.image_12": [
              "31",
              0
            ],
            "images.image_13": [
              "32",
              0
            ],
            "images.image_14": [
              "33",
              0
            ],
            "images.image_15": [
              "34",
              0
            ],
            "images.image_16": [
              "35",
              0
            ]
          },
          "_meta": {
            "title": "Prompt (with the pictures)"
          }
        },
        "8": {
          "class_type": "KSamplerSelect",
          "inputs": {
            "sampler_name": "euler"
          },
          "_meta": {
            "title": "Sampler"
          }
        },
        "9": {
          "class_type": "ManualSigmas",
          "inputs": {
            "sigmas": ""
          },
          "_meta": {
            "title": "Turbo Sigmas"
          }
        },
        "10": {
          "class_type": "SamplerCustom",
          "inputs": {
            "add_noise": true,
            "noise_seed": 1,
            "cfg": 1,
            "model": [
              "5",
              0
            ],
            "positive": [
              "6",
              0
            ],
            "negative": [
              "6",
              1
            ],
            "sampler": [
              "8",
              0
            ],
            "sigmas": [
              "9",
              0
            ],
            "latent_image": [
              "6",
              2
            ]
          },
          "_meta": {
            "title": "SamplerCustom"
          }
        },
        "11": {
          "class_type": "VAEDecode",
          "inputs": {
            "samples": [
              "10",
              0
            ],
            "vae": [
              "3",
              0
            ]
          },
          "_meta": {
            "title": "VAE Decode"
          }
        },
        "12": {
          "class_type": "PreviewImage",
          "inputs": {
            "images": [
              "11",
              0
            ]
          },
          "_meta": {
            "title": "Preview Image"
          }
        },
        "20": {
          "class_type": "LoadImage",
          "inputs": {
            "image": ""
          },
          "_meta": {
            "title": "Picture to change"
          }
        },
        "21": {
          "class_type": "LoadImage",
          "inputs": {
            "image": ""
          },
          "_meta": {
            "title": "Reference 1"
          }
        },
        "22": {
          "class_type": "LoadImage",
          "inputs": {
            "image": ""
          },
          "_meta": {
            "title": "Reference 2"
          }
        },
        "23": {
          "class_type": "LoadImage",
          "inputs": {
            "image": ""
          },
          "_meta": {
            "title": "Reference 3"
          }
        },
        "24": {
          "class_type": "LoadImage",
          "inputs": {
            "image": ""
          },
          "_meta": {
            "title": "Reference 4"
          }
        },
        "25": {
          "class_type": "LoadImage",
          "inputs": {
            "image": ""
          },
          "_meta": {
            "title": "Reference 5"
          }
        },
        "26": {
          "class_type": "LoadImage",
          "inputs": {
            "image": ""
          },
          "_meta": {
            "title": "Reference 6"
          }
        },
        "27": {
          "class_type": "LoadImage",
          "inputs": {
            "image": ""
          },
          "_meta": {
            "title": "Reference 7"
          }
        },
        "28": {
          "class_type": "LoadImage",
          "inputs": {
            "image": ""
          },
          "_meta": {
            "title": "Reference 8"
          }
        },
        "29": {
          "class_type": "LoadImage",
          "inputs": {
            "image": ""
          },
          "_meta": {
            "title": "Reference 9"
          }
        },
        "30": {
          "class_type": "LoadImage",
          "inputs": {
            "image": ""
          },
          "_meta": {
            "title": "Reference 10"
          }
        },
        "31": {
          "class_type": "LoadImage",
          "inputs": {
            "image": ""
          },
          "_meta": {
            "title": "Reference 11"
          }
        },
        "32": {
          "class_type": "LoadImage",
          "inputs": {
            "image": ""
          },
          "_meta": {
            "title": "Reference 12"
          }
        },
        "33": {
          "class_type": "LoadImage",
          "inputs": {
            "image": ""
          },
          "_meta": {
            "title": "Reference 13"
          }
        },
        "34": {
          "class_type": "LoadImage",
          "inputs": {
            "image": ""
          },
          "_meta": {
            "title": "Reference 14"
          }
        },
        "35": {
          "class_type": "LoadImage",
          "inputs": {
            "image": ""
          },
          "_meta": {
            "title": "Reference 15"
          }
        }
      },
      fields: [],
    },
    blocks: {
      prompts: { kind: "value.prompt_list", direction: "write", to: { value: { node_id: "6", input_key: "prompt" } } },
      negative_prompts: { kind: "value.prompt_list", direction: "write", optional: true, to: { value: { node_id: "6", input_key: "negative_prompt" } } },
      source_image: { kind: "value.image", direction: "write", optional: true, prop: "image", to: { value: { node_id: "20", input_key: "image" } } },
      ref_image_1: { kind: "value.image", direction: "write", optional: true, prop: "image2", to: { value: { node_id: "21", input_key: "image" } } },
      ref_image_2: { kind: "value.image", direction: "write", optional: true, follows: true, prop: "image3", to: { value: { node_id: "22", input_key: "image" } } },
      ref_image_3: { kind: "value.image", direction: "write", optional: true, follows: true, prop: "image4", to: { value: { node_id: "23", input_key: "image" } } },
      ref_image_4: { kind: "value.image", direction: "write", optional: true, follows: true, prop: "image5", to: { value: { node_id: "24", input_key: "image" } } },
      ref_image_5: { kind: "value.image", direction: "write", optional: true, follows: true, prop: "image6", to: { value: { node_id: "25", input_key: "image" } } },
      ref_image_6: { kind: "value.image", direction: "write", optional: true, follows: true, prop: "image7", to: { value: { node_id: "26", input_key: "image" } } },
      ref_image_7: { kind: "value.image", direction: "write", optional: true, follows: true, prop: "image8", to: { value: { node_id: "27", input_key: "image" } } },
      ref_image_8: { kind: "value.image", direction: "write", optional: true, follows: true, prop: "image9", to: { value: { node_id: "28", input_key: "image" } } },
      ref_image_9: { kind: "value.image", direction: "write", optional: true, follows: true, prop: "image10", to: { value: { node_id: "29", input_key: "image" } } },
      ref_image_10: { kind: "value.image", direction: "write", optional: true, follows: true, prop: "image11", to: { value: { node_id: "30", input_key: "image" } } },
      ref_image_11: { kind: "value.image", direction: "write", optional: true, follows: true, prop: "image12", to: { value: { node_id: "31", input_key: "image" } } },
      ref_image_12: { kind: "value.image", direction: "write", optional: true, follows: true, prop: "image13", to: { value: { node_id: "32", input_key: "image" } } },
      ref_image_13: { kind: "value.image", direction: "write", optional: true, follows: true, prop: "image14", to: { value: { node_id: "33", input_key: "image" } } },
      ref_image_14: { kind: "value.image", direction: "write", optional: true, follows: true, prop: "image15", to: { value: { node_id: "34", input_key: "image" } } },
      ref_image_15: { kind: "value.image", direction: "write", optional: true, follows: true, prop: "image16", to: { value: { node_id: "35", input_key: "image" } } },
      image: { kind: "value.image", direction: "read", to: { value: { node_id: "12", input_key: "images" } } },
    },
    // Which node input each property of the item goes to; the property says the rest (type, default, range, hint).
    settings: [
      {
        "node_id": "1",
        "input_key": "unet_name",
        "prop": "qwen21Model",
        "group": "imageedit.set.group.model",
        "options_source": {
          "class_type": "UNETLoader",
          "input_key": "unet_name"
        }
      },
      {
        "node_id": "2",
        "input_key": "clip_name",
        "prop": "qwen21Clip",
        "group": "imageedit.set.group.model",
        "options_source": {
          "class_type": "CLIPLoader",
          "input_key": "clip_name"
        }
      },
      {
        "node_id": "3",
        "input_key": "vae_name",
        "prop": "qwen21Vae",
        "group": "imageedit.set.group.model",
        "options_source": {
          "class_type": "VAELoader",
          "input_key": "vae_name"
        }
      },
      {
        "node_id": "5",
        "input_key": "device",
        "prop": "qwen21Cache",
        "group": "imageedit.set.group.model",
        "options_source": {
          "class_type": "QwenImage21Cache",
          "input_key": "device"
        }
      },
      {
        "node_id": "6",
        "input_key": "resolution",
        "prop": "qwen21Resolution",
        "group": "imageedit.set.group.output"
      },
      ...(typed ? [] : [{ node_id: "13", input_key: "steps", prop: "qwen21Steps", group: "imageedit.set.group.sampler" }]),
      {
        "node_id": "9",
        "input_key": "sigmas",
        "prop": "qwen21Sigmas",
        "group": "imageedit.set.group.sampler"
      },
      {
        "node_id": "10",
        "input_key": "cfg",
        "prop": "qwen21Cfg",
        "group": "imageedit.set.group.sampler"
      },
      {
        "node_id": "8",
        "input_key": "sampler_name",
        "prop": "qwen21Sampler",
        "group": "imageedit.set.group.sampler",
        "options_source": {
          "class_type": "KSamplerSelect",
          "input_key": "sampler_name"
        }
      },
      ...(typed ? [] : [{ node_id: "13", input_key: "scheduler", prop: "qwen21Scheduler", group: "imageedit.set.group.sampler", options_source: { class_type: "BasicScheduler", input_key: "scheduler" } }])
    ],
    fixed: [],
  };
  if (!typed) scheduled(built.workflow.graph);
  kit.withLoras(built.workflow.graph, loras);
  return built;
}

// Qwen-Image-Edit (Qwen-Rapid-AIO): the same, three pictures at most. Its LoRAs (the Lightning LoRA is one to add) are the list the item holds (`editLoras`).
function edit({ loras } = {}, kit = {}) {
  const built = {
    name: "imageedit.engine.edit",
    workflow: {
      name: "qwen_image_edit",
      platform: "comfyui",
      graph: {
        "1": {
          "class_type": "CheckpointLoaderSimple",
          "inputs": {
            "ckpt_name": "Qwen-Rapid-AIO-SFW-v23.safetensors"
          },
          "_meta": {
            "title": "Load Checkpoint"
          }
        },
        "2": {
          "class_type": "KSampler",
          "inputs": {
            "seed": 1,
            "steps": 4,
            "cfg": 1,
            "sampler_name": "euler_ancestral",
            "scheduler": "beta",
            "denoise": 1,
            "model": [
              "1",
              0
            ],
            "positive": [
              "3",
              0
            ],
            "negative": [
              "4",
              0
            ],
            "latent_image": [
              "31",
              0
            ]
          },
          "_meta": {
            "title": "KSampler"
          }
        },
        "3": {
          "class_type": "TextEncodeQwenImageEditPlus",
          "inputs": {
            "prompt": "",
            "clip": [
              "1",
              1
            ],
            "vae": [
              "1",
              2
            ],
            "image1": [
              "30",
              0
            ],
            "image2": [
              "21",
              0
            ],
            "image3": [
              "22",
              0
            ]
          },
          "_meta": {
            "title": "Prompt (with the pictures)"
          }
        },
        "4": {
          "class_type": "TextEncodeQwenImageEditPlus",
          "inputs": {
            "prompt": "",
            "clip": [
              "1",
              1
            ],
            "vae": [
              "1",
              2
            ]
          },
          "_meta": {
            "title": "Negative Prompt"
          }
        },
        "5": {
          "class_type": "VAEDecode",
          "inputs": {
            "samples": [
              "2",
              0
            ],
            "vae": [
              "1",
              2
            ]
          },
          "_meta": {
            "title": "VAE Decode"
          }
        },
        "16": {
          "class_type": "PreviewImage",
          "inputs": {
            "images": [
              "5",
              0
            ]
          },
          "_meta": {
            "title": "Preview Image"
          }
        },
        "20": {
          "class_type": "LoadImage",
          "inputs": {
            "image": ""
          },
          "_meta": {
            "title": "Picture to change"
          }
        },
        "21": {
          "class_type": "LoadImage",
          "inputs": {
            "image": ""
          },
          "_meta": {
            "title": "Reference 1"
          }
        },
        "22": {
          "class_type": "LoadImage",
          "inputs": {
            "image": ""
          },
          "_meta": {
            "title": "Reference 2"
          }
        },
        "30": {
          "class_type": "ImageScaleToTotalPixels",
          "inputs": {
            "image": [
              "20",
              0
            ],
            "upscale_method": "lanczos",
            "megapixels": 1,
            "resolution_steps": 16
          },
          "_meta": {
            "title": "Scale to total pixels"
          }
        },
        "31": {
          "class_type": "VAEEncode",
          "inputs": {
            "pixels": [
              "30",
              0
            ],
            "vae": [
              "1",
              2
            ],
            "blank": [
              "32",
              0
            ]
          },
          "_meta": {
            "title": "VAE Encode",
            "passThrough": [
              "blank"
            ],
            "standIn": [
              "blank"
            ]
          }
        },
        "32": {
          "class_type": "EmptySD3LatentImage",
          "inputs": {
            "width": 1024,
            "height": 1024,
            "batch_size": 1
          },
          "_meta": {
            "title": "Blank latent (no picture to edit)"
          }
        }
      },
      fields: [],
    },
    blocks: {
      prompts: { kind: "value.prompt_list", direction: "write", to: { value: { node_id: "3", input_key: "prompt" } } },
      negative_prompts: { kind: "value.prompt_list", direction: "write", optional: true, to: { value: { node_id: "4", input_key: "prompt" } } },
      source_image: { kind: "value.image", direction: "write", optional: true, prop: "image", to: { value: { node_id: "20", input_key: "image" } } },
      ref_image_1: { kind: "value.image", direction: "write", optional: true, prop: "image2", to: { value: { node_id: "21", input_key: "image" } } },
      ref_image_2: { kind: "value.image", direction: "write", optional: true, follows: true, prop: "image3", to: { value: { node_id: "22", input_key: "image" } } },
      image: { kind: "value.image", direction: "read", to: { value: { node_id: "16", input_key: "images" } } },
    },
    // Which node input each property of the item goes to; the property says the rest (type, default, range, hint).
    settings: [
      {
        "node_id": "1",
        "input_key": "ckpt_name",
        "prop": "editCheckpoint",
        "group": "imageedit.set.group.model",
        "options_source": {
          "class_type": "CheckpointLoaderSimple",
          "input_key": "ckpt_name"
        }
      },
      {
        "node_id": "30",
        "input_key": "megapixels",
        "prop": "editMegapixels",
        "group": "imageedit.set.group.output"
      },
      {
        "node_id": "2",
        "input_key": "steps",
        "prop": "editSteps",
        "group": "imageedit.set.group.sampler"
      },
      {
        "node_id": "2",
        "input_key": "cfg",
        "prop": "editCfg",
        "group": "imageedit.set.group.sampler"
      },
      {
        "node_id": "2",
        "input_key": "sampler_name",
        "prop": "editSampler",
        "group": "imageedit.set.group.sampler",
        "options_source": {
          "class_type": "KSampler",
          "input_key": "sampler_name"
        }
      },
      {
        "node_id": "2",
        "input_key": "scheduler",
        "prop": "editScheduler",
        "group": "imageedit.set.group.sampler",
        "options_source": {
          "class_type": "KSampler",
          "input_key": "scheduler"
        }
      },
      {
        "node_id": "2",
        "input_key": "denoise",
        "prop": "editDenoise",
        "group": "imageedit.set.group.sampler"
      }
    ],
    fixed: [],
  };
  kit.withLoras(built.workflow.graph, loras);
  return built;
}

// What the item is as a run item (lib:comfyrun.run): the builders, the engines, their LoRAs and picture lists, and the
// prompt as text. Sandboxed: this runs in the plugin's worker.
const config = {
  builders: { qwen21, edit, anima, rmbg: backgroundRemoval, rmbg2: backgroundRemovalRmbg },
  promptText: true,
  attention: true,
  engines: {
    qwen21: { build: "qwen21", loras: "qwen21Loras", reads: ["qwen21Sigmas"], family: "qwen-image-2.1" },
    edit: { build: "edit", loras: "editLoras", family: "qwen-image" },
    anima: { build: "anima", loras: "animaLoras", family: "anima", pictureLists: [] },
    rmbg: { build: "rmbg", pictureLists: [] },
    rmbg2: { build: "rmbg2", pictureLists: [] },
  },
  pictureLists: [{ key: "pictures", label: "imageedit.prop.pictures", hint: "imageedit.hint.pictures", first: 0, count: 16 }],
};

export const actions = {
  "imageedit.restore": { run: (inputs, context) => restoreRun(config, inputs, context) },
  "imageedit.run": {
    ready: (inputs, context) => readyComfy(config, inputs, context),
    run: (inputs, context) => runComfy(config, inputs, context),
  },
};

export const derived = {
  "imageedit.template": (api, item) => templateOf(config, item, api),
  "imageedit.promptLine": (api, item) => promptLineOf(api, item, "parts", "promptText"),
  "imageedit.negativeLine": (api, item) => promptLineOf(api, item, "negativeParts", "negativeText"),
  "imageedit.output": (api, item) => pictureMade(api, item),
  "imageedit.outputs": (api, item) => picturesMade(api, item),
};

// The parts of the run items' screen that comfyrun declares and this plugin draws, in its worker (lib:comfyrun.cards).
export const { nodes, surfaces, probes } = runCards({ "imageedit.editor": config });
