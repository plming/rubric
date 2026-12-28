# AGENTS.md

This file provides guidance to coding agents when working with code in this repository.

2027학년도 중등 임용 정보·컴퓨터 전공 A·B 답안을 브라우저 안에서 AI 모델로 가채점하는 정적 웹앱이다(React, Vite, TypeScript). 서버가 없고, 답안을 기기 밖으로 보내지 않는다고 화면에서 약속한다.

## 명령

```sh
npm ci
npm run dev
npm run typecheck
npm run lint       # ESLint로 실수 찾기
npm run format     # Prettier로 코드 모양 맞추기
npm run build      # typecheck 후 dist/에 빌드
npm run preview    # 빌드 결과 확인
```

테스트는 없다. `main`에 푸시하면 GitHub Pages에 바로 배포된다(`.github/workflows/deploy.yml`).

## 채점 흐름

`App.tsx`가 답안, 모델, 채점 상태를 모두 갖고 문항의 부분점수 기준을 하나씩 차례로 채점한다.

1. `grade-criterion.ts`가 기준에 맞는 프롬프트를 골라 요청을 만든다.
2. `grader.ts`가 요청을 Web Worker로 보낸다. 오류가 나면 워커를 끝내고 `GraderStoppedError`를 던지며, 다시 채점하려면 모델을 새로 불러와야 한다.
3. `grader.worker.ts`가 Transformers.js(WebGPU)로 모델을 돌린다. 문장을 생성하지 않고 `{"isCorrect":` 다음에 올 `true`와 `false`의 logit만 비교한다. 따라서 틀린 이유는 모델이 아니라 `grade-criterion.ts`의 고정 문구다.

그림 답안은 획 좌표로 저장하고, 채점할 때 `renderForModel`이 이미지로 바꾼다. 그림 프롬프트의 `promptVectors`는 학습한 임베딩을 base64로 적은 것으로, 워커가 이미지 뒤에 끼워 넣는다. 이를 만드는 학습 코드는 이 저장소에 없다.

모델과 화면이 같은 GPU를 쓰므로 `scroll.ts`가 스크롤하는 동안 다음 채점을 미룬다.

## 함께 바꿔야 하는 것

- **채점 기준과 프롬프트**: `src/exams/`의 기준은 화면과 배점에만 쓰이고 모델에는 전달되지 않는다. 모델은 `src/prompts/`의 프롬프트를 보며, 둘은 `전공-문항-기준 순서`(1부터, 예: `A-1-2`) 키로만 이어진다. 기준을 고치거나 순서를 바꾸면 프롬프트도 맞춘다. 키가 빠져도 타입 검사와 빌드는 통과한다.
- **그림 기준**: `isDrawing`인 기준은 그림용과 글용 프롬프트가 모두 필요하다. 그림이 없으면 글 답안으로 채점한다.
- **저장된 채점 결과**: 모델이나 프롬프트를 바꾸면 `useAnswers.ts`의 `gradingVersion`을 올려 옛 채점 결과를 버린다. `src/exams/`의 문항이 바뀔 때는 저절로 버려진다.
- **모델**: `model-files.ts`의 `revision`을 바꾸면 `modelDataFiles`의 경로와 바이트 크기, 화면에 보이는 `modelSize`도 맞춘다. 크기가 다르면 받다 만 파일로 보고 오류를 낸다. `promptVectors`도 지금 모델에 맞춘 값이다.

## 모델 파일과 메모리

아이폰 Safari는 메모리를 많이 쓰는 페이지를 종료한다. 그래서 `model-storage.ts`는 가중치를 받는 대로 OPFS에 쓰고, `vite.config.js`는 ONNX Runtime을 저장된 파일에서 필요한 부분만 읽는 JSPI 빌드로 바꾼다. 가중치 전체를 메모리에 올리는 방식으로 바꾸지 않는다.
