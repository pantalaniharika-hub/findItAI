/** Supported lost & found item categories across forms, validation, and AI matching. */
export const ITEM_CATEGORIES = [
  'Electronics',
  'ID Cards',
  'Wallets',
  'Bags',
  'Books',
  'Keys',
  'Accessories',
  'Clothing',
  'Other',
];

/**
 * Reads public Supabase settings safe for both browser and Node.js server code.
 * Checks whether real credentials (not template placeholders) are configured.
 */
export function getPublicSupabaseEnv() {
  const url = (process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL || '').trim();
  const anonKey = (
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    process.env.SUPABASE_ANON_KEY ||
    ''
  ).trim();

  const configured =
    Boolean(url) &&
    Boolean(anonKey) &&
    !url.includes('your-project-id') &&
    !anonKey.includes('your-supabase-');

  return { url, anonKey, configured };
}

/**
 * Reads server-only Node.js secrets and API keys (never import or use secrets in browser code).
 */
export function getServerEnv() {
  const { url, anonKey } = getPublicSupabaseEnv();
  return {
    supabaseUrl: url,
    supabaseAnonKey: anonKey,
    supabaseServiceRoleKey: (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim(),
    geminiApiKey: (process.env.GEMINI_API_KEY || '').trim(),
    geminiModel: (process.env.GEMINI_MODEL || 'gemini-2.5-flash').trim(),
    geminiEmbeddingModel: (process.env.GEMINI_EMBEDDING_MODEL || 'gemini-embedding-001').trim(),
    resendApiKey: (process.env.RESEND_API_KEY || '').trim(),
    resendFromEmail: (process.env.RESEND_FROM_EMAIL || 'FindIt AI <onboarding@resend.dev>').trim(),
    appUrl: (process.env.APP_URL || process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000').trim(),
  };
}

/**
 * Reports which backend integrations (Supabase, Gemini, Resend) are configured in this environment.
 */
export function getIntegrationReadiness() {
  const pub = getPublicSupabaseEnv();
  const srv = getServerEnv();
  return {
    supabaseClient: pub.configured,
    supabaseAdmin: pub.configured && Boolean(srv.supabaseServiceRoleKey),
    gemini: Boolean(srv.geminiApiKey),
    resend: Boolean(srv.resendApiKey),
    geminiModel: srv.geminiModel,
    geminiEmbeddingModel: srv.geminiEmbeddingModel,
  };
}
