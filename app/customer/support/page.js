"use client";

import Link from "next/link";

export default function CustomerSupportPage() {
  return (
    <div className="max-w-3xl space-y-5">
      <h1 className="text-2xl font-bold dark:text-white">Customer Support</h1>
      <div className="card space-y-4">
        <h2 className="font-semibold dark:text-white">
          Contact our support team
        </h2>
        <p className="text-sm text-gray-600 dark:text-gray-300">
          Include your order number when asking about delivery, cancellation,
          returns, replacements or refunds.
        </p>
        <button
          onClick={() =>
            window.dispatchEvent(new Event("skaarvi:open-support"))
          }
          className="btn btn-primary"
        >
          Open support chat
        </button>
        <p>
          <a className="text-purple-600" href="mailto:support@skaarvi.com">
            Email customer support
          </a>
        </p>
        <Link className="text-purple-600" href="/customer/orders">
          View your orders
        </Link>
      </div>
    </div>
  );
}
