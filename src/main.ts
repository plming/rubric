import { answerSheets, papers } from './answer-sheet.ts'
import { calculatePaperScore, calculateQuestionScore, findAnswer, upsertAnswer, type Answer, type CriterionGradingResult, type Question } from './domain.ts'
import { readAnswers, saveAnswers } from './draft.ts'
import { createDrawingBoard } from './drawing.ts'
import { exam } from './exam.ts'
import { gradeCriterion } from './grade-criterion.ts'
import { GraderStoppedError, loadGrader, type Grader } from './grader.ts'
import { createMark, markForScore } from './marks.ts'
import { modelSize } from './model-files.ts'
import { isModelStored } from './model-storage.ts'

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
let activePaper: Question['paper'] = 'A'
let lastPosition = ''
let answers: Answer[] = []
const { questions } = exam
/** unavailable은 아직 확인하지 못했거나 이 브라우저에서 쓸 수 없는 상태다. */
let model:
  | { status: 'unavailable' | 'notStored' | 'stored' }
  | { status: 'preparing'; controller: AbortController }
  | { status: 'ready'; grader: Grader } = { status: 'unavailable' }
/** 채점하는 동안에만 있다. */
let grading: AbortController | undefined
let started = false
let scrollQuietAt = 0
const fields = new Map<Question, { label: HTMLElement; input: HTMLTextAreaElement; board?: ReturnType<typeof createDrawingBoard>; result: HTMLElement; retry: HTMLButtonElement }>()
const format = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 4 })

try {
  answers = readAnswers()
  started = answers.some(answer => answer.gradingResults)
  draftStatus.textContent = '이 브라우저에 자동 저장'
} catch {
  draftStatus.textContent = '저장된 답안을 불러올 수 없습니다.'
}

