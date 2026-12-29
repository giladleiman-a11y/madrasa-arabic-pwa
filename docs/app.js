import course from './data/curriculum.js'
import { icon } from './art.js'
import { normalize, checkAnswer, schedule, unitNumber, material, shuffle, drill, weakItems } from './study.js'

import { createSync, authMessage } from './supabase-sync.js'
import { isSupabaseConfigured } from './supabase-config.js'
import { loadState, markUnit, recordQuiz, dateKey, streaks, today, learnedItems, learnedCardItems } from './progress.js'

const { lessons } = course
const videos = lessons.flatMap(l => l.videos)
const items = lessons.flatMap(l => l.items)
const byId = Object.fromEntries(items.map(i => [i.id, i]))
const initial = videos[0]
const key = 'madrasa_pwa_state_v1'
let storageError = false, state
try { state = loadState(JSON.parse(localStorage.getItem(key))) }
catch { storageError = true; state = loadState() }

const cardFilterKey = 'madrasa_card_filter_v1'
let learnedOnly = false
try { learnedOnly = localStorage.getItem(cardFilterKey) === 'learned' } catch { /* default */ }
function setLearnedOnly(value) {
  learnedOnly = value
  try { localStorage.setItem(cardFilterKey, value ? 'learned' : 'all') } catch { /* optional */ }
}

const $ = selector => document.querySelector(selector)
const main = $('#main')
const dialog = $('#settings')
const escape = text => String(text).replaceAll('&', '&amp;').replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;').replaceAll('"', '&quot;')
const percent = (n, total) => total ? Math.round(n / total * 100) : 0
const watched = v => state.watched.includes(v.id)
const current = () => videos.find(v => v.id === state.last) || initial
const countDone = l => l.videos.filter(watched).length
const mastery = l => percent(l.items.filter(i => state.reviews[i.id]?.rating >= 2).length, l.items.length)
const due = () => items.filter(i => state.reviews[i.id]?.due <= Date.now())
  .sort((a, b) => state.reviews[a.id].due - state.reviews[b.id].due)
function dueLabel() {
  const n = due().length
  return !n ? 'אין חזרות כרגע' : n === 1 ? 'כרטיסייה אחת' : n + ' כרטיסיות'
}
const name = l => l.title.split(' — ')[0]
const subject = l => l.title.split(' — ')[1] || 'היכרות עם השפה הערבית'
const meter = p => `<div class="meter"><div style="width:${p}%"></div></div>`
const link = (href, text, cls = 'primary') => `<a class="${cls}" href="#${href}">${text}</a>`
const btn = (action, text, cls = 'primary', label = '') =>
  `<button type="button" data-action="${action}" class="${cls}" ${label ? `aria-label="${escape(label)}"` : ''}>${text}</button>`
const audio = i => btn('say/' + i.id, icon('speaker'), 'round hear', 'השמעת ' + i.hebrew)
const back = (href, label) => link(href, icon('back', 18) + label, 'back')
const unitUrl = v => 'unit/' + v.num
const drillDone = v => (state.unitProgress[v.id]?.quizAttempts || 0) > 0
const drillScore = v => {
  const u = state.unitProgress[v.id] || {}
  return Number.isFinite(u.quizLastScore) ? u.quizLastScore : (u.quizBestScore || 0)
}
const unitHasWords = v => material(lessons[v.lessonNum], v).length > 0
const unitComplete = v => watched(v) && (!unitHasWords(v) || drillDone(v))
const drillBadge = v => drillDone(v) ? `<span class="pill-done">${icon('check', 14)} הושלם · ציון ${drillScore(v)}</span>` : ''

function totalXp() {
  const watchedCount = (state.watched || []).length
  const drilledCount = videos.filter(drillDone).length
  const reviewedCount = Object.keys(state.reviews || {}).length
  return watchedCount * 20 + drilledCount * 30 + reviewedCount * 5
}

function nextActiveUnit() {
  return videos.find(v => !unitComplete(v)) || current()
}

let session, route, toastTimer, voiceError = false, clipFailed = false, activeSpeech
const synth = window.speechSynthesis

const sync = createSync(state, persist, updateStatus, accountRefresh)
function save(progress = false) {
  persist()
  if (progress) sync.queue()
}

function persist() {
  try { localStorage.setItem(key, JSON.stringify(state)); storageError = false }
  catch { storageError = true }
  alerts()
}

function toast(message) {
  $('#toast').textContent = message
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => { $('#toast').textContent = '' }, 4000)
}

function arabicVoices() {
  const order = ['ar-lb', 'ar-jo', 'ar-ps', 'ar-eg', 'ar-sa', 'ar-001']
  const rank = v => {
    const n = order.indexOf(v.lang.replace('_', '-').toLowerCase())
    return n < 0 ? 9 : n
  }
  return (synth?.getVoices() || []).filter(v => /^ar/i.test(v.lang))
    .sort((a, b) => rank(a) - rank(b) || Number(b.localService) - Number(a.localService))
}
const voiceId = v => v.voiceURI || v.name + '-' + v.lang
function voice() {
  const voices = arabicVoices().filter(v => navigator.onLine || v.localService)
  return voices.find(v => voiceId(v) === state.voice) || voices[0] || null
}
function voiceMenus() {
  const voices = arabicVoices()
  const selected = voice()
  document.querySelectorAll('.voices select').forEach(select => {
    select.innerHTML = voices.length
      ? voices.map(v => `<option value="${escape(voiceId(v))}">${escape(v.name)} (${v.lang})</option>`).join('')
      : '<option>הקלטות לבנטיניות מובנות פעילות</option>'
    if (selected) select.value = voiceId(selected)
    select.disabled = !voices.length
  })
}
function speechSettings() {
  return `<div class="voices"><label>קול גיבוי (אם ההקלטה לא זמינה)<select></select></label></div>
    <p class="hint">כל המילים באפליקציה מנוגנות בהקלטה לבנטינית טבעית. קול המכשיר משמש רק כגיבוי.</p>`
}
function alerts() {
  const messages = []
  if (!navigator.onLine) messages.push('מצב לא מקוון: תרגול, כרטיסיות והקלטות פועלים; צפייה בסרטונים דורשת אינטרנט.')
  if (storageError) messages.push('לא ניתן לשמור התקדמות בדפדפן (ייתכן מצב גלישה פרטית).')
  $('#alerts').innerHTML = messages.map(m => `<div class="notice">${m}</div>`).join('')
  const warning = clipFailed && (voiceError || !voice() || !window.SpeechSynthesisUtterance)
  document.querySelectorAll('.voice-alert').forEach(el => {
    el.hidden = !warning
    el.textContent = 'לא הצלחנו לנגן כרגע את ההקלטה ולא נמצא קול גיבוי בערבית במכשיר.'
  })
}

let clip
function stopSpeaking() {
  activeSpeech = null
  if (clip) { clip.onended = clip.onerror = null; clip.pause(); clip = null }
  if (synth && (synth.speaking || synth.pending)) synth.cancel()
  document.querySelectorAll('.speaking').forEach(b => b.classList.remove('speaking'))
}
function speakSynth(item, button) {
  const selected = voice()
  function failed() {
    voiceError = true; clipFailed = true; alerts()
    toast('לא הצלחנו להשמיע את המילה כרגע.')
  }
  if (!window.SpeechSynthesisUtterance || !synth || !selected) return failed()
  const speech = new SpeechSynthesisUtterance(item.ttsArabic || item.arabic)
  speech.lang = selected.lang; speech.voice = selected
  speech.rate = state.speed
  button?.classList.add('speaking')
  speech.onend = () => button?.classList.remove('speaking')
  speech.onerror = event => {
    button?.classList.remove('speaking')
    if (event.error === 'interrupted' || event.error === 'canceled') return
    failed()
  }
  try { synth.speak(speech) }
  catch { button?.classList.remove('speaking'); failed() }
}
function speak(id, button, rateOverride) {
  stopSpeaking()
  const item = byId[id]
  if (!item) return
  voiceError = false
  clipFailed = false
  const token = {}
  activeSpeech = token
  let handled = false
  const finish = () => {
    if (activeSpeech !== token) return
    activeSpeech = null
    button?.classList.remove('speaking')
  }
  const fallback = () => {
    if (handled || activeSpeech !== token) return
    handled = true
    button?.classList.remove('speaking')
    if (clip) { clip.onended = clip.onerror = null; clip = null }
    clipFailed = true
    speakSynth(item, button)
  }
  try {
    clip = new Audio('./audio/' + item.id + '.mp3')
    clip.playbackRate = rateOverride || state.speed
    button?.classList.add('speaking')
    clip.onended = finish
    clip.onerror = fallback
    const started = clip.play()
    if (started && typeof started.catch === 'function') started.catch(() => {
      if (activeSpeech === token) button?.classList.remove('speaking')
    })
  } catch { fallback() }
}
function speed() {
  return `<div class="speed" role="group" aria-label="מהירות השמעה">
    <button type="button" data-action="speed/1" aria-pressed="${state.speed === 1}">🔊 רגיל</button>
    <button type="button" data-action="speed/0.72" aria-pressed="${state.speed < 1}">🐢 איטי</button>
  </div>`
}
const warning = '<div class="notice voice-alert" hidden></div>'

