import './style.css'
import { answerSheets, answerSheetUrl, problemUrl, sections, type Section } from './answer-sheet.ts'
import type { Question } from './domain.ts'
import { questionId, readDraft, saveDraft, type Answers, type QuestionId } from './draft.ts'
import { exam } from './exam.ts'
import { gradeCriterion, scoreDecisions, UnverifiedEvidenceError, type Decision, type Grade, type GradingModel } from './model.ts'
import { isModelCached, ModelWorkerError, prepareModel } from './webllm.ts'
import { gradeObjective, matchExactParts, objectiveFormat } from './objective.ts'
import { restoreResults, saveResults } from './results.ts'

function get<T extends HTMLElement>(id: string): T {
  const element = document.getElementById(id)
  if (!element) throw new Error(`Missing element: ${id}`)
  return element as T
}

function element<K extends keyof HTMLElementTagNameMap>(tag: K, text = '', className = '') {
  const node = document.createElement(tag)
  node.textContent = text
  node.className = className
  return node
}

const gradeButton = get<HTMLButtonElement>('grade')
const prepareButton = get<HTMLButtonElement>('prepare')
const cancelButton = get<HTMLButtonElement>('cancel')
const modelStatus = get('model-status')
const runStatus = get('run-status')
const gradeHint = get('grade-hint')
const draftStatus = get('draft-status')
const progress = get<HTMLProgressElement>('download-progress')
const answerJump = get<HTMLAnchorElement>('answer-jump')
const positionKey = `self-grading:${exam.schoolYear}:${exam.subject}:position`
let activeSection: Section = 'A'
let lastPosition = ''
let answers: Answers = {}
const { questions } = exam
let model: GradingModel | undefined
let canPrepare = false
let cachedModel = false
let preparingModel = false
let operation: AbortController | undefined
let started = false
let resultsDirty = false
let scrollQuietAt = 0
let grades = new Map<QuestionId, Grade>()
const failures = new Map<QuestionId, string>()
const fields = new Map<QuestionId, { input: HTMLTextAreaElement; result: HTMLElement; rendered?: string }>()
const format = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 4 })

try {
  answers = readDraft(localStorage)
  draftStatus.textContent = '이 브라우저에 자동 저장'
  restoreGrades()
} catch {
  draftStatus.textContent = '저장된 답안을 불러올 수 없습니다.'
}

get<HTMLAnchorElement>('problem-link').href = problemUrl
get<HTMLAnchorElement>('answer-sheet-link').href = answerSheetUrl

function restoreGrades() {
  grades = new Map()
  try {
    grades = restoreResults(localStorage, questions, answers)
  } catch {
    draftStatus.textContent = '저장된 채점 결과를 불러올 수 없습니다.'
  }
  started = grades.size > 0
}

function persistGrades() {
  try {
    saveResults(localStorage, questions, answers, grades)
    resultsDirty = false
  } catch {
    draftStatus.textContent = '채점 결과를 저장할 수 없습니다.'
  }
}

// The model worker and the browser compositor can share the same GPU.
function noteScrolling() {
  scrollQuietAt = Math.max(scrollQuietAt, performance.now() + 180)
}

async function allowDecode(signal: AbortSignal) {
  while (scrollQuietAt > performance.now()) {
    signal.throwIfAborted()
    await new Promise(resolve => setTimeout(resolve, Math.max(0, scrollQuietAt - performance.now())))
  }
  signal.throwIfAborted()
}

function isComplete(question: Question) {
  return grades.get(questionId(question))?.decisions.length === question.rubric.length
}

function showSection(section: Section) {
  activeSection = section
  for (const name of sections) {
    get(`sheets-${name}`).hidden = name !== section
    get(`section-${name}`).setAttribute('aria-pressed', String(name === section))
  }
}

function rememberPosition(id: string) {
  lastPosition = id
  answerJump.href = `#${id}`
  try {
    localStorage.setItem(positionKey, id)
  } catch {
    // Navigation still works within the current page.
  }
}

function revealPosition(id: string, focus = false) {
  const match = id.match(/^(?:paper|answer)-([AB])-\d+$/u)
  const target = match && document.getElementById(id)
  if (!match || !target) return false
  showSection(match[1] as Section)
  rememberPosition(id)
  if (focus) target.focus({ preventScroll: true })
  target.scrollIntoView({ block: 'start' })
  return true
}

