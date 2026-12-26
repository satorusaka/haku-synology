// A made-up NAS: answers DSM's web API the way a real one does, from the shapes in public Synology libraries.
import { startModule } from 'haku-sdk/testing'
import type { ModuleRequest } from 'haku-sdk/testing'

export const now = '2026-12-24T12:00:00.000Z'
export const password = 'a&b=c%20+d "é'
const tb = 1024 ** 4

export const disk = (bay: number, change: object = {}) => ({
  id: `sata${bay}`, name: `Drive ${bay}`, longName: `Drive ${bay}`, model: 'WD80EFAX-68KNBN0        ', serial: 'SECRET123', diskType: 'SATA', isSsd: false, temp: 38 + bay,
  status: 'normal', overview_status: 'normal', smart_status: 'normal', exceed_bad_sector_thr: false, below_remain_life_thr: false, container: { order: 0, type: 'internal' }, num_id: bay, ...change,
})
export const volume = (id: number, used: number, total: number, change: object = {}) => ({
  id: `volume_${id}`, num_id: id, status: 'normal', fs_type: 'btrfs', pool_path: `reuse_${id}`, vol_path: `/volume${id}`, size: { total: String(total * tb), used: String(used * tb) }, ...change,
})
const task = (task_id: number, name: string) => ({ task_id, name, data_type: 'data', repo_id: task_id })

type Answer = unknown | { code: number }
export const refuse = (code: number) => ({ code })
/** What each `api method` answers. A `code` is DSM's way to refuse. */
export const answers = (): Record<string, Answer> => ({
  'SYNO.API.Auth login': { sid: 'session-1', synotoken: 'token-1' },
  'SYNO.DSM.Info getinfo': { model: 'DS923+', serial: 'SECRET123', temperature: 43, temperature_warn: false, uptime: 5_443_200, version_string: 'DSM 7.2.2-72806 Update 3' },
  'SYNO.DSM.Network list': { hostname: 'Attic' },
  'SYNO.Core.System info': { model: 'DS923+', firmware_ver: 'DSM 7.2.2-72806 Update 3', sys_temp: 43, up_time: '1512:5:9' },
  'SYNO.Core.System.Utilization get': {
    cpu: { user_load: 10, system_load: 6, other_load: 2, '1min_load': 37 }, memory: { real_usage: 41 }, network: [{ device: 'total', rx: 12_400_000, tx: 1_350_000 }, { device: 'eth0', rx: 1, tx: 1 }],
  },
  'SYNO.Storage.CGI.Storage load_info': { disks: [disk(1), disk(2)], volumes: [volume(1, 10.4, 14.5)], storagePools: [{ id: 'reuse_1', pool_path: 'reuse_1', status: 'normal' }] },
  'SYNO.Core.ExternalDevice.Storage.USB list': { devices: [] },
  'SYNO.Core.Upgrade.Server check': { update: { available: true, version: '7.3' } },
  'SYNO.Backup.Task list': { task_list: [task(1, 'Photos'), task(2, 'Documents')] },
  'SYNO.Backup.Task status 1': { state: 'backupable', status: 'none', last_bkp_result: 'done', last_bkp_error_code: 4401, last_bkp_time: '2026/12/24 02:00:00', last_bkp_end_time: '2026/12/24 02:12:30', next_bkp_time: '2026/12/25 02:00' },
  'SYNO.Backup.Task status 2': { state: 'backupable', status: 'none', last_bkp_result: 'done', last_bkp_time: '2026/12/23 04:30:00', last_bkp_end_time: '2026/12/23 04:31:00', next_bkp_time: '' },
})

/** Starts the module against the made-up NAS. `nas` can be changed while it runs. */
export async function start(change: Record<string, Answer> = {}, options: { address?: string; store?: Map<string, string>; answer?: (request: ModuleRequest) => Response | undefined } = {}) {
  const nas = { ...answers(), ...change }, asked: string[] = []
  const module = await startModule({
    settings: { address: options.address ?? '192.168.1.30:5000', account: 'haku & co', password }, now, timeZone: 'UTC', ...(options.store ? { store: options.store } : {}),
    respond: request => {
      const made = options.answer?.(request)
      if (made) return made
      const given = request.method === 'POST' ? new URLSearchParams(request.body) : request.url.searchParams
      const [api, method] = [given.get('api')!, given.get('method')!]
      if (api === 'SYNO.API.Info') {
        const names = [...new Set(Object.keys(nas).filter(key => nas[key] !== undefined).map(key => key.split(' ')[0]!))]
        return Response.json({ success: true, data: Object.fromEntries(names.map(name => [name, { path: 'entry.cgi', minVersion: 1, maxVersion: 7 }])) })
      }
      const key = [api, method, ...(given.has('task_id') ? [given.get('task_id')] : [])].join(' ')
      asked.push(key)
      const signedIn = api === 'SYNO.API.Auth' || given.get('_sid') === (nas['SYNO.API.Auth login'] as { sid?: string }).sid
      const found = signedIn ? nas[key] : refuse(119)
      const code = found === undefined ? 103 : (found as { code?: number }).code
      return Response.json(code === undefined ? { success: true, data: found } : { success: false, error: { code } })
    },
  })
  return { module, nas, asked, times: (key: string) => asked.filter(name => name === key).length, [Symbol.asyncDispose]: () => module[Symbol.asyncDispose]() }
}