function settings() {
  dialog.innerHTML = `<div class="row between"><h2 id="settings-title">הגדרות</h2>${btn('close', icon('close'), 'round ghost', 'סגירה')}</div>
    <label class="toggle"><input id="script" type="checkbox" ${state.script ? 'checked' : ''}><span>הצגת כתב ערבי לצד התעתיק</span></label>
    <div class="field-group"><span>מהירות השמעה</span>${speed()}</div>
    ${speechSettings()}
    ${warning}
    <div class="setting-actions">
      <button type="button" class="secondary wide" data-action="ob-replay">איך זה עובד? (סיור היכרות) 🚀</button>
    </div>`
  voiceMenus()
  alerts()
  dialog.showModal()
}

function header(active) {
  const { current: streak } = streaks(state.dailyActivity)
  const xp = totalXp()
  const nav = [
    ['home', 'מסלול', 'home'],
    ['cards', 'חזרה', 'cards'],
    ['quiz', 'כתיבה', 'pen'],
    ['profile', 'פרופיל', 'profile']
  ]
  const hud = `<div class="hud">
    <a class="hud-pill hud-streak" href="#profile" aria-label="רצף למידה: ${streak} ימים"><span aria-hidden="true">🔥</span><b>${streak}</b></a>
    <a class="hud-pill hud-xp" href="#profile" aria-label="ניסיון: ${xp} XP"><span aria-hidden="true">⚡</span><b>${xp}</b></a>
    <button type="button" class="hud-gear" data-action="settings" aria-label="הגדרות">${icon('settings', 20)}</button>
  </div>`
  $('#header').innerHTML = `<div class="shell bar">
    <a class="brand" href="#home"><img src="./icons/mark.svg" alt="" width="34" height="34"><span>מדרסה</span></a>
    <nav class="main-nav" aria-label="ניווט ראשי">${nav.map(([href, label, art]) =>
      `<a href="#${href}" ${active === href ? 'aria-current="page"' : ''}>${icon(art, 20)}<span>${label}</span></a>`).join('')}</nav>
    ${hud}
  </div>`
}

const statuses = { guest: 'אורח', unconfigured: 'אורח', syncing: 'שומר…', synced: 'שמור בענן', offline: 'ללא אינטרנט', error: 'לא נשמר בענן' }
function updateStatus(status) {
  const label = statuses[status] || 'אורח'
  const el = $('#sync-pill')
  if (el) { el.dataset.status = status; el.textContent = label }
  const detail = $('#account-status')
  if (detail) { detail.dataset.status = status; detail.textContent = label }
}

function accountRefresh(changed) {
  updateStatus(sync.status())
  if (!changed) return
  if (route === 'profile') {
    const scroll = window.scrollY
    main.innerHTML = profile()
    window.scrollTo(0, scroll)
  } else if (route === 'home' || route === 'lessons') {
    const scroll = window.scrollY
    main.innerHTML = homePath()
    window.scrollTo(0, scroll)
  }
  header(activeTabFor(route))
}

function activeTabFor(r) {
  if (['home', 'lessons', 'lesson', 'unit', 'drill', 'audio'].includes(r)) return 'home'
  return r
}

// ─── HOME: DUOLINGO WINDING VERTICAL PATH ───
const chapterThemes = ['c0', 'c1', 'c2', 'c3', 'c4', 'c5', 'c6', 'c7', 'c8']
const waveOffsets = [0, 1, 1.45, 1, 0, -1, -1.45, -1]

function homePath() {
  const next = nextActiveUnit()
  const totalDone = videos.filter(unitComplete).length
  const totalPct = percent(totalDone, videos.length)
  const minutes = state.dailyActivity[dateKey()]?.minutesSpent || 0
  const goal = state.dailyGoalMinutes
  const goalPct = Math.min(100, percent(minutes, goal))
  const nextLesson = lessons[next.lessonNum]

  const jumpChips = lessons.map(l => {
    const theme = chapterThemes[l.lessonNum % chapterThemes.length]
    const label = l.lessonNum === 0 ? 'מבוא' : 'שיעור ' + l.lessonNum
    const active = next.lessonNum === l.lessonNum
    return `<button type="button" class="jump-chip ${theme}${active ? ' active' : ''}" data-action="scroll-chapter/${l.lessonNum}">${label}</button>`
  }).join('')

  const chapters = lessons.map(l => {
    const theme = chapterThemes[l.lessonNum % chapterThemes.length]
    const done = l.videos.filter(unitComplete).length
    const total = l.videos.length
    const chapPct = percent(done, total)

    const nodes = l.videos.map((v, idx) => {
      const offset = waveOffsets[idx % waveOffsets.length]
      const isComplete = unitComplete(v)
      const isWatched = watched(v)
      const isCurrent = v.id === next.id
      const hasWords = unitHasWords(v)
      const stateCls = isComplete ? 'node-done' : isCurrent ? 'node-active' : isWatched ? 'node-watched' : 'node-locked'
      const glyph = isComplete ? '★' : isWatched ? '✓' : isCurrent ? icon('play', 26) : unitNumber(v)
      const shortTitle = v.unitLabel.replace(/^יחידה \d+\s*[—·:-]\s*/, '')
      const tooltip = isCurrent ? '<div class="start-bubble" aria-hidden="true">התחל!</div>' : ''
      const wordTag = hasWords ? '' : '<span class="node-intro-tag">היכרות</span>'

      return `<div class="path-row" style="--offset:${offset}">
        <a class="path-node-wrap ${stateCls} ${theme}" href="#${unitUrl(v)}" aria-label="${escape(name(l))}, ${escape(v.unitLabel)}${isComplete ? ' (הושלם)' : isCurrent ? ' (היחידה הבאה)' : ''}">
          ${tooltip}
          <span class="path-node">
            <span class="node-face">${glyph}</span>
          </span>
          <span class="node-caption">${escape(shortTitle)}${wordTag}</span>
        </a>
      </div>`
    }).join('')

    return `<section class="chapter ${theme}" id="chapter-${l.lessonNum}">
      <header class="chapter-banner">
        <div class="chapter-meta">
          <span class="chapter-kicker">${escape(name(l))}</span>
          <h2>${escape(subject(l))}</h2>
          <p class="chapter-sub">${l.items.length ? l.items.length + ' מילים וביטויים · ' : 'היכרות עם השפה · '}${done}/${total} יחידות</p>
        </div>
        <div class="chapter-progress">
          <span class="chapter-pct">${chapPct}%</span>
          <div class="chapter-bar"><div style="width:${chapPct}%"></div></div>
        </div>
      </header>
      <div class="winding-path">${nodes}</div>
    </section>`
  }).join('')

  return `<section class="path-hero">
      <div class="path-hero-copy">
        <span class="hero-kicker">המסלול שלך בערבית מדוברת</span>
        <h1>יחידה אחת ביום, והערבית זורמת</h1>
        <div class="hero-stats">
          <span>🎯 יעד היום: <b>${minutes}/${goal} דק׳</b></span>
          <span>📚 התקדמות: <b>${totalDone}/${videos.length} יחידות (${totalPct}%)</b></span>
        </div>
        <div class="hero-goal-bar"><div style="width:${goalPct}%"></div></div>
      </div>
      <div class="path-hero-cta">
        <a class="btn-3d btn-green wide" href="#${unitUrl(next)}">${icon('play', 20)} המשך · ${escape(name(nextLesson))}, יחידה ${unitNumber(next)}</a>
        <div class="hero-quick-links">
          <a class="btn-3d btn-sky-outline" href="#cards">${icon('cards', 18)} כרטיסיות (${due().length || learnedItems(state).length})</a>
          <a class="btn-3d btn-slate-outline" href="#audio">${icon('audio', 18)} מילון שמע</a>
        </div>
      </div>
    </section>
    <div class="chapter-jumps" aria-label="קפיצה לשיעור">${jumpChips}</div>
    <div class="path-canvas">${chapters}</div>`
}