function buildSheets() {
  for (const section of sections) {
    const wrapper = element('div', '', `subject subject-${section.toLowerCase()}`)
    wrapper.id = `sheets-${section}`
    const sectionButton = element('button')
    sectionButton.append(element('span', `전공 ${section}`), element('span', '', 'section-count'))
    sectionButton.setAttribute('aria-label', `전공 ${section}`)
    sectionButton.id = `section-${section}`
    sectionButton.type = 'button'
    sectionButton.setAttribute('aria-controls', wrapper.id)
    sectionButton.addEventListener('click', () => {
      if (section === activeSection) return
      showSection(section)
      rememberPosition(`paper-${section}-1`)
      history.replaceState(null, '', `#${lastPosition}`)
    })
    get('sections').append(sectionButton)
    for (const page of [1, 2]) {
      const sheet = element('section', '', `paper paper-${section.toLowerCase()}-${page}`)
      sheet.id = `paper-${section}-${page}`
      sheet.tabIndex = -1
      const heading = element('h3', '')
      heading.append(
        element('span', `${exam.schoolYear}학년도 중등학교교사 임용후보자 선정경쟁시험`),
        element('strong', '제1차 시험 답안지'),
      )
      heading.id = `heading-${section}-${page}`
      sheet.setAttribute('aria-labelledby', heading.id)
      const title = element('header', '', 'paper-title')
      title.append(element('span', `${answerSheets[section].period}교시`, 'paper-period'), heading)
      const meta = element('div', '', 'paper-meta')
      const subject = element('div', '', 'paper-field')
      subject.append(element('span', '응시 과목'), element('strong', exam.subject))
      const booklet = element('div', '', 'paper-field')
      booklet.append(element('span', `전공 ${section}`), element('strong', '전용 답안지'))
      const pageNav = element('nav', '', 'paper-pages')
      pageNav.setAttribute('aria-label', `전공 ${section} 답안지 쪽 이동`)
      pageNav.append(element('span', '쪽 번호'))
      for (const number of [1, 2]) {
        const link = element('a', String(number))
        link.href = `#paper-${section}-${number}`
        link.addEventListener('click', () => rememberPosition(`paper-${section}-${number}`))
        link.setAttribute('aria-label', `${number}쪽`)
        if (number === page) link.setAttribute('aria-current', 'page')
        pageNav.append(link)
      }
      meta.append(subject, booklet, pageNav)
      sheet.append(title, meta)
      const grid = element('div', '', 'answer-grid')
      const { shortCount, firstPageCount } = answerSheets[section]
      for (const question of questions.filter(q => q.paper === section && (q.number <= firstPageCount ? 1 : 2) === page)) {
        const { number, points } = question
        const id = questionId(question)
        const kind = number <= shortCount ? 'short' : 'written'
        const row = element('div', '', `answer-row ${kind}`)
        const label = element('label', '', 'number')
        label.htmlFor = `answer-${id}`
        label.append(element('strong', `문항 ${number}`), element('span', `(${points}점)`))
        const cell = element('div', '', 'answer-cell')
        const input = element('textarea')
        input.id = label.htmlFor
        input.rows = kind === 'short' ? 2 : 4
        input.spellcheck = false
        input.setAttribute('aria-label', `전공 ${section} ${number}번 ${kind === 'short' ? '기입형' : '서술형'} 답안`)
        input.value = answers[id] ?? ''
        const result = element('div', '', 'item-result')
        result.hidden = true
        fields.set(id, { input, result })
        input.addEventListener('focus', () => {
          rememberPosition(input.id)
          history.replaceState(null, '', `#${input.id}`)
        })
        input.addEventListener('input', () => {
          answers[id] = input.value
          const hadGrade = grades.delete(id)
          failures.delete(id)
          try {
            saveDraft(localStorage, answers)
            draftStatus.textContent = '이 브라우저에 자동 저장'
          } catch {
            draftStatus.textContent = '답안을 자동 저장할 수 없습니다.'
          }
          if (hadGrade) persistGrades()
          runStatus.textContent = started ? '수정된 문항은 다시 채점할 수 있습니다.' : ''
          render()
        })
        cell.append(input, result)
        row.append(label, cell)
        grid.append(row)
      }
      sheet.append(grid)
      wrapper.append(sheet)
    }
    get('sheets').append(wrapper)
  }
  showSection('A')
}

function totalRow(label: string, value: string) {
  const row = element('div')
  row.append(element('dt', label), element('dd', value))
  return row
}

function canGradeWithoutModel(id: QuestionId) {
  return !answers[id]?.trim() || Boolean(objectiveFormat(id))
}

