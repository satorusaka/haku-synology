import { capsule, frame, icon, input, joined, level, mapClamp, modify, paint, preview, rect, repeatList, scene, sceneSize, stack, sub, text, when, widget } from 'haku-sdk/widgets'
import type { WidgetRef } from 'haku-sdk/widgets'
import { most, nas as capability } from './capabilities.ts'
import { apart, bar, is, line, lines, mark, name, not, palette, reading, row, said, size, soft, spread, wide } from './parts.ts'

const nas = input('nas', capability.name)
const f = (field: string) => nas.field(field)
const fine = is(f('state'), 'good')

const meter = (label: string, percent: WidgetRef) => lines(4, apart(6, soft(label), reading(percent, '%', 12)), bar(percent, 5))
/** The processor over the last day, a bar an hour. */
const day = (height: number) => modify(repeatList(f('day'), { limit: most.hours, axis: 'horizontal', gap: 3, fill: true, item: item => {
  const tall = mapClamp(item.cpu!, 0, 100, 2, sceneSize.height)
  return scene('fill', [rect(0, sub(sceneSize.height, tall), sceneSize.width, tall, 'fill', 1.5)], { equivalent: item.cpu!, unit: '%', fallback: 'No reading' })
} }), frame({ width: 'fill', height }))
const title = (points: number) => row(7, mark(f('state')), wide(name(f('name'), points)))
const temperature = line(2, level(icon('device_thermostat', 'Temperature', 14), 'secondary'), reading(f('temperature'), '°'))
const speed = (glyph: 'arrow_downward' | 'arrow_upward', label: string, field: string) => line(2, level(icon(glyph, label, 13), 'secondary'), soft(f(field)))
const problem = said(f('state'), joined(': ', f('headline'), f('detail')))

const base = widget('satorusaka.synology.nas', '1.0.0', 'NAS', [nas], {
  '2x1': capsule(row(12, mark(f('state'), 26), stack({ axis: 'vertical', align: 'start', gap: 0 }, text(f('headline'), 'body', { ...size(15, 'medium'), lines: 1 }), soft(f('detail'))))),
  '2x2': spread(6, title(14), lines(8, meter('CPU', f('cpu')), meter('Memory', f('memory')), meter('Storage', f('used')))),
  '4x2': spread(8,
    // A problem takes the place of the name.
    apart(8, wide(row(7, mark(f('state')), when(wide(name(f('name'), 14)), fine), when(wide(problem), not(fine)))), when(soft(f('uptime')), fine), temperature),
    stack({ axis: 'horizontal', align: 'end', gap: 18 }, wide(lines(5, apart(6, soft('CPU, 24 h'), reading(f('cpu'), '%', 12)), day(62))), wide(lines(12, meter('Memory', f('memory')), meter('Storage', f('used')))))),
  '4x4': spread(10,
    apart(8, wide(lines(1, title(16), when(soft(joined(' · ', f('model'), f('version'))), fine), when(problem, not(fine)))), temperature),
    lines(6, soft('CPU, 24 h'), reading(f('cpu'), '%', 34, 'light'), day(80)),
    stack({ axis: 'horizontal', gap: 18 }, wide(meter('Memory', f('memory'))), wide(meter('Storage', f('used')))),
    apart(8, line(10, speed('arrow_downward', 'Receiving', 'down'), speed('arrow_upward', 'Sending', 'up')), soft(f('uptime'))),
    when(line(5, paint(icon('system_update_alt', undefined, 14), 'fill'), soft(f('update'))), not(is(f('update'), '')))),
}, {}, palette)

const cpu = [5, 4, 7, 5, 22, 61, 31, 12, 9, 18, 22, 15, 11, 24, 52, 30, 20, 12, 14, 36, 41, 19, 12, 18]
export const sample = {
  name: 'DiskStation', model: 'DS923+', version: 'DSM 7.3', state: 'good', headline: 'All healthy', detail: 'DiskStation', cpu: 18, memory: 41, used: 72, temperature: 43,
  down: '12 MB/s', up: '1.4 MB/s', uptime: 'Up 63 days', update: 'DSM update available', day: cpu.map(cpu => ({ cpu })),
}
export default preview(base, { reports: { nas: sample } })
