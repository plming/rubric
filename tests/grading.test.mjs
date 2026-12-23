import assert from 'node:assert/strict'
import test from 'node:test'
import { questions } from '../src/exam.ts'
import { readRubric, rubricTemplate } from '../src/rubric.ts'
import { gradeCriterion, readDecision, scoreDecisions } from '../src/model.ts'
import { restoreResults, saveResults } from '../src/results.ts'
import { isModelCached, prepareModel } from '../src/webllm.ts'
import { prebuiltAppConfig } from '@mlc-ai/web-llm'
import { readDraft, saveDraft } from '../src/draft.ts'
import { loadDefaultRubric } from '../src/default-rubric.ts'
import { gradeObjective, matchExactParts, objectiveFormat } from '../src/objective.ts'

function rubricData() {
  const data = rubricTemplate()
  for (const item of data.items) {
    item.referenceAnswer = '검증용 정답'
    const points = item.criteria[0].points
    item.criteria = [{ description: '핵심 개념', points: 1 }, { description: '설명', points: points - 1 }]
  }
  return data
}

const sampleAnswer = '결과는 1이다.\n\tprint(1)'
const positive = JSON.stringify({ met: true, evidence: '결과는 1이다' })
const negative = JSON.stringify({ met: false, evidence: '' })

test('the two exam sections match the paper and each total 40 points', () => {
  for (const [section, pages] of [['A', [7, 5]], ['B', [6, 5]]]) {
    const items = questions.filter(q => q.section === section)
    assert.deepEqual([1, 2].map(page => items.filter(q => q.page === page).length), pages)
    assert.equal(items.reduce((sum, q) => sum + q.points, 0), 40)
  }
})

test('rubric accepts a complete file and rejects missing, duplicate or inconsistent items', () => {
  const data = rubricData()
  assert.equal(readRubric(JSON.stringify(data)).size, 23)
  delete data.items[0].question
  assert.equal(readRubric(JSON.stringify(data)).get('A-1').question, undefined)
  data.items[0].question = 5
  assert.throws(() => readRubric(JSON.stringify(data)), /question/)
  data.items[0].question = '문제 본문'
  assert.equal(readRubric(JSON.stringify(data)).get('A-1').question, '문제 본문')
  assert.throws(() => readRubric('}'), /JSON/)
  assert.throws(() => readRubric(JSON.stringify(rubricTemplate())), /referenceAnswer/)
  assert.throws(() => readRubric(JSON.stringify({ ...data, items: data.items.slice(1) })), /누락/)
  assert.throws(() => readRubric(JSON.stringify({ ...data, items: [...data.items, data.items[0]] })), /중복/)
  data.items[0].criteria[0].points = 2
  assert.throws(() => readRubric(JSON.stringify(data)), /합계/)
})

test('the bundled solutions cover the full exam and preserve official answer labels', () => {
  const rubric = loadDefaultRubric()
  assert.equal(rubric.size, 23)
  assert.match(rubric.get('B-1').question, /㉠.*㉡.*쓰시오/)
  const b10 = rubric.get('B-10').referenceAnswer
  assert.match(b10, /㉡ s/)
  assert.match(b10, /8 6/)
  const b11 = rubric.get('B-11').referenceAnswer
  for (const pair of ['㉠, 1010', '㉣, 1011', '㉢, 01', '㉤, 11']) {
    assert.ok(b11.includes(pair), pair)
  }
})

test('validated single-criterion decisions determine full or partial credit', () => {
  const item = rubricData().items[0]
  const first = readDecision(positive, 1, sampleAnswer)
  assert.equal(scoreDecisions(item, [first, readDecision(positive, 2, sampleAnswer)]).score, 2)
  assert.equal(scoreDecisions(item, [first, readDecision(negative, 2, sampleAnswer)]).score, 1)
  assert.throws(() => readDecision(positive.replace('"met":true', '"met":"true"'), 1, sampleAnswer))
  assert.throws(() => readDecision(positive, 1, '임의의 입력'), /인용을 확인/)
  assert.throws(() => readDecision('{"met":true,"evidence":""}', 1, sampleAnswer), /인용을 확인/)
})

