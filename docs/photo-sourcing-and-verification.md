# Timeble photo sourcing and verification

## Source strategy

Timeble uses a multi-source candidate pool. Flickr and Wikimedia Commons are the first candidate sources to evaluate; neither is an automatic approval source. Direct photographer submissions or written permissions can be added later.

### Flickr
- Discover candidate images through the Flickr API.
- Retrieve original EXIF/TIFF/GPS tags with flickr.photos.getExif where available.
- Keep the Flickr photo page, photographer identity, API metadata and licence record.
- Reject any record where the “date taken” value is merely an upload-time fallback, has coarse granularity, or cannot be reconciled with original capture metadata.
- Check current Flickr API terms and each image's licence separately. Flickr states that photographers own their images and that the app operator is responsible for complying with each photo's restrictions. Commercial use requires a licence that permits it unless the owner separately grants permission.

### Wikimedia Commons
- Discover candidates through the MediaWiki Action API.
- Retrieve image metadata, EXIF and file-page extended metadata using imageinfo metadata and extmetadata properties.
- Preserve the exact file revision/page URL, author, licence and attribution requirements.
- Do not treat the Commons file-page description or EXIF by itself as proof that the timestamp is correct. Verify original capture evidence and rights for each image.

## Mandatory approval gates

A photograph is eligible for the daily pool only when all three independent review states are approved:

1. **Visual review:** genuine photograph; no visible clocks, watches, phones showing a time, time overlays, or other direct time clues; adequate image quality; no misleading edits.
2. **Capture-time review:** exact capture time to the minute is supported by original EXIF DateTimeOriginal or equivalent reliable original evidence. Cross-check against source metadata and any available GPS timestamp. Upload time, publication time, file modification time and a user-entered “date taken” field are not sufficient on their own.
3. **Rights review:** the licence or written permission explicitly allows Timeble to store and display the image in the intended use. Record licence URL/name, attribution wording, author and source URL. Do not assume API access grants image reuse rights.

## Timezone handling

- Store the canonical instant as UTC (captured_at_utc).
- Store local camera time and IANA timezone separately.
- Require documented timezone evidence. GPS coordinates can help identify the location's timezone, but they do not independently prove the camera clock was correct.
- Check daylight-saving transitions and ambiguous/nonexistent local times. If local time cannot be resolved to one defensible UTC instant, reject the candidate.
- The database enforces that the stored local timestamp corresponds to the UTC instant in the stored IANA timezone.

## Daily selection

- At 00:00 UTC, call ensure_daily_challenge(date) once through the scheduled job.
- The function is transaction-safe and idempotent under concurrent requests.
- It randomly selects three distinct photos from the fully approved pool and persists the assignment.
- If fewer than three eligible photos exist, it fails closed. It does not publish a partial set or use unverified fallback content.
- The public game API returns image/display metadata only. Correct capture timestamps remain server-side until the relevant guess has been submitted.

## Current limitation

No production photo bank has been populated yet. The live site must remain explicitly in demo mode until ingestion, manual review, storage, API and UTC scheduling are implemented and tested.
