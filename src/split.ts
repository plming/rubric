/**
 * 답안 하나를 부분점수별 답으로 자른다. 빈칸은 빈 글로 남기고, 앞에 쓴 항목 이름은 뗀다.
 * 특정 문항만을 위한 규칙은 두지 않는다.
 */

type Item = {
  /** 답안지에서 이 답을 가리키는 이름. 예: ㉠, 최초 규칙 */
  label: string
  /** 정답 */
  answer: string
}

const separators = [
  /\n+/gu,
  /\s*\/\s+|\s+\/\s*|\s*;\s*/gu,
  /,\s+(?!\()/gu,
  /\.\s+/gu,
  /,(?!\d{3}(?!\d))(?!\s*\()/gu,
  /(?<=[가-힣0-9A-Za-z)])\s*이고\s+|(?<=[가-힣])며\s+|\s+(?=결과)/gu,
  /(?<=[가-힣A-Za-z])\s*:\s+(?=[가-힣])|\s+-\s+(?=[가-힣])/gu,
]

const replacements: Record<string, string> = {
  '−': '-', '–': '-', '—': '-',
  '㉠': 'ㄱ', '㉡': 'ㄴ', '㉢': 'ㄷ', '㉣': 'ㄹ', '㉤': 'ㅁ', '㉥': 'ㅂ',
  'ⓐ': 'a', 'ⓑ': 'b', 'ⓒ': 'c', 'ⓓ': 'd',
  '→': '->', '∨': 'OR', '∧': 'AND', '¬': 'NOT',
}

function normalize(text: string) {
  return text
    .replace(/[\uff01-\uff5e]/gu, character => String.fromCharCode(character.charCodeAt(0) - 0xfee0))
    .replace(/./gu, character => replacements[character] ?? character)
}

function strip(text: string, characters = ' ,/;.\n') {
  let [start, end] = [0, text.length]
  while (start < end && characters.includes(text[start])) start++
  while (end > start && characters.includes(text[end - 1])) end--
  return text.slice(start, end)
}

const escape = (text: string) => text.replace(/[\\^$.*+?()[\]{}|/]/gu, '\\$&')
const words = (text: string) => text.split(/\s+/u).filter(Boolean)

function search(pattern: string, text: string, from = 0, flags = '') {
  const regex = new RegExp(pattern, `gu${flags}`)
  regex.lastIndex = from
  return regex.exec(text)
}

const end = (match: RegExpExecArray) => match.index + match[0].length

/** 괄호 밖에서만 나눈다. */
function divide(text: string, separator: RegExp) {
  let depth = 0
  const depths = Array.from({ length: text.length }, (_, index) => {
    if ('(['.includes(text[index])) depth++
    const here = depth
    if (')]'.includes(text[index])) depth = Math.max(depth - 1, 0)
    return here
  })
  const pieces: string[] = []
  let start = 0
  for (const match of text.matchAll(separator)) {
    if (depths[match.index] > 0 || end(match) === text.length || match.index === 0) continue
    pieces.push(text.slice(start, match.index))
    start = end(match)
  }
  return [...pieces, text.slice(start)].map(piece => strip(piece, ' .,')).filter(Boolean)
}

/** 구분 기호를 뚜렷한 것부터 차례로 써서 count개로 나눈다. */
function divideInto(text: string, count: number): string[] | undefined {
  if (count === 1) return [strip(text)]
  let pieces = [text]
  for (const separator of separators) {
    const divided = pieces.map(piece => divide(piece, separator))
    if (divided.flat().length <= count) {
      pieces = divided.flat()
    } else if (pieces.length === 1) {
      return [...divided[0].slice(0, count - 1), divided[0].slice(count - 1).join(', ')]
    } else {
      // 조각이 넘치면 뒤쪽부터 필요한 만큼만 나눈다.
      for (let index = pieces.length - 1; index >= 0; index--) {
        const needed = count - pieces.length
        if (needed <= 0) break
        const parts = divided[index]
        if (parts.length > 1) {
          pieces.splice(index, 1, ...parts.length <= needed + 1 ? parts
            : [...parts.slice(0, needed), parts.slice(needed).join(', ')])
        }
      }
    }
    if (pieces.length === count) return pieces
  }
  while (pieces.length < count) {
    const spaced = [...pieces.keys()].filter(index => pieces[index].includes(' '))
    if (!spaced.length) return undefined
    const symbolFirst = spaced.filter(index => /^[^가-힣]+\s/u.test(pieces[index]))
    const symbolThenKorean = symbolFirst.filter(index => /^[^가-힣\s]+\s.*[가-힣]{2}/u.test(pieces[index]))
    if (!symbolThenKorean.length) {
      const endings = /(?<=[가-힣]므로)\s+|(?<=[아어해여워겨져려]서)\s+|(?<=[되하나]고)\s+/gu
      const last = spaced.flatMap(index => [...pieces[index].matchAll(endings)].map(match => ({ index, match }))).at(-1)
      if (last) {
        const piece = pieces[last.index]
        pieces.splice(last.index, 1, piece.slice(0, last.match.index), piece.slice(end(last.match)))
        continue
      }
    }
    const longest = spaced.reduce((best, index) => pieces[index].length > pieces[best].length ? index : best)
    const index = symbolThenKorean[0] ?? symbolFirst[0] ?? longest
    const space = pieces[index].indexOf(' ')
    pieces.splice(index, 1, pieces[index].slice(0, space).trim(), pieces[index].slice(space + 1).trim())
  }
  return pieces
}

/** 띄어 쓴 식을 붙인다. 예: + - / A B C → +-/ABC. 글자가 없는 부호열에서 /는 구분 기호로 남긴다. */
function joinBareFormula(text: string) {
  return text
    .replace(/\)\s+\(/gu, '),(')
    .replace(/(?<![\p{L}\p{N}_])(?:[-+*/]|[A-Z])(?: (?:[-+*/]|[A-Z])(?![\p{L}\p{N}_]))+/gu, formula =>
      /[-+*]/u.test(formula) && /[A-Z]/u.test(formula) ? formula.replaceAll(' ', '') : formula)
    .replace(/(?<![\p{L}\p{N}_])[-+](?: [-+](?![\p{L}\p{N}_]))+/gu, signs => signs.replaceAll(' ', ''))
}

/** NRZ-I 같은 낱말의 끝 글자는 식으로 보지 않는다. */
function joinFormula(text: string) {
  return joinBareFormula(text.replace(/(?<=[A-Z]-)([A-Z])(?=\s)/gu, '$1\u2060')).replaceAll('\u2060', '')
}

/** 한 종류의 구분 기호만으로 딱 count개가 되면 그대로 쓴다. */
function splitByOneSeparator(text: string, count: number) {
  return separators.slice(0, 3).map(separator => divide(text, separator)).find(pieces => pieces.length === count)
}

/** 1) 2) 또는 ㄱ ㄴ으로 번호를 붙인 답 */
function splitByEnumeration(text: string, count: number) {
  const numbers = Array.from({ length: count }, (_, index) => `${index + 1}[).]\\s*`)
  const letters = Array.from({ length: count }, (_, index) => `${'ㄱㄴㄷㄹㅁ'[index]}(?:[은는:.)=]\\s*|\\s+)`)
  for (const marks of [numbers, letters]) {
    const match = new RegExp(`^\\s*${marks.map(mark => `${mark}(.+?)\\s*`).join('')}$`, 'su').exec(text)
    if (match) return match.slice(1).map(piece => strip(piece))
  }
  return undefined
}

/** 항목 이름의 첫 낱말이 답안에 순서대로 나오면 그 앞에서 자른다. */
function splitByFirstWord(text: string, labels: string[]) {
  const found = new Map<number, RegExpExecArray>()
  let from = 0
  for (const [index, label] of labels.entries()) {
    const [first] = words(label)
    const word = first.length > 1 && /[의가]$/u.test(first) ? first.slice(0, -1) : first
    const match = search(`(?:(?<=\\s)|^)${escape(word)}(?:에서|은|는|이(?!고)|가|의|:|=|(?=\\s))\\s*(?:[:=]\\s*)?`, text, from, 'i')
    if (match) {
      found.set(index, match)
      from = end(match)
    }
  }
  // 앞 항목의 이름이 없으면 구분 기호 바로 뒤에 나온 이름만 항목 이름으로 본다.
  if (found.get(0)?.index !== 0) {
    for (const [index, match] of found) {
      if (!/(?:^|[,./;:\n])\s*$/u.test(text.slice(0, match.index))) found.delete(index)
    }
  }
  if (!found.size) return undefined
  const indexes = [...found.keys()]
  const pieces: string[] = []
  const add = (part: string, count: number) => {
    const divided = part.trim() ? divideInto(part, count) : undefined
    if (divided?.length !== count) return false
    pieces.push(...divided)
    return true
  }
  if (indexes[0] > 0 && !add(text.slice(0, found.get(indexes[0])!.index), indexes[0])) return undefined
  for (const [order, index] of indexes.entries()) {
    const next = indexes[order + 1]
    const part = text.slice(end(found.get(index)!), next === undefined ? undefined : found.get(next)!.index)
    if (!add(part, (next ?? labels.length) - index)) return undefined
  }
  return pieces.every(Boolean) ? pieces : undefined
}

function cleanPiece(piece: string) {
  const text = piece.includes(')') && !piece.includes('(') ? piece.split(')')[0] : piece
  return strip(text).replace(/^-\s+(?=[A-Za-z가-힣])/u, '')
}

const symbolOf = (label: string) => (/^[ㄱ-ㅎa-d](?![a-z])/u.exec(label) ?? /(?<= )[ㄱ-ㅎ]$/u.exec(label))?.[0]

/** 항목의 기호(ㄱ, a 등)가 답안에 순서대로 나오면 그 앞에서 자른다. */
function splitBySymbols(text: string, symbols: (string | undefined)[]) {
  const count = symbols.length
  const listed = symbols.filter(symbol => symbol !== undefined)
  const unique = [...new Set(listed)]
  const firstIndex = symbols.indexOf(listed[0])
  const lastIndex = symbols.lastIndexOf(listed.at(-1))
  const unnamed = [...symbols.keys()].filter(index => symbols[index] === undefined)
  for (const sequence of [listed, unique]) {
    const matches: RegExpExecArray[] = []
    for (const symbol of sequence) {
      const match = search(`(?<![가-힣A-Za-z0-9\\[>])(?<![ㄱ-ㅎ]-)\\(?${symbol}(?!\\s*->)(?!-[ㄱ-ㅎ])(?![A-Za-z가-힣]*[(\\[])(?![\\p{L}\\p{N}_]*[가-힣]{2})\\s*(?:[은는이:.)=,\\-](?=[\\s\\d가-힣A-Za-z(])(?!\\s*\\+))?\\s*`,
        text, matches.length ? end(matches.at(-1)!) : 0)
      if (!match) break
      matches.push(match)
    }
    if (matches.length < sequence.length) continue
    const head = text.slice(0, matches[0].index)
    if (unnamed.some(index => firstIndex < index && index < lastIndex) || (firstIndex > 0 && !head.trim())) continue
    const owned: number[][] = sequence.map(() => [])
    let used = 0
    for (const [index, symbol] of symbols.entries()) {
      if (symbol) owned[sequence === listed ? used++ : unique.indexOf(symbol)].push(index)
    }
    owned.at(-1)!.push(...unnamed.filter(index => index > lastIndex))
    const chunks = matches.map((match, index) => text.slice(end(match), matches[index + 1]?.index))
    const pieces = Array<string>(count).fill('')
    const divided = [[[...Array(firstIndex).keys()], head] as const, ...owned.map((indexes, index) => [indexes, chunks[index]] as const)]
      .every(([indexes, part]) => {
        if (!indexes.length) return true
        const parts = divideInto(part, indexes.length)
        if (parts?.length !== indexes.length) return false
        for (const [order, index] of indexes.entries()) pieces[index] = parts[order]
        return true
      })
    if (divided && pieces.every(Boolean)) return pieces
  }
  return undefined
}

function splitBySeparators(answer: string, labels: string[]) {
  const text = joinBareFormula(answer.trim())
  const count = labels.length
  const symbols = labels.map(symbolOf)
  const named = symbols.filter(symbol => symbol !== undefined)
  let pieces: string[] | undefined
  if (named.length) {
    pieces = splitBySymbols(text, symbols)
    if (!pieces) {
      const marks = new RegExp(`(?<![가-힣A-Za-z0-9>])(?<![ㄱ-ㅎ]-)(?:${named.join('|')})(?!\\s*->)[:.)=]?\\s+`, 'gu')
      const divided = divideInto(text.replace(marks, '\n').trim(), count)
      if (divided?.length === count) pieces = divided
    }
  } else {
    pieces = splitByOneSeparator(text, count) ?? splitByEnumeration(text, count) ?? splitByFirstWord(text, labels)
  }
  pieces ??= divideInto(text, count)
  return pieces?.length === count ? pieces.map(cleanPiece) : undefined
}

const afterLabel = '(?:에는|에서|[은는](?=\\s))?\\s*(?:(?:[:=.)]|->|→|-(?=\\s|$))\\s*)?'

/** 항목 이름의 정규식. 이름 끝의 "설명"은 써도 되고 안 써도 된다. */
function labelPattern(label: string) {
  const optional = label.endsWith(' 설명')
  return words(optional ? label.slice(0, -3) : label).map(escape).join('\\s*') + (optional ? '(?:\\s*설명)?' : '')
}

/** 찾은 이름의 자리에서 자른다. 없는 항목은 빈칸이다. */
function cut(text: string, found: Map<number, RegExpExecArray>, count: number) {
  const ordered = [...found].sort(([, a], [, b]) => a.index - b.index)
  if (!ordered.length || strip(text.slice(0, ordered[0][1].index))) return undefined
  const pieces = Array<string>(count).fill('')
  for (const [order, [index, match]] of ordered.entries()) {
    pieces[index] = text.slice(end(match), ordered[order + 1]?.[1].index)
  }
  return pieces
}

/** 항목 이름이 모두 나오면 그 앞에서 자른다. 순서가 바뀌어도 된다. 기호만 있는 항목은 일부만 써도 된다. */
function splitByLabels(text: string, labels: string[]) {
  const find = (label: string, from = 0) => search(
    `(?:^|(?<=[\\s,./;]))[(]?${labelPattern(label)}(?![A-Za-z0-9가-힣ㄱ-ㅎ]*[\\[(])(?!\\s*->\\s*[ㄱ-ㅎa-d](?![a-z]))(?!-[ㄱ-ㅎa-d](?![a-z]))(?:(?=[\\s:=.)→\\-]|$)|(?=[은는]\\s|에는|에서))${afterLabel}`,
    text, from, 'i')
  const inOrder = new Map<number, RegExpExecArray>()
  let from = 0
  for (const [index, label] of labels.entries()) {
    const match = find(label, from)
    if (!match) break
    inOrder.set(index, match)
    from = end(match)
  }
  if (inOrder.size === labels.length) return cut(text, inOrder, labels.length)
  const found = new Map<number, RegExpExecArray>()
  for (const [index, label] of labels.entries()) {
    const match = find(label)
    if (match && ![...found.values()].some(other => match.index < end(other) && other.index < end(match))) found.set(index, match)
  }
  const onlySymbols = labels.every(label => /^[ㄱ-ㅎa-d](?: 설명)?$/u.test(label))
    && new Set(labels.map(label => label[0])).size === labels.length
  const partial = onlySymbols && [...found.values()].some(match => match.index === 0)
  return found.size === labels.length || partial ? cut(text, found, labels.length) : undefined
}

/**
 * 1. 2. / (1) (2) / 1) 2) / ①②로 번호를 붙인 답. 빠진 번호는 빈칸이다.
 * 번호가 항목보다 적으면 번호만 지운 글을 돌려준다.
 */
function splitByNumbers(text: string, count: number): { pieces?: string[]; unnumbered?: string } {
  const formats: ((number: number) => string)[] = [
    number => `\\(${number}\\)`,
    number => `${number}\\)`,
    number => `${number}\\.(?!\\d)`,
    number => '①②③④⑤'[number - 1],
    number => `${number}번(?:[.:)]|(?=\\s|$)|은\\s)`,
    number => `${number}:`,
  ]
  for (const [order, format] of formats.entries()) {
    const found = new Map<number, RegExpExecArray>()
    let from = 0
    for (let index = 0; index < count; index++) {
      const match = search(`(?:^|(?<=[\\s,/;]))${format(index + 1)}\\s*`, text, from)
      if (match) {
        found.set(index, match)
        from = end(match)
      }
    }
    const matches = [...found.values()]
    const onlyLater = found.size === 1 && count > 1 && order < formats.length - 1 && !found.has(0)
    if (matches[0]?.index !== 0 || (found.size === 1 && !onlyLater)) continue
    if (found.has(count - 1)) return { pieces: cut(text, found, count) }
    const unnumbered = matches.reduceRight((rest, match) => `${rest.slice(0, match.index)}\n${rest.slice(end(match))}`, text)
    return { unnumbered: unnumbered.trim() }
  }
  return {}
}

/** 줄이나 /로 나눈 칸 수가 항목 수와 같으면 빈칸까지 그대로 쓴다. */
function splitByPosition(text: string, count: number) {
  return [/\n/u, /(?:(?<=\s)|^)\/(?=\s|$)/u].map(separator => text.split(separator)).find(pieces => pieces.length === count)
}

/**
 * 줄을 먼저 나누고, 줄이 항목보다 적으면 쉼표나 마지막 문장에서 더 나눈다.
 * 정답에 쉼표가 있는 항목은 쉼표에서 나누지 않는 쪽을 고른다.
 */
function splitByLines(text: string, items: Item[]) {
  const count = items.length
  const lines = text.split('\n').map(line => line.trim()).filter(Boolean)
  if (lines.length <= 1 || lines.length >= count) return undefined

  function options(line: string): { pieces: string[]; cost: number }[] {
    const result = [{ pieces: [line], cost: 0 }]
    const byComma = line.split(/,(?![^()[]*[)\]])|\s\/\s/u).map(piece => piece.trim())
    const isLong = line.length > 25 && /[가-힣]{2}.* /u.test(line)
    if (isLong && byComma.length > 1 && byComma[0].length <= 6) {
      result.push({ pieces: [byComma[0], byComma.slice(1).join(', ')], cost: 0.2 })
    }
    if (byComma.length > 1 && byComma.length <= count) result.push({ pieces: byComma, cost: isLong ? 3 : 0 })
    const sentences = line.split(/(?<=[가-힣])\.\s+/u).map(sentence => sentence.trim()).filter(Boolean)
    if (sentences.length > 1) {
      result.push({ pieces: [sentences.slice(0, -1).join('. '), sentences.at(-1)!], cost: 1 })
      result.push({ pieces: [sentences[0], sentences.slice(1).join('. ')], cost: 1.5 })
    }
    return result
  }

  let best: { pieces: string[]; cost: number } | undefined
  function visit(line: number, pieces: string[], cost: number) {
    if (pieces.length > count) return
    if (line < lines.length) {
      for (const option of options(lines[line])) visit(line + 1, [...pieces, ...option.pieces], cost + option.cost)
      return
    }
    if (pieces.length !== count) return
    const total = pieces.reduce((sum, piece, index) => {
      const answerHasComma = items[index].answer.includes(',')
      if ((piece.includes(',') && piece.length < 25) === answerHasComma) return sum
      return sum + (answerHasComma && piece.length <= 2 ? 0.5 : 1)
    }, cost)
    if (!best || total < best.cost) best = { pieces, cost: total }
  }
  visit(0, [], 0)
  return best?.pieces
}

