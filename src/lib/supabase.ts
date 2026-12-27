import { createClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";

export const SUPABASE_URL = "https://michjbnxsothojudgcxh.supabase.co";
export const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_gtPuBcUKjqDzhOubiwSt5g_l_HqCSTM";

export const BARBER_LOGIN_EMAIL = "benjamin.n@orange.fr";

let supabaseClient: ReturnType<typeof createClient<Database>> | null = null;

export function getSupabaseClient() {
  if (!supabaseClient) {
    supabaseClient = createClient<Database>(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);
  }
  return supabaseClient;
}
