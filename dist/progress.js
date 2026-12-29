import course from './data/curriculum.js'
import { unitNumber, weakItems } from './study.js'

const videos = course.lessons.flatMap(l => l.videos)
const validUnit = new Set(videos.map(v => v.id))
const validItem = new Set(course.lessons.flatMap(l => l.items.map(i => i.id)))
const timestamp = value => Date.parse(value) || 0
const iso = ms => ms ? new Date(ms).toISOString() : null
const blankDay = { itemsPracticed:0, quizzesCompleted:0, minutesSpent:0, quizPoints:0, quizBest:0, unitsWatched:0 }
const blankUnit = { watched:false, watchedAt:0, quizBestScore:0, quizAttempts:0, completed:false }

export function loadState(saved) {
  const s = {
    watched: [], last: videos[0].id, reviews:{}, unitProgress:{}, dailyActivity:{},
    speed:1, script:true, list:false, metric:'watch', voice:'', owner:null,
    displayName:'', dailyGoalMinutes:15, preferencesAt:0
  }
  if (!Array.isArray(saved?.watched)) return s
  for (const field of ['script','list','metric','voice','displayName','dailyGoalMinutes','preferencesAt','speed']) {
    if (typeof saved[field] === typeof s[field]) s[field] = saved[field]
  }
  if (typeof saved.owner === 'string') s.owner = saved.owner
  if (validUnit.has(saved.last)) s.last = saved.last
  for (const {id} of videos) {
    const row = saved.unitProgress?.[id]
    if (row || saved.watched.includes(id)) {
      const watched = !!row?.watched || saved.watched.includes(id)
      s.unitProgress[id] = { ...blankUnit, ...row, watched, completed:watched && row?.quizAttempts > 0 }
      if (watched) s.watched.push(id)
    }
  }
  for (const [key,day] of Object.entries(saved.dailyActivity || {})) {
    if (/^\d{4}-\d\d-\d\d$/.test(key)) s.dailyActivity[key] = { ...blankDay, ...day }
  }
  for (const [key,r] of Object.entries(saved.reviews || {})) {
    if (validItem.has(key) && Number.isFinite(r?.due)) {
      s.reviews[key] = { ...r, lapses:r.lapses ?? Number(r.rating === 0),
        updatedAt:r.updatedAt ?? Math.max(1,r.due - (r.days ? r.days*86400000 : 600000)) }
    }
  }
  return s
}

// Unit numbers restart in every lesson, so match each item within its own lesson.
export function learnedItems(s) {
  const watched = new Set(s.watched || [])
  return course.lessons.flatMap(lesson => {
    const learnedUnits = new Set(lesson.videos.filter(video => {
      const u = s.unitProgress?.[video.id]
      return watched.has(video.id) || u?.watched || (u?.quizAttempts || 0) > 0
    }).map(unitNumber))
    return lesson.items.filter(item => learnedUnits.has(item.unit) || Boolean(s.reviews?.[item.id]))
  })
}

export function learnedCardItems(s, deck = 'all', now = Date.now()) {
  const learned = learnedItems(s)
  if (deck === 'weak') return weakItems(learned, s.reviews || {})
  if (deck === 'due') {
    return learned.filter(i => s.reviews?.[i.id]?.due <= now)
      .sort((a,b) => s.reviews[a.id].due - s.reviews[b.id].due)
  }
  const lesson = course.lessons.find(l => String(l.lessonNum) === String(deck))
  if (!lesson) return learned
  const ids = new Set(learned.map(i => i.id))
  return lesson.items.filter(i => ids.has(i.id))
}

export function dateKey(offset = 0, now = new Date()) {
  const d = new Date(now.getFullYear(),now.getMonth(),now.getDate()+offset,12)
  return [d.getFullYear(),d.getMonth()+1,d.getDate()].map(v=>String(v).padStart(2,'0')).join('-')
}

export function streaks(activity, now = new Date()) {
  const days = Object.keys(activity).filter(key => key <= dateKey(0,now) &&
    Object.keys(blankDay).some(field => activity[key][field] > 0)).sort()
  let run = 0, longest = 0, last = null
  for (const day of days) {
    run = Date.parse(day) - Date.parse(last) === 86400000 ? run + 1 : 1
    longest = Math.max(longest, run)
    last = day
  }
  return { current:last >= dateKey(-1,now) ? run : 0, longest, last }
}

export function today(s) {
  return s.dailyActivity[dateKey()] ??= { ...blankDay }
}

