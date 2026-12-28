import course from './data/curriculum.js'
import { icon, illustration } from './art.js'
import { normalize, checkAnswer, schedule, unitNumber, material, shuffle, drill } from './study.js'

const { lessons, studentName } = course
const videos = lessons.flatMap(l => l.videos)
const items = lessons.flatMap(l => l.items)
const byId = Object.fromEntries(items.map(i => [i.id, i]))
const initial = lessons[1].videos.find(v => unitNumber(v) === 6)
const key = 'madrasa_pwa_state_v1'
const state = {
  watched: videos.slice(0, initial.num - 1).map(v => v.id), last: initial.id,
  reviews: {}, speed: 1, script: true, list: false, metric: 'watch'
}
let storageError = false
try {
  const saved = JSON.parse(localStorage.getItem(key))
  if (saved && Array.isArray(saved.watched) && saved.reviews) Object.assign(state, saved)
} catch { storageError = true }

const $ = selector => document.querySelector(selector)
const main = $('#main')
const dialog = $('#settings')
const escape = text => String(text).replaceAll('&', '&amp;').replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;').replaceAll('"', '&quot;')
const percent = (n, total) => Math.round(n / total * 100)
const watched = v => state.watched.includes(v.id)
const current = () => videos.find(v => v.id === state.last) || initial
const countDone = l => l.videos.filter(watched).length
const mastery = l => percent(l.items.filter(i => state.reviews[i.id]?.rating >= 2).length, l.items.length)
const due = () => items.filter(i => state.reviews[i.id]?.due <= Date.now())
  .sort((a, b) => state.reviews[a.id].due - state.reviews[b.id].due)
const dueLabel = () => due().length === 1 ? 'כרטיסייה אחת' : due().length+' כרטיסיות'
const name = l => l.title.split(' — ')[0]
const subject = l => l.title.split(' — ')[1] || 'היכרות עם השפה הערבית'
const meter = p => `<div class="meter"><div style="width:${p}%"></div></div>`
const link = (href, text, cls = 'primary') => `<a class="${cls}" href="#${href}">${text}</a>`
const btn = (action, text, cls = 'primary', label = '') =>
  `<button type="button" data-action="${action}" class="${cls}" ${label ? `aria-label="${escape(label)}"` : ''}>${text}</button>`
const audio = i => btn('say/'+i.id, icon('speaker'), 'round hear', 'השמעת '+i.hebrew)
const back = (href, label) => link(href, icon('back',18)+label, 'back')
const unitUrl = v => 'unit/' + v.num
let session, route, toastTimer, voiceError = false, activeSpeech
const synth = window.speechSynthesis

function save() {
  try { localStorage.setItem(key, JSON.stringify(state)) }
  catch { storageError = true; alerts() }
}

function toast(message) {
  $('#toast').textContent = message
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => $('#toast').textContent = '', 3300)
}

function voice() {
  const voices = synth?.getVoices().filter(v => /^ar([-_]|$)/i.test(v.lang)) || []
  const locale = v => v.lang.replace('_','-').toLowerCase()
  const available = navigator.onLine ? voices : voices.filter(v => v.localService)
  for (const lang of ['ar-jo','ar-lb','ar-eg','ar-sa']) {
    const best = available.find(v => locale(v) === lang)
    if (best) return best
  }
  return available[0]
}

function alerts() {
  const messages = []
  if (!navigator.onLine) messages.push('אין חיבור לאינטרנט. אפשר להמשיך לתרגל, והסרטונים יחזרו עם החיבור.')
  if (storageError) messages.push('השמירה בדפדפן חסומה. ההתקדמות עלולה להימחק בסגירה.')
  $('#alerts').innerHTML = messages.map(m => `<div class="notice">${m}</div>`).join('')
  const warning = voiceError || !voice() || !window.SpeechSynthesisUtterance
  document.querySelectorAll('.voice-alert').forEach(el => {
    el.hidden = !warning
    el.textContent = warning ? 'ב־iPhone או ב־Mac הורד קול ערבי בהגדרות › נגישות › קריאה ודיבור › קולות.' : ''
  })
}

