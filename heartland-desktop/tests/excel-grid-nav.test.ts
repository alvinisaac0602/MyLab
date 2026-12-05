import { describe, expect, it } from 'vitest'
import {
  computeSelectionRect,
  findExcelGridTarget,
  formatClipboardGrid,
  parseClipboardGrid,
  sanitizeNumericCellValue,
  shouldNavigateHorizontally,
  type CellBox
} from '../src/renderer/src/utils/excelGridNav'

function makeBox(
  id: number,
  col: number,
  row: number,
  opts?: { colSpan?: number; tableIndex?: number; yOffset?: number }
): CellBox {
  const colSpan = opts?.colSpan ?? 1
  const tableIndex = opts?.tableIndex ?? 0
  const yOffset = opts?.yOffset ?? 0
  const left = 100 + col * 100
  const width = colSpan * 100 - 4
  const top = 50 + yOffset + row * 32
  const height = 28
  return {
    id,
    left,
    right: left + width,
    top,
    bottom: top + height,
    width,
    height,
    tableIndex
  }
}

describe('Excel-style worksheet keyboard navigation', () => {
  it('controls horizontal arrow navigation cleanly between cell-navigation mode and inline editing', () => {
    // Empty input -> navigate left/right immediately
    expect(
      shouldNavigateHorizontally({ tagName: 'INPUT', value: '', selectionStart: 0, selectionEnd: 0 }, 'left')
    ).toBe(true)
    expect(
      shouldNavigateHorizontally({ tagName: 'INPUT', value: '', selectionStart: 0, selectionEnd: 0 }, 'right')
    ).toBe(true)

    // Entire cell value highlighted (right after moving into cell) -> navigate either way
    expect(
      shouldNavigateHorizontally({ tagName: 'INPUT', value: '223.9', selectionStart: 0, selectionEnd: 5 }, 'left')
    ).toBe(true)
    expect(
      shouldNavigateHorizontally({ tagName: 'INPUT', value: '223.9', selectionStart: 0, selectionEnd: 5 }, 'right')
    ).toBe(true)

    // Caret strictly in middle of value -> allow inline cursor movement
    expect(
      shouldNavigateHorizontally({ tagName: 'INPUT', value: '223.9', selectionStart: 2, selectionEnd: 2 }, 'left')
    ).toBe(false)
    expect(
      shouldNavigateHorizontally({ tagName: 'INPUT', value: '223.9', selectionStart: 2, selectionEnd: 2 }, 'right')
    ).toBe(false)

    // Caret at start or end edge -> cross to adjacent cell in that direction
    expect(
      shouldNavigateHorizontally({ tagName: 'INPUT', value: '223.9', selectionStart: 0, selectionEnd: 0 }, 'left')
    ).toBe(true)
    expect(
      shouldNavigateHorizontally({ tagName: 'INPUT', value: '223.9', selectionStart: 5, selectionEnd: 5 }, 'right')
    ).toBe(true)

    // <SELECT> always allows left/right
    expect(
      shouldNavigateHorizontally({ tagName: 'SELECT', value: 'OK', selectionStart: null, selectionEnd: null }, 'left')
    ).toBe(true)
  })

  it('navigates Left, Right, Up, Down, Enter, and Shift+Enter across merged headers and multi-column sheets', () => {
    // Layout matching Sieve Pre-Soaking sheet:
    // Row 0: colSpan=2 header label (id 0)
    // Row 1: colSpan=2 wet mass (id 1)
    // Row 2: Tin 1 ID (id 2, col 0), Tin 2 ID (id 3, col 1)
    // Row 3: Tin 1 wet (id 4, col 0), Tin 2 wet (id 5, col 1)
    // Row 4: Tin 1 dry (id 6, col 0), Tin 2 dry (id 7, col 1)
    // Table 1 below: Dry wt. after washing (id 8, col 0, yOffset 220)
    const boxes: CellBox[] = [
      makeBox(0, 0, 0, { colSpan: 2 }),
      makeBox(1, 0, 1, { colSpan: 2 }),
      makeBox(2, 0, 2),
      makeBox(3, 1, 2),
      makeBox(4, 0, 3),
      makeBox(5, 1, 3),
      makeBox(6, 0, 4),
      makeBox(7, 1, 4),
      makeBox(8, 0, 0, { tableIndex: 1, yOffset: 220 })
    ]

    // Left & Right between Tin 1 and Tin 2
    expect(findExcelGridTarget(boxes[4], boxes, 'right')?.id).toBe(5)
    expect(findExcelGridTarget(boxes[5], boxes, 'left')?.id).toBe(4)

    // Down & Up within Tin 1 and Tin 2 columns, and across merged wet mass box
    expect(findExcelGridTarget(boxes[1], boxes, 'down')?.id).toBe(2)
    expect(findExcelGridTarget(boxes[2], boxes, 'down')?.id).toBe(4)
    expect(findExcelGridTarget(boxes[5], boxes, 'up')?.id).toBe(3)
    expect(findExcelGridTarget(boxes[3], boxes, 'up')?.id).toBe(1)

    // Enter moves down Tin 1, then wraps from bottom of Tin 1 (id 6) to top of Tin 2 (id 3)
    expect(findExcelGridTarget(boxes[4], boxes, 'enter')?.id).toBe(6)
    expect(findExcelGridTarget(boxes[6], boxes, 'enter')?.id).toBe(3)

    // From bottom of rightmost Tin 2 (id 7), Enter and Down step into Table 1 below (id 8)
    expect(findExcelGridTarget(boxes[7], boxes, 'enter')?.id).toBe(8)
    expect(findExcelGridTarget(boxes[7], boxes, 'down')?.id).toBe(8)

    // Up / Shift+Enter from Table 1 (id 8) returns to the aligned cell in Table 0 (id 6)
    expect(findExcelGridTarget(boxes[8], boxes, 'up')?.id).toBe(6)
    expect(findExcelGridTarget(boxes[8], boxes, 'shift-enter')?.id).toBe(6)
  })

  it('parses & formats Excel TSV clipboards, computes selection rectangles, and sanitizes pasted numbers', () => {
    const grid = parseClipboardGrid('21.5\t62\r\n22.0\t"note\twith tab"\r\n')
    expect(grid).toEqual([
      ['21.5', '62'],
      ['22.0', 'note\twith tab']
    ])

    const roundTrip = formatClipboardGrid(grid)
    expect(parseClipboardGrid(roundTrip)).toEqual(grid)

    expect(sanitizeNumericCellValue(' 1,245.67 ', false)).toBe('1245.67')
    expect(sanitizeNumericCellValue('46.5%', false)).toBe('46.5')
    expect(sanitizeNumericCellValue('-12.3', true)).toBe('-12.3')
    expect(sanitizeNumericCellValue('abc', false)).toBe('')

    expect(computeSelectionRect({ row: 4, col: 5 }, { row: 1, col: 2 })).toEqual({
      minRow: 1,
      maxRow: 4,
      minCol: 2,
      maxCol: 5
    })
  })
})
