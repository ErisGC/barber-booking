#!/usr/bin/env node

const path = require("path");
const crypto = require("crypto");
const dotenv = require("dotenv");
const { PrismaClient } = require("@prisma/client");

dotenv.config({ path: path.resolve(__dirname, "..", ".env"), quiet: true });

const prisma = new PrismaClient();
const fetchImpl = globalThis.fetch;

if (!fetchImpl) {
  throw new Error("This script requires Node.js 18+ with global fetch support.");
}

function parseArgs(argv) {
  const [command = "help", ...rest] = argv;
  const options = {};

  for (let i = 0; i < rest.length; i += 1) {
    const token = rest[i];

    if (!token.startsWith("--")) {
      continue;
    }

    const key = token.slice(2);
    const next = rest[i + 1];

    if (!next || next.startsWith("--")) {
      options[key] = true;
      continue;
    }

    options[key] = next;
    i += 1;
  }

  return { command, options };
}

function requireOption(options, name) {
  if (!options[name]) {
    throw new Error(`Missing required option --${name}`);
  }

  return options[name];
}

function toDateRange(dateValue) {
  const start = new Date(`${dateValue}T00:00:00`);

  if (Number.isNaN(start.getTime())) {
    throw new Error(`Invalid date "${dateValue}". Expected YYYY-MM-DD.`);
  }

  const end = new Date(start.getTime() + 24 * 60 * 60 * 1000);
  return { start, end };
}

function buildWebhookSignature(payload, secret) {
  const timestamp = Math.floor(Date.now() / 1000);
  const signedPayload = `${timestamp}.${payload}`;
  const signature = crypto
    .createHmac("sha256", secret)
    .update(signedPayload, "utf8")
    .digest("hex");

  return `t=${timestamp},v1=${signature}`;
}

async function requestJson(baseUrl, pathname, init = {}) {
  const res = await fetchImpl(`${baseUrl}${pathname}`, init);
  const text = await res.text();

  let data = null;

  try {
    data = text ? JSON.parse(text) : null;
  } catch (err) {
    data = { raw: text };
  }

  return {
    ok: res.ok,
    status: res.status,
    data,
  };
}

async function createIntent(baseUrl, options) {
  const payload = {
    serviceId: Number(requireOption(options, "serviceId")),
    date: requireOption(options, "date"),
    time: requireOption(options, "time"),
    depositOption: Number(options.depositOption || 50),
    customer: {
      email: requireOption(options, "email"),
      name: options.name || "Phase 1 Tester",
      providerSub: options.providerSub || `phase1|${Date.now()}`,
    },
  };

  return requestJson(baseUrl, "/api/booking-intents", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

async function createCheckout(baseUrl, options) {
  const payload = {
    intentId: Number(requireOption(options, "intentId")),
  };

  return requestJson(baseUrl, "/api/create-checkout-session", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

async function getStatus(baseUrl, options) {
  const intentId = Number(requireOption(options, "intentId"));
  return requestJson(baseUrl, `/api/booking-intents/${intentId}/status`);
}

async function sendWebhook(baseUrl, options) {
  const webhookSecret =
    options.webhookSecret || process.env.STRIPE_WEBHOOK_SECRET;

  if (!webhookSecret) {
    throw new Error(
      "Missing webhook secret. Pass --webhookSecret or define STRIPE_WEBHOOK_SECRET."
    );
  }

  const eventType = options.type || "checkout.session.completed";
  const intentId = requireOption(options, "intentId");
  const sessionId = options.sessionId || `cs_test_${Date.now()}`;
  const paymentIntentId = options.paymentIntentId || `pi_test_${Date.now()}`;
  const paymentStatus = options.paymentStatus || "paid";

  const payload = JSON.stringify({
    id: options.eventId || `evt_test_${Date.now()}`,
    object: "event",
    type: eventType,
    data: {
      object: {
        id: sessionId,
        object: "checkout.session",
        client_reference_id: String(intentId),
        payment_intent: paymentIntentId,
        payment_status: paymentStatus,
        metadata: {
          intentId: String(intentId),
        },
      },
    },
  });

  const signature = buildWebhookSignature(payload, webhookSecret);

  return requestJson(baseUrl, "/api/stripe/webhook", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "stripe-signature": signature,
    },
    body: payload,
  });
}

async function inspectIntent(options) {
  const intentId = Number(requireOption(options, "intentId"));
  const intent = await prisma.bookingIntent.findUnique({
    where: { id: intentId },
    include: {
      service: true,
      booking: {
        include: {
          receipts: true,
          user: true,
        },
      },
    },
  });

  if (!intent) {
    throw new Error(`BookingIntent ${intentId} was not found.`);
  }

  return {
    id: intent.id,
    status: intent.status,
    reference: intent.reference,
    expiresAt: intent.expiresAt,
    amountExpectedCents: intent.amountExpectedCents,
    stripeSessionId: intent.stripeSessionId,
    stripePaymentIntentId: intent.stripePaymentIntentId,
    bookingCount: intent.booking ? 1 : 0,
    receiptCount: intent.booking?.receipts?.length || 0,
    booking: intent.booking
      ? {
          id: intent.booking.id,
          date: intent.booking.date,
          startTime: intent.booking.startTime,
          status: intent.booking.status,
          paymentStatus: intent.booking.paymentStatus,
          receiptReferences: intent.booking.receipts.map((receipt) => receipt.reference),
        }
      : null,
  };
}

async function inspectService(options) {
  const serviceId = Number(requireOption(options, "serviceId"));
  const service = await prisma.service.findUnique({
    where: { id: serviceId },
  });

  if (!service) {
    throw new Error(`Service ${serviceId} was not found.`);
  }

  return {
    id: service.id,
    name: service.name,
    priceCents: service.priceCents,
    durationMin: service.durationMin,
    active: service.active,
  };
}

async function inspectSlot(options) {
  const dateValue = requireOption(options, "date");
  const time = requireOption(options, "time");
  const { start, end } = toDateRange(dateValue);
  const now = new Date();

  const [bookings, intents] = await Promise.all([
    prisma.booking.findMany({
      where: {
        date: { gte: start, lt: end },
        startTime: time,
      },
      include: {
        receipts: true,
      },
      orderBy: { createdAt: "asc" },
    }),
    prisma.bookingIntent.findMany({
      where: {
        date: { gte: start, lt: end },
        startTime: time,
      },
      orderBy: { createdAt: "asc" },
    }),
  ]);

  return {
    date: dateValue,
    time,
    bookingCount: bookings.length,
    activeIntentCount: intents.filter(
      (intent) =>
        ["CREATED", "CHECKOUT_CREATED", "CHECKOUT_COMPLETED"].includes(intent.status) &&
        intent.expiresAt > now
    ).length,
    bookings: bookings.map((booking) => ({
      id: booking.id,
      status: booking.status,
      paymentStatus: booking.paymentStatus,
      receiptCount: booking.receipts.length,
    })),
    intents: intents.map((intent) => ({
      id: intent.id,
      status: intent.status,
      expiresAt: intent.expiresAt,
      reference: intent.reference,
      customerEmail: intent.customerEmail,
    })),
  };
}

async function expireIntent(options) {
  const intentId = Number(requireOption(options, "intentId"));

  const intent = await prisma.bookingIntent.update({
    where: { id: intentId },
    data: {
      expiresAt: new Date(Date.now() - 60 * 1000),
    },
  });

  return {
    id: intent.id,
    status: intent.status,
    expiresAt: intent.expiresAt,
  };
}

async function concurrentIntents(baseUrl, options) {
  const serviceId = Number(requireOption(options, "serviceId"));
  const date = requireOption(options, "date");
  const time = requireOption(options, "time");
  const depositOption = Number(options.depositOption || 50);

  const requests = [
    {
      serviceId,
      date,
      time,
      depositOption,
      customer: {
        email: options.emailA || "phase1-a@example.com",
        name: "Phase 1 A",
        providerSub: options.providerSubA || `phase1|A|${Date.now()}`,
      },
    },
    {
      serviceId,
      date,
      time,
      depositOption,
      customer: {
        email: options.emailB || "phase1-b@example.com",
        name: "Phase 1 B",
        providerSub: options.providerSubB || `phase1|B|${Date.now()}`,
      },
    },
  ];

  const results = await Promise.all(
    requests.map((payload) =>
      requestJson(baseUrl, "/api/booking-intents", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      })
    )
  );

  return results;
}

async function callDisabledConfirm(baseUrl) {
  return requestJson(baseUrl, "/api/bookings/confirm", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ any: "payload" }),
  });
}

