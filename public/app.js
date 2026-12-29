import course from './data/curriculum.js'
import conversations from './data/conversations.js'
import { icon, illustration } from './art.js'
import { memoryLevel, listeningChoices, normalize, checkAnswer, schedule, unitNumber, material, shuffle, drill, weakItems } from './study.js'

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
try { learnedOnly = localStorage.getItem(cardFilterKey) === 'learned' } catch { /* Keep the default. */ }
function setLearnedOnly(value) {
  learnedOnly = value
  try { localStorage.setItem(cardFilterKey,value ? 'learned' : 'all') } catch { /* Keep this choice for the current visit. */ }
}

const convKey = 'madrasa_convs_v1'
let completedConvs = new Set()
try { completedConvs = new Set(JSON.parse(localStorage.getItem(convKey) || '[]')) } catch {}
function markConvDone(id) {
  completedConvs.add(id)
  try { localStorage.setItem(convKey, JSON.stringify([...completedConvs])) } catch {}
}
let talkSession = null

const $ = selector => document.querySelector(selector)
const main = $('#main')
const dialog = $('#settings')
const escape = text => String(text).replaceAll('&', '&amp;').replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;').replaceAll('"', '&quot;')
const percent = (n, total) => total ? Math.round(n / total * 100) : 0
const watched = v => state.watched.includes(v.id)
const current = () => videos.find(v => v.id === state.last) || initial
const countDone = l => l.videos.filter(watched).length
const mastery = l => percent(l.items.filter(i => memoryLevel(state.reviews[i.id]) >= 3).length, l.items.length)
const due = () => items.filter(i => state.reviews[i.id]?.due <= Date.now())
  .sort((a, b) => state.reviews[a.id].due - state.reviews[b.id].due)
function dueLabel() {
  const n = due().length
  return !n ? 'אין חזרות כרגע' : n === 1 ? 'כרטיסייה אחת' : n+' כרטיסיות'
}
const name = l => l.title.split(' — ')[0]
const subject = l => l.title.split(' — ')[1] || 'היכרות עם השפה הערבית'
const meter = p => `<div class="meter"><div style="width:${p}%"></div></div>`
const link = (href, text, cls = 'primary') => `<a class="${cls}" href="#${href}">${text}</a>`
const btn = (action, text, cls = 'primary', label = '') =>
  `<button type="button" data-action="${action}" class="${cls}" ${label ? `aria-label="${escape(label)}"` : ''}>${text}</button>`
const audio = i => btn('say/'+i.id, icon('speaker'), 'round hear', 'השמעת '+i.hebrew)
const back = (href, label) => link(href, icon('back',18)+label, 'back')
const unitUrl = v => 'unit/' + v.num
const drillDone = v => (state.unitProgress[v.id]?.quizAttempts || 0) > 0
const drillScore = v => {
  const u = state.unitProgress[v.id] || {}
  return Number.isFinite(u.quizLastScore) ? u.quizLastScore : (u.quizBestScore || 0)
}
const drillBadge = v => drillDone(v) ? `<small class="done drill-done">${icon('check',14)}הושלם · ציון ${drillScore(v)}</small>` : ''
const unitHasWords = v => material(lessons[v.lessonNum], v).length > 0
function drillLink(v) {
  if (!unitHasWords(v)) return ''
  if (!drillDone(v)) return link('drill/'+v.num,icon('pen')+'לתרגול היחידה','primary wide')
  return `<div class="drill-status">${drillBadge(v)}<span>הציון הטוב ביותר: ${state.unitProgress[v.id].quizBestScore || 0}</span></div>
    ${link('drill/'+v.num,icon('pen')+`לתרגל שוב (${drillScore(v)})`,'secondary wide')}`
}
let session, route, toastTimer, voiceError = false, clipFailed = false, activeSpeech
const synth = window.speechSynthesis

const sync = createSync(state,persist,updateStatus,accountRefresh)
function save(progress = false) {
  persist()
  if (progress) sync.queue()
}

function persist() {
  try { localStorage.setItem(key, JSON.stringify(state)) }
  catch { storageError = true; alerts() }
}

function toast(message) {
  $('#toast').textContent = message
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => $('#toast').textContent = '', 3300)
}

function arabicVoices() {
  const order = ['ar-lb','ar-jo','ar-ps','ar-eg','ar-sa','ar-001']
  const rank = v => {
    const n = order.indexOf(v.lang.replace('_','-').toLowerCase())
    return n >= 0 ? n : /majed/i.test(v.name) ? 5 : 6
  }
  return (synth?.getVoices() || []).filter(v=>/^ar([-_]|$)/i.test(v.lang))
    .sort((a,b)=>rank(a)-rank(b))
}
const voiceId = v => v.voiceURI || v.name+'-'+v.lang
function voice() {
  const voices = arabicVoices().filter(v=>navigator.onLine || v.localService)
  return voices.find(v=>voiceId(v)===state.voice) || voices[0]
}
function voiceMenus() {
  const voices = arabicVoices()
  for (const menu of document.querySelectorAll('.voices')) {
    menu.innerHTML = voices.length > 1 ? `<label>קול בערבית<select>
      <option value="">בחירה אוטומטית</option>
      ${voices.map(v=>`<option value="${escape(voiceId(v))}" ${state.voice===voiceId(v)?'selected':''}>${escape(v.name)} (${escape(v.lang)})</option>`).join('')}
      </select></label>` : ''
  }
}
function speechSettings() {
  return `<h3>מהירות ההשמעה</h3>${speed()}
    <p class="audio-note">${icon('speaker',18)} הגייה לבנטינית מוקלטת מובנית לכל ${items.length} המילים והמשפטים.</p>${warning}
    <details class="backup"><summary>גיבוי ללא אינטרנט</summary>
      <p>אם הקלטה לא נטענת, האפליקציה משמיעה את המילה בקול הערבי של המכשיר.</p>
      <div class="voices"></div>
    </details>`
}

function alerts() {
  const messages = []
  if (!navigator.onLine) messages.push('אין חיבור לאינטרנט. אפשר להמשיך לתרגל. הסרטונים זמינים רק בחיבור לרשת.')
  if (storageError) messages.push('השמירה בדפדפן חסומה. ההתקדמות עלולה להימחק בסגירה.')
  $('#alerts').innerHTML = messages.map(m => `<div class="notice">${m}</div>`).join('')
  // Recordings play for every item, so only warn when a recording failed and the device has no Arabic voice either.
  const warning = clipFailed && (voiceError || !voice() || !window.SpeechSynthesisUtterance)
  document.querySelectorAll('.voice-alert').forEach(el => {
    el.hidden = !warning
    el.textContent = warning ? 'ההשמעה לא עבדה כרגע. אפשר לנסות שוב, או לקרוא את התעתיק בקול.' : ''
  })
}

let clip
function stopSpeaking() {
  activeSpeech = null
  synth?.cancel()
  if (clip) {
    clip.onended = clip.onerror = null
    clip.pause()
  }
  document.querySelectorAll('.speaking').forEach(el => el.classList.remove('speaking'))
}

function speakSynth(item, button) {
  const selected = voice()
  function failed() {
    voiceError = true
    alerts()
    toast('ההשמעה לא עבדה כרגע. נסו שוב בעוד רגע.')
  }
  if (!selected || !window.SpeechSynthesisUtterance) return failed()
  const speech = new SpeechSynthesisUtterance(item.ttsArabic || item.arabic)
  speech.voice = selected
  speech.lang = selected.lang
  speech.rate = state.speed
  activeSpeech = speech
  button.classList.add('speaking')
  speech.onend = speech.onerror = event => {
    if (activeSpeech !== speech) return
    button.classList.remove('speaking')
    activeSpeech = null
    if (event.error) failed()
  }
  speech.onstart = () => { voiceError = false; alerts() }
  try { synth.speak(speech) } catch { stopSpeaking(); failed() }
}

function playClip(file, button, fallbackItem = null) {
  stopSpeaking()
  if (!clip) clip = new Audio()
  const token = {}
  activeSpeech = token
  button?.classList.add('speaking')
  const finish = () => {
    if (activeSpeech !== token) return
    button?.classList.remove('speaking')
    activeSpeech = null
  }
  const fallback = () => {
    if (activeSpeech !== token) return
    clip.onended = clip.onerror = null
    if (fallbackItem && button) {
      clipFailed = true
      speakSynth(fallbackItem, button)
    } else {
      finish()
    }
  }
  clip.onended = () => {
    if (clipFailed) { clipFailed = false; alerts() }
    finish()
  }
  clip.onerror = fallback
  clip.src = './audio/' + encodeURIComponent(file) + '.mp3'
  clip.playbackRate = Number(state.speed) || 1
  try {
    const started = clip.play()
    if (started?.catch) started.catch(fallback)
  } catch { fallback() }
}

function speak(id, button) {
  const item = byId[id]
  if (!item) return
  // Pre-generated Levantine (Syrian) recordings play first; the device voice is only a fallback.
  playClip(item.id, button, item)
}

function speed() {
  return `<div class="seg speed" role="group" aria-label="מהירות הגייה">
    ${[1,0.72].map(rate => `<button data-action="speed/${rate}" aria-pressed="${rate === state.speed}">${rate === 1 ? 'רגיל' : 'איטי'} <bdi dir="ltr">${rate.toFixed(rate===1?1:2)}×</bdi></button>`).join('')}
  </div>`
}
const warning = '<div class="notice voice-alert" hidden></div>'
function settings() {
  dialog.innerHTML = `<div class="row"><h2 id="settings-title">הגדרות למידה</h2>${btn('close', icon('close'), 'round', 'סגירה')}</div>
    ${speechSettings()}
    <label class="check"><input type="checkbox" id="script" ${state.script?'checked':''}> הצגת כתב ערבי לצד התעתיק העברי</label>
    <h3>איך נמדדת השליטה בחומר?</h3>
    <p>שליטה מצריכה שלוש הצלחות במועדי חזרה נפרדים. אחרי טעות נציע חזרה כעבור עשר דקות.</p>
    <p>את היעד היומי ואת פרטי החשבון אפשר לעדכן בפרופיל.</p>
    <p>${btn('ob-replay','איך זה עובד?','text-link')}</p>
    ${btn('close','סיום','primary wide')}`
  voiceMenus()
  alerts()
  dialog.showModal()
}