function removeLabel(piece: string, label: string) {
  let text = strip(piece)
  const patterns = [labelPattern(label)]
  const rest = label.replace(/^[ㄱ-ㅎa-d]\s+/u, '')
  if (rest !== label && rest !== '설명') patterns.push(labelPattern(rest))
  const symbol = /^[ㄱ-ㅎa-d](?=\s|$)/u.exec(label) ?? /(?<=\s)[ㄱ-ㅎ]$/u.exec(label)
  if (symbol) patterns.push(symbol[0])
  for (const pattern of patterns) {
    text = text.replace(new RegExp(`^\\(?${pattern}(?=[\\s:=.)]|$|[은는]\\s|에는|에서)${afterLabel}`, 'iu'), '')
  }
  text = text.replace(/^[가-힣A-Za-z0-9 ]{1,14}:\s+(?=\S)/u, '')
  return strip(text, ' ,/;.:\n')
}

function finishPiece(piece: string, label: string) {
  const original = piece.trim().replace(/^[^:,()[\]\n]{2,30}:(?=\s|$)\s*/u, '')
  const withoutDash = original.replace(/^-\s+/u, '')
  const joined = joinFormula(withoutDash)
  // 앞의 -가 목록 표시가 아니라 +, - 부호열의 일부인 답
  const isSign = withoutDash !== original && /^[-+]+$/u.test(joined) && joined.length % 2 === 1
  let text = cleanPiece(removeLabel(isSign ? joinFormula(original) : joined, label))
  if (/^[\s:=,./;()]*$/u.test(text)) text = ''
  if (label.endsWith(' 설명')) text = text.replace(/^설명\s*:?\s+/u, '')
  // 여러 기호의 값을 한꺼번에 쓰는 항목
  if ((label.match(/[ㄱ-ㅎ]/gu)?.length ?? 0) > 1) text = text.replace(/[ㄱ-ㅎ]\s*[:.=]?\s*/gu, '')
  if (text.length <= 20) {
    text = text.replace(/^(?:정답은|답은|정답:|답:)\s+(?=\S)/u, '').replace(/(?<=\S)\s*(?:입니다|이에요|예요|(?<!때문)이다)$/u, '')
  }
  const pair = /^\(\s*([ㄱ-ㅎa-d])\s*,\s*([^()]*)\)$/u.exec(text)
  return pair && pair[1] === label.match(/[ㄱ-ㅎa-d](?![a-z])/gu)?.at(-1) ? pair[2] : text
}

