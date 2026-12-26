// Runs the module in Haku's own sandbox against a made-up NAS.
import assert from 'node:assert/strict'
import test from 'node:test'
import { ModuleError, startModule } from 'haku-sdk/testing'
import { disk, now, password, refuse, start, volume } from './nas.ts'

const login = 'SYNO.API.Auth login', load = 'SYNO.Core.System.Utilization get', shelf = 'SYNO.Storage.CGI.Storage load_info', system = 'SYNO.Core.System info'
const rejects = (work: Promise<unknown>, pattern: RegExp, key?: boolean) => assert.rejects(work, error => {
  assert.ok(error instanceof ModuleError)
  assert.match(error.message, pattern)
  if (key !== undefined) assert.equal(error.keyRejected !== undefined, key, 'whether Haku stops until the password is replaced')
  return true
})
type Reports = { key: string; capability: string; value: unknown }[]
const value = (reports: Reports, capability: string, key = 'nas') => reports.find(report => report.key === key && report.capability.includes(`${capability}.v1`))?.value as any
const minutes = (count: number) => count * 60_000

test('lists the NAS, its numbers, volumes and drives', async () => {
  await using nas = await start()
  assert.deepEqual((await nas.module.catalog()).map(({ key, label, partOf, capabilities }) => [key, label, partOf, capabilities.map(name => name.replace('satorusaka.synology.', ''))]), [
    ['nas', 'Attic', undefined, ['nas.v1', 'storage.v1', 'drives.v1', 'backups.v1']],
    ['cpu', 'CPU', 'nas', ['sensor.number.v1']], ['memory', 'Memory', 'nas', ['sensor.number.v1']], ['temperature', 'Temperature', 'nas', ['sensor.number.v1']],
    ['down', 'Receiving', 'nas', ['sensor.number.v1']], ['up', 'Sending', 'nas', ['sensor.number.v1']],
    ['volume:volume_1', 'Volume 1', 'nas', ['storage.v1', 'sensor.number.v1']],
    ['drive:sata1', 'Drive 1 temperature', 'nas', ['sensor.number.v1']], ['drive:sata2', 'Drive 2 temperature', 'nas', ['sensor.number.v1']],
  ])
})

test('sends the password once, in the body, as the Owner typed it', async () => {
  await using nas = await start()
  await nas.module.catalog()
  await nas.module.refresh()
  const posts = nas.module.requests.filter(({ method }) => method === 'POST')
  assert.equal(posts.length, 1)
  assert.ok(posts[0]!.body!.includes('account=haku%20%26%20co&'))
  // haku-sdk 0.4.0 puts it in as typed; a Haku with HAK-697 encodes it, so any password works.
  assert.ok([password, encodeURIComponent(password)].some(sent => posts[0]!.body!.endsWith(`&passwd=${sent}`)))
  assert.ok(nas.module.requests.every(({ url }) => url.origin === 'http://192.168.1.30:5000' && !url.search.includes('passwd')))
})

test('a refused password stops Haku from trying it again, so DSM doesn’t block Haku', async () => {
  for (const [code, words] of [[400, /user name or password/], [401, /turned off/], [402, /isn’t allowed to sign in/], [403, /2-factor/], [406, /2-factor/], [407, /blocked/], [410, /new password/]] as const) {
    await using nas = await start({ [login]: refuse(code) })
    await rejects(nas.module.catalog(), words, true)
    assert.equal(nas.times(login), 1)
  }
})

test('a wrong address, a redirect and a missing https are told apart', async () => {
  await using other = await start({}, { answer: () => new Response('<html>') })
  await rejects(other.module.catalog(), /no Synology NAS at this address/, false)
  await using moved = await start({}, { answer: () => new Response('', { status: 302, headers: { location: 'https://192.168.1.30:5001/webapi/query.cgi' } }) })
  await rejects(moved.module.catalog(), /Use https:\/\/192\.168\.1\.30:5001 instead/, false)
  await using plain = await start({}, { address: '192.168.1.30:5001', answer: () => new Response('<html>The plain HTTP request was sent to HTTPS port', { status: 400 }) })
  await rejects(plain.module.catalog(), /https:\/\/ in front/, false)
})

test('keeps its session over a restart, and signs in again once DSM forgets it', async () => {
  await using first = await start()
  await first.module.catalog()
  await using second = await start({}, { store: first.module.store })
  await second.module.catalog()
  assert.equal(second.times(login), 0)
  second.nas[login] = { sid: 'session-2' }
  second.module.advance(minutes(20))
  assert.equal(value(await second.module.refresh(), 'synology.nas').cpu, 18)
  assert.equal(second.times(login), 1, 'one sign-in for all the reads that were turned away')
})

