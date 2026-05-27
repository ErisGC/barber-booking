require("dotenv").config();

const express = require("express");
const cors = require("cors");
const stripe = require("stripe")(process.env.STRIPE_SECRET_KEY);
const { PrismaClient } = require("@prisma/client");
const jwt = require("jsonwebtoken");
const nodemailer = require("nodemailer");

const prisma = new PrismaClient();
const app = express();

const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD;
const ADMIN_JWT_SECRET = process.env.ADMIN_JWT_SECRET || "dev-secret";
const FRONTEND_URL = process.env.FRONTEND_URL || "http://localhost:5173";
const STRIPE_WEBHOOK_SECRET = process.env.STRIPE_WEBHOOK_SECRET;
const SMTP_HOST = process.env.SMTP_HOST;
const SMTP_PORT = Number(process.env.SMTP_PORT || 587);
const SMTP_USER = process.env.SMTP_USER;
const SMTP_PASS = process.env.SMTP_PASS;
const SMTP_FROM = process.env.SMTP_FROM || "Coste <no-reply@coste.local>";
const INTENT_TTL_MINUTES = Number(process.env.BOOKING_INTENT_TTL_MINUTES || 30);
const VALID_DEPOSIT_OPTIONS = new Set([50, 100]);

const INTENT_STATUS = {
  CREATED: "CREATED",
  CHECKOUT_CREATED: "CHECKOUT_CREATED",
  CHECKOUT_COMPLETED: "CHECKOUT_COMPLETED",
  CONFIRMED: "CONFIRMED",
  FAILED: "FAILED",
  EXPIRED: "EXPIRED",
  CANCELLED: "CANCELLED",
};

const EXPIRABLE_INTENT_STATUSES = [
  INTENT_STATUS.CREATED,
  INTENT_STATUS.CHECKOUT_CREATED,
];

const ACTIVE_INTENT_SLOT_STATUSES = [
  INTENT_STATUS.CREATED,
  INTENT_STATUS.CHECKOUT_CREATED,
  INTENT_STATUS.CHECKOUT_COMPLETED,
];

let transporter;

if (SMTP_HOST && SMTP_USER && SMTP_PASS) {
  transporter = nodemailer.createTransport({
    host: SMTP_HOST,
    port: SMTP_PORT,
    secure: SMTP_PORT === 465,
    auth: {
      user: SMTP_USER,
      pass: SMTP_PASS,
    },
  });
} else {
  transporter = nodemailer.createTransport({
    jsonTransport: true,
  });
  console.warn(
    "SMTP is not fully configured. Emails will be logged as JSON only."
  );
}

app.post(
  "/api/stripe/webhook",
  express.raw({ type: "application/json" }),
  async (req, res) => {
    if (!STRIPE_WEBHOOK_SECRET) {
      console.error("STRIPE_WEBHOOK_SECRET is missing.");
      return res.status(500).json({ error: "Webhook secret is not configured" });
    }

    const signature = req.headers["stripe-signature"];

    if (!signature) {
      return res.status(400).json({ error: "Missing Stripe signature" });
    }

    let event;

    try {
      event = stripe.webhooks.constructEvent(
        req.body,
        signature,
        STRIPE_WEBHOOK_SECRET
      );
    } catch (err) {
      console.error("Stripe webhook signature error:", err.message);
      return res.status(400).json({ error: "Invalid Stripe signature" });
    }

    try {
      switch (event.type) {
        case "checkout.session.completed":
          await handleCheckoutSessionCompleted(event.data.object);
          break;
        case "checkout.session.expired":
          await handleCheckoutSessionExpired(event.data.object);
          break;
        case "checkout.session.async_payment_failed":
          await handleCheckoutSessionFailed(event.data.object);
          break;
        default:
          break;
      }

      return res.json({ received: true });
    } catch (err) {
      console.error("Stripe webhook handling error:", err);
      return res.status(500).json({ error: "Webhook handling failed" });
    }
  }
);

app.use(cors({ origin: "http://localhost:5173" }));
app.use(express.json());

function createHttpError(status, message) {
  const err = new Error(message);
  err.status = status;
  return err;
}

function isValidTimeString(value) {
  if (typeof value !== "string" || !/^\d{2}:\d{2}$/.test(value)) {
    return false;
  }

  const [hours, minutes] = value.split(":").map(Number);
  return (
    Number.isInteger(hours) &&
    Number.isInteger(minutes) &&
    hours >= 0 &&
    hours <= 23 &&
    minutes >= 0 &&
    minutes <= 59
  );
}

function parseDateOnly(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return null;
  }

  const [year, month, day] = value.split("-").map(Number);
  const parsed = new Date(`${value}T00:00:00`);

  if (Number.isNaN(parsed.getTime())) {
    return null;
  }

  if (
    parsed.getFullYear() !== year ||
    parsed.getMonth() + 1 !== month ||
    parsed.getDate() !== day
  ) {
    return null;
  }

  return parsed;
}

function formatDateKey(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function buildBookingDateTime(dateValue, startTime) {
  const date = dateValue instanceof Date ? dateValue : new Date(dateValue);

  if (Number.isNaN(date.getTime()) || !isValidTimeString(startTime)) {
    return new Date(NaN);
  }

  const [hours, minutes] = startTime.split(":").map(Number);

  return new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate(),
    hours,
    minutes,
    0,
    0
  );
}

