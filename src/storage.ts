import { arc, fitList, frame, glide, input, joined, level, mapClamp, modify, padding, preview, scene, sceneText, stack, text, when, widget } from 'haku-sdk/widgets'
import type { WidgetRef } from 'haku-sdk/widgets'
import { most, storage as capability } from './capabilities.ts'
import { apart, bar, column, heading, is, line, lines, mark, middle, name, nothing, palette, reading, row, said, soft, some, spread, wide } from './parts.ts'
import type { Item } from './parts.ts'

const storage = input('storage', capability.name)
const f = (field: string) => storage.field(field)
const something = some(f('count')), empty = nothing('hard_drive', f('notice'), f('count'))

/** `filled` in the usual colour, or amber once nearly full. */
const warned = (full: WidgetRef, filled: (ink: string) => ReturnType<typeof bar>) => stack({ axis: 'vertical', align: 'stretch', gap: 0 }, when(filled('fill'), is(full, false)), when(filled('warn'), is(full, true)))
const ring = (size: number) => warned(f('full'), ink => {
  const middle: [number, number] = [size / 2, size / 2], radius = size / 2 - 4.5
  return modify(scene([size, size], [
    arc(middle, radius, -90, 360, 'rail', 8), glide(arc(middle, radius, -90, mapClamp(f('used'), 0, 100, 0, 360), ink, 8, { cap: 'round' })), sceneText(middle, f('used'), 17, 'ink', { digits: 0, suffix: '%' }),
  ], { equivalent: f('used'), unit: '%', fallback: 'No reading' }), frame({ width: size, height: size }))
})
const free = (item: Item) => line(4, name(item.freeText!, 12), soft('free'))
const top = { state: f('state'), name: f('name'), freeText: f('freeText') }

const volume = (tall: boolean) => (item: Item) => modify(lines(tall ? 6 : 5,
  apart(8, row(6, mark(item.state!, 15), wide(name(item.name!, tall ? 14 : 13))), free(item)),
  warned(item.full!, ink => bar(item.used!, tall ? 8 : 6, ink)),
  ...(tall ? [apart(8, said(item.state!, item.note!), soft(joined(' of ', item.usedText!, item.totalText!)))] : []),
), padding({ horizontal: 0, vertical: tall ? 7 : 4 }))
const volumes = (tall: boolean) => when(column(tall ? 8 : 6, heading('hard_drive', 'Storage'),
  fitList(f('volumes'), { limit: most.volumes, row: volume(tall), remainderNoun: { one: 'volume', other: 'volumes' } })), something)

const base = widget('satorusaka.synology.storage', '1.0.0', 'Storage', [storage], {
  '2x1': column(0, when(level(text(f('notice'), 'body', { size: 12, lines: 3 }), 'secondary'), is(f('count'), 0)), when(spread(4, apart(6, wide(name(f('name'))), reading(f('used'), '%')), warned(f('full'), ink => bar(f('used'), 7, ink)), free(top)), something)),
  '2x2': column(0, empty, when(spread(4, row(6, mark(f('state'), 15), wide(name(f('name')))), middle(0, ring(74)), middle(0, free(top))), something)),
  '4x2': column(0, empty, volumes(false)),
  '4x4': column(0, empty, volumes(true)),
}, {}, palette)

const sampleVolume = (name: string, state: string, note: string, used: number, usedText: string, totalText: string, freeText: string) => ({ name, state, note, used, usedText, totalText, freeText, full: used >= 90 })
const volumesSample = [
  sampleVolume('Volume 1', 'good', 'Healthy', 72, '10.4 TB', '14.5 TB', '4.1 TB'), sampleVolume('Volume 2', 'warn', 'Degraded', 91, '3.3 TB', '3.6 TB', '320 GB'), sampleVolume('USB Disk 1', 'good', 'Healthy', 38, '1.5 TB', '4 TB', '2.5 TB'),
]
export const sample = { count: 3, notice: '', ...volumesSample[0]!, volumes: volumesSample }
export default preview(base, { reports: { storage: sample } })
