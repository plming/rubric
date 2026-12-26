import { useSearchParams } from "react-router";
import { answerSheets, isBlank, papers } from "../answer-sheet.ts";
import { findAnswer, type Answer, type Question } from "../domain.ts";
import { exam } from "../exam.ts";
import { QuestionRow } from "./QuestionRow.tsx";
import { Sheet } from "./Sheet.tsx";

/** 전공 A와 B를 고르는 버튼과 답안지 */
export function AnswerArea({
  answers,
  draftMessage,
  isModelAvailable,
  canGrade,
  isGrading,
  onEdit,
  onGrade,
}: {
  answers: Answer[];
  draftMessage: string;
  isModelAvailable: boolean;
  canGrade: boolean;
  isGrading: boolean;
  onEdit: (answer: Answer) => void;
  onGrade: (question: Question) => void;
}) {
  // 보던 전공은 주소의 ?paper=B에 있어 새로고침해도 그대로다.
  const [searchParams, setSearchParams] = useSearchParams();
  const activePaper = searchParams.get("paper") === "B" ? "B" : "A";

  return (
    <section className="answer-area" aria-label="답안지">
      <div className="answer-top">
        <nav className="papers" aria-label="전공 선택">
          {papers.map((paper) => {
            const questions = exam.questions.filter(
              (question) => question.paper === paper,
            );
            const writtenCount = questions.filter(
              (question) => !isBlank(findAnswer(answers, question)),
            ).length;
            const progress = `${writtenCount}/${questions.length} 작성`;
            return (
              <button
                key={paper}
                id={`paper-${paper}`}
                type="button"
                aria-label={`전공 ${paper}`}
                aria-description={progress}
                aria-controls={`sheets-${paper}`}
                aria-pressed={paper === activePaper}
                onClick={() =>
                  setSearchParams(
                    { paper },
                    { replace: true, preventScrollReset: true },
                  )
                }
              >
                <span>전공 {paper}</span>
                <span className="paper-count">{progress}</span>
              </button>
            );
          })}
        </nav>
        <p>{draftMessage}</p>
      </div>
      {papers.map((paper) => (
        <div key={paper} id={`sheets-${paper}`} hidden={paper !== activePaper}>
          {[1, 2].map((page) => (
            <Sheet key={page} paper={paper} page={page}>
              {exam.questions
                .filter(
                  (question) =>
                    question.paper === paper &&
                    (question.number <= answerSheets[paper].firstPageCount
                      ? 1
                      : 2) === page,
                )
                .map((question) => (
                  <QuestionRow
                    key={question.number}
                    question={question}
                    answer={findAnswer(answers, question)}
                    isModelAvailable={isModelAvailable}
                    canGrade={canGrade}
                    isGrading={isGrading}
                    onEdit={onEdit}
                    onGrade={onGrade}
                  />
                ))}
            </Sheet>
          ))}
        </div>
      ))}
    </section>
  );
}
