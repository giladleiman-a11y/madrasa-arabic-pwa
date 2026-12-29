const finals = { ך: 'כ', ם: 'מ', ן: 'נ', ף: 'פ', ץ: 'צ' }

export function normalize(text) {
  return text.normalize('NFKD')
    .replace(/[\u0591-\u05C7\p{M}\p{P}\p{S}\p{Cf}]/gu, '')
    .replace(/[ךםןףץ]/g, ch => finals[ch])
    .trim().replace(/\s+/g, ' ')
}

// Only distance one matters, so a single pass suffices for insert/delete/substitute.
function oneEdit(a, b) {
  if (a.length > b.length) return oneEdit(b, a)
  if (b.length - a.length > 1) return false
  let i = 0
  while (i < a.length && a[i] === b[i]) i++
  return a.slice(i + Number(a.length === b.length)) === b.slice(i + 1)
}

export function checkAnswer(item, text) {
  const given = normalize(text)
  const answers = [item.plain, ...item.accepted, item.translit].map(normalize)
  if (answers.includes(given)) return 'right'
  return given && answers.some(answer => oneEdit(given, answer)) ? 'near' : 'wrong'
}

export function memoryLevel(r) {
  if (!r) return 0
  if (r.rating < 2) return 1
  if (r.streak >= 5 && r.days >= 30) return 4
  return r.streak >= 3 ? 3 : 2
}

// SM-2 style ease and consecutive successes. A lapse returns after ten minutes.
export function schedule(previous, rating, now = Date.now()) {
  const { ease = 2.5, days = 0, streak = 0, attempts = 0 } = previous || {}
  // Early extra practice cannot advance the review clock or inflate mastery.
  if (rating >= 1 && previous?.rating >= 2 && previous.due > now) {
    return { ...previous, attempts: attempts + 1, updatedAt: now }
  }
  const wins = previous?.rating >= 2 ? streak : 0
  const nextEase = Math.min(3, Math.max(1.3, ease + [-0.2, -0.15, 0, 0.15][rating]))
  let interval = 0, hours = 0
  // "Hard" on a card that is not yet established comes back in 12 hours, so it differs from "Good" (a day).
  if (rating === 1) hours = 12
  if (rating >= 2) {
    const easy = rating === 3
    interval = !wins ? (easy ? 4 : 1) :
      wins === 1 ? (easy ? 8 : 6) :
      Math.min(180, Math.max(days + 1, Math.round(days * ease * (easy ? 1.3 : 1))))
    if (wins === 2) interval = Math.min(15, interval)
  }
  const due = new Date(now)
  if (interval) due.setDate(due.getDate() + interval)
  else if (hours) due.setTime(now + hours * 3600000)
  else due.setTime(now + 600000)
  return { ease: nextEase, days: interval, streak: rating >= 2 ? wins + 1 : 0,
    attempts: attempts + 1, due: due.getTime(), rating, updatedAt: now,
    lapses: (previous?.lapses || 0) + Number(rating === 0) }
}

export function unitNumber(video) {
  return Number(video.unitLabel.match(/יחידה (\d+)/)[1])
}

export function material(lesson, video) {
  const items = lesson.items.filter(item => item.unit === unitNumber(video))
  return items
}

export function shuffle(items) {
  const copy = items.slice()
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[copy[i], copy[j]] = [copy[j], copy[i]]
  }
  return copy
}

export function drill(lesson, video) {
  const pool = material(lesson, video)
  return shuffle(pool).slice(0, 6)
}

export function weakItems(items, reviews) {
  const weak = items.filter(({id}) => {
    const r = reviews[id]
    return r && (r.rating <= 1 || (r.lapses > 0 && r.streak < 2))
  })
  return (weak.length ? weak.sort((a,b) => reviews[a.id].due - reviews[b.id].due) : items.filter(i => !reviews[i.id])).slice(0, 10)
}
