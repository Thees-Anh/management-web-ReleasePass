import { z } from 'zod'
import type { Profile, ProfilePhoto } from '@/api/endpoints/cards'

const optionalText = z.string().trim().max(128, 'Tối đa 128 ký tự.').transform((value) => value || null)
export const profileFields = z.object({
  display_name: z.string().trim().min(1, 'Nhập họ tên.').max(128, 'Tối đa 128 ký tự.'),
  department: optionalText,
  job_title: optionalText,
  email: z.string().trim().max(254, 'Tối đa 254 ký tự.').refine((value) => !value || z.email().safeParse(value).success,
    'Email không hợp lệ.').transform((value) => value || null),
})

export const profileLabels = {
  display_name: 'Họ tên', department: 'Đơn vị', job_title: 'Chức vụ', email: 'Email',
} as const
export const profileKeys = Object.keys(profileLabels) as (keyof typeof profileLabels)[]
export const fieldDefaults = (profile?: Profile, name = ''): z.input<typeof profileFields> => ({
  display_name: profile?.display_name ?? name, department: profile?.department ?? '',
  job_title: profile?.job_title ?? '', email: profile?.email ?? '',
})
export const photoSource = (photo: ProfilePhoto) => `data:${photo.content_type};base64,${photo.data_base64}`
