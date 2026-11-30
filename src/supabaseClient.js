import { createClient } from '@supabase/supabase-js'

// On lit les informations du fichier .env.local
const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_KEY

// On crée la connexion, qu'on pourra réutiliser partout dans l'application
export const supabase = createClient(url, key)