// Image Generation's engines, made in code, not read from a JSON workflow (workflow's `build`; docs/wiki/run-items.md).
// Each function makes the engine's template: the graph, and which node input each property of the item (`prop`, declared in the
// item's JSON with the engines it is active in) goes to. The item knows no node; this knows no type or default. The graphs have no
// LoRA node: the engine's LoRAs are a property of the item and `withLoras` (given by the workflow) chains them after the loader.

import { pictureMade, picturesMade, promptLineOf, readyComfy, restoreRun, runComfy, templateOf } from "lib:comfyrun.run";
import { runCards } from "lib:comfyrun.cards";

// Anima: the prompt in tags, a picture out.
function animaBase() {
  return {
    name: "t2i.engine.anima",
    workflow: {
      name: "test",
      platform: "comfyui",
      graph: {
        "17": {
          "inputs": {
            "clip_name": "qwen_3_06b_base.safetensors",
            "type": "stable_diffusion",
            "device": "default"
          },
          "class_type": "CLIPLoader",
          "_meta": {
            "title": "Load CLIP"
          }
        },
        "19": {
          "inputs": {
            "unet_name": "anima-base-v1.0.safetensors",
            "weight_dtype": "default"
          },
          "class_type": "UNETLoader",
          "_meta": {
            "title": "Load Diffusion Model"
          }
        },
        "20": {
          "inputs": {
            "width": [
              "61",
              0
            ],
            "height": [
              "61",
              1
            ],
            "batch_size": 1
          },
          "class_type": "EmptyLatentImage",
          "_meta": {
            "title": "Empty Latent Image"
          }
        },
        "22": {
          "inputs": {
            "vae_name": "qwen_image_vae.safetensors"
          },
          "class_type": "VAELoader",
          "_meta": {
            "title": "Load VAE"
          }
        },
        "24": {
          "inputs": {
            "images": [
              "81",
              0
            ]
          },
          "class_type": "PreviewImage",
          "_meta": {
            "title": "Preview Image"
          }
        },
        "61": {
          "inputs": {
            "image": [
              "62",
              0
            ]
          },
          "class_type": "GetImageSize",
          "_meta": {
            "title": "Get Image Size"
          }
        },
        "62": {
          "inputs": {
            "width": 1024,
            "height": 1024,
            "batch_size": 1,
            "color": 0
          },
          "class_type": "EmptyImage",
          "_meta": {
            "title": "Empty Image"
          }
        },
        "64": {
          "inputs": {
            "text": "",
            "clip": [
              "17",
              0
            ]
          },
          "class_type": "CLIPTextEncode",
          "_meta": {
            "title": "CLIP Text Encode (Prompt)"
          }
        },
        "66": {
          "inputs": {
            "text": "",
            "clip": [
              "17",
              0
            ]
          },
          "class_type": "CLIPTextEncode",
          "_meta": {
            "title": "(white) cond_base"
          }
        },
        "79": {
          "inputs": {
            "seed": 1,
            "steps": 30,
            "cfg": 4,
            "sampler_name": "euler_ancestral",
            "scheduler": "simple",
            "denoise": 1,
            "model": [
              "19",
              0
            ],
            "positive": [
              "66",
              0
            ],
            "negative": [
              "64",
              0
            ],
            "latent_image": [
              "20",
              0
            ]
          },
          "class_type": "KSampler",
          "_meta": {
            "title": "KSampler"
          }
        },
        "81": {
          "inputs": {
            "samples": [
              "79",
              0
            ],
            "vae": [
              "22",
              0
            ]
          },
          "class_type": "VAEDecode",
          "_meta": {
            "title": "VAE Decode"
          }
        }
      },
      fields: [],
    },
    blocks: {
      prompts: { kind: "value.prompt_list", direction: "write", to: { value: { node_id: "66", input_key: "text" } } },
      negative_prompts: { kind: "value.prompt_list", direction: "write", optional: true, to: { value: { node_id: "64", input_key: "text" } } },
      image_size: { kind: "value.image_size", direction: "write", to: { width: { node_id: "62", input_key: "width" }, height: { node_id: "62", input_key: "height" } } },
      image: { kind: "value.image", direction: "read", to: { value: { node_id: "24", input_key: "images" } } },
    },
    // Which node input each property of the item goes to; the property says the rest (type, default, range, hint).
    settings: [
      {
        "node_id": "19",
        "input_key": "unet_name",
        "prop": "animaModel",
        "group": "t2i.set.group.model",
        "options_source": {
          "class_type": "UNETLoader",
          "input_key": "unet_name"
        }
      },
      {
        "node_id": "17",
        "input_key": "clip_name",
        "prop": "animaClip",
        "group": "t2i.set.group.model",
        "options_source": {
          "class_type": "CLIPLoader",
          "input_key": "clip_name"
        }
      },
      {
        "node_id": "22",
        "input_key": "vae_name",
        "prop": "animaVae",
        "group": "t2i.set.group.model",
        "options_source": {
          "class_type": "VAELoader",
          "input_key": "vae_name"
        }
      },
      {
        "node_id": "79",
        "input_key": "steps",
        "prop": "animaSteps",
        "group": "t2i.set.group.sampler"
      },
      {
        "node_id": "79",
        "input_key": "cfg",
        "prop": "animaCfg",
        "group": "t2i.set.group.sampler"
      },
      {
        "node_id": "79",
        "input_key": "sampler_name",
        "prop": "animaSampler",
        "group": "t2i.set.group.sampler",
        "options_source": {
          "class_type": "KSampler",
          "input_key": "sampler_name"
        }
      },
      {
        "node_id": "79",
        "input_key": "scheduler",
        "prop": "animaScheduler",
        "group": "t2i.set.group.sampler",
        "options_source": {
          "class_type": "KSampler",
          "input_key": "scheduler"
        }
      },
      {
        "node_id": "79",
        "input_key": "denoise",
        "prop": "animaDenoise",
        "group": "t2i.set.group.sampler"
      },
      {
        "node_id": "20",
        "input_key": "batch_size",
        "prop": "batchSize",
        "group": "t2i.set.group.output"
      }
    ],
    fixed: [],
  };
}

