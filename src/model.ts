import type { Answer, Question } from './domain.ts'
import { renderForModel } from './drawing.ts'
import type { Grader } from './grader.ts'
import { drawingPrompt, instructions, loadPrompt } from './prompt.ts'

export type Decision = { criterion: number; met: boolean; reason: string }
export type Grade = { score: number; decisions: Decision[] }

export function scoreDecisions(question: Question, decisions: Decision[]): Grade {
  return { decisions, score: decisions.reduce((sum, decision) =>
    sum + (decision.met ? question.rubric[decision.criterion - 1].points : 0), 0) }
}

export async function gradeCriterion(grader: Grader, question: Question, criterion: number,
  { text, drawing }: Answer): Promise<Decision> {
  if (question.rubric[criterion - 1].isDrawing && drawing) {
    const met = await grader.grade({ kind: 'drawing', image: renderForModel(drawing), ...await drawingPrompt(question, criterion) })
    return { criterion, met, reason: met ? '그림이 기준과 일치한다고 판정했습니다.' : '그림이 기준과 다르다고 판정했습니다.' }
  }
  if (!text.trim()) return { criterion, met: false, reason: '답안을 글로 작성하지 않았습니다.' }
  const prompt = await loadPrompt(question, criterion)
  const met = await grader.grade({
    kind: 'text',
    instruction: instructions[prompt.answerType],
    question: prompt.question.replace('{text}', () => text),
  })
  return { criterion, met, reason: met ? '기준과 일치한다고 판정했습니다.' : '기준과 다르다고 판정했습니다.' }
}
