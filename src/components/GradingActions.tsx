import { useEffect, useRef } from "react";
import { findAnswer, type Answer, type Question } from "../domain.ts";
import { exam } from "../exam.ts";
import { TotalScore } from "./Score.tsx";

/** 모델 준비와 채점을 실행하는 버튼, 진행 상황. 화면이 좁으면 하단 막대가 된다. */
export function GradingActions({
  answers,
  hasStarted,
  isModelAvailable,
  isPreparing,
  modelMessage,
  downloadPercent,
  isGrading,
  gradingMessage,
  onGrade,
  onCancel,
}: {
  answers: Answer[];
  hasStarted: boolean;
  isModelAvailable: boolean;
  isPreparing: boolean;
  modelMessage: string;
  downloadPercent: number | undefined;
  isGrading: boolean;
  gradingMessage: string;
  onGrade: (questions: Question[]) => void;
  onCancel: () => void;
}) {
  const sectionRef = useRef<HTMLElement>(null);

  // 점수표는 하단 막대 바로 위에 뜬다.
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      document.documentElement.style.setProperty(
        "--dock-height",
        `${entry.borderBoxSize[0].blockSize}px`,
      );
    });
    observer.observe(sectionRef.current!);
    return () => observer.disconnect();
  }, []);

  const pending = exam.questions.filter(
    (question) => !findAnswer(answers, question)?.gradingResults,
  );

  function gradePending() {
    document.getElementById("totals")!.scrollIntoView({ block: "nearest" });
    onGrade(pending);
  }

  // 버튼 이름이 모두 '채점하기'라서, 무엇을 채점하는지는 버튼 위에 적는다.
  const scope = !pending.length
    ? "채점을 마쳤어요."
    : hasStarted
      ? `남은 ${pending.length}문항을 채점해요. 빈칸은 0점이에요.`
      : "전공 A와 B를 모두 채점해요. 빈칸은 0점이에요.";

  return (
    <section
      ref={sectionRef}
      className="grading-actions"
      aria-label="채점 실행"
    >
      {isPreparing && (
        <div className="download">
          <progress
            max="100"
            value={downloadPercent}
            aria-label="AI 준비 진행률"
          />
          <span id="download-percent" aria-hidden="true">
            {downloadPercent !== undefined && `${downloadPercent}%`}
          </span>
        </div>
      )}
      <p id="run-status" className="status" role="status">
        {gradingMessage}
      </p>
      <p id="model-status" className="status" role="status" hidden={isGrading}>
        {modelMessage || scope}
      </p>
      <div className="run-actions">
        <button
          className="score-toggle"
          type="button"
          popoverTarget="scorecard"
        >
          <span className="dock-score">
            {hasStarted ? (
              <TotalScore answers={answers} hasStarted={hasStarted} />
            ) : (
              "점수표"
            )}
          </span>
          <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M5 15l7-7 7 7" />
          </svg>
        </button>
        {isModelAvailable &&
          !isPreparing &&
          !isGrading &&
          pending.length > 0 && (
            <button
              id="grade"
              className="primary"
              type="button"
              aria-describedby="model-status"
              onClick={gradePending}
            >
              채점하기
            </button>
          )}
        {(isGrading || isPreparing) && (
          <button type="button" onClick={onCancel}>
            멈추기
          </button>
        )}
      </div>
    </section>
  );
}