// Anima with a reference picture: the Anima graph, and the adapter (AnimaRefAdapter) between the model and the sampler, which reads the
// reference picture. Its settings come after Anima's; the SnapRef-only ones and the others show only for the adapter they are for (`when`).
function animaRefBase() {
  const built = animaBase();
  built.name = "t2i.engine.animaRef";
  built.workflow.name = "test";
  Object.assign(built.workflow.graph, {
    "90": {
      "inputs": {
        "image": ""
      },
      "class_type": "LoadImage",
      "_meta": {
        "title": "Reference Picture"
      }
    },
    "91": {
      "inputs": {
        "model": [
          "19",
          0
        ],
        "vae": [
          "22",
          0
        ],
        "image": [
          "90",
          0
        ],
        "lora_name": "anima_ref_adapter_v2_r64.safetensors",
        "ref_guidance": 4.5,
        "correction": "apg",
        "strength": 1.0,
        "ref_end": 1.0,
        "ref_megapixels": 1.0,
        "clip": [
          "17",
          0
        ],
        "snapref_mode": "cs",
        "ref_caption": "",
        "snapref_guidance": false,
        "ref_weight": 1.0
      },
      "class_type": "AnimaRefAdapter",
      "_meta": {
        "title": "Anima Ref Adapter",
        "passThrough": [
          "model"
        ]
      }
    }
  });
  built.workflow.graph["79"].inputs.model = ["91", 0];
  // The reference picture, asked for after the negative prompt and before the size.
  const { prompts, negative_prompts, ...rest } = built.blocks;
  built.blocks = {
    prompts,
    negative_prompts,
    reference_image: { kind: "value.image", direction: "write", optional: true, prop: "image", to: { value: { node_id: "90", input_key: "image" } } },
    ...rest,
  };
  built.settings.push(...[
    {
      "node_id": "91",
      "input_key": "lora_name",
      "prop": "animaRefAdapter",
      "group": "t2i.set.group.reference",
      "options_source": {
        "class_type": "AnimaRefAdapter",
        "input_key": "lora_name"
      }
    },
    {
      "node_id": "91",
      "input_key": "strength",
      "prop": "animaRefStrength",
      "group": "t2i.set.group.reference",
      "when": {
        "id": "91::lora_name",
        "notMatches": "snapref"
      }
    },
    {
      "node_id": "91",
      "input_key": "ref_weight",
      "prop": "animaRefWeight",
      "group": "t2i.set.group.reference",
      "when": {
        "id": "91::lora_name",
        "matches": "snapref"
      }
    },
    {
      "node_id": "91",
      "input_key": "snapref_mode",
      "prop": "animaRefMode",
      "group": "t2i.set.group.reference",
      "options": [
        "cs",
        "char"
      ],
      "when": {
        "id": "91::lora_name",
        "matches": "snapref"
      }
    },
    {
      "node_id": "91",
      "input_key": "ref_caption",
      "prop": "animaRefCaption",
      "group": "t2i.set.group.reference",
      "when": {
        "id": "91::lora_name",
        "matches": "snapref"
      }
    },
    {
      "node_id": "91",
      "input_key": "snapref_guidance",
      "prop": "animaRefGuidanceOn",
      "group": "t2i.set.group.reference",
      "when": {
        "id": "91::lora_name",
        "matches": "snapref"
      }
    },
    {
      "node_id": "91",
      "input_key": "ref_guidance",
      "prop": "animaRefGuidance",
      "group": "t2i.set.group.reference",
      "when": {
        "any": [
          {
            "id": "91::lora_name",
            "notMatches": "snapref"
          },
          {
            "id": "91::snapref_guidance",
            "equals": true
          }
        ]
      }
    },
    {
      "node_id": "91",
      "input_key": "ref_end",
      "prop": "animaRefEnd",
      "group": "t2i.set.group.reference",
      "when": {
        "any": [
          {
            "id": "91::lora_name",
            "notMatches": "snapref"
          },
          {
            "id": "91::snapref_guidance",
            "equals": true
          }
        ]
      }
    },
    {
      "node_id": "91",
      "input_key": "correction",
      "prop": "animaRefCorrection",
      "group": "t2i.set.group.reference",
      "options_source": {
        "class_type": "AnimaRefAdapter",
        "input_key": "correction"
      },
      "when": {
        "any": [
          {
            "id": "91::lora_name",
            "notMatches": "snapref"
          },
          {
            "id": "91::snapref_guidance",
            "equals": true
          }
        ]
      }
    },
    {
      "node_id": "91",
      "input_key": "ref_megapixels",
      "prop": "animaRefMegapixels",
      "group": "t2i.set.group.reference"
    }
  ]);
  return built;
}