test('objective grading never credits screenshot placeholders or unmatched positions', () => {
  const rubric = loadDefaultRubric()
  for (const [id, answer] of [['B-1', 'ㅇㅇ'], ['B-3', 'ㅇㄹ']]) {
    assert.equal(gradeObjective(objectiveFormat(id), rubric.get(id), answer).score, 0)
  }
  const grade = (id, answer) => gradeObjective(objectiveFormat(id), rubric.get(id), answer)?.score
  assert.equal(grade('B-1', '㉠ 흐름도, ㉡ 언플러그드 컴퓨팅'), 2)
  assert.equal(grade('B-1', '㉡ 언플러그드 컴퓨팅'), 1)
  assert.equal(grade('B-1', '언플러그드 컴퓨팅, 흐름도'), 0)
  assert.equal(grade('B-1', '순서도가 아니다'), 0)
  assert.equal(grade('B-2', '㉠ 1, ㉡ 0, ㉢ 1, ㉣ 1, C ∨ A'), 2)
  assert.equal(grade('B-2', '1 0 1 1, A OR C'), 2)
  assert.equal(grade('B-2', '1\n0\n1\n1\nF = C or A'), 2)
  assert.equal(grade('B-2', '1011, A||C'), 2)
  assert.equal(grade('B-2', '1, 0, 1, 1, A AND C'), 1)
  assert.equal(grade('B-2', 'ㅇㄹ'), 0)
  assert.equal(grade('B-2', '2 0 1 1 A OR C'), 1.75)
  assert.equal(grade('B-2', '0, 1, 0, 0, A OR C'), 1)
  assert.equal(grade('B-3', '클래스, 인스턴스, Fruits, fruits01'), 4)
  assert.equal(grade('B-3', '클래스, 인스턴스, fruits, fruits01'), 3)
  assert.equal(grade('B-1', '순서도, 언플러그드 컴퓨팅, 기타'), 2)
  assert.equal(grade('B-1', '㉡ 언플러그드 컴퓨팅, ㉠ 흐름도'), 2)
  assert.equal(grade('A-1', '스마트폰, 게임'), 2)
  assert.equal(grade('A-4', 'R3 4'), 2)
  assert.equal(grade('B-5', '62, 301, 16,384, 8'), 4)
  assert.deepEqual(matchExactParts('A-6', '㉠ 관찰 평가, ㉡ 자기 평가, ㉢ 채점자 내 신뢰도, ㉣ 설명')
    .map(decision => decision.criterion), [1, 2, 3])
  for (const answer of ['ㄱ:관찰 ㄴ:자기 ㄷ:채점자 내 신뢰도 ㄹ:설명', 'ㄱ 관찰평가, ㄴ 자기평가, ㄷ 채점자내 신뢰도, ㄹ 설명']) {
    assert.deepEqual(matchExactParts('A-6', answer).map(decision => decision.criterion), [1, 2, 3])
  }
  assert.deepEqual(matchExactParts('A-6', '㉠ 관찰 평가가 아님, ㉡ 자기 평가, ㉡ 관찰 평가'), [])
})

