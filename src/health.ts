// What DSM says about volumes, drives and backups, in words.
import { most } from './capabilities.ts'
import type { State } from './capabilities.ts'

export type Disk = {
  id: string; name?: string; longName?: string; diskType?: string; isSsd?: boolean; temp?: number; num_id?: number; container?: { order?: number }
  status?: string; overview_status?: string; smart_status?: string; exceed_bad_sector_thr?: boolean; below_remain_life_thr?: boolean
}
export type RawVolume = { id: string; num_id?: number; status?: string; pool_path?: string; size?: { total?: string | number; used?: string | number } }
export type Shelf = { disks?: Disk[]; volumes?: RawVolume[]; storagePools?: { id?: string; pool_path?: string; status?: string }[] }
export type Listed = { vol_info?: { name: string; status?: string; total_size?: string | number; used_size?: string | number }[] }
export type Usb = { devices?: { dev_id: string; dev_title?: string; status?: string; partitions?: { total_size_mb?: number; used_size_mb?: number }[] }[] }
export type BackupTask = { task_id: number; name?: string }
export type BackupStatus = {
  state?: string; status?: string; last_bkp_result?: string; last_bkp_time?: string; last_bkp_end_time?: string; next_bkp_time?: string; progress?: unknown; last_bkp_progress?: unknown
}
type Look = { state: State; note: string }

/** Haku refuses control characters, and half an emoji, which a cut can leave behind. */
export const cut = (words: string, length = 80) => (words.length > length ? `${words.slice(0, length - 1).trimEnd()}…` : words).replace(/[\p{Cc}\p{Cs}]/gu, ' ')
/** "data_scrubbing" as "Data scrubbing". */
const plain = (word: string) => cut(word.charAt(0).toUpperCase() + word.slice(1).replaceAll('_', ' ').toLowerCase(), 48)
const order: State[] = ['bad', 'warn', 'busy', 'good', 'idle']
export const worstFirst = (a: { state: State }, b: { state: State }) => order.indexOf(a.state) - order.indexOf(b.state)

/** DSM counts in steps of 1024, and says TB. */
export function sizeOf(bytes: number) {
  const units = ['B', 'KB', 'MB', 'GB', 'TB', 'PB'], step = bytes >= 1 ? Math.min(units.length - 1, Math.floor(Math.log2(bytes) / 10)) : 0
  const amount = bytes / 1024 ** step
  return `${Number(amount.toFixed(amount < 100 ? 1 : 0))} ${units[step]}`
}
export function rateOf(bytes: number) {
  const [amount, unit] = bytes >= 1e6 ? [bytes / 1e6, 'MB/s'] : [bytes / 1e3, 'KB/s']
  return `${Number(amount.toFixed(amount < 10 ? 1 : 0))} ${unit}`
}

/** A volume's or a drive's status. A word DSM adds later shows as it is, without an alarm. */
function lookOf(status = 'normal'): Look {
  const is = (pattern: RegExp) => pattern.test(status)
  if (is(/crash/)) return { state: 'bad', note: 'Crashed' }
  if (is(/critical/)) return { state: 'bad', note: 'Critical' }
  if (is(/fail/)) return { state: 'bad', note: 'Failing' }
  if (is(/read_?only/)) return { state: 'bad', note: 'Read-only' }
  if (is(/degrade/)) return { state: 'warn', note: 'Degraded' }
  if (is(/warning|attention|abnormal/)) return { state: 'warn', note: 'Needs a look' }
  if (is(/^not_?use/)) return { state: 'good', note: 'Not in use' }
  return { state: 'good', note: is(/^(normal|safe|initialized|)$/) ? 'Healthy' : plain(status) }
}

const nearlyFull = 90
export type Volume = Look & { id: string; name: string; total: number; taken: number; usb: boolean }
export function volumeReport({ name, state, note, total, taken }: Volume) {
  const used = total ? Math.min(100, Math.round(taken / total * 1000) / 10) : 0
  return { name, state, note, used, usedText: sizeOf(taken), totalText: sizeOf(total), freeText: sizeOf(Math.max(0, total - taken)), full: used >= nearlyFull }
}
/** "volume_1" and "/volume1" as "Volume 1". */
const volumeName = (id: string) => { const [number] = /\d+$/.exec(id) ?? []; return number ? `Volume ${number}` : cut(plain(id)) }