test('a session of another account isn’t used', async () => {
  const store = new Map<string, string>()
  await using first = await start({}, { store })
  await first.module.catalog()
  await using second = await start({}, { store: first.module.store, address: 'http://192.168.1.31:5000' })
  await second.module.catalog()
  assert.equal(second.times(login), 1)
})

test('the NAS at a glance, and its numbers', async () => {
  await using nas = await start()
  await nas.module.catalog()
  const reports = await nas.module.refresh()
  const { day, ...rest } = value(reports, 'synology.nas')
  assert.deepEqual(rest, {
    name: 'Attic', model: 'DS923+', version: 'DSM 7.2.2', state: 'good', headline: 'All healthy', detail: 'Attic', cpu: 18, memory: 41, used: 72, temperature: 43,
    down: '12 MB/s', up: '1.4 MB/s', uptime: 'Up 63 days', update: 'DSM 7.3 is available',
  })
  assert.equal(day.length, 24)
  assert.equal(day.at(-1).cpu, 18)
  assert.deepEqual(value(reports, 'sensor.number', 'cpu'), { value: 18, unit: '%', digits: 0 })
  assert.deepEqual(value(reports, 'sensor.number', 'down'), { value: 12.4, unit: 'MB/s', digits: 1 })
  assert.deepEqual(value(reports, 'sensor.number', 'temperature'), { value: 43, unit: '°C', digits: 0, deviceClass: 'temperature' })
  assert.deepEqual(value(reports, 'sensor.number', 'drive:sata2'), { value: 40, unit: '°C', digits: 0, deviceClass: 'temperature' })
  assert.deepEqual(value(reports, 'sensor.number', 'volume:volume_1'), { value: 71.7, unit: '%', digits: 0 })
  assert.ok(!JSON.stringify(reports).includes('SECRET123'), 'serial numbers stay on the NAS')
})

test('the processor’s last day fills hour by hour, and survives a restart', async () => {
  await using nas = await start()
  await nas.module.catalog()
  await nas.module.refresh()
  nas.nas[load] = { cpu: { user_load: 60, system_load: 0, other_load: 0 }, memory: { real_usage: 41 }, network: [] }
  nas.module.advance(minutes(60))
  assert.deepEqual(value(await nas.module.refresh(), 'synology.nas').day.slice(-3).map(({ cpu }: any) => cpu), [0, 18, 60])
  await using again = await start({}, { store: nas.module.store })
  again.module.advance(minutes(120))
  await again.module.catalog()
  assert.deepEqual(value(await again.module.refresh(), 'synology.nas').day.slice(-4).map(({ cpu }: any) => cpu), [0, 18, 60, 18])
})

test('volumes: how full, what is wrong, and USB disks beside them', async () => {
  await using nas = await start({
    [shelf]: { disks: [disk(1)], volumes: [volume(2, 3.3, 3.6), volume(1, 1, 4), volume(3, 1, 4, { status: 'crashed' }), volume(4, 1, 4, { status: 'data_scrubbing' })], storagePools: [{ id: 'reuse_2', pool_path: 'reuse_2', status: 'degrade' }] },
    'SYNO.Core.ExternalDevice.Storage.USB list': { devices: [{ dev_id: 'usb1', dev_title: 'USB Disk 1', status: 'normal', partitions: [{ total_size_mb: 2 * 1024 ** 2, used_size_mb: 300_000 }, { total_size_mb: 2 * 1024 ** 2, used_size_mb: 119_430 }] }] },
  })
  const keys = (await nas.module.catalog()).map(({ key }) => key)
  assert.ok(keys.includes('volume:usb1'))
  const reports = await nas.module.refresh()
  assert.deepEqual(value(reports, 'synology.storage').volumes.map((v: any) => [v.name, v.state, v.note, Math.round(v.used), v.freeText, v.full]), [
    ['Volume 1', 'good', 'Healthy', 25, '3 TB', false], ['Volume 2', 'warn', 'Degraded', 92, '307 GB', true], ['Volume 3', 'bad', 'Crashed', 25, '3 TB', false],
    ['Volume 4', 'good', 'Data scrubbing', 25, '3 TB', false], ['USB Disk 1', 'good', 'Healthy', 10, '3.6 TB', false],
  ])
  assert.equal(value(reports, 'synology.storage').name, 'Volume 2', 'a small tile shows the fullest one')
  assert.deepEqual([value(reports, 'synology.storage', 'volume:volume_1').name, value(reports, 'synology.storage', 'volume:volume_1').count], ['Volume 1', 1])
  const { state, headline, detail } = value(reports, 'synology.nas')
  assert.deepEqual([state, headline, detail], ['bad', 'Volume 3', 'Crashed'])
})

