"use client";

import { useEffect, useState } from "react";
import toast from "react-hot-toast";

export default function NotificationsPage() {
  const [notifications, setNotifications] = useState([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError("");
    fetch(`/api/notifications?page=${page}&limit=20`, {
      signal: controller.signal,
      headers: { Authorization: `Bearer ${localStorage.getItem("token")}` },
    })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.message);
        setNotifications(data.data.notifications);
        setTotalPages(data.data.pagination.totalPages);
      })
      .catch((err) => {
        if (err.name !== "AbortError") {
          console.error(err);
          setError("Unable to load notifications.");
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [page, refresh]);
  const markRead = async (id) => {
    setBusy(true);
    try {
      const response = await fetch(
        id ? `/api/notifications/${id}` : "/api/notifications/read-all",
        {
          method: id ? "PATCH" : "POST",
          headers: { Authorization: `Bearer ${localStorage.getItem("token")}` },
        },
      );
      const data = await response.json();
      if (!response.ok) throw new Error(data.message);
      setRefresh((current) => current + 1);
      window.dispatchEvent(new Event("skaarvi:push-notification"));
    } catch (err) {
      toast.error(err.message || "Unable to mark notifications read");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold dark:text-white">Notifications</h1>
        <button
          disabled={busy || loading}
          onClick={() => markRead()}
          className="btn btn-primary"
        >
          Mark all as read
        </button>
      </div>
      {error && (
        <p role="alert" className="text-red-600">
          {error}
        </p>
      )}
      {loading ? (
        <p>Loading notifications...</p>
      ) : !error && notifications.length === 0 ? (
        <p className="dark:text-white">No notifications.</p>
      ) : (
        !error &&
        notifications.map((notification) => (
          <article key={notification.id} className="card">
            <h2 className="font-semibold dark:text-white">
              {notification.title}
            </h2>
            <p className="mt-1 break-words text-sm text-gray-600 dark:text-gray-300">
              {notification.message}
            </p>
            <p className="mt-2 text-xs text-gray-500">
              {new Date(notification.createdAt).toLocaleString("en-IN")}
            </p>
            {!notification.isRead && (
              <button
                disabled={busy}
                onClick={() => markRead(notification.id)}
                className="mt-2 text-sm text-purple-600"
              >
                Mark as read
              </button>
            )}
          </article>
        ))
      )}
      {!loading && !error && totalPages > 1 && (
        <nav
          aria-label="Notification pages"
          className="flex items-center gap-4"
        >
          <button disabled={page === 1} onClick={() => setPage(page - 1)}>
            Previous
          </button>
          <span className="dark:text-white">
            {page} / {totalPages}
          </span>
          <button
            disabled={page >= totalPages}
            onClick={() => setPage(page + 1)}
          >
            Next
          </button>
        </nav>
      )}
    </div>
  );
}