/** 정답이 식이나 기호뿐이면 답에서도 띄어쓰기를 없앤다. 부호나 0과 1만 이어지는 정답이면 쉼표와 괄호도 없앤다. */
function matchSpacing(piece: string, answer: string) {
  const isAscii = (text: string) => /^[\x00-\x7f]*$/u.test(text)
  if (answer.includes(' ') || !isAscii(answer) || !isAscii(piece) || /[A-Za-z]{2,} [A-Za-z]{2,}/u.test(piece)) return piece
  if (/^(?:[-+]+|[01]{4,})$/u.test(answer) && /^[-+01, ()]+$/u.test(piece)) return piece.replace(/[ ,()]/gu, '')
  return /^\w(?: \w)+$/u.test(piece) ? piece : piece.replace(/(?<![A-Za-z0-9]) +| +(?![A-Za-z0-9])/gu, '')
}

/**
 * 0과 1을 늘어놓는 항목과 다른 항목 하나로 된 답. 맨 앞에 이어지는 0과 1을 한 항목으로 보고, 사이의 기호 이름과 쉼표는 지운다.
 */
function splitByBits(text: string, items: Item[]) {
  if (items.length !== 2 || !/^[01]{4,}$/u.test(items[0].answer) || /^[01]{4,}$/u.test(items[1].answer)) return undefined
  if (!/[01]|\n|^\s*[(]?[2-9ㄱ-ㅎ][.)]/u.test(text)) return ['', text]
  const answer = text.replace(/^[가-힣 ]{1,10}(?:[은는]\s|:)\s*(?=[(]?[ㄱ-ㅎ]?[)=:]?\s*[01])/u, '')
  const bit = '[(]?\\s*(?:[ㄱ-ㅎ][)]?\\s*(?:출력|값)?\\s*[은는]?\\s*[:=.]?\\s*)?[01](?![0-9]*[.)]\\s)\\s*[,/;)]*\\s*'
  const bits = new RegExp(`^(?:${bit}){${items[0].answer.length}}(?![0-9])`, 'u').exec(answer)?.[0]
  if (!bits) return undefined
  const rest = answer.slice(bits.length).replace(/^\s*(?:입니다|이고|이며|이다)?[\s,/.]*(?:[(]?ㄴ[).:]\s*|ㄴ\s+)?/u, '')
  return [bits.replace(/[^01]/gu, ''), rest]
}