function header(active) {
  const tabs = [['home','home','היום'],['lessons','lessons','הקורס'],['practice','cards','תרגול'],['talk','chat','שיחות'],['profile','profile','פרופיל']]
  $('#header').innerHTML = `<div class="shell top">
    <a class="brand" href="#home"><img src="./icons/mark.svg" alt="" width="42" height="42">מדרסה</a>
    <nav aria-label="ניווט ראשי">${tabs.map(([url, glyph, title]) =>
      `<a href="#${url}" class="tab-${url}" ${url===active?'aria-current="page"':''}>${icon(glyph)}${title}</a>`).join('')}</nav>
    <div class="tools"><a href="#profile" aria-label="הפרופיל שלי">${pill()}</a>
    ${btn('settings',icon('settings'),'round','הגדרות למידה')}</div></div>`
}

const statuses = { guest:'אורח', unconfigured:'אורח', syncing:'שומר…', synced:'שמור בענן', offline:'ללא אינטרנט', error:'לא נשמר בענן' }
const pill = () => `<span class="sync" role="status" data-status="${sync.status}">${state.owner || !['guest','unconfigured'].includes(sync.status) ? statuses[sync.status] : 'הפרופיל שלי'}</span>`
function updateStatus(status) {
  document.querySelectorAll('.sync').forEach(el=>{
    el.dataset.status = status
    el.textContent = statuses[status]
  })
  if ($('#retry')) $('#retry').hidden = status!=='error'
}

function accountRefresh(changed) {
  if (changed) {
    if (session && !sync.user) location.hash='home'
    return render()
  }
  if (route==='unit') {
    const v = videos[Number(location.hash.split('/')[1])-1]
    if (v && $('.watch')) $('.watch').outerHTML=watchButton(v,true)
  } else if (route==='profile') {
    $('#summary').innerHTML = summary()
    const form = $('#preferences')
    if (!form.dataset.edited) {
      form.displayName.value = state.displayName
      form.goal.value = state.dailyGoalMinutes
    }
  } else if (route==='cards' && learnedOnly && session && session.pos===0 && !session.flipped) {
    const y = window.scrollY
    render()
    window.scrollTo(0,y)
  } else if (['home','lessons','lesson'].includes(route)) {
    const y = window.scrollY
    render()
    window.scrollTo(0,y)
  }
}

function profile() {
  const logged = !!state.owner
  return `<div class="row profile-title"><h1>המסע שלך בערבית</h1>${pill()}</div>
    <div class="profile-layout"><aside>
      <section class="panel account">
        <div class="row"><h2>${logged?'החשבון שלי':'שמור את ההתקדמות שלך בענן'}</h2><small class="here">${logged?'מחובר':'אורח'}</small></div>
        <div id="retry" ${sync.status==='error'?'':'hidden'}><p>כרגע אי אפשר לשמור בענן. אפשר להמשיך ללמוד, וההתקדמות נשמרת במכשיר הזה.</p>${btn('retry','ניסיון נוסף','text-link')}</div>
        ${logged ? `<p dir="auto">${escape(sync.user?.email || 'ההתקדמות שלך שמורה.')}</p><p>ההתקדמות שלך נשמרת אוטומטית וזמינה בכל מכשיר.</p>${btn('logout','התנתקות','text-link')}` :
        isSupabaseConfigured() ? `<p>כדי שהמילים שכבשת והרצף שלך יחכו לך גם בטלפון וגם במחשב.</p>
          ${btn('google','המשך עם Google','primary wide')}
          <details class="backup email-login"><summary>או עם דוא״ל וסיסמה</summary>
          <form id="auth" novalidate>
            <label>דוא״ל<input dir="ltr" name="email" type="email" autocomplete="email" required></label>
            <label>סיסמה<input dir="ltr" name="password" type="password" autocomplete="current-password" required></label>
            <div class="row"><button value="login" class="secondary">כניסה</button><button value="signup" class="secondary">הרשמה</button></div>
          </form></details>` :
        '<p>ההתקדמות שלך נשמרת במכשיר הזה. אפשר ללמוד בלי חשבון.</p>'}
        <p role="status" id="auth-message"></p>
        ${logged?'':btn('guest','להמשיך ללמוד בלי חשבון','text-link')}
        <form id="preferences" novalidate>
          <label>איך לקרוא לך?<input name="displayName" autocomplete="nickname" maxlength="60" placeholder="השם שלך" value="${escape(state.displayName)}"></label>
          <label>כמה דקות ביום בא לך ללמוד?<input name="goal" type="number" inputmode="numeric" min="5" max="180" required value="${state.dailyGoalMinutes}"></label>
          <button class="primary wide">שמירה</button>
        </form>
      </section>
      <section class="panel"><h2>הגייה והשמעה</h2>${speechSettings()}</section>
    </aside><div id="summary" data-date="${dateKey()}">${summary()}</div></div>`
}

const levels = [
  { name:'מתחיל', min:0, icon:'🌱' },
  { name:'מתקדם', min:25, icon:'⭐' },
  { name:'דובר ירושלמי', min:100, icon:'🏆' }
]

function summary() {
  const days = Object.values(state.dailyActivity)
  const { current: streak, longest } = streaks(state.dailyActivity)
  const minutes = state.dailyActivity[dateKey()]?.minutesSpent || 0
  const goal = state.dailyGoalMinutes
  const p = Math.min(100,percent(minutes,goal))
  const mastered = items.filter(i=>memoryLevel(state.reviews[i.id]) >= 3).length
  const quizzes = days.reduce((n,d)=>n+d.quizzesCompleted,0)
  const average = quizzes ? Math.round(days.reduce((n,d)=>n+d.quizPoints,0)/quizzes) : '—'
  const best = quizzes ? Math.max(...days.map(d=>d.quizBest)) : '—'
  const drillsDone = videos.filter(drillDone).length
  const levelIndex = levels.reduce((n,l,idx)=>mastered>=l.min?idx:n,0)
  const level = levels[levelIndex], nextLevel = levels[levelIndex+1]
  const levelProgress = nextLevel ? Math.min(100,percent(mastered-level.min,nextLevel.min-level.min)) : 100
  const badges = [
    ['🎬','שיעור ראשון',state.watched.length>0 || drillsDone>0],
    ['📚','10 מילים',mastered>=10],
    ['🔥','רצף 3 ימים',longest>=3],
    ['💪','50 מילים',mastered>=50],
    ['🏆','100 מילים',mastered>=100]
  ]
  const v = current()
  const week = Array.from({length:7},(_,i)=>{
    const key = dateKey(i-6)
    const d = state.dailyActivity[key]
    const minutes = d?.minutesSpent || 0
    const active = minutes || d?.itemsPracticed || d?.unitsWatched
    const label = new Intl.DateTimeFormat('he',{weekday:'short'}).format(new Date(key+'T12:00:00'))
    const detail = label+' · '+minutes+' דקות · '+(d?.itemsPracticed||0)+' תרגולים'
    return `<div title="${detail}" aria-label="${detail}"><b>${minutes}</b><div class="track"><div style="height:${active?Math.max(6,Math.min(100,percent(minutes,goal))):0}%"></div></div>${i===6?'היום':label}</div>`
  }).join('')
  const stats = [['מילים שכבשת',mastered],['מילים שתרגלת',Object.keys(state.reviews).length],['סרטונים שצפית',state.watched.length],
    ['תרגולים ומבחנים',quizzes],['ציון ממוצע',average],['הציון הכי גבוה',best]]
  return `<section class="panel level-card">
      <div class="level-ring ring" style="--p:${levelProgress}%"><b>${level.icon}</b></div>
      <div class="level-info"><small class="eyebrow">רמת שליטה</small><h2>${level.name}</h2>
        <p>${nextLevel ? `עוד ${nextLevel.min-mastered} מילים עד "${nextLevel.name}"` : 'הגעת לרמה הגבוהה ביותר! כל הכבוד 🎉'}</p>
        ${meter(levelProgress)}<p class="level-steps">${levels.map((l,idx)=>`<span class="${idx<=levelIndex?'on':''}">${l.name}</span>`).join('<i>←</i>')}</p></div>
    </section>
    <a class="primary wide continue" href="#${unitUrl(v)}">${icon('play',18)}המשך מאיפה שעצרת · ${escape(name(lessons[v.lessonNum]))}, יחידה ${unitNumber(v)}</a>
    <div class="highlights">
    <section class="panel"><h3>${icon('flame')} רצף למידה 🔥</h3><strong>${streak===1?'יום אחד':streak+' ימים'}</strong><p>הרצף הכי ארוך שלך · ${longest===1?'יום אחד':longest+' ימים'}</p></section>
    <section class="panel"><h3>${icon('target')} היעד היומי</h3><strong>${minutes} מתוך ${goal}</strong><p>דקות למידה היום</p>${meter(p)}</section></div>
    <section class="panel badges"><h2>ההישגים שלי</h2><div class="badge-grid">
      ${badges.map(([glyph,label,earned])=>`<div class="badge ${earned?'earned':'locked'}"><span>${earned?glyph:'🔒'}</span><b>${label}</b></div>`).join('')}</div></section>
    <section class="panel"><h2>השבוע שלך</h2><p>כמה דקות למדת בכל יום</p><div class="week">${week}</div></section>
    <section class="panel"><h2>הלמידה שלי במספרים</h2>
      <dl>${stats.map(([label,value])=>`<div><dt>${label}</dt><dd>${value}</dd></div>`).join('')}</dl>
      ${link('cards/weak',icon('review')+'חזרה על מילים שקשה לך','primary wide')}
      <p>נתרגל עד עשר מילים שהיו קשות לך. אם אין כאלה, ${learnedOnly?'נחזור על מילים שכבר למדת':'נתחיל במילים חדשות'}.</p></section>
    <section class="panel"><h2>ההתקדמות שלך לפי שיעור</h2><p>יחידה נחשבת מושלמת אחרי צפייה בסרטון וסיום התרגול שלה.</p>
      ${lessons.map(l=>{
        const done = percent(l.videos.filter(v=>state.unitProgress[v.id]?.completed).length,l.videos.length)
        return `<a class="breakdown" href="#lesson/${l.lessonNum}"><b>${name(l)}</b>
          <div>הושלמו ${done}%${meter(done)}</div><div>שליטה ${mastery(l)}%${meter(mastery(l))}</div></a>`
      }).join('')}</section>`
}

