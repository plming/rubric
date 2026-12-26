import type { PretrainedModelOptions } from "@huggingface/transformers";

export const modelId = "onnx-community/Qwen3.5-0.8B-ONNX-OPT";
export const modelSize = "735 MB";
/** 모델 파일 가운데 가중치가 든 큰 파일과 크기(바이트) */
export const modelDataFiles = [
  { path: "embed_tokens_q4.onnx_data", size: 162_897_920 },
  { path: "vision_encoder_q4.onnx_data", size: 68_267_008 },
  { path: "decoder_model_merged_q4.onnx_data", size: 483_655_680 },
];
export const modelOptions = {
  revision: "9a4c21d8f724176b0a7edaaed36303044451886e",
  dtype: {
    embed_tokens: "q4",
    vision_encoder: "q4",
    decoder_model_merged: "q4",
  },
  device: "webgpu",
} satisfies PretrainedModelOptions;
