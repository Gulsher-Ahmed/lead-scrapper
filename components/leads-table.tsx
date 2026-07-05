'use client'

import { useMemo, useState } from 'react'
import type { Lead } from '@/lib/types'
import type { ScanProgress } from '@/components/lead-scout'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Building2,
  Check,
  Copy,
  Download,
  Globe,
  Loader2,
  Mail,
  MapPin,
  Phone,
  Radar,
  Search,
  Square,
} from 'lucide-react'

type Filter = 'all' | 'with-email' | 'with-website' | 'no-email'

type Props = {
  leads: Lead[]
  scanProgress: ScanProgress
  onScanAll: (targets: Array<{ id: string; website: string }>) => void
  onStopScan: () => void
}

export function LeadsTable({ leads, scanProgress, onScanAll, onStopScan }: Props) {
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<Filter>('all')
  const [copiedKey, setCopiedKey] = useState<string | null>(null)

  const filtered = useMemo(() => {
    let list = leads
    if (filter === 'with-email') list = list.filter((l) => l.email)
    if (filter === 'with-website') list = list.filter((l) => l.website)
    if (filter === 'no-email') list = list.filter((l) => !l.email)
    const q = query.trim().toLowerCase()
    if (q) {
      list = list.filter(
        (l) =>
          l.name.toLowerCase().includes(q) ||
          l.category.toLowerCase().includes(q) ||
          l.address.toLowerCase().includes(q) ||
          (l.email ?? '').toLowerCase().includes(q),
      )
    }
    // Leads with emails first, then those still scannable, then the rest
    return [...list].sort((a, b) => rank(a) - rank(b))
    function rank(l: Lead): number {
      if (l.email) return 0
      if (l.scanStatus === 'scanning') return 1
      if (l.website && !l.scanStatus) return 2
      return 3
    }
  }, [leads, query, filter])

  const emailCount = leads.filter((l) => l.email).length
  const unscanned = useMemo(
    () =>
      leads
        .filter((l) => l.website && !l.email && l.scanStatus !== 'scanning' && !isTerminal(l))
        .map((l) => ({ id: l.id, website: l.website! })),
    [leads],
  )

  function copy(text: string, key: string) {
    navigator.clipboard.writeText(text)
    setCopiedKey(key)
    setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1500)
  }

  function copyAllEmails() {
    const emails = [...new Set(filtered.filter((l) => l.email).map((l) => l.email!))]
    if (emails.length) copy(emails.join(', '), 'all-emails')
  }

  function exportCsv() {
    const header = [
      'Name',
      'Category',
      'Address',
      'Website',
      'Phone',
      'Best Email',
      'All Emails',
      'Email Source',
      'Instagram',
      'Facebook',
      'LinkedIn',
      'Twitter/X',
    ]
    const rows = filtered.map((l) =>
      [
        l.name,
        l.category,
        l.address,
        l.website ?? '',
        l.phone ?? '',
        l.email ?? '',
        (l.allEmails ?? []).join('; '),
        l.emailSource ?? '',
        l.socials?.instagram ?? '',
        l.socials?.facebook ?? '',
        l.socials?.linkedin ?? '',
        l.socials?.twitter ?? '',
      ]
        .map((cell) => `"${String(cell).replace(/"/g, '""')}"`)
        .join(','),
    )
    const csv = [header.join(','), ...rows].join('\n')
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'leadscout-leads.csv'
    a.click()
    URL.revokeObjectURL(url)
  }

  if (leads.length === 0) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-4 p-8 text-center">
        <div className="flex size-14 items-center justify-center rounded-2xl bg-secondary">
          <Building2 className="size-7 text-muted-foreground" aria-hidden="true" />
        </div>
        <div className="flex flex-col gap-1">
          <h2 className="text-lg font-semibold">No leads yet</h2>
          <p className="max-w-sm text-sm leading-relaxed text-muted-foreground text-pretty">
            Ask the agent to find businesses, e.g. &quot;Find coffee shops in Portland with
            their contact emails&quot;. Results will appear here.
          </p>
        </div>
      </div>
    )
  }

  return (
    <div className="flex h-full flex-col">
      <div className="flex flex-col gap-3 border-b border-border p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-baseline gap-2">
            <h2 className="text-sm font-semibold">Leads</h2>
            <span className="font-mono text-xs text-muted-foreground">
              {filtered.length} of {leads.length} · {emailCount} emails
            </span>
          </div>
          <div className="flex items-center gap-2">
            {scanProgress.running ? (
              <Button
                variant="outline"
                size="sm"
                onClick={onStopScan}
                className="gap-1.5 bg-transparent"
              >
                <Square className="size-3 fill-current" aria-hidden="true" />
                Stop scan
              </Button>
            ) : (
              <Button
                size="sm"
                onClick={() => onScanAll(unscanned)}
                disabled={unscanned.length === 0}
                className="gap-1.5"
                title={
                  unscanned.length === 0
                    ? 'Every lead with a website has been scanned'
                    : `Crawl ${unscanned.length} business websites for public emails`
                }
              >
                <Radar className="size-3.5" aria-hidden="true" />
                Scan all sites{unscanned.length > 0 && ` (${unscanned.length})`}
              </Button>
            )}
            <Button
              variant="outline"
              size="sm"
              onClick={copyAllEmails}
              disabled={emailCount === 0}
              className="gap-1.5 bg-transparent"
            >
              {copiedKey === 'all-emails' ? (
                <Check className="size-3.5 text-primary" aria-hidden="true" />
              ) : (
                <Copy className="size-3.5" aria-hidden="true" />
              )}
              Emails
            </Button>
            <Button variant="outline" size="sm" onClick={exportCsv} className="gap-1.5 bg-transparent">
              <Download className="size-3.5" aria-hidden="true" />
              CSV
            </Button>
          </div>
        </div>

        {(scanProgress.running || (scanProgress.total > 0 && scanProgress.done < scanProgress.total)) && (
          <div className="flex items-center gap-3" role="status" aria-live="polite">
            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-secondary">
              <div
                className="h-full rounded-full bg-primary transition-all duration-300"
                style={{
                  width: `${scanProgress.total ? Math.round((scanProgress.done / scanProgress.total) * 100) : 0}%`,
                }}
              />
            </div>
            <span className="font-mono text-xs text-muted-foreground">
              {scanProgress.done}/{scanProgress.total} sites
            </span>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-40 flex-1">
            <Search
              className="absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter leads..."
              className="h-8 pl-8 text-sm"
              aria-label="Filter leads"
            />
          </div>
          <div className="flex gap-1" role="group" aria-label="Lead filters">
            {(
              [
                ['all', 'All'],
                ['with-email', 'Has email'],
                ['no-email', 'No email'],
                ['with-website', 'Has website'],
              ] as const
            ).map(([value, label]) => (
              <Button
                key={value}
                variant={filter === value ? 'secondary' : 'ghost'}
                size="sm"
                className="h-8 text-xs"
                onClick={() => setFilter(value)}
                aria-pressed={filter === value}
              >
                {label}
              </Button>
            ))}
          </div>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto">
        <ul className="flex flex-col divide-y divide-border">
          {filtered.map((lead) => (
            <li key={lead.id} className="flex flex-col gap-2 p-4 transition-colors hover:bg-secondary/40">
              <div className="flex items-start justify-between gap-3">
                <div className="flex flex-col gap-0.5">
                  <span className="text-sm font-medium leading-tight">{lead.name}</span>
                  <span className="flex items-center gap-1 text-xs text-muted-foreground">
                    <MapPin className="size-3 shrink-0" aria-hidden="true" />
                    {lead.address}
                  </span>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <ScanStatusBadge lead={lead} />
                  <Badge variant="secondary" className="font-mono text-[10px] uppercase">
                    {lead.category.replace(/_/g, ' ')}
                  </Badge>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                {lead.email ? (
                  <span className="flex items-center gap-1">
                    <a
                      href={`mailto:${lead.email}`}
                      className="flex items-center gap-1.5 text-xs font-medium text-primary hover:underline"
                    >
                      <Mail className="size-3" aria-hidden="true" />
                      {lead.email}
                    </a>
                    <button
                      type="button"
                      onClick={() => copy(lead.email!, lead.id)}
                      className="rounded p-0.5 text-muted-foreground transition-colors hover:text-foreground"
                      aria-label={`Copy ${lead.email}`}
                    >
                      {copiedKey === lead.id ? (
                        <Check className="size-3 text-primary" aria-hidden="true" />
                      ) : (
                        <Copy className="size-3" aria-hidden="true" />
                      )}
                    </button>
                  </span>
                ) : (
                  <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    <Mail className="size-3" aria-hidden="true" />
                    {emailPlaceholder(lead)}
                  </span>
                )}
                {lead.website && (
                  <a
                    href={lead.website}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground hover:underline"
                  >
                    <Globe className="size-3" aria-hidden="true" />
                    {hostnameOf(lead.website)}
                  </a>
                )}
                {lead.phone && (
                  <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    <Phone className="size-3" aria-hidden="true" />
                    {lead.phone}
                  </span>
                )}
                {lead.socials && <SocialLinks socials={lead.socials} name={lead.name} />}
              </div>

              {lead.allEmails && lead.allEmails.length > 1 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[10px] uppercase tracking-wide text-muted-foreground">
                    Also found
                  </span>
                  {lead.allEmails.slice(1, 4).map((email) => (
                    <button
                      key={email}
                      type="button"
                      onClick={() => copy(email, `${lead.id}-${email}`)}
                      className="flex items-center gap-1 rounded-md border border-border px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground transition-colors hover:text-foreground"
                      aria-label={`Copy ${email}`}
                    >
                      {email}
                      {copiedKey === `${lead.id}-${email}` ? (
                        <Check className="size-2.5 text-primary" aria-hidden="true" />
                      ) : (
                        <Copy className="size-2.5" aria-hidden="true" />
                      )}
                    </button>
                  ))}
                </div>
              )}
            </li>
          ))}
        </ul>
        {filtered.length === 0 && (
          <p className="p-8 text-center text-sm text-muted-foreground">
            No leads match your filter.
          </p>
        )}
      </div>
    </div>
  )
}

