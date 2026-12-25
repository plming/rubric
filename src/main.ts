import { answerSheets, sections, type Section } from './answer-sheet.ts'
import type { Question } from './domain.ts'
import { questionId, readDraft, readDrawings, saveDraft, saveDrawings, type Answers, type Drawings, type QuestionId } from './draft.ts'
import { createDrawingBoard } from './drawing.ts'
import { exam } from './exam.ts'
import { GraderStoppedError, loadGrader, type Grader } from './grader.ts'
import { createMark, markForScore } from './marks.ts'
import { modelSize } from './model-files.ts'
import { gradeCriterion, scoreDecisions, type Decision, type Grade } from './model.ts'
import { isModelStored } from './model-storage.ts'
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
const progressPercent = get('download-percent')
const totals = get('totals')
const scorecard = get('scorecard')
const dockScore = get('dock-score')
/** 화면이 넓으면 점수표가 답안지 옆에 늘 보이고, 좁으면 하단 막대에서 연다. */
const wideScreen = matchMedia('(min-width: 56.01rem)')
const positionKey = `self-grading:${exam.schoolYear}:${exam.subject}:position`
let activeSection: Section = 'A'
let lastPosition = ''
let answers: Answers = {}
let drawings: Drawings = {}
const { questions } = exam
let model: Grader | undefined
let canPrepare = false
let cachedModel = false
let preparingModel = false
let operation: AbortController | undefined
let started = false
let resultsDirty = false
let scrollQuietAt = 0
let grades = new Map<QuestionId, Grade>()
const fields = new Map<QuestionId, { label: HTMLElement; input: HTMLTextAreaElement; result: HTMLElement; board?: ReturnType<typeof createDrawingBoard>; rendered?: string }>()
let renderedTotals = ''
const format = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 4 })

try {
  answers = readDraft(localStorage)
  drawings = readDrawings(localStorage)
  draftStatus.textContent = '이 브라우저에 자동 저장'
  restoreGrades()
} catch {
  draftStatus.textContent = '저장된 답안을 불러올 수 없습니다.'
}

function restoreGrades() {
  try {
    grades = restoreResults(localStorage, questions, answers, drawings)
  } catch {
    draftStatus.textContent = '저장된 채점 결과를 불러올 수 없습니다.'
  }
  started = grades.size > 0
}

function persistGrades() {
  try {
    saveResults(localStorage, questions, answers, drawings, grades)
    resultsDirty = false
  } catch {
    draftStatus.textContent = '채점 결과를 저장할 수 없습니다.'
  }
}

// The model worker and the browser compositor can share the same GPU.
function noteScrolling() {
  scrollQuietAt = Math.max(scrollQuietAt, performance.now() + 180)
}

async function waitForScrollEnd() {
  while (scrollQuietAt > performance.now()) {
    await new Promise(resolve => setTimeout(resolve, scrollQuietAt - performance.now()))
  }
}

function questionsIn(section: Section) {
  return questions.filter(question => question.paper === section)
}

