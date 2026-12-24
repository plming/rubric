import type { Question } from './domain.ts'

export type Section = Question['paper']
export const sections = ['A', 'B'] as const

export const answerSheets = {
  A: { period: 2, shortCount: 4, firstPageCount: 7 },
  B: { period: 3, shortCount: 2, firstPageCount: 6 },
}
