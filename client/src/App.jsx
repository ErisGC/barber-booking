// src/App.jsx
import { BrowserRouter, Routes, Route, Link } from "react-router-dom";
import ServicesPage from "./pages/ServicesPage";
import AvailabilityPage from "./pages/AvailabilityPage";
import CustomerPage from "./pages/CustomerPage";
import ConfirmPage from "./pages/ConfirmPage";
import AdminPage from "./pages/AdminPage";
import AdminLoginPage from "./pages/AdminLoginPage";

export default function App() {
  return (
    <BrowserRouter>
      <div className="min-h-screen bg-wood text-white flex flex-col">
        {/* Header */}
        <header className="border-b border-woodLight bg-charcoal/80 backdrop-blur">
          <div className="max-w-5xl mx-auto px-4 py-4 flex items-center justify-between">
            <Link to="/" className="flex items-center gap-2">
              <div className="w-9 h-9 rounded-full bg-gold flex items-center justify-center text-charcoal font-bold text-xl">
                B
              </div>
              <div className="flex flex-col leading-tight">
                <span className="text-sm font-semibold tracking-wide">
                  Barber Studio
                </span>
                <span className="text-[10px] text-goldSoft">
                  Book your next cut
                </span>
              </div>
            </Link>

            <nav className="flex items-center gap-3 text-xs">
              <Link
                to="/"
                className="px-3 py-1.5 rounded-full border border-woodLight/60 hover:border-goldSoft text-goldSoft hover:text-gold transition"
              >
                Home
              </Link>
              <Link
                to="/admin-login"
                className="px-3 py-1.5 rounded-full border border-woodLight/60 hover:border-goldSoft text-goldSoft hover:text-gold transition"
              >
                Admin Login
              </Link>
            </nav>
          </div>
        </header>

        {/* Contenido principal */}
        <main className="flex-1">
          <Routes>
            <Route path="/" element={<ServicesPage />} />
            <Route path="/availability" element={<AvailabilityPage />} />
            <Route path="/customer" element={<CustomerPage />} />
            <Route path="/confirm" element={<ConfirmPage />} />

            {/* Admin */}
            <Route path="/admin-login" element={<AdminLoginPage />} />
            <Route path="/admin" element={<AdminPage />} />
          </Routes>
        </main>

        {/* Footer simple */}
        <footer className="border-t border-woodLight bg-charcoal/80">
          <div className="max-w-5xl mx-auto px-4 py-3 text-xs text-goldSoft flex justify-between">
            <span>
              © {new Date().getFullYear()} Coste. All rights reserved.
            </span>
            <span>Built with love &amp; code.</span>
          </div>
        </footer>

      </div>
    </BrowserRouter>
  );
}