function isBlank(question: Question) {
  const id = questionId(question)
  return !answers[id]?.trim() && !drawings[id]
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

function createSectionButton(section: Section) {
  const button = element('button')
  button.append(element('span', `전공 ${section}`), element('span', '', 'section-count'))
  button.setAttribute('aria-label', `전공 ${section}`)
  button.id = `section-${section}`
  button.type = 'button'
  button.setAttribute('aria-controls', `sheets-${section}`)
  button.addEventListener('click', () => {
    if (section === activeSection) return
    showSection(section)
    rememberPosition(`paper-${section}-1`)
    history.replaceState(null, '', `#${lastPosition}`)
  })
  return button
}

function createPaper(section: Section, page: number) {
  const sheet = element('section', '', `paper paper-${section.toLowerCase()}-${page}`)
  sheet.id = `paper-${section}-${page}`
  sheet.tabIndex = -1
  const heading = element('h3')
  heading.append(
    element('span', `${exam.schoolYear}학년도 중등학교교사 임용후보자 선정경쟁시험`),
    ' ',
    element('strong', '제1차 시험 답안지'),
  )
  heading.id = `heading-${section}-${page}`
  sheet.setAttribute('aria-labelledby', heading.id)
  const title = element('header', '', 'paper-title')
  title.append(element('span', `${answerSheets[section].period}교시`, 'paper-period'), heading)
  const meta = element('div', '', 'paper-meta')
  const subject = element('div', '', 'paper-field')
  subject.append(element('span', '응시 과목'), element('strong', exam.subject))
  const booklet = element('div', '', 'paper-field paper-booklet')
  booklet.append(element('strong', `전공 ${section}`), element('span', '전용 답안지'))
  const pageNav = element('nav', '', 'paper-pages')
  pageNav.setAttribute('aria-label', `전공 ${section} 답안지 쪽 이동`)
  pageNav.append(element('span', '쪽 번호'))
  for (const number of [1, 2]) {
    const id = `paper-${section}-${number}`
    const link = element('a', String(number))
    link.href = `#${id}`
    link.addEventListener('click', () => rememberPosition(id))
    link.setAttribute('aria-label', `${number}쪽`)
    if (number === page) link.setAttribute('aria-current', 'page')
    pageNav.append(link)
  }
  meta.append(booklet, pageNav, subject)
  const grid = element('div', '', 'answer-grid')
  const { firstPageCount } = answerSheets[section]
  grid.append(...questionsIn(section)
    .filter(({ number }) => (number <= firstPageCount ? 1 : 2) === page)
    .map(createAnswerRow))
  sheet.append(title, meta, grid)
  return sheet
}

/** 답안이 바뀌면 저장하고, 그 문항의 채점 결과를 지운다. */
function updateAnswer(id: QuestionId, save: () => void) {
  const hadGrade = grades.delete(id)
  try {
    save()
    draftStatus.textContent = '이 브라우저에 자동 저장'
  } catch {
    draftStatus.textContent = '답안을 자동 저장할 수 없습니다.'
  }
  if (hadGrade) persistGrades()
  runStatus.textContent = started ? '수정된 문항은 다시 채점할 수 있습니다.' : ''
  render()
}

function createAnswerRow(question: Question) {
  const { paper, number, points } = question
  const id = questionId(question)
  const isShort = number <= answerSheets[paper].shortCount
  const row = element('div', '', isShort ? 'answer-row' : 'answer-row written')
  const label = element('label', '', 'number')
  label.htmlFor = `answer-${id}`
  label.append(element('strong', `문항 ${number}`), element('span', `(${points}점)`))
  const input = element('textarea')
  input.id = label.htmlFor
  input.rows = isShort ? 2 : 4
  input.classList.toggle('code', answerSheets[paper].codeNumbers.includes(number))
  input.spellcheck = false
  input.setAttribute('aria-label', `전공 ${paper} ${number}번 ${isShort ? '기입형' : '서술형'} 답안`)
  input.value = answers[id] ?? ''
  input.addEventListener('focus', () => {
    rememberPosition(input.id)
    history.replaceState(null, '', `#${input.id}`)
  })
  input.addEventListener('input', () => {
    answers[id] = input.value
    updateAnswer(id, () => saveDraft(localStorage, answers))
  })
  const board = question.rubric.some(criterion => criterion.isDrawing)
    ? createDrawingBoard(drawings[id] ?? [], `전공 ${paper} ${number}번 그림 답안`, strokes => {
      if (strokes.length) drawings[id] = strokes
      else delete drawings[id]
      updateAnswer(id, () => saveDrawings(localStorage, drawings))
    })
    : undefined
  const result = element('div', '', 'item-result')
  result.hidden = true
  fields.set(id, { label, input, result, board })
  const cell = element('div', '', 'answer-cell')
  cell.append(input, ...(board ? [board.element] : []))
  row.append(label, cell, result)
  return row
}

function buildSheets() {
  for (const section of sections) {
    get('sections').append(createSectionButton(section))
    const wrapper = element('div')
    wrapper.id = `sheets-${section}`
    wrapper.append(createPaper(section, 1), createPaper(section, 2))
    get('sheets').append(wrapper)
  }
  showSection('A')
}

function describeQuestion(question: Question) {
  const id = questionId(question)
  const name = `전공 ${question.paper} ${question.number}번`
  const grade = grades.get(id)
  if (grade && isComplete(question)) return `${name}, ${question.points}점 중 ${format.format(grade.score)}점`
  return `${name}, ${isBlank(question) ? '미작성' : '작성함'}`
}

function createBubble(question: Question) {
  const id = questionId(question)
  const grade = grades.get(id)
  const bubble = element('a', String(question.number), 'bubble')
  bubble.classList.toggle('filled', !isBlank(question))
  bubble.href = `#answer-${id}`
  bubble.setAttribute('aria-label', describeQuestion(question))
  if (!isBlank(question) && grade && isComplete(question)) bubble.append(createMark(markForScore(grade.score, question.points)))
  return bubble
}

function createEarnedScore(score: number, points: number, blank: boolean) {
  const earned = element('span', '', 'earned')
  earned.setAttribute('role', 'img')
  earned.setAttribute('aria-label', `${points}점 중 ${format.format(score)}점`)
  if (!blank) earned.append(createMark(markForScore(score, points)))
  earned.append(element('strong', format.format(score)))
  return earned
}

function createScore(label: string, items: Question[], className: string) {
  const graded = items.filter(question => grades.has(questionId(question)))
  const score = graded.reduce((sum, question) => sum + grades.get(questionId(question))!.score, 0)
  const points = items.reduce((sum, question) => sum + question.points, 0)
  const row = element('p', '', className)
  row.append(
    element('span', label, 'score-label'),
    element('strong', graded.length ? format.format(score) : '', 'score-value'),
    element('span', graded.length ? `/ ${points}점` : `${points}점`, 'score-points'),
  )
  return row
}

function renderTotals() {
  const pending = questions.filter(question => !isComplete(question))
  const signature = JSON.stringify([started, pending.length, questions.map(describeQuestion)])
  if (signature === renderedTotals) return
  renderedTotals = signature

  const label = started && pending.length ? '지금까지' : '총점'
  totals.replaceChildren(createScore(label, questions, 'score score-total'))
  const pendingNotice = element('p', '', 'pending-notice')
  if (started && pending.length) {
    const pendingPoints = pending
      .flatMap(question => question.rubric.slice(grades.get(questionId(question))?.decisions.length ?? 0))
      .reduce((sum, criterion) => sum + criterion.points, 0)
    const link = element('a', `${pending.length}문항 ${format.format(pendingPoints)}점은 채점 전입니다`)
    link.href = `#answer-${questionId(pending[0])}`
    pendingNotice.append(link)
  }
  for (const section of sections) {
    const items = questionsIn(section)
    const bubbles = element('div', '', 'bubbles')
    bubbles.append(...items.map(createBubble))
    totals.append(createScore(`전공 ${section}`, items, 'score'), bubbles)
  }
  totals.append(pendingNotice)
  if (started) dockScore.replaceChildren(...createScore(label, questions, '').childNodes)
  else dockScore.textContent = '점수표'
}

function createRubricList(question: Question, decisions: Decision[]) {
  const list = element('ul', '', 'rubric')
  for (const { criterion, met, evidence, reason } of decisions) {
    const { requirement, points } = question.rubric[criterion - 1]
    const row = element('li')
    const verdict = element('span', '', 'verdict')
    verdict.setAttribute('role', 'img')
    verdict.setAttribute('aria-label', met ? '정답' : '오답')
    verdict.append(createMark(met ? 'circle' : 'slash'))
    const body = element('div')
    body.append(
      element('p', requirement),
      element('p', evidence ? `답안의 “${evidence}”: ${reason}` : reason, 'reason'),
    )
    row.append(verdict, body, element('span', `${format.format(met ? points : 0)} / ${format.format(points)}점`, 'criterion-points'))
    list.append(row)
  }
  return list
}

function render() {
  const busy = Boolean(operation)
  const canGrade = Boolean(model) && !busy
  const pending = questions.filter(question => !isComplete(question))
  gradeButton.hidden = !canGrade || !pending.length
  gradeButton.textContent = started ? '남은 문항 채점' : '채점 시작'
  gradeHint.textContent = busy ? ''
    : !pending.length ? (runStatus.textContent ? '' : '채점이 완료되었습니다.')
    : model && !started ? '공란은 0점으로 채점합니다.' : ''
  for (const section of sections) {
    const items = questionsIn(section)
    const label = `${items.filter(question => !isBlank(question)).length}/${items.length} 작성`
    const button = get(`section-${section}`)
    button.querySelector('.section-count')!.textContent = label
    button.setAttribute('aria-description', label)
  }
  prepareButton.hidden = Boolean(model) || !canPrepare || preparingModel
  prepareButton.textContent = cachedModel ? '저장된 모델 불러오기' : `AI 채점 준비 · 약 ${modelSize}`
  prepareButton.classList.toggle('primary', pending.length > 0)
  prepareButton.disabled = busy
  cancelButton.hidden = !busy
  modelStatus.hidden = !pending.length

  renderTotals()

  for (const question of questions) {
    const id = questionId(question)
    const field = fields.get(id)!
    const { label, input, result, board } = field
    input.readOnly = busy
    board?.setReadOnly(busy)
    const grade = grades.get(id)
    const blank = isBlank(question)
    result.hidden = blank || (!grade && !canPrepare)
    const rendered = JSON.stringify([started, grade, blank, canPrepare])
    if (field.rendered === rendered) {
      const retry = result.querySelector('button')
      if (retry) retry.disabled = !canGrade
      continue
    }
    field.rendered = rendered
    result.replaceChildren()
    label.querySelector('.earned')?.remove()
    if (grade && isComplete(question)) label.append(createEarnedScore(grade.score, question.points, blank))
    if (grade && !blank) {
      result.append(createRubricList(question, grade.decisions))
    }
    if (!blank && !isComplete(question) && canPrepare) {
      const retry = element('button', '이 문항 채점', 'text-button')
      retry.type = 'button'
      retry.disabled = !canGrade
      retry.addEventListener('click', () => void gradeQuestions([question]))
      result.append(retry)
    }
  }
}

const withoutModelMessage = '이 브라우저에서는 AI 채점을 쓸 수 없습니다. 최신 크롬이나 사파리에서 열어 주세요.'

async function checkModel() {
  // 실행 엔진의 JSPI 빌드가 쓰는 기능
  const hasJspi = 'Suspending' in WebAssembly
  canPrepare = hasJspi && Boolean(await navigator.gpu?.requestAdapter().catch(() => null))
  if (!canPrepare) {
    modelStatus.textContent = withoutModelMessage
    return
  }
  try {
    cachedModel = await isModelStored()
    modelStatus.textContent = cachedModel ? '저장된 AI 모델이 있습니다.' : 'AI 모델은 와이파이에서 받는 것을 권합니다.'
  } catch {
    modelStatus.textContent = '저장된 모델 파일을 확인할 수 없습니다.'
  }
  render()
  if (cachedModel) await loadModel()
}

async function gradeQuestions(selected: Question[]) {
  const loadedModel = model
  if (operation || !loadedModel || !selected.length) return
  const controller = new AbortController()
  operation = controller
  if (!selected.every(isBlank)) {
    // Let a reader start moving the page before submitting the first GPU prefill.
    scrollQuietAt = Math.max(scrollQuietAt, performance.now() + 600)
  }
  started = true
  render()
  try {
    for (const [index, question] of selected.entries()) {
      if (controller.signal.aborted) break
      const id = questionId(question)
      runStatus.textContent = `전공 ${question.paper} ${question.number}번 채점 중 · ${index + 1}/${selected.length}`
      if (isBlank(question)) {
        grades.set(id, scoreDecisions(question, question.rubric.map((_, index) => ({
          criterion: index + 1, met: false, evidence: '', reason: '답안을 작성하지 않았습니다.',
        }))))
        resultsDirty = true
      } else {
        const decisions: Decision[] = [...grades.get(id)?.decisions ?? []]
        for (let criterion = decisions.length + 1; criterion <= question.rubric.length; criterion++) {
          await waitForScrollEnd()
          if (controller.signal.aborted) break
          runStatus.textContent = `전공 ${question.paper} ${question.number}번 · 기준 ${criterion}/${question.rubric.length} 채점 중`
          const answer = { paper: question.paper, number: question.number, text: answers[id] ?? '', drawing: drawings[id] }
          decisions.push(await gradeCriterion(loadedModel, question, criterion, answer))
          grades.set(id, scoreDecisions(question, decisions))
          resultsDirty = true
        }
      }
      render()
    }
    runStatus.textContent = controller.signal.aborted ? '채점을 중단했습니다.' : '채점을 완료했습니다.'
  } catch (error) {
    if (!(error instanceof GraderStoppedError)) throw error
    model = undefined
    runStatus.textContent = ''
    modelStatus.textContent = 'AI 채점이 중단되었습니다. 모델을 다시 불러와 주세요.'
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
  runStatus.textContent = ''
  modelStatus.textContent = cachedModel
    ? '저장된 AI 모델을 불러오는 중입니다.'
    : 'AI 모델을 내려받는 중입니다. 처음 한 번만 받으면 됩니다.'
  progress.removeAttribute('value')
  progress.hidden = false
  progressPercent.textContent = ''
  render()
  try {
    model = await loadGrader(controller.signal, percent => {
      progress.value = percent
      progressPercent.textContent = `${Math.floor(percent)}%`
    })
    cachedModel = true
    modelStatus.textContent = 'AI 채점 준비가 끝났습니다.'
  } catch {
    cachedModel = await isModelStored().catch(() => false)
    modelStatus.textContent = controller.signal.aborted ? '모델 준비를 중단했습니다.'
      : cachedModel ? '모델을 불러오지 못했습니다. 페이지를 새로고침한 뒤 다시 시도해 주세요.'
        : '모델을 내려받지 못했습니다. 인터넷 연결과 저장 공간을 확인한 뒤 다시 시도해 주세요.'
  } finally {
    progress.hidden = true
    progressPercent.textContent = ''
    preparingModel = false
    operation = undefined
    render()
  }
}

prepareButton.addEventListener('click', () => void loadModel())

gradeButton.addEventListener('click', () => {
  void gradeQuestions(questions.filter(question => !isComplete(question))).then(() => {
    if (!wideScreen.matches && questions.every(isComplete)) scorecard.showPopover()
  })
  totals.scrollIntoView({ block: 'nearest' })
})
totals.addEventListener('click', event => {
  if ((event.target as Element).closest('a')) scorecard.hidePopover()
})
wideScreen.addEventListener('change', () => scorecard.hidePopover())
// 점수표는 하단 막대 바로 위에 뜬다.
new ResizeObserver(([entry]) => {
  document.documentElement.style.setProperty('--dock-height', `${entry.borderBoxSize[0].blockSize}px`)
}).observe(get('grading-actions'))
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
if (!revealPosition(hashPosition())) revealPosition(savedPosition)
window.addEventListener('hashchange', () => revealPosition(hashPosition(), true))
void checkModel()
