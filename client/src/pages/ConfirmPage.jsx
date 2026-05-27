import { useAuth0 } from "@auth0/auth0-react";
import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { jsPDF } from "jspdf";
import QRCode from "react-qr-code";
import BookingProgress from "../components/BookingProgress";

const API = "http://localhost:4000";
const BOOKING_INFO_KEY = "bookingInfo";
const SELECTED_SERVICE_KEY = "selectedService";
const BOOKING_INTENT_KEY = "bookingIntentId";
const TERMINAL_STATUSES = new Set([
  "CONFIRMED",
  "FAILED",
  "EXPIRED",
  "CANCELLED",
]);

function readSessionJson(key) {
  try {
    const raw = sessionStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch (err) {
    console.error(`Could not parse session storage key "${key}":`, err);
    return null;
  }
}

function getQueryIntentId(search) {
  const params = new URLSearchParams(search);
  const parsed = Number(params.get("intentId"));
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}

function getQueryCheckoutState(search) {
  const params = new URLSearchParams(search);
  return params.get("checkout") || "";
}

function formatCurrency(amount) {
  return new Intl.NumberFormat("en-AU", {
    style: "currency",
    currency: "AUD",
    minimumFractionDigits: 2,
  }).format(Number(amount || 0));
}

function formatDateLabel(dateValue) {
  if (!dateValue) return "";
  const date = new Date(`${dateValue}T00:00:00`);
  if (Number.isNaN(date.getTime())) return dateValue;

  return new Intl.DateTimeFormat("en-AU", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(date);
}

function formatStatusLabel(status) {
  switch (status) {
    case "CREATED":
      return "Intent created";
    case "CHECKOUT_CREATED":
      return "Waiting for payment";
    case "CHECKOUT_COMPLETED":
      return "Payment received, confirming booking";
    case "CONFIRMED":
      return "Booking confirmed";
    case "FAILED":
      return "Confirmation failed";
    case "EXPIRED":
      return "Intent expired";
    case "CANCELLED":
      return "Intent cancelled";
    default:
      return status || "Pending";
  }
}

function getStatusTone(status) {
  switch (status) {
    case "CONFIRMED":
      return "border-emerald-400/60 bg-emerald-500/10 text-emerald-300";
    case "FAILED":
    case "EXPIRED":
    case "CANCELLED":
      return "border-red-400/60 bg-red-500/10 text-red-300";
    case "CHECKOUT_COMPLETED":
      return "border-sky-400/60 bg-sky-500/10 text-sky-300";
    default:
      return "border-goldSoft/40 bg-gold/10 text-goldSoft";
  }
}

export default function ConfirmPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { user, isAuthenticated, isLoading } = useAuth0();

  const [bookingInfo, setBookingInfo] = useState(() =>
    readSessionJson(BOOKING_INFO_KEY)
  );
  const [intentId, setIntentId] = useState(() => {
    const queryIntentId = getQueryIntentId(window.location.search);
    if (queryIntentId) return queryIntentId;

    const storedIntentId = Number(sessionStorage.getItem(BOOKING_INTENT_KEY));
    return Number.isInteger(storedIntentId) && storedIntentId > 0
      ? storedIntentId
      : null;
  });
  const [intentStatus, setIntentStatus] = useState(null);
  const [depositOption, setDepositOption] = useState(50);
  const [checkoutUrl, setCheckoutUrl] = useState("");
  const [statusMessage, setStatusMessage] = useState("");
  const [error, setError] = useState("");
  const [isCreatingCheckout, setIsCreatingCheckout] = useState(false);
  const [statusLoading, setStatusLoading] = useState(false);
  const [manualRefreshTick, setManualRefreshTick] = useState(0);

  const checkoutState = getQueryCheckoutState(location.search);
  const activeIntentId = intentId;
  const activeService = intentStatus?.service || bookingInfo?.service || null;
  const activeBooking = intentStatus?.booking || bookingInfo || null;
  const activeReceipt = intentStatus?.receipt || null;
  const isConfirmed = intentStatus?.status === "CONFIRMED";
  const isTerminal = TERMINAL_STATUSES.has(intentStatus?.status);
  const totalPrice = Number(activeService?.price || 0);
  const selectedDepositAmount = totalPrice * (depositOption / 100);

  useEffect(() => {
    const queryIntentId = getQueryIntentId(location.search);
    if (queryIntentId && queryIntentId !== intentId) {
      setIntentId(queryIntentId);
    }
  }, [location.search, intentId]);

  useEffect(() => {
    if (!activeIntentId) {
      sessionStorage.removeItem(BOOKING_INTENT_KEY);
      return;
    }

    sessionStorage.setItem(BOOKING_INTENT_KEY, String(activeIntentId));
  }, [activeIntentId]);

  useEffect(() => {
    const latestBookingInfo = readSessionJson(BOOKING_INFO_KEY);
    if (latestBookingInfo) {
      setBookingInfo(latestBookingInfo);
    }
  }, []);

  useEffect(() => {
    if (intentStatus?.depositPercent) {
      setDepositOption(intentStatus.depositPercent);
    }
  }, [intentStatus?.depositPercent]);

  useEffect(() => {
    if (!isConfirmed) return;

    sessionStorage.removeItem(BOOKING_INFO_KEY);
    sessionStorage.removeItem(SELECTED_SERVICE_KEY);
  }, [isConfirmed]);

  useEffect(() => {
    if (checkoutState === "success") {
      setStatusMessage(
        "Stripe marked the checkout as successful. We are now waiting for the signed webhook to confirm the booking."
      );
      setError("");
      return;
    }

    if (checkoutState === "cancelled") {
      setStatusMessage(
        "Checkout was cancelled before confirmation. You can resume the payment safely from this page."
      );
    }
  }, [checkoutState]);

  useEffect(() => {
    if (isLoading) return;

    if (!bookingInfo && !activeIntentId) {
      navigate("/");
      return;
    }

    if (!isAuthenticated && !activeIntentId) {
      navigate("/customer");
    }
  }, [isAuthenticated, isLoading, bookingInfo, activeIntentId, navigate]);

  useEffect(() => {
    if (!activeIntentId) return;

    let ignore = false;
    let intervalId;

    const fetchStatus = async (withSpinner = false) => {
      try {
        if (withSpinner) {
          setStatusLoading(true);
        }

        const res = await fetch(`${API}/api/booking-intents/${activeIntentId}/status`);
        const data = await res.json();

        if (!res.ok) {
          throw new Error(data.error || "Could not fetch booking status");
        }

        if (ignore) return;

        setIntentStatus(data);

        if (data.status === "CONFIRMED") {
          setCheckoutUrl("");
          setError("");
          setStatusMessage(
            "Payment verified. Your booking has been confirmed automatically."
          );
        } else if (data.status === "FAILED") {
          setCheckoutUrl("");
          setError(
            data.lastError ||
              "The payment was received but the booking could not be confirmed."
          );
        } else if (data.status === "EXPIRED") {
          setCheckoutUrl("");
          setError("This payment attempt expired. Create a new one to continue.");
        }
      } catch (err) {
        if (ignore) return;

        console.error("Booking intent status error:", err);
        if (withSpinner) {
          setError(err.message || "Could not refresh booking status");
        }
      } finally {
        if (!ignore && withSpinner) {
          setStatusLoading(false);
        }
      }
    };

    fetchStatus(true);

    if (!isTerminal) {
      intervalId = window.setInterval(() => {
        fetchStatus(false);
      }, 3000);
    }

    return () => {
      ignore = true;
      if (intervalId) {
        window.clearInterval(intervalId);
      }
    };
  }, [activeIntentId, isTerminal, manualRefreshTick]);

  const handleStartCheckout = async (mode = "redirect") => {
    if (!bookingInfo?.service?.id || !bookingInfo?.date || !bookingInfo?.time) {
      setError("Your booking details are incomplete. Please restart the booking flow.");
      return;
    }

    if (!user?.email) {
      setError("You must be signed in before starting checkout.");
      navigate("/customer");
      return;
    }

    setIsCreatingCheckout(true);
    setError("");
    setCheckoutUrl("");

    try {
      const intentRes = await fetch(`${API}/api/booking-intents`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          serviceId: bookingInfo.service.id,
          date: bookingInfo.date,
          time: bookingInfo.time,
          depositOption,
          customer: {
            email: user.email,
            name: user.name || "",
            providerSub: user.sub || "",
          },
        }),
      });

      const intentData = await intentRes.json();

      if (!intentRes.ok) {
        throw new Error(intentData.error || "Could not create booking intent");
      }

      const nextIntentId = intentData.intentId;
      setIntentId(nextIntentId);
      navigate(`/confirm?intentId=${nextIntentId}`, { replace: true });

      const checkoutRes = await fetch(`${API}/api/create-checkout-session`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ intentId: nextIntentId }),
      });

      const checkoutData = await checkoutRes.json();

      if (!checkoutRes.ok) {
        throw new Error(checkoutData.error || "Could not create checkout session");
      }

      setManualRefreshTick((current) => current + 1);

      if (mode === "qr") {
        setCheckoutUrl(checkoutData.url);
        setStatusMessage(
          "Scan the secure QR code from another device to complete payment. This page will confirm the booking automatically."
        );
        return;
      }

      window.location.assign(checkoutData.url);
    } catch (err) {
      console.error("Checkout start error:", err);
      setError(err.message || "Could not start checkout");
    } finally {
      setIsCreatingCheckout(false);
    }
  };

  const handleResetIntent = () => {
    setIntentId(null);
    setIntentStatus(null);
    setCheckoutUrl("");
    setStatusMessage("");
    setError("");
    setDepositOption(50);
    sessionStorage.removeItem(BOOKING_INTENT_KEY);
    navigate("/confirm", { replace: true });
  };

  const handleDownloadReceipt = () => {
    if (!activeReceipt || !activeService || !intentStatus?.booking) {
      return;
    }

    const doc = new jsPDF();

    doc.setFontSize(18);
    doc.text("Booking Receipt", 20, 20);

    doc.setFontSize(11);
    doc.text(`Reference: ${activeReceipt.reference}`, 20, 35);
    doc.text(`Customer: ${activeReceipt.customerName || "Guest"}`, 20, 45);
    doc.text(`Email: ${activeReceipt.customerEmail}`, 20, 55);
    doc.text(`Service: ${activeService.name}`, 20, 65);
    doc.text(`Date: ${formatDateLabel(intentStatus.booking.date)}`, 20, 75);
    doc.text(`Time: ${intentStatus.booking.time}`, 20, 85);
    doc.text(`Deposit paid: ${formatCurrency(activeReceipt.amountPaid)}`, 20, 95);
    doc.text(
      `Remaining balance: ${formatCurrency(activeReceipt.remaining)}`,
      20,
      105
    );
    doc.text(
      `Payment type: ${activeReceipt.depositPercent}% deposit`,
      20,
      115
    );
    doc.text(`Currency: ${activeReceipt.currency}`, 20, 125);
    doc.text(
      `Issued: ${new Date(activeReceipt.createdAt).toLocaleString("en-AU")}`,
      20,
      135
    );

    doc.save(`receipt-${activeReceipt.reference}.pdf`);
  };

  return (
    <>
      <BookingProgress
        currentStep={4}
        isComplete={isConfirmed}
        onBack={() => navigate("/customer")}
        onStepClick={(step) => {
          if (step === 1) navigate("/");
          if (step === 2) navigate("/availability");
          if (step === 3) navigate("/customer");
        }}
      />

      <div className="max-w-5xl mx-auto px-4 py-10 grid gap-8 md:grid-cols-[1.35fr,0.85fr]">
        <section className="space-y-6">
          <div className="space-y-2">
            <h1 className="text-3xl md:text-4xl font-semibold">
              Secure your booking
            </h1>
            <p className="text-sm text-goldSoft max-w-2xl">
              The booking is now confirmed only after Stripe notifies the server
              with a signed webhook. This closes the old fraud path where the
              browser could create bookings directly.
            </p>
          </div>

          {statusMessage ? (
            <div className="rounded-2xl border border-sky-400/40 bg-sky-500/10 px-4 py-3 text-sm text-sky-200">
              {statusMessage}
            </div>
          ) : null}

          {error ? (
            <div className="rounded-2xl border border-red-400/40 bg-red-500/10 px-4 py-3 text-sm text-red-200">
              {error}
            </div>
          ) : null}

          <article className="bg-charcoal/70 border border-woodLight rounded-2xl p-6 space-y-5">
            <div className="flex items-start justify-between gap-4 flex-wrap">
              <div>
                <h2 className="text-lg font-semibold">Deposit options</h2>
                <p className="text-sm text-goldSoft">
                  Choose how much you want to pay now. The backend will
                  calculate the amount from the service stored in the database.
                </p>
              </div>

              {activeIntentId ? (
                <span className="text-xs text-goldSoft">
                  Intent #{activeIntentId}
                </span>
              ) : null}
            </div>

            <div className="grid gap-3 md:grid-cols-2">
              {[50, 100].map((option) => {
                const isSelected = depositOption === option;
                return (
                  <button
                    key={option}
                    type="button"
                    onClick={() => setDepositOption(option)}
                    disabled={isCreatingCheckout || isConfirmed}
                    className={[
                      "rounded-2xl border px-4 py-4 text-left transition",
                      isSelected
                        ? "border-gold bg-gold/10"
                        : "border-woodLight hover:border-goldSoft/70",
                      (isCreatingCheckout || isConfirmed) &&
                        "opacity-60 cursor-not-allowed",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                  >
                    <p className="text-sm font-semibold">
                      Pay {option === 100 ? "in full" : "50% deposit"}
                    </p>
                    <p className="text-xs text-goldSoft mt-1">
                      {formatCurrency(totalPrice * (option / 100))} charged now
                    </p>
                    {option === 50 ? (
                      <p className="text-xs text-goldSoft/80 mt-2">
                        Balance due at the appointment.
                      </p>
                    ) : (
                      <p className="text-xs text-goldSoft/80 mt-2">
                        No balance will remain on arrival.
                      </p>
                    )}
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => handleStartCheckout("redirect")}
                disabled={isCreatingCheckout || isConfirmed || isLoading}
                className="px-5 py-3 rounded-full bg-gold text-charcoal font-semibold hover:bg-goldSoft transition disabled:opacity-60 disabled:cursor-not-allowed"
              >
                {isCreatingCheckout ? "Preparing checkout..." : "Pay on this device"}
              </button>

              <button
                type="button"
                onClick={() => handleStartCheckout("qr")}
                disabled={isCreatingCheckout || isConfirmed || isLoading}
                className="px-5 py-3 rounded-full border border-gold text-gold font-semibold hover:bg-gold/10 transition disabled:opacity-60 disabled:cursor-not-allowed"
              >
                Show QR for another device
              </button>

              {isTerminal && !isConfirmed ? (
                <button
                  type="button"
                  onClick={handleResetIntent}
                  className="px-5 py-3 rounded-full border border-woodLight text-goldSoft hover:border-goldSoft transition"
                >
                  Start a fresh payment attempt
                </button>
              ) : null}
            </div>

            <div className="rounded-2xl border border-woodLight/70 bg-black/10 px-4 py-3 text-xs text-goldSoft">
              Selected amount now: {formatCurrency(selectedDepositAmount)}
            </div>
          </article>

          {activeIntentId ? (
            <article className="bg-charcoal/70 border border-woodLight rounded-2xl p-6 space-y-4">
              <div className="flex items-start justify-between gap-3 flex-wrap">
                <div>
                  <h2 className="text-lg font-semibold">Booking status</h2>
                  <p className="text-sm text-goldSoft">
                    This page polls the backend until the payment is verified and
                    the booking is either confirmed or rejected.
                  </p>
                </div>

                <div className="flex items-center gap-3">
                  {statusLoading ? (
                    <span className="text-xs text-goldSoft">Checkingâ€¦</span>
                  ) : null}

                  <button
                    type="button"
                    onClick={() => setManualRefreshTick((current) => current + 1)}
                    className="text-xs text-gold hover:text-goldSoft transition"
                  >
                    Refresh
                  </button>
                </div>
              </div>

              {intentStatus ? (
                <>
                  <div
                    className={[
                      "inline-flex items-center rounded-full border px-3 py-1 text-xs font-medium",
                      getStatusTone(intentStatus.status),
                    ].join(" ")}
                  >
                    {formatStatusLabel(intentStatus.status)}
                  </div>

                  <div className="grid gap-3 md:grid-cols-2">
                    <div className="rounded-2xl border border-woodLight/60 p-4">
                      <p className="text-xs uppercase tracking-[0.18em] text-goldSoft mb-2">
                        Payment
                      </p>
                      <p className="text-sm">
                        Expected charge:{" "}
                        <span className="text-gold">
                          {formatCurrency(intentStatus.amountExpectedCents / 100)}
                        </span>
                      </p>
                      <p className="text-sm text-goldSoft mt-1">
                        Deposit mode: {intentStatus.depositPercent}%
                      </p>
                      <p className="text-sm text-goldSoft mt-1">
                        Reference: {intentStatus.reference}
                      </p>
                    </div>

                    <div className="rounded-2xl border border-woodLight/60 p-4">
                      <p className="text-xs uppercase tracking-[0.18em] text-goldSoft mb-2">
                        Appointment
                      </p>
                      <p className="text-sm">
                        {formatDateLabel(intentStatus.booking?.date || bookingInfo?.date)}
                      </p>
                      <p className="text-sm text-goldSoft mt-1">
                        {intentStatus.booking?.time || bookingInfo?.time}
                      </p>
                      <p className="text-sm text-goldSoft mt-1">
                        {activeService?.name || "Selected service"}
                      </p>
                    </div>
                  </div>

                  {intentStatus.lastError ? (
                    <div className="rounded-2xl border border-red-400/30 bg-red-500/10 px-4 py-3 text-sm text-red-200">
                      {intentStatus.lastError}
                    </div>
                  ) : null}
                </>
              ) : (
                <p className="text-sm text-goldSoft">
                  Waiting for the first status update from the server.
                </p>
              )}
            </article>
          ) : null}

          {checkoutUrl ? (
            <article className="bg-charcoal/70 border border-woodLight rounded-2xl p-6 space-y-4">
              <div>
                <h2 className="text-lg font-semibold">Pay from another device</h2>
                <p className="text-sm text-goldSoft">
                  Scan the QR code below from your phone. The booking will only
                  be confirmed after the webhook completes on the server.
                </p>
              </div>

              <div className="bg-white rounded-2xl p-4 w-fit">
                <QRCode value={checkoutUrl} size={180} />
              </div>

              <a
                href={checkoutUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex px-4 py-2 rounded-full border border-gold text-gold font-semibold hover:bg-gold/10 transition"
              >
                Open secure payment link
              </a>
            </article>
          ) : null}

          {isConfirmed && activeReceipt ? (
            <article className="bg-charcoal/70 border border-emerald-400/50 rounded-2xl p-6 space-y-4">
              <div>
                <h2 className="text-lg font-semibold text-emerald-300">
                  Booking confirmed
                </h2>
                <p className="text-sm text-goldSoft">
                  Your appointment was created from the verified Stripe webhook.
                </p>
              </div>

              <div className="grid gap-3 md:grid-cols-2">
                <div className="rounded-2xl border border-woodLight/60 p-4">
                  <p className="text-xs uppercase tracking-[0.18em] text-goldSoft mb-2">
                    Receipt
                  </p>
                  <p className="text-sm">Reference: {activeReceipt.reference}</p>
                  <p className="text-sm text-goldSoft mt-1">
                    Paid: {formatCurrency(activeReceipt.amountPaid)}
                  </p>
                  <p className="text-sm text-goldSoft mt-1">
                    Remaining: {formatCurrency(activeReceipt.remaining)}
                  </p>
                </div>

                <div className="rounded-2xl border border-woodLight/60 p-4">
                  <p className="text-xs uppercase tracking-[0.18em] text-goldSoft mb-2">
                    Appointment
                  </p>
                  <p className="text-sm">{formatDateLabel(intentStatus.booking.date)}</p>
                  <p className="text-sm text-goldSoft mt-1">
                    {intentStatus.booking.time}
                  </p>
                  <p className="text-sm text-goldSoft mt-1">
                    {activeService?.name}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={handleDownloadReceipt}
                  className="px-5 py-3 rounded-full bg-gold text-charcoal font-semibold hover:bg-goldSoft transition"
                >
                  Download receipt PDF
                </button>

                <button
                  type="button"
                  onClick={() => {
                    sessionStorage.removeItem(BOOKING_INTENT_KEY);
                    navigate("/");
                  }}
                  className="px-5 py-3 rounded-full border border-gold text-gold font-semibold hover:bg-gold/10 transition"
                >
                  Book another appointment
                </button>
              </div>
            </article>
          ) : null}
        </section>

        <aside className="bg-charcoal/60 border border-woodLight rounded-2xl p-5 h-fit space-y-4">
          <div>
            <h3 className="text-sm uppercase tracking-[0.18em] text-goldSoft mb-3">
              Booking details
            </h3>
            <p className="text-lg font-semibold">
              {activeService?.name || "Selected service"}
            </p>
            <p className="text-sm text-goldSoft mt-1">
              {formatDateLabel(activeBooking?.date)} {activeBooking?.time ? `· ${activeBooking.time}` : ""}
            </p>
            <p className="text-sm text-goldSoft mt-1">
              {activeService
                ? `${activeService.duration || activeService.durationMin} min · ${formatCurrency(totalPrice)}`
                : "Waiting for booking data"}
            </p>
          </div>

          <div className="rounded-2xl border border-woodLight/60 p-4 space-y-2">
            <p className="text-xs uppercase tracking-[0.18em] text-goldSoft">
              Security posture
            </p>
            <p className="text-xs text-goldSoft">
              Slots are locked by booking intent, the server recalculates the
              amount from the selected service, and the final booking is created
              only inside the verified Stripe webhook transaction.
            </p>
          </div>

          <div className="rounded-2xl border border-woodLight/60 p-4 space-y-2">
            <p className="text-xs uppercase tracking-[0.18em] text-goldSoft">
              Customer
            </p>
            <p className="text-sm">{user?.name || intentStatus?.receipt?.customerName || "Pending sign-in"}</p>
            <p className="text-xs text-goldSoft">
              {user?.email || intentStatus?.receipt?.customerEmail || "No email available yet"}
            </p>
          </div>
        </aside>
      </div>
    </>
  );
}
