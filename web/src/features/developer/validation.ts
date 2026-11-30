import { z } from 'zod'

export const maxApkBytes = 100 * 1024 * 1024
export const reasonSchema = z.string().trim().min(1, 'Nhập lý do.')
export const approverSchema = z.uuid('Nhập UUID người duyệt hợp lệ.')

export function apkFileError(file: Pick<File, 'name' | 'size'> | undefined) {
  if (!file || !/\.apk$/i.test(file.name) || file.size === 0) return 'Chọn một tệp .apk hợp lệ.'
  if (file.size > maxApkBytes) return 'Tệp APK vượt giới hạn 100 MiB.'
  return ''
}
