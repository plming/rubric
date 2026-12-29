import { useEffect, useEffectEvent, useState } from "react";
import { ScrollRestoration } from "react-router";
import { isBlank } from "./answer-sheet.ts";
import { AnswerArea } from "./components/AnswerArea.tsx";
import { GradingActions } from "./components/GradingActions.tsx";
import { PrepareDialog } from "./components/PrepareDialog.tsx";
import { Scorecard, wideScreen } from "./components/Scorecard.tsx";
import {
  findAnswer,
  upsertAnswer,
  type Answer,
  type CriterionGradingResult,
  type Question,
} from "./domain.ts";
import { exam } from "./exam.ts";
import { gradeCriterion } from "./grade-criterion.ts";
import { GraderStoppedError, loadGrader, type Grader } from "./grader.ts";
import { isModelStored } from "./model-storage.ts";
import { delayGrading, waitForScrollEnd } from "./scroll.ts";
import { useAnswers } from "./useAnswers.ts";

/** unavailable은 아직 확인하지 못했거나 이 브라우저에서 쓸 수 없는 상태다. */
type Model =
  | { status: "unavailable" | "notStored" | "stored" }
  | {
      status: "preparing";
      controller: AbortController;
      isStored: boolean;
      /** 불러오지 못하면 undefined가 된다. */
      loading: Promise<Grader | undefined>;
    }
  | { status: "ready"; grader: Grader };

type CheckedModel = "unsupported" | "stored" | "notStored" | "unknown";

/** 이 브라우저에서 채점할 수 있는지, AI가 저장되어 있는지 확인한다. */
async function checkModel(): Promise<CheckedModel> {
  // 실행 엔진의 JSPI 빌드가 쓰는 기능
  const hasJspi = "Suspending" in WebAssembly;
  if (!hasJspi || !(await navigator.gpu?.requestAdapter().catch(() => null)))
    return "unsupported";
  try {
    return (await isModelStored()) ? "stored" : "notStored";
  } catch {
    return "unknown";
  }
}

