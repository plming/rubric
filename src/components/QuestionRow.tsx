import { useEffect, useRef } from "react";
import { answerSheets, isBlank } from "../answer-sheet.ts";
import {
  calculateQuestionScore,
  type Answer,
  type CriterionGradingResult,
  type Question,
} from "../domain.ts";
import { DrawingBoard } from "./DrawingBoard.tsx";
import { Mark, scoreFormat } from "./Mark.tsx";

/** 문항 한 칸: 문항 번호와 점수, 답안, 기준별 채점 결과 */
export function QuestionRow({
  question,
  answer,
  isModelAvailable,
  canGrade,
  isGrading,
  onEdit,
  onGrade,
}: {
  question: Question;
  answer: Answer | undefined;
  isModelAvailable: boolean;
  canGrade: boolean;
  isGrading: boolean;
  onEdit: (answer: Answer) => void;
  onGrade: (question: Question) => void;
}) {
  const { paper, number, points, rubric } = question;
  const { shortCount, codeNumbers } = answerSheets[paper];
  const isShort = number <= shortCount;
  const inputId = `answer-${paper}-${number}`;
  const text = answer?.text ?? "";
  const drawing = answer?.drawing;
  const gradingResults = answer?.gradingResults;

  // 저장된 답안을 이어 쓸 수 있게 처음 커서를 글 끝에 둔다. 두지 않으면 글 앞에서 시작한다.
  const inputRef = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const input = inputRef.current!;
    input.setSelectionRange(input.value.length, input.value.length);
  }, []);

  // 답안을 고치면 gradingResults를 넘기지 않아 옛 채점 결과가 사라진다.
  return (
    <div className={isShort ? "answer-row" : "answer-row written"}>
      <label className="number" htmlFor={inputId}>
        <strong>문항 {number}</strong>
        <span>({points}점)</span>
        {gradingResults && (
          <EarnedScore
            score={calculateQuestionScore(question, gradingResults)}
            points={points}
            hasMark={!isBlank(answer)}
          />
        )}
      </label>
      <div className="answer-cell">
        <textarea
          ref={inputRef}
          id={inputId}
          className={codeNumbers.includes(number) ? "code" : undefined}
          rows={isShort ? 2 : 4}
          spellCheck={false}
          aria-label={`전공 ${paper} ${number}번 ${isShort ? "기입형" : "서술형"} 답안`}
          value={text}
          readOnly={isGrading}
          onChange={(event) =>
            onEdit({ paper, number, text: event.target.value, drawing })
          }
        />
        {rubric.some((criterion) => criterion.isDrawing) && (
          <DrawingBoard
            name={`전공 ${paper} ${number}번 그림 답안`}
            strokes={drawing ?? []}
            isReadOnly={isGrading}
            onChange={(strokes) =>
              onEdit({
                paper,
                number,
                text,
                drawing: strokes.length ? strokes : undefined,
              })
            }
          />
        )}
      </div>
      {!isBlank(answer) && (gradingResults || isModelAvailable) && (
        <div className="item-result">
          {gradingResults ? (
            <RubricList question={question} gradingResults={gradingResults} />
          ) : (
            <button
              type="button"
              className="text-button"
              aria-label={`전공 ${paper} ${number}번 채점하기`}
              disabled={!canGrade}
              onClick={() => onGrade(question)}
            >
              채점하기
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/** 문항 번호 아래에 빨간 펜으로 적는 점수 */
function EarnedScore({
  score,
  points,
  hasMark,
}: {
  score: number;
  points: number;
  hasMark: boolean;
}) {
  return (
    <span
      className="earned"
      role="img"
      aria-label={`${points}점 중 ${scoreFormat.format(score)}점`}
    >
      {hasMark && <Mark score={score} points={points} />}
      <strong>{scoreFormat.format(score)}</strong>
    </span>
  );
}

/** 부분점수 기준마다 맞았는지와 틀린 이유 */
function RubricList({
  question,
  gradingResults,
}: {
  question: Question;
  gradingResults: CriterionGradingResult[];
}) {
  return (
    <ul className="rubric">
      {question.rubric.map(({ requirement, points }, index) => {
        const result = gradingResults[index];
        const score = result.isCorrect ? points : 0;
        return (
          <li key={index} className={result.isCorrect ? undefined : "missed"}>
            <span
              className="verdict"
              role="img"
              aria-label={result.isCorrect ? "정답" : "오답"}
            >
              <Mark score={score} points={points} />
            </span>
            <p>
              {requirement}{" "}
              {!result.isCorrect && (
                <span className="reason">{result.reason}</span>
              )}
            </p>
            <span className="criterion-points">
              {scoreFormat.format(score)} / {scoreFormat.format(points)}점
            </span>
          </li>
        );
      })}
    </ul>
  );
}
