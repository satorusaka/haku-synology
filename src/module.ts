import { defineRuntimeModule } from 'haku-sdk/runtime'
import type { RuntimeReport, RuntimeResource } from 'haku-sdk/runtime'
import { backups as backupsCapability, drives as drivesCapability, most, nas as nasCapability, storage as storageCapability } from './capabilities.ts'
import type { State } from './capabilities.ts'
import { call, forgetApis, has, isDenied, Refused, refusal } from './dsm.ts'
import type { Context } from './dsm.ts'
import { backupOf, backupsReport, cut, drivesOf, drivesReport, latestOf, listedVolumes, rateOf, usbVolumes, volumeReport, volumesOf, worstFirst } from './health.ts'
import type { BackupStatus, BackupTask, Drive, Listed, Shelf, Usb, Volume } from './health.ts'

const second = 1_000, minute = 60 * second, hour = 60 * minute
/** A part that doesn't answer in time is left out, so it doesn't hold up the rest. */
const patience = 8 * second
const within = <T>(work: Promise<T>) => Promise.race([work, new Promise<never>((_, fail) => setTimeout(() => fail(new Error('No answer in time')), patience))])

type Part<T> = { value?: T; denied: boolean }
/**
 * Something read every `every` ms at most. When it fails, its last answer serves for another hour or so, and the other
 * parts go on: an account may be allowed to see one and not another.
 */
function part<T>(label: string, every: number, read: (ctx: Context) => Promise<T>) {
  let asked = -Infinity, wait = 0, kept: { at: number; value: T } | undefined, denied = false, busy: Promise<void> | undefined
  async function ask(ctx: Context) {
    asked = ctx.now()
    wait = every
    try {
      kept = { at: asked, value: await within(read(ctx)) }
      denied = false
    } catch (error) {
      if (error === refusal) throw error
      denied = isDenied(error)
      wait = denied ? hour : Math.min(every, 5 * minute)
      if (!denied) ctx.log('warn', `No ${label}: ${(error as Error).message}`)
    }
  }
  return async (ctx: Context): Promise<Part<T>> => {
    if (ctx.now() - asked >= wait) busy = ask(ctx).finally(() => { busy = undefined })
    await busy
    return { denied, ...(kept && !denied && ctx.now() - kept.at < every + hour ? { value: kept.value } : {}) }
  }
}

type Info = { model: string; name: string; version: string; uptime: number; temperature: number | null; warm: boolean }
const info = part<Info>('system details', 5 * minute, async ctx => {
  const about = await call<{ model?: string; temperature?: number; temperature_warn?: boolean; uptime?: number; version_string?: string }>(ctx, 'SYNO.DSM.Info', 2, 'getinfo').catch(async error => {
    if (!(error instanceof Refused)) throw error
    // An account without administrator rights may still read this one.
    const { model, sys_temp, temperature_warning, up_time = '', firmware_ver } = await call<{ model?: string; sys_temp?: number; temperature_warning?: boolean; up_time?: string; firmware_ver?: string }>(ctx, 'SYNO.Core.System', 3, 'info')
    const [hours = 0, minutes = 0] = up_time.split(':').map(Number)
    return { model, temperature: sys_temp, temperature_warn: temperature_warning, uptime: hours * 3600 + minutes * 60, version_string: firmware_ver }
  })
  const network = await call<{ hostname?: string }>(ctx, 'SYNO.DSM.Network', 1, 'list').catch(() => undefined)
  const model = cut(about.model || 'Synology NAS')
  return {
    model, name: cut(network?.hostname || model), version: cut(/^DSM [\d.]+/.exec(about.version_string ?? '')?.[0] ?? about.version_string ?? '', 48),
    uptime: Number(about.uptime ?? 0), temperature: about.temperature || null, warm: about.temperature_warn ?? false,
  }
})