function stopSpeaking() {
  activeSpeech = null
  synth?.cancel()
  document.querySelectorAll('.speaking').forEach(el => el.classList.remove('speaking'))
}

function speak(id, button) {
  stopSpeaking()
  const selected = voice()
  function failed() {
    voiceError = true
    alerts()
    toast('להשמעה, יש להפעיל קול בערבית בהגדרות הנגישות › קריאה ודיבור › קולות')
  }
  if (!selected || !window.SpeechSynthesisUtterance) return failed()
  const speech = new SpeechSynthesisUtterance(byId[id].arabic)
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
  synth.speak(speech)
}

function speed() {
  return `<div class="seg speed" role="group" aria-label="מהירות הגייה">
    ${[1,0.72].map(rate => `<button data-action="speed/${rate}" aria-pressed="${rate === state.speed}">${rate === 1 ? 'רגיל' : 'איטי'} <bdi dir="ltr">${rate.toFixed(rate===1?1:2)}×</bdi></button>`).join('')}
  </div>`
}
const warning = '<div class="notice voice-alert" hidden></div>'
function settings() {
  dialog.innerHTML = `<div class="row"><h2 id="settings-title">הגדרות למידה</h2>${btn('close', icon('close'), 'round', 'סגירה')}</div>
    <p>הלמידה של ${studentName} • מדרסה 2.0</p>
    <h3>מהירות הגייה</h3>${speed()}${warning}
    <label class="check"><input type="checkbox" id="script" ${state.script?'checked':''}> הצגת כתב ערבי לצד התעתיק העברי</label>
    <h3>איך נמדדת השליטה בחומר?</h3>
    <p>אחוז המילים והביטויים שענית עליהם נכון או דירגת כטוב או קל בתרגול האחרון שלהם. פריט ששכחת יחזור לתרגול אחרי עשר דקות.</p>
    <p>ההתקדמות נשמרת בדפדפן הזה במכשיר הזה.</p>
    ${btn('close','סיום','primary wide')}`
  alerts()
  dialog.showModal()
}