/** 항목 이름과 상관없이 ㄱ, ㄴ, ㄷ이나 -로 차례만 적은 답 */
function splitByOrderMarks(text: string, count: number) {
  if (count < 2) return undefined
  const letters = 'ㄱㄴㄷㄹㅁㅂ'
  const lines = text.split('\n').map(line => line.trim()).filter(Boolean)
  if (lines.length > count) return undefined
  if (lines.length === count) {
    const marks = [(index: number) => `[(]?${letters[index]}(?:[).:]|(?=\\s))\\s*`, () => '[-•*·]\\s+']
    for (const mark of marks) {
      const pieces = lines.map((line, index) => line.replace(new RegExp(`^${mark(index)}`, 'u'), ''))
      if (pieces.every((piece, index) => piece !== lines[index])) return pieces
    }
    return undefined
  }
  // 한 줄에 이어 쓴 답은 ㄱ으로 시작하고, 기호가 항목 수만큼 한 번씩 차례대로 나와야 한다.
  const answer = text.trim()
  const find = (index: number, from = 0) =>
    search(`(?:^|(?<=[\\s,/;]))[(]?${letters[index]}(?:[).:]|(?=\\s))\\s*`, answer, from)
  const matches: RegExpExecArray[] = []
  for (let index = 0; index < count; index++) {
    const match = find(index, matches.length ? end(matches.at(-1)!) : 0)
    if (!match || (index === 0 && match.index > 0) || find(index)!.index !== match.index || find(index, end(match))) return undefined
    matches.push(match)
  }
  if (find(count)) return undefined
  return matches.map((match, index) => strip(answer.slice(end(match), matches[index + 1]?.index), ' ,/;'))
}

