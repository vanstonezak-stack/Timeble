# Timeble — After Hours

Independent website prototype for the Timeble daily photo/time guessing game.

## Current status
- Responsive dark-mode frontend and interactive three-round demo.
- 24-hour time input validation (HH:MM).
- Circular midnight-safe time difference calculation.
- Quadratic score formula: 50 + 950 * (1 - d / 720)^2, rounded to the nearest integer.
- No registration or user account required.
- **Important:** the current photographs are illustrative CSS artwork and the three answer times are demo values. They are not real photographs or verified capture timestamps. The production game must only display images from an approved photo bank after original capture-time, timezone, provenance and licence checks.

## Run locally
Serve this directory with any static web server, e.g. python3 -m http.server 4173.

## Planned production integrations
- Supabase: approved photo bank, daily challenge assignment, aggregate anonymous game statistics and streak persistence.
- GitHub: independent repository for Timeble.
- Vercel: separate deployment project within the existing ZRV team.

## Separation
No Site Commons credentials, databases, repositories, storage buckets, projects or environment variables are referenced by this code.
