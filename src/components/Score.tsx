import { papers } from "../answer-sheet.ts";
import {
  calculatePaperScore,
  findAnswer,
  type Answer,
  type Question,
} from "../domain.ts";
import { exam } from "../exam.ts";
import { scoreFormat } from "./Mark.tsx";

/** "전공 A 23 / 40점". 채점한 문항이 없으면 "전공 A 40점" */
export function Score({
  label,
  score,
  questions,
  answers,
}: {
  label: string;
  score: number;
  questions: Question[];
  answers: Answer[];
}) {
  const hasScore = questions.some(
    (question) => findAnswer(answers, question)?.gradingResults,
  );
  const points = questions.reduce((sum, question) => sum + question.points, 0);
  return (
    <>
      <span className="score-label">{label}</span>
      <strong className="score-value">
        {hasScore ? scoreFormat.format(score) : ""}
      </strong>
      <span className="score-points">
        {hasScore ? `/ ${points}점` : `${points}점`}
      </span>
    </>
  );
}

export function TotalScore({
  answers,
  hasStarted,
}: {
  answers: Answer[];
  hasStarted: boolean;
}) {
  const isComplete = exam.questions.every(
    (question) => findAnswer(answers, question)?.gradingResults,
  );
  return (
    <Score
      label={hasStarted && !isComplete ? "지금까지" : "총점"}
      score={papers.reduce(
        (sum, paper) => sum + calculatePaperScore(exam, answers, paper),
        0,
      )}
      questions={exam.questions}
      answers={answers}
    />
  );
}
