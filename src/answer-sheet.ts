import type { Answer, Question } from "./domain.ts";

export const papers = ["A", "B"] as const;

/** codeNumbers는 코드나 식을 쓰는 문항이다. */
export const answerSheets: Record<
  Question["paper"],
  {
    period: number;
    shortCount: number;
    firstPageCount: number;
    codeNumbers: number[];
  }
> = {
  A: {
    period: 2,
    shortCount: 4,
    firstPageCount: 7,
    codeNumbers: [2, 3, 10, 11],
  },
  B: { period: 3, shortCount: 2, firstPageCount: 6, codeNumbers: [3] },
};

export function isBlank(answer: Answer | undefined) {
  return !answer?.text.trim() && !answer?.drawing;
}