// ─── MEMRISE-STYLE UNIT VIEW ───
function player(v) {
  if (!navigator.onLine) return `<div class="offline-stage"><strong>אין חיבור לאינטרנט</strong><p>אפשר לתרגל את כל המילים ולהאזין להקלטות גם אופליין.</p></div>`
  const src = `https://www.youtube.com/embed/${v.id}?rel=0&modestbranding=1&hl=iw`
  return `<div class="video-frame"><iframe src="${src}" title="${escape(v.title)}" loading="lazy" allowfullscreen allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"></iframe></div>`
}

function watchButton(v) {
  const done = watched(v)
  return `<button type="button" data-action="watch/${v.num}" class="btn-3d ${done ? 'btn-green' : 'btn-theater'} watch" aria-pressed="${done}">
    ${done ? icon('check', 20) + ' צפיתי בסרטון ✓' : icon('check', 20) + ' סיימתי לצפות'}
  </button>`
}

function wordTile(i) {
  return `<button type="button" class="word-tile" data-action="say/${i.id}" aria-label="השמעת ${escape(i.hebrew)}">
    <div class="word-tile-top">
      <div class="word-tile-phrase">
        <strong class="wt-translit">${escape(i.translit)}</strong>
        ${state.script ? `<span class="wt-arabic" lang="ar" dir="rtl">${escape(i.arabic)}</span>` : ''}
      </div>
      <span class="wt-speaker" aria-hidden="true">${icon('speaker', 20)}</span>
    </div>
    <div class="wt-hebrew">${escape(i.hebrew)}</div>
    ${i.note ? `<div class="wt-note">💡 ${escape(i.note)}</div>` : ''}
  </button>`
}

function unit(v) {
  const l = lessons[v.lessonNum]
  const pool = material(l, v)
  const next = videos[v.num]
  const prev = videos[v.num - 2]
  const theme = chapterThemes[l.lessonNum % chapterThemes.length]
  const hasWords = pool.length > 0

  const wordsSection = hasWords
    ? `<section class="unit-words-section">
        <div class="section-head">
          <div>
            <h2>מילים מהסרטון <span class="count-pill">${pool.length}</span></h2>
            <p class="section-sub">לחצו על כל כרטיסייה כדי לשמוע הגייה לבנטינית אמיתית</p>
          </div>
          ${speed()}
        </div>
        ${warning}
        <div class="word-tiles-grid" id="unit-words">${pool.map(wordTile).join('')}</div>
      </section>
      <section class="unit-drill-cta">
        ${drillDone(v) ? `<div class="unit-drill-meta">${drillBadge(v)}<span>שיא אישי: ${state.unitProgress[v.id].quizBestScore || 0}%</span></div>` : ''}
        <a class="btn-3d btn-green btn-xl wide" href="#drill/${v.num}">${drillDone(v) ? 'לתרגל שוב ⚡' : 'יאללה לתרגל! ⚡'}</a>
      </section>`
    : `<section class="unit-intro-card">
        <div class="intro-emoji" aria-hidden="true">🎬</div>
        <h2>יחידת היכרות — בלי מילים חדשות לשינון</h2>
        <p>צפו בסרטון, סמנו "סיימתי לצפות" והמשיכו ישר ליחידה הבאה במסלול.</p>
        ${next ? `<a class="btn-3d btn-green btn-xl wide" href="#${unitUrl(next)}">ליחידה הבאה ←</a>` : '<a class="btn-3d btn-green wide" href="#home">חזרה למסלול</a>'}
      </section>`

  return `<section class="theater-stage ${theme}">
      <div class="theater-top">
        <a class="theater-back" href="#home">${icon('back', 18)} למסלול</a>
        <span class="theater-badge">${escape(name(l))} · יחידה ${unitNumber(v)}</span>
      </div>
      <h1 class="theater-title">${escape(v.unitLabel.replace(/^יחידה \d+\s*[—·:-]\s*/, ''))}</h1>
      <div id="player">${player(v)}</div>
      <div class="theater-controls">
        ${watchButton(v)}
        <div class="theater-nav">
          ${prev ? `<a class="btn-3d btn-theater-ghost" href="#${unitUrl(prev)}" aria-label="היחידה הקודמת">הקודמת</a>` : ''}
          ${next ? `<a class="btn-3d btn-theater-ghost" href="#${unitUrl(next)}" aria-label="היחידה הבאה">הבאה ←</a>` : ''}
          <a class="theater-yt" href="https://youtu.be/${v.id}" target="_blank" rel="noopener" aria-label="פתיחה ביוטיוב">${icon('external', 16)} YouTube</a>
        </div>
      </div>
    </section>
    ${wordsSection}`
}

// ─── LESSON LIST (fallback route #lesson/N) ───
function lesson(l) {
  const done = l.videos.filter(unitComplete).length
  const theme = chapterThemes[l.lessonNum % chapterThemes.length]
  return `${back('home', 'למסלול')}
    <section class="chapter ${theme}">
      <header class="chapter-banner">
        <div class="chapter-meta">
          <span class="chapter-kicker">${escape(name(l))}</span>
          <h1>${escape(subject(l))}</h1>
          <p class="chapter-sub">${done}/${l.videos.length} יחידות הושלמו</p>
        </div>
      </header>
      <div class="lesson-unit-list">
        ${l.videos.map(v => `<a class="lesson-unit-card ${unitComplete(v) ? 'done' : ''}" href="#${unitUrl(v)}">
          <span class="lu-num">${unitComplete(v) ? '★' : unitNumber(v)}</span>
          <div class="lu-body"><strong>${escape(v.unitLabel)}</strong><small>${material(l, v).length ? material(l, v).length + ' מילים' : 'יחידת היכרות'}</small></div>
          ${drillBadge(v)}
        </a>`).join('')}
      </div>
    </section>`
}

// ─── AUDIO GLOSSARY (#audio) ───
function filter(mode, selected) {
  const options = [['all', 'כל השיעורים'], ...lessons.filter(l => l.items.length > 0).map(l => [String(l.lessonNum), name(l)])]
  if (mode === 'cards') options.unshift(['due', 'ממתינות לחזרה (' + due().length + ')'])
  return `<label class="select-wrap"><span>שיעור</span><select id="deck" data-mode="${mode}">${options.map(([v, label]) =>
    `<option value="${v}" ${selected === v ? 'selected' : ''}>${escape(label)}</option>`).join('')}</select></label>`
}
function poolFor(id) {
  if (id === 'weak') return weakItems(state)
  return /^[0-8]$/.test(id) ? lessons[id].items : items
}
function audioPage(deck) {
  const pool = poolFor(deck)
  return `${back('home', 'למסלול')}
    <div class="page-head"><h1>מילון שמע לבנטיני</h1><p>כל ${items.length} המילים והביטויים מהקורס עם הקלטות אמיתיות</p></div>
    <div class="toolbar-row">${filter('audio', deck)}<label class="search-wrap">${icon('search', 18)}<input id="search" type="search" placeholder="חיפוש מילה בעברית או בערבית…"></label>${speed()}</div>
    ${warning}
    <div class="word-tiles-grid" id="words">${pool.map(wordTile).join('')}</div>`
}

