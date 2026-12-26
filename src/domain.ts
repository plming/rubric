export type Exam = {
  schoolYear: number;
  subject: string;
  questions: Question[];
};

export type Question = {
  paper: "A" | "B";
  number: number;
  points: number;
  rubric: Criterion[];
};

export type Criterion = {
  requirement: string;
  points: number;
  /** 시험지가 그림으로 답하라고 한 기준 */
  isDrawing?: boolean;
};

/** 펜을 댄 순간부터 뗄 때까지 지나간 점. 좌표는 그림 칸의 너비를 1로 본 값이다. */
export type Stroke = [x: number, y: number][];

export type Answer = {
  paper: "A" | "B";
  number: number;
  text: string;
  drawing?: Stroke[];
  /** Question.rubric과 순서와 길이가 같다. 없으면 채점 전이다. */
  gradingResults?: CriterionGradingResult[];
};

export type CriterionGradingResult =
  { isCorrect: true } | { isCorrect: false; reason: string };

export function findAnswer(
  answers: Answer[],
  { paper, number }: Question,
): Answer | undefined {
  return answers.find(
    (answer) => answer.paper === paper && answer.number === number,
  );
}

export function calculateQuestionScore(
  question: Question,
  gradingResults: CriterionGradingResult[],
): number {
  return question.rubric
    .filter((_, index) => gradingResults[index].isCorrect)
    .reduce((score, criterion) => score + criterion.points, 0);
}

export function calculatePaperScore(
  exam: Exam,
  answers: Answer[],
  paper: "A" | "B",
): number {
  let score = 0;
  for (const question of exam.questions) {
    if (question.paper !== paper) continue;

    const answer = findAnswer(answers, question);
    if (answer?.gradingResults) {
      score += calculateQuestionScore(question, answer.gradingResults);
    }
  }
  return score;
}

export function upsertAnswer(answers: Answer[], next: Answer): Answer[] {
  const others = answers.filter(
    (answer) => answer.paper !== next.paper || answer.number !== next.number,
  );
  return [...others, next];
}
