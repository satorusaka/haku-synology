import { concat, defineComplication, fmt, iconWhen, input, setting, textSetting } from 'haku-sdk/widgets'
import type { WidgetRef } from 'haku-sdk/widgets'
import { sample as backupsSample } from './backups.ts'
import * as capabilities from './capabilities.ts'
import { sample as drivesSample } from './drives.ts'
import { sample as nasSample } from './nas.ts'
import { sample as storageSample } from './storage.ts'

/** The usual icon, or a warning while something needs a look. */
const watched = (state: WidgetRef, icon: Parameters<typeof iconWhen>[1]) => iconWhen([{ field: state, equals: 'bad' }], 'error', iconWhen([{ field: state, equals: 'warn' }], 'warning', icon))
const named = (initial: string) => ({ label: textSetting('Name', initial) })

const nas = input('nas', capabilities.nas.name)
const nasSettings = named('Synology NAS'), nasName = setting(nasSettings, 'label')
const health = defineComplication({
  key: 'satorusaka.synology.nas-reading', release: '1.0.0', title: 'NAS health', shape: 'inline', inputs: [nas], settings: nasSettings,
  content: { icon: watched(nas.field('state'), 'dns'), text: nas.field('headline'), label: nasName, spoken: concat(nasName, ': ', nas.field('headline')), short: nasName },
  preview: { settings: { label: 'DiskStation' }, reports: { nas: nasSample } },
})

// A NAS shows its fullest volume.
const storage = input('storage', capabilities.storage.name)
const none = [{ field: storage.field('count'), equals: 0 }]
const free = fmt.when(none, 'No volumes', concat(storage.field('freeText'), ' free'))
const space = defineComplication({
  key: 'satorusaka.synology.storage-reading', release: '1.0.0', title: 'Free space', shape: 'inline', inputs: [storage],
  content: { icon: watched(storage.field('state'), 'hard_drive'), text: free, label: storage.field('name'), spoken: fmt.when(none, 'No volumes', concat(storage.field('name'), ': ', free)), short: 'Storage' },
  preview: { reports: { storage: storageSample } },
})

/** What a list says of itself, or why it is empty. */
const headline = (field: (key: string) => WidgetRef) => fmt.when([{ field: field('count'), equals: 0 }], field('notice'), field('headline'))

const bays = input('drives', capabilities.drives.name)
const drives = defineComplication({
  key: 'satorusaka.synology.drives-reading', release: '1.0.0', title: 'Drives', shape: 'inline', inputs: [bays],
  content: { icon: watched(bays.field('state'), 'hard_disk'), text: headline(bays.field), label: 'Drives', spoken: concat('Drives: ', headline(bays.field)), short: 'Drives' },
  preview: { reports: { drives: drivesSample } },
})

const tasks = input('backups', capabilities.backups.name)
const backups = defineComplication({
  key: 'satorusaka.synology.backups-reading', release: '1.0.0', title: 'Backups', shape: 'inline', inputs: [tasks],
  content: { icon: watched(tasks.field('state'), 'backup'), text: headline(tasks.field), label: 'Backups', spoken: concat('Backups: ', headline(tasks.field)), short: 'Backups' },
  preview: { reports: { backups: backupsSample } },
})

export const complications = [health, space, drives, backups]
