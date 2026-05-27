export default function TimeSlots({ slots, selectedTime, onSelect }) {
  return (
    <div className="bg-charcoal/70 border border-woodLight rounded-2xl p-4">
      <h3 className="text-goldSoft text-sm mb-3 uppercase tracking-widest">
        Available times
      </h3>

      {slots.length === 0 && (
        <p className="text-goldSoft text-sm">No available times for this day.</p>
      )}

      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
        {slots.map((slot) => (
          <button
            key={slot.start}
            disabled={!slot.available}
            onClick={() => onSelect(slot.start)}
            className={`px-3 py-2 rounded-lg text-sm font-medium border transition 
              ${
                !slot.available
                  ? "bg-gray-600 text-gray-300 cursor-not-allowed border-gray-700"
                  : selectedTime === slot.start
                  ? "bg-gold text-charcoal border-gold"
                  : "border-gold text-gold hover:bg-gold hover:text-charcoal"
              }
            `}
          >
            {slot.start}
          </button>
        ))}
      </div>
    </div>
  );
}