function header(active) {
  const tabs = [['home','home','בית'],['lessons','lessons','שיעורים'],['quiz','pen','מבחן כתיבה'],['cards','cards','כרטיסיות'],['audio','audio','הגייה']]
  $('#header').innerHTML = `<div class="shell top">
    <a class="brand" href="#home"><img src="./icons/mark.svg" alt="" width="42" height="42">מדרסה</a>
    <nav aria-label="ניווט ראשי">${tabs.map(([url, glyph, title]) =>
      `<a href="#${url}" ${url===active?'aria-current="page"':''}>${icon(glyph)}${title}</a>`).join('')}</nav>
    <div class="tools">${btn('settings',icon('settings'),'round','הגדרות למידה')}
    <span class="avatar" aria-label="${studentName}">${studentName[0]}</span></div></div>`
}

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
        here ? '<small class="here">בלמידה</small>' : ''
      return `<a class="panel lesson ${here?'current':''}" href="#lesson/${n}">
        <div class="lesson-top"><div><div class="title"><h3>${name(l)}</h3>${badge}</div>
        <p>${escape(subject(l))}</p></div>${illustration(n)}</div>
        <div class="progress"><div class="row"><span>${icon('video',17)}${skill ? total : done+' מתוך '+total} יחידות</span>
          <b>${p}%${skill ? ' שליטה':''}</b></div>${meter(p)}</div>
      </a>`
    }).join('')}</div>`
}

function dashboard() {
  const v = current(), done = videos.filter(watched).length, p = percent(done,videos.length)
  return `<section class="hero">
    <div class="welcome"><h1>אהלן, ${studentName}!<svg width="32" height="33" viewBox="0 0 32 33" aria-hidden="true"><path stroke="#eba43e" stroke-width="4.5" stroke-linecap="round" d="M24 12 21 3M15 19 4 11M13 28 4 29"/></svg></h1>
    <p>${name(lessons[v.lessonNum])} <i></i> יחידה ${unitNumber(v)} <span></span> ${escape(subject(lessons[v.lessonNum]))}</p>
    ${link(unitUrl(v),icon('play',18)+'המשך מאיפה שעצרת')}</div>
    </section>
    <div class="stats">
      <a href="#lessons" class="panel stat"><div class="ring" style="--p:${p}%"><b>${p}%</b></div>
      <div><h3>התקדמות בקורס</h3><p>${done} מתוך ${videos.length} יחידות</p></div>${icon('left',18)}</a>
      <a href="#cards/due" class="panel stat"><div class="bubble amber">${icon('review',29)}</div>
      <div><h3>חזרות להיום</h3><p id="due">${dueLabel()}</p></div>${icon('left',18)}</a>
      <a href="#audio" class="panel stat"><div class="bubble mint">${icon('lessons',28)}</div>
      <div><h3>אוצר מילים</h3><p>${items.length} מילים וביטויים</p></div>${icon('left',18)}</a>
    </div><section id="map">${map()}</section>`
}

function watchButton(v) {
  const done = watched(v)
  return `<button type="button" aria-pressed="${done}" aria-label="סימון ${v.unitLabel} כנצפתה" data-action="watch/${v.num}" class="watch">${icon('check',19)}</button>`
}

function lesson(l) {
  return `${back('lessons','מפת הקורס')}
    <section class="panel lesson-head"><div class="row"><h1>${escape(l.title)}</h1>${illustration(l.lessonNum)}</div>
      <p>${escape(l.subtitle)}</p>
      <div class="actions">${link('quiz/'+l.lessonNum,icon('pen')+'מבחן כתיבה')}${link('cards/'+l.lessonNum,icon('cards')+'כרטיסיות','secondary')}${link('audio/'+l.lessonNum,icon('audio')+'הגייה','secondary')}</div>
    </section>
    <div class="row section-title"><h2>יחידות השיעור</h2><span>${countDone(l)} מתוך ${l.videos.length} נצפו • ${mastery(l)}% שליטה</span></div>
    <p class="hint">לחיצה על העיגול מסמנת יחידה כנצפתה או מבטלת את הסימון.</p>
    <div class="panel units">${l.videos.map(v => `<div class="unit-row ${v === current()?'active':''}">
      ${watchButton(v)}<a href="#${unitUrl(v)}">${v.unitLabel.split(' - ').slice(1).join(' — ')}${v===current()?'<small class="here">כאן עצרת</small>':''}${icon('play',17)}</a>
    </div>`).join('')}</div>`
}

function player(v) {
  return navigator.onLine ?
    `<iframe allow="accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture; fullscreen" allowfullscreen referrerpolicy="strict-origin-when-cross-origin" title="${v.title}" src="https://www.youtube-nocookie.com/embed/${v.id}?rel=0"></iframe>` :
    '<p>יש להתחבר לאינטרנט לצפייה בסרטון</p>'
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
  return `${back('lesson/'+l.lessonNum, 'כל היחידות של '+name(l))}
    <div class="row video-title"><h1>${v.unitLabel.replaceAll(' - ',' · ')}</h1>
    <a class="text-link" href="https://www.youtube.com/watch?v=${v.id}" target="_blank" rel="noopener">פתח ביוטיוב ${icon('external',17)}</a></div>
    <div id="player">${player(v)}</div>
    <div class="row video-actions"><div>${watchButton(v)}${watched(v)?'נצפתה':'סמן כנצפתה'}</div>
      <div>${prev?link(unitUrl(prev),'הקודמת','text-link'):''}${next?link(unitUrl(next),'ליחידה הבאה '+icon('arrow',17),'text-link'):link('home','לבית','text-link')}</div></div>
    ${link('drill/'+v.num,icon('pen')+'תרגל עכשיו את היחידה','primary wide')}
    <div class="row section-title"><h2>${pool===l.items?'אוצר מילים מהשיעור':'מילים וביטויים ביחידה'}</h2>${speed()}</div>
    ${warning}<div class="panel">${words(pool)}</div>`
}

function filter(mode, selected) {
  const options = [['all','כל השיעורים'], ...lessons.map(l => [String(l.lessonNum), name(l)])]
  if (selected==='due') options.unshift(['due','חזרות להיום'])
  return `<label class="filter"><select id="deck" aria-label="בחירת שיעור" data-mode="${mode}">
  ${options.map(([id,label]) => `<option value="${id}" ${selected===id?'selected':''}>${label}</option>`).join('')}</select>${icon('down',17)}</label>`
}

function poolFor(id) {
  return id==='due' ? due() : lessons[id]?.items || items
}

function audioPage(deck) {
  return `<h1>השמעת הגייה</h1>
    <p>בחר מילה או ביטוי ולחץ על הרמקול כדי לשמוע את ההגייה בערבית.</p>
    <div class="row filters">${filter('audio',deck)}${speed()}</div>
    <label class="search">${icon('search')}<input type="search" id="search" autocomplete="off" placeholder="חיפוש בעברית, בתעתיק או בערבית" aria-label="חיפוש באוצר המילים"></label>
    ${warning}<div class="panel" id="words">${words(poolFor(deck))}</div>`
}

function start(mode, deck) {
  const short = mode === 'drill', cards = mode === 'cards'
  const video = short && videos[Number(deck)-1]
  const pool = short ? drill(lessons[video.lessonNum],video) :
    deck === 'due' ? due() : shuffle(poolFor(deck))
  session = { mode, deck, video, queue: cards || short ? pool : pool.slice(0,10),
    pos: 0, hits: 0, result: '', typed: '', flipped: false, choices: null }
}

function practice() {
  const { mode, deck, video, queue, pos, hits } = session
  const cards = mode === 'cards'
  const title = video ? 'תרגול מיידי' : cards ? 'כרטיסיות וחזרות' : 'מבחן כתיבה באותיות עבריות'
  const top = video ? back(unitUrl(video),video.unitLabel) :
    `<div class="row filters">${filter(mode,deck)}
      ${cards ? link(deck==='due'?'cards':'cards/due',icon('review',19)+(deck==='due'?'לכל הכרטיסיות':`חזרות להיום (${due().length})`),'secondary') : ''}</div>`
  let body
  if (!queue.length) {
    body = `<section class="panel empty">${illustration(1)}<h2>אין חזרות להיום</h2><p>אחרי תרגול בכתיבה או בכרטיסיות, המילים יופיעו כאן במועד החזרה שלהן.</p>${link('cards','תרגול כרטיסיות')}</section>`
  } else if (pos === queue.length) {
    body = `<section class="panel empty">${illustration(8)}<h2>כל הכבוד, ${studentName}!</h2>
      <p>${cards ? `דירגת ${pos} כרטיסיות. מועדי החזרות עודכנו.` : `ענית נכון על ${hits} מתוך ${pos} שאלות.`}</p>
      <div class="actions">${btn('restart',deck==='due'?'בדיקת חזרות נוספות':'תרגול נוסף')}
      ${video ? link(unitUrl(video),'חזרה ליחידה','secondary') : link('home','חזרה לבית','secondary')}</div></section>`
  } else {
    body = `<div class="row counter"><b>${deck==='due'?'חזרות להיום':cards?'כרטיסייה':'שאלה'} ${pos+1} מתוך ${queue.length}</b>
      ${speed()}</div>${meter(percent(pos,queue.length))}
      ${cards ? flashcard(queue[pos]) : question(queue[pos])}`
  }
  return `<h1>${title}</h1>${top}${body}`
}

function question(i) {
  const { result, typed, pos, queue, video } = session
  const message = { right:'נכון מאוד!', near:'כמעט! שים לב לכתיב המדויק', wrong:'התשובה הנכונה' }
  let prompt = i.hebrew, instruction = 'איך אומרים בערבית מדוברת?'
  let controls = `<form id="quiz"><input id="typed" type="text" lang="he" dir="rtl" placeholder="כתוב באותיות עבריות" autocapitalize="off" autocomplete="off" autocorrect="off" spellcheck="false" required maxlength="150" aria-label="תשובה באותיות עבריות" ${result?'readonly':''} value="${escape(typed)}">
    ${!result ? '<button class="primary wide">בדיקת תשובה</button>'+btn('skip','לא יודע','text-link') : ''}</form>`
  if (video && queue.indexOf(i) < pos && !(pos===3 && queue.every(item => item===i))) {
    const reverse = pos % 2 === 1
    const field = reverse ? 'hebrew' : 'translit'
    if (reverse) {
      prompt = i.translit
      instruction = 'מה המשמעות בעברית?'
    }
    if (!session.choices) {
      const others = shuffle(lessons[video.lessonNum].items.filter(item =>
        item.hebrew !== i.hebrew && item.translit !== i.translit))
      session.choices = shuffle([i,...others.slice(0,3)])
    }
    controls = result ? `<p class="choice-result">התשובה שלך — ${escape(typed)}</p>` :
      `<div class="choices">${session.choices.map(item =>
        btn('choose/'+item.id,escape(item[field]),'secondary')).join('')}</div>`
  }
  return `<section class="panel question">
    <p>${instruction}</p><h2>${escape(prompt)}</h2>${controls}
    ${result ? `<div class="feedback ${result}" role="status"><b>${message[result]}</b>
      <div>${prompt===i.translit ? escape(i.hebrew) : ''}${answer(i)}${audio(i)}</div></div>${warning}
      ${btn('next',(pos+1===queue.length?'לסיכום':'לשאלה הבאה')+icon('arrow',18),'primary wide')}` : ''}
  </section>`
}

const labels = ['לא זכרתי','קשה','טוב','קל']
function flashcard(i) {
  const interval = r => {
    const { days } = schedule(state.reviews[i.id],r)
    return !days?'10 דקות':days===1?'יום':days===2?'יומיים':days+' ימים'
  }
  return session.flipped ?
    `<div class="panel flash flipped">${btn('flip',escape(i.hebrew)+icon('flip',18),'text-link')}
      ${answer(i)}${audio(i)}</div>${warning}
    <h3 class="rating-title">איך היה להיזכר?</h3><div class="ratings">
      ${labels.map((label,r) => btn('rate/'+r,`${label}<span>${interval(r)}</span>`,'secondary')).join('')}</div>` :
    btn('flip',`<span>איך אומרים בערבית?</span><strong>${escape(i.hebrew)}</strong>
      <span class="text-link">${icon('flip')}הפוך כרטיסייה</span>`,'panel flash')
}

function record(rating) {
  const { queue,pos } = session
  const id = queue[pos].id
  state.reviews[id] = schedule(state.reviews[id], rating)
  save()
}

function advance() {
  session.pos++
  session.result = session.typed = ''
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
  record(session.result==='right'?2:0)
  drawPractice()
  $('[data-action="next"]').focus()
}

function toggleWatched(v, el) {
  if (watched(v)) state.watched = state.watched.filter(id => id !== v.id)
  else {
    state.watched.push(v.id)
    if (v===current()) {
      const next = videos.slice(v.num).find(video => !watched(video)) || videos.find(video => !watched(video))
      if (next) state.last = next.id
    }
  }
  save()
  if (route==='unit') {
    el.setAttribute('aria-pressed',watched(v))
    el.nextSibling.textContent = watched(v)?'נצפתה':'סמן כנצפתה'
  } else {
    main.innerHTML = lesson(lessons[v.lessonNum])
    $(`[data-action="watch/${v.num}"]`).focus({preventScroll:true})
  }
}

function render() {
  const [page,id] = location.hash.slice(1).split('/')
  const deck = /^[0-8]$/.test(id) || (page==='cards' && id==='due') ? id : 'all'
  const video = videos[Number(id)-1]
  route = page || 'home'
  stopSpeaking()
  session = null
  main.className = 'shell'
  if (route==='lesson' && /^[0-8]$/.test(id)) {
    main.classList.add('narrow')
    main.innerHTML = lesson(lessons[id])
  } else if (route==='unit' && video) {
    state.last = video.id
    save()
    main.classList.add('narrow')
    main.innerHTML = unit(video)
  } else if (['quiz','cards'].includes(route) || (route==='drill' && video)) {
    main.classList.add('study')
    start(route,route==='drill'?id:deck)
    main.innerHTML = practice()
  } else if (route==='audio') {
    main.classList.add('narrow')
    main.innerHTML = audioPage(deck)
  } else if (route==='lessons') {
    main.innerHTML = `<h1>ערבית מדוברת למתחילים</h1><section id="map">${map()}</section>`
  } else {
    route = 'home'
    main.innerHTML = dashboard()
  }
  header(['unit','lesson','drill'].includes(route)?'lessons':route)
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
    case 'settings': settings(); break
    case 'close': dialog.close(); break
    case 'watch': toggleWatched(videos[Number(id)-1],el); break
    case 'list':
    case 'grid':
      state.list = action==='list'
      save()
      $('#map').innerHTML = map()
      break
    case 'speed':
      state.speed = Number(id)
      save()
      document.querySelectorAll('.speed button').forEach(b => b.setAttribute('aria-pressed',b.dataset.action===el.dataset.action))
      break
    case 'say': speak(id,el); break
    case 'choose': submit(el.textContent,id); break
    case 'skip': submit(''); break
    case 'next': advance(); break
    case 'restart': render(); break
    case 'flip': session.flipped = !session.flipped; drawPractice(); break
    case 'rate':
      if (session.flipped) { record(Number(id)); advance() }
      break
  }
})

document.addEventListener('change', event => {
  const { id, value, checked, dataset } = event.target
  if (id==='deck') location.hash = dataset.mode + '/' + value
  if (id==='metric') { state.metric = value; save(); $('#map').innerHTML = map() }
  if (id==='script') {
    state.script = checked
    save()
    if (session && (session.flipped || session.result)) drawPractice()
    if (route==='unit') {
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
  const pool = poolFor($('#deck').value)
  $('#words').innerHTML = words(pool.filter(i =>
    [i.hebrew, i.translit, i.arabic, i.plain, ...i.accepted].some(t => normalize(t).includes(term))))
})

document.addEventListener('submit', event => {
  event.preventDefault()
  if (session.result) return advance()
  const field = $('#typed')
  if (!/[א-ת]/.test(field.value) || /[^א-ת\p{M}\p{P}\s]/u.test(field.value)) {
    field.setCustomValidity('יש לכתוב את התשובה באותיות עבריות')
    field.reportValidity()
  } else submit(field.value)
})

synth?.addEventListener('voiceschanged', () => { voiceError = false; alerts() })
function network() {
  alerts()
  if ($('#player')) $('#player').innerHTML = player(videos[Number(location.hash.split('/')[1])-1])
}
window.addEventListener('online',network)
window.addEventListener('offline',network)
window.addEventListener('hashchange',render)
function refreshDue() {
  if ($('#due')) $('#due').textContent = dueLabel()
  if (session?.deck==='due' && !session.queue.length && due().length) render()
}
window.addEventListener('focus',refreshDue)
setInterval(refreshDue,30000)
render()
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js', { scope: './' }).catch(() => toast('לא ניתן להפעיל כרגע את המצב הלא מקוון'))
}
