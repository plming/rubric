# 정보·컴퓨터 임용 가채점 유지보수

## 실행과 검증

- AI 가채점에는 HTTPS 또는 localhost의 WebGPU와 JSPI를 지원하는 브라우저(Safari 27, Chrome 137 이상)가 필요하다. Qwen3.5 0.8B의 가중치 파일이 브라우저 저장 공간(OPFS)에 모두 있으면 자동으로 불러온다. 파일이 없으면 채점하기를 눌렀을 때 팝업으로 받을지 묻고, 다 받으면 누른 채점을 이어서 한다. 그때 답안을 쓰고 있으면 입력이 막히지 않게 바로 시작하지 않는다.
- 가중치 파일을 통째로 메모리에 올리면 아이폰 Safari가 페이지를 종료한다. 그래서 받는 대로 OPFS에 저장하고, `vite.config.js`에서 ONNX Runtime Web을 저장된 파일을 필요한 부분만 읽는 JSPI 빌드로 바꾼다.

## 코드 위치와 변경 기준

| 변경 내용 | 코드 위치 |
| --- | --- |
| 도메인 타입과 점수 계산 | `src/domain.ts` |
| 시행 학년도, 과목명, 문항과 배점, 부분점수 기준 | `src/exams/*.json` |
| 시험 데이터 불러오기와 배점 합계 검사 | `src/exam.ts` |
| 교시, 답안지 쪽 구성, 코드를 쓰는 문항 | `src/answer-sheet.ts` |
| 브라우저 탭 제목, 검색·공유용 설명, 아이콘 | `index.html` |
| 화면의 시작점, 로고와 소개 글, 답안·모델·채점 상태, 채점 실행·취소 | `src/main.tsx`, `src/App.tsx` |
| 전공 선택과 답안지, 문항 한 칸, 그림 답안을 그리는 칸 | `src/components/AnswerArea.tsx`, `Sheet.tsx`, `QuestionRow.tsx`, `DrawingBoard.tsx` |
| 점수표와 점수, 채점 버튼과 안내 문구 | `src/components/Scorecard.tsx`, `Score.tsx`, `GradingActions.tsx` |
| AI를 받을지 묻는 팝업 | `src/components/PrepareDialog.tsx` |
| 채점 표시(동그라미·세모·빗금) | `src/components/Mark.tsx` |
| 색, 글꼴 크기, 배치 | `src/style.css` |
| 스크롤 중에 채점 미루기 | `src/scroll.ts` |
| 전공 선택(`?paper=B`)과 문항 이동, 새로고침 뒤 스크롤 복원 | React Router: `src/main.tsx`의 라우터, `useSearchParams`, `Link`, `ScrollRestoration` |
| 로고, 앱 아이콘, 공유 이미지 | `public/` |
| 부분점수 하나를 채점하는 순서 | `src/grade-criterion.ts` |
| 부분점수별 프롬프트 | `src/prompts/*.json`, `src/prompt.ts` |
| 획 그리기, 모델에 보낼 그림 만들기 | `src/drawing.ts` |
| 모델 이름과 파일 종류, 워커 실행, 모델 계산 | `src/model-files.ts`, `src/grader.ts`, `src/grader.worker.ts` |
| 모델 파일 내려받기와 저장 | `src/model-storage.ts` |
| 브라우저에 답안과 채점 결과 저장 | `src/draft.ts` |

