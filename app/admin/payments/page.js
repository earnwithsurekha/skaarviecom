'use client';
import { useEffect, useState } from 'react';
import api from '@/lib/api';
import toast from 'react-hot-toast';

export default function PaymentsPage() {
  const [data, setData] = useState(null),
    [offset, setOffset] = useState(0),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  async function load() {
    try {
      const response = await api.get(
        `/api/admin/payments?limit=20&offset=${offset}`,
      );
      setData(response.data.data);
      setError('');
    } catch (err) {
      setError(err.response?.data?.message || 'Unable to load payments');
    }
  }
  useEffect(() => {
    load();
  }, [offset]);
  async function action(row, path, body = {}) {
    if (path === 'refund') {
      const note = window.prompt(
        'Confirm the full refund of the recorded paid total. Reason (3–100 characters):',
      );
      if (!note) return;
      body = { note };
    }
    if (
      path === 'cod/confirm' &&
      !window.confirm('Confirm the full cash amount was actually collected?')
    )
      return;
    setBusy(true);
    try {
      await api.post(`/api/admin/payments/${row.id}/${path}`, body);
      toast.success('Payment record updated');
      await load();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Payment action failed');
    } finally {
      setBusy(false);
    }
  }
  async function exportCsv(gst = false) {
    setBusy(true);
    try {
      const response = await api.get(
        gst
          ? '/api/admin/payments/gst-invoices?export=csv'
          : '/api/admin/payments?export=csv',
        { responseType: 'blob' },
      );
      const url = URL.createObjectURL(response.data),
        link = document.createElement('a');
      link.href = url;
      link.download = gst
        ? 'gst-invoice-ledger.csv'
        : 'payment-reconciliation.csv';
      link.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      toast.error('Payment export failed');
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="space-y-5 p-4 sm:p-6">
      <h1 className="text-2xl font-bold">Payments & reconciliation</h1>
      <p className="text-sm">
        Only authoritative gateway verification confirms online payments. Full
        refunds require an approved cancellation or return. A submitted refund
        is not a completed refund.
      </p>
      {error && (
        <p role="alert" className="text-red-600">
          {error}
        </p>
      )}
      {data?.configuration?.enabled === false && (
        <p className="rounded bg-amber-50 p-3 text-amber-800">
          {data.configuration.message}. Gateway actions are unavailable until
          configured.
        </p>
      )}
      <div className="flex flex-wrap gap-3">
        <button
          disabled={busy}
          onClick={() => exportCsv()}
          className="min-h-11 rounded border px-4"
        >
          Export payment CSV (up to 10,000 rows)
        </button>
        <button
          disabled={busy}
          onClick={() => exportCsv(true)}
          className="min-h-11 rounded border px-4"
        >
          Export GST invoice ledger (includes charges)
        </button>
      </div>
      <div className="space-y-4">
        {data?.rows.map((row) => (
          <article key={row.id} className="space-y-2 rounded border p-4">
            <h2 className="break-all font-semibold">
              {row.order_number} - INR {Number(row.final_amount).toFixed(2)}
            </h2>
            <p>
              {row.payment_method} / {row.payment_status} / {row.order_status}
            </p>
            {row.payment_method === 'cashfree' && (
              <>
                <p>
                  Gateway: {row.gateway_status || 'Session not started'};
                  reconciliation: {row.reconciliation_status || 'unchecked'}
                </p>
                {row.error_code && (
                  <p className="text-red-600">{row.error_code}</p>
                )}
                {row.refund_id && (
                  <p className="break-all">
                    Refund {row.refund_id}: {row.refund_status}
                    {row.arn ? ` / ARN ${row.arn}` : ''}
                  </p>
                )}
                <div className="flex flex-wrap gap-2">
                  <button
                    disabled={
                      busy || !data.configuration.enabled || !row.gateway_status
                    }
                    onClick={() => action(row, 'reconcile')}
                    className="min-h-11 rounded border px-4"
                  >
                    Reconcile
                  </button>
                  {['cancelled', 'returned'].includes(row.order_status) &&
                    row.payment_status === 'paid' &&
                    !row.refund_id && (
                      <button
                        disabled={busy || !data.configuration.enabled}
                        onClick={() => action(row, 'refund')}
                        className="min-h-11 rounded bg-red-600 px-4 text-white"
                      >
                        Approve full refund
                      </button>
                    )}
                  {row.refund_id && (
                    <button
                      disabled={busy || !data.configuration.enabled}
                      onClick={() =>
                        action(
                          row,
                          row.refund_status === 'REQUESTED'
                            ? 'refund'
                            : 'refund/verify',
                        )
                      }
                      className="min-h-11 rounded border px-4"
                    >
                      Check / recover refund
                    </button>
                  )}
                </div>
              </>
            )}
            {row.payment_method === 'cod' &&
              row.order_status === 'delivered' &&
              row.payment_status !== 'paid' && (
                <button
                  disabled={busy}
                  onClick={() => action(row, 'cod/confirm')}
                  className="min-h-11 rounded border px-4"
                >
                  Confirm cash collected
                </button>
              )}
          </article>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button
          disabled={busy || offset === 0}
          onClick={() => setOffset(offset - 20)}
          className="min-h-11 rounded border px-4"
        >
          Previous
        </button>
        <span>
          {data
            ? `${Math.min(offset + 1, data.total)}–${Math.min(offset + 20, data.total)} of ${data.total}`
            : 'Loading...'}
        </span>
        <button
          disabled={busy || !data || offset + 20 >= data.total}
          onClick={() => setOffset(offset + 20)}
          className="min-h-11 rounded border px-4"
        >
          Next
        </button>
      </div>
    </div>
  );
}
