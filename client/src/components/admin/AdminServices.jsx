// src/components/admin/AdminServices.jsx
import { useEffect, useState } from "react";

const API = "http://localhost:4000";

function getAuthHeaders(extra = {}) {
  const token = localStorage.getItem("adminToken");
  return {
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...extra,
  };
}

export default function AdminServices() {
  const [services, setServices] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const [form, setForm] = useState({
    id: null,
    name: "",
    description: "",
    price: "",
    durationMin: 40,
    active: true,
  });

  const isEditing = form.id !== null;

  const loadServices = async () => {
    try {
      setLoading(true);
      setError("");
      const res = await fetch(`${API}/api/admin/services`, {
        headers: getAuthHeaders(),
      });
      if (!res.ok) throw new Error("Error fetching services");
      const data = await res.json();
      setServices(
        data.map((s) => ({
          ...s,
          price: s.priceCents / 100,
        }))
      );
    } catch (err) {
      console.error(err);
      setError("Error loading services");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadServices();
  }, []);

  const resetForm = () => {
    setForm({
      id: null,
      name: "",
      description: "",
      price: "",
      durationMin: 40,
      active: true,
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
      setError("");

      const payload = {
        name: form.name,
        description: form.description,
        price: Number(form.price),
        durationMin: Number(form.durationMin),
        active: form.active,
      };

      if (!payload.name || !payload.price || !payload.durationMin) {
        setError("Name, price and duration are required");
        return;
      }

      if (isEditing) {
        const res = await fetch(`${API}/api/admin/services/${form.id}`, {
          method: "PATCH",
          headers: getAuthHeaders({
            "Content-Type": "application/json",
          }),
          body: JSON.stringify(payload),
        });
        if (!res.ok) throw new Error("Update failed");
      } else {
        const res = await fetch(`${API}/api/admin/services`, {
          method: "POST",
          headers: getAuthHeaders({
            "Content-Type": "application/json",
          }),
          body: JSON.stringify(payload),
        });
        if (!res.ok) throw new Error("Create failed");
      }

      resetForm();
      await loadServices();
    } catch (err) {
      console.error(err);
      setError("Error saving service");
    }
  };

  const handleEdit = (s) => {
    setForm({
      id: s.id,
      name: s.name,
      description: s.description ?? "",
      price: s.price,
      durationMin: s.durationMin,
      active: s.active,
    });
  };

  const toggleActive = async (s) => {
    try {
      const res = await fetch(`${API}/api/admin/services/${s.id}`, {
        method: "PATCH",
        headers: getAuthHeaders({
          "Content-Type": "application/json",
        }),
        body: JSON.stringify({ active: !s.active }),
      });
      if (!res.ok) throw new Error("Toggle failed");
      await loadServices();
    } catch (err) {
      console.error(err);
      setError("Error updating service status");
    }
  };

  return (
    <div className="space-y-6">
      <h2 className="text-lg font-semibold">Servicios</h2>

      {/* Formulario */}
      <form
        onSubmit={handleSubmit}
        className="bg-slate-900 border border-slate-800 rounded-xl p-4 grid gap-3 md:grid-cols-4"
      >
        <div className="md:col-span-2">
          <label className="block text-xs uppercase tracking-wide text-slate-400 mb-1">
            Nombre
          </label>
          <input
            type="text"
            className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm"
            value={form.name}
            onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
          />
        </div>

        <div>
          <label className="block text-xs uppercase tracking-wide text-slate-400 mb-1">
            Precio (AUD)
          </label>
          <input
            type="number"
            step="0.01"
            className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm"
            value={form.price}
            onChange={(e) =>
              setForm((f) => ({ ...f, price: e.target.value }))
            }
          />
        </div>

        <div>
          <label className="block text-xs uppercase tracking-wide text-slate-400 mb-1">
            Duración (min)
          </label>
          <input
            type="number"
            className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm"
            value={form.durationMin}
            onChange={(e) =>
              setForm((f) => ({ ...f, durationMin: e.target.value }))
            }
          />
        </div>

        <div className="md:col-span-3">
          <label className="block text-xs uppercase tracking-wide text-slate-400 mb-1">
            Descripción
          </label>
          <textarea
            rows={2}
            className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm"
            value={form.description}
            onChange={(e) =>
              setForm((f) => ({ ...f, description: e.target.value }))
            }
          />
        </div>

        <div className="flex items-center gap-3">
          <label className="text-xs text-slate-400">Activo</label>
          <input
            type="checkbox"
            checked={form.active}
            onChange={(e) =>
              setForm((f) => ({ ...f, active: e.target.checked }))
            }
          />
        </div>

        <div className="flex items-center gap-2 justify-end md:col-span-4">
          {error && <p className="text-xs text-red-400 mr-auto">{error}</p>}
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
            {isEditing ? "Guardar cambios" : "Crear servicio"}
          </button>
        </div>
      </form>

      {/* Tabla */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="min-w-full text-sm">
            <thead className="bg-slate-900/80 border-b border-slate-800">
              <tr className="text-xs text-slate-400">
                <th className="px-3 py-2 text-left">Nombre</th>
                <th className="px-3 py-2 text-left">Precio</th>
                <th className="px-3 py-2 text-left">Duración</th>
                <th className="px-3 py-2 text-left">Estado</th>
                <th className="px-3 py-2 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td
                    colSpan={5}
                    className="px-3 py-4 text-center text-slate-400"
                  >
                    Cargando servicios…
                  </td>
                </tr>
              ) : services.length === 0 ? (
                <tr>
                  <td
                    colSpan={5}
                    className="px-3 py-4 text-center text-slate-400"
                  >
                    No hay servicios creados.
                  </td>
                </tr>
              ) : (
                services.map((s) => (
                  <tr
                    key={s.id}
                    className="border-t border-slate-800 hover:bg-slate-900/70"
                  >
                    <td className="px-3 py-2">{s.name}</td>
                    <td className="px-3 py-2">
                      ${s.price.toFixed(2)} AUD
                    </td>
                    <td className="px-3 py-2">{s.durationMin} min</td>
                    <td className="px-3 py-2">
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-medium ${
                          s.active
                            ? "bg-emerald-500/10 text-emerald-300 border border-emerald-500/40"
                            : "bg-slate-700/40 text-slate-300 border border-slate-500/40"
                        }`}
                      >
                        {s.active ? "Activo" : "Inactivo"}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-right space-x-2">
                      <button
                        onClick={() => handleEdit(s)}
                        className="text-xs px-2 py-1 rounded-full border border-slate-600 hover:border-goldSoft"
                      >
                        Editar
                      </button>
                      <button
                        onClick={() => toggleActive(s)}
                        className="text-xs px-2 py-1 rounded-full border border-slate-600 hover:border-goldSoft"
                      >
                        {s.active ? "Desactivar" : "Activar"}
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
