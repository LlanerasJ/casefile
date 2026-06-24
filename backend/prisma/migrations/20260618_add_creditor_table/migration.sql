-- Migration: Add Creditor table and migrate creditorName -> creditorId
-- This migration:
--   1. Creates the Creditor table
--   2. Inserts one Creditor row per distinct creditorName in the Debt table
--   3. Adds creditorId column to Debt, back-fills it from the new Creditor rows
--   4. Drops the now-redundant creditorName column

-- Step 1: Create Creditor table
CREATE TABLE "Creditor" (
    "id"        INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "name"      TEXT    NOT NULL,
    "category"  TEXT    NOT NULL DEFAULT 'Other',
    "phone"     TEXT,
    "website"   TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Index on name for fast creditor search
CREATE INDEX "Creditor_name_idx" ON "Creditor"("name");

-- Step 2: Insert one Creditor row per distinct creditorName in Debt.
-- We don't know the category, phone, or website for existing text-entry
-- creditors, so they default to 'Other' and NULL — a counselor can
-- enrich these via the creditor edit screen once it exists.
INSERT INTO "Creditor" ("name", "category", "createdAt", "updatedAt")
SELECT DISTINCT
    "creditorName",
    'Other',
    CURRENT_TIMESTAMP,
    CURRENT_TIMESTAMP
FROM "Debt"
WHERE "creditorName" IS NOT NULL AND "creditorName" != '';

-- Step 3a: Add the creditorId column as nullable first so we can back-fill
-- before enforcing NOT NULL (SQLite doesn't support adding NOT NULL columns
-- without a default to an existing table with rows).
ALTER TABLE "Debt" ADD COLUMN "creditorId" INTEGER REFERENCES "Creditor"("id");

-- Step 3b: Back-fill creditorId by matching on creditorName
UPDATE "Debt"
SET "creditorId" = (
    SELECT "id" FROM "Creditor"
    WHERE "Creditor"."name" = "Debt"."creditorName"
    LIMIT 1
);

-- Step 4: SQLite doesn't support DROP COLUMN in older versions, so we use
-- the standard SQLite column-removal pattern: rename the table, recreate it
-- without the old column, copy data over, drop the old table.

-- Create new Debt table without creditorName
CREATE TABLE "Debt_new" (
    "id"             INTEGER  NOT NULL PRIMARY KEY AUTOINCREMENT,
    "clientId"       INTEGER  NOT NULL,
    "creditorId"     INTEGER  NOT NULL,
    "debtType"       TEXT     NOT NULL DEFAULT 'Other',
    "balance"        REAL     NOT NULL,
    "interestRate"   REAL     NOT NULL,
    "minimumPayment" REAL     NOT NULL,
    "createdAt"      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt"      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Debt_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Debt_creditorId_fkey" FOREIGN KEY ("creditorId") REFERENCES "Creditor" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- Copy data from old table to new
INSERT INTO "Debt_new" (
    "id", "clientId", "creditorId", "debtType",
    "balance", "interestRate", "minimumPayment",
    "createdAt", "updatedAt"
)
SELECT
    "id", "clientId", "creditorId", "debtType",
    "balance", "interestRate", "minimumPayment",
    "createdAt", "updatedAt"
FROM "Debt";

-- Swap tables
DROP TABLE "Debt";
ALTER TABLE "Debt_new" RENAME TO "Debt";
