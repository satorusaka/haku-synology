// What the four widgets share: their colours and the small pieces they are made of.
import { frame, glide, icon, joined, level, mapClamp, modify, paint, rect, scene, sceneSize, stack, text, value, when } from 'haku-sdk/widgets'
import type { WidgetNode, WidgetPredicate, WidgetRef } from 'haku-sdk/widgets'
import type { State } from './capabilities.ts'

export type Item = Readonly<Record<string, WidgetRef>>
type Words = Parameters<typeof text>[0]
type Glyph = Parameters<typeof icon>[0]

export const palette = {
  good: { light: '#1f9d55', dark: '#4cd97b' }, warn: { light: '#b86e00', dark: '#f5b83d' }, bad: { light: '#d1372c', dark: '#ff6b5e' },
  fill: { light: '#4a7fc1', dark: '#7fb2f0' }, rail: { light: '#dbdbd8', dark: '#313236' },
  // Drawings have no "main text" colour of their own.
  ink: { light: '#1b1c1f', dark: '#f5f5f7' }, bay: { light: '#d8d8d4', dark: '#26272b' }, slot: { light: '#b9b9b5', dark: '#3b3c42' },
}

export const size = (size: number, weight: 'light' | 'regular' | 'medium' = 'regular') => ({ size, weight })
export const is = (field: WidgetRef, equals: string | boolean | number): WidgetPredicate => ({ field, equals })
export const not = (predicate: WidgetPredicate): WidgetPredicate => ({ ...predicate, not: true })
export const some = (field: WidgetRef): WidgetPredicate => ({ field, above: 0 })

export const row = (gap: number, ...nodes: WidgetNode[]) => stack({ axis: 'horizontal', align: 'center', gap, fill: true }, ...nodes)
export const line = (gap: number, ...nodes: WidgetNode[]) => stack({ axis: 'horizontal', align: 'center', justify: 'start', gap }, ...nodes)
export const apart = (gap: number, ...nodes: WidgetNode[]) => stack({ axis: 'horizontal', align: 'center', justify: 'between', gap }, ...nodes)
export const middle = (gap: number, ...nodes: WidgetNode[]) => stack({ axis: 'horizontal', align: 'center', justify: 'center', gap }, ...nodes)
export const lines = (gap: number, ...nodes: WidgetNode[]) => stack({ axis: 'vertical', align: 'stretch', gap }, ...nodes)
export const column = (gap: number, ...nodes: WidgetNode[]) => stack({ axis: 'vertical', align: 'stretch', justify: 'start', gap, fill: true }, ...nodes)
export const spread = (gap: number, ...nodes: WidgetNode[]) => stack({ axis: 'vertical', align: 'stretch', justify: 'between', gap, fill: true }, ...nodes)
export const wide = (node: WidgetNode) => modify(node, frame({ width: 'fill' }))
const either = (...nodes: WidgetNode[]) => stack({ axis: 'horizontal', align: 'center', gap: 0 }, ...nodes)

export const name = (words: Words, points = 13) => text(words, 'body', { ...size(points, 'medium'), leading: 'normal', lines: 1 })
export const soft = (words: Words, points = 12, ink: 'secondary' | 'tertiary' = 'secondary') => level(text(words, 'body', { size: points, leading: 'normal', lines: 1 }), ink)
export const reading = (of: WidgetRef, unit: string, points = 13, weight: 'light' | 'medium' = 'medium') =>
  value(of, { digits: 0, unit, unitStyle: 'compact', fallback: '—', typography: size(points, weight), unitTypography: { size: points } })

export const heading = (glyph: Glyph, title: string, ...end: WidgetNode[]) => apart(8, line(6, level(icon(glyph, undefined, 16), 'secondary'), level(name(title), 'secondary')), ...end)
/** The middle of a tile that has nothing to list, with the reason. */
export const nothing = (glyph: Glyph, notice: WidgetRef, count: WidgetRef) => when(stack({ axis: 'vertical', align: 'center', justify: 'center', gap: 6, fill: true },
  level(icon(glyph, undefined, 28), 'tertiary'), level(text(notice, 'body', { size: 13, lines: 3 }), 'secondary')), is(count, 0))

const looks: Record<State, [glyph: Glyph, ink: string | null]> = { good: ['check_circle', 'good'], warn: ['warning', 'warn'], bad: ['error', 'bad'], busy: ['backup', 'fill'], idle: ['schedule', null] }
const each = (draw: (state: State, glyph: Glyph, ink: string | null) => WidgetNode, states: State[]) => either(...states.map(state => draw(state, ...looks[state])))
/** The state as a symbol. */
export const mark = (state: WidgetRef, points = 16, states: State[] = ['good', 'warn', 'bad']) => each((which, glyph, ink) => {
  const drawn = icon(glyph, undefined, points, which !== 'busy' && which !== 'idle')
  return when(ink ? paint(drawn, ink) : level(drawn, 'secondary'), is(state, which))
}, states)
/** Words in the colour of the state, when it asks for a look. */
export const said = (state: WidgetRef, words: Words, points = 12) => either(
  ...(['warn', 'bad'] as const).map(which => when(paint(text(words, 'body', { size: points, leading: 'normal', lines: 1 }), which), is(state, which))),
  when(soft(words, points), not(is(state, 'warn')), not(is(state, 'bad'))))

/** `percent` of the width, filled in. */
export const bar = (percent: WidgetRef, height: number, ink = 'fill') => modify(scene('fill', [
  rect(0, 0, sceneSize.width, height, 'rail', height / 2), glide(rect(0, 0, mapClamp(percent, 0, 100, 0, sceneSize.width), height, ink, height / 2)),
], { equivalent: percent, fallback: 'No reading' }), frame({ width: 'fill', height }))

/** "2 more volumes": the line for the rows that don't fit. Haku can't always tell how many. */
export const more = (one: string, other: string) => ({ text: words, count }: Readonly<Record<'text' | 'count', WidgetRef>>) => {
  const line = (noun?: string) => text(noun ? joined(' ', words, noun) : words, 'label', { size: 11, leading: 'tight', numerals: 'proportional' })
  return stack({ axis: 'horizontal', align: 'center', justify: 'start', gap: 0 },
    when(line(one), { field: count, equals: 1 }), when(line(other), { field: count, above: 1 }), when(line(), { field: count, present: false }))
}
