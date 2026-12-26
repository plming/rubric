import { modelDataFiles, modelId, modelOptions } from "./model-files.ts";

/** 워커에서만 쓸 수 있어 TypeScript의 DOM 타입에 없는 메서드 */
type WritableFile = FileSystemFileHandle & {
  createSyncAccessHandle(): Promise<{
    truncate(size: number): void;
    write(data: Uint8Array, options: { at: number }): number;
    flush(): void;
    close(): void;
  }>;
};

/** 같은 주소를 쓰는 다른 사이트의 파일이나 다른 버전의 모델과 섞이지 않게 폴더를 나눈다. */
async function openModelDirectory() {
  const root = await navigator.storage.getDirectory();
  return root.getDirectoryHandle(modelOptions.revision, { create: true });
}

const totalSize = modelDataFiles.reduce((sum, { size }) => sum + size, 0);

/** 크기가 모자란 파일은 받다가 끊긴 것이므로 없는 것으로 본다. */
async function findFile(
  directory: FileSystemDirectoryHandle,
  { path, size }: (typeof modelDataFiles)[number],
) {
  try {
    const file = await (await directory.getFileHandle(path)).getFile();
    return file.size === size ? file : undefined;
  } catch (error) {
    if (error instanceof DOMException && error.name === "NotFoundError")
      return undefined;
    throw error;
  }
}

export async function isModelStored(): Promise<boolean> {
  const directory = await openModelDirectory();
  const files = await Promise.all(
    modelDataFiles.map((file) => findFile(directory, file)),
  );
  return files.every(Boolean);
}

/**
 * 아직 없는 파일을 내려받아 저장하고, 저장된 파일을 돌려준다.
 * 파일 전체를 메모리에 올리면 아이폰 Safari가 페이지를 종료하므로 받는 대로 저장한다.
 */
export async function storeModel(
  progress: (percent: number) => void,
): Promise<{ path: string; data: File }[]> {
  const directory = await openModelDirectory();
  const stored: { path: string; data: File }[] = [];
  let loaded = 0;
  for (const modelFile of modelDataFiles) {
    const { path, size } = modelFile;
    if (!(await findFile(directory, modelFile))) {
      await download(
        (await directory.getFileHandle(path, { create: true })) as WritableFile,
        path,
        (received) => {
          progress(((loaded + received) / totalSize) * 100);
        },
      );
    }
    const data = await findFile(directory, modelFile);
    if (!data) throw new Error(`모델 파일의 크기가 다릅니다: ${path}`);
    stored.push({ path, data });
    loaded += size;
  }
  return stored;
}

async function download(
  target: WritableFile,
  path: string,
  progress: (received: number) => void,
) {
  const response = await fetch(
    `https://huggingface.co/${modelId}/resolve/${modelOptions.revision}/onnx/${path}`,
  );
  if (!response.ok || !response.body)
    throw new Error(`모델 파일을 받을 수 없습니다: ${path}`);
  const file = await target.createSyncAccessHandle();
  try {
    file.truncate(0);
    let received = 0;
    const reader = response.body.getReader();
    for (
      let chunk = await reader.read();
      !chunk.done;
      chunk = await reader.read()
    ) {
      file.write(chunk.value, { at: received });
      received += chunk.value.length;
      progress(received);
    }
    file.flush();
  } finally {
    file.close();
  }
}

// TODO: 예전 버전으로 모델을 받은 브라우저가 없어지면 지운다.
/** 예전 버전이 Cache API에 저장한 모델과 실행 엔진을 지운다. */
export async function deleteOldModels(): Promise<void> {
  // 이미 저장된 주소이므로, 지금 쓰는 모델이 바뀌어도 따라 바뀌지 않게 그대로 적는다.
  const oldModel =
    "/onnx-community/Qwen3.5-0.8B-ONNX-OPT/resolve/9a4c21d8f724176b0a7edaaed36303044451886e/onnx";
  const oldFiles = [
    `${oldModel}/embed_tokens_q4.onnx_data`,
    `${oldModel}/vision_encoder_q4.onnx_data`,
    `${oldModel}/decoder_model_merged_q4.onnx_data`,
    "/ort-wasm-simd-threaded.asyncify.",
    "/LFM2.5-350M-q4f32_1-MLC/",
  ];
  for (const name of [
    "transformers-cache",
    "webllm/model",
    "webllm/config",
    "webllm/wasm",
  ]) {
    if (!(await caches.has(name))) continue;
    const cache = await caches.open(name);
    for (const request of await cache.keys()) {
      if (oldFiles.some((file) => request.url.includes(file)))
        await cache.delete(request);
    }
  }
}
