import type { Exam } from "./domain.ts";
import data from "./exams/2027-informatics-computer.json";

export const exam = data as Exam;

for (const { paper, number, points, rubric } of exam.questions) {
  const total = rubric.reduce((sum, criterion) => sum + criterion.points, 0);
  if (total !== points) {
    throw new Error(
      `전공 ${paper} ${number}번의 부분점수 합계는 ${points}점이어야 합니다.`,
    );
  }
}
