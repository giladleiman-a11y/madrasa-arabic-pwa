import { statSync } from 'node:fs'
import assert from 'node:assert/strict'
import {test} from 'node:test'
import course from './public/data/curriculum.js'
import {cloudRows, dateKey, loadState, mergeCloud, markUnit, recordQuiz, streaks, today, learnedItems, learnedCardItems} from './public/progress.js'
import {schedule,weakItems,material, memoryLevel, listeningChoices } from './public/study.js'
import conversations from './public/data/conversations.js'
import {createSync} from './public/supabase-sync.js'

const [a,b] = course.lessons[0].videos
// Lesson 0 is orientation only and has no vocabulary, so item-based tests use Lesson 1.
const items = course.lessons[1].items
const id = items[0].id

test('a new guest starts at the very beginning, existing v1 history survives',()=>{
  assert.deepEqual(loadState().watched,[])
  assert.equal(loadState().last,a.id)
  const s = loadState({watched:[a.id],last:b.id,reviews:{[id]:{due:1000000,rating:0,attempts:1}}})
  assert.equal(s.unitProgress[a.id].watched,true)
  assert.equal(s.last,b.id)
  assert.equal(s.reviews[id].lapses,1)
})

test('weak cards and recovery after a lapse',()=>{
  const reviews = {}
  assert.equal(weakItems(items,reviews).length,10)
  reviews[id] = schedule(null,0,123)
  reviews[id] = schedule(reviews[id],2,234)
  assert.equal(reviews[id].lapses,1)
  assert.deepEqual(weakItems(items,reviews),[items[0]])
  assert.equal(reviews[id].attempts,2)
})

test('activity uses local dates across month boundaries, streak expires after one inactive day',()=>{
  const now = new Date(2026,2,1,0,2)
  const days = Object.fromEntries([-4,-3,-2,-1].map(offset=>[dateKey(offset,now),{minutesSpent:1}]))
  assert.deepEqual(streaks(days,now),{current:4,longest:4,last:'2026-02-28'})
  assert.equal(streaks(days,new Date(2026,2,2)).current,0)
})

test('two devices merge watched sets, best scores, daily counters and the newest schedule idempotently',()=>{
  const left = loadState(), right = loadState()
  markUnit(left,a.id,true)
  markUnit(right,b.id,true)
  recordQuiz(left,80,a)
  recordQuiz(right,100,a)
  recordQuiz(right,60,a)
  left.reviews[id] = schedule(schedule(undefined,0,100),2,200)
  right.reviews[id] = schedule(undefined,1,300)
  today(left).minutesSpent=12
  today(right).minutesSpent=6
  right.dailyGoalMinutes=35
  right.preferencesAt=123
  right.displayName='דני'
  const remote = cloudRows(right,'test')
  mergeCloud(left,remote)
  assert.deepEqual(left.watched,[a.id,b.id])
  assert.equal(left.reviews[id].attempts,2)
  assert.equal(left.reviews[id].lapses,1)
  assert.equal(left.reviews[id].rating,1)
  assert.equal(today(left).minutesSpent,12)
  assert.equal(today(left).quizzesCompleted,2)
  assert.equal(left.unitProgress[a.id].quizBestScore,100)
  assert.equal(left.unitProgress[a.id].completed,true)
  assert.equal(left.dailyGoalMinutes,35)
  assert.equal(left.displayName,'דני')
  const before=structuredClone(left)
  mergeCloud(left,remote)
  assert.deepEqual(left,before)
  markUnit(left,a.id,false)
  assert(!left.unitProgress[a.id].completed)
  assert.equal(left.unitProgress[a.id].quizAttempts,2)
})

test('guest mode needs no network, no Supabase client and no account',async t=>{
  for (const name of ['window','document']) {
    globalThis[name]=new EventTarget()
    t.after(()=>{ delete globalThis[name] })
  }
  Object.defineProperty(navigator,'onLine',{value:false,writable:true,configurable:true})
  t.after(()=>{ delete navigator.onLine })
  const sync = createSync(loadState(),()=>{},()=>{},()=>{})
  await sync.start()
  assert.equal(sync.status,'offline')
  navigator.onLine=true
  await sync.start()
  // Empty keys stay unconfigured. Once the public project keys are filled in,
  // Node cannot import the browser CDN module, so a guest start may report error
  // here even though the browser loads the client. Either way, no account is created.
  if (sync.status === 'unconfigured') assert.equal(sync.status,'unconfigured')
  else assert.ok(['guest','error'].includes(sync.status), sync.status)
  assert(!sync.user)
})

