# Hackathon finder

Finds open hackathons for coding, sales and GTM, marketing, content and creators,
design, and business or case competitions. Shows them on a site you can filter.

- `scraper.py` collects hackathons and saves them to Supabase.
  - Devpost, through its listing feed (free, no key).
  - Luma, Unstop and the rest of the web, through Firecrawl search. Firecrawl reads
    each event page and pulls out the dates, location and prize. Only events still
    open are kept.
- `categories.py` tags each hackathon. Edit the word lists there to tune it.
- `web/` is the site. The **Add** button saves any link you paste.

## One-time setup

1. **Update the database.** In Supabase, open SQL Editor, paste `supabase_update.sql`
   and run it. It adds the new columns and clears the old garbled rows.
2. **Scraper keys.** Copy `.env.example` to `.env` and fill in the three values.
3. **Site keys.** Add these to `web/.env.local`, and to your host's settings
   (e.g. Vercel > Project > Settings > Environment Variables):
   ```
   SUPABASE_SERVICE_ROLE_KEY=...   # same as in .env
   FIRECRAWL_API_KEY=...           # optional, fills in details for pasted links
   ADD_PASSCODE=...                # any phrase; the Add form asks for it
   ```
4. **Python packages.**
   ```
   cd ~/Projects/hackathon-finder/scraper
   python3 -m venv .venv && source .venv/bin/activate
   pip install -r requirements.txt
   ```

## Running it

```
cd ~/Projects/hackathon-finder/scraper
source .venv/bin/activate
python scraper.py --dry-run     # try it: writes results.json, saves nothing
python scraper.py               # save to Supabase
python scraper.py --devpost-only
python scraper.py --max-pages 20
```

Each event page Firecrawl reads costs credits, so `--max-pages` caps it (40 by
default). Pages already in the database aren't read again.

To search for something new, add a line to `WEB_SEARCHES` at the top of `scraper.py`.

## The site

```
cd web
npm install
npm run dev        # http://localhost:3000
```