test('objective grading accepts common ways of writing a correct answer', () => {
  const rubric = loadDefaultRubric()
  const cases = {
    'A-1': [
      [2, 'ㄱ:스마트폰 ㄴ:게임', 'ㄱ 스마트폰 ㄴ 게임', 'ㄱ스마트폰 ㄴ게임', 'ㄱ-스마트폰 ㄴ-게임', 'ㄱ=스마트폰, ㄴ=게임', 'ㄱ은 스마트폰 ㄴ은 게임',
        '(ㄱ)스마트폰 (ㄴ)게임', 'ㄱ:스마트폰ㄴ:게임', 'ㄴ:게임 ㄱ:스마트폰', 'ㄱ->스마트폰\nㄴ->게임', '가. 스마트폰 나. 게임',
        '1 스마트폰 2 게임', 'a. 스마트폰 b. 게임', '"스마트폰", "게임"', '㉠은 스마트폰, ㉡은 게임', '㉠: 스마트폰\n㉡: 게임', '스마트폰 게임', '㉠ 스마트폰, 게임', 'ㄱ. 스마트폰 ㄴ. 게임',
        '1) 스마트폰 2) 게임', '㉡ 게임입니다. ㉠ 스마트폰입니다.', '대상 기기: 스마트폰, 대상 활동: 게임', '㉠ 스마트폰(smartphone) ㉡ 게임'],
      [1, '스마트폰, 도박', '㉡ 게임', '㉠ 스마트폰, 태블릿 ㉡ 게임', '㉠ 스마트폰이 아니다 ㉡ 게임'],
      [0, 'ㄱ:게임 ㄴ:스마트폰', 'ㅇㄹ', '게임, 스마트폰', '게임 스마트폰', '㉠ 게임 ㉡ 스마트폰'],
    ],
    'A-4': [
      [2, 'ㄱ:R3 ㄴ:4개', 'R3->R5->R1->R2, 4개', 'R3, 4', 'R3, 4번', 'R3, 총 4개', '최초 규칙: R3, 규칙 수: 4', '규칙 R3, 4개', 'r3 네 개', '1) R3 2) 4개', '1. R3\n2. 4',
        'R3 → R5 → R1 → R2, 4개', 'R3이며 총 4개이다.'],
      [1, 'R3, 5개', 'R1, 4개', 'R3 또는 R1, 4개', '3, 4', 'R3, 14', 'R3이 아니다, 4', 'R3'],
      [0, 'R1, 3개', 'R13, 5', 'R1, R3, 5개'],
    ],
    'B-1': [
      [2, 'ㄱ 순서도\nㄴ 언플러그드 활동', 'ㄱ:순서도, ㄴ:언플러그드', '순서도(flowchart), 언플러그드 컴퓨팅', '순서도 언플러그드 컴퓨팅', '㉠은 순서도이고 ㉡은 언플러그드 컴퓨팅이다.', '㉠ 순서도/흐름도 ㉡ 언플러그드컴퓨팅'],
      [1, '㉠ 순서도(의사코드) ㉡ 언플러그드 컴퓨팅', '㉠ 순서도, 흐름도'],
      [0, '언플러그드 컴퓨팅 순서도'],
    ],
    'B-2': [
      [2, 'ㄱ:1 ㄴ:0 ㄷ:1 ㄹ:1 A or C', 'ㄱ1 ㄴ0 ㄷ1 ㄹ1 A+C', 'ㄱ=1, ㄴ=0, ㄷ=1, ㄹ=1, F=A+C', '(ㄱ) 1 (ㄴ) 0 (ㄷ) 1 (ㄹ) 1 A와 C를 or',
        'ㄱㄴㄷㄹ 1011 A or C', 'ㄱ~ㄹ: 1 0 1 1, A or C', '1) 1 2) 0 3) 1 4) 1 A or C', '1,0,1,1 A|C', '㉠ 1 ㉡ 0 ㉢ 1 ㉣ 1\nOR 게이트(A, C)', '1 0 1 1 A와 C의 OR 게이트', '1 0 1 1 A+C', '1,0,1,1/A v C', '1011 AVC',
        '㉠은 1, ㉡은 0, ㉢은 1, ㉣은 1, F = A OR C', '㉠, ㉡, ㉢, ㉣ = 1, 0, 1, 1\nA와 C를 OR 게이트에 연결',
        '1 0 1 1 (B∨C)∧(¬B∨C)=C이므로 F=A∨C', '1 0 1 1 A, C를 입력으로 하는 2입력 OR 게이트'],
      [1.75, 'ㄱ:1 ㄴ:1 ㄷ:1 ㄹ:1 A or C'],
      [1, '1011 OR 게이트', '1011 A NOR C', '1011 A XOR C', '1011 B OR C', '1011 A OR B OR C', "1011 A' + C", 'A OR C', '1011 A ∨ ¬C',
        '1011 A OR C가 아님', '1011'],
    ],
    'B-3': [
      [4, 'ㄱ 클래스 Fruits ㄴ 인스턴스 fruits01', 'ㄱ-클래스-Fruits\nㄴ-인스턴스-fruits01', 'ㄱ:클래스 ㄴ:인스턴스 ㄱ:Fruits ㄴ:fruits01',
        '㉠ 클래스, Fruits ㉡ 인스턴스, fruits01', '㉠ 클래스 Fruits\n㉡ 인스턴스 fruits01', '클래스, Fruits, 인스턴스, fruits01',
        '㉠ 클래스, ㉡ 인스턴스, ㉠ Fruits, ㉡ fruits01', '㉠은 클래스이고 식별자는 Fruits이다. ㉡은 인스턴스(객체)이고 식별자는 fruits01이다.',
        '㉠ 클래스(class): Fruits, ㉡ 인스턴스(instance): fruits01'],
      [3, '㉠ 클래스, fruits ㉡ 인스턴스, fruits01', '㉠ 클래스가 아니다 Fruits ㉡ 인스턴스 fruits01', '㉠ 클래스 메서드 Fruits ㉡ 인스턴스 fruits01'],
      [2, '㉠ 인스턴스 Fruits ㉡ 클래스 fruits01', '㉠ 클래스 fruits01 ㉡ 인스턴스 Fruits'],
    ],
    'B-5': [
      [4, 'ㄱ:62 ㄴ:301 ㄷ:16384 ㄹ:8', '62,301,16384,8', '62번 실린더, 301, 16384번, 8번', 'C-LOOK: 62, SCAN: 301, 인터럽트: 16384, DMA: 8', '62\n301\n2^14\n8',
        '62 301 16,384 8', '1) 62 2) 301 3) 16384 4) 8', '62, 114+187=301, 16384, 8',
        'DMA 인터럽트 8회, 인터럽트 구동 입출력 16,384회, SCAN 301, C-LOOK 62', '62, 301, 16384(인터럽트), 8(DMA)'],
      [3, '모름, 301, 16384, 8', '62, 301 또는 302, 16384, 8', '62, 301, 16384, 8이 아니다'],
      [1, 'DMA 8회', '62'],
      [0, '301, 62, 8, 16384', '162, 3010, 6384, 18'],
    ],
  }
  for (const [id, groups] of Object.entries(cases)) {
    for (const [expected, ...texts] of groups) {
      for (const text of texts) {
        const { score, decisions } = gradeObjective(objectiveFormat(id), rubric.get(id), text)
        assert.equal(score, expected, `${id} ${text}`)
        for (const { met, evidence } of decisions) assert.ok(!met || (evidence && text.includes(evidence)), text)
      }
    }
  }
})

