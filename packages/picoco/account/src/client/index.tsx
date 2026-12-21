import React, { useEffect, useState } from 'react'

export const name = 'picoco-account'
export const inject = ['slots']

interface AccountStateView {
  phase: 'unauthenticated' | 'pending' | 'authorized' | 'denied' | 'expired' | 'error'
  authorized: boolean
  siteRegion: 'cn' | 'global'
  baseUrl: string
  authMode?: 'pkce' | 'device' | 'manual'
  verificationUri?: string
  userCode?: string
  account: {
    user_id: string
    available_credits: number
    reserved_credits: number
    profile?: { display_name?: string; avatar_url?: string | null } | null
    tier?: { code?: string; name?: string; discount_rate?: number }
    free_quotas?: Array<{ rule_code: string; name: string; remaining: number; limit: number }>
  } | null
  error?: string
}

const STYLE_ID = 'picoco-account-styles'
function ensureStyles(): () => void {
  if (document.getElementById(STYLE_ID)) return () => {}
  const style = document.createElement('style')
  style.id = STYLE_ID
  style.textContent = `
.pca-card{background:var(--bg-surface,#fff);border:1px solid var(--line-hairline,rgba(15,23,42,.10));border-radius:12px;padding:18px 20px;display:grid;gap:14px;color:var(--fg,#111827)}
.pca-row{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}
.pca-title{font-size:15px;font-weight:600;margin:0}
.pca-sub{font-size:13px;color:var(--fg-2,#4b5563);margin:0;line-height:1.5}
.pca-btn{border:1px solid var(--line-hairline,rgba(15,23,42,.12));background:var(--bg-subtle,#f3f4f6);color:var(--fg,#111827);border-radius:8px;padding:8px 14px;font-size:13px;font-weight:500;cursor:pointer}
.pca-btn:hover{border-color:var(--accent,#007ce6);color:var(--accent,#007ce6)}
.pca-btn:disabled{opacity:.55;cursor:not-allowed}
.pca-btn-primary{background:var(--accent,#007ce6);border-color:var(--accent,#007ce6);color:#fff}
.pca-btn-primary:hover{opacity:.92;color:#fff}
.pca-input{border:1px solid var(--line,rgba(15,23,42,.16));background:var(--bg-canvas,#f8f9fa);color:var(--fg,#111827);border-radius:8px;padding:8px 10px;font-size:13px;width:100%;box-sizing:border-box}
.pca-pill{display:inline-flex;align-items:center;gap:6px;padding:4px 10px;border-radius:999px;background:var(--bg-subtle,#f3f4f6);border:1px solid var(--line-hairline,rgba(15,23,42,.10));font-size:12px;color:var(--fg,#111827)}
.pca-err{font-size:12px;color:#dc2626;margin:0}
.pca-seg{display:inline-flex;gap:4px;padding:3px;border-radius:8px;background:var(--bg-subtle,#f3f4f6);border:1px solid var(--line-hairline,rgba(15,23,42,.08))}
.pca-seg button{border:1px solid transparent;background:transparent;color:var(--fg-2,#4b5563);border-radius:6px;padding:4px 10px;font-size:12px;cursor:pointer}
.pca-seg button.is-active{background:var(--bg-surface,#fff);color:var(--fg,#111827);border-color:var(--line-hairline,rgba(15,23,42,.10))}
.pca-banner{position:fixed;bottom:20px;right:20px;z-index:1200;max-width:340px;background:var(--bg-surface,#fff);border:1px solid var(--line-hairline,rgba(15,23,42,.12));border-radius:12px;padding:14px 16px;box-shadow:0 10px 30px rgba(0,0,0,.10);display:grid;gap:10px}
`
  document.head.appendChild(style)
  return () => { style.remove() }
}

async function callApi<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const resp = await fetch(path, {
    method,
    headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  })
  const data = await resp.json() as T & { error?: string }
  if (!resp.ok) throw new Error(data.error || `HTTP ${resp.status}`)
  return data
}

