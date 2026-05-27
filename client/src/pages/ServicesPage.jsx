// src/pages/ServicesPage.jsx
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import AnnouncementsSection from "../components/AnnouncementsSection";

const API = "http://localhost:4000";

export default function ServicesPage() {
  const navigate = useNavigate();
  const [services, setServices] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const loadServices = async () => {
      try {
        setLoading(true);
        setError("");
        const res = await fetch(`${API}/api/services`);
        if (!res.ok) throw new Error("Error fetching services");
        const data = await res.json();
        setServices(data);
      } catch (err) {
        console.error(err);
        setError("Could not load services. Please try again later.");
      } finally {
        setLoading(false);
      }
    };

    loadServices();
  }, []);

  const handleSelectService = (service) => {
    sessionStorage.setItem("selectedService", JSON.stringify(service));
    navigate("/availability");
  };

  return (
    <div className="max-w-5xl mx-auto px-4 py-10 space-y-10">
      {/* HERO */}
      <section className="text-center space-y-4">
        <h1 className="text-3xl md:text-4xl font-semibold">
          Book your next cut
        </h1>
        <p className="text-sm text-goldSoft max-w-xl mx-auto">
          Choose a service that fits your style and schedule. Secure your spot
          with a quick online deposit.
        </p>
      </section>

      {/* LISTA DE SERVICIOS */}
      <section>
        <h2 className="text-sm uppercase tracking-[0.18em] text-goldSoft mb-4">
          Services
        </h2>

        {loading ? (
          <p className="text-sm text-goldSoft">Loading services…</p>
        ) : error ? (
          <p className="text-sm text-red-400">{error}</p>
        ) : services.length === 0 ? (
          <p className="text-sm text-goldSoft">
            No services are available at the moment.
          </p>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {services.map((s) => (
              <article
                key={s.id}
                className="bg-charcoal/70 border border-woodLight rounded-2xl p-4 flex flex-col justify-between"
              >
                <div className="space-y-2">
                  <h3 className="text-lg font-semibold">{s.name}</h3>
                  {s.description && (
                    <p className="text-xs text-goldSoft/90">
                      {s.description}
                    </p>
                  )}
                  <p className="text-sm text-gold">
                    ${s.price}.00 AUD · {s.duration} min
                  </p>
                </div>

                <button
                  onClick={() => handleSelectService(s)}
                  className="mt-4 w-full px-4 py-2 rounded-full bg-gold text-charcoal font-semibold hover:bg-goldSoft transition text-sm"
                >
                  Book now
                </button>
              </article>
            ))}
          </div>
        )}
      </section>

      {/* ANUNCIOS PUBLICOS AL FINAL */}
      <AnnouncementsSection />
    </div>
  );
}
