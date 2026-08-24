import { createContext, useContext } from 'react'

type CanvasApi = {
  setText: (id: string, text: string) => void
  focusId: string | null
  clearFocus: () => void
}

export const CanvasContext = createContext<CanvasApi>({
  setText: () => {},
  focusId: null,
  clearFocus: () => {},
})

export const useCanvas = () => useContext(CanvasContext)
