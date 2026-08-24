import type { Box } from '../shared/types'

const KEY = 'scratchpad.v1'

export function load(): Box[] {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.filter(
      (b): b is Box =>
        b &&
        typeof b.id === 'string' &&
        typeof b.text === 'string' &&
        (b.author === 'human' || b.author === 'agent') &&
        typeof b.x === 'number' &&
        typeof b.y === 'number',
    )
  } catch {
    return []
  }
}

export function save(boxes: Box[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(boxes))
  } catch {
    // out of quota, private mode, whatever — the session just isn't durable
  }
}

export function newId(): string {
  return crypto.randomUUID?.() ?? `b${Math.random().toString(36).slice(2, 10)}`
}