// Qwen-Image 2512: the prompt in sentences, a picture out. The shift (ModelSamplingAuraFlow) comes after the LoRAs.
function qwenBase() {
  return {
    name: "t2i.engine.qwen",
    workflow: {
      name: "qwen_image_t2i",
      platform: "comfyui",
      graph: {
        "1": {
          "class_type": "UNETLoader",
          "inputs": {
            "unet_name": "qwen_image_2512_fp8_e4m3fn.safetensors",
            "weight_dtype": "default"
          },
          "_meta": {
            "title": "Load Diffusion Model"
          }
        },
        "2": {
          "class_type": "CLIPLoader",
          "inputs": {
            "clip_name": "qwen_2.5_vl_7b_fp8_scaled.safetensors",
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
            "vae_name": "qwen_image_vae.safetensors"
          },
          "_meta": {
            "title": "Load VAE"
          }
        },
        "5": {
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
            "title": "Negative Prompt"
          }
        },
        "8": {
          "class_type": "EmptyImage",
          "inputs": {
            "width": 1024,
            "height": 1024,
            "batch_size": 1,
            "color": 0
          },
          "_meta": {
            "title": "Size"
          }
        },
        "9": {
          "class_type": "GetImageSize",
          "inputs": {
            "image": [
              "8",
              0
            ]
          },
          "_meta": {
            "title": "Get Image Size"
          }
        },
        "10": {
          "class_type": "EmptySD3LatentImage",
          "inputs": {
            "width": [
              "9",
              0
            ],
            "height": [
              "9",
              1
            ],
            "batch_size": 1
          },
          "_meta": {
            "title": "Empty Latent"
          }
        },
        "11": {
          "class_type": "KSampler",
          "inputs": {
            "seed": 1,
            "steps": 50,
            "cfg": 4,
            "sampler_name": "euler",
            "scheduler": "simple",
            "denoise": 1,
            "model": [
              "41",
              0
            ],
            "positive": [
              "5",
              0
            ],
            "negative": [
              "7",
              0
            ],
            "latent_image": [
              "10",
              0
            ]
          },
          "_meta": {
            "title": "KSampler"
          }
        },
        "12": {
          "class_type": "VAEDecode",
          "inputs": {
            "samples": [
              "11",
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
        "41": {
          "class_type": "ModelSamplingAuraFlow",
          "inputs": {
            "shift": 3.1,
            "model": [
              "1",
              0
            ]
          },
          "_meta": {
            "title": "Model Sampling"
          }
        },
        "42": {
          "class_type": "PreviewImage",
          "inputs": {
            "images": [
              "12",
              0
            ]
          },
          "_meta": {
            "title": "Preview Image"
          }
        }
      },
      fields: [],
    },
    blocks: {
      prompts: { kind: "value.prompt_list", direction: "write", to: { value: { node_id: "5", input_key: "text" } } },
      negative_prompts: { kind: "value.prompt_list", direction: "write", optional: true, to: { value: { node_id: "7", input_key: "text" } } },
      image_size: { kind: "value.image_size", direction: "write", to: { width: { node_id: "8", input_key: "width" }, height: { node_id: "8", input_key: "height" } } },
      image: { kind: "value.image", direction: "read", to: { value: { node_id: "42", input_key: "images" } } },
    },
    // Which node input each property of the item goes to; the property says the rest (type, default, range, hint).
    settings: [
      {
        "node_id": "1",
        "input_key": "unet_name",
        "prop": "qwenModel",
        "group": "t2i.set.group.model",
        "options_source": {
          "class_type": "UNETLoader",
          "input_key": "unet_name"
        }
      },
      {
        "node_id": "2",
        "input_key": "clip_name",
        "prop": "qwenClip",
        "group": "t2i.set.group.model",
        "options_source": {
          "class_type": "CLIPLoader",
          "input_key": "clip_name"
        }
      },
      {
        "node_id": "3",
        "input_key": "vae_name",
        "prop": "qwenVae",
        "group": "t2i.set.group.model",
        "options_source": {
          "class_type": "VAELoader",
          "input_key": "vae_name"
        }
      },
      {
        "node_id": "41",
        "input_key": "shift",
        "prop": "qwenShift",
        "group": "t2i.set.group.sampler"
      },
      {
        "node_id": "11",
        "input_key": "steps",
        "prop": "qwenSteps",
        "group": "t2i.set.group.sampler"
      },
      {
        "node_id": "11",
        "input_key": "cfg",
        "prop": "qwenCfg",
        "group": "t2i.set.group.sampler"
      },
      {
        "node_id": "11",
        "input_key": "sampler_name",
        "prop": "qwenSampler",
        "group": "t2i.set.group.sampler",
        "options_source": {
          "class_type": "KSampler",
          "input_key": "sampler_name"
        }
      },
      {
        "node_id": "11",
        "input_key": "scheduler",
        "prop": "qwenScheduler",
        "group": "t2i.set.group.sampler",
        "options_source": {
          "class_type": "KSampler",
          "input_key": "scheduler"
        }
      },
      {
        "node_id": "10",
        "input_key": "batch_size",
        "prop": "batchSize",
        "group": "t2i.set.group.output"
      }
    ],
    fixed: [],
  };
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

// Qwen-Image 2.1: the prompt in sentences, a picture out.
function qwen21Base(values) {
  const typed = typedSigmas(values);
  const built = {
    name: "t2i.engine.qwen21",
    workflow: {
      name: "qwen_image_21_t2i",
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
            ]
          },
          "_meta": {
            "title": "Prompt"
          }
        },
        "7": {
          "class_type": "EmptyLatentImage",
          "inputs": {
            "width": 1024,
            "height": 1024,
            "batch_size": 1
          },
          "_meta": {
            "title": "Empty Latent"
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
              "7",
              0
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
        }
      },
      fields: [],
    },
    blocks: {
      prompts: { kind: "value.prompt_list", direction: "write", to: { value: { node_id: "6", input_key: "prompt" } } },
      negative_prompts: { kind: "value.prompt_list", direction: "write", optional: true, to: { value: { node_id: "6", input_key: "negative_prompt" } } },
      image_size: { kind: "value.image_size", direction: "write", to: { width: { node_id: "7", input_key: "width" }, height: { node_id: "7", input_key: "height" } } },
      image: { kind: "value.image", direction: "read", to: { value: { node_id: "12", input_key: "images" } } },
    },
    // Which node input each property of the item goes to; the property says the rest (type, default, range, hint).
    settings: [
      {
        "node_id": "1",
        "input_key": "unet_name",
        "prop": "qwen21Model",
        "group": "t2i.set.group.model",
        "options_source": {
          "class_type": "UNETLoader",
          "input_key": "unet_name"
        }
      },
      {
        "node_id": "2",
        "input_key": "clip_name",
        "prop": "qwen21Clip",
        "group": "t2i.set.group.model",
        "options_source": {
          "class_type": "CLIPLoader",
          "input_key": "clip_name"
        }
      },
      {
        "node_id": "3",
        "input_key": "vae_name",
        "prop": "qwen21Vae",
        "group": "t2i.set.group.model",
        "options_source": {
          "class_type": "VAELoader",
          "input_key": "vae_name"
        }
      },
      {
        "node_id": "5",
        "input_key": "device",
        "prop": "qwen21Cache",
        "group": "t2i.set.group.model",
        "options_source": {
          "class_type": "QwenImage21Cache",
          "input_key": "device"
        }
      },
      ...(typed ? [] : [{ node_id: "13", input_key: "steps", prop: "qwen21Steps", group: "t2i.set.group.sampler" }]),
      {
        "node_id": "9",
        "input_key": "sigmas",
        "prop": "qwen21Sigmas",
        "group": "t2i.set.group.sampler"
      },
      {
        "node_id": "10",
        "input_key": "cfg",
        "prop": "qwen21Cfg",
        "group": "t2i.set.group.sampler"
      },
      {
        "node_id": "8",
        "input_key": "sampler_name",
        "prop": "qwen21Sampler",
        "group": "t2i.set.group.sampler",
        "options_source": {
          "class_type": "KSamplerSelect",
          "input_key": "sampler_name"
        }
      },
      ...(typed ? [] : [{ node_id: "13", input_key: "scheduler", prop: "qwen21Scheduler", group: "t2i.set.group.sampler", options_source: { class_type: "BasicScheduler", input_key: "scheduler" } }]),
      {
        "node_id": "7",
        "input_key": "batch_size",
        "prop": "batchSize",
        "group": "t2i.set.group.output"
      }
    ],
    fixed: [],
  };
  if (!typed) scheduled(built.workflow.graph);
  return built;
}

