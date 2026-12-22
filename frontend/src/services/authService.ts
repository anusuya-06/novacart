import type { User } from '../types'
import { apiGet, apiPatch, apiPost } from './api'

export interface AuthResponse {
  user: User
  token: string
}

export interface RegisterInput {
  email: string
  password: string
  name: string
  phone?: string
}

export interface LoginInput {
  email: string
  password: string
}

export function fetchMe(): Promise<{ user: User }> {
  return apiGet<{ user: User }>('/api/auth/me')
}

export function login(input: LoginInput): Promise<AuthResponse> {
  return apiPost<AuthResponse>('/api/auth/login', input)
}

export function register(input: RegisterInput): Promise<AuthResponse> {
  return apiPost<AuthResponse>('/api/auth/register', input)
}

export function logout(): Promise<{ message: string }> {
  return apiPost<{ message: string }>('/api/auth/logout')
}

export function updateProfile(input: { name?: string; phone?: string | null }): Promise<{
  user: User
}> {
  return apiPatch<{ user: User }>('/api/auth/profile', input)
}
