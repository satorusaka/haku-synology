import { defineExtension } from 'haku-sdk/extension'
import { backups, drives, nas, storage } from './src/capabilities.ts'
import { complications } from './src/complications.ts'
import backupsWidget from './src/backups.ts'
import drivesWidget from './src/drives.ts'
import nasWidget from './src/nas.ts'
import storageWidget from './src/storage.ts'

export default defineExtension({
  id: 'satorusaka.synology',
  title: 'Synology',
  description: 'How your Synology NAS is doing: load, space, drives and backups.',
  icon: 'dns',
  iconFile: 'icon.png',
  repository: 'satorusaka/haku-synology',
  version: '1.1.0',
  haku: '0.3.0',
  widgets: [nasWidget, storageWidget, drivesWidget, backupsWidget],
  complications,
  capabilities: [nas, storage, drives, backups],
  settings: [
    { key: 'address', label: 'NAS address', type: 'address' },
    { key: 'account', label: 'User name' },
    { key: 'password', label: 'Password', secret: true },
  ],
  apiKey: { setting: 'password' },
  runtime: {
    module: 'src/module.ts',
    refreshSeconds: 30,
    local: [{ setting: 'address', protocols: ['http', 'https'], purpose: 'Reads load, volumes, drives and backup results from your NAS. It changes nothing' }],
    sendTo: { password: ['local:address'] },
  },
})