test('consonant and symbol answers reach the model and can earn credit', async () => {
  for (const answer of ['ㅇㄹ', '+−', '∧']) {
    const item = {
      section: 'B',
      number: 1,
      referenceAnswer: answer,
      criteria: [{ description: `답이 ${answer}이면 인정`, points: 2 }],
    }
    const model = {
      async complete({ messages }) {
        assert.equal(JSON.parse(messages[1].content).작성_답안, answer)
        return JSON.stringify({ met: true, evidence: answer })
      },
    }
    const result = await gradeCriterion(model, item, 1, answer, new AbortController().signal, false)
    assert.equal(scoreDecisions(item, [result]).score, 2)
  }
})

test('malformed and cancelled responses do not score and a retry can succeed', async () => {
  let response = '}'
  const controller = new AbortController()
  const model = {
    async complete(_request, signal) {
      if (signal === controller.signal) controller.abort()
      return response
    },
  }
  const item = rubricData().items[0]
  await assert.rejects(gradeCriterion(model, item, 1, '답안', new AbortController().signal, false), SyntaxError)
  response = positive
  await assert.rejects(gradeCriterion(model, item, 1, '답안', controller.signal, false), { name: 'AbortError' })
  assert.equal((await gradeCriterion(model, item, 2, sampleAnswer, new AbortController().signal, false)).criterion, 2)
  response = negative
  const incorrect = await gradeCriterion(model, item, 1, sampleAnswer, new AbortController().signal, false)
  assert.equal(incorrect.met, false)
  assert.equal(scoreDecisions(item, [incorrect]).score, 0)
})

test('WebLLM receives Korean instructions and unchanged exam data with a constrained response', async () => {
  const item = rubricData().items[0]
  item.question = '다음 코드의 결과를 쓰시오.'
  const answer = sampleAnswer
  const model = {
    async complete({ messages, response_format }) {
      assert.deepEqual(messages.map(message => message.role), ['system', 'user'])
      assert.match(messages[0].content, /OR는 ∨, AND는 ∧, NOT은 ¬/)
      assert.equal(response_format.type, 'json_object')
      assert.deepEqual(JSON.parse(response_format.schema).required, ['met', 'evidence'])
      const payload = JSON.parse(messages[1].content)
      assert.equal(payload.문제, item.question)
      assert.equal(payload.가답안, undefined)
      assert.equal(payload.작성_답안, answer)
      assert.equal(payload.채점_기준, item.criteria[1].description)
      return positive
    },
  }
  assert.equal((await gradeCriterion(model, item, 2, answer, new AbortController().signal, false)).criterion, 2)
})

test('WebLLM cache check requires all weight shards and avoids opening a missing cache', async t => {
  const model = prebuiltAppConfig.model_list.find(
    entry => entry.model_id === 'LFM2.5-350M-q4f32_1-MLC',
  )
  const base = `${model.model}/resolve/main/`
  const manifest = new URL('tensor-cache.json', base).href
  const shard = new URL('params_shard_0.bin', base).href
  let keys
  const previous = globalThis.caches
  globalThis.caches = {
    async has(name) {
      assert.equal(name, 'webllm/model')
      return keys !== undefined
    },
    async open() {
      assert.ok(keys, 'the missing cache must not be opened')
      return {
        async keys() { return keys.map(url => new Request(url)) },
        async match(request) {
          assert.equal(request.url, manifest)
          return Response.json({ records: [{ dataPath: 'params_shard_0.bin' }] })
        },
      }
    },
  }
  t.after(() => {
    if (previous === undefined) delete globalThis.caches
    else globalThis.caches = previous
  })
  assert.equal(await isModelCached(), false)
  keys = [manifest]
  assert.equal(await isModelCached(), false)
  keys.push(shard)
  assert.equal(await isModelCached(), true)
})

