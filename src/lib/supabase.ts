import { createClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database'

export type { Database, Json } from '@/types/database'

export type PublicTableName = keyof Database['public']['Tables']
export type TableRow<T extends PublicTableName> = Database['public']['Tables'][T]['Row']
export type TableInsert<T extends PublicTableName> = Database['public']['Tables'][T]['Insert']
export type TableUpdate<T extends PublicTableName> = Database['public']['Tables'][T]['Update']

export function createTypedSupabaseClient() {
  return createClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
  )
}

export const supabase = createTypedSupabaseClient()