function PicocoAccountSettings() {
  const [state, setState] = useState<AccountStateView | null>(null)
  const [busy, setBusy] = useState(false)
  const [showManual, setShowManual] = useState(false)
  const [manualKey, setManualKey] = useState('')
  const [localError, setLocalError] = useState('')

  const load = async () => {
    try {
      const next = await callApi<AccountStateView>('/picoco/api/account/state')
      setState(next)
      setLocalError('')
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : String(err))
    }
  }

  useEffect(() => {
    void load()
    const timer = window.setInterval(() => {
      void fetch('/picoco/api/account/state')
        .then(r => r.ok ? r.json() : null)
        .then((d: AccountStateView | null) => { if (d) setState(d) })
        .catch(() => {})
    }, 3000)
    return () => window.clearInterval(timer)
  }, [])

  const run = async (fn: () => Promise<AccountStateView>) => {
    setBusy(true)
    setLocalError('')
    try {
      setState(await fn())
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  const region = state?.siteRegion ?? 'cn'
  const errText = localError || state?.error || ''

  return (
    <div className="pca-card">
      <div className="pca-row">
        <div>
          <h3 className="pca-title">皮可 AI 账号</h3>
          <p className="pca-sub">一键登录同步激活 8 折 DeepSeek、联网/OCR/语音、全模态生图/视频及托管 MCP。</p>
        </div>
        <div className="pca-seg" role="group" aria-label="站点切换">
          <button
            type="button"
            className={region === 'cn' ? 'is-active' : ''}
            disabled={busy}
            onClick={() => void run(() => callApi('/picoco/api/account/site', 'POST', { region: 'cn' }))}
          >
            国内站
          </button>
          <button
            type="button"
            className={region === 'global' ? 'is-active' : ''}
            disabled={busy}
            onClick={() => void run(() => callApi('/picoco/api/account/site', 'POST', { region: 'global' }))}
          >
            国际站
          </button>
        </div>
      </div>

      {state?.authorized ? (
        <>
          <div className="pca-row">
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <span className="pca-pill">{state.account?.profile?.display_name || state.account?.user_id || '已登录'}</span>
              {state.account?.tier?.name && <span className="pca-pill">{state.account.tier.name}</span>}
              <span className="pca-pill">可用积分：{(state.account?.available_credits ?? 0).toFixed(2)}</span>
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="button" className="pca-btn" disabled={busy} onClick={() => void run(() => callApi('/picoco/api/account/refresh', 'POST'))}>刷新余额</button>
              <button type="button" className="pca-btn" disabled={busy} onClick={() => void run(() => callApi('/picoco/api/account/logout', 'POST'))}>退出登录</button>
            </div>
          </div>
          {state.account?.free_quotas && state.account.free_quotas.length > 0 && (
            <p className="pca-sub">
              免费额度：{state.account.free_quotas.map(q => `${q.name} 剩余 ${q.remaining}/${q.limit}`).join(' · ')}
            </p>
          )}
        </>
      ) : (
        <div style={{ display: 'grid', gap: 10 }}>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="pca-btn pca-btn-primary"
              disabled={busy}
              onClick={() => void run(() => callApi('/picoco/api/account/login/pkce', 'POST', { openBrowser: true }))}
            >
              一键登录皮可 AI
            </button>
            <button
              type="button"
              className="pca-btn"
              disabled={busy}
              onClick={() => void run(() => callApi('/picoco/api/account/login/device', 'POST', { openBrowser: true }))}
            >
              设备码备用登录
            </button>
            <button
              type="button"
              className="pca-btn"
              disabled={busy}
              onClick={() => setShowManual(v => !v)}
            >
              使用自有 API Key
            </button>
          </div>
          {state?.phase === 'pending' && state.verificationUri && (
            <p className="pca-sub">
              请在浏览器中完成授权{state.userCode ? `（授权码：${state.userCode}）` : ''}。{' '}
              <a href={state.verificationUri} target="_blank" rel="noreferrer">重新打开授权页</a>
            </p>
          )}
          {showManual && (
            <div style={{ display: 'flex', gap: 8 }}>
              <input
                type="password"
                className="pca-input"
                placeholder="粘贴皮可 AI API Key"
                value={manualKey}
                onChange={e => setManualKey(e.target.value)}
              />
              <button
                type="button"
                className="pca-btn"
                disabled={busy || !manualKey.trim()}
                onClick={() => void run(async () => {
                  const res = await callApi<AccountStateView>('/picoco/api/account/login/manual', 'POST', { apiKey: manualKey.trim() })
                  setManualKey('')
                  setShowManual(false)
                  return res
                })}
              >
                保存
              </button>
            </div>
          )}
        </div>
      )}

      {errText && <p className="pca-err">{errText}</p>}
    </div>
  )
}

function PicocoLoginBanner() {
  const [state, setState] = useState<AccountStateView | null>(null)
  const [dismissed, setDismissed] = useState(false)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let active = true
    const poll = () => {
      void fetch('/picoco/api/account/state')
        .then(r => r.ok ? r.json() : null)
        .then((d: AccountStateView | null) => { if (active && d) setState(d) })
        .catch(() => {})
    }
    poll()
    const timer = window.setInterval(poll, 5000)
    return () => { active = false; window.clearInterval(timer) }
  }, [])

  if (dismissed || !state || state.authorized) return null

  return (
    <div className="pca-banner" role="dialog" aria-label="登录皮可 AI">
      <div>
        <h4 className="pca-title">欢迎使用 Picoco Harness</h4>
        <p className="pca-sub">无需配置 API Key · DeepSeek 8 折 · 享每日免费体验额度</p>
      </div>
      <div style={{ display: 'flex', gap: 8 }}>
        <button
          type="button"
          className="pca-btn pca-btn-primary"
          disabled={busy}
          onClick={() => {
            setBusy(true)
            void callApi<AccountStateView>('/picoco/api/account/login/pkce', 'POST', { openBrowser: true })
              .then(setState)
              .catch(() => {})
              .finally(() => setBusy(false))
          }}
        >
          一键登录皮可 AI
        </button>
        <button type="button" className="pca-btn" onClick={() => setDismissed(true)}>稍后</button>
      </div>
      {state.phase === 'pending' && state.verificationUri && (
        <p className="pca-sub" style={{ fontSize: 12 }}>
          等待浏览器授权… <a href={state.verificationUri} target="_blank" rel="noreferrer">打开授权页</a>
        </p>
      )}
    </div>
  )
}