test('WebLLM worker reports progress, cancels loading, and handles a fresh chat', async t => {
  const updates = []
  const controller = new AbortController()
  let terminated = false
  let cancelLoad = true
  let chunkIndex = 0
  const calls = []
  class MockWorker extends EventTarget {
    postMessage(message) {
      calls.push(message.kind)
      if (message.kind === 'reload') {
        const [modelId] = message.content.modelId
        assert.equal(modelId, 'LFM2.5-350M-q4f32_1-MLC')
        const record = prebuiltAppConfig.model_list.find(model => model.model_id === modelId)
        assert.match(record.model_lib, /LFM2.5-350M-q4f32_1.*\.wasm$/)
        assert.ok(!record.required_features?.includes('shader-f16'))
        this.reply({ kind: 'initProgressCallback', content: { progress: 0.45 } })
        if (cancelLoad) {
          controller.abort()
          return
        }
      }
      let content
      if (message.kind === 'completionStreamNextChunk') {
        const chunks = [
          { choices: [{ finish_reason: null, delta: { content: positive.slice(0, 12) } }] },
          { choices: [{ finish_reason: 'stop', delta: { content: positive.slice(12) } }] },
        ]
        content = chunks[chunkIndex++]
      }
      this.reply({ kind: 'return', uuid: message.uuid, content })
    }
    reply(data) {
      this.onmessage(new MessageEvent('message', { data }))
    }
    terminate() { terminated = true }
  }
  const previous = globalThis.Worker
  globalThis.Worker = MockWorker
  t.after(() => { globalThis.Worker = previous })
  await assert.rejects(prepareModel(controller.signal, value => updates.push(value)), { name: 'AbortError' })
  assert.deepEqual(updates, [45])
  assert.equal(terminated, true)
  cancelLoad = false
  calls.length = 0
  const signal = new AbortController().signal
  let decodeGates = 0
  const model = await prepareModel(signal, () => {}, async () => { decodeGates++ })
  assert.equal((await gradeCriterion(model, rubricData().items[0], 1, sampleAnswer, signal, false)).met, true)
  assert.equal(decodeGates, 2)
  assert.deepEqual(calls, ['reload', 'resetChat', 'chatCompletionStreamInit',
    'completionStreamNextChunk', 'completionStreamNextChunk', 'completionStreamNextChunk'])
})

test('draft round-trips Korean answers and code whitespace', () => {
  const values = new Map()
  const storage = { setItem: values.set.bind(values), getItem: values.get.bind(values) }
  const answers = { 'A-5': 'if 조건:\n\tprint(1)\n', 'B-1': '정답' }
  saveDraft(storage, answers)
  assert.deepEqual(readDraft(storage), answers)
})

test('only results for unchanged answers and the same rubric are restored', () => {
  const values = new Map()
  const storage = { setItem: values.set.bind(values), getItem: values.get.bind(values) }
  const rubric = loadDefaultRubric()
  const answers = { 'A-5': sampleAnswer }
  const grade = scoreDecisions(rubric.get('A-5'), [readDecision(positive, 2, sampleAnswer)])
  saveResults(storage, 'default', rubric, answers, new Map([['A-5', grade]]))
  assert.deepEqual(restoreResults(storage, 'default', rubric, answers).get('A-5'), grade)
  assert.equal(restoreResults(storage, 'default', rubric, { 'A-5': '수정' }).size, 0)
  const changed = loadDefaultRubric()
  changed.get('A-5').criteria[1].description = '다른 기준'
  assert.equal(restoreResults(storage, 'default', changed, answers).size, 0)
  assert.equal(restoreResults(storage, 'custom', rubric, answers).size, 0)
  const manual = scoreDecisions(rubric.get('A-5'), [{
    criterion: 1, met: true, evidence: '', reason: '직접 확인', source: 'manual',
  }])
  saveResults(storage, 'default', rubric, answers, new Map([['A-5', manual]]))
  assert.deepEqual(restoreResults(storage, 'default', rubric, answers).get('A-5'), manual)
})