// ─── PRACTICE: DUOLINGO DRILL, FLASHCARDS & TYPED QUIZ ───
function start(mode, deck) {
  const short = mode === 'drill', cards = mode === 'cards'
  const video = short && videos[Number(deck) - 1]
  const filtered = cards && learnedOnly
  const pool = short ? drill(lessons[video.lessonNum], video) :
    deck === 'due' ? (filtered ? learnedCardItems(state, deck) : due()) :
    shuffle(filtered ? learnedCardItems(state, deck) : poolFor(deck))
  session = {
    mode, deck, video,
    queue: cards || short ? pool : pool.slice(0, 10),
    pos: 0, hits: 0, xpEarned: 0,
    result: '', typed: '', flipped: false, choices: null, qType: null, hint: 0, autoPlayed: false
  }
}

function getDrillQuestionType(pos) {
  const mod = pos % 3
  if (mod === 0) return 'listen'
  if (mod === 1) return 'translate'
  return 'type'
}

function buildChoices(item, field, video) {
  const lessonItems = video ? lessons[video.lessonNum].items : items
  const unitItems = video ? material(lessons[video.lessonNum], video) : []
  const seen = new Set([item[field]])
  const pool = []
  for (const src of [shuffle(unitItems), shuffle(lessonItems), shuffle(items)]) {
    for (const cand of src) {
      if (cand.id !== item.id && !seen.has(cand[field])) {
        seen.add(cand[field])
        pool.push(cand)
        if (pool.length === 3) break
      }
    }
    if (pool.length === 3) break
  }
  return shuffle([item, ...pool])
}

function scoreFeedback(score) {
  if (score >= 90) return { title: 'מעולה! שליטה אדירה! 🏆', note: 'המילים האלה כבר בכיס שלך.', cheer: true }
  if (score >= 80) return { title: 'עבודה חזקה! 🎉', note: 'כמעט מושלם — יאללה ליחידה הבאה.', cheer: true }
  if (score >= 60) return { title: 'התקדמות יפה! 💪', note: 'עוד חזרה קצרה אחת ותשלוט בזה לגמרי.', cheer: false }
  return { title: 'התחלה טובה — לא מוותרים!', note: 'נסו שוב עוד סבב קצר והמילים ייתפסו מהר.', cheer: false }
}

function confetti() {
  const colors = ['#22C55E', '#0EA5E9', '#F59E0B', '#EC4899', '#8B5CF6']
  return `<div class="confetti" aria-hidden="true">${Array.from({ length: 28 }, (_, n) =>
    `<i style="--x:${(n * 37) % 100}%;--d:${(n % 6) * 0.1}s;--r:${(n * 53) % 360}deg;--c:${colors[n % colors.length]}"></i>`).join('')}</div>`
}

function hintText(i, level) {
  const wordsArr = i.translit.trim().split(/\s+/)
  const masked = wordsArr.map(w => {
    const letters = [...w]
    return letters.map((ch, idx) => idx === 0 || !/[א-ת]/.test(ch) ? ch : '•').join('')
  }).join(' ')
  const count = wordsArr.map(w => [...w].filter(ch => /[א-ת]/.test(ch)).length)
  const length = wordsArr.length > 1 ? `${wordsArr.length} מילים, ${count.join(' + ')} אותיות` : `${count[0]} אותיות`
  const first = `<b>מתחילים באות ${escape([...wordsArr[0]][0])}</b> · ${length}<br><span class="hint-mask" dir="rtl">${escape(masked)}</span>`
  if (level >= 2 && i.note) return `${first}<div class="hint-note">💡 ${escape(i.note)}</div>`
  return first
}

function practice() {
  const { mode, deck, video, queue, pos, hits, xpEarned } = session
  const cards = mode === 'cards'
  const isDrill = mode === 'drill'
  const learnedCount = cards ? learnedItems(state).length : 0

  if (isDrill) {
    const pct = queue.length ? percent(pos + (session.result ? 1 : 0), queue.length) : 100
    const done = pos >= queue.length
    const topBar = `<div class="drill-topbar">
      <a class="drill-close" href="#${unitUrl(video)}" aria-label="יציאה מהתרגול">${icon('close', 22)}</a>
      <div class="drill-progress-track" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100"><div class="drill-progress-fill" style="width:${pct}%"></div></div>
      <span class="drill-xp-pill">⚡ <bdi>+${xpEarned}</bdi></span>
    </div>`

    if (!queue.length) {
      return `${topBar}<section class="finish-card"><h2>אין מילים לתרגול ביחידה הזו</h2><a class="btn-3d btn-green wide" href="#${unitUrl(video)}">חזרה ליחידה</a></section>`
    }
    if (done) {
      const score = percent(hits, queue.length)
      const tier = scoreFeedback(score)
      const totalEarned = xpEarned + 30
      return `${topBar}<section class="finish-card">
        ${tier.cheer ? confetti() : ''}
        <div class="finish-badge">⚡ <bdi>+${totalEarned} XP</bdi></div>
        <div class="finish-ring" style="--p:${score}"><span>${score}%</span></div>
        <h1>${tier.title}</h1>
        <p class="finish-sub">${hits} מתוך ${queue.length} תשובות נכונות · ${tier.note}</p>
        <div class="finish-actions">
          <a class="btn-3d btn-green btn-xl wide" href="#home">חזרה למסלול 🚀</a>
          <button type="button" class="btn-3d btn-slate-outline wide" data-action="restart">לתרגל שוב</button>
        </div>
      </section>`
    }
    return `${topBar}${warning}${drillQuestion(queue[pos])}`
  }

  // Flashcards (#cards) or Typed Quiz (#quiz)
  const title = deck === 'weak' ? 'חזרה על מילים לחיזוק' : cards ? 'כרטיסיות וחזרות' : 'תרגול כתיבה באותיות עבריות'
  const cardScope = cards ? `<div class="card-scope" role="group" aria-label="אילו מילים לתרגל">
    <button type="button" data-action="card-filter/learned" aria-pressed="${learnedOnly}">🌱 רק מה שכבר למדתי (${learnedCount})</button>
    <button type="button" data-action="card-filter/all" aria-pressed="${!learnedOnly}">כל המילים (${items.length})</button>
  </div>` : ''

  const top = `<div class="page-head"><h1>${title}</h1></div>
    ${cardScope}
    <div class="toolbar-row">${filter(mode, deck)}
      ${cards ? `<a class="chip-pill ${deck === 'weak' ? 'active' : ''}" href="#cards/weak">💪 מילים לחיזוק</a>` : ''}
      ${speed()}
    </div>`

  let body
  if (!queue.length) {
    if (cards && learnedOnly && !learnedCount) {
      body = `<section class="finish-card">
        <div class="intro-emoji">🌱</div>
        <h2>עוד לא סימנת יחידה שנלמדה</h2>
        <p class="finish-sub">צפו בסרטון ראשון וסמנו "סיימתי לצפות" — והמילים שלו יופיעו כאן אוטומטית.</p>
        <div class="finish-actions">
          <a class="btn-3d btn-green wide" href="#home">למסלול היחידות</a>
          <button type="button" class="btn-3d btn-slate-outline wide" data-action="card-show-all">מעבר לכל המילים (${items.length})</button>
        </div>
      </section>`
    } else if (cards && learnedOnly && deck !== 'all') {
      body = `<section class="finish-card">
        <h2>אין כרגע מילים שנלמדו בבחירה הזו</h2>
        <p class="finish-sub">אפשר לעבור לכל המילים שכבר למדת או לכל המילים בקורס.</p>
        <div class="finish-actions">
          <a class="btn-3d btn-green wide" href="#cards">כל המילים שכבר למדתי (${learnedCount})</a>
          <button type="button" class="btn-3d btn-slate-outline wide" data-action="card-show-all">כל המילים בקורס</button>
        </div>
      </section>`
    } else {
      body = `<section class="finish-card">
        <div class="intro-emoji">✅</div>
        <h2>אין כרטיסיות שממתינות לחזרה כרגע!</h2>
        <p class="finish-sub">כל המילים שלך מתוזמנות. אפשר לחזור על כל המילים או לתרגל כתיבה.</p>
        <div class="finish-actions">
          <a class="btn-3d btn-green wide" href="#cards/all">חזרה על כל הכרטיסיות</a>
          <a class="btn-3d btn-sky-outline wide" href="#quiz">תרגול כתיבה</a>
        </div>
      </section>`
    }
  } else if (pos >= queue.length) {
    const score = percent(hits, pos)
    const tier = cards ? { title: 'סיימת את הסבב! 🎉', note: 'מועדי החזרה עודכנו.', cheer: true } : scoreFeedback(score)
    body = `<section class="finish-card">
      ${tier.cheer ? confetti() : ''}
      ${!cards ? `<div class="finish-ring" style="--p:${score}"><span>${score}%</span></div>` : '<div class="intro-emoji">🎉</div>'}
      <h2>${tier.title}</h2>
      <p class="finish-sub">${cards ? `עברת על ${pos} כרטיסיות · ${tier.note}` : `${hits} מתוך ${pos} תשובות נכונות · ${tier.note}`}</p>
      <div class="finish-actions">
        <button type="button" class="btn-3d btn-green wide" data-action="restart">עוד סבב</button>
        <a class="btn-3d btn-slate-outline wide" href="#home">חזרה למסלול</a>
      </div>
    </section>`
  } else {
    body = `<div class="study-counter"><span>${pos + 1} מתוך ${queue.length}</span>${meter(percent(pos, queue.length))}</div>
      ${cards ? flashcard(queue[pos]) : typedQuizQuestion(queue[pos])}`
  }
  return top + warning + body
}