test('drives: which bay needs a look, and why', async () => {
  await using nas = await start({ [shelf]: { volumes: [volume(1, 1, 4)], disks: [
    disk(1), disk(2, { exceed_bad_sector_thr: true }), disk(3, { status: 'crashed' }), disk(4, { below_remain_life_thr: true, isSsd: true, temp: -1 }), disk(5, { smart_status: 'warning' }), disk(6, { diskType: 'M.2 NVMe', isSsd: true, longName: 'M.2 Drive 1' }), disk(7, { status: 'not_use' }),
  ] } })
  await nas.module.catalog()
  const report = value(await nas.module.refresh(), 'synology.drives')
  assert.deepEqual(report.drives.map((d: any) => [d.name, d.state, d.level, d.note, d.kind, d.temperature]), [
    ['Drive 1', 'good', 0, 'Healthy', 'HDD', 39], ['Drive 2', 'warn', 1, 'Bad sectors', 'HDD', 40], ['Drive 3', 'bad', 2, 'Crashed', 'HDD', 41], ['Drive 4', 'warn', 1, 'Near end of life', 'SSD', null],
    ['Drive 5', 'warn', 1, 'S.M.A.R.T. warning', 'HDD', 43], ['M.2 Drive 1', 'good', 0, 'Healthy', 'NVMe', 44], ['Drive 7', 'good', 0, 'Not in use', 'HDD', 45],
  ])
  assert.deepEqual([report.count, report.state, report.headline], [7, 'bad', '4 drives need a look'])
})

test('backups: the last result, the next run, and what is running', async () => {
  const at = { state: 'backupable', status: 'none', last_bkp_end_time: '2026/12/24 03:12:00', next_bkp_time: '2026/12/28 01:00' }
  await using nas = await start({
    'SYNO.Backup.Task list': { task_list: [1, 2, 3, 4, 5, 6].map(task_id => ({ task_id, name: `Task ${task_id}` })) },
    'SYNO.Backup.Task status 2': { ...at, last_bkp_result: 'failed' }, 'SYNO.Backup.Task status 3': { ...at, status: 'backup', last_bkp_result: 'backingup', progress: { progress: 46 } },
    'SYNO.Backup.Task status 4': { ...at, last_bkp_result: 'none', last_bkp_end_time: '' }, 'SYNO.Backup.Task status 5': { ...at, last_bkp_result: 'partial' }, 'SYNO.Backup.Task status 6': { ...at, state: 'broken', last_bkp_result: 'done' },
  })
  await nas.module.catalog()
  const report = value(await nas.module.refresh(), 'synology.backups')
  assert.deepEqual(report.items.map((t: any) => [t.name, t.state, t.note, t.next, t.percent]), [
    ['Task 2', 'bad', 'Failed today 03:12', 'Next Monday 01:00', 0], ['Task 6', 'bad', 'Destination problem', 'Next Monday 01:00', 0], ['Task 5', 'warn', 'Partly done today 03:12', 'Next Monday 01:00', 0],
    ['Task 3', 'busy', '46%', 'Next Monday 01:00', 46], ['Task 1', 'good', 'Today 02:12', 'Next tomorrow 02:00', 0], ['Task 4', 'idle', 'Never run', 'Next Monday 01:00', 0],
  ])
  assert.deepEqual([report.state, report.headline, report.detail], ['bad', '2 failed', 'of 6 backups'])
})

test('one failed backup is named, and all fine says when the last one was', async () => {
  await using nas = await start()
  await nas.module.catalog()
  const { state, headline, detail } = value(await nas.module.refresh(), 'synology.backups')
  assert.deepEqual([state, headline, detail], ['good', 'All backed up', 'Today 02:12'])
  nas.nas['SYNO.Backup.Task status 2'] = { state: 'backupable', status: 'none', last_bkp_result: 'dest_missing', last_bkp_end_time: '2026/12/24 03:00:00' }
  nas.module.advance(minutes(6))
  const failed = value(await nas.module.refresh(), 'synology.backups')
  assert.deepEqual([failed.state, failed.headline, failed.detail], ['bad', 'Documents failed', 'Today 03:00'])
})

