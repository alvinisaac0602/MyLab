import { useEffect } from 'react'

export type NavDirection = 'left' | 'right' | 'up' | 'down' | 'enter' | 'shift-enter'

export interface CellBox {
  id: number
  left: number
  right: number
  top: number
  bottom: number
  width: number
  height: number
  tableIndex: number
}

const IGNORED_INPUT_TYPES = new Set([
  'checkbox',
  'radio',
  'button',
  'submit',
  'reset',
  'file',
  'hidden',
  'range',
  'image'
])

function cx(b: CellBox): number {
  return (b.left + b.right) / 2
}

function cy(b: CellBox): number {
  return (b.top + b.bottom) / 2
}

function horizOverlap(a: CellBox, b: CellBox): boolean {
  return a.left < b.right - 2 && a.right > b.left + 2
}

export function shouldNavigateHorizontally(
  el: { value: string; selectionStart: number | null; selectionEnd: number | null; tagName: string },
  dir: 'left' | 'right'
): boolean {
  if (el.tagName.toUpperCase() === 'SELECT') return true
  if (el.selectionStart === null || el.selectionEnd === null) return true
  if (el.value.length === 0) return true
  // Whole cell selected (Excel Ready/Navigation mode immediately after moving into a cell)
  if (el.selectionStart === 0 && el.selectionEnd === el.value.length) return true
  if (dir === 'left') return el.selectionStart === 0 && el.selectionEnd === 0
  return el.selectionStart === el.value.length && el.selectionEnd === el.value.length
}

export function findExcelGridTarget(
  current: CellBox,
  candidates: CellBox[],
  direction: NavDirection
): CellBox | null {
  const others = candidates.filter((c) => c.id !== current.id)
  if (others.length === 0) return null

  const sameTable = others.filter((c) => c.tableIndex === current.tableIndex)

  if (direction === 'left' || direction === 'right') {
    const rowMatches = sameTable.filter((c) => {
      const yTol = Math.max(current.height, c.height) * 0.75
      if (Math.abs(cy(c) - cy(current)) > yTol) return false
      return direction === 'left' ? cx(c) < cx(current) - 4 : cx(c) > cx(current) + 4
    })
    if (rowMatches.length > 0) {
      rowMatches.sort((a, b) => {
        const dx = Math.abs(cx(a) - cx(current)) - Math.abs(cx(b) - cx(current))
        if (Math.abs(dx) > 1) return dx
        return Math.abs(cy(a) - cy(current)) - Math.abs(cy(b) - cy(current))
      })
      return rowMatches[0]
    }
    return null
  }

  if (direction === 'down' || direction === 'enter') {
    const belowSame = sameTable.filter((c) => cy(c) > cy(current) + 4)
    const alignedBelow = belowSame.filter((c) => horizOverlap(c, current))
    if (alignedBelow.length > 0) {
      alignedBelow.sort((a, b) => {
        const dy = cy(a) - cy(b)
        if (Math.abs(dy) > 4) return dy
        return Math.abs(cx(a) - cx(current)) - Math.abs(cx(b) - cx(current))
      })
      return alignedBelow[0]
    }

    // Enter wraps from the bottom of a column to the top of the next editable column to the right
    if (direction === 'enter') {
      const rightCols = sameTable.filter((c) => c.left >= current.right - 2)
      if (rightCols.length > 0) {
        rightCols.sort((a, b) => {
          const dx = a.left - b.left
          if (Math.abs(dx) > 8) return dx
          return cy(a) - cy(b)
        })
        return rightCols[0]
      }
    }

    // Otherwise step to the nearest table below inside the same worksheet card
    const belowOtherTables = others.filter((c) => c.tableIndex > current.tableIndex && cy(c) > cy(current) + 4)
    if (belowOtherTables.length > 0) {
      belowOtherTables.sort((a, b) => {
        const dt = a.tableIndex - b.tableIndex
        if (dt !== 0) return dt
        const dy = cy(a) - cy(b)
        if (Math.abs(dy) > 4) return dy
        const aAligned = horizOverlap(a, current) ? 0 : 1
        const bAligned = horizOverlap(b, current) ? 0 : 1
        if (aAligned !== bAligned) return aAligned - bAligned
        return a.left - b.left
      })
      return belowOtherTables[0]
    }
    return null
  }

  // 'up' or 'shift-enter'
  const aboveSame = sameTable.filter((c) => cy(c) < cy(current) - 4)
  const alignedAbove = aboveSame.filter((c) => horizOverlap(c, current))
  if (alignedAbove.length > 0) {
    alignedAbove.sort((a, b) => {
      const dy = cy(b) - cy(a)
      if (Math.abs(dy) > 4) return dy
      return Math.abs(cx(a) - cx(current)) - Math.abs(cx(b) - cx(current))
    })
    return alignedAbove[0]
  }

  // Fallback for merged headers / upper table inside the same worksheet card
  if (aboveSame.length > 0 && direction === 'up') {
    aboveSame.sort((a, b) => {
      const dy = cy(b) - cy(a)
      if (Math.abs(dy) > 4) return dy
      return Math.abs(cx(a) - cx(current)) - Math.abs(cx(b) - cx(current))
    })
    return aboveSame[0]
  }

  const aboveOtherTables = others.filter((c) => c.tableIndex < current.tableIndex && cy(c) < cy(current) - 4)
  if (aboveOtherTables.length > 0) {
    aboveOtherTables.sort((a, b) => {
      const dt = b.tableIndex - a.tableIndex
      if (dt !== 0) return dt
      const dy = cy(b) - cy(a)
      if (Math.abs(dy) > 4) return dy
      const aAligned = horizOverlap(a, current) ? 0 : 1
      const bAligned = horizOverlap(b, current) ? 0 : 1
      if (aAligned !== bAligned) return aAligned - bAligned
      return a.left - b.left
    })
    return aboveOtherTables[0]
  }

  return null
}