/** Drives sleep, and reading them more often might keep them awake. */
const shelf = part<Shelf>('drives', 10 * minute, ctx => call(ctx, 'SYNO.Storage.CGI.Storage', 1, 'load_info'))
const listed = part<Listed>('volumes', 10 * minute, ctx => call(ctx, 'SYNO.Core.System', 3, 'info', { type: 'storage' }))
const usb = part<Usb>('USB disks', 10 * minute, async ctx => await has(ctx, 'SYNO.Core.ExternalDevice.Storage.USB') ? call(ctx, 'SYNO.Core.ExternalDevice.Storage.USB', 1, 'list') : {})
const upgrade = part<string>('update check', 6 * hour, async ctx => {
  if (!await has(ctx, 'SYNO.Core.Upgrade.Server')) return ''
  type Update = { available?: boolean; version?: string }
  const found = await call<{ update?: Update } & Update>(ctx, 'SYNO.Core.Upgrade.Server', 4, 'check')
  const { available, version } = found.update ?? found
  return available ? version ? cut(`DSM ${version.replace(/^DSM /, '')} is available`, 48) : 'DSM update available' : ''
})
type Backups = { tasks: BackupTask[]; found: (BackupStatus | undefined)[] }
const backups = part<Backups>('backups', 5 * minute, async ctx => {
  const tasks = ((await call<{ task_list?: BackupTask[] }>(ctx, 'SYNO.Backup.Task', 1, 'list')).task_list ?? []).slice(0, most.tasks)
  const more = JSON.stringify(['last_bkp_time', 'next_bkp_time', 'last_bkp_result', 'is_modified', 'last_bkp_progress'])
  return { tasks, found: await Promise.all(tasks.map(({ task_id }) => call<BackupStatus>(ctx, 'SYNO.Backup.Task', 1, 'status', { task_id, blOnline: 'false', additional: more }).catch(() => undefined))) }
})

/** The processor's average for each hour, as the sum and number of readings, by hours since 1970. DSM keeps no history to ask for. */
type Hours = Record<string, [sum: number, count: number]>
let hours: Hours | undefined, saved = -Infinity
async function remember(ctx: Context, cpu: number) {
  hours ??= await ctx.store.get<Hours>('cpu') ?? {}
  const now = Math.floor(ctx.now() / hour), isNew = !(now in hours)
  const [sum, count] = hours[now] ?? [0, 0]
  hours[now] = [sum + cpu, count + 1]
  for (const at of Object.keys(hours)) if (Number(at) <= now - most.hours) delete hours[at]
  if (!isNew && ctx.now() - saved < 10 * minute) return
  saved = ctx.now()
  await ctx.store.set('cpu', hours)
}
const lastDay = (ctx: Context) => Array.from({ length: most.hours }, (_, index) => {
  const [sum, count] = hours?.[Math.floor(ctx.now() / hour) - most.hours + 1 + index] ?? [0, 0]
  return { cpu: count ? Math.round(sum / count) : 0 }
})

type Load = { cpu: number | null; memory: number | null; down: number | null; up: number | null }
type Utilization = { cpu?: { user_load?: number; system_load?: number; other_load?: number }; memory?: { real_usage?: number }; network?: { device: string; rx: number; tx: number }[] }
let load: { at: number; value: Promise<Load> } | undefined
/** Haku asks for up to 20 resources a call, so calls close together share one reading. */
function loadNow(ctx: Context) {
  if (load && ctx.now() - load.at < 10 * second) return load.value
  const reading = { at: ctx.now(), value: readLoad(ctx) }
  load = reading
  reading.value.catch(() => { if (load === reading) load = undefined })
  return reading.value
}
async function readLoad(ctx: Context): Promise<Load> {
  try {
    const { cpu, memory, network } = await call<Utilization>(ctx, 'SYNO.Core.System.Utilization', 1, 'get')
    const total = network?.find(({ device }) => device === 'total')
    const busy = cpu ? Math.min(100, Number(cpu.user_load ?? 0) + Number(cpu.system_load ?? 0) + Number(cpu.other_load ?? 0)) : null
    if (busy !== null) await remember(ctx, busy)
    return { cpu: busy, memory: memory?.real_usage ?? null, down: total?.rx ?? null, up: total?.tx ?? null }
  } catch (error) {
    // DSM sometimes has no reading. A NAS that doesn't answer at all is another matter, for Haku to show.
    if (!(error instanceof Refused)) throw error
    ctx.log('warn', error.message)
    return { cpu: null, memory: null, down: null, up: null }
  }
}

