import { answerSheets, isBlank, papers } from '../answer-sheet.ts'
import { findAnswer, type Answer, type Question } from '../domain.ts'
import { exam } from '../exam.ts'
import { QuestionRow } from './QuestionRow.tsx'
import { Sheet } from './Sheet.tsx'

/** 전공 A와 B를 고르는 버튼과 답안지 */
export function AnswerArea({ answers, activePaper, draftMessage, isModelAvailable, canGrade, isGrading, onShowPaper, onEdit, onGrade }: {
  answers: Answer[]
  activePaper: Question['paper']
  draftMessage: string
  isModelAvailable: boolean
  canGrade: boolean
  isGrading: boolean
  onShowPaper: (paper: Question['paper']) => void
  onEdit: (answer: Answer) => void
  onGrade: (question: Question) => void
}) {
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
                onClick={() => onShowPaper(paper)}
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
