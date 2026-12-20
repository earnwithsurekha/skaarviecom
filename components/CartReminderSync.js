'use client';
import { useEffect } from 'react';
import { useSelector } from 'react-redux';
export default function CartReminderSync() {
  const items = useSelector((state) => state.cart.items);
  useEffect(() => {
    const timer = setTimeout(async () => {
      const raw = localStorage.getItem('skaarviPrivacy'); const token = localStorage.getItem('token');
      if (!raw || !token) return;
      try {
        const preferences = JSON.parse(raw);
        if (!preferences.email && !preferences.whatsapp) return;
        const response = await fetch('/api/marketing/cart', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({ receiptToken: preferences.receiptToken, items: items.map((item) => ({ productId: item.productId, quantity: item.quantity })) }) });
        if (!response.ok) throw new Error('Reminder cart synchronization was not confirmed.');
      } catch (error) { console.warn('[Cart reminders] Optional synchronization failed:', error.name); }
    }, 1000);
    return () => clearTimeout(timer);
  }, [items]);
  return null;
}
