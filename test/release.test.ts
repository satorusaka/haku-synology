import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'

// `haku verify` checks that the release matches the source and that Haku accepts it. These are the promises to the Owner.
const { widgets, complications, connection, runtime } = JSON.parse(await readFile(new URL('../haku-extension.json', import.meta.url), 'utf8'))

test('the release has four widgets, and asks for an address and a sign-in', () => {
  assert.deepEqual(widgets.map(({ path }: { path: string }) => path).sort(), ['backups', 'drives', 'nas', 'storage'].map(name => `release/satorusaka.synology.${name}.widget.json`))
  assert.deepEqual(connection.settings.map(({ key, secret = false }: { key: string; secret?: boolean }) => [key, secret]), [['address', false], ['account', false], ['password', true]])
})

test('only the NAS gets the password, and nothing can be changed on it', () => {
  assert.deepEqual(runtime.network ?? [], [])
  assert.deepEqual(runtime.local.map(({ setting }: { setting: string }) => setting), ['address'])
  assert.deepEqual(runtime.sendTo, { password: ['local:address'] })
  assert.ok(!runtime.actions)
})

test('the release has four readings for full pages', () => {
  assert.deepEqual(complications.map(({ path }: { path: string }) => path).sort(), ['backups', 'drives', 'nas', 'storage'].map(name => `release/satorusaka.synology.${name}-reading.complication.json`))
})
