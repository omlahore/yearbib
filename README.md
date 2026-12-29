# Yearbib

Your year in sport, made from the data export Peloton, Garmin or Strava already gives you. Free, and it runs entirely in your browser: the file is read on your device and nothing is uploaded.

Seven cards, each 1080 x 1920 for an Instagram or WhatsApp story:

1. The bib, with your year's distance as the bib number
2. Official results, as a timing slip
3. By sport, as running-track lanes
4. Season profile, month by month
5. Training log, every day of the year
6. Big days, as finisher medals
7. Longest route, with its elevation profile

You can pick the colours, the sport, the number on the bib, the name, the year and the units, then save each card as a PNG or share them all to your story.

The Year over year tab compares any two years, month by month and quarter by quarter, and charts every year in your file. You can also save every year as one PDF, with all of a year's cards on one page.

The Places tab maps everywhere you have exercised: the whole world first, then each country and state, with cards to save. Strava zips use the GPS start of each route. Garmin CSVs have no GPS, so places come from Garmin's activity names. Peloton bike rides have no location, so they are left off the map. The place list and outlines in `geo/` are read from this site, so no location is sent anywhere; `tools/build_geo.py` rebuilds them.

## Get your export

**Peloton:** on onepeloton.com, open your profile, then Workouts, and choose Download Workouts.

**Garmin:** on connect.garmin.com, open Activities, then All Activities. Scroll until every activity has loaded, then choose Export CSV. The file does not say whether it is in miles or kilometres, so check that setting next to the cards.

**Strava:**

1. On strava.com, open Settings, then My Account.
2. Under "Download or Delete Your Account", choose Get Started, then Request Your Archive.
3. Download the zip from Strava's email and drop it on the page.

## Run it locally

```
python3 tools/serve.py
```

Then open http://localhost:8765. `node tools/make_fake_export.mjs test-export.zip` builds a fake export for testing.

## Notes

Peloton and Garmin CSVs have no GPS, so there is no longest route card for them. The Strava zip is read entry by entry, so exports with photos in them still work. Its stats come from `activities.csv`; routes and elevation come from the GPX, TCX and FIT files.

Not made by or affiliated with Peloton, Garmin or Strava. Their names are trademarks of their owners.

Libraries in `vendor/`: fflate (MIT), html-to-image (MIT), Garmin FIT SDK (FIT Protocol License). Place names: GeoNames (CC BY 4.0). Outlines: Natural Earth. US counties: US Census Bureau. Fonts: Mona Sans and Hubot Sans (SIL Open Font License).
