# Timeble — After Hours

Independent website prototype for the Timeble daily photo/time guessing game.

## Current status
- Responsive After Hours frontend connected to the daily challenge and server-side guess APIs.
- Internal photo-bank review screen is mapped in the Figma blueprint; candidate ingestion UI is still to be built.
- 24-hour time input validation (HH:MM).
- Circular midnight-safe time difference calculation.
- Quadratic score formula: 50 + 950 * (1 - d / 720)^2, rounded to the nearest integer.
- No registration or user account required.
- **Current production state:** the photo bank is empty. The live UI will show a preparation state rather than serve demo artwork or fabricated answer times. Gameplay starts only after three fully verified, rights-cleared photographs are available.

## Run locally
Serve this directory with any static web server, e.g. python3 -m http.server 4173.

## Planned production integrations
- Neon PostgreSQL: verified photo bank, candidate ingestion, moderation history, persisted daily challenge assignment and anonymous game results.
- GitHub: independent repository for Timeble.
- Vercel: separate deployment project within the existing ZRV team.

## Photo sourcing and approval

See docs/photo-sourcing-and-verification.md for the Flickr and Wikimedia Commons candidate-source strategy, mandatory visual/time/rights approval gates, timezone handling and UTC daily selection rules. The database migration is in db/migrations/0001_initial.sql.

## Separation
No Site Commons credentials, databases, repositories, storage buckets, projects or environment variables are referenced by this code.
