-- CreateEnum
CREATE TYPE "ckdj_mode" AS ENUM ('check', 'cash');

-- AlterTable
ALTER TABLE "journal_entry_voucher" ADD COLUMN     "ckdj_mode" "ckdj_mode";

-- Existing CkDJ JEVs were all check disbursements.
UPDATE "journal_entry_voucher" SET "ckdj_mode" = 'check' WHERE "journal_type" = 'ckdj';
