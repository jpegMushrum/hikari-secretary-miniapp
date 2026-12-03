const moscowDate = new Intl.DateTimeFormat('ru-RU', {
  day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Moscow',
})
const moscowTime = new Intl.DateTimeFormat('ru-RU', {
  hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Moscow',
})

export function formatLastSubmissionMinute(deadline: string) {
  const last = new Date(Date.parse(deadline) - 1)
  return moscowDate.format(last) + ' в ' + moscowTime.format(last) + ' МСК'
}
