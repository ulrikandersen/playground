import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Background,
  BackgroundVariant,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  type NodeChange,
  type NodeTypes,
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import type { AskResponse, Box } from '../shared/types'
import { BoxNode, type BoxNodeType } from './BoxNode'
import { CanvasContext } from './canvas-context'
import { BOX_H, BOX_W, fanOut, rectOf } from './layout'
import { load, newId, save } from './store'

const nodeTypes: NodeTypes = { box: BoxNode }

function Canvas() {
  const [boxes, setBoxes] = useState<Box[]>(load)
  const [selected, setSelected] = useState<string[]>([])
  const [focusId, setFocusId] = useState<string | null>(null)
  const [asking, setAsking] = useState(false)
  const [question, setQuestion] = useState('')
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState<string | null>(null)
  const askInput = useRef<HTMLInputElement>(null)
  const { screenToFlowPosition } = useReactFlow()

  useEffect(() => save(boxes), [boxes])
  useEffect(() => {
    if (asking) askInput.current?.focus()
  }, [asking])

  const nodes = useMemo<BoxNodeType[]>(
    () =>
      boxes.map((box) => ({
        id: box.id,
        type: 'box',
        position: { x: box.x, y: box.y },
        data: { box },
        selected: selected.includes(box.id),
      })),
    [boxes, selected],
  )

  const onNodesChange = useCallback((changes: NodeChange<BoxNodeType>[]) => {
    const moved = new Map<string, { x: number; y: number }>()
    const removed: string[] = []
    const selects: { id: string; on: boolean }[] = []

    for (const c of changes) {
      if (c.type === 'position' && c.position) moved.set(c.id, c.position)
      else if (c.type === 'remove') removed.push(c.id)
      else if (c.type === 'select') selects.push({ id: c.id, on: c.selected })
    }

    if (moved.size || removed.length) {
      setBoxes((prev) =>
        prev
          .filter((b) => !removed.includes(b.id))
          .map((b) => {
            const p = moved.get(b.id)
            return p ? { ...b, x: p.x, y: p.y } : b
          }),
      )
    }
    if (removed.length) setSelected((prev) => prev.filter((id) => !removed.includes(id)))
    if (selects.length) {
      setSelected((prev) => {
        const next = new Set(prev)
        for (const s of selects) {
          if (s.on) next.add(s.id)
          else next.delete(s.id)
        }
        return [...next]
      })
    }
  }, [])

  const setText = useCallback((id: string, text: string) => {
    setBoxes((prev) => prev.map((b) => (b.id === id ? { ...b, text } : b)))
  }, [])

  const clearFocus = useCallback(() => setFocusId(null), [])
  const canvasApi = useMemo(() => ({ setText, focusId, clearFocus }), [setText, focusId, clearFocus])

  const addHumanBox = useCallback(
    (screen: { x: number; y: number }) => {
      const p = screenToFlowPosition(screen)
      const box: Box = {
        id: newId(),
        text: '',
        author: 'human',
        x: p.x - BOX_W / 2,
        y: p.y - BOX_H / 4,
      }
      setBoxes((prev) => [...prev, box])
      setSelected([])
      setFocusId(box.id)
    },
    [screenToFlowPosition],
  )

  const sweep = useCallback(() => {
    setBoxes((prev) => prev.filter((b) => b.author === 'human'))
    setStatus(null)
  }, [])

  const ask = useCallback(async () => {
    const selectedBoxes = boxes.filter((b) => selected.includes(b.id))
    setBusy(true)
    setStatus('thinking…')
    try {
      const res = await fetch('/api/ask', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          question,
          selection: selectedBoxes.map((b) => ({ id: b.id, text: b.text })),
          canvas: boxes.map((b) => ({ id: b.id, text: b.text, author: b.author })),
        }),
      })
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string }
        setStatus(body.error ? `failed: ${body.error}` : `failed: ${res.status}`)
        return
      }
      const data = (await res.json()) as AskResponse

      if (data.boxes.length === 0) {
        setStatus(data.note ? data.note : 'nothing to add')
        return
      }

      setBoxes((prev) => {
        const occupied = prev.map(rectOf)
        const added: Box[] = []

        // group by anchor so each cluster fans out from what it responds to
        const byAnchor = new Map<string | null, typeof data.boxes>()
        for (const p of data.boxes) {
          const list = byAnchor.get(p.nearId) ?? []
          list.push(p)
          byAnchor.set(p.nearId, list)
        }

        for (const [nearId, group] of byAnchor) {
          // An id the agent made up anchors nothing. The server drops unknown
          // ids too; the canvas doesn't take its word for it either.
          const parent = prev.find((b) => b.id === nearId)
          const anchor =
            parent ??
            prev.find((b) => b.id === selectedBoxes[0]?.id) ??
            prev[prev.length - 1] ?? { x: 0, y: 0 }
          const spots = fanOut(anchor, group.length, [...occupied, ...added.map(rectOf)])
          group.forEach((p, i) => {
            added.push({
              id: newId(),
              text: p.text,
              author: 'agent',
              x: spots[i].x,
              y: spots[i].y,
              ...(parent ? { parentId: parent.id } : {}),
            })
          })
        }

        return [...prev, ...added]
      })
      setStatus(`+${data.boxes.length}`)
      setQuestion('')
    } catch (err) {
      setStatus(`failed: ${err instanceof Error ? err.message : 'unknown'}`)
    } finally {
      setBusy(false)
    }
  }, [boxes, question, selected])

  // Escape deselects (and closes the prompt bar)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      setAsking(false)
      setSelected([])
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const agentCount = boxes.filter((b) => b.author === 'agent').length

  return (
    <CanvasContext.Provider value={canvasApi}>
      <div
        className="canvas"
        onDoubleClick={(e) => {
          const el = e.target as HTMLElement
          if (!el.classList.contains('react-flow__pane')) return
          addHumanBox({ x: e.clientX, y: e.clientY })
        }}
      >
        <ReactFlow
          nodes={nodes}
          edges={[]}
          nodeTypes={nodeTypes}
          onNodesChange={onNodesChange}
          nodesConnectable={false}
          deleteKeyCode={['Backspace', 'Delete']}
          multiSelectionKeyCode={['Shift', 'Meta']}
          selectionKeyCode="Shift"
          panOnScroll
          zoomOnDoubleClick={false}
          minZoom={0.2}
          maxZoom={2}
          proOptions={{ hideAttribution: true }}
        >
          <Background variant={BackgroundVariant.Dots} gap={22} size={1} />
        </ReactFlow>

        <div className="hud">
          {selected.length > 0 && (
            <button className="btn primary" onClick={() => setAsking((v) => !v)}>
              Ask ({selected.length})
            </button>
          )}
          <button className="btn" onClick={sweep} disabled={agentCount === 0}>
            Sweep{agentCount ? ` (${agentCount})` : ''}
          </button>
        </div>

        {asking && (
          <div className="prompt">
            <input
              ref={askInput}
              value={question}
              placeholder={
                selected.length
                  ? `ask about ${selected.length} box${selected.length > 1 ? 'es' : ''}…`
                  : 'ask…'
              }
              onChange={(e) => setQuestion(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !busy) void ask()
                // Escape falls through to the window handler: closes the bar,
                // drops the selection
                if (e.key === 'Escape') e.currentTarget.blur()
              }}
            />
            <button className="btn primary" onClick={() => void ask()} disabled={busy}>
              {busy ? '…' : 'Send'}
            </button>
            {status && <span className="status">{status}</span>}
          </div>
        )}

        {!asking && status && <div className="status floating">{status}</div>}

        {boxes.length === 0 && (
          <div className="empty">
            double-click anywhere to write
            <br />
            <span>select boxes → Ask · shift-drag to select · backspace deletes</span>
          </div>
        )}
      </div>
    </CanvasContext.Provider>
  )
}

export function App() {
  return (
    <ReactFlowProvider>
      <Canvas />
    </ReactFlowProvider>
  )
}
