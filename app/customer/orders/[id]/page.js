'use client';

import { useEffect, useState } from 'react';
import { useRouter, useParams } from 'next/navigation';
import Link from 'next/link';
import {
  ArrowLeft,
  Package,
  MapPin,
  CreditCard,
  Clock,
  CheckCircle,
  XCircle,
  Truck,
  Phone,
  Mail,
  Calendar,
  FileText
} from 'lucide-react';
import { formatPrice } from '@/lib/cartUtils';
import { canCancelOrder, canReturnOrder } from '@/lib/orderUtils';
import CancelOrderModal from '@/components/customer/CancelOrderModal';
import ReturnOrderModal from '@/components/customer/ReturnOrderModal';
import toast from 'react-hot-toast';
import ShipmentTracking from '@/components/ShipmentTracking';

export default function OrderDetailPage() {
  const router = useRouter();
  const params = useParams();
  const orderId = params.id;

  const [order, setOrder] = useState(null);
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showCancelModal, setShowCancelModal] = useState(false);
  const [showReturnModal, setShowReturnModal] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);
  const [history, setHistory] = useState([]);
  const [replacement, setReplacement] = useState(null);
  const [replacementReason, setReplacementReason] = useState('');
  const [showReplacement, setShowReplacement] = useState(false);
  const [invoiceLoading, setInvoiceLoading] = useState(false);

  useEffect(() => {
    if (orderId) {
      fetchOrderDetails();
    }
  }, [orderId]);

  const fetchOrderDetails = async () => {
    try {
      const token = localStorage.getItem('token');
      
      const response = await fetch(`/api/customer/orders/${orderId}`, {
        headers: {
          'Authorization': `Bearer ${token}`,
        },
      });

      const data = await response.json();

      if (response.ok && data.data) {
        setOrder(data.data.order);
        setItems(data.data.items || []);
        setHistory(data.data.history || []);
        setReplacement(data.data.replacement);
      } else {
        toast.error(data.message || 'Failed to fetch order details');
        router.push('/customer/orders');
      }
    } catch (error) {
      console.error('Error fetching order details:', error);
      toast.error('Failed to fetch order details');
      router.push('/customer/orders');
    } finally {
      setLoading(false);
    }
  };

  const handleCancelOrder = async (reason) => {
    setActionLoading(true);
    try {
      const token = localStorage.getItem('token');
      
      const response = await fetch(`/api/customer/orders/${orderId}/cancel`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ reason }),
      });

      const data = await response.json();

      if (response.ok) {
        toast.success('Order cancelled successfully');
        setShowCancelModal(false);
        // Refresh order details
        await fetchOrderDetails();
      } else {
        toast.error(data.message || 'Failed to cancel order');
      }
    } catch (error) {
      console.error('Error cancelling order:', error);
      toast.error('Failed to cancel order');
    } finally {
      setActionLoading(false);
    }
  };

  const handleReturnOrder = async ({ reason, description, images }) => {
    setActionLoading(true);
    try {
      const token = localStorage.getItem('token');
      
      const response = await fetch(`/api/customer/orders/${orderId}/return`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ reason, description, images }),
      });

      const data = await response.json();

      if (response.ok) {
        toast.success('Return request submitted successfully');
        setShowReturnModal(false);
        // Refresh order details
        await fetchOrderDetails();
      } else {
        toast.error(data.message || 'Failed to submit return request');
      }
    } catch (error) {
      console.error('Error submitting return request:', error);
      toast.error('Failed to submit return request');
    } finally {
      setActionLoading(false);
    }
  };

  const getOrderStatusConfig = (status) => {
    const config = {
      new: { icon: Clock, color: 'bg-yellow-100 text-yellow-800', label: 'Order Placed', description: 'Your order has been placed' },
      accepted: { icon: Package, color: 'bg-blue-100 text-blue-800', label: 'Accepted', description: 'Your order has been accepted' },
      returned: { icon: Package, color: 'bg-purple-100 text-purple-800', label: 'Returned', description: 'Your return was approved; check refund status below' },
      pending: { 
        icon: Clock, 
        color: 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900/20 dark:text-yellow-400',
        label: 'Order Pending',
        description: 'Your order is being processed'
      },
      processing: { 
        icon: Package, 
        color: 'bg-blue-100 text-blue-800 dark:bg-blue-900/20 dark:text-blue-400',
        label: 'Processing',
        description: 'We are preparing your order'
      },
      shipped: { 
        icon: Truck, 
        color: 'bg-purple-100 text-purple-800 dark:bg-purple-900/20 dark:text-purple-400',
        label: 'Shipped',
        description: 'Your order is on the way'
      },
      delivered: { 
        icon: CheckCircle, 
        color: 'bg-green-100 text-green-800 dark:bg-green-900/20 dark:text-green-400',
        label: 'Delivered',
        description: 'Order delivered successfully'
      },
      cancelled: { 
        icon: XCircle, 
        color: 'bg-red-100 text-red-800 dark:bg-red-900/20 dark:text-red-400',
        label: 'Cancelled',
        description: 'This order has been cancelled'
      },
    };

    return config[status] || config.pending;
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
      </div>
    );
  }

  if (!order) {
    return (
      <div className="text-center py-12">
        <Package className="h-16 w-16 text-gray-400 mx-auto mb-4" />
        <h2 className="text-xl font-bold text-gray-900 dark:text-white mb-2">
          Order not found
        </h2>
        <Link
          href="/customer/orders"
          className="text-blue-600 dark:text-blue-400 hover:underline"
        >
          Back to orders
        </Link>
      </div>
    );
  }

  const statusConfig = getOrderStatusConfig(order.order_status);
  const StatusIcon = statusConfig.icon;

  // Check cancel/return eligibility
  const cancelEligibility = canCancelOrder(order);
  const returnEligibility = canReturnOrder(order);
  const canRequest = returnEligibility.eligible && !['pending', 'approved'].includes(replacement?.status);
  const requestReplacement = async (event) => {
    event.preventDefault(); setActionLoading(true);
    try {
      const response = await fetch(`/api/customer/orders/${orderId}/replacement`, {
        method: 'POST', headers: { Authorization: `Bearer ${localStorage.getItem('token')}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: replacementReason }),
      });
      const data = await response.json(); if (!response.ok) throw new Error(data.message);
      toast.success(data.message); setShowReplacement(false); setReplacementReason(''); await fetchOrderDetails();
    } catch (error) { toast.error(error.message || 'Unable to request replacement'); } finally { setActionLoading(false); }
  };
  const downloadInvoice = async () => {
    setInvoiceLoading(true);
    try {
      const response = await fetch(`/api/customer/orders/${orderId}/invoice`, { headers: { Authorization: `Bearer ${localStorage.getItem('token')}` } });
      if (!response.ok) { const data = await response.json(); throw new Error(data.message); }
      if (!response.headers.get('content-type')?.includes('application/pdf')) throw new Error('The invoice service did not return a PDF');
      const url = URL.createObjectURL(await response.blob());
      const anchor = document.createElement('a'); anchor.href = url; anchor.download = `skaarvi-invoice-${orderId}.pdf`; anchor.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) { toast.error(error.message || 'Unable to download invoice'); } finally { setInvoiceLoading(false); }
  };
  const returnStatusColor = {
    pending: 'text-yellow-600 dark:text-yellow-400',
    approved: 'text-green-600 dark:text-green-400',
    rejected: 'text-red-600 dark:text-red-400',
  }[order.return_status] || 'text-red-600 dark:text-red-400';

  return (
    <div className="min-w-0 space-y-4 sm:space-y-6">
      {/* Header */}
      <div className="flex min-w-0 items-center justify-between">
        <div className="flex min-w-0 items-center gap-3 sm:gap-4">
          <button
            onClick={() => router.push('/customer/orders')}
            className="flex h-11 w-11 flex-none items-center justify-center rounded-lg transition-colors hover:bg-gray-100 dark:hover:bg-gray-700"
            aria-label="Back to orders"
          >
            <ArrowLeft className="h-5 w-5 text-gray-600 dark:text-gray-400" />
          </button>
          <div className="min-w-0">
            <h1 className="text-2xl font-bold text-gray-900 sm:text-3xl dark:text-white">
              Order Details
            </h1>
            <p className="mt-1 break-all text-sm text-gray-600 dark:text-gray-400">
              Order #{order.order_number}
            </p>
          </div>
        </div>
      </div>

      <ShipmentTracking orderId={order.id} paid={order.payment_status === 'paid'} />
      {/* Order Status Banner */}
      <div className={`${statusConfig.color} rounded-lg p-4 sm:p-6`}>
        <div className="flex items-start gap-3 sm:gap-4">
          <div className="flex-shrink-0">
            <StatusIcon className="h-8 w-8" />
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="mb-1 text-lg font-bold sm:text-xl">{statusConfig.label}</h2>
            <p className="text-sm opacity-90">{statusConfig.description}</p>
            <p className="text-xs opacity-75 mt-2">
              Ordered on {new Date(order.created_at).toLocaleDateString('en-IN', {
                day: '2-digit',
                month: 'long',
                year: 'numeric',
              })}
            </p>

            {/* Action Buttons */}
            <div className="mt-4 flex flex-col items-stretch gap-3 sm:flex-row sm:flex-wrap sm:items-center">
              {cancelEligibility.eligible && (
                <button
                  onClick={() => setShowCancelModal(true)}
                  className="flex min-h-11 items-center justify-center gap-2 rounded-lg bg-white/90 px-4 py-2 text-sm font-medium text-red-600 shadow-sm transition-colors hover:bg-white dark:bg-gray-800/90 dark:text-red-400 dark:hover:bg-gray-800"
                >
                  <XCircle className="h-4 w-4" />
                  Cancel Order
                </button>
              )}
              {canRequest && !replacement && <button onClick={() => setShowReplacement(true)} className="min-h-11 rounded-lg bg-white px-4 py-2 text-sm font-medium text-purple-700">Request Replacement</button>}
              <button disabled={invoiceLoading} onClick={downloadInvoice} className="min-h-11 rounded-lg bg-white px-4 py-2 text-sm font-medium text-purple-700">{invoiceLoading ? 'Downloading...' : 'Download Invoice (PDF)'}</button>
              <Link href={`/customer/payment/${orderId}`} className="min-h-11 rounded-lg bg-white px-4 py-2 text-sm font-medium text-purple-700">Payment / refund / GST invoices</Link>

              {canRequest && (
                <button
                  onClick={() => setShowReturnModal(true)}
                  className="flex min-h-11 items-center justify-center gap-2 rounded-lg bg-white/90 px-4 py-2 text-sm font-medium text-blue-600 shadow-sm transition-colors hover:bg-white dark:bg-gray-800/90 dark:text-blue-400 dark:hover:bg-gray-800"
                >
                  <Package className="h-4 w-4" />
                  Return Order
                  {returnEligibility.daysRemaining !== undefined && (
                    <span className="text-xs opacity-75">
                      ({returnEligibility.daysRemaining} {returnEligibility.daysRemaining === 1 ? 'day' : 'days'} left)
                    </span>
                  )}
                </button>
              )}

              {order.return_status && (
                <div className="break-words rounded-lg bg-white/90 px-4 py-2 text-sm shadow-sm dark:bg-gray-800/90">
                  <span className="font-medium">Return Status: </span>
                  <span className={`font-bold ${returnStatusColor}`}>
                    {order.return_status.charAt(0).toUpperCase() + order.return_status.slice(1)}
                  </span>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {showReplacement && <form onSubmit={requestReplacement} className="card space-y-3">
        <h2 className="font-semibold dark:text-white">Request Replacement</h2>
        <p className="text-sm text-gray-600 dark:text-gray-300">Requests require admin approval. Support will coordinate an approved exchange; this does not create a refund.</p>
        <label className="block text-sm dark:text-white">Reason<textarea required minLength={20} maxLength={1000} className="input mt-1" value={replacementReason} onChange={(event) => setReplacementReason(event.target.value)} /></label>
        <div className="flex gap-3"><button disabled={actionLoading} className="btn btn-primary">Submit replacement request</button><button type="button" disabled={actionLoading} onClick={() => setShowReplacement(false)} className="btn">Cancel</button></div>
      </form>}
      {replacement && <div className="card space-y-2"><h2 className="font-semibold dark:text-white">Replacement: {replacement.status}</h2><p className="break-words text-sm dark:text-gray-300">{replacement.reason}</p>{replacement.admin_notes && <p className="text-sm dark:text-gray-300">{replacement.admin_notes}</p>}</div>}
      <section className="card space-y-3">
        <h2 className="font-semibold dark:text-white">Order Tracking</h2>
        <p className="text-sm dark:text-gray-300">{order.courier_partner ? `Courier: ${order.courier_partner}` : 'Courier details not yet provided'}</p>
        {order.tracking_number && <p className="break-all text-sm dark:text-gray-300">Tracking number: {order.tracking_number}</p>}
        <ol className="space-y-2">{history.map((event, index) => <li key={`${event.created_at}-${index}`} className="border-l-2 border-purple-300 pl-3 text-sm dark:text-gray-300"><strong>{event.status}</strong> - {new Date(event.created_at).toLocaleString('en-IN')}<p className="break-words">{event.notes}</p></li>)}</ol>
        {order.refund_status || order.payment_status === 'refunded' ? <p className="text-sm dark:text-gray-300">Refund: {order.refund_status || 'refunded'}{order.refund_amount != null ? ` - ${formatPrice(order.refund_amount)}` : ''}</p> : null}
        <Link className="text-sm text-purple-600" href="/customer/support">Get help with this order</Link>
      </section>
      <div className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-3 lg:gap-6">
        {/* Order Items */}
        <div className="min-w-0 space-y-4 lg:col-span-2 lg:space-y-6">
          <div className="min-w-0 rounded-lg bg-white p-4 shadow sm:p-6 dark:bg-gray-800">
            <h2 className="text-lg font-bold text-gray-900 dark:text-white mb-4 flex items-center gap-2">
              <Package className="h-5 w-5" />
              Order Items ({items.length})
            </h2>

            <div className="space-y-4">
              {items.map((item) => (
                <div key={item.id} className="flex min-w-0 gap-3 border-b border-gray-200 pb-4 last:border-0 sm:gap-4 dark:border-gray-700">
                  <div className="h-16 w-16 flex-shrink-0 overflow-hidden rounded bg-gray-100 sm:h-20 sm:w-20 dark:bg-gray-700">
                    {item.product_image ? (
                      <img
                        src={item.product_image}
                        alt={item.product_name}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center">
                        <Package className="h-8 w-8 text-gray-400" />
                      </div>
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <h3 className="mb-1 break-words font-semibold text-gray-900 dark:text-white">
                      {item.product_name}
                    </h3>
                    {(item.selected_color || item.selected_size) && (
                      <p className="text-sm text-gray-600 dark:text-gray-400">
                        {[item.selected_color, item.selected_size].filter(Boolean).join(' / ')}
                      </p>
                    )}
                    <p className="text-sm text-gray-600 dark:text-gray-400 mb-2">
                      Quantity: {item.quantity}
                    </p>
                    <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:gap-3">
                      <span className="break-words text-lg font-bold text-gray-900 dark:text-white">
                        {formatPrice(item.subtotal)}
                      </span>
                      <span className="text-sm text-gray-500 dark:text-gray-400">
                        ({formatPrice(item.price)} each)
                      </span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Delivery Address */}
          <div className="min-w-0 rounded-lg bg-white p-4 shadow sm:p-6 dark:bg-gray-800">
            <h2 className="text-lg font-bold text-gray-900 dark:text-white mb-4 flex items-center gap-2">
              <MapPin className="h-5 w-5" />
              Delivery Address
            </h2>

            {order.shipping_address && (
              <div className="min-w-0 space-y-2 text-gray-700 dark:text-gray-300">
                <p className="break-words font-semibold">{order.shipping_address.fullName}</p>
                <p className="break-words text-sm">{order.shipping_address.address}</p>
                <p className="break-words text-sm">
                  {order.shipping_address.city}, {order.shipping_address.state} - {order.shipping_address.pincode}
                </p>
                <div className="mt-4 flex min-w-0 flex-col gap-3 border-t border-gray-200 pt-4 sm:flex-row sm:items-center sm:gap-4 dark:border-gray-700">
                  <span className="flex min-w-0 items-start gap-2 text-sm">
                    <Phone className="mt-0.5 h-4 w-4 flex-none" />
                    <span className="break-all">{order.shipping_address.mobile}</span>
                  </span>
                  <span className="flex min-w-0 items-start gap-2 text-sm">
                    <Mail className="mt-0.5 h-4 w-4 flex-none" />
                    <span className="break-all">{order.shipping_address.email}</span>
                  </span>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Order Summary Sidebar */}
        <div className="min-w-0 space-y-4 lg:space-y-6">
          {/* Payment Info */}
          <div className="min-w-0 rounded-lg bg-white p-4 shadow sm:p-6 dark:bg-gray-800">
            <h2 className="text-lg font-bold text-gray-900 dark:text-white mb-4 flex items-center gap-2">
              <CreditCard className="h-5 w-5" />
              Payment Details
            </h2>

            <div className="space-y-3">
              <div className="flex min-w-0 items-start justify-between gap-3 text-sm">
                <span className="text-gray-600 dark:text-gray-400">Method</span>
                <span className="min-w-0 break-words text-right font-semibold text-gray-900 dark:text-white">
                  {order.payment_method === 'cod' ? 'Cash on Delivery' : 'Online Payment'}
                </span>
              </div>
              <div className="flex min-w-0 items-start justify-between gap-3 text-sm">
                <span className="text-gray-600 dark:text-gray-400">Status</span>
                <span className={`min-w-0 break-words text-right font-semibold ${
                  order.payment_status === 'pending' 
                    ? 'text-yellow-600 dark:text-yellow-400'
                    : 'text-green-600 dark:text-green-400'
                }`}>
                  {order.payment_status.charAt(0).toUpperCase() + order.payment_status.slice(1)}
                </span>
              </div>
            </div>
          </div>

          {/* Price Summary */}
          <div className="min-w-0 rounded-lg bg-white p-4 shadow sm:p-6 dark:bg-gray-800">
            <h2 className="text-lg font-bold text-gray-900 dark:text-white mb-4 flex items-center gap-2">
              <FileText className="h-5 w-5" />
              Price Summary
            </h2>

            <div className="space-y-3">
              <div className="flex min-w-0 justify-between gap-3 text-sm">
                <span className="text-gray-600 dark:text-gray-400">Subtotal</span>
                <span className="font-semibold text-gray-900 dark:text-white">
                  {formatPrice(order.total_amount)}
                </span>
              </div>
              <div className="flex min-w-0 justify-between gap-3 text-sm">
                <span className="text-gray-600 dark:text-gray-400">Shipping</span>
                <span className="font-semibold text-green-600 dark:text-green-400">
                  {formatPrice(order.shipping_fee)}
                </span>
              </div>
              <div className="border-t border-gray-200 dark:border-gray-700 pt-3">
                <div className="flex min-w-0 items-start justify-between gap-3">
                  <span className="font-bold text-gray-900 dark:text-white">Total</span>
                  <span className="min-w-0 break-words text-right text-xl font-bold text-gray-900 dark:text-white">
                    {formatPrice(order.final_amount)}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Order Info */}
          <div className="min-w-0 rounded-lg bg-gradient-to-r from-blue-50 to-indigo-50 p-4 sm:p-6 dark:from-blue-900/20 dark:to-indigo-900/20">
            <div className="space-y-3 text-sm">
              <div className="flex min-w-0 items-start gap-2 text-gray-700 dark:text-gray-300">
                <Calendar className="mt-0.5 h-4 w-4 flex-none" />
                <span className="min-w-0 break-words">
                  Ordered: {new Date(order.created_at).toLocaleDateString('en-IN', {
                    day: '2-digit',
                    month: 'short',
                    year: 'numeric',
                  })}
                </span>
              </div>
              <div className="flex min-w-0 items-start gap-2 text-gray-700 dark:text-gray-300">
                <Package className="mt-0.5 h-4 w-4 flex-none" />
                <span className="min-w-0 break-all">Order ID: {order.order_number}</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Cancel Order Modal */}
      <CancelOrderModal
        isOpen={showCancelModal}
        onClose={() => setShowCancelModal(false)}
        order={order}
        onConfirm={handleCancelOrder}
        loading={actionLoading}
      />

      {/* Return Order Modal */}
      <ReturnOrderModal
        isOpen={showReturnModal}
        onClose={() => setShowReturnModal(false)}
        order={order}
        daysRemaining={returnEligibility.daysRemaining}
        onConfirm={handleReturnOrder}
        loading={actionLoading}
      />
    </div>
  );
}
