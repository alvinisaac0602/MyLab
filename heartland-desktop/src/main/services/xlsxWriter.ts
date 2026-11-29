import { deflateRawSync } from 'node:zlib'

export type XlsxStyleId = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9
// Style index legend in xl/styles.xml:
// 0 = Default unstyled
// 1 = Organization Banner (bold 13pt, navy text, light slate fill)
// 2 = Controlled Header Meta (bold 9pt, slate border, soft slate fill)
// 3 = Sheet Section Title (bold 11pt, white on dark navy)
// 4 = Table Column Header (bold 9pt white on #1e3a5f, wrapped, thin borders)
// 5 = Body Text Cell (9pt, left/top aligned, wrapped, thin border)
// 6 = Body Numeric Cell (9pt, right aligned, 0.## / #,##0.## or general, thin border)
// 7 = Alert Red Cell (9pt bold dark red #991b1b on #fee2e2, thin border)
// 8 = Warning Amber Cell (9pt bold amber #92400e on #fef3c7, thin border)
// 9 = Totals Row Cell (bold 9.5pt navy on #e2e8f0, top thin / bottom double border)

export interface XlsxCell {
  value: string | number | null | undefined
  formula?: string
  style?: XlsxStyleId
}

export interface XlsxSheet {
  name: string
  columns: number[]
  merges?: string[] // e.g. ['A1:L1', 'M1:P1']
  freezeRow?: number // number of top rows to freeze (e.g. 6 -> freeze rows 1..6, topLeftCell A7)
  autoFilter?: string // e.g. 'A6:P6'
  rows: (XlsxCell | string | number | null | undefined)[][]
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let i = 0; i < 256; i++) {
    let c = i
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    }
    table[i] = c >>> 0
  }
  return table
})()

function crc32(buf: Buffer): number {
  let c = 0xffffffff
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8)
  }
  return (c ^ 0xffffffff) >>> 0
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '')
}

export function colLetter(zeroBasedIndex: number): string {
  let n = zeroBasedIndex + 1
  let s = ''
  while (n > 0) {
    const rem = (n - 1) % 26
    s = String.fromCharCode(65 + rem) + s
    n = Math.floor((n - 1) / 26)
  }
  return s
}

