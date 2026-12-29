import { fitList, input, modify, padding, preview, when, widget } from 'haku-sdk/widgets'
import { backups as capability, most, states } from './capabilities.ts'
import { bar, column, heading, is, lines, mark, name, nothing, palette, row, said, soft, some, spread, wide } from './parts.ts'
import type { Item } from './parts.ts'

const backups = input('backups', capability.name)
const f = (field: string) => backups.field(field)
const all = [...states]
const empty = nothing('backup', f('notice'), f('count')), something = some(f('count'))

const tall = (item: Item) => modify(column(6,
  row(10, mark(item.state!, 20, all), wide(lines(1, name(item.name!, 14), soft(item.next!, 11, 'tertiary'))), said(item.state!, item.note!)),
  when(bar(item.percent!, 4), is(item.state!, 'busy'))), padding({ horizontal: 0, vertical: 7 }))
const short = (item: Item) => modify(row(8, mark(item.state!, 16, all), wide(name(item.name!)), said(item.state!, item.note!)), padding({ horizontal: 0, vertical: 5 }))
const tasks = (gap: number, draw: (item: Item) => ReturnType<typeof row>) => when(column(gap, heading('backup', 'Backups'), fitList(f('items'), { limit: most.tasks, overflow: 'scroll', row: draw })), something)

const base = widget('satorusaka.synology.backups', '1.1.0', 'Backups', [backups], {
  '2x2': column(0, empty, when(spread(4, heading('backup', 'Backups'), mark(f('state'), 34, all), lines(1, name(f('headline'), 14), soft(f('detail')))), something)),
  '4x2': column(0, empty, tasks(4, short)),
  '4x3..4x6': column(0, empty, tasks(6, tall)),
}, {}, palette)

const task = (name: string, state: string, note: string, next: string, percent = 0) => ({ name, state, note, next, percent })
export const sample = { count: 4, state: 'bad', headline: 'Photos failed', detail: 'Today 03:12', notice: '', items: [
  task('Photos', 'bad', 'Failed today 03:12', 'Next tomorrow 03:00'), task('Documents', 'busy', '46%', 'Next Monday 01:00', 46), task('Home folders', 'good', 'Today 02:00', 'Next tomorrow 02:00'), task('Docker', 'good', 'Yesterday 04:30', 'Next Sunday 04:30'),
] }
export default preview(base, { reports: { backups: sample } })
