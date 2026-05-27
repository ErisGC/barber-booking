ALTER TABLE "Booking"
ADD COLUMN "reminderSent" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE "BookingIntent" (
    "id" SERIAL NOT NULL,
    "serviceId" INTEGER NOT NULL,
    "bookingId" INTEGER,
    "date" TIMESTAMP(3) NOT NULL,
    "startTime" TEXT NOT NULL,
    "endTime" TEXT NOT NULL,
    "depositPercent" INTEGER NOT NULL,
    "amountExpectedCents" INTEGER NOT NULL,
    "customerEmail" TEXT NOT NULL,
    "customerName" TEXT,
    "customerProviderSub" TEXT,
    "reference" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'CREATED',
    "stripeSessionId" TEXT,
    "stripePaymentIntentId" TEXT,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "lastError" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BookingIntent_pkey" PRIMARY KEY ("id")
);

-- Clean up legacy duplicate bookings before enforcing one-chair uniqueness.
-- We keep a single survivor per slot, preferring bookings that already have
-- receipts, then the strongest payment state, then the earliest creation.
WITH ranked_bookings AS (
    SELECT
        b."id",
        b."date",
        b."startTime",
        ROW_NUMBER() OVER (
            PARTITION BY b."date", b."startTime"
            ORDER BY
                CASE
                    WHEN EXISTS (
                        SELECT 1
                        FROM "Receipt" r
                        WHERE r."bookingId" = b."id"
                    ) THEN 0
                    ELSE 1
                END,
                CASE b."paymentStatus"
                    WHEN 'PAID_FULL' THEN 0
                    WHEN 'DEPOSIT_50' THEN 1
                    ELSE 2
                END,
                b."createdAt" ASC,
                b."id" ASC
        ) AS rn
    FROM "Booking" b
),
booking_survivors AS (
    SELECT
        "date",
        "startTime",
        "id" AS survivor_id
    FROM ranked_bookings
    WHERE rn = 1
),
duplicate_bookings AS (
    SELECT
        b."id" AS duplicate_id,
        s.survivor_id
    FROM "Booking" b
    INNER JOIN booking_survivors s
        ON s."date" = b."date"
       AND s."startTime" = b."startTime"
    WHERE b."id" <> s.survivor_id
)
UPDATE "Receipt" r
SET "bookingId" = d.survivor_id
FROM duplicate_bookings d
WHERE r."bookingId" = d.duplicate_id;

WITH ranked_bookings AS (
    SELECT
        b."id",
        b."date",
        b."startTime",
        ROW_NUMBER() OVER (
            PARTITION BY b."date", b."startTime"
            ORDER BY
                CASE
                    WHEN EXISTS (
                        SELECT 1
                        FROM "Receipt" r
                        WHERE r."bookingId" = b."id"
                    ) THEN 0
                    ELSE 1
                END,
                CASE b."paymentStatus"
                    WHEN 'PAID_FULL' THEN 0
                    WHEN 'DEPOSIT_50' THEN 1
                    ELSE 2
                END,
                b."createdAt" ASC,
                b."id" ASC
        ) AS rn
    FROM "Booking" b
)
DELETE FROM "Booking" b
USING ranked_bookings rb
WHERE b."id" = rb."id"
  AND rb.rn > 1;

CREATE UNIQUE INDEX "Booking_date_startTime_key" ON "Booking"("date", "startTime");
CREATE UNIQUE INDEX "BookingIntent_bookingId_key" ON "BookingIntent"("bookingId");
CREATE UNIQUE INDEX "BookingIntent_reference_key" ON "BookingIntent"("reference");
CREATE UNIQUE INDEX "BookingIntent_stripeSessionId_key" ON "BookingIntent"("stripeSessionId");
CREATE UNIQUE INDEX "BookingIntent_stripePaymentIntentId_key" ON "BookingIntent"("stripePaymentIntentId");
CREATE INDEX "BookingIntent_date_startTime_idx" ON "BookingIntent"("date", "startTime");
CREATE INDEX "BookingIntent_status_expiresAt_idx" ON "BookingIntent"("status", "expiresAt");

-- One-chair lock: only one live intent can hold a slot at a time.
CREATE UNIQUE INDEX "BookingIntent_active_slot_key"
ON "BookingIntent"("date", "startTime")
WHERE "status" IN ('CREATED', 'CHECKOUT_CREATED', 'CHECKOUT_COMPLETED');

ALTER TABLE "BookingIntent"
ADD CONSTRAINT "BookingIntent_serviceId_fkey"
FOREIGN KEY ("serviceId") REFERENCES "Service"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "BookingIntent"
ADD CONSTRAINT "BookingIntent_bookingId_fkey"
FOREIGN KEY ("bookingId") REFERENCES "Booking"("id") ON DELETE SET NULL ON UPDATE CASCADE;
