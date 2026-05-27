// src/components/admin/AdminCustomers.jsx
import { useEffect, useState } from "react";

const API = "http://localhost:4000";

function formatDate(dateStr) {
  if (!dateStr) return "-";
  const d = new Date(dateStr);
  return d.toLocaleDateString();
}

function formatDateTime(dateStr) {
  if (!dateStr) return "-";
  const d = new Date(dateStr);
  return d.toLocaleString();
}

function getAuthHeaders(extra = {}) {
  const token = localStorage.getItem("adminToken");
  return {
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...extra,
  };
}

export default function AdminCustomers() {
  const [customers, setCustomers] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [expandedId, setExpandedId] = useState(null);

  // 🔹 Recibos
  const [selectedCustomer, setSelectedCustomer] = useState(null);
  const [receipts, setReceipts] = useState([]);
  const [loadingReceipts, setLoadingReceipts] = useState(false);
  const [receiptsError, setReceiptsError] = useState("");

  // Cargar resumen de clientes (usa tu endpoint real)
  const loadCustomers = async (q = "") => {
    try {
      setLoading(true);
      setError("");

      const url = q
        ? `${API}/api/admin/customers-summary?q=${encodeURIComponent(q)}`
        : `${API}/api/admin/customers-summary`;

      const res = await fetch(url, { headers: getAuthHeaders() });
      if (!res.ok) throw new Error("Error fetching customers");
      const data = await res.json();
      setCustomers(data);
    } catch (err) {
      console.error(err);
      setError("Error loading customers");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadCustomers();
  }, []);

  const handleSearch = (e) => {
    e.preventDefault();
    loadCustomers(search.trim());
  };

  // 🔹 Cargar recibos para un cliente
  const handleViewReceipts = async (customer) => {
    setSelectedCustomer(customer);
    setReceipts([]);
    setReceiptsError("");
    setLoadingReceipts(true);

    try {
      const res = await fetch(
        `${API}/api/admin/customers/${customer.id}/receipts`,
        {
          headers: getAuthHeaders(),
        }
      );

      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }

      const data = await res.json();
      setReceipts(data);
    } catch (err) {
      console.error("Error loading receipts:", err);
      setReceiptsError("Error loading receipts for this customer.");
    } finally {
      setLoadingReceipts(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Encabezado y búsqueda */}
      <header className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
        <h2 className="text-lg font-semibold">Historial de clientes</h2>
        <form
          onSubmit={handleSearch}
          className="flex items-center gap-2 w-full md:w-auto"
        >
          <input
            type="text"
            placeholder="Buscar por nombre o email…"
            className="flex-1 md:flex-none md:w-64 bg-slate-950 border border-slate-700 rounded-full px-3 py-1.5 text-sm"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <button
            type="submit"
            className="text-xs px-3 py-1.5 rounded-full bg-gold text-slate-900 font-semibold hover:bg-goldSoft"
          >
            Buscar
          </button>
        </form>
      </header>

      {error && <p className="text-xs text-red-400">{error}</p>}

      {/* Lista de clientes + historial de citas (como antes) */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl divide-y divide-slate-800">
        {loading ? (
          <div className="p-4 text-sm text-slate-400">
            Cargando clientes…
          </div>
        ) : customers.length === 0 ? (
          <div className="p-4 text-sm text-slate-400">
            No se encontraron clientes.
          </div>
        ) : (
          customers.map((c) => {
            const lastBooking = c.bookings[0];
            const previousBookings = c.bookings.slice(1);

            return (
              <div key={c.id} className="p-3">
                <div className="flex items-start justify-between gap-3">
                  {/* Bloque principal: nombre, email, últimas citas */}
                  <button
                    type="button"
                    onClick={() =>
                      setExpandedId((prev) => (prev === c.id ? null : c.id))
                    }
                    className="flex-1 flex items-center justify-between text-left"
                  >
                    <div>
                      <p className="text-sm font-medium">
                        {c.name || "(Sin nombre)"}
                      </p>
                      <p className="text-xs text-slate-400">{c.email}</p>

                      {lastBooking && (
                        <p className="mt-1 text-xs text-goldSoft">
                          Última visita:{" "}
                          <span className="font-medium">
                            {lastBooking.serviceName}
                          </span>{" "}
                          el {formatDate(lastBooking.date)} a las{" "}
                          {lastBooking.startTime} ({lastBooking.status})
                        </p>
                      )}

                      <p className="mt-0.5 text-[11px] text-slate-400">
                        Total citas: {c.totalBookings} · Servicios:{" "}
                        {c.servicesUsed.join(", ")}
                      </p>
                    </div>

                    <div className="ml-3 text-xs text-slate-400">
                      {expandedId === c.id ? "▲" : "▼"}
                    </div>
                  </button>

                  {/* Botón Ver recibos (nuevo) */}
                  <button
                    type="button"
                    onClick={() => handleViewReceipts(c)}
                    className="text-[11px] px-3 py-1.5 rounded-full bg-slate-800 text-gold font-semibold border border-gold/60 hover:bg-gold/10 whitespace-nowrap"
                  >
                    Ver recibos
                  </button>
                </div>

                {expandedId === c.id && previousBookings.length > 0 && (
                  <div className="mt-3 border-t border-slate-800 pt-3">
                    <p className="text-[11px] text-slate-400 mb-2">
                      Visitas anteriores:
                    </p>
                    <div className="space-y-1.5">
                      {previousBookings.map((b) => (
                        <div
                          key={b.id}
                          className="text-[11px] bg-slate-950/60 border border-slate-800 rounded-lg px-3 py-2 flex justify-between gap-3"
                        >
                          <div>
                            <p className="font-medium text-slate-100">
                              {b.serviceName}
                            </p>
                            <p className="text-slate-400">
                              {formatDate(b.date)} · {b.startTime}
                            </p>
                          </div>
                          <span className="self-start text-[10px] px-2 py-0.5 rounded-full border border-slate-600 text-slate-300">
                            {b.status}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Panel de recibos del cliente seleccionado */}
      {selectedCustomer && (
        <div className="bg-charcoal/60 border border-woodLight rounded-2xl p-4">
          <header className="flex items-center justify-between gap-2 mb-3">
            <div>
              <h3 className="text-sm font-semibold">
                Recibos de{" "}
                <span className="text-gold">
                  {selectedCustomer.name || selectedCustomer.email}
                </span>
              </h3>
              <p className="text-xs text-goldSoft/80">
                Historial de pagos de depósito registrados en Coste.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setSelectedCustomer(null);
                setReceipts([]);
                setReceiptsError("");
              }}
              className="text-xs text-slate-300 hover:text-white underline-offset-2 hover:underline"
            >
              Cerrar
            </button>
          </header>

          {loadingReceipts ? (
            <p className="text-xs text-slate-200">Cargando recibos…</p>
          ) : receiptsError ? (
            <p className="text-xs text-red-400">{receiptsError}</p>
          ) : receipts.length === 0 ? (
            <p className="text-xs text-slate-200">
              Este cliente aún no tiene recibos registrados.
            </p>
          ) : (
            <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
              {receipts.map((r) => (
                <div
                  key={r.id}
                  className="border border-slate-700 rounded-xl px-3 py-2 bg-slate-950/70"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs">
                      <div className="font-semibold text-slate-50">
                        Ref: {r.reference}
                      </div>
                      <div className="text-[11px] text-slate-300">
                        {r.booking?.serviceName || "Servicio"}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        {r.booking?.date && (
                          <>
                            {formatDate(r.booking.date)} ·{" "}
                            {r.booking.time || r.booking.startTime || ""}
                          </>
                        )}
                      </div>
                    </div>

                    <div className="text-right text-xs">
                      <div className="text-slate-50 font-semibold">
                        {r.currency}{" "}
                        {typeof r.amountPaid === "number"
                          ? r.amountPaid.toFixed(2)
                          : r.amountPaid}
                      </div>
                      <div className="text-[11px] text-slate-300">
                        Depósito: {r.depositPercent}%
                      </div>
                      <div className="text-[11px] text-slate-400">
                        Restante: {r.currency}{" "}
                        {typeof r.remaining === "number"
                          ? r.remaining.toFixed(2)
                          : r.remaining}
                      </div>
                    </div>
                  </div>

                  <div className="mt-1 text-[11px] text-slate-400">
                    Emitido: {formatDateTime(r.createdAt)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
