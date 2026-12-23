'use client'

import { authFetch } from "@/lib/appFetch";
import { authClient } from '@/lib/auth-client'
import { ConnectXPrompt } from '@/components/auth/ConnectXPrompt'
import { ConnectedApps, type ConnectedAppsState } from '@/components/auth/ConnectedApps'
import { VibeIdClaimCard } from '@/components/auth/VibeIdClaim'
import { usePrivy } from '@privy-io/react-auth'
import { requireVibeId } from '@/lib/access'
import { useAccount, useReadContract } from 'wagmi'
import { erc20Abi, formatUnits } from 'viem'
import { TOKENS } from '@/constants/tokens'
import { useState, useEffect, useCallback } from 'react'
import { PageHeader } from '@/components/ui/PageHeader'
import { SectionHeader } from '@/components/ui/SectionHeader'
import { useClaimedHandle } from '@/hooks/useClaimedHandle'

interface ProfileData {
  username: string
  name: string
  image: string
}

interface Extras {
  displayName: string
  bio: string
  telegram: string
}

const EMPTY_EXTRAS: Extras = { displayName: '', bio: '', telegram: '' }

export default function SocialProfilePage() {
  const { address, isConnected } = useAccount()
  const { data: balanceRaw, isLoading: balanceLoading } = useReadContract({
    address: TOKENS.USDC.address as `0x${string}`,
    abi: erc20Abi,
    functionName: 'balanceOf',
    args: [address ?? '0x0000000000000000000000000000000000000000'],
    chainId: 5042,
    query: { enabled: !!address, refetchInterval: 20000 },
  })
  const balanceText =
    balanceRaw === undefined
      ? null
      : Number(formatUnits(balanceRaw, TOKENS.USDC.decimals)).toLocaleString('en-US', {
          minimumFractionDigits: 2,
          maximumFractionDigits: 6,
        })
  const { data: session, isPending } = authClient.useSession()
  const { ready: privyReady, authenticated, user: privyUser, logout } = usePrivy()
  const { handle: claimedHandle, loaded: claimLoaded } = useClaimedHandle()

  const [profile, setProfile] = useState<ProfileData | null>(null)
  const [fetchingProfile, setFetchingProfile] = useState(false)
  const [profileError, setProfileError] = useState<string | null>(null)

  const [extras, setExtras] = useState<Extras>(EMPTY_EXTRAS)
  const [form, setForm] = useState<Extras>(EMPTY_EXTRAS)
  const [editing, setEditing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [saveNote, setSaveNote] = useState('')

  const [connectedApps, setConnectedApps] = useState<ConnectedAppsState | null>(null)

  useEffect(() => {
    let cancelled = false
    authFetch('/api/account/security', { cache: 'no-store' })
      .then(async (res) => {
        if (!res.ok) return
        const json = await res.json()
        if (!cancelled) {
          setConnectedApps({
            xLinked: Boolean(json.xLinked),
            xUsername: json.xUsername ?? null,
            googleLinked: Boolean(json.googleLinked),
            googleEmail: json.googleEmail ?? null,
          })
        }
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [authenticated])

  const [status, setStatus] = useState<'idle' | 'linking' | 'success' | 'error'>('idle')
  const [message, setMessage] = useState('')
  const [copied, setCopied] = useState('')

  const fetchProfile = useCallback(async () => {
    setFetchingProfile(true)
    setProfileError(null)
    try {
      const res = await authFetch('/api/social/me', { cache: 'no-store' })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error ?? 'Could not load profile.')
      const handle = String(json.username ?? '').replace(/^@/, '').trim().toLowerCase()
      setProfile({
        username: handle,
        name: json.name ?? '',
        image: json.image ?? '',
      })
      if (handle) {
        const resolveRes = await authFetch('/api/social/resolve?username=' + encodeURIComponent(handle), { cache: 'no-store' })
        const resolveJson = await resolveRes.json()
        if (resolveRes.ok && resolveJson.address) {
          setStatus('success')
          setMessage('@' + handle + ' is linked to ' + resolveJson.address.slice(0, 6) + '...' + resolveJson.address.slice(-4))
        }
      }
    } catch (err) {
      setProfileError(err instanceof Error ? err.message : 'Could not load your profile.')
    } finally {
      setFetchingProfile(false)
    }
  }, [])

  const fetchExtras = useCallback(async () => {
    try {
      const res = await authFetch('/api/profile', { cache: 'no-store' })
      if (!res.ok) return
      const json = await res.json()
      const next: Extras = {
        displayName: json.displayName ?? '',
        bio: json.bio ?? '',
        telegram: json.telegram ?? '',
      }
      setExtras(next)
      setForm(next)
    } catch {
      // Extras are optional; the X profile still carries the page.
    }
  }, [])

  useEffect(() => {
    if (session?.user?.id || authenticated) {
      fetchProfile()
      fetchExtras()
    }
  }, [session?.user?.id, authenticated, fetchProfile, fetchExtras])

  async function handleLogout() {
    await authClient.signOut().catch(() => {})
    await logout().catch(() => {})
    setProfile(null)
    setProfileError(null)
    setMessage('')
    setStatus('idle')
    setExtras(EMPTY_EXTRAS)
    setForm(EMPTY_EXTRAS)
    setEditing(false)
  }

  async function handleSaveProfile() {
    setSaving(true)
    setSaveNote('')
    try {
      const res = await authFetch('/api/profile', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error ?? 'Could not save profile.')
      const next: Extras = {
        displayName: json.displayName ?? '',
        bio: json.bio ?? '',
        telegram: json.telegram ?? '',
      }
      setExtras(next)
      setForm(next)
      setEditing(false)
      setSaveNote('Profile saved.')
      setTimeout(() => setSaveNote(''), 3000)
    } catch (err) {
      setSaveNote(err instanceof Error ? err.message : 'Could not save profile.')
    } finally {
      setSaving(false)
    }
  }

  async function handleLinkWallet() {
    if (!requireVibeId(privyUser, { hasLegacySession: !!session?.user }).allowed || !isConnected || !address) return

    let username = profile?.username ?? ''

    if (!username) {
      setStatus('linking')
      setMessage('Verifying your X handle...')
      try {
        const res = await authFetch('/api/social/me', { cache: 'no-store' })
        const json = await res.json()
        if (!res.ok) throw new Error(json.error ?? 'Could not verify X profile.')
        username = String(json.username ?? '').replace(/^@/, '').trim().toLowerCase()
        if (!username) throw new Error('X username not returned. Please reconnect X.')
        setProfile(prev => prev ? { ...prev, username } : null)
      } catch (err) {
        setStatus('error')
        setMessage(err instanceof Error ? err.message : 'Could not verify your X profile.')
        return
      }
    }

    setStatus('linking')
    setMessage('')

    try {
      const res = await authFetch('/api/social/link', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, walletAddress: address }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error ?? 'Failed to link account.')
      setStatus('success')
      setMessage('@' + username + ' is now linked to ' + address.slice(0, 6) + '...' + address.slice(-4))
    } catch (err) {
      setStatus('error')
      setMessage(err instanceof Error ? err.message : 'Unexpected error.')
    }
  }

  function copyText(key: string, value: string) {
    if (!value) return
    navigator.clipboard.writeText(value).then(() => {
      setCopied(key)
      setTimeout(() => setCopied(''), 2000)
    })
  }

  const vibeIdGate = requireVibeId(privyUser, {
    authenticated,
    hasLegacySession: !!session?.user,
  })
  const xConnected = vibeIdGate.allowed
  const googleOnly = vibeIdGate.reason === 'connect-x'
  const walletConnected = isConnected && !!address
  const canLink = xConnected && walletConnected && !fetchingProfile && status !== 'linking'
  const displayName = extras.displayName || profile?.name || session?.user?.name || ''
  const avatar = profile?.image || session?.user?.image || ''
  const [avatarStage, setAvatarStage] = useState(0)
  useEffect(() => {
    setAvatarStage(0)
  }, [avatar])
  const avatarSrc =
    avatarStage === 0 && avatar.includes('_normal.')
      ? avatar.replace('_normal.', '_400x400.')
      : avatar
  const publicHandle = claimedHandle ?? profile?.username ?? ''
  const publicUrl = publicHandle ? 'arcswap-lac.vercel.app/u/' + publicHandle : ''

  return (
    <main className="relative min-h-screen bg-[var(--bg)] px-4 pb-16 pt-10 sm:px-6 lg:px-8">
      <div className="relative mx-auto w-full max-w-3xl">
        <PageHeader
          title="Profile"
          subtitle="Your public VibeFlow identity. People pay you by your handle, not a raw address."
          badge="Profile"
          badgeIcon={
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <circle cx="12" cy="8" r="4" />
              <path d="M4 21c0-4 3.6-6.5 8-6.5s8 2.5 8 6.5" />
            </svg>
          }
        />

        <div className="flex flex-col gap-4">

          {/* ── Profile header ─────────────────────────────────────────── */}
          <div className="vf-card p-6">
            {isPending && !privyReady ? (
              <div className="h-24 animate-pulse bg-black/[0.06]" />
            ) : googleOnly ? (
              <ConnectXPrompt />
            ) : !xConnected ? (
              <div className="flex flex-col items-start gap-4">
                <p className="text-base font-semibold text-[var(--fg)]">Connect X to create your profile</p>
                <p className="text-sm leading-relaxed text-[var(--fg-muted)]">
                  Your X username becomes your VibeID. One tap, no forms, and anyone can pay you by your handle.
                </p>
                <ConnectXPrompt
                  title="Connect X to create your profile"
                  subtitle="Your X username becomes your VibeID, and anyone can pay you by your handle."
                />
              </div>
            ) : (
              <>
                <div className="flex items-start justify-between gap-4">
                  <div className="flex items-center gap-4">
                    {avatar && avatarStage < 2 ? (
                      <img
                        src={avatarSrc}
                        alt=""
                        referrerPolicy="no-referrer"
                        onError={() => setAvatarStage((stage) => (avatar.includes('_normal.') ? stage + 1 : 2))}
                        className="h-20 w-20 shrink-0 rounded-full border border-[var(--line)] object-cover"
                      />
                    ) : (
                      <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-full bg-[var(--accent-soft)] text-2xl font-bold text-[var(--accent)]">
                        {(Array.from((displayName || "V").trim())[0] || "V").toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0">
                      {fetchingProfile && !profile ? (
                        <div className="h-6 w-40 animate-pulse rounded bg-[var(--glass-strong)]" />
                      ) : (
                        <p className="truncate text-xl font-bold leading-tight text-[var(--fg)]">{displayName || 'VibeFlow user'}</p>
                      )}
                      <p className="mt-0.5 truncate text-sm text-[var(--fg-muted)]">
                        {profile?.username ? '@' + profile.username : 'Connecting X...'}
                      </p>
                      {claimedHandle && (
                        <span className="mt-2 inline-block rounded-md bg-[var(--accent-soft)] px-2 py-0.5 font-mono text-[0.6875rem] font-semibold tracking-wider text-[var(--accent)]">
                          VibeID @{claimedHandle}
                        </span>
                      )}
                      {isConnected && (
                        <p className="mt-2 flex items-center gap-1.5 text-sm text-[var(--fg-muted)]">
                          <img src={TOKENS.USDC.logoURI} alt="USDC" className="h-4 w-4" />
                          <span className="font-mono font-semibold text-[var(--fg)]">
                            {balanceLoading ? '...' : balanceText ?? '-'} USDC
                          </span>
                          balance
                        </p>
                      )}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-3">
                    <button
                      onClick={() => { setForm(extras); setEditing(v => !v) }}
                      className="vf-btn-ghost min-h-[44px] pressable"
                    >
                      Edit profile
                    </button>
                    <button onClick={handleLogout} className="min-h-[44px] px-3 text-sm text-[var(--fg-faint)] transition-colors hover:text-[var(--fg)]">
                      Logout
                    </button>
                  </div>
                </div>

                {extras.bio ? (
                  <p className="mt-4 text-sm leading-relaxed text-[var(--fg)]">{extras.bio}</p>
                ) : (
                  !editing && (
                    <button onClick={() => { setForm(extras); setEditing(true) }} className="mt-4 text-sm text-[var(--fg-faint)] transition-colors hover:text-[var(--accent)]">
                      Add a bio
                    </button>
                  )
                )}

                <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs text-[var(--fg-muted)]">
                  {extras.telegram && (
                    <a href={'https://t.me/' + extras.telegram} target="_blank" rel="noopener noreferrer" className="link-sweep font-medium text-[var(--accent)]">
                      t.me/{extras.telegram}
                    </a>
                  )}
                  {status === 'success' && address && (
                    <span className="font-mono">{address.slice(0, 6)}...{address.slice(-4)} linked</span>
                  )}
                  <span>Payments open by handle</span>
                </div>

                {profileError && (
                  <p className="mt-4 rounded-lg border border-[color-mix(in_srgb,var(--danger)_20%,transparent)] bg-[color-mix(in_srgb,var(--danger)_10%,transparent)] px-3 py-2 text-xs text-[var(--danger)]">{profileError}</p>
                )}
                {saveNote && (
                  <p className="mt-4 rounded-lg border border-[color-mix(in_srgb,var(--accent)_25%,transparent)] bg-[var(--accent-soft)] px-3 py-2 text-xs font-medium text-[var(--accent)]">{saveNote}</p>
                )}

                {editing && (
                  <div className="mt-5 flex animate-pop-in flex-col gap-4 border-t border-[var(--line)] pt-5">
                    <div>
                      <label className="vf-label" htmlFor="profile-display-name">Display name</label>
                      <input
                        id="profile-display-name"
                        value={form.displayName}
                        onChange={e => setForm({ ...form, displayName: e.target.value })}
                        maxLength={50}
                        placeholder={profile?.name || 'Your name'}
                        className="vf-input min-h-[44px] w-full px-3.5 py-3 outline-none"
                      />
                    </div>
                    <div>
                      <label className="vf-label" htmlFor="profile-bio">Bio</label>
                      <textarea
                        id="profile-bio"
                        value={form.bio}
                        onChange={e => setForm({ ...form, bio: e.target.value })}
                        maxLength={160}
                        rows={3}
                        placeholder="What do you build, trade or create?"
                        className="vf-input w-full resize-none px-3.5 py-3 outline-none"
                      />
                      <p className="mt-1 text-right text-[0.6875rem] text-[var(--fg-faint)]">{form.bio.length}/160</p>
                    </div>
                    <div>
                      <label className="vf-label" htmlFor="profile-telegram">Telegram</label>
                      <input
                        id="profile-telegram"
                        value={form.telegram}
                        onChange={e => setForm({ ...form, telegram: e.target.value })}
                        maxLength={40}
                        placeholder="username, without @"
                        autoCapitalize="none"
                        autoCorrect="off"
                        spellCheck={false}
                        autoComplete="off"
                        className="vf-input min-h-[44px] w-full px-3.5 py-3 outline-none"
                      />
                    </div>
                    <div className="flex items-center gap-3">
                      <button
                        onClick={handleSaveProfile}
                        disabled={saving}
                        className="vf-btn-primary vf-btn-primary-auto pressable"
                      >
                        {saving ? 'Saving...' : 'Save profile'}
                      </button>
                      <button
                        onClick={() => { setForm(extras); setEditing(false) }}
                        className="min-h-[44px] px-3 text-sm font-medium text-[var(--fg-muted)] transition-colors hover:text-[var(--fg)]"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>

          {/* ── Public profile link ────────────────────────────────────── */}
          {xConnected && publicHandle && (
            <div className="vf-card p-6">
              <SectionHeader
                icon={
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7" />
                    <path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7" />
                  </svg>
                }
                title="Your public profile"
                subtitle="Share this link anywhere. It shows your handle, bio and payment identity."
              />
              <div className="mt-3 flex items-center gap-2">
                <div className="vf-card-sub min-w-0 flex-1 truncate px-3.5 py-3 font-mono text-sm text-[var(--fg)]">{publicUrl}</div>
                <button
                  onClick={() => copyText('link', 'https://' + publicUrl)}
                  className="vf-btn-ghost min-h-[44px] shrink-0 pressable"
                >
                  {copied === 'link' ? 'Copied' : 'Copy'}
                </button>
                <a
                  href={'/u/' + publicHandle}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="vf-btn-ghost min-h-[44px] shrink-0 pressable"
                >
                  View
                </a>
              </div>
            </div>
          )}

          {/* ── Payment identity ───────────────────────────────────────── */}
          {xConnected && (
            <div className="vf-card p-6">
              <div className="mb-4 flex items-center gap-3">
                <div className="flex h-7 w-7 items-center justify-center rounded-md bg-[var(--bg-raised)] text-xs font-bold text-[var(--accent)]">V</div>
                <span className="text-sm font-semibold text-[var(--fg)]">VibeID</span>
                <span className="ml-1 text-xs text-[var(--fg-faint)]">Your claimed handle</span>
              </div>
              {fetchingProfile || !claimLoaded ? (
                <div className="h-12 animate-pulse bg-black/[0.06]" />
              ) : claimedHandle ? (
                <>
                  <div className="vf-card-sub flex items-center justify-between gap-3 px-4 py-3">
                    <div>
                      <p className="font-mono text-lg font-bold text-[var(--accent)]">@{claimedHandle}</p>
                      <p className="mt-0.5 text-xs text-[var(--fg-faint)]">Your VibeID. It does not change once claimed.</p>
                    </div>
                    <button
                      onClick={() => copyText('vibe', '@' + claimedHandle)}
                      title="Copy VibeID"
                      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-[color-mix(in_srgb,var(--accent)_30%,transparent)] bg-[var(--bg-raised)] text-[var(--accent)] pressable hover:bg-[var(--accent-soft)]"
                    >
                      {copied === 'vibe' ? (
                        <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" /></svg>
                      ) : (
                        <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><rect x="9" y="9" width="13" height="13" rx="2" /><path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1" /></svg>
                      )}
                    </button>
                  </div>
                  <p className="mt-3 text-xs leading-relaxed text-[var(--fg-muted)]">
                    Anyone can pay you using <span className="font-mono font-semibold text-[var(--accent)]">@{claimedHandle}</span> in the Bulk Pay recipient field. Your wallet address fills in automatically.
                  </p>
                </>
              ) : (
                <>
                  <p className="text-sm leading-relaxed text-[var(--fg-muted)]">
                    You have no VibeID yet. Claim your X username below and that becomes your VibeID. Once claimed, it does not change.
                  </p>
                  <a href="#vibeid-claim" className="vf-btn-primary vf-btn-primary-auto pressable mt-4 inline-flex min-h-[44px] items-center">
                    Claim your VibeID
                  </a>
                </>
              )}
            </div>
          )}

          {/* ── VibeID claim (Phase D) ─────────────────────────────────── */}
          <VibeIdClaimCard />

          {/* ── Wallet ─────────────────────────────────────────────────── */}
          <div className="vf-card p-6">
            <div className="mb-4 flex items-center gap-3">
              <div className={'flex h-7 w-7 items-center justify-center rounded-md text-xs font-bold ' + (walletConnected ? 'bg-[var(--accent)] text-white' : 'bg-[var(--glass-strong)] text-[var(--fg-muted)]')}>
                {walletConnected ? '✓' : '1'}
              </div>
              <span className="text-sm font-semibold text-[var(--fg)]">Wallet Address</span>
              <span className="ml-1 text-xs font-normal text-[var(--fg-faint)]">Primary Identity</span>
            </div>
            {walletConnected ? (
              <>
              <div className="flex items-center gap-2">
                <div className="min-w-0 flex-1 rounded-lg border border-[color-mix(in_srgb,var(--accent)_20%,transparent)] bg-[var(--accent-soft)] px-4 py-3">
                  <p className="break-all font-mono text-sm text-[var(--fg)]">{address}</p>
                  <p className="mt-0.5 text-xs text-[var(--fg-faint)]">Your VibeFlow wallet</p>
                </div>
                <button
                  onClick={() => copyText('wallet', address ?? '')}
                  className="vf-btn-ghost min-h-[44px] shrink-0 pressable"
                >
                  {copied === 'wallet' ? 'Copied' : 'Copy'}
                </button>
              </div>
              <div className="mt-4 flex items-center gap-3 border-t border-[var(--line)] pt-4">
                <img src={TOKENS.USDC.logoURI} alt="USDC" className="h-6 w-6" />
                <div>
                  <p className="font-mono text-lg font-semibold leading-tight text-[var(--fg)]">
                    {balanceLoading ? '...' : balanceText ?? '-'} USDC
                  </p>
                  <p className="text-xs text-[var(--fg-faint)]">
                    Balance · Arc Mainnet
                  </p>
                </div>
              </div>
              </>
            ) : (
              <p className="text-sm text-[var(--fg-faint)]">Sign in and your VibeFlow wallet is created for you. Its address will show here.</p>
            )}
          </div>

          {/* ── Link handle to wallet ──────────────────────────────────── */}
          <div className="vf-card p-6">
            <div className="mb-4 flex items-center gap-3">
              <div className={'flex h-7 w-7 items-center justify-center rounded-md text-xs font-bold ' + (status === 'success' ? 'bg-[var(--accent)] text-white' : 'bg-[var(--glass-strong)] text-[var(--fg-muted)]')}>
                {status === 'success' ? '✓' : '2'}
              </div>
              <span className="text-sm font-semibold text-[var(--fg)]">Link Social to Wallet</span>
            </div>

            {status === 'success' ? (
              <div className="rounded-lg border border-[color-mix(in_srgb,var(--accent)_25%,transparent)] bg-[var(--accent-soft)] px-4 py-3">
                <p className="text-sm font-semibold text-[var(--accent)]">Linked successfully</p>
                <p className="mt-0.5 text-xs text-[var(--fg-muted)]">{message}</p>
              </div>
            ) : (
              <>
                {status === 'error' && message && (
                  <div className="mb-3 rounded-lg border border-[color-mix(in_srgb,var(--danger)_20%,transparent)] bg-[color-mix(in_srgb,var(--danger)_10%,transparent)] px-4 py-3">
                    <p className="text-sm text-[var(--danger)]">{message}</p>
                  </div>
                )}
                {profile?.username && (
                  <div className="mb-4 rounded-lg border border-[color-mix(in_srgb,var(--accent)_20%,transparent)] bg-[var(--accent-soft)] px-4 py-3">
                    <p className="mb-1 text-xs text-[var(--fg-muted)]">X Handle (auto-detected)</p>
                    <p className="text-sm font-medium text-[var(--accent)]">@{profile.username}</p>
                  </div>
                )}
                <button
                  onClick={handleLinkWallet}
                  disabled={!canLink}
                  className="vf-btn-primary min-h-[44px] pressable"
                >
                  {status === 'linking' && (
                    <svg className="h-4 w-4 animate-spin" fill="none" viewBox="0 0 24 24">
                      <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="2" strokeOpacity="0.2" />
                      <path d="M12 2a10 10 0 0 1 10 10" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                    </svg>
                  )}
                  {status === 'linking' ? 'Linking...' : profile?.username ? `Link @${profile.username} to Wallet` : 'Link Social to This Wallet'}
                </button>
                {!xConnected || !walletConnected ? (
                  <p className="mt-2 text-center text-xs text-[var(--fg-faint)]">Connect X and your wallet first</p>
                ) : null}
              </>
            )}
          </div>

          {connectedApps ? (
            <div id="connected-apps" className="scroll-mt-24">
              <ConnectedApps state={connectedApps} />
            </div>
          ) : null}

        </div>
      </div>
    </main>
  )
}
