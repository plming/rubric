import { useEffect, useLayoutEffect, useState } from 'react'
import { answerSheets, isBlank, papers } from '../answer-sheet.ts'
import { findAnswer, type Answer, type Question } from '../domain.ts'
import { readPosition, savePosition } from '../draft.ts'
import { exam } from '../exam.ts'
import { QuestionRow } from './QuestionRow.tsx'
import { Sheet } from './Sheet.tsx'

/** 전공 A와 B를 고르는 버튼과 답안지 */
export function AnswerArea({ answers, draftMessage, isModelAvailable, canGrade, isGrading, onEdit, onGrade }: {
  answers: Answer[]
  draftMessage: string
  isModelAvailable: boolean
  canGrade: boolean
  isGrading: boolean
  onEdit: (answer: Answer) => void
  onGrade: (question: Question) => void
}) {
  const [activePaper, setActivePaper] = useState<Question['paper']>('A')
  /** 화면을 옮겨 보여 줄 답안지나 답안 칸 */
  const [target, setTarget] = useState<{ id: string; shouldFocus: boolean }>()

  function reveal(id: string, shouldFocus: boolean) {
    const paper = id.match(/^(?:sheet|answer)-([AB])-\d+$/u)?.[1]
    if (!paper || !document.getElementById(id)) return false
    setActivePaper(paper as Question['paper'])
    setTarget({ id, shouldFocus })
    savePosition(id)
    return true
  }

  // 처음 열면 주소에 적힌 곳이나 마지막으로 보던 곳을 보여 주고, 그 뒤에는 주소의 #이 바뀔 때마다 따라간다.
  useLayoutEffect(() => {
    if (!reveal(location.hash.slice(1), false)) reveal(readPosition(), false)
  }, [])
  useEffect(() => {
    const revealHash = () => reveal(location.hash.slice(1), true)
    window.addEventListener('hashchange', revealHash)
    return () => window.removeEventListener('hashchange', revealHash)
  }, [])

  // 숨어 있던 답안지는 화면에 나타난 다음에야 그곳으로 옮겨 갈 수 있다.
  useLayoutEffect(() => {
    if (!target) return
    const element = document.getElementById(target.id)!
    if (target.shouldFocus) element.focus({ preventScroll: true })
    element.scrollIntoView({ block: 'start' })
  }, [target])

  return (
    <section className="answer-area" aria-label="답안지">
      <div className="answer-top">
        <nav className="papers" aria-label="전공 선택">
          {papers.map(paper => {
            const questions = exam.questions.filter(question => question.paper === paper)
            const writtenCount = questions.filter(question => !isBlank(findAnswer(answers, question))).length
            const progress = `${writtenCount}/${questions.length} 작성`
            return (
              <button
                key={paper}
                id={`paper-${paper}`}
                type="button"
                aria-label={`전공 ${paper}`}
                aria-description={progress}
                aria-controls={`sheets-${paper}`}
                aria-pressed={paper === activePaper}
                onClick={() => {
                  if (paper === activePaper) return
                  setActivePaper(paper)
                  const id = `sheet-${paper}-1`
                  savePosition(id)
                  history.replaceState(null, '', `#${id}`)
                }}
              >
                <span>전공 {paper}</span>
                <span className="paper-count">{progress}</span>
              </button>
            )
          })}
        </nav>
        <p>{draftMessage}</p>
      </div>
      {papers.map(paper => (
        <div key={paper} id={`sheets-${paper}`} hidden={paper !== activePaper}>
          {[1, 2].map(page => (
            <Sheet key={page} paper={paper} page={page}>
              {exam.questions
                .filter(question => question.paper === paper
                  && (question.number <= answerSheets[paper].firstPageCount ? 1 : 2) === page)
                .map(question => (
                  <QuestionRow
                    key={question.number}
                    question={question}
                    answer={findAnswer(answers, question)}
                    isModelAvailable={isModelAvailable}
                    canGrade={canGrade}
                    isGrading={isGrading}
                    onEdit={onEdit}
                    onGrade={onGrade}
                  />
                ))}
            </Sheet>
          ))}
        </div>
      ))}
    </section>
  )
}
