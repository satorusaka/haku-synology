import { div, fitList, frame, group, input, modify, preview, rect, repeatList, scene, sceneSize, sceneText, stack, sub, when, widget } from 'haku-sdk/widgets'
import type { WidgetRef } from 'haku-sdk/widgets'
import { drives as capability, most } from './capabilities.ts'
import { column, heading, is, name, nothing, palette, row, said, soft, some, spread, wide } from './parts.ts'
import type { Item } from './parts.ts'

const drives = input('drives', capability.name)
const f = (field: string) => drives.field(field)
const inks = ['good', 'warn', 'bad']

/** A drive in its bay: a light in the colour of its state, its temperature and the latch. */
const bay = (height: number, small: boolean) => (item: Item) => {
  const width = small ? 12 : 18, centre = div(sceneSize.width, 2), left = sub(centre, width / 2)
  return scene('fill', [
    rect(0, 0, sceneSize.width, height, 'bay', small ? 6 : 9),
    ...inks.map((ink, level) => group([rect(left, 9, width, 4, ink, 2)], { opacity: { op: 'select', args: [{ op: 'eq', args: [item.level!, level] }, 1, 0] } })),
    sceneText([centre, height / 2 + (small ? 1 : 2)], item.temperature!, small ? 13 : 17, 'ink', { digits: 0, suffix: '°' }),
    rect(left, height - 12, width, 3, 'slot', 1.5),
  ], { equivalent: item.temperature!, unit: '°C', fallback: 'No reading' })
}
const bays = (height: number, limit: number, small = false) => modify(repeatList(f('drives'), { limit, axis: 'horizontal', gap: small ? 4 : 6, fill: true, item: bay(height, small) }), frame({ width: 'fill', height }))
const light = (state: WidgetRef) => stack({ axis: 'horizontal', gap: 0 }, ...inks.map(ink => when(modify(scene([10, 4], [rect(0, 0, 10, 4, ink, 2)], { equivalent: ink }), frame({ width: 10, height: 4 })), is(state, ink))))

const headline = said(f('state'), f('headline'))
const top = heading('dns', 'Drives', headline)
const drive = (item: Item) => modify(row(10, light(item.state!), wide(name(item.name!)), said(item.state!, item.note!), modify(column(0, stack({ axis: 'horizontal', justify: 'end' }, soft(item.kind!))), frame({ width: 36 }))), frame({ width: 'fill', height: 25 }))

const empty = nothing('dns', f('notice'), f('count')), something = some(f('count'))
const base = widget('satorusaka.synology.drives', '1.0.0', 'Drives', [drives], {
  '2x2': column(0, empty, when(spread(6, heading('dns', 'Drives'), bays(64, 4, true), headline), something)),
  '4x2': column(0, empty, when(spread(8, top, bays(94, 8)), something)),
  '4x4': column(0, empty, when(column(10, top, bays(84, 8), fitList(f('drives'), { limit: most.drives, row: drive, remainderNoun: { one: 'drive', other: 'drives' } })), something)),
}, {}, palette)

const sampleDrive = (bay: number, temperature: number, state = 'good', note = 'Healthy', kind = 'HDD') => ({ name: `Drive ${bay}`, state, level: inks.indexOf(state), note, kind, temperature })
export const sample = { count: 4, state: 'good', headline: 'All healthy', notice: '', drives: [sampleDrive(1, 38), sampleDrive(2, 39), sampleDrive(3, 41), sampleDrive(4, 38)] }
export const troubled = { ...sample, count: 6, state: 'warn', headline: 'Drive 3 needs a look', drives: [
  sampleDrive(1, 38), sampleDrive(2, 39), sampleDrive(3, 47, 'warn', 'Bad sectors'), sampleDrive(4, 38), sampleDrive(5, 36, 'good', 'Healthy', 'SSD'), sampleDrive(6, 36, 'good', 'Healthy', 'SSD'),
] }
export default preview(base, { reports: { drives: sample } })
