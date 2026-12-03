import { firstClosedDate, moscowInput } from './format'

function calendarDay(boundary: string | null, exclusiveEnd = false) {
  if (!boundary) return ''
  const time = Date.parse(boundary)
  if (!Number.isFinite(time)) return ''
  const included = new Date(exclusiveEnd ? time - 1 : time)
  return moscowInput(included.toISOString()).slice(0, 10)
}

type Props = {
  startLabel: string
  from: string | null
  to: string | null
  onFrom: (boundary: string) => void
  onTo: (boundary: string) => void
  onReset: () => void
}

export function DateRangeFilters({ startLabel, from, to, onFrom, onTo, onReset }: Props) {
  const midnight = 'T00:00:00+03:00'
  return <div className="toolbar date-range-filters">
    <label className="filter">
      <span>{startLabel}</span>
      <input type="date" value={calendarDay(from)}
        onChange={({ target }) => onFrom(target.value ? target.value + midnight : '')} />
    </label>
    <label className="filter">
      <span>До (включая)</span>
      <input type="date" value={calendarDay(to, true)}
        onChange={({ target }) => onTo(target.value ? firstClosedDate(target.value) + midnight : '')} />
    </label>
    <button className="text-button" onClick={onReset}>Сбросить</button>
  </div>
}
