import type { PretrainedModelOptions } from '@huggingface/transformers'

export const modelId = 'onnx-community/Qwen3.5-0.8B-ONNX-OPT'
export const modelSize = '871 MB'
export const modelOptions = {
  revision: '9a4c21d8f724176b0a7edaaed36303044451886e',
  dtype: { embed_tokens: 'q4', vision_encoder: 'fp16', decoder_model_merged: 'q4' },
  device: 'webgpu',
} satisfies PretrainedModelOptions
