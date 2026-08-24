import { useEffect, useRef } from 'react'
import type { Node, NodeProps } from '@xyflow/react'
import type { Box } from '../shared/types'
import { useCanvas } from './canvas-context'

export type BoxNodeType = Node<{ box: Box }, 'box'>

export function BoxNode({ id, data, selected }: NodeProps<BoxNodeType>) {
  const { box } = data
  const { setText, focusId, clearFocus } = useCanvas()
  const ref = useRef<HTMLTextAreaElement>(null)
  const isAgent = box.author === 'agent'

  // React Flow keeps a node hidden until it has measured it, and focus() is a
  // no-op on a hidden element — so keep trying until it actually takes.
  useEffect(() => {
    if (focusId !== id) return
    let raf = 0
    let tries = 0
    const grab = () => {
      const el = ref.current
      if (!el) return
      el.focus()
      if (document.activeElement === el) {
        clearFocus()
        return
      }
      if (tries++ < 30) raf = requestAnimationFrame(grab)
    }
    grab()
    return () => cancelAnimationFrame(raf)
  }, [focusId, id, clearFocus])

  const grow = (el: HTMLTextAreaElement) => {
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight}px`
  }

  useEffect(() => {
    if (ref.current) grow(ref.current)
  }, [])

  return (
    <div className={`box ${isAgent ? 'box-agent' : 'box-human'} ${selected ? 'box-selected' : ''}`}>
      {/* Grab here to move the box, or to select it without landing in its text
          — which is how you get a box selected for Backspace. */}
      <div className="box-grip" title="drag to move, click to select">
        <span />
      </div>

      {isAgent ? (
        <div className="box-text box-text-agent">{box.text}</div>
      ) : (
        /*
          Uncontrolled on purpose. The store is the source of truth for
          persistence and for what gets sent to the agent, but a controlled
          value drops characters whenever the re-render falls behind the
          typist. Nothing but the typist ever writes a box's text.
        */
        <textarea
          ref={ref}
          className="box-text nodrag nowheel"
          defaultValue={box.text}
          spellCheck={false}
          placeholder="type…"
          onChange={(e) => {
            grow(e.currentTarget)
            setText(id, e.currentTarget.value)
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.currentTarget.blur()
              return
            }
            // keep typing (Backspace especially) away from the canvas shortcuts
            e.stopPropagation()
          }}
        />
      )}

      {isAgent && <span className="box-tag">agent</span>}
    </div>
  )
}
