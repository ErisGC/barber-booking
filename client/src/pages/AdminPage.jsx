// src/pages/AdminPage.jsx
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import AdminServices from "../components/admin/AdminServices";
import AdminCustomers from "../components/admin/AdminCustomers";
import AdminBookings from "../components/admin/AdminBookings";
import AdminAnnouncements from "./AdminAnnouncements";

export default function AdminPage() {
  const navigate = useNavigate();
  const [tab, setTab] = useState("services");

  // Si no hay token, redirige al login
  useEffect(() => {
    const token = localStorage.getItem("adminToken");
    if (!token) {
      navigate("/admin-login");
    }
  }, [navigate]);

  const handleLogout = () => {
    localStorage.removeItem("adminToken");
    navigate("/admin-login");
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-50">
      <header className="border-b border-slate-800 px-6 py-4 flex items-center justify-between">
        <h1 className="text-xl font-semibold tracking-wide">
          Barber Admin
        </h1>
        <div className="flex items-center gap-3">
          <nav className="flex gap-2 text-sm">
            <button
              onClick={() => setTab("services")}
              className={`px-3 py-1 rounded-full border ${
                tab === "services"
                  ? "border-gold bg-gold/10"
                  : "border-slate-700 hover:border-gold/60"
              }`}
            >
              Servicios
            </button>
            <button
              onClick={() => setTab("customers")}
              className={`px-3 py-1 rounded-full border ${
                tab === "customers"
                  ? "border-gold bg-gold/10"
                  : "border-slate-700 hover:border-gold/60"
              }`}
            >
              Clientes
            </button>
            <button
              onClick={() => setTab("bookings")}
              className={`px-3 py-1 rounded-full border ${
                tab === "bookings"
                  ? "border-gold bg-gold/10"
                  : "border-slate-700 hover:border-gold/60"
              }`}
            >
              Citas
            </button>
            <button
              onClick={() => setTab("announcements")}
              className={`px-3 py-1 rounded-full border ${
                tab === "announcements"
                  ? "border-gold bg-gold/10"
                  : "border-slate-700 hover:border-gold/60"
              }`}
            >
              Anuncios
            </button>
          </nav>

          <button
            onClick={handleLogout}
            className="text-xs px-3 py-1.5 rounded-full border border-slate-700 hover:border-red-400 text-slate-300 hover:text-red-300"
          >
            Salir
          </button>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 py-6">
        {tab === "services" && <AdminServices />}
        {tab === "customers" && <AdminCustomers />}
        {tab === "bookings" && <AdminBookings />}
        {tab === "announcements" && <AdminAnnouncements />}
      </main>
    </div>
  );
}
