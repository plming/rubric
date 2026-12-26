export default {
  // GitHub Pages의 주소
  base: "/rubric/",
  // Transformers.js가 부르는 실행 엔진을, 저장된 모델 파일을 필요한 부분만 읽는 JSPI 빌드로 바꾼다.
  resolve: { alias: { "onnxruntime-web/webgpu": "onnxruntime-web/jspi" } },
};