function render() {
  const busy = Boolean(operation)
  const canGrade = (id: QuestionId) =>
    !busy && (Boolean(model) || canGradeWithoutModel(id))
  const entered = questions.filter(question => answers[questionId(question)]?.trim())
  const pending = questions.filter(question => !isComplete(question))
  const available = pending.filter(question => canGrade(questionId(question)))
  gradeButton.disabled = available.length === 0
  const needsModel = !model && canPrepare && pending.length > 0 && available.length === 0 && !busy
  gradeButton.hidden = needsModel
  gradeButton.textContent = started ? '남은 문항 채점' : '채점 시작'
  gradeHint.textContent = busy ? ''
    : !pending.length ? (runStatus.textContent ? '' : '채점이 완료되었습니다.')
    : !needsModel && !model && available.length < pending.length
      ? `AI 채점이 필요한 문항 ${pending.length - available.length}개`
      : !started ? '공란은 0점으로 채점합니다.' : ''
  for (const section of sections) {
    const count = entered.filter(question => question.paper === section).length
    const label = `${count}/${questions.filter(question => question.paper === section).length} 작성`
    get(`section-${section}`).querySelector('.section-count')!.textContent = label
    get(`section-${section}`).setAttribute('aria-description', label)
  }
  prepareButton.hidden = Boolean(model) || !canPrepare || preparingModel
  prepareButton.textContent = cachedModel ? '저장된 모델 불러오기' : 'AI 채점 준비 · 약 204 MB'
  prepareButton.classList.toggle('primary', needsModel)
  prepareButton.disabled = busy
  cancelButton.hidden = !busy

  const totals = get('totals')
  totals.replaceChildren()
  const scoredSections = sections.filter(section => questions.some(q => q.paper === section && grades.has(questionId(q))))
  for (const section of ['all', ...(scoredSections.length > 1 ? scoredSections : [])] as const) {
    const items = questions.filter(q => section === 'all' || q.paper === section)
    let scoredPoints = 0
    let score = 0
    for (const question of items) {
      const grade = grades.get(questionId(question))
      if (!grade) continue
      score += grade.score
      for (const decision of grade.decisions) {
        scoredPoints += question.rubric[decision.criterion - 1].points
      }
    }
    if (scoredPoints) {
      const row = totalRow(section === 'all' ? '채점 소계' : `전공 ${section}`, section === 'all'
        ? `채점한 ${format.format(scoredPoints)}점 중 ${format.format(score)}점`
        : `${format.format(score)} / ${format.format(scoredPoints)}점`)
      if (section === 'all') row.classList.add('total-score')
      totals.append(row)
    }
  }
  if (started) {
    const remaining = pending
    const pendingPoints = remaining.reduce((sum, question) => {
      const decided = grades.get(questionId(question))?.decisions ?? []
      return sum + question.rubric.reduce((subtotal, criterion, index) =>
        subtotal + (decided.some(decision => decision.criterion === index + 1) ? 0 : criterion.points), 0)
    }, 0)
    const blanks = questions.filter(question => !answers[questionId(question)]?.trim()).length
    const row = totalRow('채점이 남은 문항', `${remaining.length}문항 · ${format.format(pendingPoints)}점`)
    if (remaining.length) {
      const link = element('a', row.lastElementChild!.textContent ?? '')
      link.href = `#answer-${questionId(remaining[0])}`
      link.setAttribute('aria-label', `${link.textContent} · 첫 문항으로 이동`)
      row.lastElementChild!.replaceChildren(link)
    }
    totals.append(row, totalRow('미작성 문항', `${blanks}문항`))
  }

  for (const question of questions) {
    const id = questionId(question)
    const field = fields.get(id)!
    const { input, result } = field
    input.readOnly = busy
    const grade = grades.get(id)
    const blank = !answers[id]?.trim()
    result.hidden = !started || (blank && !grade)
    const failure = failures.get(id)
    const rendered = JSON.stringify([started, grade, failure, Boolean(answers[id]?.trim())])
    if (field.rendered === rendered) {
      const retry = result.querySelector('button')
      if (retry) retry.disabled = !canGrade(id)
      for (const button of result.querySelectorAll<HTMLButtonElement>('.criterion-review button')) {
        button.disabled = busy
      }
      continue
    }
    field.rendered = rendered
    const wasOpen = result.querySelector<HTMLDetailsElement>('.graded-details')?.open ?? false
    const reviewWasOpen = result.querySelector<HTMLDetailsElement>('.review-details')?.open ?? false
    result.replaceChildren()
    if (!started) continue
    if (grade) {
      if (blank) {
        result.append(element('span', `0 / ${format.format(question.points)}점 · 미작성`))
        continue
      }
      const details = element('details', '', 'graded-details')
      details.open = wasOpen
      const checked = grade.decisions.reduce((sum, decision) => sum + question.rubric[decision.criterion - 1].points, 0)
      details.append(element('summary', `${format.format(grade.score)} / ${format.format(checked)}점 · 채점 근거`))
      const list = element('ul')
      for (const decision of grade.decisions) {
        const evidence = decision.evidence ? ` · 답안 인용 “${decision.evidence}”` : ''
        const verdict = `${decision.met ? '정답' : '오답'}${decision.source === 'manual' ? ' (직접 확인)' : ''}`
        list.append(element('li', `기준 ${decision.criterion} · ${question.rubric[decision.criterion - 1].requirement} · ${verdict} · ${decision.reason}${evidence}`))
      }
      details.append(list)
      result.append(details)
    }
    if (answers[id]?.trim() && !isComplete(question)) {
      const pending = question.rubric.length - (grade?.decisions.length ?? 0)
      result.append(element('span', failure ?? `채점할 기준 ${pending}개`))
      const retry = element('button', '이 문항 채점', 'text-button')
      retry.type = 'button'
      retry.disabled = !canGrade(id)
      retry.addEventListener('click', () => void gradeQuestions([question]))
      result.append(retry)
      if (!(objectiveFormat(id))) {
        const review = element('details', '', 'review-details')
        review.open = reviewWasOpen
        review.append(element('summary', '남은 기준 직접 채점'))
        for (const [index, criterion] of question.rubric.entries()) {
          if (grade?.decisions.some(choice => choice.criterion === index + 1)) continue
          const entry = element('div', '', 'criterion-review')
          entry.append(element('p', `기준 ${index + 1} · ${criterion.requirement} (${format.format(criterion.points)}점)`))
          for (const met of [true, false]) {
            const button = element('button', met ? '정답' : '오답')
            button.type = 'button'
            button.disabled = busy
            button.setAttribute('aria-label', `기준 ${index + 1} ${button.textContent}`)
            button.addEventListener('click', () => {
              if (operation) return
              const decisions = grades.get(id)?.decisions ?? []
              if (decisions.some(choice => choice.criterion === index + 1)) return
              const decision: Decision = {
                criterion: index + 1, met, source: 'manual', evidence: '', reason: '작성자가 기준과 답안을 비교했습니다.',
              }
              grades.set(id, scoreDecisions(question, [...decisions, decision].sort((a, b) => a.criterion - b.criterion)))
              if (isComplete(question)) failures.delete(id)
              if (questions.every(isComplete)) {
                runStatus.textContent = '채점을 완료했습니다.'
              }
              persistGrades()
              render()
            })
            entry.append(button)
          }
          review.append(entry)
        }
        result.append(review)
      }
    }
  }
}

