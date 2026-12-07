// Simulates what Magic Move in Keynote does when diffing code between slides.
// 3 Modes. `Token`, or Word or Character boundaries.

import {
  Empty,
  HeckelDiff,
  Token,
  type Delete,
  type Insert,
  type Match,
  type State,
} from "./diff.ts"

// Partitions any string losslessly into words, whitespace, or punctuation/symbols.
const WORD_BOUNDARY_RE = /\w+|\s+|[^\w\s]+/g

/**
 * Variant 1: Uses tokens as-is and matches on `content` left-to-right FIFO.
 * Any unmatched token becomes a `delete` in `statesP` and an `insert` in `statesC`.
 */
export function magicMoveToken(
  previous: Token[],
  current: Token[]
): [Array<State>, Array<State>] {
  // Build a FIFO queue of previous indices per content string.
  const indexMap = new Map<string, number[]>()
  for (let i = 0; i < previous.length; i += 1) {
    const content = previous[i].content
    const indexes = indexMap.get(content)
    if (indexes) indexes.push(i)
    else indexMap.set(content, [i])
  }

  const statesP: Array<State> = Array(previous.length).fill(Empty)
  const statesC: Array<State> = Array(current.length).fill(Empty)

  // Walk `current` left-to-right and pair each token with the earliest
  // unclaimed `previous` token that has identical `content`.
  for (let i = 0; i < current.length; i += 1) {
    const token = current[i]
    const indexes = indexMap.get(token.content)
    const prevIdx = indexes && indexes.length > 0 ? indexes.shift() : undefined
    if (prevIdx !== undefined) {
      const match: Match = {
        kind: 'match',
        previousIdx: prevIdx,
        previous: previous[prevIdx],
        currentIdx: i,
        current: token,
      }
      // Propagate morphId from the matched previous token.
      token.setMorphId(previous[prevIdx].morphId())
      statesP[prevIdx] = match
      statesC[i] = match
    } else {
      const insert: Insert = {
        kind: 'insert',
        token,
        index: i,
      }
      // Mint a fresh morphId on insert.
      token.setMorphId(HeckelDiff.generateMorphId())
      statesC[i] = insert
    }
  }

  // Anything still unclaimed in `previous` is a delete.
  for (let i = 0; i < previous.length; i += 1) {
    if (statesP[i].kind === 'empty') {
      const del: Delete = {
        kind: 'delete',
        token: previous[i],
        index: i,
      }
      statesP[i] = del
    }
  }

  return [statesP, statesC]
}

/**
 * Variant 2: Diffs at the per-character level (Keynote's "By Character").
 * Synthesizes per-character tokens with accurate offsets while preserving scopes.
 */
export function magicMoveC(
  previous: Token[],
  current: Token[]
): [Array<State>, Array<State>] {
  return magicMoveToken(charTokens(previous), charTokens(current))
}

/**
 * Variant 3: Diffs at the word-boundary level (Keynote's "By Word").
 * Splits each token into words, whitespace, and punctuation while preserving scopes.
 */
export function magicMoveW(
  previous: Token[],
  current: Token[]
): [Array<State>, Array<State>] {
  return magicMoveToken(toWordTokens(previous), toWordTokens(current))
}

/**
 * Expands tokens into per-character tokens with updated line numbers and offsets.
 * Single-character tokens are returned unchanged (idempotent & reference-preserving).
 */
export function charTokens(tokens: Token[]): Token[] {
  return splitTokens(tokens, (content) => Array.from(content), 'c')
}

/**
 * Splits tokens on word boundaries (words, whitespace, punctuation separate)
 * with updated line numbers and offsets. Already-atomic tokens are returned
 * unchanged (idempotent & reference-preserving).
 */
export function toWordTokens(tokens: Token[]): Token[] {
  return splitTokens(
    tokens,
    (content) => content.match(WORD_BOUNDARY_RE) ?? [],
    'w'
  )
}

function splitTokens(
  tokens: Token[],
  split: (content: string) => string[],
  idTag: string
): Token[] {
  const out: Token[] = []
  for (const token of tokens) {
    const pieces = split(token.content)
    // Already atomic at this granularity — keep the original instance & morphId.
    if (pieces.length === 0 || (pieces.length === 1 && pieces[0] === token.content)) {
      out.push(token)
      continue
    }
    let line = token.lineNumber
    let off = token.offset
    for (let i = 0; i < pieces.length; i += 1) {
      const piece = pieces[i]
      const synth = new Token(piece, token.scopes, line, off)
      if (token._id !== undefined) {
        synth.setMorphId(`${token._id}:${idTag}${i}`)
      }
      out.push(synth)
      if (piece === '\n') {
        line += 1
        off = 0
      } else {
        off += piece.length
      }
    }
  }
  return out
}
