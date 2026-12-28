import { SUPABASE_URL, SUPABASE_ANON_KEY, isSupabaseConfigured } from './supabase-config.js'
import { cloudRows, mergeCloud, loadState } from './progress.js'

const keys = { profiles:'id', unit_progress:'unit_id', flashcard_progress:'item_id', daily_activity:'activity_date' }
const redirectTo = () => window.location.origin + window.location.pathname
const pendingKey = uid => 'madrasa_pending_v1_' + uid
const unwrap = ({data,error}) => {
  if (error) throw error
  return data
}
const same = (a,b) => b && Object.keys(a).every(k => k.endsWith('_at') && a[k] && b[k]
  ? Date.parse(a[k]) === Date.parse(b[k]) : a[k] === b[k])

export function authMessage(error) {
  const messages = {
    invalid_credentials:'כתובת הדוא״ל או הסיסמה שגויה.',
    email_not_confirmed:'כדי להתחבר צריך לאשר את כתובת הדוא״ל דרך הקישור שנשלח אליכם.',
    user_already_exists:'כבר יש חשבון בכתובת הזאת. אפשר להתחבר עם הסיסמה.',
    weak_password:'הסיסמה חלשה מדי. כדאי לשלב אותיות, מספרים ותווים מיוחדים.',
    email_address_invalid:'כתובת הדוא״ל אינה תקינה.',
    signup_disabled:'ההרשמה סגורה כרגע.',
    provider_disabled:'הכניסה דרך Google אינה זמינה כרגע.'
  }
  if (!navigator.onLine) return 'כדי להתחבר לחשבון צריך חיבור לאינטרנט.'
  if (error.status === 429) return 'היו יותר מדי ניסיונות. אפשר לנסות שוב בעוד כמה דקות.'
  return messages[error.code] || 'לא הצלחנו להשלים את הפעולה. כדאי לבדוק את החיבור ולנסות שוב.'
}