export function App() {
  const { answers, latestAnswersRef, changeAnswers, draftMessage } =
    useAnswers();

  const [model, setModel] = useState<Model>({ status: "unavailable" });
  const [modelMessage, setModelMessage] = useState(
    "채점할 수 있는지 확인하고 있어요.",
  );
  /** 내려받은 비율(%). 아직 모르면 없다. */
  const [downloadPercent, setDownloadPercent] = useState<number>();

  /** 채점하기를 눌렀지만 AI가 준비되지 않아 기다리는 문항 */
  const [requested, setRequested] = useState<Question[]>();
  const [isDialogOpen, setIsDialogOpen] = useState(false);

  /** 채점하는 동안에만 있다. */
  const [grading, setGrading] = useState<AbortController>();
  const [gradingMessage, setGradingMessage] = useState("");
  /** 한 번이라도 채점했는지. 채점한 답안을 고쳐 결과가 사라져도 그대로 true다. */
  const [hasStarted, setHasStarted] = useState(
    answers.some((answer) => answer.gradingResults),
  );

  function editAnswer(answer: Answer) {
    changeAnswers(upsertAnswer(answers, answer));
    setGradingMessage("");
  }

  function loadModel(isStored: boolean, controller = new AbortController()) {
    const loading = startGrader(controller);
    setModel({ status: "preparing", controller, isStored, loading });
    setModelMessage(
      isStored
        ? "채점을 준비하고 있어요."
        : "채점할 AI를 받고 있어요. 그동안 답안을 쓸 수 있어요.",
    );
    setDownloadPercent(undefined);
    setGradingMessage("");
    return loading;
  }

  async function startGrader(controller: AbortController) {
    try {
      // 1%가 바뀔 때만 화면을 다시 그리도록 소수점 아래는 버린다.
      const grader = await loadGrader(controller.signal, (percent) =>
        setDownloadPercent(Math.floor(percent)),
      );
      setModel({ status: "ready", grader });
      setModelMessage("");
      return grader;
    } catch {
      setRequested(undefined);
      const isStoredNow = await isModelStored().catch(() => false);
      setModel({ status: isStoredNow ? "stored" : "notStored" });
      if (controller.signal.aborted) setModelMessage("채점 준비를 멈췄어요.");
      else if (isStoredNow)
        setModelMessage("AI를 불러오지 못했어요. 페이지를 새로고침해 주세요.");
      else
        setModelMessage(
          "AI를 다운로드하지 못했어요. 인터넷 연결과 저장 공간을 확인한 뒤 다시 시도해 주세요.",
        );
    }
  }

  function requestGrading(questions: Question[]) {
    if (model.status === "ready")
      return void gradeQuestions(model.grader, questions);
    setRequested(questions);
    if (model.status === "notStored") setIsDialogOpen(true);
    else if (model.status === "stored")
      gradeWhenLoaded(loadModel(true), questions);
    else if (model.status === "preparing")
      gradeWhenLoaded(model.loading, questions);
  }

  /** AI가 준비되면 이어서 채점한다. 답안을 쓰는 중이면 채점하느라 입력이 막히지 않게 시작하지 않는다. */
  async function gradeWhenLoaded(
    loading: Promise<Grader | undefined>,
    questions: Question[],
  ) {
    const grader = await loading;
    if (!grader) return;
    setRequested(undefined);
    if (document.activeElement instanceof HTMLTextAreaElement)
      setGradingMessage("이제 채점할 수 있어요.");
    else await gradeQuestions(grader, questions);
  }

  async function gradeQuestions(grader: Grader, questions: Question[]) {
    if (grading) return;
    // AI를 기다리는 동안 고친 답안까지 채점하도록, 버튼을 누른 때가 아니라 지금의 답안을 읽는다.
    const answers = latestAnswersRef.current;
    const controller = new AbortController();
    setGrading(controller);
    setHasStarted(true);
    if (questions.some((question) => !isBlank(findAnswer(answers, question)))) {
      // 채점 버튼을 누르고 바로 스크롤할 수 있게 첫 채점을 조금 늦춘다.
      delayGrading(600);
    }
    // answers는 채점을 시작한 때의 값에 머무르므로, 채점하며 바뀐 답안은 여기에 모은다.
    let gradedAnswers = answers;
    try {
      for (const question of questions) {
        if (controller.signal.aborted) break;
        const { paper, number, rubric } = question;
        const answer = findAnswer(answers, question) ?? {
          paper,
          number,
          text: "",
        };
        const gradingResults: CriterionGradingResult[] = [];
        if (isBlank(answer)) {
          gradingResults.push(
            ...rubric.map(() => ({
              isCorrect: false as const,
              reason: "답안을 쓰지 않았어요.",
            })),
          );
        }
        while (gradingResults.length < rubric.length) {
          const criterionNumber = gradingResults.length + 1;
          setGradingMessage(
            `전공 ${paper} ${number}번 · 기준 ${criterionNumber}/${rubric.length} 채점 중`,
          );
          await waitForScrollEnd();
          if (controller.signal.aborted) break;
          gradingResults.push(
            await gradeCriterion(grader, question, criterionNumber, answer),
          );
        }
        if (gradingResults.length < rubric.length) break;
        gradedAnswers = upsertAnswer(gradedAnswers, {
          ...answer,
          gradingResults,
        });
        changeAnswers(gradedAnswers);
      }
      setGradingMessage("");
    } catch (error) {
      if (!(error instanceof GraderStoppedError)) throw error;
      setModel({ status: "stored" });
      setModelMessage("채점이 멈췄어요. 다시 시도해 주세요.");
      setGradingMessage("");
    } finally {
      setGrading(undefined);
    }
    // 여러 문항을 채점해 전체가 끝났으면 점수표를 보여 준다.
    const isComplete = exam.questions.every(
      (question) => findAnswer(gradedAnswers, question)?.gradingResults,
    );
    if (isComplete && questions.length > 1 && !wideScreen.matches)
      document.getElementById("scorecard")!.togglePopover(true);
  }

  const showCheckedModel = useEffectEvent(
    (checked: CheckedModel, controller: AbortController) => {
      if (checked === "stored") return void loadModel(true, controller);
      if (checked === "unsupported") {
        setModelMessage(
          "이 브라우저에서는 채점할 수 없어요. 최신 크롬이나 사파리에서 열어 주세요.",
        );
        return;
      }
      setModel({ status: "notStored" });
      setModelMessage(
        checked === "notStored"
          ? ""
          : "저장된 AI가 있는지 확인하지 못했어요. 채점하기를 누르면 새로 받아요.",
      );
    },
  );
  useEffect(() => {
    const controller = new AbortController();
    checkModel().then((checked) => {
      if (!controller.signal.aborted) showCheckedModel(checked, controller);
    });
    return () => controller.abort();
  }, []);

  // 저장된 AI를 불러오는 동안에는 채점하기를 누른 뒤에만 진행 상황을 보여 준다.
  const isPreparing =
    model.status === "preparing" && (!model.isStored || Boolean(requested));

  return (
    <>
      <header className="topbar">
        <div className="topbar-inner">
          <h1>
            <picture>
              <source
                srcSet="/rubric/logo-dark.svg"
                media="(prefers-color-scheme: dark)"
              />
              <img
                className="logo"
                src="/rubric/logo.svg"
                alt="rubric"
                width="237"
                height="60"
              />
            </picture>
          </h1>
          <div className="intro">
            <h2>
              {exam.schoolYear}학년도 {exam.subject} 임용 가채점
            </h2>
            <p>
              <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3" />
              </svg>
              답안을 서버로 보내지 않고 이 기기에서 채점해요.
            </p>
          </div>
        </div>
      </header>
      <main>
        <div className="workspace">
          <AnswerArea
            answers={answers}
            draftMessage={draftMessage}
            isModelAvailable={model.status !== "unavailable"}
            canGrade={!isPreparing && !grading}
            isGrading={Boolean(grading)}
            onEdit={editAnswer}
            onGrade={(question) => requestGrading([question])}
          />
          <aside className="sidebar" aria-label="채점">
            <Scorecard answers={answers} hasStarted={hasStarted} />
            <GradingActions
              answers={answers}
              hasStarted={hasStarted}
              isModelAvailable={model.status !== "unavailable"}
              isPreparing={isPreparing}
              modelMessage={
                model.status === "preparing" && !isPreparing ? "" : modelMessage
              }
              downloadPercent={downloadPercent}
              isGrading={Boolean(grading)}
              gradingMessage={gradingMessage}
              onGrade={requestGrading}
              onCancel={() => {
                if (model.status === "preparing") model.controller.abort();
                grading?.abort();
              }}
            />
          </aside>
          {isDialogOpen && (
            <PrepareDialog
              onClose={() => {
                setIsDialogOpen(false);
                setRequested(undefined);
              }}
              onConfirm={() => {
                setIsDialogOpen(false);
                if (requested) gradeWhenLoaded(loadModel(false), requested);
              }}
            />
          )}
        </div>
      </main>
      <ScrollRestoration />
    </>
  );
}