function preferences(form) {
  if (!form.goal.checkValidity()) return toast('בחרו יעד של 5 עד 180 דקות ביום, בדקות שלמות.')
  state.displayName = form.displayName.value.trim()
  state.dailyGoalMinutes = Number(form.goal.value)
  state.preferencesAt = Date.now()
  delete form.dataset.edited
  save(true)
  accountRefresh(false)
  toast('השינויים נשמרו')
}

async function accountAction(action) {
  const message = $('#auth-message')
  const form = $('#auth')
  const email = form?.email.value.trim(), password = form?.password.value
  if (action==='login' || action==='signup') {
    if (!form.email.validity.valid || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return message.textContent='הקלידו כתובת דוא״ל תקינה.'
    if (!password) return message.textContent='הקלידו סיסמה.'
    if (action==='signup' && password.length<8) return message.textContent='להרשמה נדרשת סיסמה של שמונה תווים לפחות.'
  }
  const buttons = document.querySelectorAll('#auth button,.account [data-action]')
  buttons.forEach(b=>b.disabled=true)
  message.textContent='רק רגע…'
  try { message.textContent = await sync.auth(action,email,password) || '' }
  catch (error) { message.textContent=authMessage(error) }
  finally { buttons.forEach(b=>b.disabled=false) }
}

// Count foreground time only on learning screens. Cap idle time outside the video player.
let tick = Date.now(), interaction = tick
for (const event of ['pointerdown','keydown','scroll']) {
  window.addEventListener(event,()=>{ interaction=Date.now() },{passive:true})
}
function activityTick() {
  const now = Date.now(), elapsed = now-tick
  tick = now
  if (document.hidden || dialog.open || elapsed>15000 || elapsed<=0) return
  if (!['cards','quiz','drill','unit','audio'].includes(route)) return
  if (session && session.pos>=session.queue.length) return
  if (now-interaction > 90000 && document.activeElement?.tagName!=='IFRAME') return
  const day = today(state)
  day.extraMs = (day.extraMs || 0)+elapsed
  if (day.extraMs >= 60000) {
    day.extraMs -= 60000
    day.minutesSpent++
    save(true)
  }
}
setInterval(activityTick,5000)
document.addEventListener('visibilitychange',()=>{ tick=Date.now(); if(document.hidden) persist() })
document.addEventListener('input',event=>{
  if (event.target.form?.id==='preferences') event.target.form.dataset.edited='true'
})

function map() {
  const skill = state.metric === 'skill'
  return `<div class="row map-title"><h2>מפת הקורס</h2>
    <div class="tools">
      <label class="metric"><select id="metric" aria-label="מדד התקדמות">
        <option value="watch">התקדמות בצפייה</option><option value="skill" ${skill?'selected':''}>שליטה בחומר</option>
      </select>${icon('down',16)}</label>
      <div class="seg layouts">${['grid','list'].map((layout, i) => `<button aria-pressed="${state.list===!!i}" data-action="${layout}" aria-label="${i?'תצוגת רשימה':'תצוגת רשת'}">${icon(layout,19)}</button>`).join('')}</div>
    </div></div>
    <div class="map ${state.list?'list':''}">${lessons.map(l => {
      const n = l.lessonNum, done = countDone(l), total = l.videos.length
      const complete = done === total, here = current().lessonNum === n && !complete
      const p = skill ? mastery(l) : percent(done,total)
      const badge = complete ? `<small class="done">${icon('check',14)}הושלם</small>` :
        here ? '<small class="here">'+(state.watched.length||state.last!==initial.id?'בתהליך':'מתחילים כאן')+'</small>' : ''
      return `<a class="panel lesson ${here?'current':''}" href="#lesson/${n}">
        <div class="lesson-top"><div><div class="title"><h3>${name(l)}</h3>${badge}</div>
        <p>${escape(subject(l))}</p></div>${illustration(n)}</div>
        <div class="progress"><div class="row"><span>${icon('video',17)}${skill ? total : done+' מתוך '+total} יחידות</span>
          <b>${p}%${skill ? ' שליטה':''}</b></div>${meter(p)}</div>
      </a>`
    }).join('')}</div>`
}

function dailyQueue(progress, now = Date.now()) {
  const due = [], fresh = []
  for (const item of learnedItems(progress)) {
    const review = progress.reviews[item.id]
    if (!review) fresh.push(item)
    else if (review.due <= now) due.push(item)
  }
  const review = item => progress.reviews[item.id]
  due.sort((a,b) => Number(review(b).rating <= 1) - Number(review(a).rating <= 1)
    || review(a).due - review(b).due)
  return due.concat(fresh).slice(0,10)
}

function dailyLabel(count) {
  return 'התרגול היומי שלי · ' + (count === 1 ? 'שאלה אחת' : count + ' שאלות')
}

function dashboard() {
  const count = dailyQueue(state).length
  const v = current(), done = videos.filter(watched).length, p = percent(done,videos.length)
  const fresh = !done && v===initial && !Object.keys(state.reviews).length
  const minutes = state.dailyActivity[dateKey()]?.minutesSpent || 0
  return `<section class="hero">
    <div class="welcome"><div class="eyebrow">מדרסה 2.0 · ערבית מדוברת למתחילים</div><h1>${state.displayName ? `אהלן, <bdi>${escape(state.displayName)}</bdi>!` : fresh ? "אהלן וסהלן!" : "טוב שחזרתם!"}<svg width="32" height="33" viewBox="0 0 32 33" aria-hidden="true"><path stroke="#eba43e" stroke-width="4.5" stroke-linecap="round" d="M24 12 21 3M15 19 4 11M13 28 4 29"/></svg></h1>
    <p>${name(lessons[v.lessonNum])} <i></i> יחידה ${unitNumber(v)} <span></span> ${escape(v.unitLabel.split(' - ').at(-1))}</p>
    <div class="hero-actions">
      <a id="daily" class="primary" href="#quiz/daily" ${count?'':'hidden'}>${dailyLabel(count)}</a>
      <a id="resume" href="#${unitUrl(v)}" class="${count?'secondary':'primary'}">${icon('play',18)}${fresh?'מתחילים ללמוד':'להמשך הלמידה'}</a>
    </div><a class="goal-link" href="#profile">${icon('target',18)} ${minutes} מתוך ${state.dailyGoalMinutes} דקות היום</a></div>
    </section>
    ${fresh ? `<div class="place-banner">${btn('place-home','כבר למדתי במדרסה · בחירת שיעור','text-link')}</div>` : ''}
    <div class="stats">
      <a href="#lessons" class="panel stat"><div class="ring" style="--p:${p}%"><b>${p}%</b></div>
      <div><h3>התקדמות בקורס</h3><p>${done} מתוך ${videos.length} יחידות</p></div>${icon('left',18)}</a>
      <a href="#cards/due" class="panel stat"><div class="bubble amber">${icon('review',29)}</div>
      <div><h3>כרטיסיות לחזרה</h3><p id="due">${dueLabel()}</p></div>${icon('left',18)}</a>
      <a href="#audio" class="panel stat"><div class="bubble mint">${icon('lessons',28)}</div>
      <div><h3>אוצר מילים</h3><p>${items.length} מילים וביטויים</p></div>${icon('left',18)}</a>
    </div><section id="map">${map()}</section>`
}

function watchButton(v, full = false) {
  const done = watched(v)
  return `<button type="button" aria-pressed="${done}" aria-label="${done?'ביטול סימון הצפייה':'סמן כנצפה'} · ${escape(v.unitLabel)}" data-action="watch/${v.num}" class="watch${full?' full':''}"><span>${icon('check',19)}</span>${full ? (done?'נצפה':'סמן כנצפה') : ''}</button>`
}

function lesson(l) {
  return `${back('lessons','מפת הקורס')}
    <section class="panel lesson-head"><div class="row"><h1>${escape(l.title)}</h1>${illustration(l.lessonNum)}</div>
      <p>${escape(l.subtitle)}</p>
      <div class="actions">${link('quiz/'+l.lessonNum,icon('pen')+'מבחן כתיבה')}${link('cards/'+l.lessonNum,icon('cards')+'כרטיסיות','secondary')}${link('audio/'+l.lessonNum,icon('audio')+'הגייה','secondary')}</div>
    </section>
    <div class="row section-title"><h2>יחידות השיעור</h2><span>${countDone(l)} מתוך ${l.videos.length} נצפו • ${mastery(l)}% שליטה</span></div>
    <p class="hint">לחצו על העיגול כדי לסמן שצפיתם בסרטון או לבטל את הסימון.</p>
    <div class="panel units">${l.videos.map(v => `<div class="unit-row ${v === current()?'active':''}">
      ${watchButton(v)}<a href="#${unitUrl(v)}">${v.unitLabel.split(' - ').slice(1).join(' — ')}${v===current()?'<small class="here">היחידה הנוכחית</small>':''}${drillBadge(v)}${icon('play',17)}</a>
    </div>`).join('')}</div>`
}

function player(v) {
  return navigator.onLine ?
    `<iframe allow="accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture; fullscreen" allowfullscreen referrerpolicy="strict-origin-when-cross-origin" title="${v.title}" src="https://www.youtube-nocookie.com/embed/${v.id}?rel=0"></iframe>` :
    '<p>כדי לצפות בסרטון צריך חיבור לאינטרנט.</p>'
}

function answer(i) {
  return `<strong>${escape(i.translit)}</strong>${state.script ? `<span lang="ar">${i.arabic}</span>` : ''}
    ${i.note ? `<p class="note">${escape(i.note)}</p>` : ''}`
}

function words(pool) {
  return pool.map(i => `<div class="word"><b>${escape(i.hebrew)}</b><div>${answer(i)}</div>${audio(i)}</div>`).join('') ||
    '<p class="empty">לא נמצאו מילים מתאימות.</p>'
}

function unit(v) {
  const l = lessons[v.lessonNum], pool = material(l,v)
  const next = videos[v.num], prev = videos[v.num - 2]
  return `${back('lesson/'+l.lessonNum, 'חזרה ל'+name(l))}
    <div class="row video-title"><h1>${v.unitLabel.replaceAll(' - ',' · ')}</h1>
    <a class="text-link" href="https://www.youtube.com/watch?v=${v.id}" target="_blank" rel="noopener">צפייה ב־YouTube ${icon('external',17)}</a></div>
    <div id="player">${player(v)}</div>
    <div class="row video-actions"><div>${watchButton(v,true)}</div>
      <div>${prev?link(unitUrl(prev),'הקודמת','text-link'):''}${next?link(unitUrl(next),'ליחידה הבאה '+icon('arrow',17),'text-link'):link('home','לבית','text-link')}</div></div>
    ${drillLink(v)}
    ${pool.length ? `<div class="row section-title"><h2>מילים וביטויים ביחידה</h2>${speed()}</div>
    ${warning}<div class="panel">${words(pool)}</div>` : `<p class="hint unit-no-words">${icon('check',16)} ביחידה הזאת אין מילים חדשות לתרגול. צופים, מסמנים ״סיימתי לצפות״ וממשיכים ליחידה הבאה.</p>`}`
}

function filter(mode, selected) {
  const options = [['all','כל השיעורים'], ...lessons.map(l => [String(l.lessonNum), name(l)])]
  if (selected==='weak') options.unshift(['weak','נקודות חלשות'])
  if (selected==='due') options.unshift(['due','חזרות להיום'])
  return `<label class="filter"><select id="deck" aria-label="בחירת שיעור" data-mode="${mode}">
  ${options.map(([id,label]) => `<option value="${id}" ${selected===id?'selected':''}>${label}</option>`).join('')}</select>${icon('down',17)}</label>`
}

function poolFor(id) {
  return id==='weak' ? weakItems(items,state.reviews) : id==='due' ? due() : lessons[id]?.items || items
}

const stages = ['חדש','בהיכרות','בלמידה','בשליטה','נטמע']
const examples = {
  'מניח':['אַנַא מְנִיח','אני בסדר'],
  'תמאם':['כֻּלּוֹ תַמַאם','הכול בסדר גמור'],
  'שכרן':['שֻׁכְּרַן כְּתִיר','תודה רבה'],
  'כתיר':['שֻׁכְּרַן כְּתִיר','תודה רבה'],
  'סלאמאת':['סַלַאמַאת יַא צַאחְבִּי','להתראות, חבר שלי']
}

function bankRows(pool) {
  return pool.map(i => {
    const r = state.reviews[i.id], level = memoryLevel(r)
    const lesson = lessons.find(l=>l.items.includes(i))
    const video = lesson.videos.find(v=>unitNumber(v)===i.unit)
    const sentence = lesson.items.find(j=>j!==i && j.kind==='sentence' &&
      (' '+normalize(j.plain)+' ').includes(' '+normalize(i.plain)+' '))
    const example = examples[normalize(i.plain)] || (sentence && [sentence.translit,sentence.hebrew])
    const when = !r ? 'טרם תורגל' : r.due<=Date.now() ? 'זמן לחזרה' :
      'חזרה ב־'+new Date(r.due).toLocaleString('he-IL',{day:'numeric',month:'numeric',hour:'2-digit',minute:'2-digit'})
    return `<div class="word bank-word"><div class="bank-head"><b>${escape(i.hebrew)}</b>
      <span class="mastery-pill" data-level="${level}">${stages[level]}</span></div>
      <div>${answer(i)}</div>${audio(i)}
      <details class="bank-details"><summary>${when} · פרטים</summary>
      ${example?`<p class="bank-example">לדוגמה: <strong>${escape(example[0])}</strong> — ${escape(example[1])}</p>`:''}
      ${video?link(unitUrl(video),escape(video.unitLabel),'text-link'):''}</details></div>`
  }).join('') || '<p class="empty">אין מילים מתאימות. אפשר לשנות את החיפוש או לבחור בכל המילים.</p>'
}

function bankPool(deck, mine) {
  const learned = new Set(learnedItems(state).map(i=>i.id))
  return poolFor(deck).filter(i=>!mine || learned.has(i.id))
}

function audioPage(deck) {
  const count = bankPool(deck,true).length
  return `${back('practice','למרכז התרגול')}<h1>אוצר המילים שלי</h1>
    <div class="card-scope" role="group" aria-label="בחירת מילים">
    <button type="button" data-action="scope/mine" aria-pressed="${!!count}">🌱 המילים שלי (${count})</button>
    <button type="button" data-action="scope/all" aria-pressed="${!count}">כל המילים (${items.length})</button></div>
    <div class="row filters">${filter('audio',deck)}${speed()}</div>
    <label class="search">${icon('search')}<input type="search" id="search" autocomplete="off" placeholder="חיפוש בעברית, בתעתיק או בערבית" aria-label="חיפוש באוצר המילים"></label>
    <details class="bank-guide"><summary>איך מתקדמים בשלבי הזיכרון?</summary>
    <p><strong>חדש ← בהיכרות ← בלמידה ← בשליטה ← נטמע</strong></p>
    <p>שלוש הצלחות במועדי החזרה מזכות בשליטה. אחרי חמש הצלחות לפחות ומרווח חזרה של 30 יום ומעלה, המילה נטמעת. תשובה עם רמז או תרגול לפני הזמן לא מקפיצים את השליטה באופן מלאכותי.</p></details>
    ${warning}<div class="panel" id="words">${bankRows(bankPool(deck,!!count))}</div>`
}

function practiceHub() {
  const dailyCount = dailyQueue(state).length
  const dueCount = due().length
  const learnedCount = learnedItems(state).length
  const masteredCount = items.filter(i => memoryLevel(state.reviews[i.id]) >= 3).length
  return `<h1>מרכז התרגול</h1>
    <p class="lead">בוחרים דרך תרגול שמתאימה לרגע — כל המצבים שומרים ומעדכנים את הזיכרון שלך יחד.</p>
    <div class="hub-grid">
      <a href="#quiz/daily" class="panel hub-card hub-primary">
        <div class="hub-icon teal">${icon('target',26)}</div>
        <div class="hub-body">
          <div class="hub-top"><h2>התרגול היומי שלי</h2>${dailyCount ? `<span class="hub-badge">${dailyCount} שאלות</span>` : '<span class="hub-badge muted">אחרי יחידה ראשונה</span>'}</div>
          <p>תרגול קצר וממוקד של מה שלמדת — משלב שליפה בעברית ושמיעה, ומחזיר מילים קשות בעוד 10 דקות.</p>
        </div>${icon('left',18)}
      </a>
      <a href="#listen" class="panel hub-card">
        <div class="hub-icon amber">${icon('headphones',26)}</div>
        <div class="hub-body">
          <div class="hub-top"><h2>תרגול שמיעה</h2><span class="hub-badge soft">אודיו בלבד</span></div>
          <p>שומעים ערבית מדוברת בלי לראות טקסט מקדים, ומזהים את המשמעות — כולל הבחנה בין זכר לנקבה.</p>
        </div>${icon('left',18)}
      </a>
      <a href="#cards" class="panel hub-card">
        <div class="hub-icon mint">${icon('cards',26)}</div>
        <div class="hub-body">
          <div class="hub-top"><h2>כרטיסיות וחזרות</h2>${dueCount ? `<span class="hub-badge">${dueCount} להיום</span>` : ''}</div>
          <p>חזרה מרווחת על המילים שלמדת, עם סינון מהיר לפי שיעור או מילים לחיזוק.</p>
        </div>${icon('left',18)}
      </a>
      <a href="#quiz" class="panel hub-card">
        <div class="hub-icon sand">${icon('pen',26)}</div>
        <div class="hub-body">
          <div class="hub-top"><h2>מבחן כתיבה</h2></div>
          <p>תרגול כתיבה באותיות עבריות עם רמזים מדורגים והשוואת טעויות.</p>
        </div>${icon('left',18)}
      </a>
    </div>
    <a href="#audio" class="panel hub-card hub-wide">
      <div class="hub-icon teal">${icon('audio',26)}</div>
      <div class="hub-body">
        <div class="hub-top"><h2>אוצר המילים שלי</h2><span class="hub-badge soft">${learnedCount} נלמדו · ${masteredCount} בשליטה</span></div>
        <p>חיפוש בכל המילים שלמדת, שלבי הזיכרון של כל מילה, דוגמאות שימוש והקלטות לבנטיניות.</p>
      </div>${icon('left',18)}
    </a>`
}

function talkHub() {
  const doneCount = conversations.filter(c => completedConvs.has(c.id)).length
  return `<h1>שיחות בערבית ירושלמית</h1>
    <p class="lead">5 שיחות יומיומיות קצרות עם דוברי ערבית לבנטינית — מקשיבים להודעה קולית ובוחרים את התגובה הטבעית. (${doneCount} מתוך ${conversations.length} הושלמו)</p>
    <div class="conv-grid">${conversations.map((c, idx) => {
      const done = completedConvs.has(c.id)
      return `<a href="#talk/${c.id}" class="panel conv-card ${done?'done':''}">
        <div class="conv-top">
          <span class="conv-badge">${escape(c.lessonBadge)}</span>
          ${done ? '<span class="conv-done">✓ הושלם</span>' : `<span class="conv-turns">${c.turns.length} תורות</span>`}
        </div>
        <h2>${idx+1}. ${escape(c.title)}</h2>
        <p class="conv-setting">${escape(c.setting)}</p>
        <div class="conv-meta"><span>${icon('chat',16)} עם ${escape(c.speaker)} (${escape(c.speakerRole)})</span><span class="conv-go">להתחיל ${icon('left',16)}</span></div>
      </a>`
    }).join('')}</div>`
}

function startTalk(conv) {
  talkSession = {
    conv,
    turn: 0,
    answered: false,
    showTranscript: false,
    wrongHint: '',
    history: [],
    optionsOrder: conv.turns.map(t => shuffle(t.options.map((o, idx) => ({ ...o, idx }))))
  }
}

function talkView() {
  const { conv, turn, answered, showTranscript, wrongHint, history, optionsOrder } = talkSession
  const total = conv.turns.length
  const finished = turn >= total
  const nextConv = conversations[conversations.findIndex(c => c.id === conv.id) + 1]
  const pastHtml = history.map(h => `
    <div class="chat-msg incoming">
      <div class="chat-author">${escape(conv.speaker)}</div>
      <div class="chat-bubble">
        <button type="button" class="voice-btn" data-action="conv-say/${h.turn.audio}" aria-label="השמעה">${icon('speaker',18)}<span>השמע</span></button>
        <p class="chat-translit">${escape(h.turn.translit)}</p>
        ${state.script ? `<p class="chat-arabic" lang="ar">${h.turn.arabic}</p>` : ''}
        <p class="chat-hebrew">${escape(h.turn.hebrew)}</p>
      </div>
    </div>
    <div class="chat-msg outgoing">
      <div class="chat-author">אתה</div>
      <div class="chat-bubble">
        <button type="button" class="voice-btn" data-action="conv-say/${h.turn.replyAudio}" aria-label="השמעת התשובה">${icon('speaker',18)}<span>שמע הגייה</span></button>
        <p class="chat-translit">${escape(h.choice.translit)}</p>
        ${state.script ? `<p class="chat-arabic" lang="ar">${h.choice.arabic}</p>` : ''}
        <p class="chat-hebrew">${escape(h.choice.hebrew)}</p>
      </div>
    </div>`).join('')

  if (finished) {
    return `${back('talk','לכל השיחות')}
      <div class="conv-header"><div><span class="conv-badge">${escape(conv.lessonBadge)}</span><h1>${escape(conv.title)}</h1></div>${speed()}</div>
      <div class="chat-thread">${pastHtml}</div>
      <section class="panel empty result celebrate">
        ${confetti()}
        <h2>סיימת את השיחה עם ${escape(conv.speaker)}!</h2>
        <p>האזנת והגבת בטבעיות לאורך ${total} תורות בערבית מדוברת.</p>
        <div class="actions">
          ${nextConv ? link('talk/'+nextConv.id,'לשיחה הבאה: '+nextConv.title) : link('talk','לכל השיחות')}
          ${btn('conv-restart','לתרגל שוב','secondary')}
        </div>
      </section>`
  }

  const currentTurn = conv.turns[turn]
  const opts = optionsOrder[turn]
  const chosenCorrect = answered ? opts.find(o => o.correct) : null
  return `${back('talk','לכל השיחות')}
    <div class="conv-header"><div><span class="conv-badge">${escape(conv.lessonBadge)}</span><h1>${escape(conv.title)}</h1></div>${speed()}</div>
    <div class="row counter"><b>תור ${turn+1} מתוך ${total}</b><span>שיחה עם ${escape(conv.speaker)}</span></div>
    <div class="bar"><i style="width:${percent(turn + (answered?1:0), total)}%"></i></div>
    <div class="chat-thread">
      ${pastHtml}
      <div class="chat-msg incoming current">
        <div class="chat-author">${escape(conv.speaker)}</div>
        <div class="chat-bubble">
          <div class="voice-row">
            <button type="button" class="voice-btn primary-voice" data-action="conv-say/${currentTurn.audio}" aria-label="השמעת הודעת ${escape(conv.speaker)}">${icon('speaker',22)}<span>השמע הודעה</span></button>
            <button type="button" class="text-link transcript-toggle" data-action="conv-transcript">${showTranscript || answered ? 'הסתר תמלול' : 'הצג תמלול'}</button>
          </div>
          ${showTranscript || answered ? `<div class="chat-reveal">
            <p class="chat-translit">${escape(currentTurn.translit)}</p>
            ${state.script ? `<p class="chat-arabic" lang="ar">${currentTurn.arabic}</p>` : ''}
            <p class="chat-hebrew">${escape(currentTurn.hebrew)}</p>
          </div>` : '<p class="chat-prompt">האזן להודעה הקולית ובחר את התגובה המתאימה</p>'}
        </div>
      </div>
      ${answered && chosenCorrect ? `
      <div class="chat-msg outgoing current">
        <div class="chat-author">אתה</div>
        <div class="chat-bubble">
          <button type="button" class="voice-btn" data-action="conv-say/${currentTurn.replyAudio}" aria-label="השמעת התגובה שלך">${icon('speaker',18)}<span>שמע איך אומרים</span></button>
          <p class="chat-translit">${escape(chosenCorrect.translit)}</p>
          ${state.script ? `<p class="chat-arabic" lang="ar">${chosenCorrect.arabic}</p>` : ''}
          <p class="chat-hebrew">${escape(chosenCorrect.hebrew)}</p>
        </div>
      </div>
      <div class="conv-tip" role="status">💡 ${escape(chosenCorrect.tip)}</div>` : ''}
    </div>
    ${answered ? `<div class="conv-next">${btn('conv-next', (turn+1===total ? 'לסיום השיחה' : 'להמשך השיחה') + icon('arrow',18), 'primary wide')}</div>` : `
    <div class="conv-replies" role="group" aria-label="בחר תגובה">
      <h3>איך תגיב?</h3>
      ${wrongHint ? `<p class="conv-wrong" role="status">לא בדיוק — ${escape(wrongHint)}</p>` : ''}
      ${opts.map((o, i) => `<button type="button" class="conv-option" data-action="conv-pick/${i}">
        <strong>${escape(o.translit)}</strong>
        <small>${escape(o.hebrew)}</small>
      </button>`).join('')}
    </div>`}`
}

function placementQueue(n) {
  const groups = lessons.slice(1,n).map(l=>shuffle(l.items))
  const queue = []
  for (let pass=0; pass<8 && queue.length<8; pass++) {
    for (const group of groups) if (group.length && queue.length<8) queue.push(group.pop())
  }
  return queue
}

function start(mode, deck) {
  const short = mode === 'drill', cards = mode === 'cards', listen = mode === 'listen'
  const video = short && videos[Number(deck)-1]
  const filtered = (cards || listen) && learnedOnly
  let pool
  if (deck.startsWith('place')) pool = placementQueue(Number(deck.slice(5)))
  else if (deck === 'daily') pool = dailyQueue(state)
  else if (short) pool = drill(lessons[video.lessonNum], video)
  else if (deck === 'due') pool = filtered ? learnedCardItems(state, deck) : due()
  else pool = shuffle(filtered ? learnedCardItems(state, deck) : poolFor(deck))
  session = { mode, deck, video, queue: cards || short ? pool : pool.slice(0,10),
    pos: 0, hits: 0, missed: [], result: '', typed: '', flipped: false, choices: null }
}

function practice() {
  const { mode, deck, video, queue, pos, hits } = session
  const cards = mode === 'cards', listen = mode === 'listen'
  const placing = deck.startsWith('place')
  const title = placing ? 'בדיקת ידע קצרה' : deck==='daily' ? 'התרגול היומי שלי' : listen ? 'תרגול שמיעה' : deck==='weak' ? 'חזרה על נקודות חלשות' : video ? 'תרגול היחידה' : cards ? 'כרטיסיות וחזרות' : 'מבחן כתיבה באותיות עבריות'
  const learnedCount = (cards || listen) ? learnedItems(state).length : 0
  const cardScope = (cards || listen) ? `<div class="card-scope" role="group" aria-label="אילו מילים לתרגל">
      <button type="button" data-action="card-filter/learned" aria-pressed="${learnedOnly}"><span aria-hidden="true">🌱</span> רק מה שכבר למדתי (${learnedCount})</button>
      <button type="button" data-action="card-filter/all" aria-pressed="${!learnedOnly}">כל המילים (${items.length})</button>
    </div>` : ''
  const top = placing || deck==='daily' ? back('home','לעמוד הבית') : video ? back(unitUrl(video),video.unitLabel) :
    `${back('practice','למרכז התרגול')}${cardScope}<div class="row filters${cards||listen?' card-deck-filters':''}">${filter(mode,deck)}
      ${cards ? `<a class="card-chip" href="#cards/weak" ${deck==='weak'?'aria-current="true"':''}>מילים לחיזוק</a>` : ''}
      ${cards ? `<a class="card-chip" href="#${deck==='due'?'cards':'cards/due'}" ${deck==='due'?'aria-current="true"':''}>${icon('review',18)}${deck==='due'?'חזרה לכרטיסיות':`חזרות להיום (${due().length})`}</a>` : ''}</div>`
  let body = ''
  if (!queue.length && (cards || listen) && learnedOnly) {
    body = !learnedCount ?
      `<section class="panel empty">${illustration(1)}<h2>עוד לא סימנת מילים שלמדת</h2>
        <p>צפה ביחידה הראשונה או סמן שצפית בה, והמילים שלה יופיעו כאן אוטומטית.</p>
        <div class="actions">${link('lessons','לשיעורים')}${btn('card-show-all','תרגל את כל המילים בינתיים','secondary')}</div></section>` :
      deck==='due' ?
      `<section class="panel empty">${illustration(1)}<h2>אין חזרות להיום במילים שכבר למדת</h2>
        <p>עברת על כל מה שממתין להיום. אפשר לעבור שוב על הכרטיסיות שכבר למדת או להתקדם ליחידה הבאה.</p>
        <div class="actions">${link('cards','לכל המילים שלמדתי')}${link('lessons','ליחידה הבאה','secondary')}</div></section>` :
      deck==='weak' ?
      `<section class="panel empty"><h2>כל המילים שלמדת מוכרות לך!</h2>
        <div class="actions">${link('cards','לכל המילים שלמדתי')}${btn('card-show-all','כל המילים','secondary')}</div></section>` :
      `<section class="panel empty">${illustration(1)}<h2>בשיעור הזה עוד לא למדת מילים</h2>
        <p>אחרי שתצפה ביחידה מהשיעור הזה או תתרגל אותה, המילים שלה יופיעו כאן. אפשר גם לחזור על המילים שכבר למדת בשיעורים אחרים.</p>
        <div class="actions">${link('lesson/'+deck,'ליחידות השיעור')}${link(mode,'לכל המילים שלמדתי','secondary')}${btn('card-show-all','הצג את כל המילים','secondary')}</div></section>`
  } else if (!queue.length && deck==='daily') {
    body = `<section class="panel empty"><h2>אין כרגע מילים לתרגול היומי</h2><p>מילים יופיעו כאן אחרי סימון צפייה ביחידה עם אוצר מילים או כשיגיע מועד החזרה.</p>${link('lessons','לשיעורים')}</section>`
  } else if (!queue.length && !cards) {
    body = `<section class="panel empty"><h2>אין כאן מילים לתרגול</h2>
      <p>${video ? 'ביחידה הזאת אין מילים חדשות. צופים בסרטון וממשיכים ליחידה הבאה.' : 'בשיעור הזה אין מילים לתרגול. זה שיעור היכרות, והמילים מתחילות בשיעורים הבאים.'}</p>
      <div class="actions">${video ? link(unitUrl(video),'חזרה ליחידה') : link('lessons','לשיעורים')}</div></section>`
  } else if (!queue.length) {
    body = deck==='weak' ? `<section class="panel empty"><h2>כל הכרטיסיות מוכרות לך!</h2>${link('cards','לכל הכרטיסיות')}</section>` :
      `<section class="panel empty">${illustration(1)}<h2>אין חזרות להיום</h2><p>אחרי תרגול בכתיבה או בכרטיסיות, המילים יופיעו כאן במועד החזרה שלהן.</p>${link('cards','תרגול כרטיסיות')}</section>`
  } else if (placing && pos===queue.length) {
    const target = lessons[Number(deck.slice(5))].videos[0]
    body = `<section class="panel empty result"><h2>סיימת את בדיקת הידע!</h2><p>תשובות נכונות · ${hits} מתוך ${pos}</p>
      <p>${hits===pos?'כל התשובות נכונות. קבענו חזרות להמשך.':'מילים שפספסת יחזרו לתרגול כעבור עשר דקות.'}</p>
      ${session.missed.length ? `<details class="missed-review"><summary>מה כדאי לחזק? (${session.missed.length})</summary>${words(session.missed)}</details>` : ''}
      <div class="actions">${link(unitUrl(target),'המשך לשיעור '+target.lessonNum)} ${link('home','לעמוד הבית','secondary')}</div></section>`
  } else if (pos === queue.length) {
    const score = percent(hits,pos)
    const gentle = deck==='daily' || listen
    const tier = gentle ? {
      title: hits===pos ? 'כל התשובות נכונות!' : 'סיימת את הסבב!',
      note: hits===pos ? 'מועדי החזרה נשמרו. יופי של התמדה!' : 'מילים שפספסת יחזרו לתרגול כעשר דקות אחרי הטעות.',
      cheer: hits===pos
    } : cards ? { title:'סיימת את הסבב! 🎉', note:'מועדי החזרה עודכנו.', cheer:false } : scoreFeedback(score)
    body = `<section class="panel empty result ${tier.cheer?'celebrate':''}">${tier.cheer?confetti():''}${illustration(8)}<h2>${tier.title}</h2>
      ${cards || gentle?'':`<div class="score-ring ring" style="--p:${score}%"><b>${score}</b></div>`}
      <p>${cards ? `עברת על ${pos===1?'כרטיסייה אחת':pos+' כרטיסיות'}. ${tier.note}` : `תשובות נכונות: ${hits} מתוך ${pos}`}</p>
      ${cards?'':`<p class="tier-note">${tier.note}</p>`}
      ${session.missed.length && gentle ? `<details class="missed-review"><summary>מילים לחזרה (${session.missed.length})</summary>${words(session.missed)}</details>` : ''}
      <div class="actions">${deck==='daily' ? (dailyQueue(state).length ? btn('restart','לעוד סבב קצר') : link('lessons','להמשך הלמידה')) : btn('restart',listen?'לעוד סבב שמיעה':deck==='due'?'בדיקת חזרות נוספות':'תרגול נוסף')}
      ${video ? link(unitUrl(video),'חזרה ליחידה','secondary') : link('home','לעמוד הבית','secondary')}</div></section>`
  } else {
    const isListenStep = listen || (deck==='daily' && pos % 3 === 1)
    body = `<div class="row counter"><b>${deck==='due'?'חזרות להיום':cards?'כרטיסייה':isListenStep?'האזנה':'שאלה'} ${pos+1} מתוך ${queue.length}</b>
      ${cards ? '' : `<span>${hits} נכונות</span>`}</div>
      <div class="bar"><i style="width:${percent(pos,queue.length)}%"></i></div>
      ${cards ? flashcard(queue[pos]) : isListenStep ? listenQuestion(queue[pos]) : question(queue[pos])}`
  }
  return `<h1>${title}</h1>${top}${body}`
}

function listenQuestion(i) {
  const { result, typed, pos, queue } = session
  if (!session.choices) session.choices = listeningChoices(i, items, 4)
  const message = { right:'זיהית מצוין!', wrong:'הפעם זו הייתה מילה אחרת' }
  return `<section class="panel question listen-q">
    <p class="listen-instruction">האזן בערבית ובחר את המשמעות הנכונה בעברית</p>
    <div class="listen-stage">
      <button type="button" data-action="say/${i.id}" class="listen-hero-btn" aria-label="השמעת המילה בערבית">${icon('speaker',30)}<span>השמע</span></button>
      ${speed()}
    </div>
    ${result ? `<p class="choice-result">הבחירה שלך — ${escape(typed)}</p>` :
      `<div class="choices">${session.choices.map(item =>
        btn('choose/'+item.id, escape(item.hebrew), 'secondary')).join('')}</div>`}
    ${result ? `<div class="feedback ${result}" role="status"><b>${message[result]}</b>
      <div class="listen-reveal">
        <p class="listen-meaning">${escape(i.hebrew)}</p>
        <div>${answer(i)}${audio(i)}</div>
      </div></div>${warning}
      ${btn('next',(pos+1===queue.length?'לסיכום':'לשאלה הבאה')+icon('arrow',18),'primary wide')}` : ''}
  </section>`
}

function scoreFeedback(score) {
  if (score >= 90) return { title:'כל הכבוד! 🎉', note:'יופי של תרגול. ככה ממשיכים!', cheer:true }
  if (score >= 70) return { title:'יופי של עבודה!', note:'עוד קצת חזרה ואתה שם.', cheer:false }
  if (score >= 40) return { title:'התחלה טובה', note:'שווה לחזור על המילים שפספסת.', cheer:false }
  return { title:'לא נורא, ככה לומדים', note:'בוא נעבור שוב על המילים האלה.', cheer:false }
}

function confetti() {
  const colors = ['#0b877c','#eba43e','#e26d5a','#5aa9e6','#8e6cc9']
  return `<div class="confetti" aria-hidden="true">${Array.from({length:26},(_,n)=>
    `<i style="--x:${(n*37)%100}%;--d:${(n%7)*0.12}s;--c:${colors[n%colors.length]};--r:${(n*53)%360}deg"></i>`).join('')}</div>`
}

function hintText(i, level) {
  const words = i.translit.trim().split(/\s+/)
  const masked = words.map(w => {
    const letters = [...w]
    return letters[0] + letters.slice(1).map(ch => /[֑-ׇ]/.test(ch) ? '' : '_').join('')
  }).join(' ')
  const count = words.map(w => [...w].filter(ch => /[א-ת]/.test(ch)).length)
  const length = words.length > 1 ? `${words.length} מילים, ${count.join(' + ')} אותיות` : `${count[0]} אותיות`
  const first = `<b>מתחילים באות ${escape([...words[0]][0])}</b> · ${length}<br><span class="hint-mask" dir="rtl">${escape(masked)}</span>`
  if (level < 2) return first
  return first + (i.note ? `<p class="note">💡 ${escape(i.note)}</p>` : `<p class="note">אפשר ללחוץ על הרמקול ולשמוע את המילה.</p>`)
}

function question(i) {
  const { result, typed, pos, queue, video } = session
  const message = { right:'נכון מאוד!', near:'כמעט! כך כותבים את התשובה', wrong:'התשובה הנכונה' }
  let prompt = i.hebrew, instruction = 'איך אומרים בערבית מדוברת?'
  const hint = session.hint || 0
  let controls = `<form id="quiz"><input id="typed" type="text" lang="he" dir="rtl" placeholder="תשובה באותיות עבריות" autocapitalize="off" autocomplete="off" autocorrect="off" spellcheck="false" required maxlength="150" aria-label="תשובה באותיות עבריות" ${result?'readonly':''} value="${escape(typed)}">
    ${!result && hint ? `<p class="hint-box" role="status">💡 ${hintText(i,hint)}</p>` : ''}
    ${!result ? '<button class="primary wide">בדיקת תשובה</button><div class="help-row">'+
      (hint < 2 ? btn('hint',hint?'עוד רמז':'💡 רמז','text-link') : '') + btn('skip','הצגת התשובה','text-link') + '</div>' : ''}</form>`
  let choice = false
  if (video && (pos===1 || pos===4)) {
    choice = true
    const reverse = pos % 2 === 1
    const field = reverse ? 'hebrew' : 'translit'
    if (reverse) {
      prompt = i.translit
      instruction = 'מה המשמעות בעברית?'
    }
    if (!session.choices) {
      const others = shuffle(material(lessons[video.lessonNum],video).filter(item =>
        item.hebrew !== i.hebrew && item.translit !== i.translit))
      session.choices = shuffle([i,...others.slice(0,3)])
    }
    controls = result ? `<p class="choice-result">התשובה שלך — ${escape(typed)}</p>` :
      `<div class="choices">${session.choices.map(item =>
        btn('choose/'+item.id,escape(item[field]),'secondary')).join('')}</div>`
  }
  const listen = choice ? `<div class="listen"><button type="button" data-action="say/${i.id}" class="listen-btn" aria-label="השמעת המילה בערבית">${icon('speaker',26)}<span>להשמיע</span></button>${speed()}</div>` : ''
  const missed = result && result !== 'right'
  const compare = missed ? `<div class="compare">
      ${typed ? `<p><span>כתבת:</span> <s>${escape(typed)}</s></p>` : ''}
      <p><span>התשובה:</span> <strong>${escape(i.translit)}</strong></p>
      ${i.note ? `<p class="note">💡 ${escape(i.note)}</p>` : ''}
    </div>` : ''
  return `<section class="panel question">
    <p>${instruction}</p><h2>${escape(prompt)}</h2>${listen}${controls}
    ${result ? `<div class="feedback ${result}" role="status"><b>${message[result]}</b>
      ${missed ? compare : ''}
      <div>${prompt===i.translit ? escape(i.hebrew) : ''}${missed ? (state.script ? `<span lang="ar">${i.arabic}</span>` : '') : answer(i)}${audio(i)}</div></div>${warning}
      ${btn('next',(pos+1===queue.length?'לסיכום':'לשאלה הבאה')+icon('arrow',18),'primary wide')}` : ''}
  </section>`
}

const labels = ['עוד פעם','קשה','טוב','קל']
function flashcard(i) {
  const interval = r => {
    const next = schedule(state.reviews[i.id],r)
    const { days } = next
    if (next.due===state.reviews[i.id]?.due) return 'ללא שינוי'
    if (!days) return next.due - (next.updatedAt || Date.now()) > 3600000 ? '12 שעות' : '10 דקות'
    return days===1?'יום':days===2?'יומיים':days+' ימים'
  }
  return session.flipped ?
    `<div class="panel flash flipped">${btn('flip',escape(i.hebrew)+icon('flip',18),'text-link')}
      ${answer(i)}${audio(i)}</div>${warning}
    <h3 class="rating-title">כמה קל היה להיזכר בתשובה?</h3><div class="ratings">
      ${labels.map((label,r) => btn('rate/'+r,`${label}<span>${interval(r)}</span>`,'secondary')).join('')}</div>` :
    btn('flip',`<span>איך אומרים בערבית?</span><strong>${escape(i.hebrew)}</strong>
      <span class="text-link">${icon('flip')}להצגת התשובה</span>`,'panel flash')
}

function record(rating) {
  const { queue,pos } = session
  const id = queue[pos].id
  state.reviews[id] = schedule(state.reviews[id], rating)
  today(state).itemsPracticed++
  if (session.mode!=='cards' && !session.deck.startsWith('place') && pos+1===queue.length) {
    recordQuiz(state,percent(session.hits,queue.length),session.video)
  }
  save(true)
}

function advance() {
  session.pos++
  session.result = session.typed = ''
  session.hint = 0
  session.choices = null
  session.flipped = false
  drawPractice()
  if ($('#typed')) $('#typed').focus()
  else main.focus({preventScroll:true})
}

function drawPractice() {
  stopSpeaking()
  main.innerHTML = practice()
  alerts()
}

function submit(text, selected) {
  if (session.result) return
  const item = session.queue[session.pos]
  session.typed = text
  session.result = selected ? (selected===item.id ? 'right' : 'wrong') : checkAnswer(item,text)
  if (session.result==='right') session.hits++
  else session.missed.push(item)
  const isListenStep = session.mode==='listen' || (session.deck==='daily' && session.pos % 3 === 1)
  record(session.result==='right' ? (session.hint || (selected && !isListenStep) ? 1 : 2) : 0)
  drawPractice()
  $('[data-action="next"]').focus()
}

function toggleWatched(v, el) {
  markUnit(state,v.id,!watched(v))
  if (watched(v)) {
    if (v===current()) {
      const next = videos.slice(v.num).find(video => !watched(video)) || videos.find(video => !watched(video))
      if (next) state.last = next.id
    }
  }
  save(true)
  if (route==='unit') {
    el.outerHTML = watchButton(v,true)
    $('.watch').focus({preventScroll:true})
  } else {
    main.innerHTML = lesson(lessons[v.lessonNum])
    $(`[data-action="watch/${v.num}"]`).focus({preventScroll:true})
  }
}

function render() {
  const [page,id] = location.hash.slice(1).split('/')
  const deck = page==='quiz' && /^place[2-8]$/.test(id) ? id : page==='quiz' && id==='daily' ? 'daily' : /^[0-8]$/.test(id) || (page==='cards' && ['due','weak'].includes(id)) ? id : 'all'
  const video = videos[Number(id)-1]
  route = page || 'home'
  stopSpeaking()
  session = null
  talkSession = null
  main.className = 'shell'
  if (route==='lesson' && /^[0-8]$/.test(id)) {
    main.classList.add('narrow')
    main.innerHTML = lesson(lessons[id])
  } else if (route==='unit' && video) {
    state.last = video.id
    save()
    main.classList.add('narrow')
    main.innerHTML = unit(video)
  } else if (['quiz','cards','listen'].includes(route) || (route==='drill' && video)) {
    main.classList.add('study')
    start(route,route==='drill'?id:deck)
    main.innerHTML = practice()
  } else if (route==='practice') {
    main.classList.add('narrow')
    main.innerHTML = practiceHub()
  } else if (route==='talk') {
    const conv = conversations.find(c => c.id === id)
    main.classList.add(conv ? 'study' : 'narrow')
    if (conv) { startTalk(conv); main.innerHTML = talkView() }
    else main.innerHTML = talkHub()
  } else if (route==='audio') {
    main.classList.add('narrow')
    main.innerHTML = audioPage(deck)
  } else if (route==='profile') {
    main.innerHTML = profile()
  } else if (route==='lessons') {
    main.innerHTML = `<h1>ערבית מדוברת למתחילים</h1><section id="map">${map()}</section>`
  } else {
    route = 'home'
    main.innerHTML = dashboard()
  }
  voiceMenus()
  const activeTab = ['unit','lesson','drill'].includes(route) ? 'lessons' :
    ['practice','quiz','cards','listen','audio'].includes(route) ? 'practice' : route
  header(activeTab)
  alerts()
  document.title = (main.querySelector('h1')?.textContent || 'ערבית מדוברת')+' | מדרסה'
  window.scrollTo(0,0)
  main.focus({preventScroll:true})
}

document.addEventListener('click', event => {
  const el = event.target.closest('[data-action]')
  if (!el) return
  const [action,id] = el.dataset.action.split('/')
  switch (action) {
    case 'scope':
      document.querySelectorAll('[data-action^="scope/"]').forEach(button=>button.setAttribute('aria-pressed',String(button===el)))
      $('#search').dispatchEvent(new Event('input',{bubbles:true}))
      break
    case 'ob-first': onboardingStep=0; drawOnboarding(); break
    case 'place-home': case 'place': onboardingStep=3; drawOnboarding(); if (!onboarding.open) onboarding.showModal(); break
    case 'place-start': {
      const n = Number($('#place-lesson').value)
      const target = lessons[n].videos[0]
      const imported = videos.filter(v=>v.lessonNum<n && !watched(v))
      const before = today(state).unitsWatched
      for (const v of imported) markUnit(state,v.id,true)
      today(state).unitsWatched = before
      state.last = target.id
      save(true)
      finishOnboarding()
      const hash = id==='test' ? 'quiz/place'+n : unitUrl(target)
      if (location.hash === '#'+hash) render()
      else location.hash=hash
      break
    }
    case 'retry': sync.start(); break
    case 'google': case 'logout': accountAction(action); break
    case 'guest': location.hash='home'; break
    case 'settings': settings(); break
    case 'ob-next': onboardingStep = Math.min(2, onboardingStep + 1); drawOnboarding(); break
    case 'ob-back': onboardingStep = Math.max(0, onboardingStep - 1); drawOnboarding(); break
    case 'ob-pace': choosePace(id); break
    case 'ob-skip': finishOnboarding(); break
    case 'ob-start': finishOnboarding(); location.hash = unitUrl(videos[0]); break
    case 'ob-google': finishOnboarding(); accountAction('google'); break
    case 'ob-replay': dialog.close(); showOnboarding(); break
    case 'close': dialog.close(); break
    case 'watch': toggleWatched(videos[Number(id)-1],el); break
    case 'list':
    case 'grid':
      state.list = action==='list'
      save()
      $('#map').innerHTML = map()
      break
    case 'speed':
      stopSpeaking()
      state.speed = Number(id)
      save()
      document.querySelectorAll('.speed button').forEach(b => b.setAttribute('aria-pressed',b.dataset.action===el.dataset.action))
      break
    case 'say': speak(id,el); break
    case 'choose': submit(el.textContent,id); break
    case 'skip': submit(''); break
    case 'hint':
      if (session && !session.result) {
        session.hint = Math.min(2,(session.hint || 0)+1)
        const value = $('#typed')?.value || ''
        drawPractice()
        if ($('#typed')) { $('#typed').value = value; $('#typed').focus() }
      }
      break
    case 'next': advance(); break
    case 'card-filter': {
      const value = id==='learned'
      if (learnedOnly===value) break
      setLearnedOnly(value)
      render()
      $('[data-action="card-filter/'+id+'"]')?.focus({preventScroll:true})
      break
    }
    case 'card-show-all':
      setLearnedOnly(false)
      if (route==='listen') render()
      else if (location.hash!=='#cards') location.hash='cards'
      else render()
      break
    case 'conv-say':
      playClip(id, el)
      break
    case 'conv-transcript':
      if (talkSession) { talkSession.showTranscript = !talkSession.showTranscript; main.innerHTML = talkView() }
      break
    case 'conv-pick':
      if (talkSession && !talkSession.answered) {
        const chosen = talkSession.optionsOrder[talkSession.turn][Number(id)]
        if (chosen?.correct) {
          talkSession.answered = true
          talkSession.wrongHint = ''
          today(state).itemsPracticed++
          save(true)
          main.innerHTML = talkView()
          const replyBtn = $('.chat-msg.outgoing.current .voice-btn')
          if (replyBtn) playClip(talkSession.conv.turns[talkSession.turn].replyAudio, replyBtn)
        } else if (chosen) {
          talkSession.wrongHint = chosen.why || 'נסה תגובה אחרת שמתאימה למה שנאמר.'
          main.innerHTML = talkView()
        }
      }
      break
    case 'conv-next':
      if (talkSession && talkSession.answered) {
        const curTurn = talkSession.conv.turns[talkSession.turn]
        const chosen = talkSession.optionsOrder[talkSession.turn].find(o => o.correct)
        talkSession.history.push({ turn: curTurn, choice: chosen })
        talkSession.turn++
        talkSession.answered = false
        talkSession.showTranscript = false
        talkSession.wrongHint = ''
        if (talkSession.turn >= talkSession.conv.turns.length) markConvDone(talkSession.conv.id)
        main.innerHTML = talkView()
      }
      break
    case 'conv-restart':
      if (talkSession) { startTalk(talkSession.conv); main.innerHTML = talkView() }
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
    state.voice=value
    voiceError=false
    save()
    voiceMenus()
    alerts()
  }
  if (id==='deck') location.hash = dataset.mode + '/' + value
  if (id==='metric') { state.metric = value; save(); $('#map').innerHTML = map() }
  if (id==='script') {
    state.script = checked
    save()
    if (session && (session.flipped || session.result)) drawPractice()
    if (route==='unit' && $('.word')) {
      const v = videos[Number(location.hash.split('/')[1])-1]
      $('.word').parentElement.innerHTML = words(material(lessons[v.lessonNum],v))
    }
    $('#search')?.dispatchEvent(new Event('input',{bubbles:true}))
  }
})

document.addEventListener('input', event => {
  const field = event.target
  if (field.id==='typed') field.setCustomValidity('')
  if (field.id!=='search') return
  const term = normalize(field.value)
  const pool = bankPool($('#deck').value, $('[data-action="scope/mine"]').getAttribute('aria-pressed')==='true')
  $('#words').innerHTML = bankRows(pool.filter(i =>
    [i.hebrew, i.translit, i.arabic, i.plain, ...i.accepted].some(t => normalize(t).includes(term))))
})

document.addEventListener('submit', event => {
  event.preventDefault()
  if (event.target.id==='preferences') return preferences(event.target)
  if (event.target.id==='auth') return accountAction(event.submitter?.value || 'login')
  if (event.target.id!=='quiz') return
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
  if ($('#player')) $('#player').innerHTML = player(videos[Number(location.hash.split('/')[1])-1])
}
window.addEventListener('online',network)
window.addEventListener('offline',network)
window.addEventListener('hashchange',render)
function refreshDue() {
  const daily = $('#daily')
  if (daily) {
    const count = dailyQueue(state).length
    daily.hidden = !count
    daily.textContent = dailyLabel(count)
    $('#resume').className = count ? 'secondary' : 'primary'
  }
  if ($('#due')) $('#due').textContent = dueLabel()
  if (route==='profile' && $('#summary').dataset.date!==dateKey()) {
    $('#summary').innerHTML = summary()
    $('#summary').dataset.date=dateKey()
  }
  if (session?.deck==='due' && !session.queue.length && due().length) render()
}
window.addEventListener('focus',refreshDue)
setInterval(refreshDue,30000)
// First-visit onboarding: shown once, skippable, replayable from Settings.
const onboardingKey = 'madrasa_onboarding_v1'
const paceKey = 'madrasa_pace_v1'
const onboarding = document.createElement('dialog')
onboarding.id = 'onboarding'
onboarding.className = 'onboarding'
onboarding.setAttribute('aria-labelledby', 'onboarding-title')
document.body.appendChild(onboarding)
let onboardingStep = 0
let onboardingPace = ''
try { onboardingPace = localStorage.getItem(paceKey) || '' } catch { /* optional */ }
const paceOptions = [
  ['calm', '🌱', 'רגוע', 'יחידה ביום · כ-3 חודשים'],
  ['fast', '🚀', 'מהיר', '2 יחידות ביום · כחודש וחצי'],
  ['own', '🧭', 'בקצב שלי', 'בלי לחץ, מתי שנוח לי']
]
function onboardingDots() {
  return '<div class="ob-dots" aria-hidden="true">' + [0,1,2].map(n => '<i class="' + (n===onboardingStep?'on':'') + '"></i>').join('') + '</div>'
}
function onboardingScreen() {
  const skip = '<button type="button" class="ob-skip" data-action="ob-skip">דילוג</button>'
  if (onboardingStep === 3) return skip + `
    <h2 id="onboarding-title">איפה ממשיכים?</h2>
    <label for="place-lesson">השיעור הבא שלי</label>
    <select class="secondary wide" id="place-lesson">${lessons.slice(2).map(l=>`<option value="${l.lessonNum}">${escape(l.title)}</option>`).join('')}</select>
    <p class="ob-lead">בשתי האפשרויות נסמן את כל השיעורים הקודמים כנצפים ונוסיף את המילים שלהם לתרגול. ההתקדמות הקיימת תישמר.</p>
    <button class="primary wide" data-action="place-start/test">בדיקת ידע · 8 שאלות</button>
    <button class="secondary wide" data-action="place-start/skip">ישר לשיעור</button>
    <button class="text-link" data-action="ob-first">חזרה</button>`
  if (onboardingStep === 0) return skip +
    '<div class="ob-art" aria-hidden="true">🌿</div>' +
    '<h2 id="onboarding-title">ברוכים הבאים לערבית מדוברת 🌿</h2>' +
    '<p class="ob-lead">לומדים צעד קטן בכל פעם, וכל צעד מרגיש כמו הצלחה.</p>' +
    '<ol class="ob-loop">' +
      '<li><span aria-hidden="true">▶️</span><div><b>צופים בסרטון קצר של מדרסה</b><small>כמה דקות, יחידה אחת בכל פעם</small></div></li>' +
      '<li><span aria-hidden="true">💬</span><div><b>מבינים בדיוק את המילים מהסרטון</b><small>רק מה שבאמת נלמד בו, בלי הפתעות</small></div></li>' +
      '<li><span aria-hidden="true">🎧</span><div><b>מתרגלים מיד עם הגייה לבנטינית</b><small>שומעים, כותבים וזוכרים</small></div></li>' +
    '</ol>' +
    onboardingDots() +
    '<button type="button" class="primary wide" data-action="ob-next">מתחילים מההתחלה</button><button class="secondary wide" data-action="place">כבר למדתי במדרסה</button>'
  if (onboardingStep === 1) return skip +
    '<div class="ob-art" aria-hidden="true">🗓️</div>' +
    '<h2 id="onboarding-title">סרטון אחד ביום · 5–10 דקות</h2>' +
    '<p class="ob-lead">גם כמה דקות של תרגול ביום עוזרות לזכור את מה שלמדתם.</p>' +
    '<p class="ob-question">איזה קצב מתאים לך?</p>' +
    '<div class="ob-paces" role="group" aria-label="בחירת קצב יומי">' +
      paceOptions.map(([id, emoji, name, detail]) => '<button type="button" class="ob-pace" data-action="ob-pace/' + id + '" aria-pressed="' + (onboardingPace===id) + '"><span aria-hidden="true">' + emoji + '</span><b>' + name + '</b><small>' + detail + '</small></button>').join('') +
    '</div>' +
    onboardingDots() +
    '<button type="button" class="primary wide" data-action="ob-next">המשך</button>' +
    '<button type="button" class="text-link ob-back" data-action="ob-back">חזרה</button>'
  return skip +
    '<div class="ob-art" aria-hidden="true">🎉</div>' +
    '<h2 id="onboarding-title">יאללה, מתחילים!</h2>' +
    '<p class="ob-lead">הסרטון הראשון מחכה לך. צעד אחד קטן, ואתה כבר בדרך.</p>' +
    onboardingDots() +
    '<button type="button" class="primary wide" data-action="ob-start">לסרטון הראשון 🌿</button>' +
    '<button type="button" class="ob-google" data-action="ob-google">שמירת ההתקדמות עם Google (לא חובה)</button>' +
    '<button type="button" class="text-link ob-back" data-action="ob-back">חזרה</button>'
}
function drawOnboarding() {
  onboarding.innerHTML = '<div class="ob-card">' + onboardingScreen() + '</div>'
  onboarding.querySelector('.primary')?.focus({ preventScroll: true })
}
function finishOnboarding() {
  try { localStorage.setItem(onboardingKey, 'done') } catch { /* still close */ }
  if (onboarding.open) onboarding.close()
}
function showOnboarding() {
  onboardingStep = 0
  drawOnboarding()
  if (!onboarding.open) onboarding.showModal()
}
function maybeShowOnboarding() {
  let seen = false
  try { seen = localStorage.getItem(onboardingKey) === 'done' } catch { seen = true }
  if (seen) return
  const returning = (state.watched || []).length > 0 || Object.keys(state.reviews || {}).length > 0
  if (returning) { try { localStorage.setItem(onboardingKey, 'done') } catch {} ; return }
  showOnboarding()
}
function choosePace(id) {
  onboardingPace = id
  try { localStorage.setItem(paceKey, id) } catch { /* optional */ }
  drawOnboarding()
}
onboarding.addEventListener('cancel', () => { try { localStorage.setItem(onboardingKey, 'done') } catch {} })

render()
maybeShowOnboarding()
sync.start()
if (window.isSecureContext && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js', { scope: './' }).catch(() => toast('לא ניתן להפעיל כרגע את המצב הלא מקוון'))
}
