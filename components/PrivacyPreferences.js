'use client';
import { useEffect, useState } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import Script from 'next/script';
import { trackMarketing } from '@/lib/marketing';
const empty = { analytics: false, advertising: false, email: false, whatsapp: false };
function prepareMeta() {
  if (window.fbq) return;
  const queue = function (...args) { if (queue.callMethod) queue.callMethod(...args); else queue.queue.push(args); };
  queue.queue = []; queue.loaded = true; queue.version = '2.0'; queue.push = queue;
  window.fbq = queue; window._fbq = queue;
}
export default function PrivacyPreferences() {
  const pathname = usePathname();
  const search = useSearchParams();
  const publicTracking = (pathname === '/' || /^\/(?:products|p|information)(?:\/|$)/.test(pathname)) && !search.toString();
  const [config, setConfig] = useState(null);
  const [preferences, setPreferences] = useState(empty);
  const [active, setActive] = useState(null);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    fetch('/api/marketing/config').then(async (response) => {
      if (!response.ok) throw new Error('Privacy preferences are temporarily unavailable.');
      const value = (await response.json()).data; setConfig(value);
      const raw = localStorage.getItem('skaarviPrivacy');
      let saved;
      if (raw) { try { saved = JSON.parse(raw); } catch { localStorage.removeItem('skaarviPrivacy'); } }
      if (saved && saved.privacyVersion === value.privacyVersion) {
        if (saved.analytics || saved.advertising || saved.email || saved.whatsapp) {
          const token = localStorage.getItem('token');
          const response = await fetch('/api/marketing/preferences', { method: 'POST', headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
            body: JSON.stringify({ receiptToken: saved.receiptToken }) });
          if (!response.ok) { setOpen(true); throw new Error('Renew your privacy preferences. Sign in to manage account messages.'); }
          saved = (await response.json()).data;
          localStorage.setItem('skaarviPrivacy', JSON.stringify(saved));
        }
        if (saved.advertising && value.pixelId) prepareMeta(); setPreferences(saved); setActive(saved);
      }
      else setOpen(Boolean(value.privacyVersion));
    }).catch((err) => setError(err.message));
  }, []);
  useEffect(() => {
    if (!publicTracking) {
      if (window.gtag) window.gtag('consent', 'update', { analytics_storage: 'denied', ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied' });
      if (window.fbq?.callMethod) window.fbq('consent', 'revoke');
      if (window.gtag || window.fbq?.callMethod) location.reload();
      return;
    }
    if (active?.analytics && window.gtag) window.gtag('event', 'page_view', { page_location: `${location.origin}${pathname}`, page_referrer: '' });
    if (active?.advertising && window.fbq?.callMethod) trackMarketing('PageView').catch((error) => console.warn('[Marketing] Optional page measurement failed:', error.name));
  }, [pathname, publicTracking]);
  async function save(choices) {
    setBusy(true); setError('');
    try {
      const token = localStorage.getItem('token');
      const response = await fetch('/api/marketing/consent', { method: 'POST', headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) }, body: JSON.stringify({ ...choices, receiptToken: active?.receiptToken }) });
      const body = await response.json();
      if (!response.ok) throw new Error(body.message || 'Unable to update consent.');
      localStorage.setItem('skaarviPrivacy', JSON.stringify(body.data));
      if (active?.analytics && !choices.analytics || active?.advertising && !choices.advertising) {
        for (const cookie of document.cookie.split(';')) {
          const name = cookie.trim().split('=')[0];
          if (/^(_ga|_fbp|_fbc)/.test(name)) {
            document.cookie = `${name}=; Max-Age=0; path=/`;
            const parts = location.hostname.split('.');
            for (let index = 0; index < Math.max(1, parts.length - 1); index++)
              document.cookie = `${name}=; Max-Age=0; path=/; domain=${parts.slice(index).join('.')}`;
          }
        }
        location.reload(); return;
      }
      if (body.data.advertising && config?.pixelId) prepareMeta();
      setPreferences(body.data); setActive(body.data); setOpen(false);
    } catch (err) { setError(err.message || 'Unable to update consent.'); }
    finally { setBusy(false); }
  }
  return <>
    {publicTracking && config?.ga4Id && active?.analytics && <Script id="consented-ga4" src={`https://www.googletagmanager.com/gtag/js?id=${config.ga4Id}`} onLoad={() => {
      window.dataLayer = window.dataLayer || []; window.gtag = function () { window.dataLayer.push(arguments); };
      window.gtag('js', new Date()); window.gtag('config', config.ga4Id, { send_page_view: false, page_referrer: '', allow_google_signals: false, allow_ad_personalization_signals: false });
      window.gtag('event', 'page_view', { page_location: `${location.origin}${pathname}`, page_referrer: '' });
    }} />}
    {publicTracking && config?.pixelId && active?.advertising && <Script id="consented-meta" src="https://connect.facebook.net/en_US/fbevents.js" onLoad={() => {
      window.fbq('set', 'autoConfig', false, config.pixelId);
      window.fbq('init', config.pixelId);
      trackMarketing('PageView').catch((error) => console.warn('[Marketing] Optional page measurement failed:', error.name));
    }} onError={() => setError('Optional advertising measurement could not load.')} />}
    <button className="fixed bottom-20 left-3 z-40 rounded-lg border bg-white px-3 py-2 text-xs text-gray-900 shadow" onClick={() => setOpen(true)}>Privacy preferences</button>
    {open && <section role="dialog" aria-modal="true" aria-label="Privacy preferences" className="fixed inset-x-3 bottom-16 z-50 mx-auto max-w-lg space-y-4 rounded-xl border bg-white p-5 text-gray-900 shadow-xl">
      <h2 className="font-semibold">Optional Cookies & Marketing</h2><p className="text-sm">Necessary shopping functionality stays available. Optional tracking and messages require your consent.</p>
      {!config?.privacyVersion && <p className="text-sm">Optional integrations await an approved privacy policy and configuration.</p>}
      {Object.keys(empty).map((key) => <label key={key} className="flex gap-3 text-sm"><input type="checkbox" disabled={!config?.privacyVersion} checked={Boolean(preferences[key])} onChange={(event) => setPreferences({ ...preferences, [key]: event.target.checked })} />{({ analytics: 'Analytics cookies (GA4)', advertising: 'Advertising cookies and Meta conversions', email: 'Marketing email / abandoned cart reminders', whatsapp: 'WhatsApp order updates and marketing to my registered phone' })[key]}</label>)}
      <p className="text-xs">Email and WhatsApp preferences require a signed-in, email-verified account.</p>
      <Link className="text-sm underline" href="/information/privacy-policy">Privacy Policy</Link>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      <div className="flex flex-wrap gap-2"><button disabled={busy} className="rounded border p-2" onClick={() => save(empty)}>Reject optional</button><button disabled={busy} className="rounded bg-primary-600 p-2 text-white" onClick={() => save(preferences)}>Save choices</button><button className="rounded border p-2" onClick={() => setOpen(false)}>Close</button></div>
    </section>}
  </>;
}
