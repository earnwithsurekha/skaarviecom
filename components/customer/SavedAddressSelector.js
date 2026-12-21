"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

export default function SavedAddressSelector({ onSelect }) {
  const [addresses, setAddresses] = useState([]);
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/customer/addresses", {
      signal: controller.signal,
      headers: { Authorization: `Bearer ${localStorage.getItem("token")}` },
    })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok)
          throw new Error(data.message || "Unable to load addresses");
        setAddresses(data.data.addresses);
      })
      .catch((err) => {
        if (err.name !== "AbortError") {
          console.error(err);
          setError(
            "Saved addresses could not be loaded. You can still enter your address below.",
          );
        }
      });
    return () => controller.abort();
  }, []);
  return (
    <div className="mb-4 space-y-2">
      <label className="block text-sm font-medium dark:text-white">
        Saved address
        <select
          className="input mt-1"
          defaultValue=""
          onChange={(event) => {
            const selected = addresses.find(
              (address) => address.id === event.target.value,
            );
            if (selected) onSelect(selected.address);
          }}
        >
          <option value="">Enter an address below</option>
          {addresses.map((row) => (
            <option key={row.id} value={row.id}>
              {row.label} - {row.address.city}, {row.address.pincode}
            </option>
          ))}
        </select>
      </label>
      <Link
        href="/customer/addresses"
        className="text-sm text-purple-600 dark:text-purple-300"
      >
        Manage saved addresses
      </Link>
      {error && (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      )}
    </div>
  );
}
