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

export interface GridCoord {
  row: number
  col: number
}

export interface SelectionRect {
  minRow: number
  maxRow: number
  minCol: number
  maxCol: number
}

type SpreadsheetControl = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement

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

export function sanitizeNumericCellValue(raw: string, allowNegative = true): string {
  const cleaned = raw
    .trim()
    .replace(/,/g, '')
    .replace(/\u2212/g, '-')
    .replace(/%$/, '')
    .trim()
  if (cleaned === '') return ''
  const pattern = allowNegative ? /^-?\d*\.?\d*$/ : /^\d*\.?\d*$/
  if (pattern.test(cleaned)) return cleaned
  const n = Number(cleaned)
  if (!Number.isFinite(n)) return ''
  if (!allowNegative && n < 0) return String(Math.abs(n))
  return String(n)
}

/**
 * Parses clipboard TSV/CSV-like spreadsheet text from Excel or Google Sheets into a 2D grid.
 * Handles CRLF/LF line endings, tab-delimited columns, and optional double-quoted cells.
 */
export function parseClipboardGrid(text: string): string[][] {
  if (!text) return []
  const normalized = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n')
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let inQuotes = false

  for (let i = 0; i < normalized.length; i++) {
    const ch = normalized[i]
    if (inQuotes) {
      if (ch === '"') {
        if (normalized[i + 1] === '"') {
          cell += '"'
          i += 1
        } else {
          inQuotes = false
        }
      } else {
        cell += ch
      }
    } else if (ch === '"' && cell.length === 0) {
      inQuotes = true
    } else if (ch === '\t') {
      row.push(cell)
      cell = ''
    } else if (ch === '\n') {
      row.push(cell)
      rows.push(row)
      row = []
      cell = ''
    } else {
      cell += ch
    }
  }
  row.push(cell)
  rows.push(row)

  // Drop trailing empty line added by Excel on copy
  if (rows.length > 1 && rows[rows.length - 1].length === 1 && rows[rows.length - 1][0] === '') {
    rows.pop()
  }
  return rows
}

/**
 * Formats a 2D cell matrix into Excel-compatible tab-separated text.
 */
export function formatClipboardGrid(rows: string[][]): string {
  return rows
    .map((r) =>
      r
        .map((val) => {
          if (val.includes('\t') || val.includes('\n') || val.includes('"')) {
            return `"${val.replace(/"/g, '""')}"`
          }
          return val
        })
        .join('\t')
    )
    .join('\n')
}