function drillQuestion(i) {
  const { result, typed, pos, video } = session
  const qType = session.qType || (session.qType = getDrillQuestionType(pos))
  const hint = session.hint || 0

  let content = ''
  if (qType === 'listen') {
    session.choices ||= buildChoices(i, 'hebrew', video)
    content = `<div class="exercise-card">
      <span class="exercise-tag tag-sky">🎧 הקשיבו ובחרו</span>
      <h2 class="exercise-prompt">מה אומרים בהקלטה?</h2>
      <div class="listen-stage">
        <button type="button" class="btn-3d btn-sky listen-big" data-action="say/${i.id}" aria-label="השמעת ההקלטה">
          ${icon('speaker', 34)}<span>לחצו לשמוע</span>
        </button>
        <button type="button" class="btn-3d btn-slate-outline listen-slow" data-action="say-slow/${i.id}" aria-label="השמעה איטית">🐢 איטי</button>
      </div>
      <div class="choice-grid">
        ${session.choices.map((c, idx) => {
          const isPicked = result && typed === c.hebrew
          const isRight = result && c.id === i.id
          const cls = result ? (isRight ? 'is-right' : isPicked ? 'is-wrong' : 'is-dim') : ''
          return `<button type="button" class="choice-tile ${cls}" data-action="choose/${c.id}" ${result ? 'disabled' : ''}>
            <span class="choice-num">${idx + 1}</span>
            <span class="choice-text">${escape(c.hebrew)}</span>
          </button>`
        }).join('')}
      </div>
    </div>`
  } else if (qType === 'translate') {
    session.choices ||= buildChoices(i, 'translit', video)
    content = `<div class="exercise-card">
      <span class="exercise-tag tag-green">💬 איך אומרים בערבית?</span>
      <h2 class="exercise-prompt">${escape(i.hebrew)}</h2>
      <div class="choice-grid">
        ${session.choices.map((c, idx) => {
          const isPicked = result && typed === c.translit
          const isRight = result && c.id === i.id
          const cls = result ? (isRight ? 'is-right' : isPicked ? 'is-wrong' : 'is-dim') : ''
          return `<div class="choice-tile-wrap ${cls}">
            <button type="button" class="choice-tile-main" data-action="choose/${c.id}" ${result ? 'disabled' : ''}>
              <span class="choice-num">${idx + 1}</span>
              <span class="choice-text-stack">
                <b>${escape(c.translit)}</b>
                ${state.script ? `<small lang="ar" dir="rtl">${escape(c.arabic)}</small>` : ''}
              </span>
            </button>
            <button type="button" class="choice-hear" data-action="say/${c.id}" aria-label="השמעת ${escape(c.translit)}">${icon('speaker', 18)}</button>
          </div>`
        }).join('')}
      </div>
    </div>`
  } else {
    content = typedQuestionBody(i, hint)
  }

  return content + (result ? feedbackDrawer(i, result, typed) : '')
}

function typedQuestionBody(i, hint) {
  const { result, typed } = session
  const missed = result && result !== 'right'
  const compare = missed ? `<div class="compare-box">
    <div><small>התשובה שלך</small><strong>${typed ? escape(typed) : 'לא הוקלדה תשובה'}</strong></div>
    <div><small>התשובה הנכונה</small><strong class="right-ans">${escape(i.translit)}</strong></div>
  </div>` : ''

  return `<form id="quiz" class="exercise-card" autocomplete="off">
    <span class="exercise-tag tag-violet">✍️ כתבו באותיות עבריות</span>
    <h2 class="exercise-prompt">${escape(i.hebrew)}</h2>
    <div class="typed-row">
      <input id="typed" class="typed-input" dir="rtl" lang="he" value="${escape(typed)}" placeholder="כתבו כאן תעתיק בעברית…" ${result ? 'disabled' : ''}>
    </div>
    ${hint && !result ? `<div class="hint-box">${hintText(i, hint)}</div>` : ''}
    ${compare}
    ${!result ? `<div class="typed-actions">
      <button type="submit" class="btn-3d btn-green wide">בדיקה ✓</button>
      <div class="typed-sub-actions">
        <button type="button" class="btn-3d btn-slate-outline" data-action="hint">💡 ${hint ? 'עוד רמז' : 'רמז'}</button>
        <button type="button" class="btn-3d btn-slate-outline" data-action="skip">הצגת התשובה</button>
      </div>
    </div>` : ''}
  </form>`
}

function typedQuizQuestion(i) {
  const { result, typed } = session
  const hint = session.hint || 0
  return typedQuestionBody(i, hint) + (result ? feedbackDrawer(i, result, typed) : '')
}

function feedbackDrawer(i, result) {
  const cls = result === 'right' ? 'drawer-right' : result === 'near' ? 'drawer-near' : 'drawer-wrong'
  const title = result === 'right' ? '🎉 בול! <bdi>+10 XP</bdi>' : result === 'near' ? '👏 כמעט בול! <bdi>+5 XP</bdi>' : 'לא נורא — הנה התשובה:'
  const btnCls = result === 'right' ? 'btn-green' : result === 'near' ? 'btn-gold' : 'btn-coral'
  return `<div class="feedback-drawer ${cls}" role="status" aria-live="polite">
    <div class="shell drawer-inner">
      <div class="drawer-info">
        <div class="drawer-head">
          <strong>${title}</strong>
          <button type="button" class="drawer-hear" data-action="say/${i.id}" aria-label="השמעת ${escape(i.hebrew)}">${icon('speaker', 20)} שמעו</button>
        </div>
        <div class="drawer-answer">
          <b>${escape(i.translit)}</b>
          ${state.script ? `<span class="drawer-ar" lang="ar" dir="rtl">${escape(i.arabic)}</span>` : ''}
          <span class="drawer-he">— ${escape(i.hebrew)}</span>
        </div>
        ${i.note ? `<p class="drawer-note">💡 ${escape(i.note)}</p>` : ''}
      </div>
      <button type="button" class="btn-3d ${btnCls} drawer-next" data-action="next">המשך ←</button>
    </div>
  </div>`
}

// ─── FLASHCARDS ───
const labels = ['עוד פעם', 'קשה', 'טוב', 'קל']
function flashcard(i) {
  const interval = r => {
    const next = schedule(state.reviews[i.id], r)
    const { days } = next
    if (r === 0) return '10 דקות'
    if (days < 1) return Math.round((next.due - Date.now()) / 3600000) + ' שעות'
    return days === 1 ? 'יום' : days + ' ימים'
  }
  const backFace = session.flipped
    ? `<div class="fc-answer">
        <strong class="fc-translit">${escape(i.translit)}</strong>
        ${state.script ? `<div class="fc-arabic" lang="ar" dir="rtl">${escape(i.arabic)}</div>` : ''}
        ${i.note ? `<p class="fc-note">💡 ${escape(i.note)}</p>` : ''}
        <div class="fc-audio-row">
          <button type="button" class="btn-3d btn-sky" data-action="say/${i.id}">${icon('speaker', 20)} השמעה</button>
          <button type="button" class="btn-3d btn-slate-outline" data-action="say-slow/${i.id}">🐢 איטי</button>
        </div>
      </div>`
    : `<button type="button" class="btn-3d btn-sky btn-xl wide" data-action="flip">${icon('flip', 20)} הצגת התשובה</button>`

  const rateColors = ['rate-again', 'rate-hard', 'rate-good', 'rate-easy']
  return `<section class="flashcard-stage">
      <div class="fc-card ${session.flipped ? 'flipped' : ''}">
        <span class="exercise-tag tag-sky">כרטיסיית חזרה</span>
        <h2 class="fc-hebrew">${escape(i.hebrew)}</h2>
        ${backFace}
      </div>
      ${session.flipped ? `<div class="rate-grid" role="group" aria-label="איך זכרת?">
        ${labels.map((label, r) => `<button type="button" class="btn-3d rate-btn ${rateColors[r]}" data-action="rate/${r}"><b>${label}</b><small>${interval(r)}</small></button>`).join('')}
      </div>` : ''}
    </section>`
}

