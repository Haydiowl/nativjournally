/**
 * App-facing facade for the trading vocabulary.
 *
 * The single source of truth lives in the deployable shared Edge Function
 * module at `supabase/functions/_shared/tradingVocabulary.ts`. Re-exporting it
 * keeps the application API unchanged while allowing both Edge Functions to
 * import the same logic with a valid relative path.
 */
export * from '../../supabase/functions/_shared/tradingVocabulary.ts'