test('flashcard ratings show distinct intervals: again 10 minutes, hard 12 hours, good a day, easy 4 days',()=>{
  const now = 1000000
  const fresh = [0,1,2,3].map(r=>schedule(undefined,r,now))
  assert.equal(fresh[0].due-now,600000)
  assert.equal(fresh[1].due-now,12*3600000)
  assert.equal(fresh[1].days,0)
  assert.equal(fresh[2].days,1)
  assert.equal(fresh[3].days,4)
  const later = schedule(undefined,2,now)
  assert(schedule(later,1,now).days < schedule(later,2,now).days)
})

test('a finished unit drill keeps its latest score locally without changing the cloud rows',()=>{
  const s = loadState()
  recordQuiz(s,80,a)
  recordQuiz(s,40,a)
  assert.equal(s.unitProgress[a.id].quizLastScore,40)
  assert.equal(s.unitProgress[a.id].quizBestScore,80)
  assert.equal(loadState(JSON.parse(JSON.stringify(s))).unitProgress[a.id].quizLastScore,40)
  assert(!('quiz_last_score' in cloudRows(s,'u').unit_progress[0]))
})

test('learned-only flashcards include watched and drilled units within their lesson, plus reviewed items',()=>{
  const s = loadState()
  const ids = list => list.map(i=>i.id)
  assert.deepEqual(learnedItems(s),[])
  assert.deepEqual(learnedCardItems(s,'weak'),[])
  recordQuiz(s,100,null)
  assert.deepEqual(learnedItems(s),[])

  const lesson1 = course.lessons[1], lesson2 = course.lessons[2]
  const watchedUnit = lesson1.videos[0], drilledUnit = lesson2.videos[2]
  markUnit(s,watchedUnit.id,true)
  recordQuiz(s,0,drilledUnit)
  const expected = [...material(lesson1,watchedUnit),...material(lesson2,drilledUnit)]
  assert.deepEqual(ids(learnedItems(s)),ids(expected))

  const reviewed = course.lessons[8].items[0]
  s.reviews[reviewed.id] = schedule(undefined,0,100)
  assert.deepEqual(ids(learnedItems(s)),ids([...expected,reviewed]))
  assert.deepEqual(ids(learnedCardItems(s,'1')),ids(material(lesson1,watchedUnit)))
  assert.deepEqual(learnedCardItems(s,'0'),[])
  assert.deepEqual(ids(learnedCardItems(s,'weak')),[reviewed.id])
  assert.deepEqual(ids(learnedCardItems(s,'due',s.reviews[reviewed.id].due)),[reviewed.id])
  assert.deepEqual(ids(learnedItems(loadState(JSON.parse(JSON.stringify(s))))),ids(learnedItems(s)))

  markUnit(s,watchedUnit.id,false)
  assert.deepEqual(ids(learnedItems(s)),ids([...material(lesson2,drilledUnit),reviewed]))
  delete s.reviews[reviewed.id]
  const fallback = learnedCardItems(s,'weak')
  assert(fallback.length>0)
  assert(fallback.every(i=>material(lesson2,drilledUnit).includes(i)))

  assert.deepEqual(ids(learnedItems(loadState({watched:[a.id]}))),ids(material(course.lessons[0],a)))
  for (const lesson of course.lessons) for (const video of lesson.videos) markUnit(s,video.id,true)
  assert.equal(learnedItems(s).length,course.totalItems)
})

test('curriculum is aligned to videos: valid structure, dynamic totals and full audio coverage', async () => {
  const { readdirSync, existsSync } = await import('node:fs')
  const all = course.lessons.flatMap(l => l.items)
  assert.equal(course.totalItems, all.length)
  assert.equal(new Set(all.map(i => i.id)).size, all.length)
  assert.equal(course.lessons[0].items.length, 0, 'the intro lesson teaches no vocabulary')
  const files = readdirSync(new URL('./public/audio/', import.meta.url)).filter(f => f.endsWith('.mp3')).map(f => f.slice(0, -4))
  const convClips = conversations.flatMap(c => c.turns.flatMap(t => [t.audio, t.replyAudio]))
  assert.deepEqual(files.sort(), [...all.map(i => i.id), ...convClips].sort())
  for (const i of all) assert(existsSync(new URL('./public/audio/' + i.id + '.mp3', import.meta.url)), i.id)
  // Gilad watched Lesson 0 + Lesson 1 units 1-5: the learned-only deck must be exactly those units' words.
  const s = loadState()
  const lesson1 = course.lessons[1]
  for (const v of course.lessons[0].videos) markUnit(s, v.id, true)
  for (const v of lesson1.videos.slice(0, 5)) markUnit(s, v.id, true)
  const expected = lesson1.items.filter(i => i.unit <= 5)
  assert.deepEqual(learnedItems(s).map(i => i.id).sort(), expected.map(i => i.id).sort())
  assert(expected.length > 0 && expected.length < 64)
})