function record(rating) {
  const { queue, pos } = session
  const id = queue[pos].id
  state.reviews[id] = schedule(state.reviews[id], rating)
  today(state).itemsPracticed += 1
  if (rating === 0) queue.push(queue[pos])
  save(true)
}

function advance() {
  stopSpeaking()
  session.pos += 1
  session.result = ''
  session.typed = ''
  session.flipped = false
  session.choices = null
  session.qType = null
  session.hint = 0
  session.autoPlayed = false
  if (session.mode !== 'cards' && session.pos >= session.queue.length) {
    recordQuiz(state, session.video?.id || null, percent(session.hits, session.queue.length))
    save(true)
  }
  drawPractice()
}

function drawPractice() {
  main.innerHTML = practice()
  header(activeTabFor(route))
  alerts()
  if (session?.mode === 'drill' && session.pos < session.queue.length && !session.result) {
    const item = session.queue[session.pos]
    if (session.qType === 'listen' && !session.autoPlayed) {
      session.autoPlayed = true
      const speakerBtn = main.querySelector('.listen-big')
      speak(item.id, speakerBtn)
    }
  }
  $('#typed')?.focus()
}

function submit(text, selected) {
  if (session.result) return
  const item = session.queue[session.pos]
  session.typed = text
  if (selected) {
    session.result = selected === item.id ? 'right' : 'wrong'
  } else {
    session.result = checkAnswer(item, text)
  }
  if (session.result === 'right') {
    session.hits += 1
    session.xpEarned += 10
  } else if (session.result === 'near') {
    session.xpEarned += 5
  }
  record(session.result === 'right' ? 2 : 0)
  drawPractice()
  $('[data-action="next"]')?.focus()
}

function toggleWatched(v, el) {
  markUnit(state, v.id, !watched(v))
  if (watched(v)) {
    toast('מעולה! +20 XP ⚡')
    const next = videos.slice(v.num).find(video => !watched(video)) || videos.find(video => !watched(video))
    if (next) state.last = next.id
  }
  save(true)
  header(activeTabFor(route))
  if (route === 'unit') {
    el.outerHTML = watchButton(v)
    $('.watch')?.focus({ preventScroll: true })
  }
}

// ─── PROFILE ───
const levels = [
  { name: 'מתחיל', min: 0, glyph: '🌱' },
  { name: 'בדרך הנכונה', min: 15, glyph: '🧭' },
  { name: 'שיחת רחוב', min: 45, glyph: '💬' },
  { name: 'מתקדם', min: 90, glyph: '🔥' },
  { name: 'דובר ירושלמי', min: 140, glyph: '🏆' }
]

function summary() {
  const days = Object.values(state.dailyActivity)
  const { current: streak, longest } = streaks(state.dailyActivity)
  const minutes = state.dailyActivity[dateKey()]?.minutesSpent || 0
  const goal = state.dailyGoalMinutes
  const p = Math.min(100, percent(minutes, goal))
  const mastered = items.filter(i => state.reviews[i.id]?.rating >= 2).length
  const xp = totalXp()
  const drillsDone = videos.filter(drillDone).length
  const levelIndex = levels.reduce((n, l, idx) => mastered >= l.min ? idx : n, 0)
  const level = levels[levelIndex], nextLevel = levels[levelIndex + 1]
  const levelProgress = nextLevel ? Math.min(100, percent(mastered - level.min, nextLevel.min - level.min)) : 100
  const next = nextActiveUnit()

  const badges = [
    ['🎬', 'צעד ראשון', state.watched.length >= 1],
    ['⚡', 'תרגול ראשון', drillsDone >= 1],
    ['🔥', '3 ימים ברצף', longest >= 3],
    ['💬', '25 מילים', mastered >= 25],
    ['🎯', 'עמדת ביעד', minutes >= goal],
    ['🏆', 'שבוע מלא', longest >= 7]
  ]

  const week = Array.from({ length: 7 }, (_, i) => {
    const dKey = dateKey(i - 6)
    const d = state.dailyActivity[dKey]
    const mins = d?.minutesSpent || 0
    const active = mins || d?.itemsPracticed || d?.unitsWatched
    const label = new Intl.DateTimeFormat('he', { weekday: 'short' }).format(new Date(dKey + 'T12:00:00'))
    const h = Math.max(active ? 18 : 6, Math.min(100, percent(mins, Math.max(goal, 1))))
    return `<div class="week-col"><div class="week-bar-wrap"><span class="week-bar ${active ? 'on' : ''}" style="height:${h}%"></span></div><small>${label}</small></div>`
  }).join('')

  return `<section class="profile-hero">
      <div class="profile-ring" style="--p:${levelProgress}">
        <span class="profile-glyph">${level.glyph}</span>
      </div>
      <div class="profile-hero-info">
        <span class="hero-kicker">המסע שלך בערבית מדוברת</span>
        <h2>${level.name}</h2>
        <p>${nextLevel ? `עוד ${nextLevel.min - mastered} מילים לרמת "${nextLevel.name}"` : 'הגעת לרמה הגבוהה ביותר! 🏆'}</p>
        <a class="btn-3d btn-green" href="#${unitUrl(next)}">${icon('play', 18)} המשך במסלול</a>
      </div>
    </section>

    <div class="stat-cards-grid">
      <div class="stat-card sc-gold"><span class="sc-icon">⚡</span><strong>${xp} XP</strong><small>נקודות ניסיון</small></div>
      <div class="stat-card sc-coral"><span class="sc-icon">🔥</span><strong>${streak === 1 ? 'יום אחד' : streak + ' ימים'}</strong><small>רצף נוכחי (שיא: ${longest})</small></div>
      <div class="stat-card sc-sky"><span class="sc-icon">🎯</span><strong>${minutes}/${goal} דק׳</strong><small>יעד יומי (${p}%)</small></div>
      <div class="stat-card sc-green"><span class="sc-icon">💬</span><strong>${mastered}/${items.length}</strong><small>מילים שכבשת</small></div>
    </div>

    <section class="panel-card">
      <h3>🏆 ההישגים שלך</h3>
      <div class="badge-grid">
        ${badges.map(([glyph, label, earned]) => `<div class="ach-badge ${earned ? 'earned' : 'locked'}"><span>${earned ? glyph : '🔒'}</span><b>${label}</b></div>`).join('')}
      </div>
    </section>

    <section class="panel-card">
      <h3>📊 השבוע שלך</h3>
      <p class="panel-sub">דקות למידה בכל יום ב-7 הימים האחרונים</p>
      <div class="week-chart">${week}</div>
    </section>

    <section class="panel-card">
      <h3>🗺️ התקדמות לפי שיעור</h3>
      <div class="lesson-bars">
        ${lessons.map(l => {
          const done = percent(l.videos.filter(unitComplete).length, l.videos.length)
          return `<a class="lesson-bar-row" href="#lesson/${l.lessonNum}">
            <div class="row between"><strong>${escape(name(l))}</strong><span>${done}%</span></div>
            ${meter(done)}
          </a>`
        }).join('')}
      </div>
    </section>`
}

