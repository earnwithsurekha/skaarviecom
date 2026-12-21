"use client";

import { useEffect, useState } from "react";
import toast from "react-hot-toast";

export default function ReplacementModerationPage() {
  const [requests, setRequests] = useState([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [notes, setNotes] = useState({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/admin/replacements?page=${page}`, {
      signal: controller.signal,
      headers: { Authorization: `Bearer ${localStorage.getItem("token")}` },
    })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.message);
        setRequests(data.data.requests);
        setHasMore(data.data.hasMore);
        setError("");
      })
      .catch((err) => {
        if (err.name !== "AbortError") {
          console.error(err);
          setError("Unable to load replacement requests.");
        }
      });
    return () => controller.abort();
  }, [page, refresh]);
  const decide = async (id, status) => {
    setBusy(true);
    try {
      const response = await fetch(`/api/admin/replacements/${id}`, {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${localStorage.getItem("token")}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ status, notes: notes[id] || "" }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message);
      toast.success(data.message);
      setRefresh((current) => current + 1);
    } catch (err) {
      toast.error(err.message || "Unable to save decision");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold dark:text-white">
        Replacement Requests
      </h1>
      <p className="text-sm text-gray-600 dark:text-gray-300">
        Approval records the decision only. Coordinate pickup and replacement
        dispatch through customer support; no refund or inventory adjustment
        occurs automatically.
      </p>
      {error && (
        <p role="alert" className="text-red-600">
          {error}
        </p>
      )}
      {requests.map((request) => (
        <article key={request.id} className="card space-y-3">
          <h2 className="font-semibold dark:text-white">
            {request.order_number} - {request.status}
          </h2>
          <p className="whitespace-pre-wrap break-words dark:text-white">
            {request.reason}
          </p>
          {request.status === "pending" ? (
            <>
              <label className="block text-sm dark:text-white">
                Customer-visible notes
                <textarea
                  maxLength={1000}
                  className="input mt-1"
                  value={notes[request.id] || ""}
                  onChange={(event) =>
                    setNotes((current) => ({
                      ...current,
                      [request.id]: event.target.value,
                    }))
                  }
                />
              </label>
              <div className="flex gap-3">
                <button
                  disabled={busy}
                  onClick={() => decide(request.id, "approved")}
                  className="btn btn-primary"
                >
                  Approve
                </button>
                <button
                  disabled={busy}
                  onClick={() => decide(request.id, "rejected")}
                  className="btn"
                >
                  Reject
                </button>
              </div>
            </>
          ) : (
            <p className="dark:text-white">{request.admin_notes}</p>
          )}
        </article>
      ))}
      <nav className="flex gap-4" aria-label="Replacement pages">
        <button disabled={page === 1 || busy} onClick={() => setPage(page - 1)}>
          Previous
        </button>
        <span className="dark:text-white">{page}</span>
        <button disabled={!hasMore || busy} onClick={() => setPage(page + 1)}>
          Next
        </button>
      </nav>
    </div>
  );
}