type Found = { info: Info | undefined; volumes: Volume[] | undefined; drives: Drive[] | undefined; denied: boolean }
async function look(ctx: Context): Promise<Found> {
  const [about, racked, plugged] = await Promise.all([info(ctx), shelf(ctx), usb(ctx)])
  const own = racked.value ? volumesOf(racked.value) : racked.denied ? await listed(ctx).then(({ value }) => value && listedVolumes(value)) : undefined
  return {
    info: about.value, volumes: own && [...own, ...usbVolumes(plugged.value ?? {})].slice(0, most.volumes),
    drives: racked.value ? drivesOf(racked.value) : undefined, denied: racked.denied,
  }
}

const administrator = 'Needs an administrator account'
const noVolume = { name: '', state: 'idle' as State, note: '', used: 0, usedText: '', totalText: '', freeText: '', full: false }
function storageReport(volumes: Volume[]) {
  const reports = volumes.map(volumeReport)
  // A small tile has room for one: the fullest.
  const [first = noVolume] = [...reports].sort((a, b) => b.used - a.used)
  return { count: reports.length, notice: reports.length ? '' : 'No volumes found', ...first, volumes: reports }
}

function nasReport(ctx: Context, { info, volumes, drives }: Found, load: Load, update: string) {
  const name = info?.name ?? 'Synology NAS'
  const [worst] = [...(volumes ?? []), ...(drives ?? []), ...(info?.warm ? [{ name: 'Too warm', state: 'warn' as State, note: `${info.temperature ?? ''}°C` }] : [])].filter(({ state }) => state !== 'good').sort(worstFirst)
  const own = (volumes ?? []).filter(({ usb }) => !usb), total = own.reduce((sum, { total }) => sum + total, 0)
  const up = Math.floor((info?.uptime ?? 0) / 3600), days = Math.floor(up / 24)
  return {
    name, model: info?.model ?? '', version: info?.version ?? '', state: worst?.state ?? 'good',
    // Without the drives, all that is known is that it answers.
    headline: worst ? cut(worst.name, 48) : drives ? 'All healthy' : 'Running', detail: worst?.note ?? name,
    cpu: load.cpu, memory: load.memory, used: total ? Math.round(own.reduce((sum, { taken }) => sum + taken, 0) / total * 100) : null, temperature: info?.temperature ?? null,
    down: load.down === null ? '—' : rateOf(load.down), up: load.up === null ? '—' : rateOf(load.up),
    uptime: !info ? '' : days ? `Up ${days} ${days === 1 ? 'day' : 'days'}` : `Up ${up} h`, update, day: lastDay(ctx),
  }
}

const nasKey = 'nas'
const inMegabytes = (bytes: number | null) => bytes === null ? null : Math.round(bytes / 1e5) / 10
type Sensor = { key: string; label: string; icon: string; unit: string; digits: number; deviceClass?: string; value: (load: Load, info?: Info) => number | null }
const sensors: Sensor[] = [
  { key: 'cpu', label: 'CPU', icon: 'memory', unit: '%', digits: 0, value: ({ cpu }) => cpu }, { key: 'memory', label: 'Memory', icon: 'memory_alt', unit: '%', digits: 0, value: ({ memory }) => memory },
  { key: 'temperature', label: 'Temperature', icon: 'device_thermostat', unit: '°C', digits: 0, deviceClass: 'temperature', value: (_, info) => info?.temperature ?? null },
  { key: 'down', label: 'Receiving', icon: 'arrow_downward', unit: 'MB/s', digits: 1, value: ({ down }) => inMegabytes(down) }, { key: 'up', label: 'Sending', icon: 'arrow_upward', unit: 'MB/s', digits: 1, value: ({ up }) => inMegabytes(up) },
]

