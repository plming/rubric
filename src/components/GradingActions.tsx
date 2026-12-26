import { useEffect, useRef } from 'react'
import type { Model } from '../App.tsx'
import { findAnswer, type Answer, type Question } from '../domain.ts'
import { exam } from '../exam.ts'
import { modelSize } from '../model-files.ts'
import { TotalScore } from './Score.tsx'
import { wideScreen } from './Scorecard.tsx'

/** 모델 준비와 채점을 실행하는 버튼, 진행 상황. 화면이 좁으면 하단 막대가 된다. */
export function GradingActions({
  answers, hasStarted, modelStatus, modelMessage, downloadPercent, isGrading, gradingMessage, onPrepare, onGrade, onCancel,
}: {
  answers: Answer[]
  hasStarted: boolean
  modelStatus: Model['status']
  modelMessage: string
  downloadPercent: number | undefined
  isGrading: boolean
  gradingMessage: string
  onPrepare: () => void
  /** 채점이 끝나거나 멈추면 그때까지의 답안을 돌려준다. */
  onGrade: (questions: Question[]) => Promise<Answer[] | undefined>
  onCancel: () => void
}) {
  const sectionRef = useRef<HTMLElement>(null)

  // 점수표는 하단 막대 바로 위에 뜬다.
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      document.documentElement.style.setProperty('--dock-height', `${entry.borderBoxSize[0].blockSize}px`)
    })
    observer.observe(sectionRef.current!)
    return () => observer.disconnect()
  }, [])

  const pending = exam.questions.filter(question => !findAnswer(answers, question)?.gradingResults)

  async function gradePending() {
    document.getElementById('totals')!.scrollIntoView({ block: 'nearest' })
    const gradedAnswers = await onGrade(pending)
    const isComplete = gradedAnswers && exam.questions.every(question => findAnswer(gradedAnswers, question)?.gradingResults)
    if (isComplete && !wideScreen.matches) document.getElementById('scorecard')!.showPopover()
  }

  let hint = ''
  if (modelStatus === 'ready' && !hasStarted) hint = '빈칸은 0점으로 채점해요.'
  if (modelStatus !== 'preparing' && !pending.length && !gradingMessage) hint = '채점을 마쳤어요.'

  return (
    <section ref={sectionRef} className="grading-actions" aria-label="채점 실행">
      {modelStatus === 'preparing' && (
        <div className="download">
          <progress max="100" value={downloadPercent} aria-label="AI 준비 진행률" />
          <span id="download-percent" aria-hidden="true">{downloadPercent !== undefined && `${downloadPercent}%`}</span>
        </div>
      )}
      <p id="run-status" className="status" role="status">{gradingMessage}</p>
      <p id="model-status" className="status" role="status" hidden={!pending.length}>{modelMessage}</p>
      <div className="run-actions">
        <button className="score-toggle" type="button" popoverTarget="scorecard">
          <span className="dock-score">
            {hasStarted ? <TotalScore answers={answers} hasStarted={hasStarted} /> : '점수표'}
          </span>
          <svg className="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 15l7-7 7 7" /></svg>
        </button>
        {modelStatus === 'ready' && !isGrading && pending.length > 0 && (
          <button id="grade" className="primary" type="button" aria-describedby="grade-hint" onClick={gradePending}>
            {hasStarted ? '남은 문항 채점하기' : '전체 채점하기'}
          </button>
        )}
        {(modelStatus === 'stored' || modelStatus === 'notStored') && (
          <button id="prepare" className={pending.length ? 'primary' : undefined} type="button" onClick={onPrepare}>
            {modelStatus === 'stored' ? 'AI 다시 불러오기' : `AI 다운로드 · 약 ${modelSize}`}
          </button>
        )}
        {(isGrading || modelStatus === 'preparing') && (
          <button type="button" onClick={onCancel}>멈추기</button>
        )}
      </div>
      <p id="grade-hint" className="status">{hint}</p>
    </section>
  )
}