function profile() {
  const logged = !!state.owner
  const account = !isSupabaseConfigured()
    ? `<section class="panel-card"><h3>שמירת התקדמות</h3><p class="panel-sub">ההתקדמות נשמרת מקומית בדפדפן.</p></section>`
    : logged
    ? `<section class="panel-card">
        <div class="row between"><h3>החשבון שלי</h3><span id="account-status" class="sync-pill" data-status="${sync.status()}">${statuses[sync.status()] || 'שמור בענן'}</span></div>
        <p class="panel-sub">מחובר בתור <b>${escape(state.displayName || state.email)}</b></p>
        <form id="preferences" class="prefs-form">
          <label>שם תצוגה<input name="displayName" value="${escape(state.displayName || '')}" placeholder="איך תרצו שנקרא לכם?"></label>
          <label>יעד יומי (בדקות)<input name="dailyGoalMinutes" type="number" min="5" max="120" value="${state.dailyGoalMinutes}"></label>
          <div class="row gap"><button type="submit" class="btn-3d btn-green">שמירה</button><button type="button" class="btn-3d btn-slate-outline" data-action="logout">התנתקות</button></div>
        </form>
      </section>`
    : `<section class="panel-card auth-card">
        <h3>☁️ שמרו את הרצף וה-XP שלכם בענן</h3>
        <p class="panel-sub">התחברו עם Google כדי להמשיך מאותה נקודה גם בטלפון וגם במחשב.</p>
        <button type="button" class="btn-3d btn-sky wide" data-action="google">התחברות מהירה עם Google</button>
        <p id="auth-message" class="hint" role="alert"></p>
      </section>`

  return `<div id="summary" data-date="${dateKey()}">${summary()}</div>${account}`
}

function preferences(form) {
  const minutes = Number(form.dailyGoalMinutes.value)
  state.displayName = form.displayName.value.trim().slice(0, 80)
  if (Number.isFinite(minutes) && minutes >= 5 && minutes <= 120) state.dailyGoalMinutes = Math.round(minutes)
  state.preferencesAt = Date.now()
  save(true)
  toast('ההעדפות נשמרו ✓')
  if (route === 'profile') $('#summary').innerHTML = summary()
}

async function accountAction(action) {
  const message = $('#auth-message')
  const buttons = document.querySelectorAll('[data-action="google"],[data-action="logout"]')
  buttons.forEach(b => b.disabled = true)
  if (message) message.textContent = ''
  try {
    if (action === 'google') await sync.google()
    if (action === 'logout') { await sync.signOut(); toast('התנתקת מהחשבון') }
  } catch (error) {
    if (message) message.textContent = authMessage(error)
    else toast(authMessage(error))
  } finally {
    buttons.forEach(b => b.disabled = false)
  }
}

// ─── ACTIVITY TRACKER ───
let tick = Date.now(), interaction = tick
for (const event of ['pointerdown', 'keydown', 'scroll'])
  window.addEventListener(event, () => { interaction = Date.now() }, { passive: true })
function activityTick() {
  const now = Date.now(), elapsed = now - tick
  tick = now
  if (document.hidden || now - interaction > 90000 || elapsed < 5000) return
  const day = today(state)
  day.activeMs += Math.min(elapsed, 60000)
  const minutes = Math.floor(day.activeMs / 60000)
  if (minutes !== day.minutesSpent) { day.minutesSpent = minutes; save(true) }
  else persist()
}
setInterval(activityTick, 30000)
document.addEventListener('visibilitychange', () => {
  if (document.hidden) activityTick()
  else tick = interaction = Date.now()
})

// ─── ROUTER ───
function render() {
  const [page, id] = location.hash.slice(1).split('/')
  const deck = /^[0-8]$/.test(id) || (page === 'cards' && ['due', 'weak'].includes(id)) ? id : 'all'
  const video = videos[Number(id) - 1]
  route = page || 'home'
  stopSpeaking()
  session = null
  main.className = 'shell'
  document.body.classList.toggle('is-drill', route === 'drill' && !!video)

  if (route === 'lesson' && /^[0-8]$/.test(id)) {
    main.classList.add('narrow')
    main.innerHTML = lesson(lessons[id])
  } else if (route === 'unit' && video) {
    state.last = video.id
    save()
    main.classList.add('narrow')
    main.innerHTML = unit(video)
  } else if (['quiz', 'cards'].includes(route) || (route === 'drill' && video)) {
    main.classList.add('study')
    start(route, route === 'drill' ? id : deck)
    drawPractice()
  } else if (route === 'audio') {
    main.classList.add('narrow')
    main.innerHTML = audioPage(deck)
  } else if (route === 'profile') {
    main.classList.add('narrow')
    main.innerHTML = profile()
  } else {
    route = 'home'
    main.innerHTML = homePath()
  }

  voiceMenus()
  header(activeTabFor(route))
  alerts()
  document.title = (main.querySelector('h1')?.textContent || 'ערבית מדוברת') + ' | מדרסה'
  window.scrollTo(0, 0)
  main.focus({ preventScroll: true })
}

// ─── INTERACTIVE 3-STEP ONBOARDING (DUOLINGO × MEMRISE) ───
const onboardingKey = 'madrasa_onboarding_v1'
const paceKey = 'madrasa_pace_v1'
const onboarding = document.createElement('dialog')
onboarding.id = 'onboarding'
onboarding.className = 'onboarding'
onboarding.setAttribute('aria-labelledby', 'onboarding-title')
document.body.appendChild(onboarding)

let onboardingStep = 0
let onboardingPace = 'calm'
let obAnswered = '' // '', 'right', 'wrong'
try { onboardingPace = localStorage.getItem(paceKey) || 'calm' } catch { /* optional */ }

const obWordId = 'l1_i1' // כִּיפַכּ? (كيفك؟) — מה שלומך?
const obChoices = [
  { id: 'right', label: 'מה שלומך?' },
  { id: 'w1', label: 'נעים להכיר' },
  { id: 'w2', label: 'תודה רבה' }
]
const paceOptions = [
  ['calm', '🌱', 'רגוע', 'סרטון ביום · שוטף תוך ~3 חודשים'],
  ['fast', '🚀', 'מהיר', '2 סרטונים ביום · ~חודש וחצי'],
  ['own', '🧭', 'בקצב שלי', 'בלי לחץ, מתי שנוח לי']
]

function obProgress() {
  const pct = Math.round(((onboardingStep + 1) / 3) * 100)
  return `<div class="ob-top">
    <div class="ob-bar"><div style="width:${pct}%"></div></div>
    <button type="button" class="ob-skip" data-action="ob-skip">דילוג</button>
  </div>`
}

