import type { Question } from './domain.ts'

export type Section = Question['paper']
export const sections = ['A', 'B'] as const

export const problemUrl = 'https://cdn.kice.re.kr/27middle-im/index.html'
export const answerSheetUrl = 'https://www.pen.go.kr/upload/main/na/bbs_2342/ntt_1184394/doc_9c28v1194=dfva3=40va7=9bvd0=35d4vedd7v28f7_v1290.pdf#page=34'

export const answerSheets = {
  A: { period: 2, shortCount: 4, firstPageCount: 7 },
  B: { period: 3, shortCount: 2, firstPageCount: 6 },
}
