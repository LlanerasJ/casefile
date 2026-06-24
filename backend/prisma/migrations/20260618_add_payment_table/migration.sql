-- Migration: Add Payment table for payment recording and Stripe integration

CREATE TABLE "Payment" (
    "id"                      INTEGER  NOT NULL PRIMARY KEY AUTOINCREMENT,
    "debtId"                  INTEGER  NOT NULL,
    "amount"                  REAL     NOT NULL,
    "balanceAfter"            REAL     NOT NULL,
    "paymentDate"             DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "note"                    TEXT,
    "stripePaymentIntentId"   TEXT,
    "stripeStatus"            TEXT,
    "createdAt"               DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Payment_debtId_fkey" FOREIGN KEY ("debtId") REFERENCES "Debt" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "Payment_debtId_idx" ON "Payment"("debtId");
CREATE UNIQUE INDEX "Payment_stripePaymentIntentId_key" ON "Payment"("stripePaymentIntentId")
    WHERE "stripePaymentIntentId" IS NOT NULL;
