// src/pages/AdminAnnouncements.jsx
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

// helper para headers con token
function getAuthHeaders(extra = {}) {
  const token = localStorage.getItem("adminToken");
  return {
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...extra,
  };
}

export default function AdminAnnouncements() {
  const [announcements, setAnnouncements] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const [form, setForm] = useState({
    id: null,
    title: "",
    content: "",
    active: true,
  });

  const isEditing = form.id !== null;

  const loadAnnouncements = async () => {
    try {
      setLoading(true);
      setError("");
      const res = await fetch(`${API}/api/admin/announcements`, {
        headers: getAuthHeaders(),
      });
      if (!res.ok) throw new Error("Error fetching announcements");
      const data = await res.json();
      setAnnouncements(data);
    } catch (err) {
      console.error(err);
      setError("Error loading announcements");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAnnouncements();
  }, []);

  const resetForm = () => {
    setForm({
      id: null,
      title: "",
      content: "",
      active: true,
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
      setError("");

      if (!form.title || !form.content) {
        setError("Título y contenido son obligatorios");
        return;
      }

      const payload = {
        title: form.title,
        content: form.content,
        active: form.active,
      };

      if (isEditing) {
        const res = await fetch(
          `${API}/api/admin/announcements/${form.id}`,
          {
            method: "PATCH",
            headers: getAuthHeaders({
              "Content-Type": "application/json",
            }),
            body: JSON.stringify(payload),
          }
        );
        if (!res.ok) throw new Error("Update failed");
      } else {
        const res = await fetch(`${API}/api/admin/announcements`, {
          method: "POST",
          headers: getAuthHeaders({
            "Content-Type": "application/json",
          }),
          body: JSON.stringify(payload),
        });
        if (!res.ok) throw new Error("Create failed");
      }

      resetForm();
      await loadAnnouncements();
    } catch (err) {
      console.error(err);
      setError("Error saving announcement");
    }
  };

  const handleEdit = (a) => {
    setForm({
      id: a.id,
      title: a.title,
      content: a.content,
      active: a.active,
    });
  };

  const handleDelete = async (id) => {
    if (!window.confirm("¿Eliminar este anuncio definitivamente?")) return;
    try {
      const res = await fetch(`${API}/api/admin/announcements/${id}`, {
        method: "DELETE",
        headers: getAuthHeaders(),
      });
      if (!res.ok) throw new Error("Delete failed");
      await loadAnnouncements();
    } catch (err) {
      console.error(err);
      setError("Error deleting announcement");
    }
  };

  const toggleActive = async (a) => {
    try {
      const res = await fetch(`${API}/api/admin/announcements/${a.id}`, {
        method: "PATCH",
        headers: getAuthHeaders({
          "Content-Type": "application/json",
        }),
        body: JSON.stringify({ active: !a.active }),
      });
      if (!res.ok) throw new Error("Toggle failed");
      await loadAnnouncements();
    } catch (err) {
      console.error(err);
      setError("Error updating announcement status");
    }
  };

  return (
    <div className="space-y-5">
      <h2 className="text-lg font-semibold">Anuncios en la página principal</h2>

      {/* Formulario */}
      <form
        onSubmit={handleSubmit}
        className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-3"
      >
        <div>
          <label className="block text-xs uppercase tracking-wide text-slate-400 mb-1">
            Título del anuncio
          </label>
          <input
            type="text"
            className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm"
            value={form.title}
            onChange={(e) =>
              setForm((f) => ({ ...f, title: e.target.value }))
            }
          />
        </div>

        <div>
          <label className="block text-xs uppercase tracking-wide text-slate-400 mb-1">
            Contenido
          </label>
          <textarea
            rows={3}
            className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm"
            value={form.content}
            onChange={(e) =>
              setForm((f) => ({ ...f, content: e.target.value }))
            }
          />
        </div>

        <div className="flex items-center gap-3">
          <label className="text-xs text-slate-400">Visible en la página</label>
          <input
            type="checkbox"
            checked={form.active}
            onChange={(e) =>
              setForm((f) => ({ ...f, active: e.target.checked }))
            }
          />
        </div>

        <div className="flex items-center justify-end gap-2">
          {error && (
            <p className="text-xs text-red-400 mr-auto">{error}</p>
          )}
          {isEditing && (
            <button
              type="button"
              onClick={resetForm}
              className="text-xs px-3 py-1 rounded-full border border-slate-600 hover:border-slate-400"
            >
              Cancelar
            </button>
          )}
          <button
            type="submit"
            className="text-xs px-4 py-2 rounded-full bg-gold text-slate-900 font-semibold hover:bg-goldSoft"
          >
            {isEditing ? "Guardar cambios" : "Publicar anuncio"}
          </button>
        </div>
      </form>

      {/* Lista de anuncios */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
        {loading ? (
          <div className="p-4 text-sm text-slate-400">
            Cargando anuncios…
          </div>
        ) : announcements.length === 0 ? (
          <div className="p-4 text-sm text-slate-400">
            No hay anuncios creados.
          </div>
        ) : (
          <ul className="divide-y divide-slate-800">
            {announcements.map((a) => (
              <li key={a.id} className="p-3 flex flex-col gap-2">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-sm font-medium">
                      {a.title}{" "}
                      {!a.active && (
                        <span className="ml-2 text-[10px] px-2 py-0.5 rounded-full border border-slate-600 text-slate-300">
                          Oculto
                        </span>
                      )}
                    </p>
                    <p className="text-[11px] text-slate-400">
                      Publicado: {formatDateTime(a.createdAt)}
                    </p>
                  </div>
                  <div className="flex flex-col items-end gap-1 text-[11px]">
                    <button
                      onClick={() => toggleActive(a)}
                      className="px-2 py-0.5 rounded-full border border-slate-600 hover:border-goldSoft"
                    >
                      {a.active ? "Ocultar" : "Mostrar"}
                    </button>
                    <button
                      onClick={() => handleEdit(a)}
                      className="px-2 py-0.5 rounded-full border border-slate-600 hover:border-goldSoft"
                    >
                      Editar
                    </button>
                    <button
                      onClick={() => handleDelete(a.id)}
                      className="px-2 py-0.5 rounded-full border border-red-500/70 text-red-300 hover:border-red-400"
                    >
                      Eliminar
                    </button>
                  </div>
                </div>
                <p className="text-xs text-slate-200 whitespace-pre-line">
                  {a.content}
                </p>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
