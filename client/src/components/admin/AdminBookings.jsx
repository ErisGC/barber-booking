// src/components/admin/AdminBookings.jsx
import { useEffect, useRef, useState } from "react";

const API = "http://localhost:4000";

function formatDateLabel(dateStr) {
  const d = new Date(dateStr);
  return d.toLocaleDateString(undefined, {
    weekday: "long",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function formatDateShort(dateStr) {
  const d = new Date(dateStr);
  return d.toLocaleDateString();
}

function getAuthHeaders(extra = {}) {
  const token = localStorage.getItem("adminToken");
  return {
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...extra,
  };
}

export default function AdminBookings() {
  const [services, setServices] = useState([]);
  const [bookings, setBookings] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  // Filtros
  const [showFilters, setShowFilters] = useState(false);
  const [dateFilter, setDateFilter] = useState("");
  const [serviceIdFilter, setServiceIdFilter] = useState("");
  const [emailFilter, setEmailFilter] = useState("");

  const lastBookingIdsRef = useRef(new Set());

  // Pedir permiso para notificaciones una sola vez
  useEffect(() => {
    if ("Notification" in window) {
      Notification.requestPermission().catch(() => {});
    }
  }, []);

  const loadServices = async () => {
    try {
      const res = await fetch(`${API}/api/admin/services`, {
        headers: getAuthHeaders(),
      });
      if (!res.ok) throw new Error("Error fetching services");
      const data = await res.json();
      setServices(
        data.map((s) => ({
          id: s.id,
          name: s.name,
        }))
      );
    } catch (err) {
      console.error(err);
    }
  };

  const loadBookings = async () => {
    try {
      setLoading(true);
      setError("");

      const params = new URLSearchParams();
      if (dateFilter) params.append("date", dateFilter);
      if (serviceIdFilter) params.append("serviceId", serviceIdFilter);
      if (emailFilter) params.append("email", emailFilter);

      const url =
        params.toString().length > 0
          ? `${API}/api/admin/bookings?${params.toString()}`
          : `${API}/api/admin/bookings`;

      const res = await fetch(url, {
        headers: getAuthHeaders(),
      });
      if (!res.ok) throw new Error("Error fetching bookings");
      const data = await res.json();

      // Ordenar por fecha y hora
      const sorted = [...data].sort((a, b) => {
        const da = new Date(a.date);
        const db = new Date(b.date);
        if (da.getTime() !== db.getTime()) {
          return da - db;
        }
        return (a.startTime || "").localeCompare(b.startTime || "");
      });

      // Notificaciones para nuevas citas si la pantalla está abierta
      if ("Notification" in window && Notification.permission === "granted") {
        const existingIds = lastBookingIdsRef.current;
        sorted.forEach((b) => {
          if (!existingIds.has(b.id)) {
            existingIds.add(b.id);
            try {
              new Notification("New booking", {
                body: `${b.user?.name || b.user?.email || "Client"} booked ${
                  b.service?.name || "a service"
                } on ${formatDateShort(b.date)} at ${b.startTime}`,
              });
            } catch (_) {}
          }
        });
      }

      setBookings(sorted);
    } catch (err) {
      console.error(err);
      setError("Error loading bookings");
    } finally {
      setLoading(false);
    }
  };

  // Cargar servicios + todas las citas al entrar
  useEffect(() => {
    loadServices();
    loadBookings();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleApplyFilters = (e) => {
    e?.preventDefault();
    loadBookings();
  };

  const handleClearFilters = () => {
    setDateFilter("");
    setServiceIdFilter("");
    setEmailFilter("");
    loadBookings();
  };

  return (
    <div className="space-y-4">
      <header className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Bookings</h2>
          <p className="text-xs text-slate-400">
            All appointments listed in chronological order. Use filters to
            narrow down the list.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowFilters((v) => !v)}
          className="self-start text-xs px-4 py-1.5 rounded-full border border-slate-600 hover:border-goldSoft text-slate-200"
        >
          Filter
        </button>
      </header>

      {/* PANEL DE FILTROS (empuja la vista, no overlay) */}
      {showFilters && (
        <section className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-3">
          <h3 className="text-xs uppercase tracking-[0.18em] text-slate-400 mb-1">
            Filters
          </h3>
          <form
            onSubmit={handleApplyFilters}
            className="grid gap-3 md:grid-cols-4 text-xs"
          >
            <div className="flex flex-col gap-1">
              <label className="text-slate-400">Date</label>
              <input
                type="date"
                className="bg-slate-950 border border-slate-700 rounded-lg px-2 py-1"
                value={dateFilter}
                onChange={(e) => setDateFilter(e.target.value)}
              />
            </div>

            <div className="flex flex-col gap-1">
              <label className="text-slate-400">Service</label>
              <select
                className="bg-slate-950 border border-slate-700 rounded-lg px-2 py-1"
                value={serviceIdFilter}
                onChange={(e) => setServiceIdFilter(e.target.value)}
              >
                <option value="">All</option>
                {services.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-col gap-1 md:col-span-2">
              <label className="text-slate-400">Client email</label>
              <input
                type="text"
                placeholder="Filter by email"
                className="bg-slate-950 border border-slate-700 rounded-lg px-2 py-1"
                value={emailFilter}
                onChange={(e) => setEmailFilter(e.target.value)}
              />
            </div>

            <div className="md:col-span-4 flex items-center justify-end gap-2 mt-1">
              <button
                type="button"
                onClick={handleClearFilters}
                className="px-3 py-1.5 rounded-full border border-slate-600 text-slate-200 hover:border-slate-400"
              >
                Clear
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 rounded-full bg-gold text-slate-900 font-semibold hover:bg-goldSoft"
              >
                Apply filters
              </button>
            </div>
          </form>
        </section>
      )}

      {/* LISTA DE CITAS EN CASCADA */}
      <section className="bg-slate-900 border border-slate-800 rounded-xl p-4">
        <div className="flex items-center justify-between mb-3">
          <p className="text-sm font-medium">
            {bookings.length > 0
              ? "All bookings"
              : "No bookings found for the selected filters."}
          </p>
          <p className="text-[11px] text-slate-400">
            Total: {bookings.length}
          </p>
        </div>

        {error && (
          <p className="text-xs text-red-400 mb-2">{error}</p>
        )}

        {loading ? (
          <p className="text-sm text-slate-400">Loading bookings…</p>
        ) : bookings.length === 0 ? (
          <p className="text-sm text-slate-400">
            No bookings available. Try changing the filters.
          </p>
        ) : (
          <div className="space-y-2 max-h-[70vh] overflow-y-auto pr-1">
            {bookings.map((b) => (
              <div
                key={b.id}
                className="flex flex-col md:flex-row md:items-center justify-between gap-2 bg-slate-950/70 border border-slate-800 rounded-lg px-3 py-2"
              >
                <div className="flex items-start gap-3">
                  <div className="flex flex-col items-center text-[11px] text-slate-300">
                    <span className="font-mono bg-slate-900 border border-slate-700 rounded-md px-2 py-1">
                      {b.startTime}
                    </span>
                    <span className="mt-1">
                      {formatDateShort(b.date)}
                    </span>
                  </div>
                  <div>
                    <p className="text-sm font-medium">
                      {b.service?.name || "Service"}
                    </p>
                    <p className="text-xs text-slate-400">
                      {b.user?.name || "(no name)"} · {b.user?.email}
                    </p>
                  </div>
                </div>

                <div className="flex flex-col items-end gap-1 text-[11px]">
                  <span className="px-2 py-0.5 rounded-full border border-slate-600 text-slate-200">
                    {b.status}
                  </span>
                  {b.paymentStatus && (
                    <span
                      className={`px-2 py-0.5 rounded-full border text-slate-200 ${
                        b.paymentStatus === "PAID_FULL"
                          ? "border-emerald-500/70 text-emerald-300"
                          : "border-amber-500/70 text-amber-300"
                      }`}
                    >
                      {b.paymentStatus === "PAID_FULL"
                        ? "Paid in full"
                        : "50% deposit"}
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
