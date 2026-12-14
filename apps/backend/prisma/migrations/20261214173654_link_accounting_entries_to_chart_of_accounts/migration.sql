/*
  Warnings:

  - You are about to drop the column `account_code` on the `accounting_entries` table. All the data in the column will be lost.
  - You are about to drop the column `account_name` on the `accounting_entries` table. All the data in the column will be lost.
  - A unique constraint covering the columns `[account_code]` on the table `chart_of_accounts` will be added. If there are existing duplicate values, this will fail.
  - Added the required column `chart_of_accounts_id` to the `accounting_entries` table without a default value. This is not possible if the table is not empty.
  - Added the required column `created_by` to the `chart_of_accounts` table without a default value. This is not possible if the table is not empty.
  - Added the required column `last_updated_by` to the `chart_of_accounts` table without a default value. This is not possible if the table is not empty.

*/
-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "audit_action" ADD VALUE 'deactivate';
ALTER TYPE "audit_action" ADD VALUE 'reactivate';
ALTER TYPE "audit_action" ADD VALUE 'import';

-- AlterTable
ALTER TABLE "accounting_entries" DROP COLUMN "account_code",
DROP COLUMN "account_name",
ADD COLUMN     "chart_of_accounts_id" UUID NOT NULL;

-- AlterTable
ALTER TABLE "chart_of_accounts" ADD COLUMN     "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "created_by" UUID NOT NULL,
ADD COLUMN     "deactivated_at" TIMESTAMP(3),
ADD COLUMN     "deactivated_by" UUID,
ADD COLUMN     "last_updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "last_updated_by" UUID NOT NULL;

-- CreateTable
CREATE TABLE "chart_of_account_revisions" (
    "id" UUID NOT NULL,
    "chart_of_accounts_id" UUID NOT NULL,
    "before_data" JSONB,
    "after_data" JSONB NOT NULL,
    "updated_by" UUID NOT NULL,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT clock_timestamp(),
    "import_id" UUID,

    CONSTRAINT "chart_of_account_revisions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "chart_of_account_imports" (
    "id" UUID NOT NULL,
    "imported_by" UUID NOT NULL,
    "imported_at" TIMESTAMP(3) NOT NULL DEFAULT clock_timestamp(),
    "added_count" INTEGER NOT NULL,
    "skipped_count" INTEGER NOT NULL,
    "skipped" JSONB NOT NULL,

    CONSTRAINT "chart_of_account_imports_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "chart_of_account_revisions_import_id_idx" ON "chart_of_account_revisions"("import_id");

-- CreateIndex
CREATE INDEX "accounting_entries_chart_of_accounts_id_idx" ON "accounting_entries"("chart_of_accounts_id");

-- CreateIndex
CREATE INDEX "audit_logs_document_type_created_at_id_idx" ON "audit_logs"("document_type", "created_at", "id");

-- CreateIndex
CREATE UNIQUE INDEX "chart_of_accounts_account_code_key" ON "chart_of_accounts"("account_code");

-- AddForeignKey
ALTER TABLE "accounting_entries" ADD CONSTRAINT "accounting_entries_chart_of_accounts_id_fkey" FOREIGN KEY ("chart_of_accounts_id") REFERENCES "chart_of_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "chart_of_accounts" ADD CONSTRAINT "chart_of_accounts_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "chart_of_accounts" ADD CONSTRAINT "chart_of_accounts_last_updated_by_fkey" FOREIGN KEY ("last_updated_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "chart_of_accounts" ADD CONSTRAINT "chart_of_accounts_deactivated_by_fkey" FOREIGN KEY ("deactivated_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "chart_of_account_revisions" ADD CONSTRAINT "chart_of_account_revisions_chart_of_accounts_id_fkey" FOREIGN KEY ("chart_of_accounts_id") REFERENCES "chart_of_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "chart_of_account_revisions" ADD CONSTRAINT "chart_of_account_revisions_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "chart_of_account_revisions" ADD CONSTRAINT "chart_of_account_revisions_import_id_fkey" FOREIGN KEY ("import_id") REFERENCES "chart_of_account_imports"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "chart_of_account_imports" ADD CONSTRAINT "chart_of_account_imports_imported_by_fkey" FOREIGN KEY ("imported_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
