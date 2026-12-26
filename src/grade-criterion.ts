import type { Answer, CriterionGradingResult, Question } from "./domain.ts";
import { renderForModel } from "./drawing.ts";
import type { Grader } from "./grader.ts";
import { drawingPrompt, instructions, loadPrompt } from "./prompt.ts";

export async function gradeCriterion(
  grader: Grader,
  question: Question,
  criterionNumber: number,
  { text, drawing }: Answer,
): Promise<CriterionGradingResult> {
  if (question.rubric[criterionNumber - 1].isDrawing && drawing) {
    const isCorrect = await grader.grade({
      kind: "drawing",
      image: renderForModel(drawing),
      ...(await drawingPrompt(question, criterionNumber)),
    });
    return isCorrect
      ? { isCorrect }
      : { isCorrect, reason: "그림이 기준과 달라요." };
  }
  if (!text.trim())
    return { isCorrect: false, reason: "글로 쓴 답안이 없어요." };
  const prompt = await loadPrompt(question, criterionNumber);
  const isCorrect = await grader.grade({
    kind: "text",
    instruction: instructions[prompt.answerType],
    question: prompt.question.replace("{text}", () => text),
  });
  return isCorrect
    ? { isCorrect }
    : { isCorrect, reason: "답안이 기준과 달라요." };
}
