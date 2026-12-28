// Public project settings only. Never include a secret or service-role key.
export const SUPABASE_URL = 'https://ysevyjdnkgarxelknpap.supabase.co'
export const SUPABASE_ANON_KEY = 'sb_publishable_08YTJJOxH2ap9rj7PyBdLg_Iqje9RdU'
export const isSupabaseConfigured = () => Boolean(SUPABASE_URL && SUPABASE_ANON_KEY)
