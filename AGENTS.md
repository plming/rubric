# AGENTS.md

2027학년도 중등 임용 정보·컴퓨터 전공 A·B 답안을 브라우저 안에서 AI로 채점하는 정적 사이트다. 답안을 서버로 보내지 않는 것이 핵심이므로 외부 채점 API나 서버를 추가하지 않는다.

이 파일에는 여러 파일을 함께 읽어야 알 수 있는 구조와, 코드에 드러나지 않는 이유만 적는다. 기능을 바꿨다고 설명을 덧붙이지 않고, 적힌 내용이 틀리게 됐을 때 고친다.

## 명령

- `npm run dev`: 개발 서버
- `npm run build`: 타입 검사와 빌드. 테스트와 린터는 없어 자동 검사는 이것뿐이다.
- `main`에 푸시하면 GitHub Pages에 바로 배포된다.

## 구조

채점은 문항이 아니라 부분점수(`rubric`의 항목) 하나씩 한다. `App.tsx`가 순서대로 `gradeCriterion`을 부르고, 워커의 모델이 `{"isCorrect":` 다음에 `true`와 `false` 중 무엇을 낼지 읽는다. 점수는 저장하지 않고 이 결과로 계산한다.

시험 데이터는 세 곳이 순서로 묶여 있다. `src/exams/`의 `rubric` 순서, `src/prompts/`의 키(`A-5-2`는 전공 A 5번의 두 번째 부분점수), 저장된 `gradingResults`의 순서가 같아야 한다. 부분점수를 더하거나 순서를 바꾸면 프롬프트의 키도 함께 바꾼다. 화면에 보이는 기준은 `exams`에, 모델이 받는 정답은 `prompts`에 따로 있어 정답을 고칠 때는 둘 다 고친다.

채점 결과는 답안(`Answer`) 안에 있어 답안을 고치면 사라진다. 시험 데이터가 바뀌면 저장된 결과도 저절로 버려지지만, 모델이나 프롬프트를 바꿨을 때는 `draft.ts`의 `gradingVersion`을 직접 올려야 한다.

## 주의할 점

- 모델 가중치를 통째로 메모리에 올리면 아이폰 Safari가 페이지를 종료한다. 그래서 받는 대로 브라우저 저장 공간(OPFS)에 쓰고, 필요한 부분만 읽는 ONNX Runtime의 JSPI 빌드를 쓴다.
- 그림 채점의 `promptVectors`는 따로 학습한 값이다. 모델 파일의 `dtype`, 그림 질문, `renderForModel`을 바꾸면 다시 학습해야 한다. 학습 데이터: [DLC-OD](https://doi.org/10.5281/zenodo.22553254)(CC BY 4.0), [EMNIST](https://www.nist.gov/itl/products-and-services/emnist-dataset), 코드로 그린 게이트.
- 채점 기준은 공개 문제지([전공 A](https://cdn.kice.re.kr/27middle-im/27middle-im_22_2a.pdf), [전공 B](https://cdn.kice.re.kr/27middle-im/27middle-im_22_3b.pdf))를 직접 풀어 만든 비공식 가답안이다.
- 실제 채점은 WebGPU와 JSPI를 지원하는 브라우저(Chrome 137, Safari 27 이상)에서만 된다. 확인하지 못했으면 그렇다고 밝힌다.

## 화면

- 검은색은 응시생이 쓴 것, 빨간색은 rubric이 하는 일(채점 버튼, 점수, 채점 표시)에만 쓴다. 답안지 쪽마다 다른 색은 실제 답안지의 인쇄색이다.
- 색 변수를 더하거나 바꾸면 다크 모드 값도 정한다. `--paper`를 바꾸면 `index.html`의 `theme-color`도, 로고를 바꾸면 `logo-dark.svg`도 바꾼다.
- 문구는 토스의 [라이팅 원칙](https://toss.tech/article/8-writing-principles-of-toss)과 [에러 메시지 원칙](https://toss.tech/article/how-to-write-error-message)을 따라 해요체로 짧게 쓴다. '모델' 대신 'AI'라고 쓰고, 채점하는 버튼은 모두 '채점하기'다. 답안지에 인쇄된 글은 실제 답안지대로 둔다.