// What makes an engine's template: given the LoRAs the item holds, what it holds of the engine's `reads`, and `withLoras`.
const made = (base) => ({ loras, values } = {}, kit = {}) => {
  const built = base(values);
  kit.withLoras(built.workflow.graph, loras);
  return built;
};

// What the item is as a run item (lib:comfyrun.run): the engines in the order the item lists them, the property each keeps its
// LoRAs in, the prompt as text, and the attention choice put into each graph.
const config = {
  builders: { anima: made(animaBase), animaRef: made(animaRefBase), qwen: made(qwenBase), qwen21: made(qwen21Base) },
  promptText: true,
  attention: true,
  engines: {
    anima: { build: "anima", loras: "animaLoras", family: "anima" },
    anima_ref: { build: "animaRef", loras: "animaLoras", family: "anima" },
    qwen: { build: "qwen", loras: "qwenLoras", family: "qwen-image" },
    qwen21: { build: "qwen21", loras: "qwen21Loras", reads: ["qwen21Sigmas"], family: "qwen-image-2.1" },
  },
};

export const actions = {
  "t2i.restore": { run: (inputs, context) => restoreRun(config, inputs, context) },
  "t2i.run": {
    ready: (inputs, context) => readyComfy(config, inputs, context),
    run: (inputs, context) => runComfy(config, inputs, context),
  },
};

export const derived = {
  "t2i.template": (api, item) => templateOf(config, item, api),
  "t2i.promptLine": (api, item) => promptLineOf(api, item, "parts", "promptText"),
  "t2i.negativeLine": (api, item) => promptLineOf(api, item, "negativeParts", "negativeText"),
  "t2i.output": (api, item) => pictureMade(api, item),
  "t2i.outputs": (api, item) => picturesMade(api, item),
};

// The parts of the run items' screen that comfyrun declares and this plugin draws, in its worker (lib:comfyrun.cards).
export const { nodes, surfaces, probes } = runCards({ "t2i.generator": config });
