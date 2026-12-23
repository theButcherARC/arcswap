import { auth } from '@/lib/auth'
import { toNextJsHandler } from 'better-auth/next-js'
import { NextResponse } from 'next/server'

const handler = toNextJsHandler(auth.handler)

// Audit 2026-12-23: the raw Better Auth surface bypassed the custom
// per-account lockout and TOTP gates. Credential and account
// mutations go through the custom /api/account/* routes only; this
// handler serves session reads and sign-out for the client.
const BLOCKED_POST_PATHS = new Set([
  '/api/auth/sign-in/email',
  '/api/auth/sign-in/username',
  '/api/auth/change-password',
  '/api/auth/verify-password',
  '/api/auth/set-password',
  '/api/auth/update-user',
  '/api/auth/forget-password',
  '/api/auth/request-password-reset',
  '/api/auth/reset-password',
  '/api/auth/sign-up/email',
])

export const GET = handler.GET

export async function POST(req: Request) {
  const { pathname } = new URL(req.url)
  if (BLOCKED_POST_PATHS.has(pathname)) {
    return NextResponse.json(
      { error: 'Use the VibeFlow account routes for this action' },
      { status: 403 },
    )
  }
  return handler.POST(req)
}
