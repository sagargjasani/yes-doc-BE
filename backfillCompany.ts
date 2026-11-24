/**
 * One-off backfill for going live with Companies (Yes Doc and Figo).
 *
 * - Gives every Candidate account and profile without a Company to Yes Doc, and copies each
 *   Candidate's Company onto their Documents, Reference Forms and notifications sent to them.
 *   Staff accounts, and notifications sent to staff, stay without a Company.
 * - Replaces the system-wide unique indexes on Candidate email and mobile with per-Company ones, so
 *   the same person can be a Candidate in both Companies. Staff email and mobile stay unique.
 *
 * Run it once against each database, straight after deploying the release that adds Companies:
 *
 *   MONGO_URI=<database> pnpm backfill:company
 *
 * (MONGO_URI defaults to the one in .env.) Until it has run, existing Candidates have no Company and
 * cannot be saved. It is safe to run again: a second run changes nothing and reports zeros.
 */
import mongoose from 'mongoose';
import dotenv from 'dotenv';
import { env } from './src/config/env';
import { backfillCompany } from './src/scripts/backfillCompany';

dotenv.config();

const run = async () => {
  try {
    await mongoose.connect(env.MONGO_URI);
    console.log('MongoDB Connected...');

    const { droppedIndexes, ...companiesGiven } = await backfillCompany();

    console.log('Records given a Company:');
    console.table(companiesGiven);
    console.log(
      droppedIndexes.length > 0
        ? `System-wide unique indexes dropped: ${droppedIndexes.join(', ')}`
        : 'No system-wide unique indexes left to drop.'
    );
    console.log('Company backfill done.');
    process.exit(0);
  } catch (error) {
    console.error('Error backfilling Company:', error);
    process.exit(1);
  }
};

run();
