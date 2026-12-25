import type { Answer, Question } from './domain.ts'
import { renderForModel } from './drawing.ts'
import type { Grader } from './grader.ts'
import { drawingPrompt, instructions, loadPrompts } from './prompt.ts'
import { splitAnswer } from './split.ts'

export type Decision = { criterion: number; met: boolean; evidence: string; reason: string }
export type Grade = { score: number; decisions: Decision[] }

export function scoreDecisions(question: Question, decisions: Decision[]): Grade {
  return { decisions, score: decisions.reduce((sum, decision) =>
    sum + (decision.met ? question.rubric[decision.criterion - 1].points : 0), 0) }
}

export async function gradeCriterion(grader: Grader, question: Question, criterion: number,
  { text, drawing }: Answer): Promise<Decision> {
  if (question.rubric[criterion - 1].isDrawing && drawing) {
    const met = await grader.grade({ kind: 'drawing', image: renderForModel(drawing), ...await drawingPrompt(question, criterion) })
    return { criterion, met, evidence: '', reason: met ? '그림이 기준과 일치한다고 판정했습니다.' : '그림이 기준과 다르다고 판정했습니다.' }
  }
  const prompts = await loadPrompts(question)
  const prompt = prompts[criterion - 1]
  // 그림으로 답한 부분점수의 답은 글에서 찾지 않는다.
  const written = prompts.filter((_, index) => !(drawing && question.rubric[index].isDrawing))
  const parts = splitAnswer(text, written)
  const part = parts ? parts[written.indexOf(prompt)] : text
  if (!part) return { criterion, met: false, evidence: '', reason: '이 기준에 해당하는 답을 찾지 못했습니다.' }
  const met = await grader.grade({
    kind: 'text',
    instruction: instructions[prompt.answerType],
    question: prompt.question.replace('{text}', () => part),
  })
  return { criterion, met, evidence: part, reason: met ? '기준과 일치한다고 판정했습니다.' : '기준과 다르다고 판정했습니다.' }
}
