// Public browser configuration only. Never place a service-role key here.
export const CLOUD_CONFIG = Object.freeze({
  supabaseUrl: 'https://ivnuzxbbpizwrzxrkial.supabase.co',
  supabasePublishableKey: 'sb_publishable_SIeRfXB8bEOCf3YaetY1iw_0IkHofH3'
});

export function isCloudConfigured() {
  return /^https:\/\/[^/]+\.supabase\.co$/.test(CLOUD_CONFIG.supabaseUrl)
    && typeof CLOUD_CONFIG.supabasePublishableKey === 'string'
    && CLOUD_CONFIG.supabasePublishableKey.length > 20;
}
