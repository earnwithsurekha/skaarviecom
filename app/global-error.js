'use client';
import { useEffect } from 'react';
export default function GlobalError({ error, reset }) {
  useEffect(() => {
    fetch('/api/public/client-errors', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: 'GLOBAL_RENDER_FAILED', digest: error?.digest }) })
      .then((response) => { if (!response.ok) throw new Error('Error reporting unavailable.'); })
      .catch((err) => console.warn('[Error monitoring] Global report failed:', err.name));
  }, [error?.digest]);
  return <html lang="en"><body><main style={{ padding: 32, fontFamily: 'sans-serif' }}><h1>Skaarvi Shop could not load</h1><p>Retry, or return to the homepage.</p>
    <button onClick={reset}>Try again</button> <a href="/">Home</a>
  </main></body></html>;
}