/** What Haku was told there is, to notice a new, renamed or removed part. */
let told = ''
const signature = ({ info, volumes = [], drives = [] }: Found) => JSON.stringify([info?.name, volumes.map(({ id, name }) => [id, name]), drives.map(({ id, name }) => [id, name])])

export const { identify, catalog, refresh } = defineRuntimeModule<{ address: string; account: string }>({
  identify: async ctx => await has(ctx, 'SYNO.API.Auth') ? 'Synology NAS' : null,

  async catalog(ctx) {
    forgetApis()
    // Fails when the address or the sign-in is wrong, which the other parts would only log.
    await loadNow(ctx)
    const [found, withBackups] = await Promise.all([look(ctx), has(ctx, 'SYNO.Backup.Task')])
    told = signature(found)
    const numbers = (key: string, label: string, icon: string, more: string[] = []): RuntimeResource => ({ key, label, icon, order: 1, partOf: nasKey, capabilities: [...more, 'sensor.number.v1'] })
    return [
      { key: nasKey, label: found.info?.name ?? 'Synology NAS', icon: 'dns', order: 0, default: true, capabilities: [nasCapability.name, storageCapability.name, drivesCapability.name, ...(withBackups ? [backupsCapability.name] : [])] },
      ...sensors.map(({ key, label, icon }) => numbers(key, label, icon)),
      ...(found.volumes ?? []).map(({ id, name, usb }) => numbers(`volume:${id}`, name, usb ? 'usb' : 'hard_drive', [storageCapability.name])),
      ...(found.drives ?? []).map(({ id, name }) => numbers(`drive:${id}`, `${name} temperature`, 'device_thermostat')),
    ]
  },

  async refresh(ctx, keys) {
    const whole = keys.includes(nasKey), withBackups = whole && await has(ctx, 'SYNO.Backup.Task')
    const [now, found, update, saves] = await Promise.all([loadNow(ctx), look(ctx), whole ? upgrade(ctx) : undefined, withBackups ? backups(ctx) : undefined])
    if (found.info && (found.volumes || found.denied) && signature(found) !== told) await ctx.resources.reload()

    return keys.flatMap((key): RuntimeReport[] => {
      const number = (value: number | null | undefined, unit: string, digits: number, deviceClass?: string): RuntimeReport =>
        ({ key, capability: 'sensor.number.v1', value: value === null || value === undefined ? null : { value, unit, digits, ...(deviceClass ? { deviceClass } : {}) } })
      if (key === nasKey) {
        const today = ctx.time.date(ctx.now())
        const tasks = saves?.value?.tasks.map((task, index) => backupOf(task, saves.value!.found[index], today))
        return [
          { key, capability: nasCapability.name, value: nasReport(ctx, found, now, update?.value ?? '') },
          { key, capability: storageCapability.name, value: found.volumes ? storageReport(found.volumes) : null },
          { key, capability: drivesCapability.name, value: found.drives ? drivesReport(found.drives) : found.denied ? { ...drivesReport([]), notice: administrator } : null },
          ...(withBackups ? [{ key, capability: backupsCapability.name, value: tasks ? backupsReport(tasks, latestOf(saves!.value!.found, today)) : saves!.denied ? { ...backupsReport([], ''), notice: administrator } : null }] : []),
        ]
      }
      const sensor = sensors.find(sensor => sensor.key === key)
      if (sensor) return [number(sensor.value(now, found.info), sensor.unit, sensor.digits, sensor.deviceClass)]
      const volume = found.volumes?.find(({ id }) => key === `volume:${id}`)
      if (key.startsWith('volume:')) return [{ key, capability: storageCapability.name, value: volume ? storageReport([volume]) : null }, number(volume && volumeReport(volume).used, '%', 0)]
      return [number(found.drives?.find(({ id }) => key === `drive:${id}`)?.temperature, '°C', 0, 'temperature')]
    })
  },
})
