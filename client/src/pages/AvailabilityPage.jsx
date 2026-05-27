import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import Calendar from "../components/Calendar";
import TimeSlots from "../components/TimeSlots";
import BookingProgress from "../components/BookingProgress";

export default function AvailabilityPage() {
  const navigate = useNavigate();

  // Leer el servicio de sessionStorage SOLO una vez
  const [service] = useState(() => {
    const raw = sessionStorage.getItem("selectedService");
    return raw ? JSON.parse(raw) : null;
  });

  const [selectedDate, setSelectedDate] = useState(null);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [slots, setSlots] = useState([]);
  const [selectedTime, setSelectedTime] = useState(null);
  const [error, setError] = useState("");

  // Guardamos días totalmente llenos como strings "YYYY-MM-DD"
  const [fullyBookedDayKeys, setFullyBookedDayKeys] = useState([]);

  // "Reloj" interno para ir deshabilitando turnos en tiempo real
  const [now, setNow] = useState(new Date());

  const toDateKey = (date) => date.toISOString().slice(0, 10); // "YYYY-MM-DD"
  const serviceId = service?.id;

  // Actualizar "now" cada minuto (sin llamadas al backend)
  useEffect(() => {
    const id = setInterval(() => {
      setNow(new Date());
    }, 60 * 1000); // cada 1 minuto

    return () => clearInterval(id);
  }, []);

  // Proteger ruta: si no hay servicio, mandamos al inicio
  useEffect(() => {
    if (!service) navigate("/");
  }, [service, navigate]);

  // Cargar disponibilidad cuando cambia la fecha o el servicio
  useEffect(() => {
    if (!selectedDate || !serviceId) return;

    const loadSlots = async () => {
      try {
        setLoadingSlots(true);
        setError("");

        const dateFormatted = toDateKey(selectedDate);

        const res = await fetch(
          `http://localhost:4000/api/availability?date=${dateFormatted}&serviceId=${serviceId}`
        );

        if (!res.ok) {
          throw new Error("Failed to fetch availability");
        }

        const data = await res.json();
        const slotsFromApi = data.slots || [];

        setSlots(slotsFromApi);

        // Ver si ese día está completamente copado o no
        const hasAvailable = slotsFromApi.some((s) => s.available);
        const dayKey = dateFormatted;

        setFullyBookedDayKeys((prev) => {
          const exists = prev.includes(dayKey);

          // Día sin ningún slot disponible → marcar como "full"
          if (!hasAvailable && !exists) {
            return [...prev, dayKey];
          }

          // Día que antes estaba lleno y ahora tiene huecos → quitarlo
          if (hasAvailable && exists) {
            return prev.filter((k) => k !== dayKey);
          }

          return prev;
        });
      } catch (err) {
        console.error(err);
        setError("Could not load time slots.");
      } finally {
        setLoadingSlots(false);
      }
    };

    loadSlots();
  }, [selectedDate, serviceId]);

  // Aplica la regla:
  // - Si el día es pasado → nada disponible
  // - Si es futuro → se respeta lo que diga el backend
  // - Si es hoy → slots cuya hora ya pasó se marcan como no disponibles
  const effectiveSlots = useMemo(() => {
    if (!selectedDate) return slots;

    const dateKey = toDateKey(selectedDate);
    const todayKey = toDateKey(now);

    return (
      slots
        // primero respetamos la disponibilidad que viene del backend
        .map((slot) => {
          // Si ya viene no disponible, lo dejamos así
          if (!slot.available) return slot;

          // Día en el pasado → no hay nada disponible
          if (dateKey < todayKey) {
            return { ...slot, available: false };
          }

          // Día en el futuro → respetamos backend
          if (dateKey > todayKey) {
            return slot;
          }

          // dateKey === todayKey → es HOY
          // Necesitamos la hora del slot. Ajusta esto según tu API si usas otra propiedad
          const timeStr =
            slot.time || slot.startTime || slot.start || null; // "HH:MM"

          if (!timeStr) return slot;

          // Construimos la fecha-hora completa del turno
          const slotDateTime = new Date(`${dateKey}T${timeStr}:00`);

          if (isNaN(slotDateTime.getTime())) {
            return slot; // por si algo viene raro
          }

          // Si la hora del slot ya pasó → inhabilitar
          if (slotDateTime <= now) {
            return { ...slot, available: false };
          }

          return slot;
        })
        // Sólo mostramos los disponibles
        .filter((s) => s.available)
    );
  }, [slots, selectedDate, now]);

  const handleSelectDate = (d) => {
    if (!d) return;

    const key = toDateKey(d);

    // Si el día está completamente lleno, NO permitimos seleccionarlo
    if (fullyBookedDayKeys.includes(key)) {
      return;
    }

    setSelectedDate(d);
    setSelectedTime(null);
  };

  const handleNext = () => {
    if (!selectedDate || !selectedTime) return;

    sessionStorage.setItem(
      "bookingInfo",
      JSON.stringify({
        service,
        date: selectedDate.toISOString().split("T")[0],
        time: selectedTime,
      })
    );
    navigate("/customer");
  };

  return (
    <>
      <BookingProgress
        currentStep={2}
        onBack={() => navigate("/")}
        onStepClick={(step) => {
          if (step === 1) navigate("/");
        }}
      />


      <div className="max-w-5xl mx-auto px-4 py-10 grid gap-8 md:grid-cols-[2fr,1fr]">
        <section>
          <h1 className="text-3xl md:text-4xl font-semibold mb-2">
            Select date & time
          </h1>

          <p className="text-sm text-goldSoft mb-6">
            {service
              ? `${service.name} · ${service.duration} min · $${service.price}.00 AUD`
              : ""}
          </p>

          {/* CALENDAR */}
          <Calendar
            selected={selectedDate}
            onSelect={handleSelectDate}
            fullDayKeys={fullyBookedDayKeys}
          />

          {/* SLOTS */}
          {selectedDate && (
            <div className="mt-6">
              {loadingSlots ? (
                <p className="text-goldSoft">Loading times…</p>
              ) : error ? (
                <p className="text-red-400 text-sm">{error}</p>
              ) : effectiveSlots.length === 0 ? (
                <p className="text-goldSoft text-sm">
                  No available time slots for this date.
                </p>
              ) : (
                <TimeSlots
                  slots={effectiveSlots}
                  selectedTime={selectedTime}
                  onSelect={(t) => setSelectedTime(t)}
                />
              )}
            </div>
          )}

          {/* NEXT BUTTON */}
          {selectedTime && (
            <button
              onClick={handleNext}
              className="mt-6 px-6 py-3 rounded-full bg-gold text-charcoal font-semibold hover:bg-goldSoft transition"
            >
              Next →
            </button>
          )}
        </section>

        <aside className="bg-charcoal/60 border border-woodLight rounded-2xl p-5 h-fit">
          <h3 className="text-sm uppercase tracking-[0.18em] text-goldSoft mb-3">
            Booking details
          </h3>

          <p className="text-xs text-goldSoft">
            Select a date, then choose an available time slot. You&apos;ll then
            sign in and pay a small deposit to secure your booking.
          </p>
        </aside>
      </div>
    </>
  );
}