function sanitizeSheetName(name: string, used: Set<string>): string {
  const cleaned = name.replace(/[\\/*?:[\]]/g, ' ').trim().slice(0, 31) || 'Sheet'
  let candidate = cleaned
  let n = 2
  while (used.has(candidate.toLowerCase())) {
    const suffix = ` ${n++}`
    candidate = cleaned.slice(0, 31 - suffix.length) + suffix
  }
  used.add(candidate.toLowerCase())
  return candidate
}

function buildStylesXml(): string {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <numFmts count="1">
    <numFmt numFmtId="164" formatCode="#,##0.##"/>
  </numFmts>
  <fonts count="7">
    <font><sz val="10"/><name val="Calibri"/><color rgb="FF0F172A"/></font>
    <font><b/><sz val="13"/><name val="Calibri"/><color rgb="FF0F172A"/></font>
    <font><b/><sz val="9"/><name val="Calibri"/><color rgb="FF334155"/></font>
    <font><b/><sz val="11"/><name val="Calibri"/><color rgb="FFFFFFFF"/></font>
    <font><b/><sz val="9"/><name val="Calibri"/><color rgb="FFFFFFFF"/></font>
    <font><b/><sz val="9"/><name val="Calibri"/><color rgb="FF991B1B"/></font>
    <font><b/><sz val="9"/><name val="Calibri"/><color rgb="FF92400E"/></font>
  </fonts>
  <fills count="8">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFF1F5F9"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF0F172A"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF1E3A5F"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFFEE2E2"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFFEF3C7"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFE2E8F0"/></patternFill></fill>
  </fills>
  <borders count="3">
    <border><left/><right/><top/><bottom/><diagonal/></border>
    <border>
      <left style="thin"><color rgb="FFCBD5E1"/></left>
      <right style="thin"><color rgb="FFCBD5E1"/></right>
      <top style="thin"><color rgb="FFCBD5E1"/></top>
      <bottom style="thin"><color rgb="FFCBD5E1"/></bottom>
      <diagonal/>
    </border>
    <border>
      <left style="thin"><color rgb="FF94A3B8"/></left>
      <right style="thin"><color rgb="FF94A3B8"/></right>
      <top style="thin"><color rgb="FF334155"/></top>
      <bottom style="double"><color rgb="FF334155"/></bottom>
      <diagonal/>
    </border>
  </borders>
  <cellStyleXfs count="1">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0"/>
  </cellStyleXfs>
  <cellXfs count="10">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
    <xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="2" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="3" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf>
    <xf numFmtId="0" fontId="4" fillId="4" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="top" wrapText="1"/></xf>
    <xf numFmtId="164" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="top"/></xf>
    <xf numFmtId="0" fontId="5" fillId="5" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="top" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="6" fillId="6" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="top" wrapText="1"/></xf>
    <xf numFmtId="164" fontId="2" fillId="7" borderId="2" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
  </cellXfs>
  <cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`
}

function buildWorksheetXml(sheet: XlsxSheet): string {
  const parts: string[] = [
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
  ]

  if (sheet.freezeRow && sheet.freezeRow > 0) {
    const topLeft = `A${sheet.freezeRow + 1}`
    parts.push(
      `<sheetViews><sheetView workbookViewId="0"><pane ySplit="${sheet.freezeRow}" topLeftCell="${topLeft}" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>`
    )
  } else {
    parts.push('<sheetViews><sheetView workbookViewId="0"/></sheetViews>')
  }

  parts.push('<sheetFormatPr defaultRowHeight="18"/>')

  if (sheet.columns.length > 0) {
    parts.push('<cols>')
    sheet.columns.forEach((w, idx) => {
      const colNum = idx + 1
      parts.push(`<col min="${colNum}" max="${colNum}" width="${w}" customWidth="1"/>`)
    })
    parts.push('</cols>')
  }

  parts.push('<sheetData>')
  sheet.rows.forEach((row, rIdx) => {
    const rNum = rIdx + 1
    const heightAttr = rIdx === 0 ? ' ht="26" customHeight="1"' : rIdx === 4 ? ' ht="22" customHeight="1"' : rIdx === 5 ? ' ht="28" customHeight="1"' : ''
    parts.push(`<row r="${rNum}"${heightAttr}>`)
    row.forEach((rawCell, cIdx) => {
      const cell: XlsxCell =
        rawCell && typeof rawCell === 'object' && ('value' in rawCell || 'formula' in rawCell)
          ? rawCell
          : { value: rawCell as string | number | null | undefined, style: 5 }

      const ref = `${colLetter(cIdx)}${rNum}`
      const style = cell.style ?? 5
      if (cell.formula) {
        const cached = typeof cell.value === 'number' && Number.isFinite(cell.value) ? `<v>${cell.value}</v>` : ''
        parts.push(`<c r="${ref}" s="${style}"><f>${escapeXml(cell.formula)}</f>${cached}</c>`)
      } else if (typeof cell.value === 'number' && Number.isFinite(cell.value)) {
        parts.push(`<c r="${ref}" s="${style}" t="n"><v>${cell.value}</v></c>`)
      } else if (cell.value !== null && cell.value !== undefined && String(cell.value) !== '') {
        parts.push(`<c r="${ref}" s="${style}" t="inlineStr"><is><t>${escapeXml(String(cell.value))}</t></is></c>`)
      } else if (style !== 0) {
        parts.push(`<c r="${ref}" s="${style}"/>`)
      }
    })
    parts.push('</row>')
  })
  parts.push('</sheetData>')

  if (sheet.autoFilter) {
    parts.push(`<autoFilter ref="${escapeXml(sheet.autoFilter)}"/>`)
  }

  if (sheet.merges && sheet.merges.length > 0) {
    parts.push(`<mergeCells count="${sheet.merges.length}">`)
    for (const m of sheet.merges) {
      parts.push(`<mergeCell ref="${escapeXml(m)}"/>`)
    }
    parts.push('</mergeCells>')
  }

  parts.push('<pageSetup paperSize="9" orientation="landscape"/>')
  parts.push('</worksheet>')
  return parts.join('')
}

function buildZipBuffer(entries: { name: string; data: Buffer }[]): Buffer {
  const localChunks: Buffer[] = []
  const centralChunks: Buffer[] = []
  let offset = 0

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name, 'utf8')
    const compressed = deflateRawSync(entry.data)
    const crc = crc32(entry.data)

    const localHeader = Buffer.alloc(30)
    localHeader.writeUInt32LE(0x04034b50, 0) // Local file header signature
    localHeader.writeUInt16LE(20, 4) // Version needed to extract (2.0)
    localHeader.writeUInt16LE(0x0800, 6) // UTF-8 filename flag
    localHeader.writeUInt16LE(8, 8) // Compression method: 8 = deflate
    localHeader.writeUInt16LE(0, 10) // Mod time
    localHeader.writeUInt16LE(0x5421, 12) // Mod date
    localHeader.writeUInt32LE(crc, 14)
    localHeader.writeUInt32LE(compressed.length, 18)
    localHeader.writeUInt32LE(entry.data.length, 22)
    localHeader.writeUInt16LE(nameBuf.length, 26)
    localHeader.writeUInt16LE(0, 28)

    localChunks.push(localHeader, nameBuf, compressed)

    const centralHeader = Buffer.alloc(46)
    centralHeader.writeUInt32LE(0x02014b50, 0) // Central file header signature
    centralHeader.writeUInt16LE(20, 4) // Version made by
    centralHeader.writeUInt16LE(20, 6) // Version needed
    centralHeader.writeUInt16LE(0x0800, 8) // UTF-8 flag
    centralHeader.writeUInt16LE(8, 10) // Deflate
    centralHeader.writeUInt16LE(0, 12)
    centralHeader.writeUInt16LE(0x5421, 14)
    centralHeader.writeUInt32LE(crc, 16)
    centralHeader.writeUInt32LE(compressed.length, 20)
    centralHeader.writeUInt32LE(entry.data.length, 24)
    centralHeader.writeUInt16LE(nameBuf.length, 28)
    centralHeader.writeUInt16LE(0, 30)
    centralHeader.writeUInt16LE(0, 32)
    centralHeader.writeUInt16LE(0, 34)
    centralHeader.writeUInt16LE(0, 36)
    centralHeader.writeUInt32LE(0, 38)
    centralHeader.writeUInt32LE(offset, 42)

    centralChunks.push(centralHeader, nameBuf)
    offset += localHeader.length + nameBuf.length + compressed.length
  }

  const centralDir = Buffer.concat(centralChunks)
  const eocd = Buffer.alloc(22)
  eocd.writeUInt32LE(0x06054b50, 0)
  eocd.writeUInt16LE(0, 4)
  eocd.writeUInt16LE(0, 6)
  eocd.writeUInt16LE(entries.length, 8)
  eocd.writeUInt16LE(entries.length, 10)
  eocd.writeUInt32LE(centralDir.length, 12)
  eocd.writeUInt32LE(offset, 16)
  eocd.writeUInt16LE(0, 20)

  return Buffer.concat([...localChunks, centralDir, eocd])
}

export function buildXlsxWorkbook(sheets: XlsxSheet[]): Buffer {
  if (sheets.length === 0) throw new Error('At least one worksheet is required')
  const usedNames = new Set<string>()
  const normalized = sheets.map((s) => ({ ...s, name: sanitizeSheetName(s.name, usedNames) }))

  const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
  ${normalized
    .map(
      (_, i) =>
        `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`
    )
    .join('\n  ')}
</Types>`

  const rootRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`

  const workbookXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    ${normalized
      .map((s, i) => `<sheet name="${escapeXml(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`)
      .join('\n    ')}
  </sheets>
</workbook>`

  const workbookRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  ${normalized
    .map(
      (_, i) =>
        `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`
    )
    .join('\n  ')}
  <Relationship Id="rId${normalized.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`

  const entries: { name: string; data: Buffer }[] = [
    { name: '[Content_Types].xml', data: Buffer.from(contentTypes, 'utf8') },
    { name: '_rels/.rels', data: Buffer.from(rootRels, 'utf8') },
    { name: 'xl/workbook.xml', data: Buffer.from(workbookXml, 'utf8') },
    { name: 'xl/_rels/workbook.xml.rels', data: Buffer.from(workbookRels, 'utf8') },
    { name: 'xl/styles.xml', data: Buffer.from(buildStylesXml(), 'utf8') },
    ...normalized.map((s, i) => ({
      name: `xl/worksheets/sheet${i + 1}.xml`,
      data: Buffer.from(buildWorksheetXml(s), 'utf8')
    }))
  ]

  return buildZipBuffer(entries)
}