/** items와 순서와 길이가 같은 답을 돌려준다. 나누지 못하면 undefined이다. */
export function splitAnswer(answer: string, items: Item[]): string[] | undefined {
  const count = items.length
  const labels = items.map(item => normalize(item.label))
  let text = strip(normalize(answer).replaceAll('\r', ''), ' ')
  if (!text.trim()) return items.map(() => '')
  let pieces = splitByBits(text.trim(), items) ?? splitByOrderMarks(text, count) ?? splitByLabels(text, labels)
  if (!pieces) {
    const numbered = splitByNumbers(text.trim(), count)
    pieces = numbered.pieces
    text = numbered.unnumbered ?? text
  }
  pieces ??= splitByLines(text, items) ?? splitByPosition(joinFormula(text), count) ?? splitBySeparators(text, labels)
  // "식별자 ㄱ: …, ㄴ: …"처럼 다음 항목 이름의 앞말이 끝에 남으면 지운다.
  const labelWords = new Set(labels.flatMap(label => label.match(/[가-힣]{2,}/gu) ?? []))
  return pieces?.map((piece, index) => {
    const text = piece.replace(/\n\s*(\S+)\s*$/u, (tail, word: string) => labelWords.has(word) ? '' : tail)
    return matchSpacing(finishPiece(text, labels[index]), items[index].answer)
  })
}
