import { supabase } from '@/src/lib/supabase';

export type ConfigKey = 'global' | 'web' | 'app' | 'tv';
export type ProviderConfig = { order: string[]; disabled: string[] };
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type ConfigValue = Record<string, any>;
export type AllConfig = Record<ConfigKey, ConfigValue>;

const EMPTY: AllConfig = { global: {}, web: {}, app: {}, tv: {} };

/** Reads the three settings rows. Returns `missing: true` when migration 005 has not been run. */
export async function loadConfig(): Promise<{ config: AllConfig; missing: boolean }> {
  const { data, error } = await supabase.from('app_config').select('key,value');
  if (error) return { config: EMPTY, missing: true };
  const config: AllConfig = { global: {}, web: {}, app: {}, tv: {} };
  for (const row of data ?? []) {
    if (row.key === 'global' || row.key === 'web' || row.key === 'app' || row.key === 'tv') config[row.key as ConfigKey] = (row.value ?? {}) as ConfigValue;
  }
  return { config, missing: false };
}

/** Shallow-merges `patch` into the current row, so saving one setting never wipes another. */
export async function saveConfig(key: ConfigKey, patch: ConfigValue): Promise<string | null> {
  const { data, error: readError } = await supabase.from('app_config').select('value').eq('key', key).maybeSingle();
  if (readError) return readError.message;
  const next = { ...((data?.value as ConfigValue) ?? {}), ...patch };
  const { error } = await supabase.from('app_config').upsert({ key, value: next });
  return error ? error.message : null;
}

export const providersOf = (v: ConfigValue): ProviderConfig => ({
  order: Array.isArray(v.providers?.order) ? v.providers.order.filter((x: unknown) => typeof x === 'string') : [],
  disabled: Array.isArray(v.providers?.disabled) ? v.providers.disabled.filter((x: unknown) => typeof x === 'string') : [],
});
