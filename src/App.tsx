import { useEffect, useState } from 'react'
import { isBlank } from './answer-sheet.ts'
import { AnswerArea } from './components/AnswerArea.tsx'
import { GradingActions } from './components/GradingActions.tsx'
import { Scorecard } from './components/Scorecard.tsx'
import { findAnswer, upsertAnswer, type Answer, type CriterionGradingResult, type Question } from './domain.ts'
import { readAnswers, saveAnswers } from './draft.ts'
import { gradeCriterion } from './grade-criterion.ts'
import { GraderStoppedError, loadGrader, type Grader } from './grader.ts'
import { isModelStored } from './model-storage.ts'
import { delayGrading, waitForScrollEnd } from './scroll.ts'

/** unavailable은 아직 확인하지 못했거나 이 브라우저에서 쓸 수 없는 상태다. */
export type Model =
  | { status: 'unavailable' | 'notStored' | 'stored' }
  | { status: 'preparing'; controller: AbortController }
  | { status: 'ready'; grader: Grader }

let savedAnswers: Answer[] = []
let savedDraftMessage = '이 브라우저에 자동 저장'
try {
  savedAnswers = readAnswers()
} catch {
  savedDraftMessage = '저장된 답안을 불러올 수 없습니다.'
}

export function App() {
  const [answers, setAnswers] = useState(savedAnswers)
  const [draftMessage, setDraftMessage] = useState(savedDraftMessage)

  const [model, setModel] = useState<Model>({ status: 'unavailable' })
  const [modelMessage, setModelMessage] = useState('AI 채점을 쓸 수 있는지 확인하는 중입니다.')
  /** 내려받은 비율(%). 아직 모르면 없다. */
  const [downloadPercent, setDownloadPercent] = useState<number>()

  /** 채점하는 동안에만 있다. */
  const [grading, setGrading] = useState<AbortController>()
  const [gradingMessage, setGradingMessage] = useState('')
  /** 한 번이라도 채점했는지. 채점한 답안을 고쳐 결과가 사라져도 그대로 true다. */
  const [hasStarted, setHasStarted] = useState(savedAnswers.some(answer => answer.gradingResults))

  function changeAnswers(next: Answer[]) {
    setAnswers(next)
    try {
      saveAnswers(next)
      setDraftMessage('이 브라우저에 자동 저장')
    } catch {
      setDraftMessage('답안을 자동 저장할 수 없습니다.')
    }
  }

  function editAnswer(answer: Answer) {
    changeAnswers(upsertAnswer(answers, answer))
    setGradingMessage(hasStarted ? '수정된 문항은 다시 채점할 수 있습니다.' : '')
  }

  async function checkModel() {
    // 실행 엔진의 JSPI 빌드가 쓰는 기능
    const hasJspi = 'Suspending' in WebAssembly
    if (!hasJspi || !await navigator.gpu?.requestAdapter().catch(() => null)) {
      setModelMessage('이 브라우저에서는 AI 채점을 쓸 수 없습니다. 최신 크롬이나 사파리에서 열어 주세요.')
      return
    }
    try {
      if (await isModelStored()) {
        await loadModel(true)
      } else {
        setModel({ status: 'notStored' })
        setModelMessage('AI 모델은 와이파이에서 받는 것을 권합니다.')
      }
    } catch {
      setModel({ status: 'notStored' })
      setModelMessage('저장된 모델 파일을 확인할 수 없습니다.')
    }
  }

  async function loadModel(isStored: boolean) {
    const controller = new AbortController()
    setModel({ status: 'preparing', controller })
    setModelMessage(isStored
      ? '저장된 AI 모델을 불러오는 중입니다.'
      : 'AI 모델을 내려받는 중입니다. 처음 한 번만 받으면 됩니다.')
    setDownloadPercent(undefined)
    setGradingMessage('')
    try {
      // 1%가 바뀔 때만 화면을 다시 그리도록 소수점 아래는 버린다.
      const grader = await loadGrader(controller.signal, percent => setDownloadPercent(Math.floor(percent)))
      setModel({ status: 'ready', grader })
      setModelMessage('AI 채점 준비가 끝났습니다.')
    } catch {
      const isStoredNow = await isModelStored().catch(() => false)
      setModel({ status: isStoredNow ? 'stored' : 'notStored' })
      if (controller.signal.aborted) setModelMessage('모델 준비를 중단했습니다.')
      else if (isStoredNow) setModelMessage('모델을 불러오지 못했습니다. 페이지를 새로고침한 뒤 다시 시도해 주세요.')
      else setModelMessage('모델을 내려받지 못했습니다. 인터넷 연결과 저장 공간을 확인한 뒤 다시 시도해 주세요.')
    }
  }

  async function gradeQuestions(questions: Question[]) {
    if (grading || model.status !== 'ready') return
    const controller = new AbortController()
    setGrading(controller)
    setHasStarted(true)
    if (questions.some(question => !isBlank(findAnswer(answers, question)))) {
      // 채점 버튼을 누르고 바로 스크롤할 수 있게 첫 채점을 조금 늦춘다.
      delayGrading(600)
    }
    // answers는 버튼을 누른 때의 값에 머무르므로, 채점하며 바뀐 답안은 여기에 모은다.
    let gradedAnswers = answers
    try {
      for (const question of questions) {
        if (controller.signal.aborted) break
        const { paper, number, rubric } = question
        const answer = findAnswer(answers, question) ?? { paper, number, text: '' }
        const gradingResults: CriterionGradingResult[] = []
        if (isBlank(answer)) {
          gradingResults.push(...rubric.map(() => ({ isCorrect: false as const, reason: '답안을 작성하지 않았습니다.' })))
        }
        while (gradingResults.length < rubric.length) {
          const criterionNumber = gradingResults.length + 1
          setGradingMessage(`전공 ${paper} ${number}번 · 기준 ${criterionNumber}/${rubric.length} 채점 중`)
          await waitForScrollEnd()
          if (controller.signal.aborted) break
          gradingResults.push(await gradeCriterion(model.grader, question, criterionNumber, answer))
        }
        if (gradingResults.length < rubric.length) break
        gradedAnswers = upsertAnswer(gradedAnswers, { ...answer, gradingResults })
        changeAnswers(gradedAnswers)
      }
      setGradingMessage(controller.signal.aborted ? '채점을 중단했습니다.' : '채점을 완료했습니다.')
    } catch (error) {
      if (!(error instanceof GraderStoppedError)) throw error
      setModel({ status: 'stored' })
      setModelMessage('AI 채점이 중단되었습니다. 모델을 다시 불러와 주세요.')
      setGradingMessage('')
    } finally {
      setGrading(undefined)
    }
    return gradedAnswers
  }

  useEffect(() => void checkModel(), [])

  return (
    <div className="workspace">
      <AnswerArea
        answers={answers}
        draftMessage={draftMessage}
        isModelAvailable={model.status !== 'unavailable'}
        canGrade={model.status === 'ready' && !grading}
        isGrading={Boolean(grading)}
        onEdit={editAnswer}
        onGrade={question => gradeQuestions([question])}
      />
      <aside className="sidebar" aria-label="채점">
        <Scorecard answers={answers} hasStarted={hasStarted} />
        <GradingActions
          answers={answers}
          hasStarted={hasStarted}
          modelStatus={model.status}
          modelMessage={modelMessage}
          downloadPercent={downloadPercent}
          isGrading={Boolean(grading)}
          gradingMessage={gradingMessage}
          onPrepare={() => loadModel(model.status === 'stored')}
          onGrade={gradeQuestions}
          onCancel={() => {
            if (model.status === 'preparing') model.controller.abort()
            grading?.abort()
          }}
        />
      </aside>
    </div>
  )
}
