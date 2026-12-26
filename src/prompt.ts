import type { Question } from "./domain.ts";

/** 모든 문항이 함께 쓰는 지시문. 답의 종류에 따라 하나를 고른다. */
export const instructions = {
  value: `You grade one question of an exam. The student wrote the answers to several questions in one text. First find the part that answers the given question. Then compare that part with the correct answer.
Reply {"isCorrect": true} if that part gives the correct answer, even if it is written differently. If it gives another answer, or nothing in the text answers the question, reply {"isCorrect": false}. The same value or name in another notation, unit, spacing or language is also the correct answer. When in doubt, reply {"isCorrect": false}.`,
  explanation: `You grade one question of an exam. The student wrote the answers to several questions in one text. Only the part that answers the given question matters. The other parts answer other questions, so ignore them.
Reply {"isCorrect": true} if that part has the required content, even if it is worded differently. If it says something else, or nothing in the text answers the question, reply {"isCorrect": false}.`,
};

export type Prompt = {
  /** 정해진 값을 쓰는 답이면 value, 말로 설명하는 답이면 explanation */
  answerType: keyof typeof instructions;
  /** {text} 자리에 답안 전체를 넣는다. */
  question: string;
};

export async function loadPrompt(question: Question, criterionNumber: number) {
  const { default: prompts } =
    await import("./prompts/2027-informatics-computer.json");
  return (prompts as Record<string, Prompt>)[
    `${question.paper}-${question.number}-${criterionNumber}`
  ];
}

export async function drawingPrompt(
  question: Question,
  criterionNumber: number,
) {
  const { default: prompts } =
    await import("./prompts/2027-informatics-computer-drawing.json");
  const prompt = (
    prompts as Record<string, { question: string; promptVectors: string }>
  )[`${question.paper}-${question.number}-${criterionNumber}`];
  const bytes = Uint8Array.from(atob(prompt.promptVectors), (character) =>
    character.charCodeAt(0),
  );
  return {
    question: prompt.question,
    promptVectors: new Float32Array(bytes.buffer),
  };
}
