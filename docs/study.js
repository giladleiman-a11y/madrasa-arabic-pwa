const finalForms = { ך:'כ', ם:'מ', ן:'נ', ף:'פ', ץ:'צ' }

export function normalize(text) {
  return String(text || '')
    .replace(/[\u0591-\u05C7]/gu, '')
    .replace(/[״"׳'.,?!؟:־\-()]/g, '')
    .replace(/[ךםןףץ]/g, ch => finalForms[ch])
    .replace(/\s+/g, ' ')
    .trim()
}

function oneEdit(a, b) {
  if (Math.abs(a.length - b.length) > 1) return false
  let i = 0, j = 0, edits = 0
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i++; j++; continue }
    if (++edits > 1) return false
    if (a.length > b.length) i++
    else if (b.length > a.length) j++
    else { i++; j++ }
  }
  return edits + (a.length - i) + (b.length - j) === 1
}

export function checkAnswer(item, text) {
  const given = normalize(text)
  const answers = [item.plain, item.translit, ...(item.accepted || [])].map(normalize)
  if (answers.includes(given)) return 'right'
  return given && answers.some(answer => oneEdit(given, answer)) ? 'near' : 'wrong'
}

export function memoryLevel(r) {
  if (!r) return 0
  if (r.rating < 2) return 1
  if (r.streak >= 5 && r.days >= 30) return 4
  if (r.streak >= 3) return 3
  return 2
}

export function schedule(previous, rating, now = Date.now()) {
  const { ease = 2.5, days = 0, streak = 0, attempts = 0 } = previous || {}
  // Practicing before a card is due counts as an attempt, without inflating mastery streak/interval.
  // Rating "Hard" (1) or "Again" (0) still brings the card back sooner so struggles aren't ignored.
  if (rating >= 2 && previous?.rating >= 2 && previous.due > now) {
    return { ...previous, attempts: attempts + 1, updatedAt: now }
  }
  const wins = previous?.rating >= 2 ? streak : 0
  const nextEase = Math.min(3, Math.max(1.3, ease + [-0.2, -0.15, 0, 0.15][rating]))
  let interval = 0, hours = 0
  // "Hard" brings a card back in 12 hours, clearly distinct from "Good" (1+ day) and "Again" (10 min).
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

const minimalPairs = [
  ['l1_i1','l1_i2'], ['l1_i5','l1_i41'], ['l1_i4','l1_i36'], ['l1_i29','l1_i30'],
  ['l1_i44','l1_i45'], ['l2_i3','l2_i29'], ['l2_i6','l2_i26'], ['l2_i9','l2_i37'],
  ['l2_i10','l2_i12'], ['l2_i42','l8_i20'], ['l2_i33','l2_i34'], ['l3_i6','l3_i33'],
  ['l6_i2','l6_i15']
]
const pairOf = new Map(minimalPairs.flatMap(([a,b]) => [[a,b],[b,a]]))

export function listeningChoices(item, allItems, count = 4) {
  const picks = [item]
  const seen = new Set([item.id])
  const seenHebrew = new Set([item.hebrew])
  const partnerId = pairOf.get(item.id)
  if (partnerId) {
    const partner = allItems.find(x => x.id === partnerId)
    if (partner && !seenHebrew.has(partner.hebrew)) {
      picks.push(partner)
      seen.add(partner.id)
      seenHebrew.add(partner.hebrew)
    }
  }
  const sameKind = shuffle(allItems.filter(x => !seen.has(x.id) && x.kind === item.kind))
  const rest = shuffle(allItems.filter(x => !seen.has(x.id) && x.kind !== item.kind))
  for (const candidate of sameKind.concat(rest)) {
    if (picks.length >= count) break
    if (seenHebrew.has(candidate.hebrew)) continue
    picks.push(candidate)
    seen.add(candidate.id)
    seenHebrew.add(candidate.hebrew)
  }
  return shuffle(picks)
}
