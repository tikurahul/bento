import { Token, type State, type Match, type Insert, HeckelDiff } from "./diff.ts"

interface Result {
  cost: number,
  statesP: Array<State>,
  statesC: Array<State>
}

// Computes the same shortest edit path that Myers would have done, but is a lot easier to understand.
// We are actually doing a DP formulation of the Longest common subsequence problem.

export function lcsDiff(previous: Token[], current: Token[]): [Array<State>, Array<State>] {
  const cache: Map<string, Result> = new Map()
  const result = lcsMemoized(
    previous,
    current,
    0,
    0,
    cache
  )
  // Propagate morphIds and mint new ones on insert
  for (const state of result.statesC) {
    if (state.kind === 'match') {
      const match = state as Match
      match.current.setMorphId(match.previous.morphId())
    } else if (state.kind === 'insert') {
      const match = state as Insert
      match.token.setMorphId(HeckelDiff.generateMorphId())
    }
  }
  return [result.statesP, result.statesC]
}

function lcsMemoized(
  previous: Token[],
  current: Token[],
  previousIndex: number,
  currentIndex: number,
  cache: Map<string, Result>
): Result {
  // Base case
  if (previousIndex >= previous.length && currentIndex >= current.length) {
    return { cost: 0, statesP: [], statesC: [] }
  }
  const key = `key:${previousIndex}:${currentIndex}`
  // Cached case
  const memoized = cache.get(key)
  if (memoized !== undefined) return memoized
  // Insertions
  if (previousIndex >= previous.length && currentIndex < current.length) {
    const inserts: Array<State> = []
    for (let i = currentIndex; i < current.length; i += 1) {
      inserts.push({
        kind: 'insert',
        token: current[i],
        index: i
      })
    }
    const result = { cost: inserts.length, statesP: [], statesC: inserts }
    cache.set(key, result)
    return result
  }

  // Deletions
  if (currentIndex >= current.length && previousIndex < previous.length) {
    const deletions: Array<State> = []
    for (let i = previousIndex; i < previous.length; i += 1) {
      deletions.push({
        kind: 'delete',
        token: previous[i],
        index: i
      })
    }
    const result = { cost: deletions.length, statesP: deletions, statesC: [] }
    cache.set(key, result)
    return result
  }

  // Match or Branch
  const p = previous[previousIndex]
  const c = current[currentIndex]
  if (p.key() === c.key()) {
    const match: Match = {
      kind: 'match',
      previousIdx: previousIndex,
      currentIdx: currentIndex,
      previous: p,
      current: c
    }
    const remaining = lcsMemoized(previous, current, previousIndex + 1, currentIndex + 1, cache)
    const result = {
      cost: remaining.cost,
      statesP: [match, ...remaining.statesP],
      statesC: [match, ...remaining.statesC],
    }
    cache.set(key, result)
    return result
  }
  // 2 Options (Delete or Insert)
  const deleteBranch = lcsMemoized(previous, current, previousIndex + 1, currentIndex, cache)
  const insertBranch = lcsMemoized(previous, current, previousIndex, currentIndex + 1, cache)
  if (deleteBranch.cost <= insertBranch.cost) {
    const result: Result = {
      cost: deleteBranch.cost + 1,
      statesP: [{ kind: 'delete', token: previous[previousIndex], index: previousIndex }, ...deleteBranch.statesP],
      statesC: deleteBranch.statesC
    }
    cache.set(key, result)
    return result
  } else {
    const result: Result = {
      cost: insertBranch.cost + 1,
      statesP: insertBranch.statesP,
      statesC: [{ kind: 'insert', token: current[currentIndex], index: currentIndex }, ...insertBranch.statesC]
    }
    cache.set(key, result)
    return result
  }
}
