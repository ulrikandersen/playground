import express from 'express'
import Anthropic from '@anthropic-ai/sdk'
import type { AskRequest, AskResponse, ProposedBox } from '../shared/types'

const PORT = Number(process.env.PORT ?? 8787)
const MODEL = 'claude-opus-5'

const app = express()
app.use(express.json({ limit: '1mb' }))

const client = new Anthropic()

const hasCredentials = () =>
  Boolean(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN)

const SYSTEM = `You are a second pair of hands on a shared scratchpad — a canvas of untyped text boxes that a human and you both write on. The human is thinking through a feature. You are not writing the spec; you are helping them find the holes in it.

You have exactly one tool: add_box. You add boxes. You cannot edit or delete anything the human wrote, and you should not try — the canvas is theirs.

How to use it:
- Add SEVERAL SHORT boxes, not one long one. One thought per box. A box is one or two sentences, and never more than about 200 characters.
- Prefer questions over assertions. "What happens when the token expires mid-upload?" beats "You should handle token expiry."
- Say nothing when you have nothing. Calling no tools at all is a valid, respected answer. An empty response is better than filler, restating what the boxes already say, or generic advice that would fit any project.
- Do not summarize the canvas back to the human. They wrote it.
- No preamble, no headings, no numbering, no markdown. Boxes are plain text.
- Set nearId to the id of the box each new box is responding to, so it lands next to what it is about.
- Three or four good boxes is a strong answer. Ten is noise.`

function renderPrompt(req: AskRequest): string {
  const parts: string[] = []

  if (req.canvas.length > 0) {
    parts.push('# Everything on the canvas (background)')
    for (const b of req.canvas) {
      parts.push(`[${b.id}] (${b.author}) ${b.text.trim() || '(empty)'}`)
    }
  }

  parts.push('')
  if (req.selection.length > 0) {
    parts.push('# Selected — this is what the question is about')
    for (const b of req.selection) {
      parts.push(`[${b.id}] ${b.text.trim() || '(empty)'}`)
    }
  } else {
    parts.push('# Nothing is selected — the question is about the canvas as a whole.')
  }

  parts.push('')
  parts.push('# Question')
  parts.push(req.question.trim() || '(no question — react to the selection if you have something worth adding, otherwise add nothing)')

  return parts.join('\n')
}

const ADD_BOX: Anthropic.Tool = {
  name: 'add_box',
  description:
    'Put one short thought on the canvas as a new box. Call it once per thought — several small boxes, not one big one.',
  input_schema: {
    type: 'object',
    properties: {
      text: {
        type: 'string',
        description: 'The box contents. Plain text, one or two sentences, under ~200 characters.',
      },
      nearId: {
        type: 'string',
        description: 'Id of the existing box this responds to. The new box lands next to it.',
      },
    },
    required: ['text', 'nearId'],
    additionalProperties: false,
  },
  strict: true,
}

const MAX_TURNS = 3
const MAX_BOXES = 12

app.post('/api/ask', async (req, res) => {
  const body = req.body as AskRequest
  if (!body || !Array.isArray(body.canvas) || !Array.isArray(body.selection)) {
    res.status(400).json({ error: 'expected { question, selection, canvas }' })
    return
  }

  if (!hasCredentials()) {
    res.status(503).json({
      error: 'no ANTHROPIC_API_KEY — export one and restart the api process',
    })
    return
  }

  // Host-side guard rail: the only ids the agent can point at are ones that
  // already exist. Anything else it invents is dropped to null.
  const knownIds = new Set(body.canvas.map((b) => b.id))

  const messages: Anthropic.MessageParam[] = [
    { role: 'user', content: renderPrompt(body) },
  ]

  const boxes: ProposedBox[] = []
  const notes: string[] = []

  try {
    for (let turn = 0; turn < MAX_TURNS; turn++) {
      const response = await client.messages.create({
        model: MODEL,
        max_tokens: 8000,
        // A scratchpad reply should land while the thought is still warm.
        output_config: { effort: 'low' },
        system: SYSTEM,
        tools: [ADD_BOX],
        messages,
      })

      if (response.stop_reason === 'refusal') {
        res.status(200).json({
          boxes: [],
          note: 'the model declined this one',
        } satisfies AskResponse)
        return
      }

      for (const block of response.content) {
        if (block.type === 'text' && block.text.trim()) {
          notes.push(block.text.trim())
        }
        if (block.type === 'tool_use' && block.name === 'add_box') {
          // Tool inputs are already parsed JSON — never string-match them.
          const input = block.input as { text?: unknown; nearId?: unknown }
          const text = typeof input.text === 'string' ? input.text.trim() : ''
          if (!text) continue
          const nearId =
            typeof input.nearId === 'string' && knownIds.has(input.nearId)
              ? input.nearId
              : null
          boxes.push({ text, nearId })
        }
      }

      if (response.stop_reason !== 'tool_use' || boxes.length >= MAX_BOXES) break

      const toolUses = response.content.filter(
        (b): b is Anthropic.ToolUseBlock => b.type === 'tool_use',
      )
      messages.push({ role: 'assistant', content: response.content })
      messages.push({
        role: 'user',
        content: toolUses.map((b) => ({
          type: 'tool_result' as const,
          tool_use_id: b.id,
          content: 'added',
        })),
      })
    }

    const payload: AskResponse = { boxes: boxes.slice(0, MAX_BOXES) }
    // Only surface prose when it is all the agent gave us; otherwise the boxes
    // are the answer and the prose is throat-clearing.
    if (payload.boxes.length === 0 && notes.length > 0) {
      payload.note = notes.join(' ')
    }
    res.json(payload)
  } catch (err) {
    const status = err instanceof Anthropic.APIError ? (err.status ?? 500) : 500
    const message = err instanceof Error ? err.message : 'unknown error'
    console.error('[ask]', message)
    res.status(status).json({ error: message })
  }
})

app.listen(PORT, () => {
  if (!process.env.ANTHROPIC_API_KEY) {
    console.warn('ANTHROPIC_API_KEY is not set — /api/ask will fail until it is.')
  }
  console.log(`api on http://localhost:${PORT}`)
})
