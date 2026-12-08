export type Section = 'A' | 'B'
export type QuestionId = `${Section}-${number}`
export type Question = {
  id: QuestionId
  section: Section
  number: number
  page: 1 | 2
  kind: 'short' | 'written'
  points: number
}

export const exam = {
  year: 2027,
  subject: '정보·컴퓨터',
  problemUrl: 'https://cdn.kice.re.kr/27middle-im/index.html',
  answerSheetUrl: 'https://www.pen.go.kr/upload/main/na/bbs_2342/ntt_1184394/doc_9c28v1194=dfva3=40va7=9bvd0=35d4vedd7v28f7_v1290.pdf#page=34',
  sections: {
    A: { period: 2, count: 12, shortCount: 4, firstPageCount: 7 },
    B: { period: 3, count: 11, shortCount: 2, firstPageCount: 6 },
  },
}

export const sections = ['A', 'B'] as const
export const questions: Question[] = sections.flatMap(section => {
  const { count, shortCount, firstPageCount } = exam.sections[section]
  return Array.from({ length: count }, (_, index): Question => {
    const number = index + 1
    const short = number <= shortCount
    return {
      id: `${section}-${number}`,
      section,
      number,
      page: number <= firstPageCount ? 1 : 2,
      kind: short ? 'short' : 'written',
      points: short ? 2 : 4,
    }
  })
})
