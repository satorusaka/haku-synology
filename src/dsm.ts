// Talks to DSM: finds its APIs, signs in once and keeps the session.
import type { RuntimeContext } from 'haku-sdk/runtime'

export type Context = RuntimeContext<{ address: string; account: string }>
type Session = { sid: string; token?: string; of: string }

/** DSM answered, but said no. */
export class Refused extends Error {
  readonly code: number
  constructor(api: string, code: number) { super(`${api} answered with error ${code}`); this.code = code }
}
const noPermission = 105
export const isDenied = (error: unknown) => error instanceof Refused && error.code === noPermission
/** Timed out, replaced by another sign-in, or unknown. */
const forgotten = [106, 107, 119]

const used = ['SYNO.API.Auth', 'SYNO.DSM.Info', 'SYNO.DSM.Network', 'SYNO.Core.System', 'SYNO.Core.System.Utilization', 'SYNO.Storage.CGI.Storage', 'SYNO.Core.ExternalDevice.Storage.USB', 'SYNO.Core.Upgrade.Server', 'SYNO.Backup.Task']
type Api = { path: string; minVersion: number; maxVersion: number }
let apis: Promise<Record<string, Api>> | undefined

const server = (ctx: Context) => (ctx.settings.address.includes('://') ? ctx.settings.address : `http://${ctx.settings.address}`).replace(/\/+$/, '')
const query = (values: Record<string, string | number>) => Object.entries(values).map(([key, value]) => `${key}=${encodeURIComponent(value)}`).join('&')

type Answer<T> = { success: boolean; data?: T; error?: { code: number } }
async function read<T>(ctx: Context, api: string, path: string, init?: Parameters<Context['fetch']>[1]): Promise<T> {
  const response = await ctx.fetch(`${server(ctx)}/webapi/${path}`, init)
  const location = response.headers.location
  if (response.status >= 300 && response.status < 400 && location) {
    const { origin } = new URL(location, server(ctx))
    // A web page that only moves within its own address isn't DSM.
    throw new Error(origin === new URL(server(ctx)).origin ? 'There’s no Synology NAS at this address.' : `This address forwards to another. Use ${origin} instead.`)
  }
  const text = await response.text()
  if (response.status === 400 && /https port/i.test(text)) throw new Error('This port needs https:// in front of the address.')
  let answer: Answer<T> | undefined
  try { answer = JSON.parse(text) as Answer<T> } catch { /* a web page, not DSM */ }
  if (typeof answer?.success !== 'boolean') throw new Error(response.status >= 500 ? `The NAS answered ${response.status}.` : 'There’s no Synology NAS at this address.')
  if (!answer.success) throw new Refused(api, answer.error?.code ?? 100)
  return answer.data as T
}

/** Which of the APIs this NAS has, and where. */
function known(ctx: Context) {
  if (!apis) {
    const asking = read<Record<string, Api>>(ctx, 'SYNO.API.Info', `query.cgi?${query({ api: 'SYNO.API.Info', version: 1, method: 'query', query: used.join(',') })}`)
    apis = asking
    asking.catch(() => { apis = undefined })
  }
  return apis
}
export const has = async (ctx: Context, api: string) => api in await known(ctx)
/** Asks again what the NAS has, for a package installed since. */
export const forgetApis = () => { apis = undefined }

const reasons: Record<number, string> = {
  400: 'The NAS doesn’t know this user name or password.', 401: 'This account is turned off on the NAS.', 402: 'This account isn’t allowed to sign in.',
  403: 'This account uses 2-factor authentication. Use one without it.', 404: 'This account uses 2-factor authentication. Use one without it.', 406: 'The NAS wants 2-factor authentication for this account. Use one without it.',
  407: 'The NAS has blocked Haku after too many sign-ins. Remove it in Control Panel › Security › Protection.', 408: 'This password has expired. Set a new password in DSM.', 409: 'This password has expired. Set a new password in DSM.',
  410: 'This account must choose a new password in DSM first.', 411: 'This account is locked on the NAS.',
}
/** Why the NAS turned the sign-in down. Haku then stops until the Owner changes it: DSM blocks who keeps trying. */
export let refusal: Error | undefined

async function signIn(ctx: Context): Promise<Session> {
  const auth = (await known(ctx))['SYNO.API.Auth']
  if (!auth) throw new Error('There’s no Synology NAS at this address.')
  try {
    // Written out by hand, because URLSearchParams would encode the stand-in for the password.
    const found = await read<{ sid: string; synotoken?: string }>(ctx, 'SYNO.API.Auth', auth.path, {
      method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: `${query({ api: 'SYNO.API.Auth', version: Math.min(auth.maxVersion, 7), method: 'login', format: 'sid', enable_syno_token: 'yes', account: ctx.settings.account })}&passwd=${ctx.secret('password')}`,
    })
    const session = { sid: found.sid, ...(found.synotoken ? { token: found.synotoken } : {}), of: owner(ctx) }
    await ctx.store.set('session', session)
    return session
  } catch (error) {
    const reason = error instanceof Refused ? reasons[error.code] : undefined
    if (reason) throw refusal = ctx.keyRejected(reason)
    throw error
  }
}

const owner = (ctx: Context) => `${ctx.settings.account}@${server(ctx)}`
let session: Promise<Session> | undefined
/** The session every request shares. `ended`: one DSM no longer takes, which the first to notice replaces. */
function signedIn(ctx: Context, ended?: Session) {
  if (refusal) throw refusal
  const next = !session ? ctx.store.get<Session>('session').then(kept => kept?.of === owner(ctx) ? kept : signIn(ctx))
    : ended ? session.then(now => now === ended ? signIn(ctx) : now) : session
  if (next !== session) {
    session = next
    next.catch(() => { if (session === next) session = undefined })
  }
  return next
}

/** Calls one method of DSM's web API. `version`: the newest this module was written for. */
export async function call<T>(ctx: Context, api: string, version: number, method: string, params: Record<string, string | number> = {}): Promise<T> {
  const found = (await known(ctx))[api]
  if (!found) throw new Refused(api, 102)
  const ask = (session: Session) => read<T>(ctx, api, `${found.path}?${query({ api, version: Math.max(found.minVersion, Math.min(found.maxVersion, version)), method, ...params, _sid: session.sid, ...(session.token ? { SynoToken: session.token } : {}) })}`)
  const now = await signedIn(ctx)
  try {
    return await ask(now)
  } catch (error) {
    if (!(error instanceof Refused) || !forgotten.includes(error.code)) throw error
    return ask(await signedIn(ctx, now))
  }
}