async function checkModel() {
  if (!isSecureContext) {
    modelStatus.textContent = 'AI 채점은 HTTPS 또는 localhost에서 사용할 수 있습니다.'
    return
  }
  if (!navigator.gpu) {
    modelStatus.textContent = '이 브라우저에서 WebGPU를 사용할 수 없습니다.'
    return
  }
  try {
    canPrepare = Boolean(await navigator.gpu.requestAdapter())
  } catch {
    modelStatus.textContent = 'WebGPU 상태를 확인할 수 없습니다.'
    return
  }
  if (!canPrepare) {
    modelStatus.textContent = '이 기기에서 사용할 수 있는 WebGPU 어댑터가 없습니다.'
    return
  }
  try {
    cachedModel = await isModelCached()
    modelStatus.textContent = cachedModel
      ? 'LFM2.5-350M 모델 파일이 브라우저에 저장되어 있습니다.'
      : ''
  } catch {
    modelStatus.textContent = '저장된 모델 파일을 확인할 수 없습니다.'
  }
  render()
  if (cachedModel) await loadModel()
}

async function gradeQuestions(selected: Question[]) {
  const loadedModel = model
  const targets = selected.filter(question => loadedModel || canGradeWithoutModel(questionId(question)))
  if (operation || !targets.length) return
  const controller = new AbortController()
  operation = controller
  if (targets.some(question => !canGradeWithoutModel(questionId(question)))) {
    // Let a reader start moving the page before submitting the first GPU prefill.
    scrollQuietAt = Math.max(scrollQuietAt, performance.now() + 600)
  }
  started = true
  render()
  try {
    for (const [index, question] of targets.entries()) {
      if (controller.signal.aborted) break
      const id = questionId(question)
      runStatus.textContent = `전공 ${question.paper} ${question.number}번 채점 중 · ${index + 1}/${targets.length}`
      try {
        const format = objectiveFormat(id)
        const answer = answers[id] ?? ''
        failures.delete(id)
        if (!answer.trim()) {
          grades.set(id, scoreDecisions(question, question.rubric.map((_, index) => ({
            criterion: index + 1, met: false, evidence: '', reason: '답안을 작성하지 않았습니다.',
          }))))
          resultsDirty = true
        } else if (format) {
          grades.set(id, gradeObjective(format, question, answer))
          resultsDirty = true
        } else if (loadedModel) {
          const known = new Map(grades.get(id)?.decisions.map(decision => [decision.criterion, decision]))
          for (const decision of matchExactParts(id, answer)) known.set(decision.criterion, decision)
          if (known.size) {
            grades.set(id, scoreDecisions(question, [...known.values()].sort((a, b) => a.criterion - b.criterion)))
            resultsDirty = true
          }
          for (let criterion = 1; criterion <= question.rubric.length; criterion++) {
            if (known.has(criterion)) continue
            controller.signal.throwIfAborted()
            runStatus.textContent = `전공 ${question.paper} ${question.number}번 · 기준 ${criterion}/${question.rubric.length} 채점 중`
            try {
              const decision = await gradeCriterion(loadedModel, question, criterion, answer, controller.signal)
              known.set(criterion, decision)
              grades.set(id, scoreDecisions(question, [...known.values()].sort((a, b) => a.criterion - b.criterion)))
              resultsDirty = true
            } catch (error) {
              if (controller.signal.aborted || error instanceof ModelWorkerError) throw error
              failures.set(id, error instanceof UnverifiedEvidenceError ? error.message : '일부 기준의 판정을 확인하지 못했습니다.')
            }
          }
        }
      } catch (error) {
        if (error instanceof ModelWorkerError) {
          model = undefined
          modelStatus.textContent = error.message
          break
        }
        if (controller.signal.aborted) break
        failures.set(id, error instanceof UnverifiedEvidenceError ? error.message : '채점 실패')
      }
      render()
    }
    runStatus.textContent = controller.signal.aborted ? '채점을 중단했습니다.'
      : failures.size ? '채점을 끝내지 못한 문항을 확인해 주세요.'
    : !model && selected.some(question => !isComplete(question)) ? '직접 비교할 수 있는 문항을 채점했습니다.'
          : '채점을 완료했습니다.'
  } finally {
    if (resultsDirty) persistGrades()
    operation = undefined
    render()
  }
}