function timeToMinutes(time) {
  const [hours, minutes] = time.split(":").map(Number);
  return hours * 60 + minutes;
}

function minutesToTime(totalMinutes) {
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(
    2,
    "0"
  )}`;
}

function generateSlotsFromRange(startTime, endTime, durationMin) {
  const startMinutes = timeToMinutes(startTime);
  const endMinutes = timeToMinutes(endTime);
  const slots = [];

  for (
    let current = startMinutes;
    current + durationMin <= endMinutes;
    current += durationMin
  ) {
    slots.push({
      start: minutesToTime(current),
      end: minutesToTime(current + durationMin),
    });
  }

  return slots;
}

function calculateDepositAmountCents(priceCents, depositPercent) {
  return Math.round(priceCents * (depositPercent / 100));
}

function calculateIntentExpiry() {
  return new Date(Date.now() + INTENT_TTL_MINUTES * 60 * 1000);
}

function generateBookingReference() {
  return `CT-${Math.floor(Math.random() * 900000 + 100000)}`;
}

function isIntentExpired(intent, now = new Date()) {
  return (
    EXPIRABLE_INTENT_STATUSES.includes(intent.status) && intent.expiresAt <= now
  );
}

function toIntentStatusPayload(intent) {
  const receipt = intent.booking?.receipts?.[0] || null;

  return {
    id: intent.id,
    status: intent.status,
    expiresAt: intent.expiresAt,
    depositPercent: intent.depositPercent,
    amountExpectedCents: intent.amountExpectedCents,
    reference: intent.reference,
    lastError: intent.lastError,
    service: {
      id: intent.service.id,
      name: intent.service.name,
      price: intent.service.priceCents / 100,
      duration: intent.service.durationMin,
    },
    booking: intent.booking
      ? {
          id: intent.booking.id,
          date: formatDateKey(intent.booking.date),
          time: intent.booking.startTime,
          paymentStatus: intent.booking.paymentStatus,
          status: intent.booking.status,
        }
      : null,
    receipt: receipt
      ? {
          id: receipt.id,
          reference: receipt.reference,
          amountPaid: receipt.amountPaidCents / 100,
          remaining: receipt.remainingCents / 100,
          depositPercent: receipt.depositPercent,
          currency: receipt.currency,
          createdAt: receipt.createdAt,
          customerName: intent.customerName || "",
          customerEmail: intent.customerEmail,
        }
      : null,
  };
}

async function expireStaleBookingIntents(db, filters = {}) {
  return db.bookingIntent.updateMany({
    where: {
      status: { in: EXPIRABLE_INTENT_STATUSES },
      expiresAt: { lte: new Date() },
      ...filters,
    },
    data: {
      status: INTENT_STATUS.EXPIRED,
      lastError: "Booking intent expired before payment completion.",
    },
  });
}

async function listWorkingDaySlots(db, jsDate, durationMin) {
  const workingHours = await db.workingHour.findMany({
    where: { dayOfWeek: jsDate.getDay(), active: true },
    orderBy: [{ startTime: "asc" }],
  });

  return workingHours.flatMap((range) =>
    generateSlotsFromRange(range.startTime, range.endTime, durationMin)
  );
}

async function getSlotAvailabilitySnapshot(db, jsDate) {
  const nextDay = new Date(jsDate.getTime() + 24 * 60 * 60 * 1000);
  const now = new Date();

  const [bookings, intents] = await Promise.all([
    db.booking.findMany({
      where: {
        date: {
          gte: jsDate,
          lt: nextDay,
        },
        status: "CONFIRMED",
      },
      select: { startTime: true },
    }),
    db.bookingIntent.findMany({
      where: {
        date: {
          gte: jsDate,
          lt: nextDay,
        },
        status: { in: ACTIVE_INTENT_SLOT_STATUSES },
        expiresAt: { gt: now },
      },
      select: { startTime: true },
    }),
  ]);

  return {
    takenBookingSlots: new Set(bookings.map((booking) => booking.startTime)),
    takenIntentSlots: new Set(intents.map((intent) => intent.startTime)),
  };
}

async function prepareIntentRequest(db, payload) {
  const { serviceId, date, time, depositOption, customer } = payload;

  if (!Number.isInteger(serviceId) || serviceId <= 0) {
    throw createHttpError(400, "A valid serviceId is required");
  }

  if (!VALID_DEPOSIT_OPTIONS.has(depositOption)) {
    throw createHttpError(400, "depositOption must be 50 or 100");
  }

  if (!customer?.email || typeof customer.email !== "string") {
    throw createHttpError(400, "Customer email is required");
  }

  if (!isValidTimeString(time)) {
    throw createHttpError(400, "A valid time is required");
  }

  const jsDate = parseDateOnly(date);

  if (!jsDate) {
    throw createHttpError(400, "A valid booking date is required");
  }

  const service = await db.service.findUnique({
    where: { id: serviceId },
  });

  if (!service || !service.active) {
    throw createHttpError(404, "Service not found");
  }

  const slots = await listWorkingDaySlots(db, jsDate, service.durationMin);
  const matchingSlot = slots.find((slot) => slot.start === time);

  if (!matchingSlot) {
    throw createHttpError(400, "Selected slot is outside working hours");
  }

  const slotDateTime = buildBookingDateTime(jsDate, time);

  if (Number.isNaN(slotDateTime.getTime()) || slotDateTime <= new Date()) {
    throw createHttpError(400, "Selected slot must be in the future");
  }

  return {
    service,
    jsDate,
    slot: matchingSlot,
    depositPercent: depositOption,
    amountExpectedCents: calculateDepositAmountCents(
      service.priceCents,
      depositOption
    ),
  };
}

async function createReceiptForBooking(db, params) {
  const { bookingId, userId, depositPercent, reference } = params;

  const booking = await db.booking.findUnique({
    where: { id: bookingId },
    include: { service: true },
  });

  if (!booking || !booking.service) {
    throw new Error("Booking or service not found when creating receipt");
  }

  const amountPaidCents = calculateDepositAmountCents(
    booking.service.priceCents,
    depositPercent
  );
  const remainingCents = booking.service.priceCents - amountPaidCents;

  return db.receipt.create({
    data: {
      bookingId,
      userId,
      reference,
      amountPaidCents,
      remainingCents,
      depositPercent,
    },
  });
}

async function sendBookingConfirmationEmail({
  to,
  customerName,
  booking,
  service,
  depositPercent,
  reference,
}) {
  if (!to) {
    return;
  }

  const when = buildBookingDateTime(booking.date, booking.startTime);
  const subject = "Coste - Booking confirmation";
  const friendlyName = customerName || to;

  const html = `
    <div style="font-family: system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; padding: 16px; background: #0b0b0f; color: #f9fafb;">
      <h2 style="color: #facc15; margin-bottom: 4px;">Hi ${friendlyName},</h2>
      <p style="margin-top: 0; margin-bottom: 16px;">
        Your appointment at <strong>Coste</strong> has been confirmed.
      </p>
      <div style="border-radius: 12px; border: 1px solid #4b5563; padding: 12px; background: #020617;">
        <p style="margin: 0 0 6px 0;"><strong>Service:</strong> ${
          service.name
        }</p>
        <p style="margin: 0 0 6px 0;"><strong>Date:</strong> ${when.toLocaleDateString()}</p>
        <p style="margin: 0 0 6px 0;"><strong>Time:</strong> ${when.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</p>
        <p style="margin: 0 0 6px 0;"><strong>Deposit:</strong> ${depositPercent}%</p>
        <p style="margin: 0;"><strong>Reference:</strong> ${reference}</p>
      </div>
      <p style="margin-top: 16px; font-size: 13px; color: #e5e7eb;">
        Please arrive on time. If you're late, your slot may be given to another client.
      </p>
    </div>
  `;

  await transporter.sendMail({
    from: SMTP_FROM,
    to,
    subject,
    html,
  });
}

async function sendBookingReminderEmail({ to, customerName, booking, service }) {
  if (!to) {
    return;
  }

  const when = buildBookingDateTime(booking.date, booking.startTime);
  const subject = "Coste - Reminder: your appointment is coming up";
  const friendlyName = customerName || to;

  const html = `
    <div style="font-family: system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; padding: 16px; background: #0b0b0f; color: #f9fafb;">
      <h2 style="color: #facc15; margin-bottom: 4px;">Hi ${friendlyName},</h2>
      <p style="margin-top: 0; margin-bottom: 12px;">
        This is a reminder that you have an appointment at <strong>Coste</strong> in about <strong>2 hours</strong>.
      </p>
      <div style="border-radius: 12px; border: 1px solid #4b5563; padding: 12px; background: #020617;">
        <p style="margin: 0 0 6px 0;"><strong>Service:</strong> ${service.name}</p>
        <p style="margin: 0 0 6px 0;"><strong>Date:</strong> ${when.toLocaleDateString()}</p>
        <p style="margin: 0;"><strong>Time:</strong> ${when.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</p>
      </div>
    </div>
  `;

  await transporter.sendMail({
    from: SMTP_FROM,
    to,
    subject,
    html,
  });
}

async function markIntentFailed(intentId, message, extraData = {}) {
  try {
    await prisma.bookingIntent.updateMany({
      where: {
        id: intentId,
        status: {
          not: INTENT_STATUS.CONFIRMED,
        },
      },
      data: {
        status: INTENT_STATUS.FAILED,
        lastError: message,
        ...extraData,
      },
    });
  } catch (err) {
    console.error(`Failed to mark intent ${intentId} as failed:`, err);
  }
}

async function handleCheckoutSessionCompleted(session) {
  const rawIntentId = session.metadata?.intentId || session.client_reference_id;
  const intentId = Number(rawIntentId);

  if (!Number.isInteger(intentId) || intentId <= 0) {
    console.error("Stripe session completed without a valid intentId.");
    return;
  }

  const paymentIntentId =
    typeof session.payment_intent === "string"
      ? session.payment_intent
      : session.payment_intent?.id || null;

  if (
    session.payment_status !== "paid" &&
    session.payment_status !== "no_payment_required"
  ) {
    await markIntentFailed(
      intentId,
      `Checkout completed with unexpected payment status: ${session.payment_status}`
    );
    return;
  }

  let emailContext = null;

  try {
    const transactionResult = await prisma.$transaction(
      async (tx) => {
        const currentIntent = await tx.bookingIntent.findUnique({
          where: { id: intentId },
          include: {
            service: true,
            booking: {
              include: {
                receipts: true,
              },
            },
          },
        });

        if (!currentIntent) {
          throw createHttpError(404, "Booking intent not found for webhook");
        }

        if (
          currentIntent.stripeSessionId &&
          currentIntent.stripeSessionId !== session.id
        ) {
          return { ignored: true };
        }

        if (currentIntent.status === INTENT_STATUS.CONFIRMED && currentIntent.bookingId) {
          return { ignored: true };
        }

        if (
          [
            INTENT_STATUS.FAILED,
            INTENT_STATUS.EXPIRED,
            INTENT_STATUS.CANCELLED,
          ].includes(currentIntent.status)
        ) {
          return { ignored: true };
        }

        if (currentIntent.expiresAt <= new Date()) {
          await tx.bookingIntent.update({
            where: { id: currentIntent.id },
            data: {
              status: INTENT_STATUS.EXPIRED,
              lastError:
                "Stripe payment arrived after the booking intent had expired.",
            },
          });
          return { ignored: true, expired: true };
        }

        await tx.bookingIntent.update({
          where: { id: currentIntent.id },
          data: {
            status: INTENT_STATUS.CHECKOUT_COMPLETED,
            stripeSessionId: session.id,
            stripePaymentIntentId: paymentIntentId,
            lastError: null,
          },
        });

        const existingBooking = await tx.booking.findUnique({
          where: {
            date_startTime: {
              date: currentIntent.date,
              startTime: currentIntent.startTime,
            },
          },
        });

        if (existingBooking) {
          await tx.bookingIntent.update({
            where: { id: currentIntent.id },
            data: {
              status: INTENT_STATUS.FAILED,
              lastError:
                "Slot was no longer available when Stripe payment completed.",
            },
          });
          return { failed: true };
        }

        const user = await tx.user.upsert({
          where: { email: currentIntent.customerEmail },
          update: {
            name: currentIntent.customerName ?? undefined,
          },
          create: {
            email: currentIntent.customerEmail,
            name: currentIntent.customerName ?? null,
            authProvider: "auth0",
            providerSub:
              currentIntent.customerProviderSub || currentIntent.customerEmail,
          },
        });

        const booking = await tx.booking.create({
          data: {
            userId: user.id,
            serviceId: currentIntent.serviceId,
            date: currentIntent.date,
            startTime: currentIntent.startTime,
            endTime: currentIntent.endTime,
            status: "CONFIRMED",
            paymentStatus:
              currentIntent.depositPercent >= 100 ? "PAID_FULL" : "DEPOSIT_50",
            stripeSessionId: session.id,
            stripePaymentIntentId: paymentIntentId,
          },
        });

        const receipt = await createReceiptForBooking(tx, {
          bookingId: booking.id,
          userId: user.id,
          depositPercent: currentIntent.depositPercent,
          reference: currentIntent.reference,
        });

        await tx.bookingIntent.update({
          where: { id: currentIntent.id },
          data: {
            status: INTENT_STATUS.CONFIRMED,
            bookingId: booking.id,
            stripeSessionId: session.id,
            stripePaymentIntentId: paymentIntentId,
            lastError: null,
          },
        });

        return {
          ignored: false,
          failed: false,
          booking,
          receipt,
          user,
          service: currentIntent.service,
          depositPercent: currentIntent.depositPercent,
          reference: currentIntent.reference,
        };
      },
      { isolationLevel: "Serializable" }
    );

    if (
      transactionResult &&
      !transactionResult.ignored &&
      !transactionResult.failed
    ) {
      emailContext = transactionResult;
    }
  } catch (err) {
    if (err.code === "P2002") {
      const latestIntent = await prisma.bookingIntent.findUnique({
        where: { id: intentId },
        select: { status: true, bookingId: true },
      });

      if (
        latestIntent?.status === INTENT_STATUS.CONFIRMED &&
        latestIntent.bookingId
      ) {
        console.log(
          `Duplicate webhook for intent ${intentId} ignored after successful confirmation.`
        );
        return;
      }

      await markIntentFailed(
        intentId,
        "Slot was already booked while confirming the Stripe payment."
      );
      console.error(
        `Paid intent ${intentId} could not be confirmed because the slot was already taken.`
      );
      return;
    }

    console.error(`Error handling checkout completion for intent ${intentId}:`, err);
    throw err;
  }

  if (emailContext) {
    sendBookingConfirmationEmail({
      to: emailContext.user.email,
      customerName: emailContext.user.name,
      booking: emailContext.booking,
      service: emailContext.service,
      depositPercent: emailContext.depositPercent,
      reference: emailContext.reference,
    }).catch((err) => {
      console.error("Error sending confirmation email:", err);
    });
  }
}

async function handleCheckoutSessionExpired(session) {
  const intentId = Number(session.metadata?.intentId || session.client_reference_id);

  if (!Number.isInteger(intentId) || intentId <= 0) {
    return;
  }

  await prisma.bookingIntent.updateMany({
    where: {
      id: intentId,
      status: { in: EXPIRABLE_INTENT_STATUSES },
    },
    data: {
      status: INTENT_STATUS.EXPIRED,
      lastError: "Stripe Checkout session expired before payment.",
    },
  });
}

async function handleCheckoutSessionFailed(session) {
  const intentId = Number(session.metadata?.intentId || session.client_reference_id);

  if (!Number.isInteger(intentId) || intentId <= 0) {
    return;
  }

  await prisma.bookingIntent.updateMany({
    where: {
      id: intentId,
      status: {
        in: [
          INTENT_STATUS.CREATED,
          INTENT_STATUS.CHECKOUT_CREATED,
          INTENT_STATUS.CHECKOUT_COMPLETED,
        ],
      },
    },
    data: {
      status: INTENT_STATUS.FAILED,
      lastError: "Stripe reported an async payment failure for this session.",
    },
  });
}

app.get("/api/services", async (req, res) => {
  try {
    const services = await prisma.service.findMany({
      where: { active: true },
      orderBy: { priceCents: "asc" },
    });

    res.json(
      services.map((service) => ({
        id: service.id,
        name: service.name,
        description: service.description,
        price: service.priceCents / 100,
        duration: service.durationMin,
      }))
    );
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Error fetching services" });
  }
});

app.get("/api/availability", async (req, res) => {
  const { date, serviceId } = req.query;

  if (!date || !serviceId) {
    return res.status(400).json({ error: "date and serviceId are required" });
  }

  try {
    const jsDate = parseDateOnly(date);

    if (!jsDate) {
      return res.status(400).json({ error: "Invalid date format" });
    }

    await expireStaleBookingIntents(prisma);

    const service = await prisma.service.findUnique({
      where: { id: Number(serviceId) },
    });

    if (!service || !service.active) {
      return res.status(404).json({ error: "Service not found" });
    }

    const slots = await listWorkingDaySlots(prisma, jsDate, service.durationMin);
    const { takenBookingSlots, takenIntentSlots } = await getSlotAvailabilitySnapshot(
      prisma,
      jsDate
    );

    const now = new Date();
    const todayKey = formatDateKey(now);
    const requestedDateKey = formatDateKey(jsDate);

    const result = slots.map((slot) => {
      let available =
        !takenBookingSlots.has(slot.start) && !takenIntentSlots.has(slot.start);

      if (available && requestedDateKey === todayKey) {
        const slotDateTime = buildBookingDateTime(jsDate, slot.start);
        if (slotDateTime <= now) {
          available = false;
        }
      }

      if (requestedDateKey < todayKey) {
        available = false;
      }

      return {
        start: slot.start,
        end: slot.end,
        available,
      };
    });

    res.json({
      date: requestedDateKey,
      serviceId: Number(serviceId),
      slots: result,
    });
  } catch (err) {
    console.error("availability error:", err);
    res.status(500).json({ error: "Error calculating availability" });
  }
});

app.post("/api/booking-intents", async (req, res) => {
  const serviceId = Number(req.body?.serviceId);
  const depositOption = Number(req.body?.depositOption);

  try {
    const result = await prisma.$transaction(
      async (tx) => {
        await expireStaleBookingIntents(tx);

        const prepared = await prepareIntentRequest(tx, {
          serviceId,
          date: req.body?.date,
          time: req.body?.time,
          depositOption,
          customer: req.body?.customer,
        });

        const existingConfirmedBooking = await tx.booking.findUnique({
          where: {
            date_startTime: {
              date: prepared.jsDate,
              startTime: prepared.slot.start,
            },
          },
        });

        if (existingConfirmedBooking) {
          throw createHttpError(409, "Selected slot is no longer available");
        }

        const existingIntent = await tx.bookingIntent.findFirst({
          where: {
            date: prepared.jsDate,
            startTime: prepared.slot.start,
            status: { in: ACTIVE_INTENT_SLOT_STATUSES },
          },
          orderBy: { createdAt: "desc" },
          include: { service: true },
        });

        if (existingIntent) {
          const sameCustomer =
            existingIntent.customerEmail === req.body.customer.email &&
            existingIntent.serviceId === prepared.service.id &&
            existingIntent.depositPercent === prepared.depositPercent;

          if (sameCustomer) {
            return {
              intent: existingIntent,
              reused: true,
            };
          }

          throw createHttpError(
            409,
            "Selected slot is currently locked by another payment attempt"
          );
        }

        const intent = await tx.bookingIntent.create({
          data: {
            serviceId: prepared.service.id,
            date: prepared.jsDate,
            startTime: prepared.slot.start,
            endTime: prepared.slot.end,
            depositPercent: prepared.depositPercent,
            amountExpectedCents: prepared.amountExpectedCents,
            customerEmail: req.body.customer.email,
            customerName: req.body.customer.name || null,
            customerProviderSub: req.body.customer.providerSub || null,
            reference: generateBookingReference(),
            status: INTENT_STATUS.CREATED,
            expiresAt: calculateIntentExpiry(),
          },
          include: { service: true },
        });

        return {
          intent,
          reused: false,
        };
      },
      { isolationLevel: "Serializable" }
    );

    return res.status(result.reused ? 200 : 201).json({
      intentId: result.intent.id,
      status: result.intent.status,
      expiresAt: result.intent.expiresAt,
      amountExpectedCents: result.intent.amountExpectedCents,
      depositPercent: result.intent.depositPercent,
      reused: result.reused,
    });
  } catch (err) {
    if (err.code === "P2002") {
      return res.status(409).json({
        error: "Selected slot is currently locked by another payment attempt",
      });
    }

    const status = err.status || 500;
    const message = err.message || "Error creating booking intent";
    console.error("booking intent error:", err);
    return res.status(status).json({ error: message });
  }
});

app.post("/api/create-checkout-session", async (req, res) => {
  const intentId = Number(req.body?.intentId);

  if (!Number.isInteger(intentId) || intentId <= 0) {
    return res.status(400).json({ error: "A valid intentId is required" });
  }

  try {
    await expireStaleBookingIntents(prisma);

    let intent = await prisma.bookingIntent.findUnique({
      where: { id: intentId },
      include: { service: true },
    });

    if (!intent) {
      return res.status(404).json({ error: "Booking intent not found" });
    }

    if (isIntentExpired(intent)) {
      await prisma.bookingIntent.update({
        where: { id: intent.id },
        data: {
          status: INTENT_STATUS.EXPIRED,
          lastError: "Booking intent expired before checkout creation.",
        },
      });
      return res.status(410).json({ error: "Booking intent expired" });
    }

    if (intent.status === INTENT_STATUS.CONFIRMED) {
      return res
        .status(409)
        .json({ error: "This booking intent is already confirmed" });
    }

    if (
      [INTENT_STATUS.FAILED, INTENT_STATUS.EXPIRED, INTENT_STATUS.CANCELLED].includes(
        intent.status
      )
    ) {
      return res.status(409).json({
        error: "This booking intent is no longer eligible for checkout",
      });
    }

    let checkoutUrl = null;
    let sessionId = intent.stripeSessionId || null;

    if (sessionId && intent.status === INTENT_STATUS.CHECKOUT_CREATED) {
      try {
        const existingSession = await stripe.checkout.sessions.retrieve(sessionId);
        if (existingSession.status === "open" && existingSession.url) {
          checkoutUrl = existingSession.url;
        }
      } catch (err) {
        console.error("Error retrieving existing Stripe session:", err.message);
      }
    }

    if (!checkoutUrl) {
      const session = await stripe.checkout.sessions.create({
        mode: "payment",
        payment_method_types: ["card"],
        line_items: [
          {
            price_data: {
              currency: "aud",
              product_data: {
                name: `${intent.service.name} deposit (${intent.depositPercent}%)`,
                description: `Appointment on ${formatDateKey(intent.date)} at ${intent.startTime}`,
              },
              unit_amount: intent.amountExpectedCents,
            },
            quantity: 1,
          },
        ],
        customer_email: intent.customerEmail,
        metadata: {
          intentId: String(intent.id),
          serviceId: String(intent.serviceId),
          depositPercent: String(intent.depositPercent),
          reference: intent.reference,
        },
        client_reference_id: String(intent.id),
        success_url: `${FRONTEND_URL}/confirm?intentId=${intent.id}&checkout=success`,
        cancel_url: `${FRONTEND_URL}/confirm?intentId=${intent.id}&checkout=cancelled`,
        expires_at: Math.floor(intent.expiresAt.getTime() / 1000),
      });

      sessionId = session.id;
      checkoutUrl = session.url;

      intent = await prisma.bookingIntent.update({
        where: { id: intent.id },
        data: {
          status: INTENT_STATUS.CHECKOUT_CREATED,
          stripeSessionId: session.id,
          lastError: null,
        },
        include: { service: true },
      });
    }

    return res.json({
      url: checkoutUrl,
      intentId: intent.id,
      status: intent.status,
    });
  } catch (err) {
    console.error("Stripe session error:", err);
    return res.status(500).json({ error: "Stripe session error" });
  }
});

app.get("/api/booking-intents/:id/status", async (req, res) => {
  const intentId = Number(req.params.id);

  if (!Number.isInteger(intentId) || intentId <= 0) {
    return res.status(400).json({ error: "Invalid booking intent id" });
  }

  try {
    await expireStaleBookingIntents(prisma);

    const intent = await prisma.bookingIntent.findUnique({
      where: { id: intentId },
      include: {
        service: true,
        booking: {
          include: {
            receipts: {
              orderBy: { createdAt: "desc" },
              take: 1,
            },
          },
        },
      },
    });

    if (!intent) {
      return res.status(404).json({ error: "Booking intent not found" });
    }

    return res.json(toIntentStatusPayload(intent));
  } catch (err) {
    console.error("booking intent status error:", err);
    return res.status(500).json({ error: "Error fetching booking intent status" });
  }
});

app.get("/api/announcements", async (req, res) => {
  try {
    const announcements = await prisma.announcement.findMany({
      where: { active: true },
      orderBy: { createdAt: "desc" },
    });

    res.json(
      announcements.map((announcement) => ({
        id: announcement.id,
        title: announcement.title,
        content: announcement.content,
        createdAt: announcement.createdAt,
      }))
    );
  } catch (err) {
    console.error("announcements error:", err);
    res.status(500).json({ error: "Error fetching announcements" });
  }
});

function adminAuth(req, res, next) {
  const authHeader = req.headers.authorization || "";
  const [scheme, token] = authHeader.split(" ");

  if (scheme !== "Bearer" || !token) {
    return res.status(401).json({ error: "Admin auth required" });
  }

  try {
    const payload = jwt.verify(token, ADMIN_JWT_SECRET);

    if (payload.role !== "admin") {
      return res.status(403).json({ error: "Forbidden" });
    }

    req.admin = payload;
    next();
  } catch (err) {
    console.error("adminAuth error:", err.message);
    return res.status(401).json({ error: "Invalid or expired admin token" });
  }
}

app.post("/api/admin/login", (req, res) => {
  const { password } = req.body;

  if (!password) {
    return res.status(400).json({ error: "Password is required" });
  }

  if (!ADMIN_PASSWORD) {
    console.warn("ADMIN_PASSWORD is not set in .env");
  }

  if (password !== ADMIN_PASSWORD) {
    return res.status(401).json({ error: "Invalid admin password" });
  }

  const token = jwt.sign({ role: "admin" }, ADMIN_JWT_SECRET, {
    expiresIn: "8h",
  });

  res.json({ token });
});

app.get("/api/admin/services", adminAuth, async (req, res) => {
  try {
    const services = await prisma.service.findMany({
      orderBy: { createdAt: "asc" },
    });
    res.json(services);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Error fetching services" });
  }
});

app.post("/api/admin/services", adminAuth, async (req, res) => {
  const { name, description, price, durationMin, active = true } = req.body;

  if (!name || !price || !durationMin) {
    return res
      .status(400)
      .json({ error: "name, price, durationMin are required" });
  }

  try {
    const service = await prisma.service.create({
      data: {
        name,
        description,
        priceCents: Math.round(Number(price) * 100),
        durationMin: Number(durationMin),
        active: Boolean(active),
      },
    });

    res.status(201).json(service);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Error creating service" });
  }
});

app.patch("/api/admin/services/:id", adminAuth, async (req, res) => {
  const id = Number(req.params.id);
  const { name, description, price, durationMin, active } = req.body;

  try {
    const service = await prisma.service.update({
      where: { id },
      data: {
        ...(name !== undefined && { name }),
        ...(description !== undefined && { description }),
        ...(price !== undefined && { priceCents: Math.round(Number(price) * 100) }),
        ...(durationMin !== undefined && { durationMin: Number(durationMin) }),
        ...(active !== undefined && { active: Boolean(active) }),
      },
    });

    res.json(service);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Error updating service" });
  }
});

app.get("/api/admin/working-hours", adminAuth, async (req, res) => {
  try {
    const hours = await prisma.workingHour.findMany({
      orderBy: [{ dayOfWeek: "asc" }, { startTime: "asc" }],
    });
    res.json(hours);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Error fetching working hours" });
  }
});

app.put("/api/admin/working-hours/:dayOfWeek", adminAuth, async (req, res) => {
  const dayOfWeek = Number(req.params.dayOfWeek);
  const { ranges } = req.body;

  if (!Array.isArray(ranges)) {
    return res.status(400).json({ error: "ranges must be an array" });
  }

  try {
    await prisma.workingHour.updateMany({
      where: { dayOfWeek },
      data: { active: false },
    });

    for (const range of ranges) {
      await prisma.workingHour.create({
        data: {
          dayOfWeek,
          startTime: range.startTime,
          endTime: range.endTime,
          active: range.active ?? true,
        },
      });
    }

    const updated = await prisma.workingHour.findMany({
      where: { dayOfWeek },
      orderBy: [{ startTime: "asc" }],
    });

    res.json(updated);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Error updating working hours" });
  }
});

app.get("/api/admin/bookings", adminAuth, async (req, res) => {
  const { date, from, to, serviceId, email } = req.query;
  const where = {};

  if (serviceId) {
    where.serviceId = Number(serviceId);
  }

  if (email) {
    where.user = {
      email: { contains: email, mode: "insensitive" },
    };
  }

  if (date) {
    const jsDate = parseDateOnly(date);
    if (jsDate) {
      const nextDay = new Date(jsDate.getTime() + 24 * 60 * 60 * 1000);
      where.date = { gte: jsDate, lt: nextDay };
    }
  } else if (from || to) {
    where.date = {};
    if (from) {
      const fromDate = parseDateOnly(from);
      if (fromDate) {
        where.date.gte = fromDate;
      }
    }
    if (to) {
      const toDate = parseDateOnly(to);
      if (toDate) {
        where.date.lt = new Date(toDate.getTime() + 24 * 60 * 60 * 1000);
      }
    }
  }

  try {
    const bookings = await prisma.booking.findMany({
      where,
      include: {
        user: true,
        service: true,
      },
      orderBy: { date: "desc" },
    });

    res.json(bookings);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Error fetching bookings" });
  }
});

app.get("/api/admin/customers-summary", adminAuth, async (req, res) => {
  const { q } = req.query;
  const where = { role: "CUSTOMER" };

  if (q) {
    where.OR = [
      { name: { contains: q, mode: "insensitive" } },
      { email: { contains: q, mode: "insensitive" } },
    ];
  }

  try {
    const customers = await prisma.user.findMany({
      where,
      include: {
        bookings: {
          include: { service: true },
          orderBy: { date: "desc" },
        },
      },
      orderBy: { createdAt: "desc" },
    });

    const summary = customers.map((customer) => ({
      id: customer.id,
      name: customer.name,
      email: customer.email,
      totalBookings: customer.bookings.length,
      lastBookingAt: customer.bookings[0]?.date || null,
      servicesUsed: [...new Set(customer.bookings.map((booking) => booking.service.name))],
      bookings: customer.bookings.map((booking) => ({
        id: booking.id,
        date: booking.date,
        startTime: booking.startTime,
        status: booking.status,
        serviceName: booking.service.name,
      })),
    }));

    res.json(summary);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Error fetching customers summary" });
  }
});

app.get("/api/admin/customers/:customerId/receipts", adminAuth, async (req, res) => {
  try {
    const customerId = Number(req.params.customerId);

    if (Number.isNaN(customerId)) {
      return res.status(400).json({ error: "Invalid customerId" });
    }

    const receipts = await prisma.receipt.findMany({
      where: { userId: customerId },
      orderBy: { createdAt: "desc" },
      include: {
        booking: {
          include: {
            service: true,
          },
        },
      },
    });

    const mapped = receipts.map((receipt) => ({
      id: receipt.id,
      reference: receipt.reference,
      createdAt: receipt.createdAt,
      depositPercent: receipt.depositPercent,
      amountPaid: receipt.amountPaidCents / 100,
      remaining: receipt.remainingCents / 100,
      currency: receipt.currency,
      booking: {
        id: receipt.booking.id,
        date: receipt.booking.date,
        time: receipt.booking.startTime,
        serviceName: receipt.booking.service?.name || "",
      },
    }));

    res.json(mapped);
  } catch (err) {
    console.error("admin customers receipts error:", err);
    res.status(500).json({ error: "Error fetching receipts" });
  }
});

app.get("/api/admin/announcements", adminAuth, async (req, res) => {
  try {
    const announcements = await prisma.announcement.findMany({
      orderBy: { createdAt: "desc" },
    });
    res.json(announcements);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Error fetching announcements" });
  }
});

app.post("/api/admin/announcements", adminAuth, async (req, res) => {
  const { title, content, active = true } = req.body;

  if (!title || !content) {
    return res
      .status(400)
      .json({ error: "title and content are required" });
  }

  try {
    const announcement = await prisma.announcement.create({
      data: { title, content, active },
    });
    res.status(201).json(announcement);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Error creating announcement" });
  }
});

app.patch("/api/admin/announcements/:id", adminAuth, async (req, res) => {
  const id = Number(req.params.id);
  const { title, content, active } = req.body;

  try {
    const announcement = await prisma.announcement.update({
      where: { id },
      data: {
        ...(title !== undefined && { title }),
        ...(content !== undefined && { content }),
        ...(active !== undefined && { active }),
      },
    });
    res.json(announcement);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Error updating announcement" });
  }
});

app.delete("/api/admin/announcements/:id", adminAuth, async (req, res) => {
  const id = Number(req.params.id);

  try {
    await prisma.announcement.delete({ where: { id } });
    res.json({ success: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Error deleting announcement" });
  }
});

app.post("/api/bookings/confirm", async (req, res) => {
  return res.status(410).json({
    error:
      "Direct booking confirmation has been disabled. Bookings are confirmed automatically after a verified Stripe webhook.",
  });
});

async function processUpcomingReminders() {
  try {
    const now = new Date();
    const inTwoHours = new Date(now.getTime() + 2 * 60 * 60 * 1000);

    const bookings = await prisma.booking.findMany({
      where: {
        status: "CONFIRMED",
        reminderSent: false,
      },
      include: {
        user: true,
        service: true,
      },
    });

    for (const booking of bookings) {
      const start = buildBookingDateTime(booking.date, booking.startTime);

      if (start > now && start <= inTwoHours) {
        try {
          await sendBookingReminderEmail({
            to: booking.user.email,
            customerName: booking.user.name,
            booking,
            service: booking.service,
          });

          await prisma.booking.update({
            where: { id: booking.id },
            data: { reminderSent: true },
          });

          console.log(
            `Reminder sent for booking ${booking.id} (${booking.user.email})`
          );
        } catch (err) {
          console.error(
            `Error sending reminder for booking ${booking.id}:`,
            err
          );
        }
      }
    }
  } catch (err) {
    console.error("Error processing reminders:", err);
  }
}

setInterval(processUpcomingReminders, 5 * 60 * 1000);
processUpcomingReminders().catch((err) =>
  console.error("Initial reminders check failed:", err)
);

const PORT = 4000;

app.listen(PORT, () => {
  console.log(`API running on http://localhost:${PORT}`);
});
