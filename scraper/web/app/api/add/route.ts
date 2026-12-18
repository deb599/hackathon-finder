import { NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { timingSafeEqual } from 'crypto'

// Saves a hackathon that you paste in from the "Add a hackathon" form.
// Runs on the server, so the secret keys never reach the browser.
//
// Needs these server-only variables (in .env.local and in your host's settings):
//   ADD_PASSCODE               any phrase; the form asks for it
//   SUPABASE_SERVICE_ROLE_KEY  Supabase > Project Settings > API > service_role
//   FIRECRAWL_API_KEY          optional; fills in title, dates and location for you

const CATEGORIES = ['coding', 'sales', 'marketing', 'content', 'design', 'business']

type Details = {
  title?: string
  start_date?: string
  end_date?: string
  registration_deadline?: string
  location?: string
  prize?: string
  organizer?: string
  summary?: string
}

function sameText(a: string, b: string) {
  const x = Buffer.from(a)
  const y = Buffer.from(b)
  return x.length === y.length && timingSafeEqual(x, y)
}

function cleanUrl(raw: string) {
  const u = new URL(raw)
  if (u.protocol !== 'https:' && u.protocol !== 'http:') throw new Error('bad protocol')
  const host = u.hostname.replace(/^www\./, '').replace(/^lu\.ma$/, 'luma.com')
  return `https://${host}${u.pathname.replace(/\/$/, '') || '/'}`
}

function isoDate(value?: string) {
  return value && /^\d{4}-\d{2}-\d{2}/.test(value) ? value.slice(0, 10) : null
}

function friendlyDates(start: string | null, end: string | null) {
  const fmt = (d: string) =>
    new Date(d + 'T00:00:00Z').toLocaleDateString('en-US', {
      month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC',
    })
  if (start && end && start !== end) return `${fmt(start)} - ${fmt(end)}`
  if (start || end) return fmt((start || end) as string)
  return null
}

async function readPage(url: string): Promise<Details> {
  const key = process.env.FIRECRAWL_API_KEY
  if (!key) return {}
  const today = new Date().toISOString().slice(0, 10)
  const res = await fetch('https://api.firecrawl.dev/v2/scrape', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      url,
      onlyMainContent: true,
      timeout: 60000,
      formats: [{
        type: 'json',
        prompt: `Today is ${today}. Extract the details of the hackathon, challenge or competition on this page. Dates as YYYY-MM-DD.`,
        schema: {
          type: 'object',
          properties: {
            title: { type: 'string' },
            start_date: { type: 'string' },
            end_date: { type: 'string' },
            registration_deadline: { type: 'string' },
            location: { type: 'string' },
            prize: { type: 'string' },
            organizer: { type: 'string' },
            summary: { type: 'string' },
          },
        },
      }],
    }),
  })
  if (!res.ok) return {}
  const data = await res.json()
  return data?.data?.json ?? {}
}

export async function POST(req: Request) {
  const body = await req.json().catch(() => null)
  if (!body) return NextResponse.json({ error: 'Bad request.' }, { status: 400 })

  const passcode = process.env.ADD_PASSCODE
  if (!passcode || typeof body.passcode !== 'string' || !sameText(body.passcode, passcode)) {
    return NextResponse.json({ error: 'Wrong passcode.' }, { status: 401 })
  }

  let url: string
  try {
    url = cleanUrl(String(body.url || ''))
  } catch {
    return NextResponse.json({ error: 'That link doesn’t look right.' }, { status: 400 })
  }

  const categories: string[] = Array.isArray(body.categories)
    ? body.categories.filter((c: unknown) => typeof c === 'string' && CATEGORIES.includes(c))
    : []
  if (categories.length === 0) {
    return NextResponse.json({ error: 'Pick at least one category.' }, { status: 400 })
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!supabaseUrl || !serviceKey) {
    return NextResponse.json({ error: 'Server is missing its Supabase keys.' }, { status: 500 })
  }

  const found = await readPage(url).catch(() => ({} as Details))
  const typed = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : undefined)

  const start = isoDate(typed(body.start_date) ?? found.start_date)
  const end = isoDate(typed(body.end_date) ?? found.end_date ?? found.registration_deadline)
  const title = typed(body.title) ?? typed(found.title)
  if (!title) {
    return NextResponse.json(
      { error: 'Couldn’t read a title from that page. Type one in and try again.' },
      { status: 400 },
    )
  }

  const row = {
    title: title.slice(0, 200),
    url,
    dates: friendlyDates(start, end),
    start_date: start,
    end_date: end,
    location: typed(body.location) ?? typed(found.location) ?? 'Online',
    prize: typed(found.prize) ?? null,
    organizer: typed(found.organizer) ?? null,
    description: typed(found.summary) ?? null,
    categories,
    is_non_dev_friendly: categories.some((c) => c !== 'coding'),
    is_student_only: Boolean(body.is_student_only),
    source: new URL(url).hostname,
    added_manually: true,
    updated_at: new Date().toISOString(),
  }

  const supabase = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } })
  const { data, error } = await supabase
    .from('hackathons')
    .upsert(row, { onConflict: 'url' })
    .select()
    .single()

  if (error) {
    console.error('Add hackathon failed:', error)
    return NextResponse.json({ error: 'Couldn’t save it. Check the server logs.' }, { status: 500 })
  }
  return NextResponse.json({ hackathon: data })
}