function ScanStatusBadge({ lead }: { lead: Lead }) {
  if (lead.scanStatus === 'scanning') {
    return (
      <Badge variant="outline" className="gap-1 text-[10px] text-muted-foreground">
        <Loader2 className="size-2.5 animate-spin" aria-hidden="true" />
        Scanning
      </Badge>
    )
  }
  if (lead.scanStatus === 'not-found') {
    return (
      <Badge variant="outline" className="text-[10px] text-muted-foreground">
        No email listed
      </Badge>
    )
  }
  if (lead.scanStatus === 'unreachable') {
    return (
      <Badge variant="outline" className="text-[10px] text-muted-foreground">
        Site unreachable
      </Badge>
    )
  }
  return null
}

function SocialLinks({ socials, name }: { socials: NonNullable<Lead['socials']>; name: string }) {
  const entries = [
    ['IG', socials.instagram, 'Instagram'],
    ['FB', socials.facebook, 'Facebook'],
    ['IN', socials.linkedin, 'LinkedIn'],
    ['X', socials.twitter, 'Twitter/X'],
  ] as const
  return (
    <span className="flex items-center gap-1">
      {entries.map(
        ([label, url, platform]) =>
          url && (
            <a
              key={platform}
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              className="rounded border border-border px-1 py-px font-mono text-[9px] font-semibold text-muted-foreground transition-colors hover:text-foreground"
              aria-label={`${name} on ${platform}`}
            >
              {label}
            </a>
          ),
      )}
    </span>
  )
}

function emailPlaceholder(lead: Lead): string {
  if (!lead.website) return 'No website to scan'
  if (lead.scanStatus === 'scanning') return 'Scanning site...'
  if (lead.scanStatus === 'not-found') return 'No public email on site'
  if (lead.scanStatus === 'unreachable') return 'Site could not be reached'
  return 'Not scanned yet'
}

function hostnameOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return url
  }
}

function isTerminal(lead: Lead): boolean {
  return lead.scanStatus === 'not-found' || lead.scanStatus === 'unreachable'
}