function print(data) {
  console.log(JSON.stringify(data, null, 2));
}

function printHelp() {
  console.log(`Usage:
  node scripts/phase1-validate.js create-intent --serviceId 1 --date 2026-03-20 --time 17:30 --depositOption 50 --email qa@example.com
  node scripts/phase1-validate.js create-checkout --intentId 123
  node scripts/phase1-validate.js status --intentId 123
  node scripts/phase1-validate.js send-webhook --intentId 123 --type checkout.session.completed --sessionId cs_test_123 --paymentIntentId pi_test_123 --webhookSecret test_whsec_phase1
  node scripts/phase1-validate.js inspect-intent --intentId 123
  node scripts/phase1-validate.js inspect-service --serviceId 1
  node scripts/phase1-validate.js inspect-slot --date 2026-03-20 --time 17:30
  node scripts/phase1-validate.js expire-intent --intentId 123
  node scripts/phase1-validate.js concurrent-intents --serviceId 1 --date 2026-03-20 --time 17:30
  node scripts/phase1-validate.js call-disabled-confirm

Environment:
  API_BASE_URL defaults to http://localhost:4000`);
}

async function main() {
  const { command, options } = parseArgs(process.argv.slice(2));
  const baseUrl = options.apiBaseUrl || process.env.API_BASE_URL || "http://localhost:4000";

  switch (command) {
    case "create-intent":
      print(await createIntent(baseUrl, options));
      break;
    case "create-checkout":
      print(await createCheckout(baseUrl, options));
      break;
    case "status":
      print(await getStatus(baseUrl, options));
      break;
    case "send-webhook":
      print(await sendWebhook(baseUrl, options));
      break;
    case "inspect-intent":
      print(await inspectIntent(options));
      break;
    case "inspect-service":
      print(await inspectService(options));
      break;
    case "inspect-slot":
      print(await inspectSlot(options));
      break;
    case "expire-intent":
      print(await expireIntent(options));
      break;
    case "concurrent-intents":
      print(await concurrentIntents(baseUrl, options));
      break;
    case "call-disabled-confirm":
      print(await callDisabledConfirm(baseUrl));
      break;
    case "help":
    default:
      printHelp();
      break;
  }
}

main()
  .catch((err) => {
    console.error(err.message || err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
