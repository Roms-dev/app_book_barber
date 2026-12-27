import { createClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";

const SUPABASE_URL = "https://michjbnxsothojudgcxh.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_gtPuBcUKjqDzhOubiwSt5g_l_HqCSTM";

export const BARBER_LOGIN_EMAIL = "benjamin.n@orange.fr";

export function getSupabaseClient() {
  return createClient<Database>(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);
}