async function loadModel() {
  if (model || operation || !canPrepare) return
  const controller = new AbortController()
  operation = controller
  preparingModel = true
  modelStatus.textContent = cachedModel
    ? '브라우저에 저장된 모델을 불러오는 중입니다.'
    : 'LFM2.5-350M 모델을 다운로드하고 준비하는 중입니다.'
  progress.removeAttribute('value')
  progress.hidden = false
  render()
  try {
    model = await prepareModel(controller.signal, percent => {
      progress.value = percent
    }, allowDecode)
    cachedModel = true
    modelStatus.textContent = 'LFM2.5-350M 준비 완료'
  } catch {
    cachedModel = await isModelCached().catch(() => false)
    modelStatus.textContent = controller.signal.aborted
      ? '모델 준비를 중단했습니다.' : '모델을 준비할 수 없습니다. 브라우저 상태를 확인해 주세요.'
  } finally {
    progress.hidden = true
    preparingModel = false
    operation = undefined
    render()
  }
}

prepareButton.addEventListener('click', () => void loadModel())

gradeButton.addEventListener('click', () => {
  void gradeQuestions(questions.filter(question => !isComplete(question)))
})
cancelButton.addEventListener('click', () => operation?.abort())
for (const name of ['wheel', 'touchmove', 'scroll']) {
  window.addEventListener(name, noteScrolling, { passive: true, capture: true })
}
window.addEventListener('pagehide', () => {
  if (resultsDirty) persistGrades()
})

buildSheets()
render()
let savedPosition = ''
try { savedPosition = localStorage.getItem(positionKey) ?? '' } catch { /* Storage is optional. */ }
const hashPosition = () => location.hash.slice(1)
const restorePosition = hashPosition() || savedPosition
if (!revealPosition(restorePosition) && savedPosition) {
  revealPosition(savedPosition)
  if (location.hash === '#grading-tools') get('grading-tools').scrollIntoView()
}
window.addEventListener('hashchange', () => revealPosition(hashPosition(), true))
const mobileJump = get('mobile-grade-jump')
new IntersectionObserver(([entry]) => {
  mobileJump.hidden = entry.isIntersecting
}).observe(get('grading-tools'))
void checkModel()
