'use client'

import { useState, useEffect, useMemo, Suspense } from 'react'
import { createClient } from '@supabase/supabase-js'
import {
  Calendar, MapPin, ExternalLink, Sparkles, AlertCircle, Loader2, ArrowUpDown,
  Search, GraduationCap, Plus, X, Trophy, History,
} from 'lucide-react'

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY

const supabase = supabaseUrl && supabaseKey
  ? createClient(supabaseUrl, supabaseKey)
  : null

type Hackathon = {
  id: number
  title: string
  url: string
  dates: string | null
  start_date: string | null
  end_date: string | null
  location: string | null
  prize: string | null
  organizer: string | null
  description: string | null
  categories: string[] | null
  source: string | null
  is_non_dev_friendly: boolean
  is_student_only: boolean
}

const CATEGORIES: { key: string; label: string; chip: string; dot: string }[] = [
  { key: 'coding', label: 'Coding', chip: 'bg-blue-950/80 text-blue-300 border-blue-800/80', dot: 'bg-blue-400' },
  { key: 'sales', label: 'Sales & GTM', chip: 'bg-emerald-950/80 text-emerald-300 border-emerald-800/80', dot: 'bg-emerald-400' },
  { key: 'marketing', label: 'Marketing', chip: 'bg-orange-950/80 text-orange-300 border-orange-800/80', dot: 'bg-orange-400' },
  { key: 'content', label: 'Content & Creators', chip: 'bg-pink-950/80 text-pink-300 border-pink-800/80', dot: 'bg-pink-400' },
  { key: 'design', label: 'Design', chip: 'bg-violet-950/80 text-violet-300 border-violet-800/80', dot: 'bg-violet-400' },
  { key: 'business', label: 'Business & Case', chip: 'bg-amber-950/80 text-amber-300 border-amber-800/80', dot: 'bg-amber-400' },
]
const CATEGORY_BY_KEY = Object.fromEntries(CATEGORIES.map((c) => [c.key, c]))

const today = () => new Date().toISOString().slice(0, 10)

function isPast(h: Hackathon) {
  const last = h.end_date || h.start_date
  return Boolean(last && last < today())
}

function CategoryChip({ cat }: { cat: string }) {
  const c = CATEGORY_BY_KEY[cat]
  if (!c) return null
  return (
    <span className={`inline-flex items-center text-[10px] px-2 py-0.5 rounded-full border shrink-0 ${c.chip}`}>
      {c.label}
    </span>
  )
}

function AddHackathonForm({ onClose, onAdded }: { onClose: () => void; onAdded: (h: Hackathon) => void }) {
  const [url, setUrl] = useState('')
  const [categories, setCategories] = useState<string[]>([])
  const [title, setTitle] = useState('')
  const [passcode, setPasscode] = useState('')
  const [studentOnly, setStudentOnly] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const toggle = (key: string) =>
    setCategories((cur) => (cur.includes(key) ? cur.filter((k) => k !== key) : [...cur, key]))

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setSaving(true)
    setError(null)
    try {
      const res = await fetch('/api/add', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url, categories, title, passcode, is_student_only: studentOnly }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Something went wrong.')
      onAdded(data.hackathon)
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" onClick={onClose}>
      <form
        onSubmit={submit}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg bg-slate-900 border border-slate-800 rounded-xl p-6 space-y-5 shadow-2xl"
      >
        <div className="flex items-start justify-between">
          <div>
            <h2 className="text-lg font-bold">Add a hackathon</h2>
            <p className="text-sm text-slate-400">Paste a link from Luma, Unstop, Eventbrite or anywhere. The details fill in automatically.</p>
          </div>
          <button type="button" onClick={onClose} className="text-slate-500 hover:text-white" aria-label="Close">
            <X size={20} />
          </button>
        </div>

        <label className="block space-y-1.5">
          <span className="text-sm text-slate-300">Link</span>
          <input
            type="url" required value={url} onChange={(e) => setUrl(e.target.value)}
            placeholder="https://luma.com/..."
            className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-blue-500"
          />
        </label>

        <div className="space-y-1.5">
          <span className="text-sm text-slate-300">Category</span>
          <div className="flex flex-wrap gap-2">
            {CATEGORIES.map((c) => (
              <button
                key={c.key} type="button" onClick={() => toggle(c.key)}
                className={`text-xs px-3 py-1.5 rounded-full border transition ${
                  categories.includes(c.key) ? c.chip : 'border-slate-700 text-slate-400 hover:border-slate-500'
                }`}
              >
                {c.label}
              </button>
            ))}
          </div>
        </div>

        <label className="block space-y-1.5">
          <span className="text-sm text-slate-300">Title <span className="text-slate-500">(optional, if it can’t be read from the page)</span></span>
          <input
            type="text" value={title} onChange={(e) => setTitle(e.target.value)}
            className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-blue-500"
          />
        </label>

        <label className="flex items-center gap-2 text-sm text-slate-300">
          <input type="checkbox" checked={studentOnly} onChange={(e) => setStudentOnly(e.target.checked)} />
          Students only
        </label>

        <label className="block space-y-1.5">
          <span className="text-sm text-slate-300">Passcode</span>
          <input
            type="password" required value={passcode} onChange={(e) => setPasscode(e.target.value)}
            className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-blue-500"
          />
        </label>

        {error && <p className="text-sm text-red-400">{error}</p>}

        <div className="flex justify-end gap-3">
          <button type="button" onClick={onClose} className="text-sm text-slate-400 hover:text-white px-3 py-2">Cancel</button>
          <button
            type="submit" disabled={saving || categories.length === 0}
            className="inline-flex items-center gap-2 bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-sm font-medium px-4 py-2 rounded-lg"
          >
            {saving && <Loader2 className="animate-spin" size={14} />}
            {saving ? 'Reading the page...' : 'Add'}
          </button>
        </div>
      </form>
    </div>
  )
}

