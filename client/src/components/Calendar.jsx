import { DayPicker } from "react-day-picker";
import "react-day-picker/dist/style.css";

export default function Calendar({
  selected,
  onSelect,
  disabledDays = [],
  fullDayKeys = [],
}) {
  // Normalizamos hoy a las 00:00 para evitar rarezas con horas
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const baseDisabled = [
    { dayOfWeek: [0, 1] }, // Sunday & Monday off
    { before: today },     // all past days
  ];

  const allDisabled = [...baseDisabled, ...disabledDays];

  // Matcher para días completamente llenos
  const isFull = (day) => {
    const key = day.toISOString().slice(0, 10);
    return fullDayKeys.includes(key);
  };

  return (
    <div className="bg-charcoal/70 border border-woodLight rounded-2xl p-4">
      <DayPicker
        mode="single"
        selected={selected}
        onSelect={onSelect}
        disabled={allDisabled}
        className="text-white"
        modifiers={{ full: isFull }}
        modifiersStyles={{
          full: {
            opacity: 0.4,
          },
        }}
        styles={{
          caption: { color: "white" },
          head_cell: { color: "#D4AF37" },
        }}
      />
    </div>
  );
}