- 다음 학년도나 과목을 지원할 때는 먼저 공식 문제지와 답안지에서 쪽 구분과 배점을 확인한다. 배점은 `src/exams/`의 시험별 JSON 파일에, 쪽 구분은 `answer-sheet.ts`에 반영하고, 양식 생성과 합계가 같은 문항 데이터를 사용하는지 검증한다. `index.html`의 제목과 설명도 함께 갱신한다. 화면의 소개 제목은 시험 데이터에서 가져온다.
- 문항의 `rubric`에는 부분점수를 하나씩 나눠 적고, 합계를 문항 배점과 같게 한다.
- 기본 기준은 평가원 공개 문제지를 직접 풀이해 만든 비공식 가답안이다. 새 학년도 기준을 작성할 때 표·그림·밑줄의 위치 표기를 원본과 대조하고, 기준 배점이 문항 배점과 같은지 검증한다. [2027 전공 A 문제지](https://cdn.kice.re.kr/27middle-im/27middle-im_22_2a.pdf), [2027 전공 B 문제지](https://cdn.kice.re.kr/27middle-im/27middle-im_22_3b.pdf)
- 저장 형식을 바꿀 때는 버전을 검토하고, 기존 저장 답안이 계속 읽히거나 처리 방법이 명확히 표시되는지 확인한다. 저장 키에는 연도, 과목, 형식 버전이 들어간다. 채점 결과는 답안과 함께 저장하고, 시험 데이터가 바뀌면 답안만 남긴다. 모델이나 프롬프트를 바꿔 옛 채점 결과를 버려야 하면 `draft.ts`의 `gradingVersion`을 올린다.
- 글과 그림을 모두 Qwen3.5 0.8B 하나로 채점한다. 글 답안은 나누지 않고 전체를 보내며, 부분점수 하나에 프롬프트를 한 번만 보낸다. 모델이 `{"isCorrect":` 다음에 true와 false 중 무엇을 내는지 읽는다. 답안과 기준은 브라우저에서 처리하며 외부 채점 API 연동이나 런타임 서버 의존성을 추가하지 않는다. [모델 파일](https://huggingface.co/onnx-community/Qwen3.5-0.8B-ONNX-OPT)
- `src/prompts/2027-informatics-computer-drawing.json`의 `promptVectors`는 OR 게이트 그림을 채점하도록 학습한 프롬프트 벡터다. 모델 파일의 종류(`dtype`), 질문, 그림을 만드는 방법(`renderForModel`)을 바꾸면 다시 학습해야 한다. 학습에는 [DLC-OD](https://doi.org/10.5281/zenodo.22553254)(CC BY 4.0)의 손그림 게이트, [EMNIST](https://www.nist.gov/itl/products-and-services/emnist-dataset)의 손글씨, 코드로 그린 게이트를 썼다.
- AI는 부분점수마다 정답 또는 오답을 판정한다. 답이 빈 부분점수는 모델에 묻지 않고 오답으로 한다. 스크롤 중에는 다음 부분점수의 채점을 늦춘다. 한 문항의 부분점수를 모두 채점하면 결과를 저장하고 화면에 반영한다. 도중에 멈춘 문항은 처음부터 다시 채점한다.
- 전공 B 2번의 논리 게이트처럼 그림으로 답하는 부분점수는 `rubric`에 `isDrawing`을 적고, 그 부분점수의 질문과 `promptVectors`를 `src/prompts/2027-informatics-computer-drawing.json`에 넣는다. 그린 것이 없으면 글 답안으로 채점한다.

## 디자인 기준

- 검은색은 응시생이 쓴 것(답안, 마킹), 빨간색은 rubric이 하는 일(채점 버튼, 점수, 채점 표시)에만 쓴다. 분홍·보라·주황·파랑은 답안지 쪽마다 다른 인쇄색이다.
- 다크 모드는 기기 설정을 따른다. 색은 `src/style.css`의 변수로만 쓰고, 변수를 더하거나 바꿀 때는 `prefers-color-scheme: dark`의 값도 함께 정한다. 다크 모드에서는 검은색 대신 밝은 회색이 응시생이 쓴 것이다. 화면 바탕색(`--paper`)을 바꾸면 `index.html`의 `theme-color`도, 로고를 바꾸면 `public/logo-dark.svg`도 함께 바꾼다.
- 문구는 [토스의 라이팅 원칙](https://toss.tech/article/8-writing-principles-of-toss)과 [에러 메시지 원칙](https://toss.tech/article/how-to-write-error-message)을 따른다. 해요체로 짧게 쓰고, 버튼에는 누르면 일어날 일을 적는다. 채점하는 버튼은 모두 '채점하기'이고, 무엇을 채점하는지는 큰 버튼 위에 적는다. 화면에서는 '모델' 대신 'AI'라고 쓴다. 실패를 알릴 때는 이어서 할 일을 함께 적는다. 답안지에 인쇄된 글은 실제 답안지대로 둔다.
- 글꼴은 외부 CDN 없이 `src/fonts.css`에서 빌드에 포함한다. 화면과 답안지는 Gothic A1, 답안은 나눔명조, 코드나 식을 쓰는 문항의 답안은 IBM Plex Mono, 점수는 Nanum Pen Script이다.

## 변경 후 확인

- 전공 A 12문항·40점, B 11문항·40점, 각 2쪽을 확인한다. 모바일에서 가로 넘침, 키보드 이동, 한국어 입력, 코드 들여쓰기와 새로고침 복원을 확인한다.
- 번들 기준으로 가채점을 시작할 수 있는지, 번들 기준이 바뀌면 이전 점수가 무효화되는지 확인한다. 준비된 모델로 기준별 점수, 공란, 취소, 답안 수정 후 점수 무효화까지 점검한다.
- 저장된 모델이 없는 상태에서는 팝업에서 '받고 채점하기'를 누르기 전까지 모델 파일 요청이 발생하지 않는지 확인한다. 모바일과 데스크톱에서 첫 다운로드, 준비 취소 후 재시도, 새로고침 후 저장된 모델을 자동으로 불러오는 동작을 점검한다.
- 지원 환경이 없으면 실제 모델로 확인하지 못했다고 기록한다. 문서의 명령, 경로, 데이터 계약은 구현 변경과 함께 갱신한다.
