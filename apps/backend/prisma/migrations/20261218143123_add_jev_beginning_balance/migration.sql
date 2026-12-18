-- AlterTable
ALTER TABLE "journal_entry_voucher" ADD COLUMN     "is_beginning_balance" BOOLEAN NOT NULL DEFAULT false;

-- CreateIndex
CREATE INDEX "accounting_entries_jev_id_idx" ON "accounting_entries"("jev_id");

-- CreateIndex
CREATE INDEX "explanations_accounting_entry_id_idx" ON "explanations"("accounting_entry_id");

-- CreateIndex
CREATE INDEX "journal_entry_voucher_jev_date_idx" ON "journal_entry_voucher"("jev_date");

-- CreateIndex
CREATE INDEX "supporting_documents_jev_id_idx" ON "supporting_documents"("jev_id");

-- One active beginning-balance JEV per year. Hand-written: Prisma can't express
-- partial or expression indexes. The name must match its JEV_UNIQUE_FIELDS entry.
CREATE UNIQUE INDEX "jev_beginning_balance_year_active_key" ON "journal_entry_voucher" ((EXTRACT(YEAR FROM "jev_date"))) WHERE "is_beginning_balance" AND "deleted_at" IS NULL;