function HackathonTableContent() {
  const [hackathons, setHackathons] = useState<Hackathon[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [showAdd, setShowAdd] = useState(false)

  // Filtering & sorting
  const [searchQuery, setSearchQuery] = useState('')
  const [selectedCats, setSelectedCats] = useState<string[]>([])
  const [nonDevOnly, setNonDevOnly] = useState(false)
  const [hideStudentOnly, setHideStudentOnly] = useState(false)
  const [showPast, setShowPast] = useState(false)
  const [sortField, setSortField] = useState<'title' | 'start_date'>('start_date')
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('asc')

  useEffect(() => {
    async function fetchData() {
      if (!supabase) {
        setError('Supabase credentials missing')
        setLoading(false)
        return
      }
      const { data, error } = await supabase
        .from('hackathons')
        .select('*')
        .order('id', { ascending: false })

      if (error) {
        console.error('Error fetching hackathons:', error)
        setError('Failed to load hackathons from database.')
      } else {
        setHackathons((data as Hackathon[]) || [])
      }
      setLoading(false)
    }
    fetchData()
  }, [])

  const handleSort = (field: 'title' | 'start_date') => {
    if (sortField === field) {
      setSortDirection(sortDirection === 'asc' ? 'desc' : 'asc')
    } else {
      setSortField(field)
      setSortDirection('asc')
    }
  }

  const toggleCat = (key: string) =>
    setSelectedCats((cur) => (cur.includes(key) ? cur.filter((k) => k !== key) : [...cur, key]))

  // Hackathons that pass every filter except the category one, for the chip counts.
  const baseList = useMemo(() => {
    const q = searchQuery.toLowerCase()
    return hackathons.filter((h) => {
      const text = [h.title, h.location, h.organizer, h.description].join(' ').toLowerCase()
      return (
        text.includes(q) &&
        (nonDevOnly ? h.is_non_dev_friendly : true) &&
        (hideStudentOnly ? !h.is_student_only : true) &&
        (showPast ? true : !isPast(h))
      )
    })
  }, [hackathons, searchQuery, nonDevOnly, hideStudentOnly, showPast])

  const counts = useMemo(() => {
    const out: Record<string, number> = {}
    for (const h of baseList) for (const c of h.categories || []) out[c] = (out[c] || 0) + 1
    return out
  }, [baseList])

  const filteredHackathons = useMemo(() => {
    const list = selectedCats.length
      ? baseList.filter((h) => (h.categories || []).some((c) => selectedCats.includes(c)))
      : baseList
    return [...list].sort((a, b) => {
      // Hackathons with no date always go last.
      const aVal = (a[sortField] || '').toString().toLowerCase()
      const bVal = (b[sortField] || '').toString().toLowerCase()
      if (!aVal && bVal) return 1
      if (aVal && !bVal) return -1
      if (aVal < bVal) return sortDirection === 'asc' ? -1 : 1
      if (aVal > bVal) return sortDirection === 'asc' ? 1 : -1
      return 0
    })
  }, [baseList, selectedCats, sortField, sortDirection])

  if (loading) {
    return (
      <div className="flex justify-center items-center py-24 text-slate-400 gap-3">
        <Loader2 className="animate-spin" size={24} />
        <span>Loading hackathon database...</span>
      </div>
    )
  }

  if (error || !supabase) {
    return (
      <div className="max-w-md bg-slate-900 border border-red-500/50 rounded-xl p-6 text-center space-y-4 mx-auto">
        <div className="flex justify-center text-red-400">
          <AlertCircle size={40} />
        </div>
        <h1 className="text-xl font-bold">Configuration Error</h1>
        <p className="text-sm text-slate-400">{error || 'Please check your Supabase environment variables.'}</p>
      </div>
    )
  }

  const toggleClass =
    'flex items-center gap-2 text-sm text-slate-300 cursor-pointer select-none bg-slate-950 px-3 py-2 rounded-lg border border-slate-800 hover:border-slate-700 transition'

  return (
    <div className="space-y-6">
      {showAdd && (
        <AddHackathonForm
          onClose={() => setShowAdd(false)}
          onAdded={(h) => setHackathons((cur) => [h, ...cur.filter((x) => x.url !== h.url)])}
        />
      )}

      {/* Category chips */}
      <div className="flex flex-wrap items-center justify-center gap-2">
        <button
          onClick={() => setSelectedCats([])}
          className={`text-sm px-4 py-1.5 rounded-full border transition ${
            selectedCats.length === 0 ? 'bg-white text-slate-950 border-white' : 'border-slate-700 text-slate-300 hover:border-slate-500'
          }`}
        >
          All <span className="opacity-60">{baseList.length}</span>
        </button>
        {CATEGORIES.map((c) => (
          <button
            key={c.key}
            onClick={() => toggleCat(c.key)}
            className={`inline-flex items-center gap-2 text-sm px-4 py-1.5 rounded-full border transition ${
              selectedCats.includes(c.key) ? c.chip : 'border-slate-700 text-slate-300 hover:border-slate-500'
            }`}
          >
            <span className={`w-2 h-2 rounded-full ${c.dot}`} />
            {c.label} <span className="opacity-60">{counts[c.key] || 0}</span>
          </button>
        ))}
      </div>

      {/* Search & filters */}
      <div className="flex flex-col lg:flex-row items-center justify-between gap-4 bg-slate-900/80 border border-slate-800 p-4 rounded-xl backdrop-blur-sm">
        <div className="relative w-full lg:w-80">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" size={18} />
          <input
            type="text"
            placeholder="Search title, place or organiser..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full bg-slate-950 border border-slate-800 rounded-lg pl-10 pr-4 py-2 text-sm text-slate-200 placeholder-slate-500 focus:outline-none focus:border-blue-500 transition"
          />
        </div>

        <div className="flex flex-wrap items-center gap-3 w-full lg:w-auto justify-end">
          <label className={toggleClass}>
            <input type="checkbox" checked={showPast} onChange={(e) => setShowPast(e.target.checked)} />
            <History size={14} className="text-slate-400" />
            Show Ended
          </label>
          <label className={toggleClass}>
            <input type="checkbox" checked={hideStudentOnly} onChange={(e) => setHideStudentOnly(e.target.checked)} />
            <GraduationCap size={14} className="text-blue-400" />
            Hide Student-Only
          </label>
          <label className={toggleClass}>
            <input type="checkbox" checked={nonDevOnly} onChange={(e) => setNonDevOnly(e.target.checked)} />
            <Sparkles size={14} className="text-purple-400" />
            Non-Dev Friendly Only
          </label>
          <button
            onClick={() => setShowAdd(true)}
            className="inline-flex items-center gap-1.5 bg-blue-600 hover:bg-blue-500 text-white text-sm font-medium px-3 py-2 rounded-lg transition"
          >
            <Plus size={16} /> Add
          </button>
        </div>
      </div>

      {/* Table */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden shadow-xl">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-800 bg-slate-950/60 text-xs font-semibold text-slate-400 uppercase tracking-wider">
                <th className="py-4 px-6 cursor-pointer hover:text-white transition" onClick={() => handleSort('title')}>
                  <div className="flex items-center gap-1.5">Hackathon <ArrowUpDown size={14} /></div>
                </th>
                <th className="py-4 px-6 cursor-pointer hover:text-white transition" onClick={() => handleSort('start_date')}>
                  <div className="flex items-center gap-1.5">Dates <ArrowUpDown size={14} /></div>
                </th>
                <th className="py-4 px-6">Location</th>
                <th className="py-4 px-6">Category</th>
                <th className="py-4 px-6 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60 text-sm">
              {filteredHackathons.map((h) => (
                <tr key={h.id} className="hover:bg-slate-800/40 transition group">
                  <td className="py-4 px-6 max-w-sm">
                    <div className="flex items-center gap-2">
                      <span className="font-medium text-white truncate" title={h.title}>{h.title}</span>
                      {h.is_student_only && (
                        <span className="inline-flex items-center bg-blue-950/80 text-blue-300 text-[10px] px-2 py-0.5 rounded-full border border-blue-800/80 shrink-0">
                          Student Only
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-3 mt-1 text-xs text-slate-500">
                      {h.organizer && <span className="truncate">{h.organizer}</span>}
                      {h.prize && (
                        <span className="inline-flex items-center gap-1 text-amber-300/80 shrink-0">
                          <Trophy size={11} /> {h.prize}
                        </span>
                      )}
                      {h.source && <span className="shrink-0">via {h.source.replace(/^.*\.devpost\.com$/, 'devpost')}</span>}
                    </div>
                  </td>
                  <td className="py-4 px-6 text-slate-300 whitespace-nowrap">
                    <div className="flex items-center gap-2">
                      <Calendar size={14} className="text-slate-500 shrink-0" />
                      <span>{h.dates || 'TBD'}</span>
                    </div>
                  </td>
                  <td className="py-4 px-6 text-slate-400 whitespace-nowrap">
                    <div className="flex items-center gap-2">
                      <MapPin size={14} className="text-slate-500 shrink-0" />
                      <span>{h.location || 'Online'}</span>
                    </div>
                  </td>
                  <td className="py-4 px-6">
                    <div className="flex flex-wrap gap-1 max-w-[14rem]">
                      {(h.categories || []).map((c) => <CategoryChip key={c} cat={c} />)}
                    </div>
                  </td>
                  <td className="py-4 px-6 text-right whitespace-nowrap">
                    <a
                      href={h.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 bg-blue-600/90 hover:bg-blue-500 text-white font-medium py-1.5 px-3 rounded-lg transition text-xs shadow-sm"
                    >
                      Register <ExternalLink size={12} />
                    </a>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {filteredHackathons.length === 0 && (
          <div className="text-center py-16 text-slate-500">
            No hackathons match your filters.
          </div>
        )}
      </div>

      <div className="text-center text-xs text-slate-500">
        Showing {filteredHackathons.length} of {hackathons.length} hackathons
      </div>
    </div>
  )
}

export default function HackathonFinder() {
  return (
    <main className="min-h-screen bg-slate-950 text-slate-100 p-6 md:p-10">
      <div className="max-w-6xl mx-auto">
        <header className="mb-8 text-center">
          <h1 className="text-4xl font-extrabold tracking-tight mb-3">
            Hackathon & Ideathon Finder
          </h1>
          <p className="text-slate-400 max-w-xl mx-auto">
            Live hackathons for developers, marketers, sales and GTM people, creators and designers.
          </p>
        </header>

        <Suspense fallback={
          <div className="flex justify-center items-center py-24 text-slate-400 gap-3">
            <Loader2 className="animate-spin" size={24} />
            <span>Loading interface...</span>
          </div>
        }>
          <HackathonTableContent />
        </Suspense>
      </div>
    </main>
  )
}
