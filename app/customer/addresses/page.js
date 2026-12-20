"use client";

import { useEffect, useState } from "react";
import toast from "react-hot-toast";

const emptyAddress = {
  fullName: "",
  mobile: "",
  email: "",
  address: "",
  city: "",
  state: "",
  pincode: "",
};
const labels = {
  fullName: "Full name",
  mobile: "Mobile",
  email: "Email",
  address: "Street address",
  city: "City",
  state: "State",
  pincode: "PIN code",
};
export default function AddressesPage() {
  const [addresses, setAddresses] = useState([]);
  const [address, setAddress] = useState(emptyAddress);
  const [label, setLabel] = useState("");
  const [id, setId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const load = async () => {
    try {
      const response = await fetch("/api/customer/addresses", {
        headers: { Authorization: `Bearer ${localStorage.getItem("token")}` },
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message);
      setAddresses(data.data.addresses);
      setError("");
    } catch (err) {
      console.error(err);
      setError("Unable to load saved addresses.");
    }
  };
  useEffect(() => {
    load();
  }, []);
  const reset = () => {
    setId("");
    setAddress(emptyAddress);
    setLabel("");
  };
  const save = async (event) => {
    event.preventDefault();
    setBusy(true);
    try {
      const response = await fetch(
        `/api/customer/addresses${id ? `/${id}` : ""}`,
        {
          method: id ? "PUT" : "POST",
          headers: {
            Authorization: `Bearer ${localStorage.getItem("token")}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ label, address }),
        },
      );
      const data = await response.json();
      if (!response.ok) throw new Error(data.message);
      toast.success("Address saved");
      reset();
      await load();
    } catch (err) {
      toast.error(err.message || "Unable to save address");
    } finally {
      setBusy(false);
    }
  };
  const remove = async (addressId) => {
    setBusy(true);
    try {
      const response = await fetch(`/api/customer/addresses/${addressId}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${localStorage.getItem("token")}` },
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message);
      if (id === addressId) reset();
      toast.success("Address deleted");
      await load();
    } catch (err) {
      toast.error(err.message || "Unable to delete address");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="max-w-4xl space-y-6">
      <h1 className="text-2xl font-bold dark:text-white">Saved Addresses</h1>
      {error && (
        <p role="alert" className="text-red-600">
          {error}
        </p>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        {addresses.map((row) => (
          <article key={row.id} className="card">
            <h2 className="font-semibold dark:text-white">{row.label}</h2>
            <p className="mt-2 break-words text-sm text-gray-600 dark:text-gray-300">
              {row.address.fullName}
              <br />
              {row.address.address}, {row.address.city}, {row.address.state} -{" "}
              {row.address.pincode}
              <br />
              {row.address.mobile}
            </p>
            <div className="mt-3 flex gap-4">
              <button
                disabled={busy}
                onClick={() => {
                  setId(row.id);
                  setLabel(row.label);
                  setAddress(row.address);
                }}
                className="text-purple-600"
              >
                Edit
              </button>
              <button
                disabled={busy}
                onClick={() => remove(row.id)}
                className="text-red-600"
              >
                Delete
              </button>
            </div>
          </article>
        ))}
      </div>
      <form onSubmit={save} className="card space-y-4">
        <h2 className="font-semibold dark:text-white">
          {id ? "Edit address" : "Add address"}
        </h2>
        <label className="block text-sm dark:text-white">
          Label
          <input
            required
            maxLength={50}
            className="input mt-1"
            value={label}
            onChange={(event) => setLabel(event.target.value)}
            placeholder="Home or Work"
          />
        </label>
        <div className="grid gap-4 sm:grid-cols-2">
          {Object.entries(labels).map(([key, title]) => (
            <label key={key} className="block text-sm dark:text-white">
              {title}
              <input
                required
                maxLength={250}
                type={key === "email" ? "email" : "text"}
                pattern={
                  key === "mobile"
                    ? "[0-9]{10}"
                    : key === "pincode"
                      ? "[1-9][0-9]{5}"
                      : undefined
                }
                className="input mt-1"
                value={address[key]}
                onChange={(event) =>
                  setAddress((current) => ({
                    ...current,
                    [key]: event.target.value,
                  }))
                }
              />
            </label>
          ))}
        </div>
        <div className="flex gap-3">
          <button disabled={busy} className="btn btn-primary">
            {busy ? "Saving..." : "Save address"}
          </button>
          {id && (
            <button
              type="button"
              disabled={busy}
              onClick={reset}
              className="btn"
            >
              Cancel edit
            </button>
          )}
        </div>
      </form>
    </div>
  );
}
