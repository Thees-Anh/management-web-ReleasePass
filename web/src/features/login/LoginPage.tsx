import { zodResolver } from '@hookform/resolvers/zod'
import { ShieldCheck } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { Navigate } from 'react-router-dom'
import { z } from 'zod'
import { ApiError } from '@/api/client'
import { useSession } from '@/auth/session-context'
import { ErrorBanner } from '@/components/ErrorBanner'
import { MaintenanceBanner } from '@/components/MaintenanceBanner'

const loginSchema = z.object({
  username: z.string().trim().min(1, 'Nhập tên đăng nhập.'),
  password: z.string().min(1, 'Nhập mật khẩu.'),
})
type Credentials = z.infer<typeof loginSchema>

export function LoginPage() {
  const { signedIn, sessionError, maintenance, login } = useSession()
  const { register, setError, resetField, handleSubmit, formState: { errors, isSubmitting } } =
    useForm<Credentials>({ resolver: zodResolver(loginSchema) })
  const [failure, setFailure] = useState<unknown>(null)
  const [retryUntil, setRetryUntil] = useState(0)
  const [now, setNow] = useState(Date.now)
  const remaining = Math.max(0, Math.ceil((retryUntil - now) / 1000))

  useEffect(() => {
    if (remaining === 0) return
    const timer = window.setTimeout(() => setNow(Date.now()), 250)
    return () => window.clearTimeout(timer)
  }, [now, remaining])

  async function submit({ username, password }: Credentials) {
    if (remaining > 0 || maintenance) return
    setFailure(null)
    try {
      await login(username, password)
    } catch (error) {
      resetField('password')
      setFailure(error)
      if (error instanceof ApiError && error.code === 'LOGIN_RATE_LIMITED') {
        const current = Date.now()
        setNow(current)
        setRetryUntil(current + (error.retryAfter ?? 60) * 1000)
      }
      if (error instanceof ApiError && error.status === 422) {
        for (const field of error.fieldErrors) {
          if (field.field === 'username' || field.field === 'password') setError(field.field, { message: field.message })
        }
      }
    }
  }

  if (signedIn) return <Navigate to="/dashboard" replace />
  const error = failure instanceof ApiError && failure.code === 'BACKUP_IN_PROGRESS' ? sessionError : failure ?? sessionError
  return (
    <main className="grid min-h-dvh lg:grid-cols-[1fr_1fr]">
      <section className="relative flex flex-col justify-between overflow-hidden bg-slate-950 px-8 py-10 text-white sm:px-14 lg:px-20 lg:py-16">
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 opacity-30 [background-image:linear-gradient(#334155_1px,transparent_1px),linear-gradient(90deg,#334155_1px,transparent_1px)] [background-size:56px_56px] [mask-image:linear-gradient(transparent,black)]" />
        <div className="relative flex items-center gap-3 text-lg font-semibold">
          <ShieldCheck aria-hidden="true" className="size-9 rounded-lg bg-emerald-400 p-1.5 text-slate-950" />
          ReleasePass
        </div>
        <div className="relative my-8 lg:my-24">
          <p className="max-w-lg text-3xl font-semibold tracking-tight sm:text-5xl lg:text-6xl">Quản lý phát hành ứng dụng</p>
          <p className="mt-5 max-w-md text-base leading-relaxed text-slate-300">Theo dõi yêu cầu, phê duyệt và triển khai APK theo từng dự án.</p>
        </div>
      </section>
      <section className="grid place-items-center px-6 py-12 sm:px-10">
        <div className="w-full max-w-sm">
          <h1 className="text-3xl font-semibold tracking-tight">Đăng nhập</h1>
          <p className="mt-2 text-muted-foreground">Sử dụng tài khoản ReleasePass của bạn.</p>
          <div className="mt-5 space-y-3">
            <MaintenanceBanner />
            {error && error !== maintenance ? <ErrorBanner error={error} /> : null}
          </div>
          <form onSubmit={(event) => void handleSubmit(submit)(event)} className="mt-5 space-y-5" noValidate>
            <div>
              <label className="block text-sm font-medium" htmlFor="username">Tên đăng nhập</label>
              <input id="username" autoComplete="username" aria-invalid={!!errors.username}
                aria-describedby={errors.username ? 'username-error' : undefined}
                className="mt-2 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3" {...register('username')} />
              {errors.username && <p id="username-error" className="mt-1 text-sm text-destructive">{errors.username.message}</p>}
            </div>
            <div>
              <label className="block text-sm font-medium" htmlFor="password">Mật khẩu</label>
              <input id="password" type="password" autoComplete="current-password" aria-invalid={!!errors.password}
                aria-describedby={errors.password ? 'password-error' : undefined}
                className="mt-2 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3" {...register('password')} />
              {errors.password && <p id="password-error" className="mt-1 text-sm text-destructive">{errors.password.message}</p>}
            </div>
            {remaining > 0 && <p role="timer" className="text-sm text-muted-foreground">Thử lại sau {remaining} giây.</p>}
            <button type="submit" disabled={isSubmitting || remaining > 0 || !!maintenance}
              className="min-h-11 w-full rounded-lg bg-primary px-4 font-semibold text-primary-foreground hover:bg-emerald-800 disabled:opacity-60">
              {isSubmitting ? 'Đang đăng nhập…' : 'Đăng nhập'}
            </button>
          </form>
        </div>
      </section>
    </main>
  )
}
