import { useEffect, useState } from "react";

const API = "http://localhost:4000";

function formatDateTime(dateStr) {
  const d = new Date(dateStr);
  return d.toLocaleString(undefined, {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function AnnouncementsSection() {
  const [announcements, setAnnouncements] = useState([]);
  const [openId, setOpenId] = useState(null);

  useEffect(() => {
    const load = async () => {
      try {
        const res = await fetch(`${API}/api/announcements`);
        const data = await res.json();
        setAnnouncements(data);
      } catch (err) {
        console.error("Error loading announcements:", err);
      }
    };
    load();
  }, []);

  if (announcements.length === 0) return null;

  return (
    <section className="mt-10 border-t border-woodLight/30 pt-6">
      <h2 className="text-sm uppercase tracking-[0.18em] text-goldSoft mb-3">
        Anuncios
      </h2>

      <div className="space-y-2">
        {announcements.map((a, idx) => {
          const isOpen = openId === a.id || (openId === null && idx === 0);

          return (
            <div
              key={a.id}
              className="bg-charcoal/60 border border-woodLight/40 rounded-xl overflow-hidden"
            >
              <button
                type="button"
                onClick={() =>
                  setOpenId((prev) => (prev === a.id ? null : a.id))
                }
                className="w-full flex items-center justify-between px-4 py-3 text-left"
              >
                <div>
                  <p className="text-sm font-medium text-gold">
                    {a.title}
                  </p>
                  <p className="text-[11px] text-goldSoft">
                    Publicado: {formatDateTime(a.createdAt)}
                  </p>
                </div>
                <span className="text-xs text-goldSoft">
                  {isOpen ? "▲" : "▼"}
                </span>
              </button>

              {isOpen && (
                <div className="px-4 pb-4 text-xs text-goldSoft/90 whitespace-pre-line">
                  {a.content}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