export function markUnit(s,id,watched) {
  const u = s.unitProgress[id] ??= { ...blankUnit }
  if (watched && !u.watched) today(s).unitsWatched++
  u.watched = watched
  u.watchedAt = Date.now()
  u.completed = watched && u.quizAttempts > 0
  s.watched = videos.filter(v=>s.unitProgress[v.id]?.watched).map(v=>v.id)
}

export function recordQuiz(s, score, video) {
  const d = today(s)
  d.quizzesCompleted++
  d.quizPoints += score
  d.quizBest = Math.max(d.quizBest, score)
  if (!video) return
  const u = s.unitProgress[video.id] ??= { ...blankUnit }
  u.quizAttempts++
  u.quizLastScore = score
  u.quizBestScore = Math.max(u.quizBestScore, score)
  u.completed = u.watched
}

// Cloud dates are instants except activity_date, which is the learner's calendar day.
export function mergeCloud(s, cloud) {
  const p = cloud.profiles?.[0]
  if (p && (!s.preferencesAt || timestamp(p.preferences_at) > s.preferencesAt)) {
    s.displayName = p.display_name ?? ''
    s.dailyGoalMinutes = p.daily_goal_minutes
    s.preferencesAt = timestamp(p.preferences_at)
  }
  for (const r of cloud.unit_progress || []) {
    if (!validUnit.has(r.unit_id)) continue
    const u = s.unitProgress[r.unit_id] ??= { ...blankUnit }
    const time = timestamp(r.watched_at)
    // Union the histories unless a later explicit toggle undid the mark.
    if (time && u.watchedAt && time !== u.watchedAt) {
      if (time > u.watchedAt) u.watched = r.watched_video
    } else u.watched ||= r.watched_video
    u.watchedAt = Math.max(u.watchedAt,time)
    u.quizAttempts = Math.max(u.quizAttempts,r.quiz_attempts)
    u.quizBestScore = Math.max(u.quizBestScore,r.quiz_best_score)
    u.completed = u.watched && u.quizAttempts > 0
  }
  s.watched = videos.filter(v=>s.unitProgress[v.id]?.watched).map(v=>v.id)
  for (const r of cloud.flashcard_progress || []) {
    if (!validItem.has(r.item_id)) continue
    const local = s.reviews[r.item_id]
    const updatedAt = timestamp(r.reviewed_at || r.updated_at)
    const attempts = Math.max(r.attempts || 0,r.repetitions + r.lapses)
    const remote = { updatedAt, ease:r.ease_factor, days:r.interval_days, streak:r.repetitions,
      due:timestamp(r.due_at), rating:r.last_rating ?? (r.repetitions ? 2 : 0) }
    const newer = !local || updatedAt > local.updatedAt || (updatedAt === local.updatedAt && attempts > local.attempts)
    s.reviews[r.item_id] = { ...(newer ? remote : local),
      attempts:Math.max(attempts, local?.attempts || 0), lapses:Math.max(r.lapses,local?.lapses || 0) }
  }
  for (const r of cloud.daily_activity || []) {
    const d = s.dailyActivity[r.activity_date] ??= { ...blankDay }
    for (const [key, column] of Object.entries(dayColumns)) d[key] = Math.max(d[key],r[column] || 0)
  }
}

const dayColumns = { itemsPracticed:'items_practiced', minutesSpent:'minutes_spent', quizzesCompleted:'quizzes_completed',
  quizPoints:'quiz_points', quizBest:'quiz_best', unitsWatched:'units_watched' }

export function cloudRows(s, user_id) {
  const {current,longest,last} = streaks(s.dailyActivity)
  return {
    profiles:[{ id:user_id, display_name:s.displayName || null, daily_goal_minutes:s.dailyGoalMinutes,
      current_streak:current, longest_streak:longest, last_active_date:last, preferences_at:iso(s.preferencesAt) }],
    unit_progress:Object.entries(s.unitProgress).map(([unit_id,u])=>({ user_id, unit_id,
      watched_video:u.watched, watched_at:iso(u.watchedAt), quiz_best_score:u.quizBestScore,
      quiz_attempts:u.quizAttempts, completed:u.completed })),
    flashcard_progress:Object.entries(s.reviews).map(([item_id,r])=>({ user_id, item_id,
      ease_factor:r.ease, interval_days:r.days, repetitions:r.streak, due_at:iso(r.due),
      lapses:r.lapses, attempts:r.attempts, last_rating:r.rating, reviewed_at:iso(r.updatedAt) })),
    daily_activity:Object.entries(s.dailyActivity).map(([activity_date,d])=>({ user_id, activity_date,
      ...Object.fromEntries(Object.entries(dayColumns).map(([key,col])=>[col,d[key]])) }))
  }
}
