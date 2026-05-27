// src/components/BookingProgress.jsx
export default function BookingProgress({
  currentStep,
  isComplete = false,
  onBack,
  onStepClick,
}) {
  const steps = [
    { id: 1, label: "Service" },
    { id: 2, label: "Date & time" },
    { id: 3, label: "Details" },
    { id: 4, label: "Deposit" },
  ];

  const canGoBack = typeof onBack === "function" && currentStep > 1 && !isComplete;

  const handleStepClick = (stepId) => {
    if (!onStepClick) return;
    // Solo permitir ir hacia atrás, nunca hacia adelante
    if (stepId < currentStep && !isComplete) {
      onStepClick(stepId);
    }
  };

  return (
    <div className="w-full border-b border-woodLight/60 bg-charcoal/80">
      <div className="max-w-5xl mx-auto px-4 py-3 flex flex-col gap-2">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            {canGoBack && (
              <button
                type="button"
                onClick={onBack}
                className="inline-flex items-center justify-center w-7 h-7 rounded-full border border-goldSoft/70 text-goldSoft hover:border-gold hover:text-gold transition text-xs"
              >
                ←
              </button>
            )}
            <span className="text-xs uppercase tracking-[0.18em] text-goldSoft">
              Booking progress
            </span>
          </div>

          {isComplete && (
            <div className="flex items-center gap-2 text-emerald-400 text-xs">
              <span className="inline-flex items-center justify-center w-7 h-7 rounded-full bg-emerald-500/15 border border-emerald-400 animate-pulse">
                ✓
              </span>
              <span>Completed</span>
            </div>
          )}
        </div>

        {/* Barra de pasos */}
        <div className="relative mt-1">
          {/* Línea de fondo */}
          <div className="absolute inset-x-3 top-1/2 h-[2px] bg-woodLight/40 -translate-y-1/2" />

          <div className="relative flex justify-between">
            {steps.map((step) => {
              const isDone = isComplete || step.id < currentStep;
              const isActive = !isComplete && step.id === currentStep;

              const clickable =
                !!onStepClick && step.id < currentStep && !isComplete;

              return (
                <button
                  key={step.id}
                  type="button"
                  onClick={() => clickable && handleStepClick(step.id)}
                  className={[
                    "flex flex-col items-center gap-1 relative group",
                    clickable ? "cursor-pointer" : "cursor-default",
                  ].join(" ")}
                >
                  <div
                    className={[
                      "w-6 h-6 rounded-full flex items-center justify-center text-[11px] border",
                      isComplete || isDone
                        ? "bg-emerald-500/90 border-emerald-400 text-charcoal"
                        : isActive
                        ? "bg-gold text-charcoal border-gold"
                        : "bg-charcoal border-woodLight/70 text-goldSoft",
                      clickable && "group-hover:scale-105 transition-transform",
                    ].join(" ")}
                  >
                    {isComplete
                      ? "✓"
                      : isDone
                      ? "✓"
                      : step.id}
                  </div>
                  <span
                    className={[
                      "text-[10px] tracking-wide",
                      isComplete || isDone || isActive
                        ? "text-gold"
                        : "text-goldSoft/80",
                    ].join(" ")}
                  >
                    {step.label}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
