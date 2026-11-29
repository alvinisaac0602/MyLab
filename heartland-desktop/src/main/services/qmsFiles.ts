import { copyFileSync, createReadStream, existsSync, mkdirSync, readFileSync, rmSync, statSync } from 'node:fs'
import { createHash, randomBytes } from 'node:crypto'
import { basename, extname, join } from 'node:path'
import type { AppContext } from '../context'
import { MAX_QMS_FILE_BYTES, QMS_FILE_EXTENSIONS } from '@shared/qms'
import { AppError } from './errors'

const MIME: Record<string, string> = {
  '.pdf': 'application/pdf',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.tif': 'image/tiff',
  '.tiff': 'image/tiff',
  '.csv': 'text/csv',
  '.txt': 'text/plain',
  '.doc': 'application/msword',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.xls': 'application/vnd.ms-excel',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
}

export type QmsFileBucket = 'documents' | 'equipment' | 'evidence'

export interface StoredQmsFile {
  fileName: string
  storedName: string
  mimeType: string
  sizeBytes: number
  sha256: string
  destPath: string
}

function sha256FileAsync(path: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const h = createHash('sha256')
    createReadStream(path)
      .on('data', (c) => h.update(c))
      .on('end', () => resolve(h.digest('hex')))
      .on('error', reject)
  })
}

/** Validates, copies, and SHA-256 hashes a local file into managed offline QMS storage. */
export async function storeQmsFile(
  ctx: AppContext,
  bucket: QmsFileBucket,
  sourcePath: string
): Promise<StoredQmsFile> {
  const fileName = basename(sourcePath)
  const ext = extname(fileName).toLowerCase()
  if (!(QMS_FILE_EXTENSIONS as readonly string[]).includes(ext)) {
    throw new AppError('VALIDATION', `File type ${ext || '(none)'} is not permitted in QMS storage`)
  }
  if (!existsSync(sourcePath) || !statSync(sourcePath).isFile()) {
    throw new AppError('VALIDATION', 'Source file not found')
  }
  const sizeBytes = statSync(sourcePath).size
  if (sizeBytes === 0) throw new AppError('VALIDATION', 'The selected file is empty')
  if (sizeBytes > MAX_QMS_FILE_BYTES) throw new AppError('VALIDATION', 'File exceeds the 50 MB limit')

  const dir = join(ctx.qmsDir, bucket)
  mkdirSync(dir, { recursive: true })
  const storedName = `${randomBytes(10).toString('hex')}${ext}`
  const destPath = join(dir, storedName)
  copyFileSync(sourcePath, destPath)
  try {
    const sha256 = await sha256FileAsync(destPath)
    return {
      fileName,
      storedName,
      mimeType: MIME[ext] ?? 'application/octet-stream',
      sizeBytes,
      sha256,
      destPath
    }
  } catch (e) {
    rmSync(destPath, { force: true })
    throw e
  }
}

export async function resolveQmsFile(
  ctx: AppContext,
  bucket: QmsFileBucket,
  storedName: string | null,
  expectedSha256: string | null,
  fileName: string | null
): Promise<{ path: string; fileName: string }> {
  if (!storedName || !expectedSha256) throw new AppError('NOT_FOUND', 'No file attached to this record')
  const path = join(ctx.qmsDir, bucket, storedName)
  if (!existsSync(path)) throw new AppError('NOT_FOUND', 'The stored QMS file is missing from disk')
  const actual = await sha256FileAsync(path)
  if (actual !== expectedSha256) {
    throw new AppError('INTERNAL', 'Integrity check failed: the stored QMS file has been modified')
  }
  return { path, fileName: fileName ?? storedName }
}

export async function readQmsPdfPreviewBase64(
  ctx: AppContext,
  bucket: QmsFileBucket,
  storedName: string | null,
  expectedSha256: string | null,
  mimeType: string | null,
  fileName: string | null
): Promise<{ fileName: string; base64: string }> {
  if (mimeType !== 'application/pdf') {
    throw new AppError('VALIDATION', 'Inline preview is available for PDF files; use Open for other document formats')
  }
  const res = await resolveQmsFile(ctx, bucket, storedName, expectedSha256, fileName)
  return { fileName: res.fileName, base64: readFileSync(res.path).toString('base64') }
}