test('an account that may only monitor still gets load and volumes, and the rest says what it needs', async () => {
  await using nas = await start({ [shelf]: refuse(105), 'SYNO.Backup.Task list': refuse(105), 'SYNO.DSM.Info getinfo': refuse(105), 'SYNO.DSM.Network list': refuse(105), 'SYNO.Core.Upgrade.Server check': refuse(105),
    'SYNO.Core.ExternalDevice.Storage.USB list': refuse(105), [system]: { model: 'DS923+', firmware_ver: 'DSM 7.2.2-72806', sys_temp: 40, up_time: '30:5:9', vol_info: [{ name: 'volume_1', status: 'normal', total_size: '4000000000000', used_size: '1000000000000' }] } })
  await nas.module.catalog()
  const reports = await nas.module.refresh()
  const glance = value(reports, 'synology.nas')
  assert.deepEqual([glance.name, glance.cpu, glance.used, glance.uptime, glance.temperature, glance.headline, glance.update], ['DS923+', 18, 25, 'Up 1 day', 40, 'Running', ''])
  assert.deepEqual(value(reports, 'synology.storage').volumes.map((v: any) => [v.name, v.used]), [['Volume 1', 25]])
  assert.deepEqual([value(reports, 'synology.drives').count, value(reports, 'synology.drives').notice], [0, 'Needs an administrator account'])
  assert.deepEqual([value(reports, 'synology.backups').count, value(reports, 'synology.backups').notice], [0, 'Needs an administrator account'])
  assert.equal(nas.times(login), 1, 'a missing permission is no reason to sign in again')
})

test('without Hyper Backup, the NAS has no backups to pick', async () => {
  await using nas = await start({ 'SYNO.Backup.Task list': undefined, 'SYNO.Backup.Task status 1': undefined, 'SYNO.Backup.Task status 2': undefined })
  assert.ok(!(await nas.module.catalog())[0]!.capabilities.includes('satorusaka.synology.backups.v1'))
  assert.equal(value(await nas.module.refresh(), 'synology.backups'), undefined)
})

test('one part that fails keeps its last answer, and doesn’t stop the others', async () => {
  await using nas = await start()
  await nas.module.catalog()
  await nas.module.refresh()
  nas.nas[shelf] = refuse(117); nas.nas[load] = refuse(1055)
  nas.module.advance(minutes(11))
  const reports = await nas.module.refresh()
  assert.equal(value(reports, 'synology.drives').count, 2)
  assert.equal(value(reports, 'synology.nas').cpu, null)
  nas.module.advance(minutes(180))
  assert.equal(value(await nas.module.refresh(), 'synology.drives'), null, 'hours old is no answer')
})

test('asks for drives and backups rarely, and for load every time', async () => {
  await using nas = await start()
  await nas.module.catalog()
  for (let turn = 0; turn < 8; turn++) { await nas.module.refresh(); nas.module.advance(30_000) }
  assert.equal(nas.times(load), 8)
  assert.deepEqual([shelf, 'SYNO.Backup.Task list', 'SYNO.Core.Upgrade.Server check'].map(nas.times), [1, 1, 1])
})

test('a new drive makes Haku list again', async () => {
  await using nas = await start()
  await nas.module.catalog()
  await nas.module.refresh()
  assert.equal(nas.module.reloads, 0)
  nas.nas[shelf] = { disks: [disk(1), disk(2), disk(3)], volumes: [volume(1, 1, 4)] }
  nas.module.advance(minutes(11))
  await nas.module.refresh()
  assert.equal(nas.module.reloads, 1)
})

test('the Test button names Synology, and sends nothing of the Owner’s', async () => {
  const answering = (answer: () => Response) => startModule({ settings: { address: '192.168.1.20:5000', account: 'haku', password: 'made-up-password' }, now, respond: ({ url }) => url.pathname === '/webapi/query.cgi' ? answer() : new Response('', { status: 404 }) })
  await using module = await answering(() => Response.json({ success: true, data: { 'SYNO.API.Auth': { path: 'entry.cgi', minVersion: 1, maxVersion: 7 } } }))
  assert.equal(await module.identify('address'), 'Synology NAS')
  assert.ok(module.requests.length === 1 && module.requests.every(({ method, headers }) => method === 'GET' && !headers.authorization && !headers['x-api-key'] && !headers['x-emby-token'] && !headers['x-plex-token']))
  await using other = await answering(() => new Response('<html>'))
  await rejects(other.identify('address'), /no .+ at this address/)
})