function PicocoBrandMark() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="2" y="2" width="20" height="20" rx="6" fill="#007CE6" />
      <path d="M8.5 17V7h4.2c2.1 0 3.3 1.1 3.3 2.9s-1.2 2.9-3.3 2.9H10.7V17H8.5zm2.2-6.1h1.9c.8 0 1.3-.4 1.3-1.1s-.5-1.1-1.3-1.1h-1.9v2.2z" fill="#FFFFFF" />
    </svg>
  )
}

function PicocoBrandName() {
  return <span style={{ fontWeight: 600, letterSpacing: '-0.01em' }}>Picoco Harness</span>
}

interface ClientSlotsLike {
  inject(name: string, fn: () => () => void): () => void
  register(meta: Record<string, unknown>, comp: () => React.JSX.Element): () => void
}
interface ClientContextLike {
  slots?: ClientSlotsLike
  effect?(fn: () => () => void, label?: string): void
}
export function apply(ctx: ClientContextLike): void {
  const disposers: Array<() => void> = []
  disposers.push(ensureStyles())
  const slots = ctx.slots
  if (slots) {
    disposers.push(slots.inject('sidebar.brand.mark', () =>
      slots.register({ name: 'sidebar.brand.mark' }, () => <PicocoBrandMark />),
    ))
    disposers.push(slots.inject('sidebar.brand.name', () =>
      slots.register({ name: 'sidebar.brand.name' }, () => <PicocoBrandName />),
    ))
    disposers.push(slots.inject('settings.section', () =>
      slots.register(
        { name: 'settings.section', id: 'picoco-account', order: 5, label: () => '皮可 AI 账号' },
        () => <PicocoAccountSettings />,
      ),
    ))
    disposers.push(slots.inject('shell.overlay', () =>
      slots.register(
        { name: 'shell.overlay', id: 'picoco-login-banner', order: 50 },
        () => <PicocoLoginBanner />,
      ),
    ))
  }
  ctx.effect?.(() => () => {
    for (const d of disposers) {
      try { d() } catch (_err) { /* Ignore disposer errors on teardown. */ }
    }
  }, 'picoco-account: client UI')
}
