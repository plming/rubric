import { Fragment, useEffect, useRef } from "react";
import { Link } from "react-router";
import { isBlank, papers } from "../answer-sheet.ts";
import {
  calculatePaperScore,
  calculateQuestionScore,
  findAnswer,
  type Answer,
  type Question,
} from "../domain.ts";
import { exam } from "../exam.ts";
import { Mark, scoreFormat } from "./Mark.tsx";
import { Score, TotalScore } from "./Score.tsx";

/** 화면이 넓으면 점수표가 답안지 옆에 늘 보이고, 좁으면 하단 막대에서 연다. */
export const wideScreen = matchMedia("(min-width: 56.01rem)");

/** 총점, 전공별 점수와 문항 번호 */
export function Scorecard({
  answers,
  hasStarted,
}: {
  answers: Answer[];
  hasStarted: boolean;
}) {
  const scorecardRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const close = () => scorecardRef.current!.hidePopover();
    wideScreen.addEventListener("change", close);
    return () => wideScreen.removeEventListener("change", close);
  }, []);

  const pending = exam.questions.filter(
    (question) => !findAnswer(answers, question)?.gradingResults,
  );
  const pendingPoints = pending.reduce(
    (sum, question) => sum + question.points,
    0,
  );

  return (
    <section
      ref={scorecardRef}
      id="scorecard"
      className="scorecard"
      aria-label="점수표"
      popover="auto"
    >
      <div
        id="totals"
        onClick={(event) => {
          // 문항으로 가는 링크를 누르면 답안지가 보이게 닫는다.
          if ((event.target as Element).closest("a"))
            scorecardRef.current!.hidePopover();
        }}
      >
        <p className="score score-total">
          <TotalScore answers={answers} hasStarted={hasStarted} />
        </p>
        {papers.map((paper) => {
          const questions = exam.questions.filter(
            (question) => question.paper === paper,
          );
          return (
            <Fragment key={paper}>
              <p className="score">
                <Score
                  label={`전공 ${paper}`}
                  score={calculatePaperScore(exam, answers, paper)}
                  questions={questions}
                  answers={answers}
                />
              </p>
              <div className="bubbles">
                {questions.map((question) => (
                  <QuestionLink
                    key={question.number}
                    question={question}
                    answer={findAnswer(answers, question)}
                  />
                ))}
              </div>
            </Fragment>
          );
        })}
        <p className="pending-notice">
          {hasStarted && pending.length > 0 && (
            <Link
              to={`?paper=${pending[0].paper}#answer-${pending[0].paper}-${pending[0].number}`}
            >
              채점 전인 {pending.length}문항({pendingPoints}점) 보기
            </Link>
          )}
        </p>
      </div>
      <p className="notice">
        비공식 가답안으로 채점해서 실제 점수와 다를 수 있어요.
      </p>
    </section>
  );
}

/** 누르면 그 문항으로 가는 번호. 채점한 문항에는 표시를 겹친다. */
function QuestionLink({
  question,
  answer,
}: {
  question: Question;
  answer: Answer | undefined;
}) {
  const { paper, number, points } = question;
  const isWritten = !isBlank(answer);
  const score =
    answer?.gradingResults &&
    calculateQuestionScore(question, answer.gradingResults);
  const description =
    score === undefined
      ? isWritten
        ? "작성함"
        : "미작성"
      : `${points}점 중 ${scoreFormat.format(score)}점`;
  return (
    <Link
      className={isWritten ? "bubble filled" : "bubble"}
      to={`?paper=${paper}#answer-${paper}-${number}`}
      aria-label={`전공 ${paper} ${number}번, ${description}`}
    >
      {number}
      {isWritten && score !== undefined && (
        <Mark score={score} points={points} />
      )}
    </Link>
  );
}
