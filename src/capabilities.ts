import { defineCapability } from 'haku-sdk/extension'

/** What a field of a report may hold. */
type Field = Parameters<typeof defineCapability>[0]['report']['properties'][string]

const number = { type: 'number' } as const
const maybe = { type: 'number', nullable: true } as const
const flag = { type: 'boolean' } as const
const words = (maxLength: number) => ({ type: 'string', maxLength }) as const
const object = <P extends Record<string, Field>>(properties: P) => ({ type: 'object' as const, required: Object.keys(properties), properties })
const list = (maxItems: number, properties: Record<string, Field>) => ({ type: 'array' as const, maxItems, items: object(properties) })

/** The most rows each list takes. */
export const most = { hours: 24, volumes: 16, drives: 24, tasks: 24 }

/** How a part is doing: fine, worth a look, or failing. `busy` is a backup that is running, and `idle` one that hasn't run. */
export const states = ['good', 'warn', 'bad', 'busy', 'idle'] as const
export type State = typeof states[number]
const state = { type: 'string' as const, maxLength: 12, enum: [...states] }

/** The whole NAS at a glance. `headline` and `detail` name the first thing wrong, when something is. */
export const nas = defineCapability({
  name: 'satorusaka.synology.nas.v1',
  report: object({
    name: words(80), model: words(80), version: words(48), state, headline: words(48), detail: words(80),
    cpu: maybe, memory: maybe, used: maybe, temperature: maybe, down: words(16), up: words(16), uptime: words(16), update: words(48),
    day: list(most.hours, { cpu: number }),
  }),
  actions: {},
})

const volume = { name: words(80), state, note: words(48), used: number, usedText: words(16), totalText: words(16), freeText: words(16), full: flag }
/** One volume, and every volume the resource stands for. `notice` says why there are none. */
export const storage = defineCapability({
  name: 'satorusaka.synology.storage.v1',
  report: object({ count: number, notice: words(64), ...volume, volumes: list(most.volumes, volume) }),
  actions: {},
})

/** The drives in their bays. `level` is the state as a number, 0 to 2, for the lights that are drawn. */
export const drives = defineCapability({
  name: 'satorusaka.synology.drives.v1',
  report: object({
    count: number, state, headline: words(48), notice: words(64),
    drives: list(most.drives, { name: words(80), state, level: number, note: words(48), kind: words(16), temperature: maybe }),
  }),
  actions: {},
})

/** Hyper Backup's tasks, the ones with a problem first. */
export const backups = defineCapability({
  name: 'satorusaka.synology.backups.v1',
  report: object({
    count: number, state, headline: words(80), detail: words(48), notice: words(64),
    items: list(most.tasks, { name: words(80), state, note: words(48), next: words(48), percent: number }),
  }),
  actions: {},
})