function getNavDirection(e: KeyboardEvent, isSelect: boolean): NavDirection | null {
  switch (e.key) {
    case 'ArrowLeft':
      return 'left'
    case 'ArrowRight':
      return 'right'
    case 'ArrowUp':
      return isSelect ? null : 'up'
    case 'ArrowDown':
      return isSelect ? null : 'down'
    case 'Enter':
      return e.shiftKey ? 'shift-enter' : 'enter'
    default:
      return null
  }
}

export function useExcelTableNavigation(): void {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return

      const target = e.target
      if (!(target instanceof HTMLInputElement || target instanceof HTMLSelectElement)) return
      if (target.disabled) return
      if (target instanceof HTMLInputElement && (target.readOnly || IGNORED_INPUT_TYPES.has(target.type.toLowerCase()))) return

      const isSelect = target instanceof HTMLSelectElement
      const direction = getNavDirection(e, isSelect)
      if (!direction) return

      const cell = target.closest('td, th')
      const table = cell?.closest('table')
      if (!cell || !table) return

      if (direction === 'left' || direction === 'right') {
        const selectionStart = target instanceof HTMLInputElement ? target.selectionStart : null
        const selectionEnd = target instanceof HTMLInputElement ? target.selectionEnd : null
        if (
          !shouldNavigateHorizontally(
            { value: target.value, selectionStart, selectionEnd, tagName: target.tagName },
            direction
          )
        ) {
          return
        }
      }

      const scope = (table.closest('.card, [data-excel-sheet]') as HTMLElement | null) ?? table
      const tablesInScope = Array.from(scope.querySelectorAll('table'))
      const tableIdxMap = new Map<HTMLTableElement, number>()
      tablesInScope.forEach((t, i) => tableIdxMap.set(t, i))

      const rawFields = Array.from(scope.querySelectorAll<HTMLInputElement | HTMLSelectElement>('input, select'))
      const fields: (HTMLInputElement | HTMLSelectElement)[] = []
      const boxes: CellBox[] = []
      let currentBox: CellBox | null = null

      for (const el of rawFields) {
        if (el.disabled) continue
        if (el instanceof HTMLInputElement && (el.readOnly || IGNORED_INPUT_TYPES.has(el.type.toLowerCase()))) continue
        const ownerTable = el.closest('td, th')?.closest('table') as HTMLTableElement | null
        if (!ownerTable) continue
        const tIdx = tableIdxMap.get(ownerTable)
        if (tIdx === undefined) continue

        const rect = el.getBoundingClientRect()
        if (rect.width <= 0 || rect.height <= 0) continue

        const id = fields.length
        const box: CellBox = {
          id,
          left: rect.left,
          right: rect.right,
          top: rect.top,
          bottom: rect.bottom,
          width: rect.width,
          height: rect.height,
          tableIndex: tIdx
        }
        fields.push(el)
        boxes.push(box)
        if (el === target) currentBox = box
      }

      if (!currentBox) return
      const nextBox = findExcelGridTarget(currentBox, boxes, direction)
      if (!nextBox) return

      e.preventDefault()
      const nextEl = fields[nextBox.id]
      nextEl.focus()
      if (nextEl instanceof HTMLInputElement) {
        try {
          nextEl.select()
        } catch {
          /* ignore non-selectable input types such as date */
        }
      }
    }

    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [])
}