function onboardingScreen() {
  if (onboardingStep === 0) {
    const solved = obAnswered === 'right'
    return `${obProgress()}
      <span class="exercise-tag tag-sky">🎧 בואו ננסה מילה אחת ב-10 שניות!</span>
      <h2 id="onboarding-title" class="ob-title">לחצו לשמוע ונחשו מה זה אומר:</h2>
      <div class="ob-taste-box">
        <button type="button" class="btn-3d btn-sky ob-hear-btn" data-action="say/${obWordId}">
          ${icon('speaker', 30)}<span>כִּיפַכּ?</span><small lang="ar" dir="rtl">كيفك؟</small>
        </button>
      </div>
      <div class="ob-choices">
        ${obChoices.map(c => {
          const isRight = solved && c.id === 'right'
          const isWrong = obAnswered === c.id
          return `<button type="button" class="btn-3d ob-choice ${isRight ? 'is-right' : isWrong ? 'is-wrong' : ''}" data-action="ob-pick/${c.id}" ${solved ? 'disabled' : ''}>${c.label}</button>`
        }).join('')}
      </div>
      ${solved
        ? `<div class="ob-celebrate">🎉 <b>בול!</b> ככה לומדים כאן — סרטון קצר, שמיעה אמיתית ותרגול מיידי.</div>
           <button type="button" class="btn-3d btn-green btn-xl wide" data-action="ob-next">יאללה, ממשיכים! ←</button>`
        : obAnswered
        ? '<p class="ob-nudge">כמעט! לחצו שוב על 🔊 ונסו תשובה אחרת</p>'
        : '<p class="ob-hint">הגייה לבנטינית אמיתית של מדרסה 🎙️</p>'}`
  }

  if (onboardingStep === 1) {
    return `${obProgress()}
      <span class="exercise-tag tag-green">🗓️ היעד שלך</span>
      <h2 id="onboarding-title" class="ob-title">סרטון קצר ביום — ומדברים ערבית ירושלמית תוך 3 חודשים</h2>
      <p class="ob-lead">באיזה קצב הכי כיף לך ללמוד?</p>
      <div class="ob-paces" role="group" aria-label="בחירת קצב יומי">
        ${paceOptions.map(([id, emoji, label, detail]) =>
          `<button type="button" class="btn-3d ob-pace" data-action="ob-pace/${id}" aria-pressed="${onboardingPace === id}">
            <span class="ob-pace-emoji" aria-hidden="true">${emoji}</span>
            <div class="ob-pace-text"><b>${label}</b><small>${detail}</small></div>
          </button>`).join('')}
      </div>
      <button type="button" class="btn-3d btn-green btn-xl wide" data-action="ob-next">המשך ←</button>
      <button type="button" class="ob-back-btn" data-action="ob-back">חזרה</button>`
  }

  return `${obProgress()}
    <div class="ob-rocket" aria-hidden="true">🚀</div>
    <h2 id="onboarding-title" class="ob-title">המסלול שלך מוכן!</h2>
    <p class="ob-lead">מתחילים בסרטון הראשון, צוברים XP ושומרים על רצף יומי. כל יחידה לוקחת רק כמה דקות.</p>
    <button type="button" class="btn-3d btn-green btn-xl wide" data-action="ob-start">לסרטון הראשון במסלול 🚀</button>
    ${isSupabaseConfigured() ? '<button type="button" class="btn-3d btn-slate-outline wide ob-google-btn" data-action="ob-google">שמירת רצף ו-XP עם Google</button>' : ''}
    <button type="button" class="ob-back-btn" data-action="ob-back">חזרה</button>`
}

function drawOnboarding() {
  onboarding.innerHTML = '<div class="ob-card">' + onboardingScreen() + '</div>'
}
function finishOnboarding() {
  try { localStorage.setItem(onboardingKey, 'done') } catch { /* close */ }
  if (onboarding.open) onboarding.close()
}
function showOnboarding() {
  onboardingStep = 0
  obAnswered = ''
  drawOnboarding()
  if (!onboarding.open) onboarding.showModal()
}
function maybeShowOnboarding() {
  let seen = false
  try { seen = localStorage.getItem(onboardingKey) === 'done' } catch { seen = true }
  if (seen) return
  const returning = (state.watched || []).length > 0 || Object.keys(state.reviews || {}).length > 0
  if (returning) { try { localStorage.setItem(onboardingKey, 'done') } catch {}; return }
  showOnboarding()
}
function choosePace(id) {
  onboardingPace = id
  try { localStorage.setItem(paceKey, id) } catch { /* optional */ }
  drawOnboarding()
}
onboarding.addEventListener('cancel', () => { try { localStorage.setItem(onboardingKey, 'done') } catch {} })

// ─── EVENT HANDLERS ───
document.addEventListener('click', event => {
  const el = event.target.closest('[data-action]')
  if (!el) return
  const [action, id] = el.dataset.action.split('/')
  switch (action) {
    case 'retry': sync.start(); break
    case 'google': case 'logout': accountAction(action); break
    case 'settings': settings(); break
    case 'scroll-chapter':
      document.getElementById('chapter-' + id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
      break
    case 'ob-pick':
      obAnswered = id
      if (id === 'right') speak(obWordId)
      drawOnboarding()
      break
    case 'ob-next': onboardingStep = Math.min(2, onboardingStep + 1); drawOnboarding(); break
    case 'ob-back': onboardingStep = Math.max(0, onboardingStep - 1); drawOnboarding(); break
    case 'ob-pace': choosePace(id); break
    case 'ob-skip': finishOnboarding(); break
    case 'ob-start': finishOnboarding(); location.hash = unitUrl(videos[0]); break
    case 'ob-google': finishOnboarding(); accountAction('google'); break
    case 'ob-replay': dialog.close(); showOnboarding(); break
    case 'close': dialog.close(); break
    case 'watch': toggleWatched(videos[Number(id) - 1], el); break
    case 'speed':
      stopSpeaking()
      state.speed = Number(id)
      save()
      document.querySelectorAll('.speed button').forEach(b => b.setAttribute('aria-pressed', b.dataset.action === el.dataset.action))
      break
    case 'say': speak(id, el); break
    case 'say-slow': speak(id, el, 0.72); break
    case 'choose': {
      const picked = byId[id]
      const text = session?.qType === 'listen' ? picked?.hebrew : picked?.translit
      submit(text || el.textContent.trim(), id)
      break
    }
    case 'skip': submit(''); break
    case 'hint':
      if (session && !session.result) {
        session.hint = Math.min(2, (session.hint || 0) + 1)
        const value = $('#typed')?.value || ''
        drawPractice()
        if ($('#typed')) { $('#typed').value = value; $('#typed').focus() }
      }
      break
    case 'next': advance(); break
    case 'card-filter': {
      const value = id === 'learned'
      if (learnedOnly === value) break
      setLearnedOnly(value)
      render()
      $('[data-action="card-filter/' + id + '"]')?.focus({ preventScroll: true })
      break
    }
    case 'card-show-all':
      setLearnedOnly(false)
      if (location.hash !== '#cards') location.hash = 'cards'
      else render()
      break
    case 'restart': render(); break
    case 'flip': session.flipped = !session.flipped; drawPractice(); break
    case 'rate':
      if (session.flipped) { record(Number(id)); advance() }
      break
  }
})

document.addEventListener('change', event => {
  const { id, value, checked, dataset } = event.target
  if (event.target.matches('.voices select')) {
    stopSpeaking()
    state.voice = value
    voiceError = false
    save()
    voiceMenus()
    alerts()
  }
  if (id === 'deck') location.hash = dataset.mode + '/' + value
  if (id === 'script') {
    state.script = checked
    save()
    if (session && (session.flipped || session.result || session.qType === 'translate')) drawPractice()
    if (route === 'unit') {
      const v = videos[Number(location.hash.split('/')[1]) - 1]
      const wrap = $('#unit-words')
      if (wrap) wrap.innerHTML = material(lessons[v.lessonNum], v).map(wordTile).join('')
    }
    $('#search')?.dispatchEvent(new Event('input', { bubbles: true }))
  }
})

document.addEventListener('input', event => {
  const field = event.target
  if (field.id === 'typed') field.setCustomValidity('')
  if (field.id !== 'search') return
  const term = normalize(field.value)
  const pool = poolFor($('#deck').value)
  $('#words').innerHTML = pool.filter(i =>
    [i.hebrew, i.translit, i.arabic, i.plain, ...i.accepted].some(t => normalize(t).includes(term))).map(wordTile).join('')
})

document.addEventListener('submit', event => {
  event.preventDefault()
  if (event.target.id === 'preferences') return preferences(event.target)
  if (event.target.id !== 'quiz') return
  if (session.result) return advance()
  const field = $('#typed')
  if (!/[א-ת]/.test(field.value) || /[^א-ת\p{M}\p{P}\s]/u.test(field.value)) {
    field.setCustomValidity('יש לכתוב את התשובה באותיות עבריות')
    field.reportValidity()
  } else submit(field.value)
})

synth?.addEventListener('voiceschanged', () => { voiceError = false; voiceMenus(); alerts() })
function network() {
  voiceMenus()
  alerts()
  if ($('#player')) $('#player').innerHTML = player(videos[Number(location.hash.split('/')[1]) - 1])
}
window.addEventListener('online', network)
window.addEventListener('offline', network)
window.addEventListener('hashchange', render)
function refreshDue() {
  if (route === 'profile' && $('#summary')?.dataset.date !== dateKey()) {
    $('#summary').innerHTML = summary()
    $('#summary').dataset.date = dateKey()
  }
  if (session?.deck === 'due' && !session.queue.length && due().length) render()
}
window.addEventListener('focus', refreshDue)
setInterval(refreshDue, 30000)

render()
maybeShowOnboarding()
sync.start()
if (window.isSecureContext && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js', { scope: './' }).catch(() => toast('לא ניתן להפעיל כרגע את המצב הלא מקוון'))
}