function persistAnswers() {
  try {
    saveAnswers(answers)
    draftStatus.textContent = '이 브라우저에 자동 저장'
  } catch {
    draftStatus.textContent = '답안을 자동 저장할 수 없습니다.'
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

function questionsIn(paper: Question['paper']) {
  return questions.filter(question => question.paper === paper)
}

function isBlank(question: Question) {
  const answer = findAnswer(answers, question)
  return !answer?.text.trim() && !answer?.drawing
}

function isGraded(question: Question) {
  return Boolean(findAnswer(answers, question)?.gradingResults)
}

function showPaper(paper: Question['paper']) {
  activePaper = paper
  for (const name of papers) {
    get(`sheets-${name}`).hidden = name !== paper
    get(`paper-${name}`).setAttribute('aria-pressed', String(name === paper))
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
  const match = id.match(/^(?:sheet|answer)-([AB])-\d+$/u)
  const target = match && document.getElementById(id)
  if (!match || !target) return false
  showPaper(match[1] as Question['paper'])
  rememberPosition(id)
  if (focus) target.focus({ preventScroll: true })
  target.scrollIntoView({ block: 'start' })
  return true
}

function createPaperButton(paper: Question['paper']) {
  const button = element('button')
  button.append(element('span', `전공 ${paper}`), element('span', '', 'paper-count'))
  button.setAttribute('aria-label', `전공 ${paper}`)
  button.id = `paper-${paper}`
  button.type = 'button'
  button.setAttribute('aria-controls', `sheets-${paper}`)
  button.addEventListener('click', () => {
    if (paper === activePaper) return
    showPaper(paper)
    rememberPosition(`sheet-${paper}-1`)
    history.replaceState(null, '', `#${lastPosition}`)
  })
  return button
}

function createSheet(paper: Question['paper'], page: number) {
  const sheet = element('section', '', `sheet sheet-${paper.toLowerCase()}-${page}`)
  sheet.id = `sheet-${paper}-${page}`
  sheet.tabIndex = -1
  const heading = element('h3')
  heading.append(
    element('span', `${exam.schoolYear}학년도 중등학교교사 임용후보자 선정경쟁시험`),
    ' ',
    element('strong', '제1차 시험 답안지'),
  )
  heading.id = `heading-${paper}-${page}`
  sheet.setAttribute('aria-labelledby', heading.id)
  const title = element('header', '', 'sheet-title')
  title.append(element('span', `${answerSheets[paper].period}교시`, 'sheet-period'), heading)
  const meta = element('div', '', 'sheet-meta')
  const subject = element('div', '', 'sheet-field')
  subject.append(element('span', '응시 과목'), element('strong', exam.subject))
  const booklet = element('div', '', 'sheet-field sheet-booklet')
  booklet.append(element('strong', `전공 ${paper}`), element('span', '전용 답안지'))
  const pageNav = element('nav', '', 'sheet-pages')
  pageNav.setAttribute('aria-label', `전공 ${paper} 답안지 쪽 이동`)
  pageNav.append(element('span', '쪽 번호'))
  for (const number of [1, 2]) {
    const id = `sheet-${paper}-${number}`
    const link = element('a', String(number))
    link.href = `#${id}`
    link.addEventListener('click', () => rememberPosition(id))
    link.setAttribute('aria-label', `${number}쪽`)
    if (number === page) link.setAttribute('aria-current', 'page')
    pageNav.append(link)
  }
  meta.append(booklet, pageNav, subject)
  const grid = element('div', '', 'answer-grid')
  const { firstPageCount } = answerSheets[paper]
  grid.append(...questionsIn(paper)
    .filter(({ number }) => (number <= firstPageCount ? 1 : 2) === page)
    .map(createAnswerRow))
  sheet.append(title, meta, grid)
  return sheet
}

function updateAnswer(question: Question, next: Answer) {
  answers = upsertAnswer(answers, next)
  persistAnswers()
  if (!next.gradingResults) runStatus.textContent = started ? '수정된 문항은 다시 채점할 수 있습니다.' : ''
  renderGradingResults(question)
  renderTotals()
  render()
}

function createAnswerRow(question: Question) {
  const { paper, number, points } = question
  const answer = findAnswer(answers, question)
  const isShort = number <= answerSheets[paper].shortCount
  const row = element('div', '', isShort ? 'answer-row' : 'answer-row written')
  const label = element('label', '', 'number')
  label.htmlFor = `answer-${paper}-${number}`
  label.append(element('strong', `문항 ${number}`), element('span', `(${points}점)`))
  const input = element('textarea')
  input.id = label.htmlFor
  input.rows = isShort ? 2 : 4
  input.classList.toggle('code', answerSheets[paper].codeNumbers.includes(number))
  input.spellcheck = false
  input.setAttribute('aria-label', `전공 ${paper} ${number}번 ${isShort ? '기입형' : '서술형'} 답안`)
  input.value = answer?.text ?? ''
  input.addEventListener('focus', () => {
    rememberPosition(input.id)
    history.replaceState(null, '', `#${input.id}`)
  })
  input.addEventListener('input', () => {
    updateAnswer(question, { paper, number, text: input.value, drawing: findAnswer(answers, question)?.drawing })
  })
  const board = question.rubric.some(criterion => criterion.isDrawing)
    ? createDrawingBoard(answer?.drawing ?? [], `전공 ${paper} ${number}번 그림 답안`, strokes => {
      updateAnswer(question, { paper, number, text: input.value, drawing: strokes.length ? strokes : undefined })
    })
    : undefined
  const result = element('div', '', 'item-result')
  const retry = element('button', '이 문항 채점', 'text-button')
  retry.type = 'button'
  retry.addEventListener('click', () => void gradeQuestions([question]))
  result.append(retry)
  fields.set(question, { label, input, board, result, retry })
  const cell = element('div', '', 'answer-cell')
  cell.append(input, ...(board ? [board.element] : []))
  row.append(label, cell, result)
  return row
}

function buildSheets() {
  for (const paper of papers) {
    get('papers').append(createPaperButton(paper))
    const wrapper = element('div')
    wrapper.id = `sheets-${paper}`
    wrapper.append(createSheet(paper, 1), createSheet(paper, 2))
    get('sheets').append(wrapper)
  }
  showPaper('A')
}

function describeQuestion(question: Question) {
  const name = `전공 ${question.paper} ${question.number}번`
  const gradingResults = findAnswer(answers, question)?.gradingResults
  if (gradingResults) return `${name}, ${question.points}점 중 ${format.format(calculateQuestionScore(question, gradingResults))}점`
  return `${name}, ${isBlank(question) ? '미작성' : '작성함'}`
}

function createBubble(question: Question) {
  const gradingResults = findAnswer(answers, question)?.gradingResults
  const bubble = element('a', String(question.number), 'bubble')
  bubble.classList.toggle('filled', !isBlank(question))
  bubble.href = `#answer-${question.paper}-${question.number}`
  bubble.setAttribute('aria-label', describeQuestion(question))
  if (!isBlank(question) && gradingResults) {
    bubble.append(createMark(markForScore(calculateQuestionScore(question, gradingResults), question.points)))
  }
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

function createScore(label: string, items: Question[], score: number, className: string) {
  const hasScore = items.some(isGraded)
  const points = items.reduce((sum, question) => sum + question.points, 0)
  const row = element('p', '', className)
  row.append(
    element('span', label, 'score-label'),
    element('strong', hasScore ? format.format(score) : '', 'score-value'),
    element('span', hasScore ? `/ ${points}점` : `${points}점`, 'score-points'),
  )
  return row
}

function renderTotals() {
  const pending = questions.filter(question => !isGraded(question))
  const label = started && pending.length ? '지금까지' : '총점'
  const totalScore = papers.reduce((sum, paper) => sum + calculatePaperScore(exam, answers, paper), 0)
  totals.replaceChildren(createScore(label, questions, totalScore, 'score score-total'))
  const pendingNotice = element('p', '', 'pending-notice')
  if (started && pending.length) {
    const pendingPoints = pending.reduce((sum, question) => sum + question.points, 0)
    const link = element('a', `${pending.length}문항 ${pendingPoints}점은 채점 전입니다`)
    link.href = `#answer-${pending[0].paper}-${pending[0].number}`
    pendingNotice.append(link)
  }
  for (const paper of papers) {
    const items = questionsIn(paper)
    const bubbles = element('div', '', 'bubbles')
    bubbles.append(...items.map(createBubble))
    totals.append(createScore(`전공 ${paper}`, items, calculatePaperScore(exam, answers, paper), 'score'), bubbles)
  }
  totals.append(pendingNotice)
  if (started) dockScore.replaceChildren(...createScore(label, questions, totalScore, '').childNodes)
  else dockScore.textContent = '점수표'
}

function createRubricList(question: Question, gradingResults: CriterionGradingResult[]) {
  const list = element('ul', '', 'rubric')
  for (const [index, { requirement, points }] of question.rubric.entries()) {
    const result = gradingResults[index]
    const row = element('li')
    const verdict = element('span', '', 'verdict')
    verdict.setAttribute('role', 'img')
    verdict.setAttribute('aria-label', result.isCorrect ? '정답' : '오답')
    verdict.append(createMark(result.isCorrect ? 'circle' : 'slash'))
    const body = element('div')
    body.append(element('p', requirement))
    if (!result.isCorrect) body.append(element('p', result.reason, 'reason'))
    row.append(verdict, body, element('span', `${format.format(result.isCorrect ? points : 0)} / ${format.format(points)}점`, 'criterion-points'))
    list.append(row)
  }
  return list
}

/** 문항 하나의 점수와 기준별 결과를 다시 그린다. */
function renderGradingResults(question: Question) {
  const { label, result } = fields.get(question)!
  const gradingResults = findAnswer(answers, question)?.gradingResults
  const blank = isBlank(question)
  label.querySelector('.earned')?.remove()
  result.querySelector('.rubric')?.remove()
  if (!gradingResults) return
  label.append(createEarnedScore(calculateQuestionScore(question, gradingResults), question.points, blank))
  if (!blank) result.prepend(createRubricList(question, gradingResults))
}

/** 버튼과 안내 문구, 입력 칸의 잠금을 지금 상태에 맞춘다. */
function render() {
  const pending = questions.filter(question => !isGraded(question))
  const canGrade = model.status === 'ready' && !grading
  gradeButton.hidden = !canGrade || !pending.length
  gradeButton.textContent = started ? '남은 문항 채점' : '채점 시작'
  gradeHint.textContent = ''
  if (model.status === 'ready' && !started) gradeHint.textContent = '공란은 0점으로 채점합니다.'
  if (model.status !== 'preparing' && !pending.length && !runStatus.textContent) gradeHint.textContent = '채점이 완료되었습니다.'
  for (const paper of papers) {
    const items = questionsIn(paper)
    const label = `${items.filter(question => !isBlank(question)).length}/${items.length} 작성`
    const button = get(`paper-${paper}`)
    button.querySelector('.paper-count')!.textContent = label
    button.setAttribute('aria-description', label)
  }
  prepareButton.hidden = model.status !== 'stored' && model.status !== 'notStored'
  prepareButton.textContent = model.status === 'stored' ? '저장된 모델 불러오기' : `AI 채점 준비 · 약 ${modelSize}`
  prepareButton.classList.toggle('primary', pending.length > 0)
  cancelButton.hidden = !grading && model.status !== 'preparing'
  modelStatus.hidden = !pending.length

  for (const question of questions) {
    const { input, board, result, retry } = fields.get(question)!
    input.readOnly = Boolean(grading)
    board?.setReadOnly(Boolean(grading))
    retry.hidden = isGraded(question) || model.status === 'unavailable'
    retry.disabled = !canGrade
    result.hidden = isBlank(question) || (!isGraded(question) && model.status === 'unavailable')
  }
}

async function checkModel() {
  // 실행 엔진의 JSPI 빌드가 쓰는 기능
  const hasJspi = 'Suspending' in WebAssembly
  if (!hasJspi || !await navigator.gpu?.requestAdapter().catch(() => null)) {
    modelStatus.textContent = '이 브라우저에서는 AI 채점을 쓸 수 없습니다. 최신 크롬이나 사파리에서 열어 주세요.'
    return
  }
  try {
    model = { status: await isModelStored() ? 'stored' : 'notStored' }
    if (model.status === 'notStored') modelStatus.textContent = 'AI 모델은 와이파이에서 받는 것을 권합니다.'
  } catch {
    model = { status: 'notStored' }
    modelStatus.textContent = '저장된 모델 파일을 확인할 수 없습니다.'
  }
  render()
  if (model.status === 'stored') await loadModel()
}

async function gradeQuestions(selected: Question[]) {
  if (grading || model.status !== 'ready') return
  const { grader } = model
  const controller = new AbortController()
  grading = controller
  if (!selected.every(isBlank)) {
    // Let a reader start moving the page before submitting the first GPU prefill.
    scrollQuietAt = Math.max(scrollQuietAt, performance.now() + 600)
  }
  started = true
  renderTotals()
  render()
  try {
    for (const question of selected) {
      if (controller.signal.aborted) break
      const { paper, number, rubric } = question
      const answer = findAnswer(answers, question) ?? { paper, number, text: '' }
      const gradingResults: CriterionGradingResult[] = []
      if (isBlank(question)) {
        gradingResults.push(...rubric.map(() => ({ isCorrect: false as const, reason: '답안을 작성하지 않았습니다.' })))
      }
      while (gradingResults.length < rubric.length) {
        const criterionNumber = gradingResults.length + 1
        runStatus.textContent = `전공 ${paper} ${number}번 · 기준 ${criterionNumber}/${rubric.length} 채점 중`
        await waitForScrollEnd()
        if (controller.signal.aborted) break
        gradingResults.push(await gradeCriterion(grader, question, criterionNumber, answer))
      }
      if (gradingResults.length < rubric.length) break
      updateAnswer(question, { ...answer, gradingResults })
    }
    runStatus.textContent = controller.signal.aborted ? '채점을 중단했습니다.' : '채점을 완료했습니다.'
  } catch (error) {
    if (!(error instanceof GraderStoppedError)) throw error
    model = { status: 'stored' }
    runStatus.textContent = ''
    modelStatus.textContent = 'AI 채점이 중단되었습니다. 모델을 다시 불러와 주세요.'
  } finally {
    grading = undefined
    render()
  }
}

async function loadModel() {
  if (model.status !== 'stored' && model.status !== 'notStored') return
  runStatus.textContent = ''
  modelStatus.textContent = model.status === 'stored'
    ? '저장된 AI 모델을 불러오는 중입니다.'
    : 'AI 모델을 내려받는 중입니다. 처음 한 번만 받으면 됩니다.'
  const controller = new AbortController()
  model = { status: 'preparing', controller }
  progress.removeAttribute('value')
  progress.hidden = false
  progressPercent.textContent = ''
  render()
  try {
    const grader = await loadGrader(controller.signal, percent => {
      progress.value = percent
      progressPercent.textContent = `${Math.floor(percent)}%`
    })
    model = { status: 'ready', grader }
    modelStatus.textContent = 'AI 채점 준비가 끝났습니다.'
  } catch {
    model = { status: await isModelStored().catch(() => false) ? 'stored' : 'notStored' }
    if (controller.signal.aborted) modelStatus.textContent = '모델 준비를 중단했습니다.'
    else if (model.status === 'stored') modelStatus.textContent = '모델을 불러오지 못했습니다. 페이지를 새로고침한 뒤 다시 시도해 주세요.'
    else modelStatus.textContent = '모델을 내려받지 못했습니다. 인터넷 연결과 저장 공간을 확인한 뒤 다시 시도해 주세요.'
  } finally {
    progress.hidden = true
    progressPercent.textContent = ''
    render()
  }
}

prepareButton.addEventListener('click', () => void loadModel())

gradeButton.addEventListener('click', () => {
  void gradeQuestions(questions.filter(question => !isGraded(question))).then(() => {
    if (!wideScreen.matches && questions.every(isGraded)) scorecard.showPopover()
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
cancelButton.addEventListener('click', () => {
  if (model.status === 'preparing') model.controller.abort()
  grading?.abort()
})
for (const name of ['wheel', 'touchmove', 'scroll']) {
  window.addEventListener(name, noteScrolling, { passive: true, capture: true })
}

buildSheets()
questions.forEach(renderGradingResults)
renderTotals()
render()
let savedPosition = ''
try { savedPosition = localStorage.getItem(positionKey) ?? '' } catch { /* Storage is optional. */ }
const hashPosition = () => location.hash.slice(1)
if (!revealPosition(hashPosition())) revealPosition(savedPosition)
window.addEventListener('hashchange', () => revealPosition(hashPosition(), true))
void checkModel()