export function volumesOf({ volumes = [], storagePools = [] }: Shelf): Volume[] {
  return volumes.map(({ id, status, pool_path, size }) => {
    const pool = storagePools.find(pool => pool_path !== undefined && (pool.pool_path === pool_path || pool.id === pool_path))
    // A degraded pool is no less a problem when its volume still says normal.
    const [look] = [lookOf(status), ...(pool && lookOf(pool.status).state !== 'good' ? [lookOf(pool.status)] : [])].sort(worstFirst)
    return { id, name: volumeName(id), ...look!, total: Number(size?.total ?? 0), taken: Number(size?.used ?? 0), usb: false }
  }).sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }))
}
/** The shorter list an account without administrator rights gets. */
export const listedVolumes = ({ vol_info = [] }: Listed) => volumesOf({ volumes: vol_info.map(({ name, status, total_size, used_size }) => ({ id: name, ...(status ? { status } : {}), size: { total: total_size ?? 0, used: used_size ?? 0 } })) })
export const usbVolumes = ({ devices = [] }: Usb): Volume[] => devices.map(({ dev_id, dev_title, status, partitions = [] }) => {
  const sum = (field: 'total_size_mb' | 'used_size_mb') => partitions.reduce((sum, partition) => sum + (partition[field] ?? 0), 0) * 1024 ** 2
  return { id: dev_id, name: cut(dev_title || 'USB disk'), ...lookOf(status), total: sum('total_size_mb'), taken: sum('used_size_mb'), usb: true }
}).filter(({ total }) => total > 0)

export type Drive = Look & { id: string; name: string; level: number; kind: string; temperature: number | null }
export function drivesOf({ disks = [] }: Shelf): Drive[] {
  return [...disks].sort((a, b) => (a.container?.order ?? 0) - (b.container?.order ?? 0) || (a.num_id ?? 0) - (b.num_id ?? 0)).slice(0, most.drives).map(disk => {
    const [look] = [
      lookOf(disk.status), ...(disk.overview_status && lookOf(disk.overview_status).state !== 'good' ? [lookOf(disk.overview_status)] : []),
    ].sort(worstFirst)
    const smart = disk.smart_status && !/^(normal|safe|unknown|not_?support.*)$/.test(disk.smart_status)
    const worry = disk.exceed_bad_sector_thr ? 'Bad sectors' : disk.below_remain_life_thr ? 'Near end of life' : smart ? 'S.M.A.R.T. warning' : undefined
    const shown: Look = worry && look!.state !== 'bad' ? { state: 'warn', note: worry } : look!
    return {
      id: disk.id, name: cut(disk.longName || disk.name || disk.id), ...shown, level: shown.state === 'bad' ? 2 : shown.state === 'warn' ? 1 : 0,
      kind: /nvme/i.test(disk.diskType ?? '') ? 'NVMe' : disk.isSsd ? 'SSD' : 'HDD', temperature: disk.temp !== undefined && disk.temp > 0 ? disk.temp : null,
    }
  })
}
export function drivesReport(drives: Drive[]) {
  const [first, ...others] = drives.filter(({ state }) => state !== 'good')
  const [worst] = [...drives].sort(worstFirst)
  return {
    count: drives.length, state: worst?.state ?? 'good', headline: !first ? 'All healthy' : others.length ? `${others.length + 1} drives need a look` : cut(`${first.name} needs a look`, 48),
    notice: drives.length ? '' : 'No drives found', drives: drives.map(({ id: _, ...drive }) => drive),
  }
}