// Keep a snapshot of the last server rows. Only changes are uploaded between pulls.
export function createSync(state, persist, notify, refresh) {
  let client, loading, user, timer, running, generation = 0, pull = true, dirty = false
  let snapshot = {}
  let status = isSupabaseConfigured() ? 'guest' : 'unconfigured'
  const update = value => {
    status = !navigator.onLine ? 'offline' : value
    notify(status)
  }

  function sessionChanged(next) {
    if (next?.id === user?.id && (next?.id || null) === state.owner) {
      if (!next) update('guest')
      return
    }
    const previous = state.owner
    generation++
    user = next
    snapshot = {}
    pull = true
    clearTimeout(timer)
    // An anonymous session can join one account only. Never inherit another user's data.
    if (previous && previous !== next?.id) {
      if (dirty || running || status !== 'synced') {
        // Replay unsent progress only for the same account, even after session expiry.
        try { localStorage.setItem(pendingKey(previous),JSON.stringify(cloudRows(state,previous))) }
        catch { /* Local persistence may be blocked. Still allow sign-out. */ }
      }
      const {voice, script, speed, list, metric} = state
      Object.assign(state,loadState(),{voice, script, speed, list, metric})
    }
    state.owner = next?.id || null
    if (state.owner) {
      try {
        const pending = JSON.parse(localStorage.getItem(pendingKey(state.owner)))
        if (pending) mergeCloud(state,pending)
      } catch { /* A corrupt local snapshot must not block the server pull. */ }
    }
    dirty = false
    persist()
    update(next ? 'syncing' : 'guest')
    refresh(true)
    if (next) queue(true)
  }

  async function connect() {
    if (!navigator.onLine) return update('offline')
    if (!isSupabaseConfigured()) return update('unconfigured')
    if (!client) {
      loading ??= import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm')
        .then(({createClient}) => {
          client = createClient(SUPABASE_URL, SUPABASE_ANON_KEY)
          client.auth.onAuthStateChange((event,session) => {
            if (['SIGNED_IN','SIGNED_OUT','TOKEN_REFRESHED'].includes(event)) {
              setTimeout(()=>sessionChanged(session?.user),0)
            }
          })
        }).finally(()=>{ loading = null })
      await loading
    }
    const {session} = unwrap(await client.auth.getSession())
    sessionChanged(session?.user)
    return client
  }

  async function readTable(table, uid) {
    const rows = []
    const page = 500
    for (;;) {
      const batch = unwrap(await client.from(table).select('*')
        .eq(table==='profiles'?'id':'user_id',uid).order(keys[table]).range(rows.length, rows.length+page-1))
      rows.push(...batch)
      if (batch.length < page) return rows
    }
  }

  async function sync() {
    if (running || !user || !navigator.onLine) return
    const version = generation, uid = user.id
    running = true
    dirty = false
    update('syncing')
    try {
      if (pull) {
        pull = false
        const cloud = Object.fromEntries(await Promise.all(Object.keys(keys).map(async table =>
          [table,await readTable(table,uid)])))
        if (generation !== version) return
        mergeCloud(state,cloud)
        persist()
        refresh(false)
        for (const [table,rows] of Object.entries(cloud)) {
          snapshot[table] = new Map(rows.map(row=>[row[keys[table]],row]))
        }
      }
      const groups = cloudRows(state,uid)
      await Promise.all(Object.entries(groups).map(async ([table,rows])=>{
        const cache = snapshot[table]
        const key = keys[table]
        const changes = rows.filter(r=>!same(r,cache.get(r[key])))
        if (!changes.length) return
        const saved = unwrap(await client.from(table).upsert(changes, {
          onConflict:table==='profiles'?'id':'user_id,'+key
        }).select())
        if (generation !== version) return
        for (const row of saved) cache.set(row[key],row)
        if (changes.some(row=>!same(row,cache.get(row[key])))) {
          mergeCloud(state,{[table]:saved})
          persist()
          refresh(false)
        }
      }))
      if (generation === version) {
        try { localStorage.removeItem(pendingKey(uid)) } catch { /* Storage disabled. */ }
        update(dirty ? 'syncing' : 'synced')
      }
    } catch {
      if (generation === version) { pull = true; update('error') }
    } finally {
      running = false
      if (dirty && user) queue()
    }
  }

  function queue(reload = false) {
    if (!user) return
    pull ||= reload
    dirty = true
    clearTimeout(timer)
    if (!navigator.onLine) return update('offline')
    update('syncing')
    timer = setTimeout(sync, reload ? 0 : 1200)
  }

  async function start() {
    try {
      await connect()
      if (user) queue(true)
    } catch { update('error') }
  }

  async function auth(action,email,password) {
    const api = await connect()
    if (!api) throw new Error()
    if (action === 'google') {
      unwrap(await api.auth.signInWithOAuth({ provider:'google', options:{ redirectTo:redirectTo() } }))
      return
    }
    if (action === 'logout') {
      clearTimeout(timer)
      if (dirty && !running) await sync()
      unwrap(await api.auth.signOut({scope:'local'}))
      sessionChanged(null)
      return
    }
    const result = unwrap(action === 'signup'
      ? await api.auth.signUp({email,password,options:{emailRedirectTo:redirectTo()}})
      : await api.auth.signInWithPassword({email,password}))
    if (result.session) sessionChanged(result.session.user)
    else return 'בדקו את תיבת הדוא״ל. אם קיבלתם קישור לאישור ההרשמה, פתחו אותו כדי להתחבר.'
  }

  window.addEventListener('online',start)
  window.addEventListener('offline',()=>update('offline'))
  window.addEventListener('focus',()=>{ if (user && navigator.onLine) queue(true) })
  document.addEventListener('visibilitychange',()=>{
    if (document.hidden && dirty) { clearTimeout(timer); void sync() }
  })
  return {start,auth,queue,get status(){return status},get user(){return user}}
}