export function computeSelectionRect(anchor: GridCoord, focus: GridCoord): SelectionRect {
  return {
    minRow: Math.min(anchor.row, focus.row),
    maxRow: Math.max(anchor.row, focus.row),
    minCol: Math.min(anchor.col, focus.col),
    maxCol: Math.max(anchor.col, focus.col)
  }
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

function getNavDirection(e: KeyboardEvent, isSelectOrTextarea: boolean): NavDirection | null {
  switch (e.key) {
    case 'ArrowLeft':
      return 'left'
    case 'ArrowRight':
      return 'right'
    case 'ArrowUp':
      return isSelectOrTextarea ? null : 'up'
    case 'ArrowDown':
      return isSelectOrTextarea ? null : 'down'
    case 'Enter':
      return isSelectOrTextarea ? null : e.shiftKey ? 'shift-enter' : 'enter'
    default:
      return null
  }
}

function isEditableControl(el: EventTarget | null): el is SpreadsheetControl {
  if (!(el instanceof HTMLInputElement || el instanceof HTMLSelectElement || el instanceof HTMLTextAreaElement)) {
    return false
  }
  if (el.disabled) return false
  if (el instanceof HTMLInputElement && (el.readOnly || IGNORED_INPUT_TYPES.has(el.type.toLowerCase()))) return false
  if (el instanceof HTMLTextAreaElement && el.readOnly) return false
  return true
}

function getControlValue(el: SpreadsheetControl): string {
  return el.value ?? ''
}

function setReactControlValue(el: SpreadsheetControl, rawValue: string): void {
  if (el instanceof HTMLSelectElement) {
    const lower = rawValue.trim().toLowerCase()
    const match = Array.from(el.options).find(
      (o) => o.value.toLowerCase() === lower || o.text.trim().toLowerCase() === lower
    )
    if (!match) return
    const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')?.set
    setter?.call(el, match.value)
    el.dispatchEvent(new Event('change', { bubbles: true }))
    return
  }

  const nextValue =
    el instanceof HTMLInputElement && (el.type === 'number' || el.inputMode === 'decimal')
      ? sanitizeNumericCellValue(rawValue, true)
      : rawValue

  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
  const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set
  setter?.call(el, nextValue)
  el.dispatchEvent(new Event('input', { bubbles: true }))
  el.dispatchEvent(new Event('change', { bubbles: true }))
}

interface ScannedCell {
  el: SpreadsheetControl
  box: CellBox
  row: number
  col: number
}

function scanTableScope(table: HTMLTableElement, includeAllInCard = true): ScannedCell[] {
  const scope = includeAllInCard
    ? ((table.closest('.card, [data-excel-sheet]') as HTMLElement | null) ?? table)
    : table
  const tablesInScope = Array.from(scope.querySelectorAll('table'))
  const tableIdxMap = new Map<HTMLTableElement, number>()
  tablesInScope.forEach((t, i) => tableIdxMap.set(t, i))

  const rawFields = Array.from(scope.querySelectorAll<SpreadsheetControl>('input, select, textarea'))
  const scanned: ScannedCell[] = []

  for (const el of rawFields) {
    if (!isEditableControl(el)) continue
    const ownerTable = el.closest('td, th')?.closest('table') as HTMLTableElement | null
    if (!ownerTable) continue
    const tIdx = tableIdxMap.get(ownerTable)
    if (tIdx === undefined) continue

    const rect = el.getBoundingClientRect()
    if (rect.width <= 0 || rect.height <= 0) continue

    const id = scanned.length
    scanned.push({
      el,
      row: Math.round((rect.top + rect.bottom) / 2),
      col: Math.round((rect.left + rect.right) / 2),
      box: {
        id,
        left: rect.left,
        right: rect.right,
        top: rect.top,
        bottom: rect.bottom,
        width: rect.width,
        height: rect.height,
        tableIndex: tIdx
      }
    })
  }

  return scanned
}

/** Builds dense visual row/col coordinates within a single table for range copy/paste/fill. */
function buildSingleTableMatrix(table: HTMLTableElement): {
  grid: (SpreadsheetControl | null)[][]
  coordByEl: Map<SpreadsheetControl, GridCoord>
} {
  const cells = scanTableScope(table, false)
  if (cells.length === 0) return { grid: [], coordByEl: new Map() }

  // Cluster by y-center into visual rows
  const sortedByY = [...cells].sort((a, b) => a.row - b.row || a.col - b.col)
  const rowBands: { y: number; items: ScannedCell[] }[] = []
  for (const c of sortedByY) {
    const band = rowBands.find((b) => Math.abs(b.y - c.row) <= Math.max(12, c.box.height * 0.5))
    if (band) {
      band.items.push(c)
    } else {
      rowBands.push({ y: c.row, items: [c] })
    }
  }

  // Cluster by x-center into visual columns
  const sortedByX = [...cells].sort((a, b) => a.col - b.col)
  const colCenters: number[] = []
  for (const c of sortedByX) {
    const existing = colCenters.find((x) => Math.abs(x - c.col) <= Math.max(18, c.box.width * 0.45))
    if (existing === undefined) colCenters.push(c.col)
  }
  colCenters.sort((a, b) => a - b)

  const grid: (SpreadsheetControl | null)[][] = rowBands.map(() =>
    new Array<SpreadsheetControl | null>(colCenters.length).fill(null)
  )
  const coordByEl = new Map<SpreadsheetControl, GridCoord>()

  rowBands.forEach((band, rIdx) => {
    for (const c of band.items) {
      let bestCol = 0
      let bestDist = Infinity
      colCenters.forEach((cxVal, cIdx) => {
        const dist = Math.abs(c.col - cxVal)
        if (dist < bestDist) {
          bestDist = dist
          bestCol = cIdx
        }
      })
      grid[rIdx][bestCol] = c.el
      coordByEl.set(c.el, { row: rIdx, col: bestCol })
    }
  })

  return { grid, coordByEl }
}

/**
 * Global Excel-grade keyboard navigation, multi-cell range selection, TSV clipboard copy/paste,
 * Fill Down (Ctrl+D), Fill Right (Ctrl+R), clear (Delete), and Undo (Ctrl+Z) across all tables
 * in the application.
 */
export function useExcelTableNavigation(): void {
  useEffect(() => {
    let selectedSet = new Set<SpreadsheetControl>()
    let anchorTable: HTMLTableElement | null = null
    let anchorCoord: GridCoord | null = null
    let focusCoord: GridCoord | null = null
    let isDragging = false

    const undoStack: { entries: { el: SpreadsheetControl; prev: string }[] }[] = []

    const clearSelection = () => {
      for (const el of selectedSet) {
        el.removeAttribute('data-excel-selected')
        el.closest('td, th')?.removeAttribute('data-excel-selected')
      }
      selectedSet.clear()
      anchorCoord = null
      focusCoord = null
    }

    const applyRangeSelection = (table: HTMLTableElement, a: GridCoord, b: GridCoord) => {
      for (const el of selectedSet) {
        el.removeAttribute('data-excel-selected')
        el.closest('td, th')?.removeAttribute('data-excel-selected')
      }
      selectedSet.clear()
      anchorTable = table
      anchorCoord = a
      focusCoord = b

      const { grid } = buildSingleTableMatrix(table)
      const rect = computeSelectionRect(a, b)
      for (let r = rect.minRow; r <= rect.maxRow; r++) {
        for (let c = rect.minCol; c <= rect.maxCol; c++) {
          const ctrl = grid[r]?.[c]
          if (ctrl) {
            selectedSet.add(ctrl)
            ctrl.setAttribute('data-excel-selected', 'true')
            ctrl.closest('td, th')?.setAttribute('data-excel-selected', 'true')
          }
        }
      }
    }

    const applyValueBatch = (updates: { el: SpreadsheetControl; next: string }[]) => {
      if (updates.length === 0) return
      const undoEntries = updates.map((u) => ({ el: u.el, prev: getControlValue(u.el) }))
      undoStack.push({ entries: undoEntries })
      if (undoStack.length > 25) undoStack.shift()
      for (const u of updates) {
        setReactControlValue(u.el, u.next)
      }
    }

    const getSelectionOrderedControls = (): { table: HTMLTableElement; rect: SelectionRect; grid: (SpreadsheetControl | null)[][] } | null => {
      if (!anchorTable || !anchorCoord || !focusCoord || !document.contains(anchorTable)) return null
      const { grid } = buildSingleTableMatrix(anchorTable)
      return { table: anchorTable, rect: computeSelectionRect(anchorCoord, focusCoord), grid }
    }

    const writeTsvToClipboard = async (text: string): Promise<void> => {
      try {
        await navigator.clipboard.writeText(text)
      } catch {
        const ta = document.createElement('textarea')
        ta.value = text
        ta.style.position = 'fixed'
        ta.style.left = '-9999px'
        document.body.appendChild(ta)
        ta.select()
        document.execCommand('copy')
        ta.remove()
      }
    }

    const onMouseDown = (e: MouseEvent) => {
      if (e.button !== 0) return
      const target = e.target
      if (!isEditableControl(target)) {
        clearSelection()
        return
      }
      const table = target.closest('td, th')?.closest('table') as HTMLTableElement | null
      if (!table) {
        clearSelection()
        return
      }
      const { coordByEl } = buildSingleTableMatrix(table)
      const coord = coordByEl.get(target)
      if (!coord) {
        clearSelection()
        return
      }

      if (e.shiftKey && anchorTable === table && anchorCoord) {
        e.preventDefault()
        applyRangeSelection(table, anchorCoord, coord)
        target.focus()
        return
      }

      clearSelection()
      anchorTable = table
      anchorCoord = coord
      focusCoord = coord
      isDragging = true
    }

    const onMouseOver = (e: MouseEvent) => {
      if (!isDragging || !anchorTable || !anchorCoord) return
      const rawTarget = e.target instanceof Element ? e.target : null
      const ctrl = rawTarget?.closest('td, th')?.querySelector<SpreadsheetControl>('input, select, textarea')
      if (!ctrl || !isEditableControl(ctrl)) return
      const table = ctrl.closest('td, th')?.closest('table') as HTMLTableElement | null
      if (table !== anchorTable) return
      const { coordByEl } = buildSingleTableMatrix(table)
      const coord = coordByEl.get(ctrl)
      if (!coord) return
      if (coord.row !== anchorCoord.row || coord.col !== anchorCoord.col || selectedSet.size > 0) {
        applyRangeSelection(table, anchorCoord, coord)
      }
    }

    const onMouseUp = () => {
      isDragging = false
    }

    const onCopyOrCut = (e: ClipboardEvent, isCut: boolean) => {
      if (selectedSet.size <= 1) return
      const sel = getSelectionOrderedControls()
      if (!sel) return
      e.preventDefault()
      const rows: string[][] = []
      const clearUpdates: { el: SpreadsheetControl; next: string }[] = []
      for (let r = sel.rect.minRow; r <= sel.rect.maxRow; r++) {
        const line: string[] = []
        for (let c = sel.rect.minCol; c <= sel.rect.maxCol; c++) {
          const ctrl = sel.grid[r]?.[c]
          line.push(ctrl ? getControlValue(ctrl) : '')
          if (isCut && ctrl && !(ctrl instanceof HTMLSelectElement)) {
            clearUpdates.push({ el: ctrl, next: '' })
          }
        }
        rows.push(line)
      }
      const tsv = formatClipboardGrid(rows)
      if (e.clipboardData) {
        e.clipboardData.setData('text/plain', tsv)
      } else {
        void writeTsvToClipboard(tsv)
      }
      if (isCut && clearUpdates.length > 0) {
        applyValueBatch(clearUpdates)
      }
    }

    const handleCopy = (e: ClipboardEvent) => onCopyOrCut(e, false)
    const handleCut = (e: ClipboardEvent) => onCopyOrCut(e, true)

    const onPaste = (e: ClipboardEvent) => {
      if (e.defaultPrevented) return
      const target = e.target
      if (!isEditableControl(target)) return
      const rawText = e.clipboardData?.getData('text/plain') ?? ''
      if (!rawText) return

      const table = target.closest('td, th')?.closest('table') as HTMLTableElement | null
      if (!table) return

      const gridValues = parseClipboardGrid(rawText)
      if (gridValues.length === 0) return

      // Let normal partial-text paste work inside a single cell when clipboard is a plain 1x1 string
      // and no multi-cell selection is active (except decimal inputs where NumInput sanitizes Excel numbers).
      const isSingleClipboardCell = gridValues.length === 1 && gridValues[0].length === 1
      if (isSingleClipboardCell && selectedSet.size <= 1) {
        if (target instanceof HTMLInputElement && (target.type === 'number' || target.inputMode === 'decimal')) {
          const sanitized = sanitizeNumericCellValue(gridValues[0][0], true)
          if (sanitized !== gridValues[0][0]) {
            e.preventDefault()
            const cur = target.value
            const s = target.selectionStart ?? cur.length
            const end = target.selectionEnd ?? cur.length
            const merged = s === 0 && end === cur.length ? sanitized : cur.slice(0, s) + sanitized + cur.slice(end)
            setReactControlValue(target, merged)
          }
        }
        return
      }

      e.preventDefault()
      const { grid, coordByEl } = buildSingleTableMatrix(table)
      const updates: { el: SpreadsheetControl; next: string }[] = []

      if (isSingleClipboardCell && selectedSet.size > 1) {
        const val = gridValues[0][0]
        const sel = getSelectionOrderedControls()
        if (sel) {
          for (let r = sel.rect.minRow; r <= sel.rect.maxRow; r++) {
            for (let c = sel.rect.minCol; c <= sel.rect.maxCol; c++) {
              const ctrl = sel.grid[r]?.[c]
              if (ctrl) updates.push({ el: ctrl, next: val })
            }
          }
        }
      } else {
        const start = (selectedSet.size > 1 && anchorTable === table ? anchorCoord : null) ?? coordByEl.get(target)
        if (!start) return
        for (let rOff = 0; rOff < gridValues.length; rOff++) {
          const rowVals = gridValues[rOff]
          for (let cOff = 0; cOff < rowVals.length; cOff++) {
            const dest = grid[start.row + rOff]?.[start.col + cOff]
            if (dest) updates.push({ el: dest, next: rowVals[cOff] })
          }
        }
        const endCoord: GridCoord = {
          row: Math.min(grid.length - 1, start.row + gridValues.length - 1),
          col: start.col + Math.max(0, (gridValues[0]?.length ?? 1) - 1)
        }
        applyRangeSelection(table, start, endCoord)
      }

      applyValueBatch(updates)
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.isComposing) return
      const mod = e.ctrlKey || e.metaKey

      // Ctrl+Z: undo last multi-cell batch paste/fill/clear if applicable
      if (mod && !e.shiftKey && e.key.toLowerCase() === 'z' && undoStack.length > 0 && selectedSet.size > 1) {
        e.preventDefault()
        const top = undoStack.pop()!
        for (const entry of top.entries) {
          if (document.contains(entry.el)) setReactControlValue(entry.el, entry.prev)
        }
        return
      }

      if (e.key === 'Escape' && selectedSet.size > 0) {
        clearSelection()
        return
      }

      const target = e.target
      if (!isEditableControl(target)) return
      const cell = target.closest('td, th')
      const table = cell?.closest('table') as HTMLTableElement | null
      if (!cell || !table) return

      // Clear multi-cell selection on Delete / Backspace
      if ((e.key === 'Delete' || e.key === 'Backspace') && selectedSet.size > 1) {
        e.preventDefault()
        const sel = getSelectionOrderedControls()
        if (sel) {
          const updates: { el: SpreadsheetControl; next: string }[] = []
          for (let r = sel.rect.minRow; r <= sel.rect.maxRow; r++) {
            for (let c = sel.rect.minCol; c <= sel.rect.maxCol; c++) {
              const ctrl = sel.grid[r]?.[c]
              if (ctrl && !(ctrl instanceof HTMLSelectElement)) {
                updates.push({ el: ctrl, next: '' })
              }
            }
          }
          applyValueBatch(updates)
        }
        return
      }

      // Ctrl+D (Fill Down) & Ctrl+R (Fill Right)
      if (mod && !e.altKey && (e.key.toLowerCase() === 'd' || e.key.toLowerCase() === 'r')) {
        e.preventDefault()
        const fillRight = e.key.toLowerCase() === 'r'
        const { grid, coordByEl } = buildSingleTableMatrix(table)
        const updates: { el: SpreadsheetControl; next: string }[] = []

        if (selectedSet.size > 1 && anchorTable === table && anchorCoord && focusCoord) {
          const rect = computeSelectionRect(anchorCoord, focusCoord)
          if (fillRight) {
            for (let r = rect.minRow; r <= rect.maxRow; r++) {
              const src = grid[r]?.[rect.minCol]
              if (!src) continue
              const val = getControlValue(src)
              for (let c = rect.minCol + 1; c <= rect.maxCol; c++) {
                const dest = grid[r]?.[c]
                if (dest) updates.push({ el: dest, next: val })
              }
            }
          } else {
            for (let c = rect.minCol; c <= rect.maxCol; c++) {
              const src = grid[rect.minRow]?.[c]
              if (!src) continue
              const val = getControlValue(src)
              for (let r = rect.minRow + 1; r <= rect.maxRow; r++) {
                const dest = grid[r]?.[c]
                if (dest) updates.push({ el: dest, next: val })
              }
            }
          }
        } else {
          const cur = coordByEl.get(target)
          if (cur) {
            const src = fillRight ? grid[cur.row]?.[cur.col - 1] : grid[cur.row - 1]?.[cur.col]
            if (src) updates.push({ el: target, next: getControlValue(src) })
          }
        }
        applyValueBatch(updates)
        return
      }

      // Ctrl+Home / Ctrl+End: jump to first or last cell in table
      if (mod && (e.key === 'Home' || e.key === 'End')) {
        const scanned = scanTableScope(table, false)
        if (scanned.length === 0) return
        e.preventDefault()
        clearSelection()
        const dest = e.key === 'Home' ? scanned[0].el : scanned[scanned.length - 1].el
        dest.focus()
        if (dest instanceof HTMLInputElement || dest instanceof HTMLTextAreaElement) {
          try {
            dest.select()
          } catch {
            /* ignore */
          }
        }
        return
      }

      if (mod || e.altKey) return

      // Shift+Arrow range selection across adjacent table cells
      if (
        e.shiftKey &&
        (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'ArrowUp' || e.key === 'ArrowDown')
      ) {
        const { grid, coordByEl } = buildSingleTableMatrix(table)
        const startAnchor = (anchorTable === table ? anchorCoord : null) ?? coordByEl.get(target)
        const curFocus = (anchorTable === table ? focusCoord : null) ?? coordByEl.get(target)
        if (!startAnchor || !curFocus) return

        const dRow = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0
        const dCol = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
        let nr = curFocus.row + dRow
        let nc = curFocus.col + dCol
        // Step over any empty/gap slot in the direction of motion
        while (nr >= 0 && nr < grid.length && nc >= 0 && nc < (grid[0]?.length ?? 0) && !grid[nr]?.[nc]) {
          nr += dRow
          nc += dCol
        }
        const dest = grid[nr]?.[nc]
        if (dest) {
          e.preventDefault()
          applyRangeSelection(table, startAnchor, { row: nr, col: nc })
          dest.focus()
        }
        return
      }

      if (e.shiftKey && e.key !== 'Enter') return

      const isSelectOrTextarea = target instanceof HTMLSelectElement || target instanceof HTMLTextAreaElement
      const direction = getNavDirection(e, isSelectOrTextarea)
      if (!direction) return

      if (direction === 'left' || direction === 'right') {
        const selectionStart =
          target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement ? target.selectionStart : null
        const selectionEnd =
          target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement ? target.selectionEnd : null
        if (
          !shouldNavigateHorizontally(
            { value: target.value, selectionStart, selectionEnd, tagName: target.tagName },
            direction
          )
        ) {
          return
        }
      }

      const scanned = scanTableScope(table, true)
      const currentEntry = scanned.find((s) => s.el === target)
      if (!currentEntry) return

      const nextBox = findExcelGridTarget(
        currentEntry.box,
        scanned.map((s) => s.box),
        direction
      )
      if (!nextBox) return

      e.preventDefault()
      clearSelection()
      const nextEl = scanned[nextBox.id].el
      nextEl.focus()
      if (nextEl instanceof HTMLInputElement || nextEl instanceof HTMLTextAreaElement) {
        try {
          nextEl.select()
        } catch {
          /* ignore non-selectable input types such as date */
        }
      }
    }

    document.addEventListener('mousedown', onMouseDown)
    document.addEventListener('mouseover', onMouseOver)
    document.addEventListener('mouseup', onMouseUp)
    document.addEventListener('copy', handleCopy)
    document.addEventListener('cut', handleCut)
    document.addEventListener('paste', onPaste)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('mousedown', onMouseDown)
      document.removeEventListener('mouseover', onMouseOver)
      document.removeEventListener('mouseup', onMouseUp)
      document.removeEventListener('copy', handleCopy)
      document.removeEventListener('cut', handleCut)
      document.removeEventListener('paste', onPaste)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [])
}
