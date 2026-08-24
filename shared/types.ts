export type Author = 'human' | 'agent'

export type Box = {
  id: string
  text: string
  author: Author
  x: number
  y: number
  /** agent boxes: the id of the box this was a response to */
  parentId?: string
}

/** What the client sends to /api/ask. */
export type AskRequest = {
  question: string
  /** the boxes the human selected — the focus of the question */
  selection: { id: string; text: string }[]
  /** every box on the canvas, as background */
  canvas: { id: string; text: string; author: Author }[]
}

/** What the agent is allowed to produce: new boxes, nothing else. */
export type ProposedBox = {
  text: string
  /** id of an existing box to land near; null if the agent named nothing usable */
  nearId: string | null
}

export type AskResponse = {
  boxes: ProposedBox[]
  /** set when the agent said something outside of add_box; shown in the status line */
  note?: string
}