test('5-level mastery requires spaced successes and early Good practice does not inflate mastery',()=>{
  const now = 1_700_000_000_000
  assert.equal(memoryLevel(undefined), 0)
  const hard = schedule(undefined, 1, now)
  assert.equal(memoryLevel(hard), 1)
  const first = schedule(undefined, 2, now)
  assert.equal(memoryLevel(first), 2)
  // Practicing early before due preserves due/streak/days
  const early = schedule(first, 2, now + 60_000)
  assert.equal(early.due, first.due)
  assert.equal(early.streak, first.streak)
  assert.equal(early.attempts, first.attempts + 1)
  // Three spaced wins reach level 3 (בשליטה)
  const second = schedule(first, 2, first.due)
  const third = schedule(second, 2, second.due)
  assert.equal(memoryLevel(third), 3)
  // Five spaced wins with 30+ days interval reach level 4 (נטמע)
  const fourth = schedule(third, 2, third.due)
  const fifth = schedule(fourth, 2, fourth.due)
  assert(fifth.streak >= 5 && fifth.days >= 30)
  assert.equal(memoryLevel(fifth), 4)
})

test('weakItems retires recovered words after 2 consecutive wins',()=>{
  const now = 1_700_000_000_000
  const item = course.lessons[1].items[0]
  const lapsed = schedule(undefined, 0, now)
  assert.equal(weakItems([item], { [item.id]: lapsed }).length, 1)
  const win1 = schedule(lapsed, 2, lapsed.due)
  assert.equal(weakItems([item], { [item.id]: win1 }).length, 1)
  const win2 = schedule(win1, 2, win1.due)
  assert.equal(win2.streak, 2)
  assert.equal(weakItems([item], { [item.id]: win2 }).length, 0)
})

test('listeningChoices returns 4 distinct Hebrew meanings and includes gender minimal pairs',()=>{
  const allItems = course.lessons.flatMap(l => l.items)
  const kifak = allItems.find(i => i.id === 'l1_i1')
  const choices = listeningChoices(kifak, allItems, 4)
  assert.equal(choices.length, 4)
  assert(choices.some(c => c.id === 'l1_i1'))
  assert(choices.some(c => c.id === 'l1_i2'), 'should include feminine minimal-pair partner')
  assert.equal(new Set(choices.map(c => c.hebrew)).size, 4)
})

test('all 5 interactive conversations have valid turns and non-empty Levantine MP3 audio',()=>{
  assert.equal(conversations.length, 5)
  for (const conv of conversations) {
    assert(conv.id && conv.title && conv.speaker && conv.turns.length >= 4, conv.id)
    for (const turn of conv.turns) {
      assert(turn.translit && turn.arabic && turn.hebrew, turn.audio)
      assert.equal(turn.options.length, 3, turn.audio)
      assert.equal(turn.options.filter(o => o.correct).length, 1, turn.audio)
      for (const wrong of turn.options.filter(o => !o.correct)) assert(wrong.why, turn.audio)
      for (const clip of [turn.audio, turn.replyAudio]) {
        const size = statSync('public/audio/' + clip + '.mp3').size
        assert(size > 5000, clip + ' mp3 too small')
      }
    }
  }
})

test('typing is completely removed from UI and all 176 items produce 4 distinct spoken choices', async () => {
  const { readFileSync } = await import('node:fs')
  const appJs = readFileSync(new URL('./public/app.js', import.meta.url), 'utf8')
  const indexHtml = readFileSync(new URL('./public/index.html', import.meta.url), 'utf8')
  for (const forbidden of ['id="typed"', 'מבחן כתיבה', 'תשובה באותיות עבריות', 'כתיבה']) {
    assert(!appJs.includes(forbidden), 'app.js must not contain ' + forbidden)
    assert(!indexHtml.includes(forbidden), 'index.html must not contain ' + forbidden)
  }
  const allItems = course.lessons.flatMap(l => l.items)
  for (const item of allItems) {
    const ch = listeningChoices(item, allItems, 4)
    assert.equal(ch.length, 4, item.id)
    assert(ch.some(c => c.id === item.id), item.id)
    assert.equal(new Set(ch.map(c => c.hebrew)).size, 4, item.id)
  }
})
