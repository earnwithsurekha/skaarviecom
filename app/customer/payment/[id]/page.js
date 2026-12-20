'use client';
import { useEffect, useRef, useState } from 'react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { useDispatch, useSelector } from 'react-redux';
import Link from 'next/link';
import toast from 'react-hot-toast';
import { trackMarketing } from '@/lib/marketing';
import { clearCart } from '@/store/slices/cartSlice';
import { formatPrice } from '@/lib/cartUtils';
import {
  cartMatchesOrder,
  startCashfreeCheckout,
} from '@/lib/cashfreeCheckout';

export default function PaymentPage() {
  const { id } = useParams();
  const search = useSearchParams();
  const router = useRouter();
  const dispatch = useDispatch();
  const items = useSelector((state) => state.cart.items);
  const [data, setData] = useState(null),
    [invoices, setInvoices] = useState([]);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const started = useRef(false);
  useEffect(() => {
    if (data?.order.payment_status === 'paid')
      trackMarketing('Purchase', { orderId: id }).catch((err) => console.warn('[Marketing] Optional purchase measurement failed:', err.name));
  }, [data?.order.payment_status, id]);
  const request = async (path, method = 'GET') => {
    const token = localStorage.getItem('token');
    if (!token) {
      router.push('/login/customer');
      throw new Error('Sign in to view this payment');
    }
    const response = await fetch(`/api/payments/orders/${id}/${path}`, {
      method,
      headers: { Authorization: `Bearer ${token}` },
    });
    const body = await response.json();
    if (!response.ok) throw new Error(body.message || 'Unable to load payment');
    return body.data;
  };
  async function load(verify = false) {
    setBusy(true);
    setError('');
    try {
      const result = await request(
        verify ? 'verify' : 'status',
        verify ? 'POST' : 'GET',
      );
      setData(result);
      if (
        result.order.payment_status === 'paid' &&
        cartMatchesOrder(items, result.cartItems)
      ) {
        dispatch(clearCart());
        sessionStorage.removeItem('skaarvi-checkout-key');
      }
      setInvoices(await request('invoices'));
      return result;
    } catch (err) {
      setError(err.message);
      return null;
    } finally {
      setBusy(false);
    }
  }
  async function pay() {
    setBusy(true);
    setError('');
    try {
      await startCashfreeCheckout(await request('session', 'POST'));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    load(Boolean(search.get('order_id'))).then((result) => {
      if (
        result &&
        search.get('pay') === '1' &&
        !['paid', 'refunded'].includes(result.order.payment_status) &&
        result.order.order_status !== 'cancelled'
      )
        pay();
    });
  }, [id]);
  async function download(invoice) {
    setBusy(true);
    try {
      const response = await fetch(
        `/api/payments/orders/${id}/invoices/${invoice.id}`,
        {
          headers: { Authorization: `Bearer ${localStorage.getItem('token')}` },
        },
      );
      if (!response.ok)
        throw new Error(
          (await response.json()).message || 'Unable to download invoice',
        );
      const url = URL.createObjectURL(await response.blob()),
        link = document.createElement('a');
      link.href = url;
      link.download = `${invoice.invoice_number.replace(/\//g, '-')}.pdf`;
      link.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  }
  const canPay =
    data &&
    data.order.payment_method === 'cashfree' &&
    !['paid', 'refunded'].includes(data.order.payment_status) &&
    !['cancelled', 'returned'].includes(data.order.order_status);
  return (
    <main className="mx-auto max-w-2xl p-4 sm:p-8">
      <h1 className="text-2xl font-bold">Payment & confirmation</h1>
      <p className="my-3 text-sm text-gray-600">
        UPI intent/QR, cards and net banking are handled securely by Cashfree. A
        redirect is not payment confirmation.
      </p>
      {error && (
        <p role="alert" className="my-4 rounded bg-red-50 p-3 text-red-700">
          {error}
        </p>
      )}
      {!data && busy && <p>Checking payment...</p>}
      {data && (
        <section className="my-4 space-y-3 rounded-lg border p-4">
          <p className="break-all font-semibold">{data.order.order_number}</p>
          <p>Total: {formatPrice(data.order.final_amount)}</p>
          <p>
            Payment: <strong>{data.order.payment_status}</strong> / Order:{' '}
            {data.order.order_status}
          </p>
          {canPay && (
            <p>
              Your unpaid order is saved. Retry this order rather than placing
              another one. Stock is released only on cancellation or confirmed
              gateway expiry.
            </p>
          )}
          {data.gateway?.reconciliation_status === 'refund_required' && (
            <p className="text-amber-700">
              Payment was received after cancellation/return. Fulfillment
              remains blocked; contact support for an authorised refund.
            </p>
          )}
          {data.refund && (
            <div>
              <p>
                Refund: {data.refund.status} - {formatPrice(data.refund.amount)}
              </p>
              {data.refund.arn && (
                <p className="break-all">Bank reference: {data.refund.arn}</p>
              )}
              <button
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    setData(await request('refund/verify', 'POST'));
                  } catch (err) {
                    setError(err.message);
                  } finally {
                    setBusy(false);
                  }
                }}
                className="min-h-11 rounded border px-4"
              >
                Check refund
              </button>
            </div>
          )}
          <div className="flex flex-wrap gap-3">
            {canPay && (
              <button
                disabled={busy}
                onClick={pay}
                className="min-h-11 rounded bg-primary-600 px-4 text-white"
              >
                {busy ? 'Please wait...' : 'Pay / retry securely'}
              </button>
            )}
            {data.order.payment_method === 'cashfree' && (
              <button
                disabled={busy}
                onClick={() => load(true)}
                className="min-h-11 rounded border px-4"
              >
                Verify payment
              </button>
            )}
            <Link
              href={`/customer/orders/${id}`}
              className="min-h-11 rounded border px-4 py-3"
            >
              Order details / support
            </Link>
          </div>
          {invoices.map((invoice) => (
            <button
              key={invoice.id}
              disabled={busy}
              onClick={() => download(invoice)}
              className="block min-h-11 text-primary-600"
            >
              Download GST invoice {invoice.invoice_number}
            </button>
          ))}
        </section>
      )}
      {!data && !busy && (
        <button onClick={() => load()} className="min-h-11 rounded border px-4">
          Retry loading
        </button>
      )}
    </main>
  );
}
