import { zodResolver } from '@hookform/resolvers/zod'
import { Pencil } from 'lucide-react'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import { ApiError } from '../services/api'
import { updateProfile } from '../services/authService'
import type { User } from '../types'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'
import { useDocumentTitle } from '../hooks/useDocumentTitle'
import { PageHeader } from '../layouts/AccountLayout'
import { Button } from '../components/ui/Button'
import { Input } from '../components/ui/Input'

const profileSchema = z.object({
  name: z
    .string()
    .min(2, { message: 'Name must be at least 2 characters' })
    .max(80, { message: 'Name must be at most 80 characters' }),
  phone: z
    .string()
    .optional()
    .refine((value) => value === undefined || value === '' || /^\d{10}$/.test(value), {
      message: 'Phone must be exactly 10 digits',
    }),
})

type ProfileFormValues = z.infer<typeof profileSchema>

function ProfileDetails({ user }: { user: User }) {
  const rows: Array<{ label: string; value: string }> = [
    { label: 'Name', value: user.name },
    { label: 'Email', value: user.email },
    { label: 'Phone', value: user.phone ?? 'Not provided' },
    {
      label: 'Member since',
      value: new Date(user.createdAt).toLocaleDateString('en-IN', { dateStyle: 'long' }),
    },
  ]

  return (
    <dl className="card divide-y divide-line px-4 py-1">
      {rows.map((row) => (
        <div key={row.label} className="flex flex-wrap items-center justify-between gap-2 py-3">
          <dt className="text-sm text-muted">{row.label}</dt>
          <dd className="text-sm font-medium text-ink">{row.value}</dd>
        </div>
      ))}
    </dl>
  )
}

function ProfileEditForm({ user, onDone }: { user: User; onDone: () => void }) {
  const { updateUser } = useAuth()
  const toast = useToast()
  const [serverError, setServerError] = useState('')

  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<ProfileFormValues>({
    resolver: zodResolver(profileSchema),
    defaultValues: { name: user.name, phone: user.phone ?? '' },
  })

  const onSubmit = async (values: ProfileFormValues): Promise<void> => {
    setServerError('')
    try {
      const { user: updated } = await updateProfile({
        name: values.name,
        phone: values.phone?.trim() || null,
      })
      updateUser(updated)
      toast.success('Profile updated')
      onDone()
    } catch (error) {
      if (!(error instanceof ApiError)) {
        toast.error('Something went wrong. Please try again.')
        return
      }
      let matchedField = false
      error.details.forEach((detail) => {
        if (detail.path === 'name' || detail.path === 'phone') {
          matchedField = true
          setError(detail.path, { type: 'server', message: detail.message })
        }
      })
      if (!matchedField) setServerError(error.message)
    }
  }

  return (
    <form
      onSubmit={handleSubmit(onSubmit)}
      noValidate
      className="card flex flex-col gap-4 p-4 sm:p-6"
    >
      {serverError && (
        <div
          role="alert"
          className="rounded-btn border border-danger/25 bg-danger/5 p-3 text-sm text-danger"
        >
          {serverError}
        </div>
      )}
      <Input label="Name" autoComplete="name" error={errors.name?.message} {...register('name')} />
      <Input
        label="Phone"
        hint="10-digit phone number, optional"
        type="tel"
        inputMode="numeric"
        autoComplete="tel"
        maxLength={10}
        error={errors.phone?.message}
        {...register('phone')}
      />
      <div className="flex items-center gap-3">
        <Button type="submit" loading={isSubmitting}>
          Save changes
        </Button>
        <Button variant="outline" onClick={onDone} disabled={isSubmitting}>
          Cancel
        </Button>
      </div>
    </form>
  )
}

export function AccountPage() {
  useDocumentTitle('Profile')

  const { user } = useAuth()
  const [editing, setEditing] = useState(false)

  if (!user) return null

  return (
    <div>
      <PageHeader
        title="Profile"
        description="Your account details"
        action={
          !editing ? (
            <Button variant="outline" size="sm" onClick={() => setEditing(true)}>
              <Pencil className="size-4" aria-hidden="true" />
              Edit profile
            </Button>
          ) : undefined
        }
      />
      {editing ? (
        <ProfileEditForm user={user} onDone={() => setEditing(false)} />
      ) : (
        <ProfileDetails user={user} />
      )}
    </div>
  )
}
