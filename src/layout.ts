export const BOX_W = 260
export const BOX_H = 116
const GAP = 20

export type Rect = { x: number; y: number; w: number; h: number }

export const rectOf = (p: { x: number; y: number }): Rect => ({
  x: p.x,
  y: p.y,
  w: BOX_W,
  h: BOX_H,
})

function hits(a: Rect, b: Rect): boolean {
  return (
    a.x < b.x + b.w + GAP &&
    a.x + a.w + GAP > b.x &&
    a.y < b.y + b.h + GAP &&
    a.y + a.h + GAP > b.y
  )
}

/**
 * Fan `count` new boxes out to the right of `anchor`, dodging anything already
 * on the canvas. Positions carry no meaning — this exists so the pile doesn't
 * stack on itself.
 */
export function fanOut(
  anchor: { x: number; y: number },
  count: number,
  occupied: Rect[],
): { x: number; y: number }[] {
  const taken = [...occupied]
  const out: { x: number; y: number }[] = []
  const step = BOX_H + GAP

  for (let i = 0; i < count; i++) {
    // centre the fan on the anchor, stagger x so it reads as a spray not a column
    const offset = i - (count - 1) / 2
    const base = {
      x: anchor.x + BOX_W + GAP * 2 + (i % 2) * 34,
      y: anchor.y + offset * step,
    }

    let spot = base
    for (let attempt = 0; attempt < 80 && taken.some((r) => hits(rectOf(spot), r)); attempt++) {
      spot =
        attempt % 6 === 5
          ? { x: spot.x + BOX_W + GAP, y: base.y } // shunt to the next column over
          : { x: spot.x, y: spot.y + step }
    }

    taken.push(rectOf(spot))
    out.push(spot)
  }

  return out
}