const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'], weekdays = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
/** "2026/12/24 03:12:00" on the NAS's clock as "Today 03:12", or "today 03:12" inside a sentence. `today` is a date there. */
function dayOf(time: string | undefined, today: string, inside = false) {
  const [, year, month, day, hour, minute] = /^(\d{4})[/-](\d{1,2})[/-](\d{1,2})[ T](\d{1,2}):(\d{2})/.exec(time ?? '') ?? []
  if (minute === undefined) return ''
  const date = Date.UTC(Number(year), Number(month) - 1, Number(day)), days = Math.round((date - Date.parse(today)) / 86_400_000)
  const near = ({ '-1': 'Yesterday', 0: 'Today', 1: 'Tomorrow' } as Record<string, string>)[days]
  const words = near ? inside ? near.toLowerCase() : near : Math.abs(days) < 7 ? weekdays[new Date(date).getUTCDay()] : `${Number(day)} ${months[Number(month) - 1]}`
  return `${words} ${hour!.padStart(2, '0')}:${minute}`
}

/** DSM gives the progress as a number, an object or JSON text, depending on the version. */
function percentOf(value: unknown): number | undefined {
  if (typeof value === 'string') { try { return percentOf(JSON.parse(value)) } catch { return undefined } }
  if (typeof value === 'number') return Number.isFinite(value) ? Math.min(100, Math.max(0, Math.round(value))) : undefined
  return value && typeof value === 'object' && 'progress' in value ? percentOf(value.progress) : undefined
}

type Backup = Look & { name: string; next: string; percent: number; at: string }
/** Field meanings follow Hyper Backup's own page: a task that is running or broken says so, and else its last result counts. */
export function backupOf({ task_id, name }: BackupTask, found: BackupStatus | undefined, today: string): Backup {
  const at = dayOf(found?.last_bkp_end_time || found?.last_bkp_time, today), when = dayOf(found?.last_bkp_end_time || found?.last_bkp_time, today, true), next = dayOf(found?.next_bkp_time, today, true)
  const percent = percentOf(found?.progress) ?? percentOf(found?.last_bkp_progress)
  const shown = (state: State, note: string, percent = 0): Backup => ({ name: cut(name || `Task ${task_id}`), state, note: cut(note.trim(), 48), next: next ? `Next ${next}` : 'No next run', percent, at })
  if (!found) return shown('idle', 'No answer')
  const { state = 'backupable', status = 'none', last_bkp_result: result = 'none' } = found
  if (state === 'error_detect') return shown('busy', 'Checking', percent)
  if (/^(unauth|endofservice|broken)$/.test(state)) return shown('bad', 'Destination problem')
  if (status && status !== 'none') return shown('busy', percent === undefined ? 'Running' : `${percent}%`, percent)
  if (state !== 'backupable') return shown('warn', plain(state))
  if (/^(done|success)$/.test(result)) return shown('good', at || 'Done')
  if (result === 'none' || result === '') return shown('idle', 'Never run')
  if (result === 'partial') return shown('warn', `Partly done ${when}`)
  if (result === 'cancel' || result === 'discard') return shown('warn', `Cancelled ${when}`)
  if (result === 'suspend') return shown('warn', `Paused ${when}`)
  if (/^(backingup|resuming|version_deleting)$/.test(result)) return shown('idle', 'Between runs')
  return shown('bad', `Failed ${when}`)
}
export function backupsReport(backups: Backup[], latest: string) {
  const items = [...backups].sort(worstFirst), [first] = items
  const alike = items.filter(({ state }) => state === first?.state)
  const [headline, detail] = !first ? ['', ''] : first.state === 'bad' || first.state === 'warn'
    ? alike.length > 1 ? [`${alike.length} ${first.state === 'bad' ? 'failed' : 'need a look'}`, `of ${items.length} backups`] : [`${first.name} ${first.state === 'bad' ? 'failed' : 'needs a look'}`, first.at || first.note]
    : first.state === 'busy' ? ['Backing up', first.name] : first.state === 'good' ? ['All backed up', latest] : ['Not run yet', first.next]
  return {
    count: items.length, state: first?.state ?? 'idle', headline: cut(headline!), detail: cut(detail!, 48), notice: first ? '' : 'No backup tasks',
    items: items.map(({ at: _, ...item }) => item),
  }
}
export const latestOf = (found: (BackupStatus | undefined)[], today: string) => dayOf(found.map(status => status?.last_bkp_end_time ?? '').sort().at(-1), today)
