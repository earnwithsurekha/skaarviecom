"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { formatPrice } from "@/lib/cartUtils";

export default function RefundsPage() {
  const [refunds, setRefunds] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/customer/refunds", {
      signal: controller.signal,
      headers: { Authorization: `Bearer ${localStorage.getItem("token")}` },
    })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.message);
        setRefunds(data.data.refunds);
      })
      .catch((err) => {
        if (err.name !== "AbortError") {
          console.error(err);
          setError("Unable to load refunds.");
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, []);
  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold dark:text-white">Refund Status</h1>
      <p className="text-sm text-gray-600 dark:text-gray-300">
        Statuses reflect recorded refunds. Approval does not mean money has been
        received.
      </p>
      {error && (
        <p role="alert" className="text-red-600">
          {error}
        </p>
      )}
      {loading ? (
        <p>Loading refunds...</p>
      ) : !error && refunds.length === 0 ? (
        <p className="dark:text-white">No refunds recorded.</p>
      ) : (
        refunds.map((refund) => (
          <article key={refund.id} className="card">
            <Link
              className="font-semibold text-purple-600"
              href={`/customer/orders/${refund.id}`}
            >
              {refund.order_number}
            </Link>
            <p className="mt-2 dark:text-white">
              {refund.refund_amount == null
                ? "Amount not recorded"
                : formatPrice(refund.refund_amount)}{" "}
              -{" "}
              {refund.refund_status ||
                (refund.payment_status === "refunded"
                  ? "refunded"
                  : "Status not recorded")}
            </p>
          </article>
        ))
      )}
    </div>
  );
}
